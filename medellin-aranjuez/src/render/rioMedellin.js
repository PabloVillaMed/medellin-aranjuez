// Río Medellín: canal de concreto con agua turbia que corre hacia el norte.
//
// terrain.js cava el cauce (fondo plano de 2·RIVER.half y taludes de
// RIVER.bank). Aquí va lo que se ve: la lámina de agua café verdosa que fluye,
// espuma contra los taludes, losas de concreto con la mancha de humedad sobre
// el nivel del agua, bancos de sedimento con maleza, bocas de desagüe, el
// sardinel y la baranda de arriba. El detalle (todo menos el agua) solo se arma
// cerca del mapa jugable.

import * as THREE from 'three';
import { MAP_MAX_X, MAP_MAX_Z, MAP_MIN_X, MAP_MIN_Z, RIVER, backdropHeight, deckAt, onRoad, terrainHeight } from '../sim/terrain.js';
import { mulberry32 } from '../sim/rng.js';
import { densify, orientedQuad, polylineFrames, ribbon } from './drape.js';
import { GeoBuilder } from './geoBuilder.js';
import { canvas, toTexture } from './textures.js';

/** Medidas del canal (m). El agua queda a `agua` sobre el fondo del cauce. */
export const RIO = {
  agua: 1.3, // lámina sobre el fondo
  flujo: 1.1, // m/s hacia el norte (a lo largo de RIVER.pts)
  espuma: 1.9, // la espuma corre más rápido, pegada al talud
  baranda: 0.6, // separación de la baranda al borde del talud
  alto: 1.05, // alto de la baranda
  poste: 2.5, // separación de postes
  pad: 250, // margen alrededor del mapa con detalle
  tex: 8, // metros por repetición de la textura del agua
};

/** Desfase lateral (desde el eje) donde el agua toca el talud. */
export function orillaAgua() {
  return RIVER.half + (RIVER.bank * RIO.agua) / RIVER.depth;
}

/** Altura de la lámina de agua en (x, z). */
export function nivelAgua(x, z) {
  return backdropHeight(x, z) - RIVER.depth + RIO.agua;
}

/** ¿(x, z) está en la ventana del mapa con detalle? */
export function enVentana(x, z, pad = RIO.pad) {
  return x > MAP_MIN_X - pad && x < MAP_MAX_X + pad && z > MAP_MIN_Z - pad && z < MAP_MAX_Z + pad;
}

/**
 * Tramos seguidos de la polilínea densificada (puntos y marcos) dentro de la
 * ventana. Cada tramo lleva la distancia `s` acumulada desde el comienzo del río.
 */
export function tramosEnVentana(pts = RIVER.pts, step = 2.5) {
  const P = densify(pts, step);
  const F = polylineFrames(P);
  const out = [];
  let cur = null;
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (enVentana(P[i][0], P[i][1])) {
      if (!cur) out.push((cur = { P: [], F: [], S: [] }));
      cur.P.push(P[i]);
      cur.F.push(F[i]);
      cur.S.push(s);
    } else cur = null;
  }
  return out.filter((t) => t.P.length > 1);
}

/** ¿Hay calzada o puente sobre (x, z)? Ahí no va baranda. */
export function cruce(x, z) {
  return onRoad(x, z) || !!deckAt(x, z);
}

// ------------------------------------------------------------------ texturas
/** Ruido de valor que se repite (periodo n), estirado a lo largo del flujo. */
function ruidoRepetido(n, rng, octavas = 4) {
  const out = new Float32Array(n * n);
  let amp = 1;
  let tot = 0;
  for (let o = 0; o < octavas; o++) {
    const gx = 4 << o;
    const gy = Math.max(1, (2 << o) >> 1);
    const g = Float32Array.from({ length: gx * gy }, () => rng());
    const at = (i, j) => g[(((j % gy) + gy) % gy) * gx + (((i % gx) + gx) % gx)];
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * gy;
      const j = Math.floor(fy);
      const ty = fy - j;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * gx;
        const i = Math.floor(fx);
        const tx = fx - i;
        const sx = tx * tx * (3 - 2 * tx);
        const a = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
        const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
        out[y * n + x] += amp * (a + (b - a) * sy);
      }
    }
    tot += amp;
    amp *= 0.55;
  }
  for (let k = 0; k < out.length; k++) out[k] /= tot;
  return out;
}

