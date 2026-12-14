// La caída del jugador al irse al piso desde la moto (o al tirarse de un
// vehículo en marcha), v3.24.0: sale despedido, rueda por el piso y se para.
// Las cuentas están en sim/caidaMoto.js; aquí se llevan al personaje y al
// estado del jugador. Mientras dura no hay control (Game.updatePlaying).

import * as THREE from 'three';
import { CAIDA, iniciarCaida, pasoCaida } from '../sim/caidaMoto.js';
import { createPlayerState } from '../sim/playerController.js';
import { groundHeight } from '../sim/terrain.js';

/** Altura del eje sobre el que rueda el cuerpo tendido (m sobre el piso). */
const EJE = 0.16;

const _q = new THREE.Quaternion();
const _qy = new THREE.Quaternion();
const _qr = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _Z = new THREE.Vector3(0, 0, 1);
const _w = new THREE.Vector3();
/** Huesos que no deben quedar bajo el piso mientras rueda. */
const PUNTOS = ['Bip01_Head', 'Bip01_Pelvis', 'Bip01_Spine2', 'Bip01_L_Hand', 'Bip01_R_Hand', 'Bip01_L_Forearm', 'Bip01_R_Forearm', 'Bip01_L_Foot', 'Bip01_R_Foot', 'Bip01_L_Calf', 'Bip01_R_Calf'];
/** Lo mínimo que queda cada hueso sobre el piso (el grosor del cuerpo). */
const HOLGURA = 0.06;

export class CaidaJugador {
  constructor(game) {
    this.g = game;
    this.c = null;
  }

  get activa() {
    return !!this.c;
  }

  /**
   * Empieza la caída del jugador, que ya se bajó (exitVehicle): `s` es el
   * estado del vehículo del que sale, `lado` hacia donde cae la moto y `vel`
   * la velocidad con que sale (si no, la del vehículo).
   */
  empezar(s, lado = 0, vel = null) {
    const p = this.g.player;
    // Sale despedido desde el asiento (no desde el lado, donde lo dejó exitVehicle).
    const r = this.g.city.collision.resolveCircle(s.x, s.z, 0.35);
    const y = Math.max(s.y, groundHeight(r.x, r.z, s.y + 0.5)) + 0.7;
    this.c = iniciarCaida(r.x, y, r.z, vel?.vx ?? s.vx ?? 0, vel?.vz ?? s.vz ?? 0, s.heading, lado);
    if (this.g.scene && p.rig.root.parent !== this.g.scene) this.g.scene.add(p.rig.root);
    p.aiming = false;
    return this.c;
  }

  /** Cuadro de la caída (en vez de caminar). Devuelve true mientras sigue. */
  update(dt) {
    const c = this.c;
    if (!c) return false;
    const g = this.g;
    const p = g.player;
    const col = g.city.collision;
    const fase = pasoCaida(c, dt, {
      suelo: (x, z) => groundHeight(x, z, c.y + 0.5),
      choque: (x, z, r) => col.resolveCircle(x, z, r),
    });
    const st = p.state;
    st.pos.x = c.x;
    st.pos.y = c.y;
    st.pos.z = c.z;
    st.speed = Math.hypot(c.vx, c.vz);
    // El cuerpo va de través al camino: su eje largo (z del personaje) perpendicular al avance.
    const yaw = c.rumbo + Math.PI / 2;
    st.yaw = yaw;
    if (p.dead) {
      this.terminar(true);
      return false;
    }
    p.rig.animate(dt, { dead: c.tumbado > 0.5 && fase !== 'pararse', speed: 0, onGround: fase !== 'aire' || c.tumbado > 0.5 });
    // Vuelta de tronco alrededor del eje largo del cuerpo, a EJE sobre el piso.
    const roll = c.rueda * c.tumbado;
    _qy.setFromAxisAngle(_Y, yaw);
    _qr.setFromAxisAngle(_Z, roll);
    _q.copy(_qy).multiply(_qr);
    const root = p.rig.root;
    root.quaternion.copy(_q);
    const h = EJE * c.tumbado;
    _v.set(0, h, 0).applyQuaternion(_q);
    root.position.set(c.x - _v.x, c.y + h - _v.y, c.z - _v.z);
    // Brazos y piernas van por fuera del eje: al dar la vuelta, el cuerpo se
    // levanta lo que haga falta para no meterlos en el piso.
    if (c.tumbado > 0.05 && p.rig.bones) {
      root.updateMatrixWorld(true);
      let min = Infinity;
      for (const n of PUNTOS) {
        const b = p.rig.bones[n];
        if (b) min = Math.min(min, b.getWorldPosition(_w).y);
      }
      const falta = c.y + HOLGURA - min;
      if (falta > 0) root.position.y += falta;
    }
    // La cámara lo sigue (a pie, sin primera persona mientras rueda).
    if (fase === 'fin') this.terminar();
    return !!this.c;
  }

  /** Se acaba: queda de pie donde paró (o muerto, si se murió en la caída). */
  terminar(muerto = false) {
    const c = this.c;
    if (!c) return;
    this.c = null;
    const p = this.g.player;
    const root = p.rig.root;
    root.quaternion.identity();
    root.rotation.set(0, c.rumbo, 0);
    if (muerto) return;
    p.state = createPlayerState(c.x, c.z, (x, z) => groundHeight(x, z, c.y + 0.5), c.rumbo);
    p.state.stamina = 60;
    root.position.set(p.state.pos.x, p.state.pos.y, p.state.pos.z);
  }
}

export { CAIDA };
