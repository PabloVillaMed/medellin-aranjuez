// Niños en bicicleta por los andenes y las cuadras del barrio (v3.22.2). Van
// por la misma lógica de los peatones (sim/pedAI.js: andén, esquinas, cruces,
// huir de un susto) pero más rápido, montados en una cicla con la postura de
// la moto (characterRig lee group.userData.ride) y pedaleando: los pedales
// giran y los pies van sobre ellos. No son blancos: los carros no los
// atropellan ni el combate los toca; si algo los asusta, salen pedaleando.

import * as THREE from 'three';
import { CharacterRig, randomLook } from '../render/characterRig.js';
import { skipWhenHidden } from '../render/staticScene.js';
import { createPed, stepPed } from '../sim/pedAI.js';
import { dist2D } from '../sim/math.js';
import { groundHeight } from '../sim/terrain.js';
import { CICLA, deDia, gira, inclinacion, pedales } from '../sim/bicis.js';

const COLORES = [0xd8282f, 0x1f6fd1, 0x2aa84a, 0xf2c230, 0xe46fae, 0x202020, 0xf07b1e, 0x7a3fc0];
let _mallas = null;

function mallas() {
  if (_mallas) return _mallas;
  const R = CICLA.rueda;
  const llanta = new THREE.TorusGeometry(R - 0.025, 0.025, 6, 18);
  llanta.rotateY(Math.PI / 2);
  const rayos = new THREE.CylinderGeometry(0.006, 0.006, (R - 0.04) * 2, 4);
  const tubo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
  const negro = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.85 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.8 });
  const sillin = new THREE.BoxGeometry(0.1, 0.04, 0.22);
  const puno = new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6);
  puno.rotateZ(Math.PI / 2);
  const pedal = new THREE.BoxGeometry(0.08, 0.02, 0.05);
  _mallas = { llanta, rayos, tubo, negro, metal, sillin, puno, pedal, marcos: new Map() };
  return _mallas;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Un tubo de `a` a `b` (marco de la cicla). */
function tubo(m, mat, a, b, r = 1) {
  const t = new THREE.Mesh(m.tubo, mat);
  _a.set(a[0], a[1], a[2]);
  _b.set(b[0], b[1], b[2]);
  t.position.copy(_a).add(_b).multiplyScalar(0.5);
  t.scale.set(r, _a.distanceTo(_b), r);
  t.quaternion.setFromUnitVectors(_up, _b.sub(_a).normalize());
  return t;
}

