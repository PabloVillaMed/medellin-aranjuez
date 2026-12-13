// Persecuciones de las misiones (etapa 'chase' de sim/missions.js): el que huye
// va en una moto o una camioneta del tráfico que maneja a toda (el mismo piloto
// automático del tráfico, con rumbo al azar por el barrio). Se le alcanza de
// tres maneras: pegándosele un rato (se rinde, se baja y sale corriendo, sin
// tiros), tumbándolo o dejándolo sin conductor (tiros, choques: game/riders.js
// y game/occupants.js lo bajan) o robándole el vehículo. Al caer suelta lo que
// se llevó (el bolso de la tienda, la carpeta de los papeles), que hay que
// recoger. Si se aleja demasiado, se escapa.
//
// Levanta las banderas que lee MissionSystem: caught, escaped y recovered.

import * as THREE from 'three';
import { dist2D, forwardX, forwardZ } from '../sim/math.js';
import { groundHeight } from '../sim/terrain.js';
import { randomLook } from '../render/characterRig.js';
import { VehicleEntity } from './world.js';

export const PERSECUCION = {
  /** Distancia (m) a la que se le "pega" el jugador y segundos que aguanta antes de rendirse. */
  cerca: 8,
  rendirse: 2.6,
  /** Se escapa si pasa este tiempo (s) más lejos que esta distancia (m). */
  lejos: 230,
  lejosT: 3,
  /** Velocidad de crucero (m/s) del que huye, según el vehículo. */
  crucero: { moto: 18, camioneta: 15.5 },
  /** Ventaja al arrancar: a cuántos metros del lugar sale. */
  ventaja: 24,
};

/** ¿El que huye ya no puede seguir? (sin conductor, tumbado o destruido) */
export function fugitivoCaido(v) {
  const s = v.state;
  return v.driver !== 'npc' || !!v.loose || !!s.destroyed || !!v.exploded || !!s.fallen || s.health <= 0;
}

/** Avance del "pegársele": sube cerca, baja despacio lejos. true cuando se rinde. */
export function pasoRendicion(acum, d, dt, cfg = PERSECUCION) {
  const t = d < cfg.cerca ? acum + dt : Math.max(0, acum - dt * 0.5);
  return { t, rendido: t >= cfg.rendirse };
}

export class Persecucion {
  constructor(game) {
    this.game = game;
    this.v = null;
    this.bolso = null;
    this.flags = { caught: false, escaped: false, recovered: false };
    this.close = 0;
    this.far = 0;
    this._pos = new THREE.Vector3();
  }

  get active() {
    return !!this.v || !!this.bolso;
  }

  /** Arranca la huida: {vehicle: 'moto' | 'camioneta', at: id del lugar}. */
  start({ vehicle = 'moto', at = null } = {}) {
    this.end();
    const g = this.game;
    const w = g.world;
    const p = g.player;
    const poi = g.city.pois.find((q) => q.id === at) ?? { x: p.x, z: p.z };
    // Un punto del carril a ~ventaja m del lugar, lejos de los demás vehículos.
    let lp = null;
    for (let k = 0; k < 8 && !lp; k++) {
      const a = (k / 8) * Math.PI * 2;
      const c = w.lanePointNear(poi.x + Math.cos(a) * PERSECUCION.ventaja, poi.z + Math.sin(a) * PERSECUCION.ventaja);
      if (dist2D(c.x, c.z, poi.x, poi.z) < 10) continue;
      if (w.vehicles.some((o) => dist2D(o.state.x, o.state.z, c.x, c.z) < 8)) continue;
      lp = c;
    }
    lp ??= w.lanePointNear(poi.x + PERSECUCION.ventaja, poi.z);
    const cruise = PERSECUCION.crucero[vehicle] ?? 16;
    const v = new VehicleEntity(w, vehicle, lp.x, lp.z, lp.yaw, { kind: 'traffic', agent: { from: lp.from, to: lp.to, next: null }, persistent: true, cruise });
    const s = v.state;
    s.vx = forwardX(lp.yaw) * 10;
    s.vz = forwardZ(lp.yaw) * 10;
    s.forwardSpeed = 10;
    v.driver = 'npc';
    v.setDriverRig(randomLook(w.rng, 'civil'));
    v.fugitivo = true;
    w.vehicles.push(v);
    this.v = v;
    this.vehicle = vehicle;
    this.close = 0;
    this.far = 0;
    g.target = { x: s.x, z: s.z };
    g.timers.gps = 99;
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    if (this.bolso) {
      // Esperando que lo recojan: el marcador sobre el bolso.
      const b = this.bolso;
      if (!g.pickups.items.includes(b)) {
        this.bolso = null;
        this.flags.recovered = true;
        return;
      }
      g.target = { x: b.x, z: b.z };
      g.effects.setMarker('mission', this._pos.set(b.x, b.y, b.z), 0xffd200, 6);
      return;
    }
    const v = this.v;
    if (!v || this.flags.caught) return;
    const s = v.state;
    // Siempre a toda: el tráfico normal solo acelera con pánico.
    if (v.driver === 'npc') v.panic = Math.max(v.panic, 5);
    if (fugitivoCaido(v)) return this._caught(false);
    const d = dist2D(s.x, s.z, p.x, p.z);
    const r = pasoRendicion(this.close, d, dt);
    this.close = r.t;
    if (r.rendido) return this._caught(true);
    this.far = d > PERSECUCION.lejos ? this.far + dt : 0;
    if (this.far > PERSECUCION.lejosT) {
      this.flags.escaped = true;
      return;
    }
    // El objetivo (GPS, minimapa y marcador) sigue al que huye.
    g.target = { x: s.x, z: s.z };
    g.effects.setMarker('mission', this._pos.set(s.x, groundHeight(s.x, s.z), s.z), 0xffd200, 6);
  }

  _caught(rendido) {
    const g = this.game;
    const v = this.v;
    const s = v.state;
    this.flags.caught = true;
    if (rendido && v.driver === 'npc') {
      // Se rinde: frena, se baja y sale corriendo (sin tiros).
      s.forwardSpeed *= 0.3;
      s.vx *= 0.3;
      s.vz *= 0.3;
      g.world.ejectDriver(v, { x: g.player.x, z: g.player.z });
    }
    v.persistent = false;
    v.fugitivo = false;
    // Suelta lo que se llevó a un lado del vehículo, fuera de las paredes.
    const h = s.heading ?? 0;
    const r = g.city.collision.resolveCircle(s.x - forwardZ(h) * 2, s.z + forwardX(h) * 2, 0.6);
    const it = g.pickups.add('cash', r.x, r.z, 0);
    it.life = Infinity;
    it.onCollect = () => g.hud.toast(this.vehicle === 'moto' ? 'Recuperaste el bolso de la tienda' : 'Tienes la carpeta con la escritura falsa', 3);
    this.bolso = it;
    g.target = { x: r.x, z: r.z };
    g.timers.gps = 99;
    g.hud.help(rendido ? '¡Se rindió y salió corriendo! Recoge lo que soltó.' : '¡Lo paraste! Recoge lo que soltó.', 5);
    this.v = null;
  }

  /** Termina (misión cumplida, fallida o partida nueva): suelta todo. */
  end() {
    const v = this.v;
    if (v) {
      v.persistent = false;
      v.fugitivo = false;
    }
    if (this.bolso) this.bolso.life = 0; // (pickups lo quita en su próximo paso)
    this.v = null;
    this.bolso = null;
    this.flags = { caught: false, escaped: false, recovered: false };
    this.close = 0;
    this.far = 0;
  }
}
