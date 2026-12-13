// Gimnasio al aire libre del Parque de Aranjuez (v3.14), en la esquina de la
// Calle 93 con la Carrera 49A, entre las escalas del tótem informativo y el
// semáforo, a unos pasos de la estación del Metroplús. Como en Street View
// (sep. 2025): un muro bajo forrado de grama sintética por el lado de la
// calle y, detrás, las máquinas de tubo verde limón y una torre gris oscura.
//
// Dónde va cada cosa lo dice gimnasioParque.json, que también lee el modelo
// de Blender (assets-src/utileria/gimnasio_parque.py). Aquí salen el prop con
// su colisión (muros y máquinas), lo que estorba debajo (matas, banca,
// caneca) y los puestos de la gente que hace ejercicio (sim/activities.js,
// game/activities.js `ejercicio`).

import G from './gimnasioParque.json';
import { GRID, terrainHeight } from './terrain.js';

export { G as GIMNASIO };

/** Punto local (x, z) de algo en (px, pz) con giro `rot` → mundo (local +z = (sin, cos)). */
export function aMundo(px, pz, rot, x, z) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [px + x * c + z * s, pz - x * s + z * c];
}

/**
 * Plano del piso bajo una huella (centro px, pz; giro rot; medios l a lo largo
 * y a de fondo): el andén (terreno + sardinel) ajustado por mínimos cuadrados,
 * subido lo que la loma sobresalga, para que el piso no quede enterrado en
 * ningún punto. {y, ax, az}: altura en el centro y pendientes del mundo
 * (dy/dx, dy/dz). props.js inclina el modelo así (cizalla: los parales siguen
 * a plomo) y las colisiones toman la altura de cada caja de ahí.
 */
export function planoSuelo(px, pz, rot, l, a, n = 6) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const [x, z] = aMundo(px, pz, rot, -l + (2 * l * i) / n, -a + (2 * a * j) / n);
      pts.push([x - px, z - pz, terrainHeight(x, z) + GRID.curb]);
    }
  }
  // La malla es simétrica alrededor del centro: las sumas cruzadas con 1 se anulan.
  let sy = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0;
  for (const [x, z, y] of pts) {
    sy += y;
    sxx += x * x;
    szz += z * z;
    sxz += x * z;
    sxy += x * y;
    szy += z * y;
  }
  const det = sxx * szz - sxz * sxz;
  const ax = det ? (sxy * szz - szy * sxz) / det : 0;
  const az = det ? (szy * sxx - sxy * sxz) / det : 0;
  let y = sy / pts.length;
  let sobra = 0;
  for (const [x, z, h] of pts) sobra = Math.max(sobra, h - (y + ax * x + az * z));
  y += sobra;
  return { y, ax, az };
}

/** Altura del plano `pl` (planoSuelo, centrado en px, pz) en el punto del mundo (x, z). */
export function alturaPlano(pl, px, pz, x, z) {
  return pl.y + pl.ax * (x - px) + pl.az * (z - pz);
}

/** Piso del gimnasio (planoSuelo con su huella, muros incluidos). */
export function pisoGimnasio() {
  return planoSuelo(G.x, G.z, G.rot, G.largo / 2 + G.muro.grueso, G.fondo / 2);
}

/** Piso caminable del gimnasio (terrain.js addWalkable): el concreto, sobre el plano. */
export function caminableGimnasio() {
  const piso = pisoGimnasio();
  const L = G.largo / 2;
  const F = G.fondo / 2;
  const r = Math.hypot(L, F) + 0.1;
  return {
    minX: G.x - r,
    maxX: G.x + r,
    minZ: G.z - r,
    maxZ: G.z + r,
    over: false,
    lugar: 'gimnasioParque',
    height(x, z) {
      const [lx, lz] = aLocal(x, z);
      if (Math.abs(lx) > L || lz < -F || lz > F - G.muro.grueso) return null;
      return alturaPlano(piso, G.x, G.z, x, z) + 0.06;
    },
  };
}

