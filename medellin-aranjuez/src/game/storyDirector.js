// La historia dentro del juego: la cinemática de entrada (con los mismos
// actores del juego: el jugador, la abuela sentada frente a su tienda, el
// barrio vivo alrededor), las voces y subtítulos de la historia, el objetivo
// en pantalla cuando no hay una misión activa, la escena final de cada
// capítulo y el raponazo del comienzo, que se ofrece y es opcional.

import * as THREE from 'three';
import { groundHeight } from '../sim/terrain.js';
import { dist2D } from '../sim/math.js';
import { makeRng } from '../sim/rng.js';
import { CharacterRig, randomLook } from '../render/characterRig.js';
import { StorySystem } from './story.js';
import { CHAPTERS, MISSION_LINES, STORY_CAST, STORY_LINE, storyVoiceFile } from './storyLines.js';
import { MotoRaponazo, RAPONAZO } from './cineRaponazo.js';

/** El raponazo del comienzo: cuánto dura la oferta (s) y a qué distancia se pierde. */
export const OFERTA_RAPONAZO = { t: 16, lejos: 40 };

const WALK = 1.35; // m/s, paso tranquilo en las tomas
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

/** Tarjeta de título de un capítulo ("Capítulo 1: El regreso"). */
const chapterCard = (ch) => {
  const [a, b] = ch.title.split(':');
  return `<small>${a}</small>${(b ?? '').trim().toUpperCase()}`;
};

export class StoryDirector {
  constructor(game) {
    this.game = game;
    this.story = new StorySystem(CHAPTERS);
    this.cinematic = null;
    this.buffers = new Map();
    this.speaking = null;
    this.queue = []; // líneas por decir, una tras otra (fuera de las cinemáticas)
    this.offer = null; // el raponazo del comienzo, mientras se ofrece
    this.timeScale = 1; // cámara lenta de las cinemáticas (Game escala con esto el paso del barrio)
    this.moto = null; // la moto del raponazo mientras dura la cinemática de entrada
    this.el = document.getElementById('cine');
    this.subEl = document.getElementById('cine-sub');
    this.titleEl = document.getElementById('cine-title');
    this._setupPlaces();
  }

  // ------------------------------------------------------------ lugares y actores
  _setupPlaces() {
    const g = this.game;
    const city = g.city;
    this.poi = city.pois.find((p) => p.id === 'abuela') ?? city.pois.find((p) => p.id === 'parque');
    const b = city.buildings.find((q) => q.local?.name === 'Tienda Doña Rosa');
    const f = b?.frame;
    // Marco de la fachada: n hacia la calle, u a lo largo del andén.
    this.front = f
      ? { x: f.x + f.nx * f.hv, z: f.z + f.nz * f.hv, nx: f.nx, nz: f.nz, ux: f.ux, uz: f.uz, len: f.hu * 2 }
      : { x: this.poi.x, z: this.poi.z, nx: 0, nz: 1, ux: 1, uz: 0, len: 6 };
    // La silla de la abuela: la más cercana a la puerta de su tienda.
    let chair = null;
    for (const p of city.props) {
      if (p.type !== 'chair') continue;
      if (p.owner === 'abuela') {
        chair = { x: p.x, z: p.z, d: 0, rot: p.rot };
        break;
      }
      const d = dist2D(p.x, p.z, this.front.x, this.front.z);
      if (d < 7 && (!chair || d < chair.d)) chair = { x: p.x, z: p.z, d, rot: p.rot };
    }
    const F = this.front;
    this.seat = chair
      ? { x: chair.x, z: chair.z, sit: true }
      : { x: F.x + F.nx * 0.7 + F.ux * 1.4, z: F.z + F.nz * 0.7 + F.uz * 1.4, sit: false };
    // Mirando a la calle; en la silla, alineada con ella (la silla mira a su +Z).
    this.seat.yaw = chair?.rot != null ? chair.rot + Math.PI : yawTo(F.nx, F.nz);
    // Nadie más se sienta en su silla.
    if (g.world?.fixedSpots) g.world.fixedSpots = g.world.fixedSpots.filter((s) => dist2D(s.x, s.z, this.seat.x, this.seat.z) > 1.2);
    const look = { ...randomLook(makeRng(1947), 'civil'), avatar: 'civil-f2', female: true, height: 0.95, pinta: null };
    this.abuela = new CharacterRig(look);
    g.scene.add(this.abuela.root);
  }

