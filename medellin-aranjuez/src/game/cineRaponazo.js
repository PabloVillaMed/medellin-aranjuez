// El raponazo de la cinemática de entrada (game/storyDirector.js playIntro):
// una moto con piloto y parrillero llega por la calle de la tienda, se sube
// al andén junto a la abuela, el parrillero le arranca el bolso con la plata
// del día y se van acelerando. La moto no es del tráfico: la mueve este
// guion por una ruta fija (en el marco de la fachada de la tienda) con un
// perfil de velocidad, y el director pone la cámara lenta mientras pasa.

import * as THREE from 'three';
import { groundHeight } from '../sim/terrain.js';
import { clamp, forwardX, forwardZ, rightX, rightZ } from '../sim/math.js';
import { makeRng } from '../sim/rng.js';
import { randomLook } from '../render/characterRig.js';
import { VehicleEntity } from './world.js';

export const RAPONAZO = {
  /** Ruta en el marco de la fachada (u a lo largo del andén, n hacia la calle), en m desde la silla. */
  llega: 42, // de dónde sale (u)
  vaHasta: -45, // hasta dónde llega (u)
  pasaN: 1.05, // qué tan cerca de la silla pasa (n) cuando arrebata
  carrilMin: 3.6,
  carrilMax: 7,
  /** Velocidades (m/s): llegando, al arrebatar y la de la huida; frena y acelera en estos m. */
  vLlega: 15,
  vArrebata: 5.5,
  vHuye: 21,
  frena: 13,
  acelera: 7.5, // m/s²
  /** El parrillero va estos m detrás del centro de la moto (sim/policeAI.js POLICE_MOTO.pillionBack). */
  atras: 0.42,
  /** El brazo (medido desde el parrillero): empieza a estirarse a estos m antes y agarra a estos m del bolso. */
  estira: 3.2,
  agarra: 0.12,
  /** Cuánto se recuesta hacia afuera (rad) para alcanzarlo. */
  recuesta: 0.42,
  /** Cámara lenta mientras la moto está a menos de estos m del bolso (y cuánto). */
  lentoAntes: 5,
  lentoDespues: 3.5,
  lento: 0.22,
};

/** Punto de la curva de Catmull-Rom entre p1 y p2. */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

/**
 * La ruta de la moto (polilínea suave en coordenadas del mundo) y la
 * distancia a lo largo de ella del punto donde arrebata.
 * `seat`: la silla {x, z}; `F`: marco de la fachada {nx, nz, ux, uz};
 * `carrilN`: a cuántos m de la silla (en n) va el carril; `santi`: dónde está Santi {u, n} (o null: nadie que esquivar).
 */
export function rutaRaponazo(seat, F, carrilN = 5, santi = { u: -2.2, n: 1.35 }, cfg = RAPONAZO) {
  const nL = clamp(carrilN, cfg.carrilMin, cfg.carrilMax);
  const W = (u, n) => ({ x: seat.x + F.ux * u + F.nx * n, z: seat.z + F.uz * u + F.nz * n });
  // Viene por el carril desde +u, se abre hacia el andén, pasa pegada a la
  // silla, esquiva a Santi por fuera y vuelve al carril.
  const llave = [
    [cfg.llega, nL],
    [cfg.llega * 0.4, nL],
    [5, Math.max(cfg.pasaN + 0.8, nL * 0.45)],
    [1.6, cfg.pasaN + 0.1],
    [0, cfg.pasaN],
    // (El arrebato se mide en el parrillero, que va detrás: la moto sigue pegada un poco más.)
    [-cfg.atras - 0.3, cfg.pasaN + 0.15],
    // Sin Santi (los raponazos de la calle, game/robosCalle.js) vuelve derecho al carril.
    ...(santi
      ? [
          [santi.u + 0.6, santi.n + 1.25],
          [santi.u - 1.4, santi.n + 2.3],
          [santi.u - 6, nL],
        ]
      : [
          [-3.5, cfg.pasaN + 1.1],
          [-10, nL],
        ]),
    [cfg.vaHasta * 0.4, nL],
    [cfg.vaHasta, nL],
  ].map(([u, n]) => W(u, n));
  const pts = [];
  let sGrab = 0;
  let L = 0;
  const grabAt = 4; // índice de la llave del arrebato
  for (let i = 0; i < llave.length - 1; i++) {
    const p0 = llave[Math.max(0, i - 1)];
    const p3 = llave[Math.min(llave.length - 1, i + 2)];
    const steps = 10;
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const q = k === 0 ? llave[i] : catmull(p0, llave[i], llave[i + 1], p3, k / steps);
      if (pts.length) L += Math.hypot(q.x - pts[pts.length - 1].x, q.z - pts[pts.length - 1].z);
      q.s = L;
      pts.push(q);
    }
    if (i + 1 === grabAt) sGrab = L + cfg.atras;
  }
  return { pts, length: L, sGrab };
}

