// Cancha mallada del Parque de Aranjuez (v3.14), en la esquina norte, al pie
// de la segunda rampa de la estación del Metroplús. Como en Street View (sep.
// 2025): muro de bloque pintado de turquesa de 1,2 m, encima una estructura
// alta de tubo blanco con riostras en X y malla de alambre, y por el lado de
// la calle dos kioscos de lata recostados al muro.
//
// Dónde va cada cosa lo dice canchaParque.json, que también lee el modelo de
// Blender (assets-src/utileria/cancha_parque.py). Aquí salen el prop con su
// colisión (muro con malla, que no se trepa, y los kioscos), lo que estorba
// adentro (matas, árboles, bancas) y el partido (sim/activities.js).
import C from './canchaParque.json';
import { aMundo } from './gimnasioParque.js';

export { C as CANCHA };

/** Mundo → local de la cancha. */
export function aLocalCancha(x, z) {
  const c = Math.cos(C.rot);
  const s = Math.sin(C.rot);
  const dx = x - C.x;
  const dz = z - C.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

/**
 * ¿El punto (x, z) del mundo cae en la cancha, sus kioscos o la entrada (por la
 * punta de la estación, frente a la puerta)? Ahí no va jardinera
 * (cityLayout placeParqueLevantamiento).
 */
export function enCancha(x, z) {
  const [lx, lz] = aLocalCancha(x, z);
  const L = C.largo / 2;
  const W = C.ancho / 2;
  const kiosco = Math.max(...C.kioscos.map((k) => k.d));
  return lx > -L - 0.3 && lx < L + C.entrada && lz > -W - 0.3 && lz < W + kiosco + 0.2;
}

/** Caja orientada del marco local (centro cx, cz; medios hu a lo largo de x, hv de z). */
function caja(cx, cz, hu, hv, maxY) {
  const [x, z] = aMundo(C.x, C.z, C.rot, cx, cz);
  return { obb: [x, z, Math.cos(C.rot), -Math.sin(C.rot), hu, hv], minY: -1, maxY };
}

/** Utilería que no puede quedar adentro, debajo del muro o de los kioscos. */
const ESTORBA = new Set(['tree', 'shrub', 'grass', 'bancaParque', 'sillaParque', 'canecaParque', 'trashcan', 'planter', 'chair', 'parkLamp']);

/**
 * La cancha como prop: {type, x, z, rot, collider: {cajas}, quitar, frame}.
 * `frame`: el campo para el partido (marco de activities.js fieldMatch).
 */
export function canchaParque(city) {
  const L = C.largo / 2;
  const W = C.ancho / 2;
  const g = C.muro.grueso / 2;
  const alto = C.malla.alto;
  const [p0, p1] = C.puerta.z;
  const cajas = [
    // Los dos lados largos (parque y calle) y la punta del norte, del muro al tope de la malla.
    caja(0, -W + g, L, g, alto),
    caja(0, W - g, L, g, alto),
    caja(-L + g, 0, g, W, alto),
    // La punta de la estación, con la puerta (de p0 a p1, del lado de la calle).
    caja(L - g, (-W + p0) / 2, g, (p0 + W) / 2, alto),
    caja(L - g, (p1 + W) / 2, g, (W - p1) / 2, alto),
  ];
  // Kioscos recostados al muro por fuera, del lado de la calle.
  for (const k of C.kioscos) cajas.push(caja(k.x, W + k.d / 2, k.w / 2, k.d / 2, k.h));
  const quitar = [];
  for (const p of city.props ?? []) {
    if (!ESTORBA.has(p.type)) continue;
    const m = p.type === 'tree' ? 1.5 : 0.3;
    const [x, z] = aLocalCancha(p.x, p.z);
    if (Math.abs(x) < L + m && z > -W - m && z < W + 1.1 + m) quitar.push(p);
  }
  const ux = Math.cos(C.rot);
  const uz = -Math.sin(C.rot);
  return {
    type: 'canchaParque',
    x: C.x,
    z: C.z,
    rot: C.rot,
    collider: { cajas },
    quitar,
    // Campo de juego (sin el muro), a lo largo de x.
    frame: { x: C.x, z: C.z, ux, uz, nx: -uz, nz: ux, hu: L - 0.3, hv: W - 0.4 },
  };
}