  _placeAbuela(dt) {
    const g = this.game;
    const s = this.seat;
    const cam = g.camera.position;
    const d = dist2D(s.x, s.z, cam.x, cam.z);
    const rig = this.abuela;
    rig.root.visible = d < (g.quality.pedDraw ?? 90) * 1.2;
    if (!rig.root.visible) return;
    rig.root.position.set(s.x, groundHeight(s.x, s.z), s.z);
    rig.root.rotation.y = s.yaw;
    rig.setShadow?.(d < (g.quality.shadowChars ?? 30));
    rig.animate(dt, { speed: 0, onGround: true, driving: s.sit ? 'chair' : null, aimPitch: 0 });
  }

  // ------------------------------------------------------------ voces
  _buffer(id) {
    let pr = this.buffers.get(id);
    if (!pr) {
      const ctx = this.game.audio?.ctx;
      pr = !ctx
        ? Promise.resolve(null)
        : fetch(storyVoiceFile(id))
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
            .then((ab) => ctx.decodeAudioData(ab))
            .catch(() => null);
      this.buffers.set(id, pr);
    }
    return pr;
  }

  /** Precarga las voces de una lista de líneas. */
  preload(ids) {
    this.game.audio?.init?.();
    for (const id of ids) this._buffer(id);
  }

  /**
   * Dice una línea (voz + subtítulo). Devuelve {done} que pasa a true al
   * terminar; sin audio, el subtítulo dura según el largo del texto.
   */
  say(id) {
    const line = STORY_LINE[id];
    const who = STORY_CAST[line.who];
    this.stopSpeaking();
    const u = { id, done: false, t: 0, dur: 1.2 + line.text.length * 0.062, node: null };
    this.speaking = u;
    this._showSub(who.name, line.text);
    // (`sinVoz`: el texto cambió y la voz grabada ya no dice lo mismo: solo subtítulo.)
    (line.sinVoz ? Promise.resolve(null) : this._buffer(id)).then((buf) => {
      const a = this.game.audio;
      if (u.done || !buf || !a?.ctx || !a.master) return;
      const src = a.ctx.createBufferSource();
      src.buffer = buf;
      const gain = a.ctx.createGain();
      gain.gain.value = 1.1;
      src.connect(gain).connect(a.master);
      src.start();
      u.node = src;
      u.dur = u.t + buf.duration + 0.15;
    });
    return u;
  }

  /** Dice varias líneas seguidas (reemplaza las que faltaban por decir). */
  sayQueue(ids) {
    const list = (ids ?? []).filter((id) => STORY_LINE[id]);
    if (!list.length) return;
    this.preload(list);
    this.queue = list.slice(1);
    this.say(list[0]);
  }

  /** Dice estas líneas después de las que ya se están diciendo. */
  sayAfter(ids) {
    const list = (ids ?? []).filter((id) => STORY_LINE[id]);
    if (!list.length) return;
    if (!this.speaking && !this.queue.length) return this.sayQueue(list);
    this.preload(list);
    this.queue.push(...list);
  }

  stopSpeaking() {
    const u = this.speaking;
    if (!u) return;
    u.done = true;
    try {
      u.node?.stop();
    } catch {
      /* ya terminó */
    }
    this.speaking = null;
    this._hideSub();
  }

  _tickSpeech(dt) {
    const u = this.speaking;
    if (!u) {
      if (this.queue.length && !this.cinematic) {
        this._gap = (this._gap ?? 0) + dt;
        if (this._gap > 0.35) {
          this._gap = 0;
          this.say(this.queue.shift());
        }
      }
      return;
    }
    u.t += dt;
    if (u.t >= u.dur) {
      u.done = true;
      this.speaking = null;
      this._hideSub();
    }
  }

  _showSub(name, text) {
    if (!this.subEl || this.game.settings?.subtitles === false) return;
    this.subEl.innerHTML = '';
    const div = document.createElement('div');
    div.className = 'line';
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = name;
    div.append(who, document.createTextNode(text));
    this.subEl.append(div);
    this.el?.classList.add('talking');
  }

  _hideSub() {
    if (this.subEl) this.subEl.innerHTML = '';
    this.el?.classList.remove('talking');
  }

  _title(html, show) {
    if (!this.titleEl) return;
    if (html !== null) this.titleEl.innerHTML = html;
    this.titleEl.classList.toggle('show', show);
  }