function texturasAgua() {
  const n = 256;
  const rng = mulberry32(4417);
  const h = ruidoRepetido(n, rng, 5);
  // Color: café verdoso turbio, con vetas más claras donde el agua se arruga.
  const c = canvas(n);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(n, n);
  for (let k = 0; k < n * n; k++) {
    const v = h[k];
    const vet = Math.max(0, v - 0.58) * 2.2;
    img.data[k * 4] = 92 + v * 34 + vet * 60;
    img.data[k * 4 + 1] = 88 + v * 30 + vet * 52;
    img.data[k * 4 + 2] = 60 + v * 18 + vet * 40;
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Normales del mismo relieve (ondas alargadas en la dirección del flujo).
  const cn = canvas(n);
  const cx = cn.getContext('2d');
  const nim = cx.createImageData(n, n);
  const H = (x, y) => h[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 6;
      const dy = (H(x, y + 1) - H(x, y - 1)) * 3;
      const l = Math.hypot(dx, dy, 1);
      const k = (y * n + x) * 4;
      nim.data[k] = (-dx / l) * 127 + 128;
      nim.data[k + 1] = (-dy / l) * 127 + 128;
      nim.data[k + 2] = (1 / l) * 127 + 128;
      nim.data[k + 3] = 255;
    }
  }
  cx.putImageData(nim, 0, 0);
  // Espuma: hilos blancos discontinuos a lo largo del flujo (alfa en el canal verde).
  const ce = canvas(64, 256);
  const ce2 = ce.getContext('2d');
  ce2.fillStyle = '#000';
  ce2.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 70; i++) {
    const x = rng() * 64;
    const y = rng() * 256;
    const l = 12 + rng() * 50;
    const a = 0.25 + rng() * 0.6;
    ce2.fillStyle = `rgba(255,255,255,${a})`;
    for (const oy of [-256, 0, 256]) ce2.fillRect(x, y + oy, 1 + rng() * 2.5, l);
  }
  // Más densa pegada al talud (u = 1).
  const grad = ce2.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.7, 'rgba(0,0,0,0)');
  ce2.fillStyle = grad;
  ce2.fillRect(0, 0, 64, 256);
  return { map: toTexture(c), normalMap: toTexture(cn, { srgb: false }), espuma: toTexture(ce, { srgb: false }) };
}

