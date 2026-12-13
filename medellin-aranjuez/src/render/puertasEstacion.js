// Puertas de vidrio de las estaciones del Metroplús (v3.14): las hojas del
// modelo (`puerta_*` de assets-src/estaciones/estacion_metroplus.blend) salen
// de la malla fundida de la estación (render/props.js propTemplate) y quedan
// sueltas, para correrlas. Se abren cuando un articulado para junto al andén
// de ese lado y se cierran un momento antes de que arranque.
//
// Las puertas vienen de a dos: cada hoja se corre hacia afuera del par, por
// detrás del panel perforado de al lado.

import * as THREE from 'three';

/** Tiempos y márgenes (s, m). */
export const PUERTAS = {
  abre: 1.1, // lo que tarda en abrir o cerrar del todo
  cierra: 1.3, // cierra cuando al bus le queda esto de parada (s): más que `abre`, para que alcance a cerrar
  adentro: 0.05, // la hoja va un poco hacia el andén, detrás de los paneles
  largo: 30, // a lo largo del andén donde cuenta el bus (desde el centro)
  lado: [1.5, 7], // de qué tan lejos a qué tan lejos del eje, del lado de las puertas
  radio: 160, // de la cámara: más lejos no se actualizan
};

const suave = (x) => x * x * (3 - 2 * x);
const _up = new THREE.Vector3(0, 1, 0);
const _z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();

/**
 * ¿Hay un articulado parado en la estación `p` del lado de las puertas
 * (+z local del modelo), con parada para rato? Lógica pura (pruebas).
 */
export function busEnPuertas(p, vehicles) {
  const rot = p.rot ?? 0;
  const ux = Math.cos(rot);
  const uz = -Math.sin(rot);
  const nx = Math.sin(rot);
  const nz = Math.cos(rot);
  for (const v of vehicles) {
    const b = v.bus;
    if (v.ruta?.variante !== 'metroplus' || !b || !(b.espera > PUERTAS.cierra)) continue;
    // (La parada que está haciendo es esta estación y no la de enfrente.)
    if (b.ultima && Math.hypot(b.ultima.x - p.x, b.ultima.z - p.z) > 1.5) continue;
    const s = v.state;
    if (!s || Math.abs(s.forwardSpeed ?? 0) > 1.2) continue;
    const dx = s.x - p.x;
    const dz = s.z - p.z;
    const a = dx * ux + dz * uz;
    const t = dx * nx + dz * nz;
    if (Math.abs(a) < PUERTAS.largo && t > PUERTAS.lado[0] && t < PUERTAS.lado[1]) return true;
  }
  return false;
}

/**
 * Para cada hoja (caja de su geometría en el marco del modelo): hacia dónde
 * se corre (-1 / +1) y cuánto (su ancho).
 */
export function corridas(cajas) {
  return cajas.map((c) => {
    const derecha = cajas.some((o) => o !== c && Math.abs(o.x0 - c.x1) < 0.3);
    return { dir: derecha ? -1 : 1, ancho: c.x1 - c.x0 };
  });
}

export class PuertasEstacion {
  constructor() {
    this.est = [];
  }

  /** Agrega las hojas de la estación `p` (plantilla: [{geometry, material}] en el marco del modelo). */
  add(root, p, puertas) {
    if (!puertas?.length) return;
    const g = new THREE.Group();
    g.name = 'estacion-puertas';
    // Se mueven: que freezeStatic (Game.js) no les congele la matriz.
    g.userData.dinamico = true;
    g.position.set(p.x, p.y, p.z);
    g.quaternion.setFromAxisAngle(_up, p.rot ?? 0).multiply(_q.setFromAxisAngle(_z, p.pitch ?? 0));
    const cajas = puertas.map((q) => {
      if (!q.geometry.boundingBox) q.geometry.computeBoundingBox();
      return { x0: q.geometry.boundingBox.min.x, x1: q.geometry.boundingBox.max.x };
    });
    const hojas = corridas(cajas).map((c, i) => {
      const m = new THREE.Mesh(puertas[i].geometry, puertas[i].material);
      m.name = 'estacion-puerta';
      m.position.z = -PUERTAS.adentro;
      m.renderOrder = 1;
      g.add(m);
      return { m, ...c };
    });
    root.add(g);
    this.est.push({ p, g, hojas, abre: 0 });
  }

  /** Abre o cierra según los articulados (world.vehicles); `cam` para no hacer las lejanas. */
  update(dt, vehicles, cam = null) {
    for (const e of this.est) {
      if (cam && Math.hypot(cam.x - e.p.x, cam.z - e.p.z) > PUERTAS.radio) continue;
      const quiere = busEnPuertas(e.p, vehicles) ? 1 : 0;
      const paso = dt / PUERTAS.abre;
      const antes = e.abre;
      e.abre = quiere ? Math.min(1, e.abre + paso) : Math.max(0, e.abre - paso);
      if (e.abre === antes) continue;
      const k = suave(e.abre);
      for (const h of e.hojas) h.m.position.x = h.dir * h.ancho * 0.97 * k;
    }
  }

  /** Cuánto está abierta cada estación (0..1), para las pruebas. */
  info() {
    return this.est.map((e) => ({ x: e.p.x, z: e.p.z, abre: e.abre, hojas: e.hojas.length }));
  }
}