  // ------------------------------------------------------------ bucle de juego
  /** Cada cuadro de juego (fuera de la cinemática). */
  update(dt) {
    const g = this.game;
    this._tickSpeech(dt);
    this._placeAbuela(dt);
    if (this.cinematic || g.state !== 'playing') return;
    this._updateOffer(dt);
    if (this.story.step < 0) return;
    // La misión de la historia que toca se ofrece en su lugar (las demás de la historia no).
    const pm = this.story.pendingMission;
    if (pm) g.missions.unlocked.add(pm);
    for (const e of this.story.update({ completed: g.missions.completed, money: g.player.money })) this._event(e);
    // Objetivo y marcador de la historia solo si no hay una misión en curso.
    const active = !!g.missions.active;
    if (active !== this._missionActive) {
      this._missionActive = active;
      this.story._shown = null; // al terminar la misión se vuelve a mostrar el objetivo
    }
  }

  _event(e) {
    const g = this.game;
    switch (e.type) {
      case 'objective': {
        if (g.missions.active) break;
        g.hud.objective(`<span class="story-tag">Historia</span> ${e.text}`);
        const p = e.poi ? g.city.pois.find((q) => q.id === e.poi) : null;
        if (p) {
          // Opcional: queda marcado en verde (mapa y calle), sin ruta amarilla.
          // La ruta sale si aceptas la misión o si marcas el punto en el mapa.
          g.storyHint = { x: p.x, z: p.z, name: p.name };
          g.effects.setMarker('mission', new THREE.Vector3(p.x, groundHeight(p.x, p.z), p.z), 0x5fd068, 6);
          const key = `${this.story.ch}:${this.story.step}:marca`;
          if (this._hinted !== key && !this.offer) {
            this._hinted = key;
            g.hud.help(`${p.name} está marcada en verde en el mapa. Si quieres ir, márcala en el mapa (<kbd>M</kbd>) para ver la ruta.`, 6);
          }
        } else {
          g.storyHint = null;
          g.effects.removeMarker('mission');
          // La pista se muestra una vez por paso (el texto cambia con cada peso),
          // y no encima del aviso del raponazo mientras se ofrece.
          const key = `${this.story.ch}:${this.story.step}`;
          if (e.hint && this._hinted !== key && !this.offer) {
            this._hinted = key;
            g.hud.help(e.hint, 6);
          }
        }
        break;
      }
      case 'line':
        this.queue = [];
        this.say(e.id);
        break;
      case 'lines':
        this.sayAfter(e.ids); // (sin cortar lo que se está diciendo)
        break;
      case 'pay':
        g.player.money -= e.amount;
        g.hud.moneyShown = g.player.money;
        g.audio.ui('money');
        break;
      case 'chapterEnd':
        g.hud.objective('');
        g.storyHint = null;
        g.effects.removeMarker('mission');
        this.playFinale(e.chapter);
        break;
      default:
        break;
    }
  }

  /** E en un lugar: ¿es de la historia? (true = ya se atendió). */
  onInteract(poi) {
    const evs = this.story.talk(poi.id, this.game.player.money);
    if (!evs.length) return false;
    for (const e of evs) this._event(e);
    return true;
  }

  /** Aviso de la historia en el mensaje de E (o null). */
  prompt(poi) {
    const st = this.story.current;
    if (st?.kind === 'talk' && st.poi === poi.id) return `Presiona <kbd>E</kbd> para ${st.prompt ?? 'hablar'}.`;
    return null;
  }

  onMissionStart(id) {
    const l = MISSION_LINES[id]?.start;
    if (l) this.sayQueue(l);
  }

  onMissionComplete(id) {
    const l = MISSION_LINES[id]?.complete;
    if (l) this.sayQueue(l);
  }

  // ------------------------------------------------------------ el raponazo (opcional)
  /** Al terminar la entrada: un fletero se lleva la plata del día. Perseguirlo es opcional. */
  offerRaponazo() {
    const g = this.game;
    if (!g.missions.defs.raponazo || g.missions.completed.has('raponazo') || g.missions.active) return;
    this.offer = { t: OFERTA_RAPONAZO.t };
    g.hud.help('<b class="hl">¡Raponazo!</b> El fletero se va con la plata de la tienda. Presiona <kbd>E</kbd> para perseguirlo (opcional) o déjalo ir.', OFERTA_RAPONAZO.t);
  }

  /** E mientras se ofrece el raponazo: arranca la persecución (true = se atendió). */
  acceptOffer() {
    if (!this.offer) return false;
    this.offer = null;
    this.story._shown = null;
    const g = this.game;
    g._handleMissionEvents(g.missions.start('raponazo'));
    return true;
  }

