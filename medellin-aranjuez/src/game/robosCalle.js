// Raponazos en la calle: de vez en cuando, como en la cinemática de entrada
// (game/cineRaponazo.js), una moto con piloto y parrillero se sube al andén
// junto a alguien que va por la calle, el parrillero le arranca el bolso y se
// van. Pasa delante del jugador (para que se vea) y solo cuando está tranquilo:
// sin policía detrás, sin misión ni persecución, sin cinemática.
//
// Después la moto se vuelve tráfico que huye (el mismo piloto automático de
// las persecuciones, game/persecucion.js). Si el jugador se le pega un rato, la
// tumba o le baja al conductor, suelta el bolso; se le puede devolver a la
// víctima (una recompensa y las gracias) o quedarse con la plata. Si se aleja
// mucho, se volaron.

import * as THREE from 'three';
import { pesos } from '../sim/economia.js';
import { dist2D, forwardX, forwardZ, rightX, rightZ, clamp } from '../sim/math.js';
import { groundHeight } from '../sim/terrain.js';
import { PED } from '../sim/pedAI.js';
import { VehicleEntity } from './world.js';
import { RAPONAZO, rutaRaponazo, velocidadRaponazo, puntoRuta, ladron, bolsoMesh } from './cineRaponazo.js';
import { fugitivoCaido, pasoRendicion, PERSECUCION } from './persecucion.js';

export const ROBO = {
  /** Segundos hasta el primero y entre uno y otro (si no se puede, vuelve a mirar en `reintento`). */
  primero: 150,
  cadaMin: 240,
  cadaMax: 480,
  reintento: 15,
  /** La víctima: a cuántos m del jugador, al frente de la cámara (coseno mínimo) y a cuántos m del carril. */
  victimaMin: 18,
  victimaMax: 70,
  frente: 0.35,
  carrilMin: 2.4,
  carrilMax: 7.5,
  /** La ruta de la moto: sale a `llega` m de la víctima y a `vaHasta` m ya va por el carril. */
  ruta: { ...RAPONAZO, llega: 40, vaHasta: -24, vArrebata: 6.5 },
  /** Plata del bolso y recompensa por devolverlo. */
  plataMin: 30000,
  plataMax: 90000,
  premio: 50000,
  /** Segundos para devolverlo antes de quedarse con la plata, y a cuántos m se entrega. */
  devolverT: 120,
  devolverR: 2.4,
  /** Velocidad de la huida (m/s). */
  crucero: 18,
};

/** ¿Este peatón sirve de víctima? (un civil cualquiera que va por la calle) */
export function puedeSerVictima(q) {
  if (!q?.alive || q.faction !== 'civil') return false;
  const s = q.sim;
  if (s.fixed || q.calle || q.dama || q.jibaro || q.act || q.companion || q.robado) return false;
  return s.mode === 'walk' || s.mode === 'goto' || s.mode === 'idle';
}

/**
 * Elige la víctima entre `peds`: al frente de la cámara (`cam` {x, z, fx, fz},
 * fx/fz unitarios en el piso), entre victimaMin y victimaMax del jugador `p` y
 * con el carril (`carril(q)` → distancia en m) ni muy cerca ni muy lejos. La
 * más cercana a ~35 m gana.
 */
export function elegirVictima(peds, p, cam, carril, cfg = ROBO) {
  let best = null;
  let bs = Infinity;
  for (const q of peds) {
    if (!puedeSerVictima(q)) continue;
    const d = dist2D(q.x, q.z, p.x, p.z);
    if (d < cfg.victimaMin || d > cfg.victimaMax) continue;
    const dx = q.x - cam.x;
    const dz = q.z - cam.z;
    const dl = Math.hypot(dx, dz) || 1;
    if ((dx * cam.fx + dz * cam.fz) / dl < cfg.frente) continue;
    const c = carril(q);
    if (c < cfg.carrilMin || c > cfg.carrilMax) continue;
    const score = Math.abs(d - 35);
    if (score < bs) {
      bs = score;
      best = q;
    }
  }
  return best;
}

/**
 * El marco de la calle en la víctima `q` con el punto del carril `ln` {x, z, yaw}:
 * u a lo largo de la calle (la moto avanza hacia -u, en el sentido del carril)
 * y n de la víctima hacia el carril. Devuelve {F, carrilN}.
 */