/** Velocidad (m/s) de la moto a `s` m de la salida, con el arrebato en `sGrab`. */
export function velocidadRaponazo(s, sGrab, cfg = RAPONAZO) {
  if (s <= sGrab) {
    const k = clamp((sGrab - s) / cfg.frena, 0, 1);
    return cfg.vArrebata + (cfg.vLlega - cfg.vArrebata) * k;
  }
  // Acelera parejo: v² = v0² + 2·a·d.
  return Math.min(cfg.vHuye, Math.sqrt(cfg.vArrebata ** 2 + 2 * cfg.acelera * (s - sGrab)));
}

/** Punto y rumbo de la ruta a `s` m. */
export function puntoRuta(ruta, s) {
  const P = ruta.pts;
  s = clamp(s, 0, ruta.length);
  let lo = 0;
  let hi = P.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (P[m].s <= s) lo = m;
    else hi = m;
  }
  const A = P[lo];
  const B = P[hi];
  const k = B.s > A.s ? (s - A.s) / (B.s - A.s) : 0;
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  return { x: A.x + dx * k, z: A.z + dz * k, yaw: Math.atan2(-dx, -dz) };
}

/** Escala de tiempo (cámara lenta) según dónde va la moto respecto al bolso. */
export function lentoRaponazo(s, sGrab, cfg = RAPONAZO) {
  const d = s - sGrab;
  if (d < -cfg.lentoAntes - 2 || d > cfg.lentoDespues + 2) return 1;
  const entra = clamp((d + cfg.lentoAntes + 2) / 2, 0, 1);
  const sale = clamp((cfg.lentoDespues + 2 - d) / 2, 0, 1);
  return 1 - (1 - cfg.lento) * Math.min(entra, sale);
}

/** Un aspecto de pandillero hombre (las semillas son fijas: siempre los mismos dos). */
export function ladron(seed) {
  for (let k = 0; k < 40; k++) {
    const look = randomLook(makeRng(seed + k * 7919), 'gang');
    if (!look.female) return look;
  }
  return randomLook(makeRng(seed), 'gang');
}

/** El bolso de la plata del día (tela oscura con correa). */
export function bolsoMesh() {
  const g = new THREE.Group();
  const tela = new THREE.MeshStandardMaterial({ color: 0x5a2f1c, roughness: 0.85 });
  const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.09), tela);
  const correa = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16, Math.PI), tela);
  correa.position.y = 0.08;
  const broche = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.095), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.6, roughness: 0.4 }));
  broche.position.y = 0.04;
  g.add(cuerpo, correa, broche);
  return g;
}

export class MotoRaponazo {
  /**
   * `game`: el juego; `seat`: la silla de la abuela {x, z, yaw}; `F`: marco de
   * la fachada; `abuela`: su CharacterRig; `santi`: dónde se para Santi {x, z}.
   */
  constructor(game, { seat, F, abuela, santi }) {
    this.game = game;
    this.abuela = abuela;
    this.seat = seat;
    const w = game.world;
    const ln = w.lanePointNear(seat.x + F.nx * 5, seat.z + F.nz * 5);
    const carrilN = (ln.x - seat.x) * F.nx + (ln.z - seat.z) * F.nz;
    const su = { u: (santi.x - seat.x) * F.ux + (santi.z - seat.z) * F.uz, n: (santi.x - seat.x) * F.nx + (santi.z - seat.z) * F.nz };
    this.ruta = rutaRaponazo(seat, F, carrilN, su);
    const p0 = puntoRuta(this.ruta, 0);
    this.v = new VehicleEntity(w, 'moto', p0.x, p0.z, p0.yaw, { kind: 'traffic', variant: 'moto_2t', persistent: true });
    this.v.driver = 'npc';
    this.v.setDriverRig(ladron(4021));
    // El parrillero, sentado atrás con los puntos de apoyo del puesto de atrás (world._seatPillion).
    this.u = { vehicle: this.v };
    w._seatPillion(this.u, ladron(1310));
    this.v.view.group.visible = false;
    this.s = 0;
    this.started = false;
    this.grabbed = false;
    this.reach = 0;
    this.bolso = bolsoMesh();
    game.scene.add(this.bolso);
    this._pos = new THREE.Vector3();
    this._tgt = new THREE.Vector3();
  }

  /** Metros que faltan para el bolso (negativo: ya pasó). */
  get alBolso() {
    return this.ruta.sGrab - this.s;
  }

  /** La escala de tiempo que pide (cámara lenta mientras arrebata). */
  get lento() {
    return this.started ? lentoRaponazo(this.s, this.ruta.sGrab) : 1;
  }

  start() {
    this.started = true;
    this.v.view.group.visible = true;
  }