  _updateOffer(dt) {
    const o = this.offer;
    if (!o) return;
    const g = this.game;
    o.t -= dt;
    const lejos = dist2D(g.player.x, g.player.z, this.seat.x, this.seat.z) > OFERTA_RAPONAZO.lejos;
    if (o.t > 0 && !lejos && !g.missions.active && !g.player.dead) return;
    // Lo dejó ir: la abuela lo consuela y la vida sigue (nada queda marcado).
    this.offer = null;
    this.story._shown = null; // vuelve a mostrar el objetivo, ahora con su pista
    if (!g.missions.active && !lejos) this.sayQueue(['rapo-deje']);
  }

  serialize() {
    return this.story.serialize();
  }

  restore(data) {
    this.story.restore(data);
    if (this.story.step < 0) this.story.start();
  }

  /** Partida nueva: la historia desde el principio. */
  reset() {
    this.story = new StorySystem(CHAPTERS);
    this.offer = null;
    this.queue = [];
    this._hinted = null;
    this.stopSpeaking();
  }

  // ------------------------------------------------------------ cinemáticas
  /** Cinemática de entrada del capítulo 1 (al empezar una partida nueva). */
  playIntro() {
    const g = this.game;
    const city = g.city;
    const F = this.front;
    const P = { x: this.poi.x, z: this.poi.z };
    const metro = city.pois.find((p) => p.id === 'metro');
    const mirador = city.pois.find((p) => p.id === 'mirador') ?? P;
    const st = city.metro?.station;
    // Del paradero hacia Moravia (alejándose de la estación).
    let mdx = metro.x - (st?.x ?? metro.x - 1);
    let mdz = metro.z - (st?.z ?? metro.z);
    const ml = Math.hypot(mdx, mdz) || 1;
    mdx /= ml;
    mdz /= ml;
    // Por el andén de la tienda: llega caminando de un lado.
    const side = -1;
    const walkA = { x: P.x + F.ux * side * 24, z: P.z + F.uz * side * 24 };
    const walkB = { x: P.x + F.ux * side * 2.2, z: P.z + F.uz * side * 2.2 };
    // (Un paso al lado de la silla: la moto del raponazo pasa entre los dos y la calle.)
    const stand = { x: this.seat.x + F.nx * 1.35 + F.ux * side * 2.2, z: this.seat.z + F.nz * 1.35 + F.uz * side * 2.2 };
    const faceAbuela = yawTo(this.seat.x - stand.x, this.seat.z - stand.z);
    // La moto del raponazo (si no se puede armar, la escena queda como antes: solo se oye).
    const robo = this._nuevaMoto(stand);
    // Llegada por la estación Caribe: el final del puente y la escalera que
    // baja a Moravia (marco local de la estación: a = a lo largo, c = a lo ancho).
    const S = city.metro?.geo;
    const east = S?.bridges?.find((b) => b.sgn > 0);
    let metroShot;
    if (east?.stair) {
      const stq = east.stair;
      const cm = (stq.c0 + stq.c1) / 2;
      const Wp = (a, cc) => {
        const [x, z] = S.frame.W(a, cc);
        return { x, z };
      };
      const path = [Wp(0, cm - 5), Wp(0, cm), Wp(stq.a0 + 0.3, cm), Wp(stq.a1 + 0.4, cm), Wp(stq.a1 + 4.5, cm)];
      const eye = Wp(stq.a1 + 7.5, cm - 5.5);
      const L = path.reduce((acc, q, i) => acc + (i ? dist2D(q.x, q.z, path[i - 1].x, path[i - 1].z) : 0), 0);
      metroShot = {
        minDur: L / 1.5 + 0.8,
        hour: 17.4,
        lines: ['intro-01'],
        actor: { path, speed: 1.5, yHint: S.yC },
        cam: (u, a) => ({ pos: [eye.x, groundHeight(eye.x, eye.z) + 1.7, eye.z], look: [a.x, a.y + 1.3, a.z] }),
        focus: path[path.length - 1],
      };
    } else {
      metroShot = {
        minDur: 7,
        hour: 17.4,
        lines: ['intro-01'],
        actor: { from: { x: metro.x - mdx * 2, z: metro.z - mdz * 2 }, to: { x: metro.x + mdx * 9, z: metro.z + mdz * 9 } },
        cam: (u, a) => ({ pos: [metro.x + mdx * 12 - mdz * 5, groundHeight(metro.x, metro.z) + 2.2, metro.z + mdz * 12 + mdx * 5], look: [a.x, a.y + 1.3, a.z] }),
        focus: metro,
      };
    }
    const shots = [
      {
        // El valle desde el oriente, a la hora dorada.
        dur: 6.5,
        hour: 17.2,
        title: '<small>Medellín · Comuna 4</small>ARANJUEZ<em>Seis años después</em>',
        cam: (u) => {
          const gy = groundHeight(mirador.x, mirador.z);
          return { pos: [mirador.x + 30 - u * 40, gy + 60 + u * 10, mirador.z + 60 - u * 30], look: [mirador.x - 700, gy - 120, mirador.z + 120 + u * 60] };
        },
        focus: mirador,
      },
      // Llega en el metro: baja del puente de la estación Caribe.
      metroShot,
      {
        // Por la cuadra de la abuela, cámara que lo sigue de lado.
        minDur: 7.5,
        hour: 17.6,
        lines: ['intro-02'],
        actor: { from: walkA, to: walkB },
        cam: (u, a) => {
          const k = 5.5;
          return { pos: [a.x + F.nx * k + F.ux * side * -3.5, a.y + 1.9, a.z + F.nz * k + F.uz * side * -3.5], look: [a.x - F.ux * side * 1.5, a.y + 1.35, a.z - F.uz * side * 1.5] };
        },
        focus: P,
      },
      {
        // La abuela: conversación frente a la tienda (plano y contraplano).
        minDur: 4,
        hour: 17.7,
        lines: robo ? ['intro-03', 'intro-04', 'intro-05', 'intro-06', 'intro-07'] : ['intro-03', 'intro-04', 'intro-05', 'intro-06', 'intro-07', 'intro-08', 'intro-09'],
        actor: { from: walkB, to: stand, face: faceAbuela, walkDur: 2 },
        cam: (u, a, spk) => {
          const s = this.seat;
          const gy = groundHeight(s.x, s.z);
          const mid = [(a.x + s.x) / 2, gy + 1.15, (a.z + s.z) / 2];
          if (spk === 'rosa') return { pos: [a.x + F.nx * 1.2 - F.ux * side * 1.1, gy + 1.75, a.z + F.nz * 1.2 - F.uz * side * 1.1], look: [s.x, gy + 1.05, s.z] };
          if (spk === 'santi') return { pos: [s.x + F.nx * 0.9 + F.ux * side * 1.4, gy + 1.35, s.z + F.nz * 0.9 + F.uz * side * 1.4], look: [a.x, a.y + 1.55, a.z] };
          return { pos: [mid[0] + F.nx * 5.5, gy + 2.1, mid[2] + F.nz * 5.5], look: mid };
        },
        focus: P,
      },
    ];
    if (robo) shots.push(...this._robo(robo, { stand }));
    this.preload(shots.flatMap((s) => s.lines ?? []));
    this._run(shots, {
      title: chapterCard(CHAPTERS[0]),
      end: { x: stand.x, z: stand.z, yaw: faceAbuela },
      onEnd: () => {
        this.story.start();
        this.offerRaponazo();
      },
    });
  }

