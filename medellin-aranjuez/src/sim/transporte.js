// Taxis y buses de pasajero (v3.23.0): tarifas en pesos y cuentas puras.
// La lógica del viaje está en game/transporte.js.

import { REFERENCIA } from './economia.js';
import { forwardX, forwardZ, rightX, rightZ } from './math.js';

export const TAXI = {
  banderazo: 4500, // al subirse
  cada: 80, // cada tantos m...
  sube: 120, // ...el taxímetro sube esto
  minima: 6000, // carrera mínima
  buscar: 160, // busca un taxi libre a menos de esto (m)
  llega: 9, // se detiene a esto del jugador (m)
  espera: 45, // y espera tanto antes de irse (s)
  subir: 5, // a esta distancia se puede subir (m)
  destino: 16, // llegó: a esto del destino (m)
  crucero: 11, // m/s (unos 40 km/h)
};

export const PASAJE = {
  bus: 3200,
  metroplus: REFERENCIA.pasajeMetroplus,
  subir: 6, // m de la puerta para subirse
  mano: 25, // s que dura la mano alzada
};

const cien = (n) => Math.round(n / 100) * 100;

/** Lo que marca el taxímetro tras `m` metros. */
export function tarifaTaxi(m) {
  return Math.max(TAXI.minima, cien(TAXI.banderazo + Math.floor(Math.max(0, m) / TAXI.cada) * TAXI.sube));
}

/** Pasaje de la ruta (el Metroplús, el suyo). */
export const pasajeDe = (ruta) => (ruta?.variante === 'metroplus' ? PASAJE.metroplus : PASAJE.bus);

/** Puerta de adelante a la derecha de un bus de largo `len` y ancho `w` (estado del vehículo `s`). */
export function puertaBus(s, len, w) {
  const f = len / 2 - 1.2;
  return { x: s.x + forwardX(s.heading) * f + rightX(s.heading) * (w / 2), z: s.z + forwardZ(s.heading) * f + rightZ(s.heading) * (w / 2) };
}

/** Punto al lado (`lado` 1 derecha, −1 izquierda) del vehículo para bajarse. */
export function ladoDe(s, w, lado = 1, adelante = 0) {
  const off = w / 2 + 0.9;
  return { x: s.x + rightX(s.heading) * off * lado + forwardX(s.heading) * adelante, z: s.z + rightZ(s.heading) * off * lado + forwardZ(s.heading) * adelante };
}

/**
 * Ruta en la red vial de `desde` (nodo) hasta el tramo del punto (x, z): pasa
 * por los dos nodos del tramo para quedar frente al punto. null si no hay.
 */
export function rutaAlPunto(graph, desde, x, z) {
  const ne = graph.nearestEdge(x, z);
  if (!ne) return null;
  const e = ne.edge;
  let mejor = null;
  for (const [a, b] of [
    [e.a, e.b],
    [e.b, e.a],
  ]) {
    const r = desde === a ? [a] : graph.route(desde, a);
    if (!r) continue;
    const link = graph.link(a, b);
    if (!link) continue;
    const path = [...r, b];
    let len = 0;
    for (let i = 1; i < path.length; i++) len += graph.edges[graph.link(path[i - 1], path[i])?.edge]?.length ?? 0;
    if (!mejor || len < mejor.len) mejor = { path, len };
  }
  return mejor ? { ...mejor, punto: { x: ne.x, z: ne.z } } : null;
}