/** Mundo → local del gimnasio. */
export function aLocal(x, z) {
  const c = Math.cos(G.rot);
  const s = Math.sin(G.rot);
  const dx = x - G.x;
  const dz = z - G.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

/**
 * Quién usa cada máquina (local de la máquina: x, z; +z hacia la calle):
 * dónde se para, hacia dónde mira (`mira`: +1 a la calle, -1 al parque),
 * si va sentado o subido (`sube`, m) y dónde agarra (`manos`, alto en m).
 */
export const PUESTOS = {
  barras: { x: -0.6, z: 0.42, mira: 1, sube: 0, manos: 2.33, ejercicio: 'dominadas' },
  hombros: { x: 0, z: 0.9, mira: -1, sube: 0, manos: 1.72, ejercicio: 'hombros' },
  eliptica: { x: 0, z: -0.12, mira: 1, sube: 0.3, manos: 1.55, ejercicio: 'eliptica' },
  prensa: { x: 0, z: -0.32, mira: 1, sube: 0, sentado: true, manos: 0.55, ejercicio: 'prensa' },
};

/** Máquinas en el mundo: {tipo, x, z, rot, w, d, h}. */
export function maquinasMundo() {
  return G.maquinas.map((m) => {
    const [x, z] = aMundo(G.x, G.z, G.rot, m.x, m.z);
    return { ...m, x, z, rot: G.rot + m.rot };
  });
}

/** Puestos de ejercicio en el mundo: {tipo, ejercicio, x, z, yaw, sube, sentado, manos, maq}. */
export function puestosGimnasio() {
  const out = [];
  for (const m of maquinasMundo()) {
    const P = PUESTOS[m.tipo];
    if (!P) continue;
    const [x, z] = aMundo(m.x, m.z, m.rot, P.x, P.z);
    // yaw del juego (math.js yawFromDir): mirar a (sin, cos)·mira es yaw = rot (+π si mira atrás),
    // con el modelo de las personas mirando a −Z.
    const yaw = m.rot + (P.mira > 0 ? Math.PI : 0);
    out.push({ tipo: m.tipo, ejercicio: P.ejercicio, x, z, yaw, sube: P.sube, sentado: !!P.sentado, manos: P.manos, maq: { x: m.x, z: m.z, rot: m.rot } });
  }
  return out;
}

/**
 * ¿El punto (x, z) del mundo queda en el gimnasio o en su entrada? Ahí no va
 * jardinera (cityLayout placeParqueLevantamiento): el caucho, los muros, la
 * franja de atrás y la del lado de las escalas, por donde se entra desde el
 * sendero del parque. La celda del árbol del medio sí queda (su materita).
 */
export function enGimnasio(x, z) {
  const [ax, az] = aMundo(G.x, G.z, G.rot, G.arbol[0], G.arbol[1]);
  if (Math.hypot(x - ax, z - az) < 0.5) return false;
  const [lx, lz] = aLocal(x, z);
  const L = G.largo / 2 + G.muro.grueso;
  const F = G.fondo / 2;
  return lx > -L - G.entrada && lx < L && lz > -F - G.entrada && lz < F + 0.5;
}

/** Caja orientada del marco local (centro cx, cz; medios hu a lo largo de x, hv de z). */
function caja(cx, cz, rot, hu, hv, maxY, piso) {
  const [x, z] = aMundo(G.x, G.z, G.rot, cx, cz);
  const r = G.rot + rot;
  return { obb: [x, z, Math.cos(r), -Math.sin(r), hu, hv], ...alturasCaja(piso, G.x, G.z, x, z, r, hu, hv, maxY) };
}

/**
 * minY/maxY del mundo de una caja (centro x, z; giro r; medios hu, hv) que va
 * de -1 m a `maxY` sobre el plano del piso `pl`: tomadas en sus esquinas.
 */
export function alturasCaja(pl, px, pz, x, z, r, hu, hv, maxY) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [u, v] of [[-hu, -hv], [hu, -hv], [-hu, hv], [hu, hv]]) {
    const [wx, wz] = aMundo(x, z, r, u, v);
    const h = alturaPlano(pl, px, pz, wx, wz);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  return { minY: lo - 1, maxY: hi + maxY };
}

/** Tipos de utilería que no pueden quedar debajo de las máquinas o del muro. */
const ESTORBA = new Set(['shrub', 'bancaParque', 'sillaParque', 'canecaParque', 'trashcan', 'planter', 'chair']);

/**
 * El gimnasio como prop: {type, x, z, rot, maquinas, collider: {cajas}, quitar}.
 * `quitar`: la utilería que queda debajo (cityLayout la saca de city.props).
 */
export function gimnasioParque(city) {
  const L = G.largo / 2;
  const F = G.fondo / 2;
  const { alto, grueso } = G.muro;
  // El piso sigue la loma (planoSuelo): las alturas de cada caja salen de ahí.
  const piso = pisoGimnasio();
  const cajas = [
    // Muro de grama de la calle y el de la esquina.
    caja(0, F - grueso / 2, 0, L + grueso, grueso / 2, alto + 0.05, piso),
    caja(L + grueso / 2, 0, 0, grueso / 2, F, alto + 0.05, piso),
    // Muro amarillo de las escalas (solo la parte de la calle; por detrás se entra).
    caja(-L - grueso / 2, (G.muro.escalasDesde + F) / 2, 0, grueso / 2, (F - G.muro.escalasDesde) / 2, alto + 0.05, piso),
  ];
  for (const m of G.maquinas) cajas.push(caja(m.x, m.z, m.rot, m.w / 2, m.d / 2, m.h, piso));

  const quitar = [];
  for (const p of city.props ?? []) {
    if (!ESTORBA.has(p.type)) continue;
    const [x, z] = aLocal(p.x, p.z);
    if (Math.abs(x) < L + grueso + 0.4 && Math.abs(z) < F + 0.4) quitar.push(p);
  }
  return {
    type: 'gimnasioParque',
    x: G.x,
    z: G.z,
    rot: G.rot,
    // Altura del centro y pendiente del piso (render/props.js: inclina el modelo así).
    y: piso.y,
    ladera: [piso.ax, piso.az],
    maquinas: maquinasMundo(),
    collider: { cajas },
    quitar,
  };
}