  /** Arma la moto del raponazo (escondida hasta su toma); null si no se puede. */
  _nuevaMoto(stand) {
    this._soltarMoto();
    this._golpe = false;
    try {
      this.moto = new MotoRaponazo(this.game, { seat: this.seat, F: this.front, abuela: this.abuela, santi: stand });
    } catch (err) {
      console.warn('[historia] sin moto para el raponazo:', err);
      this.moto = null;
    }
    return this.moto;
  }

  _soltarMoto() {
    if (!this.moto) return;
    this.moto.dispose();
    this.moto = null;
    // Sin la moto, su voz de motor se apaga.
    this.game.audio?.updateTraffic?.([], 0);
  }

  /**
   * Las tomas del raponazo: la moto llega por la calle (desde el lado de la
   * abuela), el parrillero le arranca el bolso en cámara lenta (desde la
   * calle, con sacudón) y se van mientras Santi sale detrás gritando.
   */
  _robo(moto, { stand }) {
    const F = this.front;
    const s = this.seat;
    const gy = groundHeight(s.x, s.z);
    const W = (u, n, y) => [s.x + F.ux * u + F.nx * n, gy + y, s.z + F.uz * u + F.nz * n];
    const mp = () => moto.v.state;
    const haciaMoto = yawTo(F.ux, F.uz);
    const huida = { x: stand.x - F.ux * 4.5, z: stand.z - F.uz * 4.5 };
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    return [
      {
        // Se oye el motor: Santi voltea y la moto viene por la calle, de frente.
        cut: true,
        minDur: 1.2,
        maxDur: 6,
        hour: 17.75,
        onStart: () => moto.start(),
        done: () => moto.alBolso < RAPONAZO.lentoAntes + 1.5,
        actor: { from: stand, to: stand, face: haciaMoto, walkDur: 0.1 },
        cam: (u) => {
          const m = mp();
          // Por encima del hombro de la abuela, mirando calle arriba.
          const pos = W(-0.95 + u * 0.15, 0.6, 1.4);
          return { pos, look: mix([m.x, m.y + 1.0, m.z], W(0, 0.3, 0.95), 0.18) };
        },
        focus: s,
      },
      {
        // El arrebato, en cámara lenta, desde la calle.
        cut: true,
        minDur: 1.5,
        maxDur: 10,
        slow: () => moto.lento,
        done: () => moto.alBolso < -RAPONAZO.lentoDespues,
        tick: () => {
          if (moto.grabbed && !this._golpe) {
            this._golpe = true;
            this.shake(0.9);
            this.game.audio?.hit?.({ x: s.x, y: gy + 1, z: s.z }, true);
          }
        },
        actor: { from: stand, to: stand, face: haciaMoto, walkDur: 0.1 },
        cam: (u) => {
          const m = mp();
          const pos = W(1.7 - u * 1.1, 5.2, 0.95);
          return { pos, look: mix(W(0, 0.4, 0.85), [m.x, m.y + 0.95, m.z], 0.45) };
        },
        focus: s,
      },
      {
        // Se van: Santi sale detrás, gritando; la abuela se lamenta.
        cut: true,
        minDur: 3,
        title: '¡RAPONAZO!',
        titleClass: 'golpe',
        titleDur: 1.4,
        lines: ['intro-08', 'intro-09'],
        actor: { from: stand, to: huida, speed: 4.2, face: yawTo(-F.ux, -F.uz) },
        cam: (u, a) => {
          const m = mp();
          const lejos = !moto.v.view.group.visible;
          const look = lejos ? [a.x - F.ux * 20, a.y + 1.3, a.z - F.uz * 20] : [m.x, m.y + 1.1, m.z];
          return { pos: [a.x + F.ux * 3.4 + F.nx * 0.9, a.y + 1.75, a.z + F.uz * 3.4 + F.nz * 0.9], look: mix([a.x, a.y + 1.4, a.z], look, 0.8) };
        },
        focus: s,
      },
    ];
  }