/** Losas del talud: concreto con juntas cada 4 m y manchas de escurrimiento. */
function texturaTalud() {
  const n = 256;
  const rng = mulberry32(907);
  const h = ruidoRepetido(n, rng, 4);
  const c = canvas(n);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      let v = 168 + (h[k] - 0.5) * 46;
      // Juntas: una a lo largo del talud (y) y otra a través (x), 2 px oscuras.
      if (x % 128 < 2 || y % 256 < 2) v *= 0.55;
      img.data[k * 4] = v;
      img.data[k * 4 + 1] = v * 0.98;
      img.data[k * 4 + 2] = v * 0.94;
      img.data[k * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Chorreones verticales (bajan por el talud: a lo largo de u).
  for (let i = 0; i < 26; i++) {
    const y = rng() * n;
    const x0 = rng() * n * 0.6;
    ctx.fillStyle = `rgba(60,62,48,${0.08 + rng() * 0.12})`;
    for (const oy of [-n, 0, n]) ctx.fillRect(x0, y + oy, n * (0.2 + rng() * 0.5), 2 + rng() * 5);
  }
  return toTexture(c);
}

// ------------------------------------------------------------------ geometría
const MANCHA = [0.5, 0.53, 0.44]; // humedad y lama sobre el nivel del agua
const LIMPIO = [0.86, 0.85, 0.82];

function caja(g, cx, cy, cz, ux, uz, largo, ancho, alto, color) {
  // Caja orientada (eje largo en (ux, uz)), sin fondo.
  const nx = -uz;
  const nz = ux;
  const a = largo / 2;
  const b = ancho / 2;
  const P = (s, t, y) => [cx + ux * s + nx * t, cy + y, cz + uz * s + nz * t];
  const y0 = -alto / 2;
  const y1 = alto / 2;
  const caras = [
    [[P(-a, -b, y0), P(a, -b, y0), P(a, -b, y1), P(-a, -b, y1)], [-nx, 0, -nz]],
    [[P(a, b, y0), P(-a, b, y0), P(-a, b, y1), P(a, b, y1)], [nx, 0, nz]],
    [[P(a, -b, y0), P(a, b, y0), P(a, b, y1), P(a, -b, y1)], [ux, 0, uz]],
    [[P(-a, b, y0), P(-a, -b, y0), P(-a, -b, y1), P(-a, b, y1)], [-ux, 0, -uz]],
    [[P(-a, -b, y1), P(a, -b, y1), P(a, b, y1), P(-a, b, y1)], [0, 1, 0]],
  ];
  for (const [q, n] of caras) orientedQuad(g, q, n, [[0, 0], [1, 0], [1, 1], [0, 1]], color);
}

/** Banco de sedimento con maleza pegado al talud entre los índices i0..i1 del tramo. */
function banco(g, t, i0, i1, lado, ancho) {
  const w = orillaAgua();
  const cols = 6;
  const base = g.vertexCount;
  for (let i = i0; i <= i1; i++) {
    const u = (i - i0) / (i1 - i0);
    const f = t.F[i];
    for (let k = 0; k <= cols; k++) {
      const v = k / cols;
      const o = lado * (w - 0.2 - ancho * (1 - v));
      const x = t.P[i][0] + f.nx * o * f.miter;
      const z = t.P[i][1] + f.nz * o * f.miter;
      // Loma baja: sale del agua en el centro y se hunde en los extremos.
      const alto = Math.sin(Math.PI * u) ** 0.7 * Math.sin((Math.PI / 2) * (0.25 + 0.75 * v)) * 0.55 - 0.18;
      const y = nivelAgua(x, z) + alto;
      const seco = Math.min(1, Math.max(0, alto * 3));
      const col = [0.42 + 0.1 * seco, 0.4 + 0.16 * seco, 0.27 + 0.02 * seco];
      g.vertex(x, y, z, 0, 1, 0, x / 3, z / 3, col);
    }
  }
  const n = cols + 1;
  for (let i = 0; i < i1 - i0; i++) {
    for (let k = 0; k < cols; k++) {
      const a = base + i * n + k;
      // Como en ribbon(): con el desfase creciendo a lo ancho, (a, b, c) mira arriba.
      if (lado > 0) g.idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
      else g.idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
}

/**
 * Arma el río en el renderizador de la ciudad. Devuelve { update(dt) } para
 * mover el agua.
 */
export function construirRio(cr) {
  if (RIVER.pts.length < 2) return { update() {} };
  const tex = texturasAgua();
  const agua = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.2,
    metalness: 0.05,
    envMapIntensity: 0.7,
  });
  const espuma = new THREE.MeshStandardMaterial({ color: 0xe8e4d6, alphaMap: tex.espuma, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const talud = new THREE.MeshStandardMaterial({ map: texturaTalud(), roughness: 0.95, vertexColors: true });
  const baranda = new THREE.MeshStandardMaterial({ color: 0x55645a, roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
  cr.materials.rioAgua = agua;
  // El tramo fuera del mapa (_backdrop) se arma antes: que use la misma agua.
  const fuera = cr.root.getObjectByName('rio');
  if (fuera) fuera.material = agua;

  const hw = RIVER.half;
  const wl = orillaAgua();
  const top = hw + RIVER.bank;
  const uvAgua = (s, o) => [o / RIO.tex, s / RIO.tex];

  // Lámina de agua de todo el río (llega hasta meterse bajo el talud).
  const ga = new GeoBuilder();
  ribbon(ga, RIVER.pts, -wl - 0.3, wl + 0.3, nivelAgua, { step: 6, across: 6, uv: uvAgua });
  const mAgua = cr._mesh(ga.build(), agua, { cast: false, name: 'rio-agua' });
  mAgua.receiveShadow = true;

  // Taludes: franja manchada (hasta ~1 m sobre el agua) y concreto limpio arriba.
  const gt = new GeoBuilder();
  const corte = wl + (RIVER.bank * 1.0) / RIVER.depth;
  const hfTalud = (x, z) => terrainHeight(x, z) + 0.22;
  for (const sgn of [-1, 1]) {
    const tramos = [
      [hw - 0.5, corte, MANCHA],
      [corte, top + 0.3, LIMPIO],
    ];
    for (const [a, b, col] of tramos) {
      const o0 = sgn > 0 ? a : -b;
      const o1 = sgn > 0 ? b : -a;
      // u: a lo largo del talud (4 m por losa); v: pendiente abajo.
      ribbon(gt, RIVER.pts, o0, o1, hfTalud, { step: 5, across: 2, uv: (s, o) => [s / 8, (Math.abs(o) - hw) / 8], color: col });
    }
  }
  cr._mesh(gt.build(), talud, { cast: false, name: 'orillas' });

  // Espuma contra el talud, a lo largo de todo el río.
  const ge = new GeoBuilder();
  for (const sgn of [-1, 1]) {
    const a = wl - 1.4;
    const b = wl + 0.05;
    ribbon(ge, RIVER.pts, sgn > 0 ? a : -b, sgn > 0 ? b : -a, (x, z) => nivelAgua(x, z) + 0.03, {
      step: 6,
      uv: (s, o) => [sgn > 0 ? (o - a) / (b - a) : (-o - a) / (b - a), s / RIO.tex],
    });
  }
  const mEsp = cr._mesh(ge.build(), espuma, { cast: false, receive: false, name: 'rio-espuma' });
  mEsp.renderOrder = 1;

  // Detalle cerca del mapa: sardinel, baranda, bancos de sedimento y desagües.
  const gs = new GeoBuilder(); // sardinel (concreto)
  const gb = new GeoBuilder(); // baranda
  const gm = new GeoBuilder(); // bancos con maleza
  const gd = new GeoBuilder(); // bocas de desagüe y su mancha
  const rng = mulberry32(2207);
  const ob = top + RIO.baranda;
  let nb = 0;
  for (const t of tramosEnVentana()) {
    const n = t.P.length;
    for (const sgn of [-1, 1]) {
      let prev = null;
      for (let i = 0; i < n; i++) {
        const f = t.F[i];
        const o = sgn * ob;
        const x = t.P[i][0] + f.nx * o * f.miter;
        const z = t.P[i][1] + f.nz * o * f.miter;
        const libre = !cruce(x, z);
        const y = terrainHeight(x, z);
        const cur = libre ? { x, y, z } : null;
        if (cur) caja(gb, x, y + RIO.alto / 2, z, f.tx ?? -f.nz, f.tz ?? f.nx, 0.07, 0.07, RIO.alto, undefined);
        if (cur && prev) {
          const dx = x - prev.x;
          const dz = z - prev.z;
          const l = Math.hypot(dx, dz);
          if (l > 0.1 && l < RIO.poste * 2) {
            const ux = dx / l;
            const uz = dz / l;
            const mx = (x + prev.x) / 2;
            const mz = (z + prev.z) / 2;
            const my = (y + prev.y) / 2;
            caja(gb, mx, my + RIO.alto - 0.03, mz, ux, uz, l, 0.06, 0.06);
            caja(gb, mx, my + RIO.alto * 0.5, mz, ux, uz, l, 0.04, 0.04);
            caja(gs, mx, my + 0.08, mz, ux, uz, l + 0.02, 0.32, 0.3, [0.8, 0.79, 0.76]);
          }
        }
        prev = cur;
      }
    }
    // Bancos de sedimento cada ~110 m, alternando el lado.
    for (let i = 8; i < n - 30; ) {
      const largo = 12 + Math.floor(rng() * 14); // puntos de 2.5 m
      if (i + largo >= n) break;
      const lado = nb++ % 2 ? 1 : -1;
      banco(gm, t, i, i + largo, lado, 3.5 + rng() * 3);
      i += largo + 30 + Math.floor(rng() * 25);
    }
    // Bocas de desagüe en el talud cada ~60 m.
    for (let i = 5; i < n; i += 20 + Math.floor(rng() * 12)) {
      const lado = rng() < 0.5 ? -1 : 1;
      const f = t.F[i];
      const oBoca = lado * (wl + (RIVER.bank * 1.5) / RIVER.depth);
      const x = t.P[i][0] + f.nx * oBoca * f.miter;
      const z = t.P[i][1] + f.nz * oBoca * f.miter;
      if (cruce(x, z)) continue;
      const y = terrainHeight(x, z) + 0.22;
      const tx = -f.nz;
      const tz = f.nx;
      // Cara del tubo (cuadro oscuro) mirando al río y el chorreón que baja al agua.
      const nx = -lado * f.nx;
      const nz = -lado * f.nz;
      const r = 0.45;
      const P = (s, h, d) => [x + tx * s + nx * d, y + h, z + tz * s + nz * d];
      orientedQuad(gd, [P(-r - 0.2, -0.15, 0.05), P(r + 0.2, -0.15, 0.05), P(r + 0.2, 2 * r + 0.25, 0.05), P(-r - 0.2, 2 * r + 0.25, 0.05)], [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.62, 0.62, 0.6]);
      orientedQuad(gd, [P(-r, 0.05, 0.07), P(r, 0.05, 0.07), P(r, 2 * r + 0.05, 0.07), P(-r, 2 * r + 0.05, 0.07)], [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.06, 0.06, 0.05]);
      // Mancha sobre el talud hasta el agua.
      const yAgua = nivelAgua(x, z);
      const dBaja = ((y - yAgua) * RIVER.bank) / RIVER.depth;
      const Q = (s, d, yy) => [x + tx * s + nx * d, yy, z + tz * s + nz * d];
      orientedQuad(gd, [Q(-r, dBaja, yAgua + 0.25), Q(r, dBaja, yAgua + 0.25), Q(r * 0.8, 0.06, y + 0.06), Q(-r * 0.8, 0.06, y + 0.06)], [nx * 0.8, 0.6, nz * 0.8], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.3, 0.33, 0.24]);
    }
  }
  if (gs.idx.length) cr._mesh(gs.build(), cr.materials.plain, { name: 'rio-sardinel' });
  if (gb.idx.length) cr._mesh(gb.build(), baranda, { name: 'rio-baranda' });
  if (gm.idx.length) cr._mesh(gm.build(), cr.materials.terrain, { cast: false, name: 'rio-sedimento' });
  if (gd.idx.length) cr._mesh(gd.build(), cr.materials.plain, { cast: false, name: 'rio-desagues' });

  let v = 0;
  let ve = 0;
  return {
    agua,
    update(dt) {
      // Las UV crecen hacia el norte: restar al desfase corre el dibujo hacia allá.
      v = (v - (dt * RIO.flujo) / RIO.tex) % 1;
      ve = (ve - (dt * RIO.espuma) / RIO.tex) % 1;
      tex.map.offset.y = v;
      tex.normalMap.offset.y = v * 1.15;
      tex.espuma.offset.y = ve;
    },
  };
}