/** La cicla: grupo con ruedas, biela y manubrio que se mueven; `cuerpo.userData.ride` para el niño (que va dentro de `cuerpo`). */
export function crearCicla(color) {
  const m = mallas();
  let mat = m.marcos.get(color);
  if (!mat) m.marcos.set(color, (mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3 })));
  const C = CICLA;
  const R = C.rueda;
  const g = new THREE.Group();
  const cuerpo = new THREE.Group(); // se inclina en las curvas
  g.add(cuerpo);
  const ruedas = [];
  for (const z of [C.atras, C.adelante]) {
    const w = new THREE.Group();
    w.position.set(0, R, z);
    w.add(new THREE.Mesh(m.llanta, m.negro));
    for (let k = 0; k < 3; k++) {
      const r = new THREE.Mesh(m.rayos, m.metal);
      r.rotation.x = (k * Math.PI) / 3;
      w.add(r);
    }
    ruedas.push(w);
  }
  cuerpo.add(ruedas[0]);
  const B = C.biela;
  const S = C.sillin;
  const cab = [0, 0.74, C.manubrio.z - 0.07]; // tubo de dirección
  cuerpo.add(
    tubo(m, mat, [0, B.y, B.z], [0, S.y - 0.04, S.z - 0.02], 1.2),
    tubo(m, mat, [0, S.y - 0.1, S.z - 0.03], cab, 1.1),
    tubo(m, mat, [0, B.y, B.z], [0, cab[1] - 0.08, cab[2] + 0.02], 1.3),
    tubo(m, mat, [0, B.y, B.z], [0.04, R, C.atras], 0.8),
    tubo(m, mat, [0, S.y - 0.08, S.z - 0.02], [0.04, R, C.atras], 0.8),
  );
  const asiento = new THREE.Mesh(m.sillin, m.negro);
  asiento.position.set(0, S.y, S.z);
  cuerpo.add(asiento);
  // Dirección: horquilla, rueda delantera y manubrio giran juntos.
  const dir = new THREE.Group();
  dir.position.set(0, 0, cab[2]);
  const M = C.manubrio;
  dir.add(tubo(m, mat, [0, cab[1], 0], [0.03, R, C.adelante - cab[2]], 1), tubo(m, m.metal, [0, cab[1], 0], [0, M.y, M.z - cab[2]], 0.9));
  dir.add(tubo(m, m.metal, [-M.ancho - 0.04, M.y, M.z - cab[2]], [M.ancho + 0.04, M.y, M.z - cab[2]], 0.8));
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(m.puno, m.negro);
    p.position.set(s * M.ancho, M.y, M.z - cab[2]);
    dir.add(p);
  }
  ruedas[1].position.z = C.adelante - cab[2];
  dir.add(ruedas[1]);
  cuerpo.add(dir);
  // Biela con sus pedales.
  const biela = new THREE.Group();
  biela.position.set(0, B.y, B.z);
  const pedalesM = [];
  for (const s of [-1, 1]) {
    const brazo = tubo(m, m.metal, [s * 0.05, 0, 0], [s * B.pedal, -B.largo * s, 0], 0.6);
    biela.add(brazo);
    const p = new THREE.Mesh(m.pedal, m.negro);
    cuerpo.add(p);
    pedalesM.push(p);
  }
  cuerpo.add(biela);
  cuerpo.userData.ride = {
    seatY: S.y,
    seatZ: S.z,
    grips: [
      { x: -M.ancho, y: M.y, z: M.z },
      { x: M.ancho, y: M.y, z: M.z },
    ],
    pegs: pedales(0),
    pass: { z: S.z + 0.2, y: S.y },
    speed: 0,
    lean: 0,
    steer: 0,
  };
  return { group: g, cuerpo, ruedas, dir, biela, pedalesM };
}

export class Bicis {
  constructor(world) {
    this.world = world;
    this.ninos = [];
    this.t = 0;
  }

  _spawn(px, pz) {
    const w = this.world;
    const near = w.blocksNear(px, pz, 90);
    if (!near.length) return;
    for (let tries = 0; tries < 12; tries++) {
      const b = near[Math.floor(w.rng.next() * near.length)];
      const sim = createPed(b, w.rng, { faction: 'nino' });
      const d = dist2D(sim.x, sim.z, px, pz);
      if (d < 30 || d > 90 || w.city.collision.pointBlocked(sim.x, sim.z)) continue;
      const [v0, v1] = CICLA.velocidad;
      sim.walkSpeed = v0 + w.rng.next() * (v1 - v0);
      const look = randomLook(w.rng, 'civil');
      look.scale = CICLA.escala;
      const rig = new CharacterRig(look);
      const bici = crearCicla(COLORES[Math.floor(w.rng.next() * COLORES.length)]);
      bici.cuerpo.add(rig.root);
      rig.root.position.set(0, 0, CICLA.sillin.z);
      w.scene.add(bici.group);
      this.ninos.push({ sim, rig, bici, th: w.rng.next() * 6, yaw0: null, lean: 0 });
      return;
    }
  }

  _quitar(n) {
    n.rig.dispose();
    n.bici.group.removeFromParent();
    this.ninos.splice(this.ninos.indexOf(n), 1);
  }