  /** Sacudón de cámara (se apaga solo). */
  shake(k = 0.6) {
    if (this.cinematic) this.cinematic.shake = Math.max(this.cinematic.shake ?? 0, k);
  }

  /** Escena final del capítulo, frente a la tienda de la abuela. */
  playFinale(chapter = this.story.chapter) {
    const fin = chapter.finale ?? { lines: [], title: chapterCard(chapter) };
    const F = this.front;
    const s = this.seat;
    const p = this.game.player;
    const at = { x: p.state.pos.x, z: p.state.pos.z };
    const stand = { x: s.x + F.nx * 1.6 - F.ux * 1.3, z: s.z + F.nz * 1.6 - F.uz * 1.3 };
    const face = yawTo(s.x - stand.x, s.z - stand.z);
    const shots = [
      {
        minDur: 3,
        hour: fin.hour,
        lines: fin.lines,
        actor: { from: at, to: stand, face, walkDur: 1.2 },
        cam: (u, a) => {
          const gy = groundHeight(s.x, s.z);
          const mid = [(a.x + s.x) / 2, gy + 1.2, (a.z + s.z) / 2];
          return { pos: [mid[0] + F.nx * (6 - u * 1.5) + F.ux * 2, gy + 2.2, mid[2] + F.nz * (6 - u * 1.5) + F.uz * 2], look: mid };
        },
        focus: s,
      },
    ];
    this.preload(fin.lines);
    this._run(shots, {
      title: fin.title,
      end: { x: stand.x, z: stand.z, yaw: face },
      onEnd: () => {
        // Sigue el capítulo siguiente (si hay), con su título.
        if (this.story.nextChapter()) {
          const [a, b] = this.story.chapter.title.split(':');
          this.game.hud.big((b ?? '').trim().toUpperCase(), a, 'gold', 4);
        }
      },
    });
  }

  _run(shots, opts) {
    const g = this.game;
    this.queue = [];
    this.offer = null;
    if (g.player.vehicle) g.exitVehicle(true);
    this.cinematic = { shots, opts, i: -1, t: 0, lineIdx: 0, speech: null, skip: false, ending: null, focus: { x: 0, y: 0, z: 0, inVehicle: false, speed: 0, dead: false } };
    g.hud.show(false);
    // Sin marcadores de misiones ni tiendas en cámara (vuelven al terminar).
    for (const m of g.effects.markers.values()) m.group.visible = false;
    document.body.classList.add('intro', 'cinematic');
    this.el?.classList.add('on');
    g.setFade(1);
    this._nextShot();
  }