  /** Donde va el bolso en el regazo de la abuela. */
  _regazo(out) {
    const s = this.seat;
    const pel = this.abuela?.bones?.Bip01_Pelvis;
    if (pel && this.abuela.root.visible) {
      pel.getWorldPosition(out);
      out.x += forwardX(s.yaw) * 0.26;
      out.z += forwardZ(s.yaw) * 0.26;
      out.y += 0.14;
    } else out.set(s.x + forwardX(s.yaw) * 0.3, groundHeight(s.x, s.z) + 0.62, s.z + forwardZ(s.yaw) * 0.3);
    return out;
  }

  /** Un paso (dt ya en tiempo de la escena: con la cámara lenta aplicada). */
  update(dt, night = 0) {
    const v = this.v;
    const st = v.state;
    if (this.started) {
      const vel = velocidadRaponazo(this.s, this.ruta.sGrab);
      const before = puntoRuta(this.ruta, this.s);
      this.s = Math.min(this.ruta.length, this.s + vel * dt);
      const p = puntoRuta(this.ruta, this.s);
      let dyaw = p.yaw - before.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      const yawRate = dt > 0 ? dyaw / dt : 0;
      st.x = p.x;
      st.z = p.z;
      st.y = groundHeight(p.x, p.z);
      st.heading = p.yaw;
      st.forwardSpeed = vel;
      st.vx = forwardX(p.yaw) * vel;
      st.vz = forwardZ(p.yaw) * vel;
      st.yawRate = yawRate;
      st.throttle = this.s > this.ruta.sGrab ? 1 : this.alBolso < RAPONAZO.frena ? 0 : 0.6;
      st.wheelSpin = (st.wheelSpin ?? 0) + (vel * dt) / 0.3;
      // Recostada hacia adentro de la curva (como en sim/vehiclePhysics.js).
      const lt = clamp(-Math.atan((vel * yawRate) / 9.81), -0.5, 0.5);
      st.lean = (st.lean ?? 0) + (lt - (st.lean ?? 0)) * (1 - Math.exp(-6 * dt));
    }
    // Al final de la calle se pierde de vista.
    if (this.started && this.s >= this.ruta.length) v.view.group.visible = false;
    v.view.sync(st, dt, night);
    const show = v.view.group.visible;
    if (v.driverRig) {
      v.driverRig.root.visible = show;
      if (show) v.driverRig.animate(dt, { speed: 0, onGround: true, driving: 'moto', steer: st.steer, sway: st.bodyRoll });
    }
    const pl = this.u.pillion;
    if (pl) {
      pl.rig.root.visible = show;
      const ride = pl.group.userData.ride;
      if (ride) ride.speed = st.forwardSpeed;
      if (show) pl.rig.animate(dt, { speed: 0, onGround: true, driving: 'moto', handsFree: true });
    }
    // El bolso: en el regazo hasta que el parrillero lo agarra; después, en su mano.
    const lap = this._regazo(this._tgt);
    const d = this.alBolso;
    const R = RAPONAZO;
    const want = this.started && d < R.estira && d > -2.2 ? 1 : 0;
    this.reach += (want - this.reach) * (1 - Math.exp(-(want ? 9 : 4) * dt));
    // ¿De qué lado le queda la abuela? (derecha de la moto: positivo)
    // (Se decide una vez, cuando empieza a estirarse, para que no cambie de mano al pasar.)
    if (!this.lado || (d > R.estira && !this.grabbed)) this.lado = (lap.x - st.x) * rightX(st.heading) + (lap.z - st.z) * rightZ(st.heading) >= 0 ? 1 : -1;
    const side = this.lado;
    if (!this.grabbed && this.started && d <= R.agarra) this.grabbed = true;
    // Se recuesta hacia el lado del bolso para alcanzarlo.
    if (pl) pl.rig.root.rotation.z = -side * R.recuesta * this.reach * (this.grabbed ? 0.5 : 1);
    if (pl && show && this.reach > 0.02) {
      // Antes de agarrarlo, la mano va al bolso; después lo levanta a la altura del hombro.
      const aim = this.grabbed ? this._pos.set(st.x + rightX(st.heading) * side * 0.55, st.y + 1.75, st.z + rightZ(st.heading) * side * 0.55) : lap;
      pl.rig.reachTo?.(side, aim, this.reach);
    }
    if (this.grabbed && pl) {
      const hand = pl.rig.bones?.[side < 0 ? 'Bip01_L_Hand' : 'Bip01_R_Hand'];
      this.bolso.visible = show;
      if (hand) hand.getWorldPosition(this.bolso.position);
      else this.bolso.position.set(st.x, st.y + 1.3, st.z);
      this.bolso.position.y -= 0.12;
      this.bolso.rotation.set(0.3, st.heading, 0);
    } else {
      this.bolso.position.copy(lap);
      this.bolso.rotation.set(0, this.seat.yaw, 0);
    }
  }

  dispose() {
    this.game.world._clearPillion(this.u);
    this.v.dispose();
    this.bolso.removeFromParent();
    this.bolso.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
}