  update(dt, player) {
    const w = this.world;
    const hora = w.game?.env?.timeOfDay;
    const quiere = deDia(hora) ? Math.min(CICLA.cuantos, Math.round((w.quality?.peds ?? 40) / 12)) : 0;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1.5;
      for (const n of [...this.ninos]) if (dist2D(n.sim.x, n.sim.z, player.x, player.z) > 130) this._quitar(n);
      if (this.ninos.length < quiere) this._spawn(player.x, player.z);
      else if (this.ninos.length > quiere) {
        // De noche se van a la casa (los que no se ven).
        const lejos = this.ninos.find((n) => dist2D(n.sim.x, n.sim.z, player.x, player.z) > 45);
        if (lejos) this._quitar(lejos);
      }
    }
    const cam = w.game.camera.position;
    for (const n of this.ninos) {
      const s = n.sim;
      const x0 = s.x;
      const z0 = s.z;
      stepPed(s, dt, w.pedWorld);
      // Paradas cortas (un niño no se queda quieto mucho rato).
      if (s.mode === 'idle' && s.timer > 2.5) s.timer = 1 + Math.random() * 1.5;
      // Un carro encima: se hace a un lado en vez de dejarse atropellar.
      for (const v of w.vehicles) {
        const vs = v.state;
        if (Math.abs(vs.x - s.x) > 3 || Math.abs(vs.z - s.z) > 3) continue;
        const dx = s.x - vs.x;
        const dz = s.z - vs.z;
        const l = Math.hypot(dx, dz) || 1;
        if (l < 2.2) {
          s.x += (dx / l) * (2.2 - l);
          s.z += (dz / l) * (2.2 - l);
        }
      }
      const ds = Math.hypot(s.x - x0, s.z - z0);
      const vel = dt > 0 ? ds / dt : 0;
      const yawRate = n.yaw0 == null || dt <= 0 ? 0 : -Math.atan2(Math.sin(s.yaw - n.yaw0), Math.cos(s.yaw - n.yaw0)) / dt;
      n.yaw0 = s.yaw;
      n.lean += (inclinacion(vel, yawRate) - n.lean) * (1 - Math.exp(-5 * dt));
      n.th += gira(ds);
      const g = n.bici.group;
      const y = groundHeight(s.x, s.z);
      g.position.set(s.x, y, s.z);
      g.rotation.y = s.yaw;
      const dc = dist2D(s.x, s.z, cam.x, cam.z);
      const visible = dc < (w.quality?.pedDraw ?? 60);
      g.visible = visible;
      skipWhenHidden(g);
      if (!visible) continue;
      const b = n.bici;
      const ride = b.cuerpo.userData.ride;
      ride.speed = vel;
      ride.lean = n.lean;
      ride.steer = Math.max(-1, Math.min(1, yawRate * 0.6));
      pedales(n.th, ride.pegs);
      // Parado con el pie en el piso, la cicla se ladea hacia ese pie (characterRig escribe ride.apoyo).
      const apoyo = (ride.apoyoVivo ?? 0) > 0 ? (ride.apoyo ?? 0) : 0;
      if (ride.apoyoVivo > 0) ride.apoyoVivo--;
      n.apoyo = (n.apoyo ?? 0) + (apoyo - (n.apoyo ?? 0)) * (1 - Math.exp(-4 * dt));
      b.cuerpo.rotation.z = n.lean + n.apoyo;
      b.dir.rotation.y = -ride.steer * 0.35;
      const giro = n.th * CICLA.plato;
      b.ruedas[0].rotation.x = -giro;
      b.ruedas[1].rotation.x = -giro;
      b.biela.rotation.x = -n.th;
      for (let i = 0; i < 2; i++) b.pedalesM[i].position.set(ride.pegs[i].x, ride.pegs[i].y, ride.pegs[i].z);
      n.rig.setShadow(dc < (w.quality?.shadowChars ?? 25));
      n.rig.animate(dt, { speed: 0, onGround: true, driving: 'moto', steer: ride.steer, sway: 0 });
    }
  }

  dispose() {
    for (const n of [...this.ninos]) this._quitar(n);
  }
}