  _nextShot() {
    const c = this.cinematic;
    const g = this.game;
    c.i++;
    c.t = 0;
    c.lineIdx = 0;
    c.speech = null;
    c.titleOff = false;
    const shot = c.shots[c.i];
    if (!shot) return this._end();
    if (shot.hour !== undefined && !this._keepTime) g.env.setTime(shot.hour);
    this.titleEl?.classList.toggle('golpe', shot.titleClass === 'golpe');
    this._title(shot.title ?? null, !!shot.title);
    shot.onStart?.();
    if (shot.focus) {
      c.focus.x = shot.focus.x;
      c.focus.z = shot.focus.z;
      g.world.populate(shot.focus.x, shot.focus.z);
    }
    g.player.rig.root.visible = !!shot.actor;
  }

  /** Cada cuadro durante una cinemática (en lugar del control del jugador). */
  updateCinematic(dt, a) {
    const c = this.cinematic;
    const g = this.game;
    this._tickSpeech(dt);
    if (c.ending) {
      this.timeScale = 1;
      this._placeAbuela(dt);
      return this._updateEnding(dt);
    }
    if (a.pause || a.jump || a.interact) return this._skip();
    const shot = c.shots[c.i];
    // Cámara lenta (el raponazo): los actores y la moto van más despacio; la
    // cámara, los diálogos y el reloj de la toma, no.
    const ts = shot.slow ? Math.max(0.05, shot.slow()) : 1;
    this.timeScale = ts;
    const sdt = dt * ts;
    this._placeAbuela(sdt);
    this.moto?.update(sdt, g.env?.night ?? 0);
    shot.tick?.(c);
    c.t += dt;
    // Actor: el jugador camina de `from` a `to` (o se queda quieto).
    const rig = g.player.rig;
    const act = shot.actor;
    let ax = c.focus.x;
    let az = c.focus.z;
    let speed = 0;
    let yaw = rig.root.rotation.y;
    if (act) {
      const path = act.path ?? [act.from, act.to];
      const seg = [];
      let L = 0;
      for (let i = 1; i < path.length; i++) {
        const l = dist2D(path[i].x, path[i].z, path[i - 1].x, path[i - 1].z);
        seg.push(l);
        L += l;
      }
      const wd = act.walkDur ?? Math.max(0.1, L / (act.speed ?? WALK));
      let s = Math.min(1, c.t / wd) * L;
      let i = 0;
      while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
      const k = seg[i] > 0 ? Math.min(1, s / seg[i]) : 1;
      const A = path[i];
      const B = path[i + 1];
      ax = A.x + (B.x - A.x) * k;
      az = A.z + (B.z - A.z) * k;
      const moving = c.t < wd && L > 0.05;
      speed = moving ? L / wd : 0;
      yaw = moving ? yawTo(B.x - A.x, B.z - A.z) : (act.face ?? yaw);
      // Sobre puentes y escaleras: la superficie caminable bajo la altura anterior.
      c.ay = c.i === c.ayShot ? c.ay : (act.yHint ?? groundHeight(ax, az));
      c.ayShot = c.i;
      const ay = groundHeight(ax, az, c.ay + 0.6);
      c.ay = ay;
      rig.root.position.set(ax, ay, az);
      rig.root.rotation.y = yaw;
      rig.animate(sdt, { speed, onGround: true, aimPitch: 0 });
    }
    const actor = { x: ax, y: act ? c.ay : groundHeight(ax, az), z: az };
    // Diálogo: una línea tras otra, con una pausa corta.
    const lines = shot.lines ?? [];
    if (c.lineIdx < lines.length && (!c.speech || c.speech.done)) {
      c.gap = (c.gap ?? 0) + dt;
      if (!c.speech || c.gap > 0.35) {
        c.gap = 0;
        c.speech = this.say(lines[c.lineIdx]);
        c.speaker = STORY_LINE[lines[c.lineIdx]].who;
        c.lineIdx++;
        // Quien habla mueve los brazos (gesto de conversación en bucle).
        for (const r of [g.player.rig, this.abuela]) r.stopGesture?.(0.3);
        const who = c.speaker === 'santi' ? (act ? g.player.rig : null) : c.speaker === 'rosa' ? this.abuela : null;
        if (who?.hasClip?.('talk')) who.play('talk', { loop: true, mask: 'upper', fadeIn: 0.3 });
      }
    }
    if (c.speech?.done && !c.gestureOff) {
      c.gestureOff = true;
      for (const r of [g.player.rig, this.abuela]) r.stopGesture?.(0.4);
    } else if (c.speech && !c.speech.done) c.gestureOff = false;
    const talking = c.speech && !c.speech.done ? c.speaker : null;
    // Cámara (las tomas con diálogo se mueven despacio mientras dure).
    const linesDone = c.lineIdx >= lines.length && (!c.speech || c.speech.done);
    const u = ease(Math.min(1, c.t / Math.max(0.1, shot.dur ?? (shot.minDur ?? 4) + 3)));
    const cam = shot.cam(u, actor, talking);
    g.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    g.camera.lookAt(cam.look[0], cam.look[1], cam.look[2]);
    if (c.shake > 0.002) {
      // Sacudón: unas oscilaciones rápidas que se apagan.
      c.shakeT = (c.shakeT ?? 0) + dt;
      const k = c.shake * 0.07;
      const t = c.shakeT;
      g.camera.position.x += Math.sin(t * 47) * k;
      g.camera.position.y += Math.sin(t * 61 + 1.3) * k * 0.7;
      g.camera.position.z += Math.sin(t * 53 + 2.1) * k;
      g.camera.rotateZ(Math.sin(t * 39) * c.shake * 0.02);
      c.shake *= Math.exp(-4.5 * dt);
    }
    if (shot.titleDur !== undefined && c.t >= shot.titleDur && !c.titleOff) {
      c.titleOff = true;
      this._title(null, false);
    }
    g.camRig.pos.copy(g.camera.position);
    // Fundidos al entrar y al salir de cada toma.
    let fin = shot.dur !== undefined ? c.t >= shot.dur : c.t >= (shot.minDur ?? 0) && linesDone;
    if (shot.done) fin = (fin && shot.done(c)) || c.t >= (shot.maxDur ?? 30);
    c.out = fin ? (c.out ?? 0) + dt : 0;
    // (Las tomas con `cut` entran por corte seco, sin pasar por negro.)
    const outLen = c.shots[c.i + 1]?.cut ? 0 : 0.6;
    g.setFade(Math.max(shot.cut ? 0 : 1 - c.t / 0.6, outLen ? c.out / outLen : 0));
    if (fin && c.out >= outLen) {
      if (shot.title) this._title(null, false);
      this._nextShot();
    }
    c.focus.y = actor.y;
    g.audio.listener = { x: g.camera.position.x, y: g.camera.position.y, z: g.camera.position.z };
    // El motor de la moto del raponazo (con su Doppler al pasar). Al final de
    // la calle ya no se ve: se le pasa la lista vacía para callar su voz.
    if (this.moto?.started) g.audio.updateTraffic?.(this.moto.s < this.moto.ruta.length ? [this.moto.v] : [], dt);
  }