export function marcoCalle(q, ln) {
  const ux = -forwardX(ln.yaw);
  const uz = -forwardZ(ln.yaw);
  // n perpendicular a u, del lado del carril.
  let nx = -uz;
  let nz = ux;
  const dx = ln.x - q.x;
  const dz = ln.z - q.z;
  if (dx * nx + dz * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  return { F: { ux, uz, nx, nz }, carrilN: dx * nx + dz * nz };
}

/** ¿La ruta va por la calle? (ningún punto dentro de una pared: resolveCircle no lo mueve) */
export function rutaLibre(ruta, resolve, r = 0.5) {
  for (let k = 0; k < ruta.pts.length; k += 2) {
    const q = ruta.pts[k];
    const o = resolve(q.x, q.z, r);
    if (Math.hypot(o.x - q.x, o.z - q.z) > 0.25) return false;
  }
  return true;
}

export class RobosCalle {
  constructor(game) {
    this.game = game;
    this.t = ROBO.primero;
    this.r = null;
    this._pos = new THREE.Vector3();
    this._tgt = new THREE.Vector3();
  }

  get active() {
    return !!this.r;
  }

  /** ¿Puede pasar uno ahora? */
  _tranquilo() {
    const g = this.game;
    const p = g.player;
    if (p.dead || g.state !== 'playing' || g.intro || g.storyDir?.cinematic) return false;
    if ((g.wanted?.level ?? 0) > 0 || g.missions?.active || g.persecucion?.active) return false;
    if (g.interiors?.inside) return false;
    return true;
  }

  update(dt) {
    const r = this.r;
    if (!r) {
      this.t -= dt;
      if (this.t > 0) return;
      this.t = this._tranquilo() && this.start() ? ROBO.cadaMin + this.game.world.rng.next() * (ROBO.cadaMax - ROBO.cadaMin) : ROBO.reintento;
      return;
    }
    // Una misión o la policía se meten: se corta (sin dejar nada a medias).
    if (r.fase !== 'devolver' && r.fase !== 'bolso' && (this.game.missions?.active || this.game.storyDir?.cinematic)) return this.end();
    if (r.fase === 'llega') this._llega(dt);
    else if (r.fase === 'huye') this._huye(dt);
    else if (r.fase === 'bolso') this._bolso();
    else if (r.fase === 'devolver') this._devolver(dt);
  }

  /** Arma un raponazo al frente del jugador. false si no hay a quién. */
  start() {
    const g = this.game;
    const w = g.world;
    const p = g.player;
    const cam = g.camera;
    const fx = -Math.sin(g.camRig?.yaw ?? 0);
    const fz = -Math.cos(g.camRig?.yaw ?? 0);
    const camP = { x: cam?.position?.x ?? p.x, z: cam?.position?.z ?? p.z, fx, fz };
    const lanes = new Map();
    const carril = (q) => {
      const ln = w.lanePointNear(q.x, q.z);
      lanes.set(q, ln);
      return dist2D(ln.x, ln.z, q.x, q.z);
    };
    const tried = new Set();
    for (let k = 0; k < 4; k++) {
      const q = elegirVictima(w.peds.filter((o) => !tried.has(o)), p, camP, carril);
      if (!q) return false;
      tried.add(q);
      const ln = lanes.get(q) ?? w.lanePointNear(q.x, q.z);
      const { F, carrilN } = marcoCalle(q, ln);
      const ruta = rutaRaponazo({ x: q.x, z: q.z }, F, carrilN, null, ROBO.ruta);
      if (!rutaLibre(ruta, (x, z, rr) => g.city.collision.resolveCircle(x, z, rr))) continue;
      const p0 = puntoRuta(ruta, 0);
      if (dist2D(p0.x, p0.z, p.x, p.z) < 8) continue;
      this._arma(q, F, ruta, p0);
      return true;
    }
    return false;
  }

  _arma(q, F, ruta, p0) {
    const g = this.game;
    const w = g.world;
    const seed = Math.floor(w.rng.next() * 1e6);
    const v = new VehicleEntity(w, 'moto', p0.x, p0.z, p0.yaw, { kind: 'traffic', variant: 'moto_2t', persistent: true, cruise: ROBO.crucero });
    v.driver = 'npc';
    v.setDriverRig(ladron(seed));
    const u = { vehicle: v, kind: 'moto' };
    const parrillero = ladron(seed + 977);
    w._seatPillion(u, parrillero);
    // La víctima se para (mirando el celular, de espaldas a la calle) hasta que se lo arrebatan.
    q.robado = true;
    const s = q.sim;
    s.fixed = true;
    s.mode = 'idle';
    s.speed = 0;
    s.yaw = Math.atan2(F.nx, F.nz); // (yaw 0 mira a -z: de frente al andén, de espaldas al carril)
    q.fixedActivity = 'phone';
    const bolso = bolsoMesh();
    g.scene.add(bolso);
    const plata = Math.round((ROBO.plataMin + w.rng.next() * (ROBO.plataMax - ROBO.plataMin)) / 1000) * 1000;
    this.r = { fase: 'llega', q, F, ruta, v, u, parrillero, bolso, s: 0, reach: 0, grabbed: false, lado: 0, plata, close: 0, far: 0, t: 0, item: null };
  }

  /** Donde lleva el bolso la víctima (al costado, a la altura de la cadera). */
  _cadera(q, out) {
    const pel = q.rig?.bones?.Bip01_Pelvis;
    if (pel) pel.getWorldPosition(out);
    else out.set(q.x, (q.y ?? groundHeight(q.x, q.z)) + 0.95, q.z);
    const yaw = q.sim.yaw ?? 0;
    out.x += rightX(yaw) * 0.24;
    out.z += rightZ(yaw) * 0.24;
    out.y -= 0.05;
    return out;
  }

  _llega(dt) {
    const g = this.game;
    const r = this.r;
    const { v, q, ruta } = r;
    const st = v.state;
    const cfg = ROBO.ruta;
    if (!q.alive || !g.world.peds.includes(q)) return this.end();
    const vel = velocidadRaponazo(r.s, ruta.sGrab, cfg);
    const before = puntoRuta(ruta, r.s);
    r.s = Math.min(ruta.length, r.s + vel * dt);
    const pt = puntoRuta(ruta, r.s);
    let dyaw = pt.yaw - before.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const yawRate = dt > 0 ? dyaw / dt : 0;
    st.x = pt.x;
    st.z = pt.z;
    st.y = groundHeight(pt.x, pt.z);
    st.heading = pt.yaw;
    st.forwardSpeed = vel;
    st.vx = forwardX(pt.yaw) * vel;
    st.vz = forwardZ(pt.yaw) * vel;
    st.yawRate = yawRate;
    st.throttle = r.s > ruta.sGrab ? 1 : ruta.sGrab - r.s < cfg.frena ? 0 : 0.6;
    st.wheelSpin = (st.wheelSpin ?? 0) + (vel * dt) / 0.3;
    const lt = clamp(-Math.atan((vel * yawRate) / 9.81), -0.5, 0.5);
    st.lean = (st.lean ?? 0) + (lt - (st.lean ?? 0)) * (1 - Math.exp(-6 * dt));
    v.view.sync(st, dt, g.env?.night ?? 0);
    if (v.driverRig) v.driverRig.animate(dt, { speed: 0, onGround: true, driving: 'moto', steer: st.steer, sway: st.bodyRoll });
    // El arrebato (igual que en la cinemática, sin cámara lenta).
    const lap = this._cadera(q, this._tgt);
    const d = ruta.sGrab - r.s;
    const want = d < cfg.estira && d > -2.2 ? 1 : 0;
    r.reach += (want - r.reach) * (1 - Math.exp(-(want ? 9 : 4) * dt));
    if (!r.lado || (d > cfg.estira && !r.grabbed)) r.lado = (lap.x - st.x) * rightX(st.heading) + (lap.z - st.z) * rightZ(st.heading) >= 0 ? 1 : -1;
    if (!r.grabbed && d <= cfg.agarra) this._arrebata();
    const pl = r.u.pillion;
    if (pl) {
      const ride = pl.group.userData.ride;
      if (ride) ride.speed = st.forwardSpeed;
      pl.rig.root.rotation.z = -r.lado * cfg.recuesta * r.reach * (r.grabbed ? 0.5 : 1);
      if (r.reach > 0.02) {
        const aim = r.grabbed ? this._pos.set(st.x + rightX(st.heading) * r.lado * 0.55, st.y + 1.75, st.z + rightZ(st.heading) * r.lado * 0.55) : lap;
        pl.rig.reachTo?.(r.lado, aim, r.reach);
      }
      pl.rig.animate(dt, { speed: 0, onGround: true, driving: 'moto', handsFree: true });
    }
    this._bolsoEnMano(lap);
    // Ya va por el carril: se vuelve tráfico que huye.
    if (r.s >= ruta.length - 0.5) this._aHuir();
  }

  _bolsoEnMano(lap) {
    const r = this.r;
    const st = r.v.state;
    const pl = r.u.pillion;
    if (r.grabbed && pl) {
      const hand = pl.rig.bones?.[r.lado < 0 ? 'Bip01_L_Hand' : 'Bip01_R_Hand'];
      if (hand) hand.getWorldPosition(r.bolso.position);
      else r.bolso.position.set(st.x, st.y + 1.3, st.z);
      r.bolso.position.y -= 0.12;
      r.bolso.rotation.set(0.3, st.heading, 0);
      r.bolso.visible = pl.rig.root.visible;
    } else if (lap) {
      r.bolso.position.copy(lap);
      r.bolso.rotation.set(0, r.q.sim.yaw ?? 0, 0);
    }
  }

  _arrebata() {
    const g = this.game;
    const r = this.r;
    const q = r.q;
    r.grabbed = true;
    q.fixedActivity = null;
    q.idleClip = 'idle_look';
    g.dialogue?.speak(q, 'robo');
    // Alguno de los que vieron grita también.
    let n = 0;
    for (const o of g.world.peds) {
      if (o === q || !o.alive || o.faction !== 'civil' || n >= 1) continue;
      if (dist2D(o.x, o.z, q.x, q.z) > 25) continue;
      if (g.dialogue?.speak(o, 'robo_testigo')) n++;
    }
    g.hud?.help?.('¡Raponazo! Persigue la moto para recuperar el bolso.', 5);
  }

  /** La moto entra al tráfico y huye a toda. */
  _aHuir() {
    const g = this.game;
    const w = g.world;
    const r = this.r;
    const v = r.v;
    const s = v.state;
    const ln = w.lanePointNear(s.x, s.z);
    let { from, to } = ln;
    // Que siga para donde iba (si la vía es de doble sentido).
    const dyaw = Math.atan2(Math.sin(ln.yaw - s.heading), Math.cos(ln.yaw - s.heading));
    if (Math.abs(dyaw) > Math.PI / 2 && w.graph?.link?.(to, from)) [from, to] = [to, from];
    v.agent = { from, to, next: null };
    v.fugitivo = true;
    v.panic = 5;
    w.vehicles.push(v);
    r.fase = 'huye';
    r.close = 0;
    r.far = 0;
  }

  _huye(dt) {
    const g = this.game;
    const w = g.world;
    const r = this.r;
    const v = r.v;
    const s = v.state;
    const p = g.player;
    // La reciclaron por lejos o se fue del todo: se volaron.
    if (!w.vehicles.includes(v)) return this._escapo();
    const pl = r.u.pillion;
    if (pl && (v.driver !== 'npc' || s.health <= 0 || s.destroyed || s.fallen)) this._bajaParrillero();
    if (fugitivoCaido(v)) return this._suelta(false);
    if (v.driver === 'npc') v.panic = Math.max(v.panic ?? 0, 5);
    if (r.u.pillion) {
      const pl2 = r.u.pillion;
      const ride = pl2.group.userData.ride;
      const base = v.view.group.userData.ride;
      if (ride && base) ride.speed = base.speed;
      const show = v.view.group.visible && dist2D(s.x, s.z, g.camera.position.x, g.camera.position.z) < 120;
      pl2.rig.root.visible = show;
      pl2.rig.root.rotation.z *= Math.exp(-4 * dt);
      if (show) pl2.rig.animate(dt, { speed: 0, onGround: true, driving: 'moto', handsFree: true });
    }
    this._bolsoEnMano(null);
    const d = dist2D(s.x, s.z, p.x, p.z);
    const rr = pasoRendicion(r.close, d, dt);
    r.close = rr.t;
    if (rr.rendido) return this._suelta(true);
    r.far = d > PERSECUCION.lejos ? r.far + dt : 0;
    if (r.far > PERSECUCION.lejosT) return this._escapo();
    g.effects?.setMarker?.('robo', this._pos.set(s.x, groundHeight(s.x, s.z), s.z), 0xff4d3d, 3.5);
  }

  /** El parrillero se baja de la moto caída y sale corriendo. */
  _bajaParrillero() {
    const g = this.game;
    const w = g.world;
    const r = this.r;
    const s = r.v.state;
    w._clearPillion(r.u);
    const off = g.city.collision.resolveCircle(s.x + Math.cos(s.heading) * 1.2, s.z - Math.sin(s.heading) * 1.2, PED.radius);
    const o = w.spawnPedAt(off.x, off.z, { outfit: 'gang', faction: 'banda', health: 90, look: r.parrillero });
    o.sim.mode = 'flee';
    o.sim.fleeFrom = { x: g.player.x, z: g.player.z };
    o.sim.timer = 12;
  }

  /** Lo pararon: suelta el bolso al lado de la moto. */
  _suelta(rendido) {
    const g = this.game;
    const w = g.world;
    const r = this.r;
    const v = r.v;
    const s = v.state;
    if (rendido && v.driver === 'npc') {
      s.forwardSpeed *= 0.3;
      s.vx *= 0.3;
      s.vz *= 0.3;
      if (r.u.pillion) this._bajaParrillero();
      w.ejectDriver(v, { x: g.player.x, z: g.player.z });
    } else if (r.u.pillion) this._bajaParrillero();
    v.persistent = false;
    v.fugitivo = false;
    g.effects?.removeMarker?.('robo');
    const h = s.heading ?? 0;
    const at = g.city.collision.resolveCircle(s.x - forwardZ(h) * 2, s.z + forwardX(h) * 2, 0.6);
    r.bolso.visible = false;
    const it = g.pickups.add('cash', at.x, at.z, 0);
    it.life = Infinity;
    it.onCollect = () => {
      this._recogido();
    };
    r.item = it;
    r.fase = 'bolso';
    g.hud?.help?.(rendido ? '¡Se rindieron! Recoge el bolso que soltaron.' : '¡Los tumbaste! Recoge el bolso.', 5);
  }

  _bolso() {
    const g = this.game;
    const r = this.r;
    const it = r.item;
    if (!it) return this.end();
    if (!g.pickups.items.includes(it)) {
      // (onCollect ya pasó a 'devolver'; si no, se perdió.)
      if (r.fase === 'bolso') this.end();
      return;
    }
    g.effects?.setMarker?.('robo', this._pos.set(it.x, it.y ?? groundHeight(it.x, it.z), it.z), 0xffd200, 3);
  }

  _recogido() {
    const g = this.game;
    const r = this.r;
    if (!r) return;
    r.item = null;
    r.fase = 'devolver';
    r.t = ROBO.devolverT;
    if (r.q.alive && g.world.peds.includes(r.q)) g.hud?.help?.('Tienes el bolso. Devuélveselo a la dueña o quédate con la plata.', 6);
    else this._seQueda();
  }

  _devolver(dt) {
    const g = this.game;
    const r = this.r;
    const q = r.q;
    const p = g.player;
    if (!q.alive || !g.world.peds.includes(q)) return this._seQueda();
    r.t -= dt;
    if (r.t <= 0) return this._seQueda();
    g.effects?.setMarker?.('robo', this._pos.set(q.x, q.y ?? groundHeight(q.x, q.z), q.z), 0x3ddc84, 2.6);
    if (!p.inVehicle && !p.dead && dist2D(q.x, q.z, p.x, p.z) < ROBO.devolverR) {
      g.dialogue?.speak(q, 'robo_gracias');
      g.addMoney?.(ROBO.premio);
      g.hud?.toast?.(`Le devolviste el bolso: +${pesos(ROBO.premio)}`, 4);
      this.end();
    }
  }

  _seQueda() {
    const g = this.game;
    g.addMoney?.(this.r.plata);
    g.hud?.toast?.(`Te quedaste con la plata del bolso: +${pesos(this.r.plata)}`, 4);
    this.end();
  }

  _escapo() {
    this.game.hud?.toast?.('Se volaron con el bolso', 3);
    this.end();
  }

  /** Lo suelta todo (partida nueva, misión, o terminó). */
  end() {
    const r = this.r;
    if (!r) return;
    const g = this.game;
    const w = g.world;
    g.effects?.removeMarker?.('robo');
    const q = r.q;
    if (q && w.peds.includes(q)) {
      q.robado = false;
      q.sim.fixed = false;
      q.fixedActivity = null;
      if (q.alive) q.sim.mode = 'idle';
      q.sim.timer = 2;
    }
    const v = r.v;
    if (v) {
      v.persistent = false;
      v.fugitivo = false;
      // Si nunca entró al tráfico, la moto del guion se quita.
      if (!w.vehicles.includes(v)) {
        w._clearPillion(r.u);
        v.dispose();
      }
    }
    if (r.item) r.item.life = 0;
    r.bolso.removeFromParent();
    r.bolso.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    this.r = null;
  }

  /** Partida nueva: sin robo en curso y el primero a su tiempo. */
  reset() {
    this.end();
    this.t = ROBO.primero;
  }
}