  _skip() {
    const c = this.cinematic;
    this.stopSpeaking();
    c.i = c.shots.length;
    this._end();
  }

  _end() {
    const c = this.cinematic;
    const g = this.game;
    const e = c.opts.end;
    // Tarjeta de título sobre negro y luego el juego.
    c.ending = { t: 0 };
    this.stopSpeaking();
    this.timeScale = 1;
    this._golpe = false;
    this._soltarMoto();
    this.titleEl?.classList.remove('golpe');
    g.setFade(1);
    this._title(c.opts.title, true);
    if (e) {
      g.player.state.pos.x = e.x;
      g.player.state.pos.z = e.z;
      g.player.state.pos.y = groundHeight(e.x, e.z);
      g.player.state.yaw = e.yaw;
      g.camRig.yaw = e.yaw;
      g.camRig.pitch = -0.12;
      g.camRig.first = true;
      g.world.populate(e.x, e.z);
    }
  }

  _updateEnding(dt) {
    const c = this.cinematic;
    const g = this.game;
    c.ending.t += dt;
    const T = 3.2;
    if (c.ending.t >= T - 0.9) this._title(null, false);
    if (c.ending.t < T) return;
    this.cinematic = null;
    this.el?.classList.remove('on');
    document.body.classList.remove('intro', 'cinematic');
    g.player.rig.root.visible = true;
    g.hud.show(true);
    g.setFade(0);
    this.story._shown = null;
    c.opts.onEnd?.();
    g.save();
  }
}
