// Modelos del perro y del gato: superficies continuas armadas por secciones
// (como se modela en Blender con un "loft": una curva por el centro y el
// contorno de cada sección), en lugar de esferas pegadas. Tronco con pecho
// hondo, cintura recogida y anca; cuello que sale del pecho; cráneo con su
// frente, el quiebre del hocico (stop), hocico que se afina y quijada; orejas
// de hoja (caídas a medias en el perro criollo, paradas y huecas en el gato);
// patas con hombro, codo y antebrazo adelante, y muslo, rodilla, corvejón y
// metatarso atrás, con pie de almohadillas. Medidas en metros, mirando a +Z,
// patas en y = 0 (las mismas articulaciones que usa el sombreador de animals.js).

import * as THREE from 'three';

/**
 * Superficie por secciones. Cada sección: c = [x, y, z] centro; w ancho
 * (medio); t alto hacia "arriba" de la sección; b hacia "abajo"; e exponente
 * del contorno (2 elipse, más alto más cuadrado). Arriba es perpendicular a la
 * curva y al eje x: en el tronco es +y; en una pata que baja, hacia adelante.
 * Los extremos se cierran con un punto. `ring` puntos por sección.
 */
export function loft(sections, ring = 14) {
  const n = sections.length;
  const pos = [];
  const side = new THREE.Vector3(1, 0, 0);
  const t = new THREE.Vector3();
  const up = new THREE.Vector3();
  const sd = new THREE.Vector3();
  const centers = sections.map((s) => new THREE.Vector3(...s.c));
  for (let i = 0; i < n; i++) {
    const s = sections[i];
    const a = centers[Math.max(0, i - 1)];
    const b = centers[Math.min(n - 1, i + 1)];
    t.subVectors(b, a).normalize();
    // Lado: x, salvo que la sección vaya de lado (oreja, cola torcida): se proyecta.
    sd.copy(s.side ? new THREE.Vector3(...s.side) : side);
    sd.addScaledVector(t, -sd.dot(t)).normalize();
    up.crossVectors(t, sd).normalize();
    const e = s.e ?? 2;
    const tw = s.tw ?? 0; // giro de la sección (rad) sobre la curva
    for (let j = 0; j < ring; j++) {
      const th = (j / ring) * Math.PI * 2 + tw;
      const ct = Math.cos(th);
      const st = Math.sin(th);
      const x = s.w * Math.sign(ct) * Math.pow(Math.abs(ct), 2 / e);
      const y = (st >= 0 ? s.t : s.b) * Math.sign(st) * Math.pow(Math.abs(st), 2 / e);
      const ox = s.ox ?? 0; // corrimiento del contorno a lo ancho (orejas)
      pos.push(
        centers[i].x + sd.x * (x + ox) + up.x * y,
        centers[i].y + sd.y * (x + ox) + up.y * y,
        centers[i].z + sd.z * (x + ox) + up.z * y,
      );
    }
  }
  // Tapas: el punto del extremo, un poco más allá de la última sección.
  const capA = centers[0].clone().addScaledVector(centers[0].clone().sub(centers[1]).normalize(), sections[0].cap ?? 0);
  const capB = centers[n - 1].clone().addScaledVector(centers[n - 1].clone().sub(centers[n - 2]).normalize(), sections[n - 1].cap ?? 0);
  const iA = n * ring;
  const iB = iA + 1;
  pos.push(capA.x, capA.y, capA.z, capB.x, capB.y, capB.z);
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j;
      const b = i * ring + ((j + 1) % ring);
      const c = a + ring;
      const d = b + ring;
      idx.push(a, b, c, b, d, c); // hacia afuera: el anillo gira en contra del reloj mirando por la curva
    }
  }
  for (let j = 0; j < ring; j++) {
    idx.push(iA, (j + 1) % ring, j);
    const a = (n - 1) * ring + j;
    const b = (n - 1) * ring + ((j + 1) % ring);
    idx.push(iB, a, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const S = (c, w, t, b, e, extra) => ({ c, w, t, b: b ?? t, e: e ?? 2, ...extra });

/** Interpola secciones a lo largo (Catmull-Rom en centro y medidas) para suavizar el perfil. */
export function suavizar(sections, per = 2) {
  const out = [];
  const keys = ['w', 't', 'b', 'e'];
  const cr = (p0, p1, p2, p3, u) => 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
  for (let i = 0; i < sections.length - 1; i++) {
    const s0 = sections[Math.max(0, i - 1)];
    const s1 = sections[i];
    const s2 = sections[i + 1];
    const s3 = sections[Math.min(sections.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const u = k / per;
      const s = { ...s1 };
      s.c = [0, 1, 2].map((a) => cr(s0.c[a], s1.c[a], s2.c[a], s3.c[a], u));
      for (const key of keys) {
        const v = (q) => q[key] ?? (key === 'e' ? 2 : q.t);
        s[key] = Math.max(1e-4, cr(v(s0), v(s1), v(s2), v(s3), u));
      }
      if (k > 0) delete s.cap;
      out.push(s);
    }
  }
  out.push({ ...sections[sections.length - 1] });
  return out;
}

// ------------------------------------------------------------------ perro criollo (unos 18 kg)
export const PERRO = {
  // Tronco, del anca al pecho. Cintura recogida, costillas hondas, cruz un poco más alta que la grupa.
  tronco: [
    S([0, 0.505, -0.365], 0.04, 0.035, 0.045, 2.2, { cap: 0.01 }),
    S([0, 0.507, -0.35], 0.068, 0.052, 0.072, 2.3),
    S([0, 0.505, -0.325], 0.082, 0.062, 0.085, 2.3),
    S([0, 0.5, -0.27], 0.092, 0.07, 0.095, 2.2),
    S([0, 0.49, -0.19], 0.088, 0.068, 0.072, 2.2),
    S([0, 0.485, -0.09], 0.092, 0.072, 0.088, 2.2),
    S([0, 0.485, 0.02], 0.1, 0.078, 0.125, 2.2),
    S([0, 0.495, 0.12], 0.104, 0.08, 0.15, 2.1),
    S([0, 0.51, 0.2], 0.098, 0.082, 0.145, 2.1),
    S([0, 0.53, 0.27], 0.086, 0.075, 0.12, 2),
    S([0, 0.55, 0.315], 0.07, 0.065, 0.095, 2),
    S([0, 0.57, 0.335], 0.05, 0.05, 0.06, 2, { cap: 0.015 }),
  ],
  // Cuello y cabeza (pieza de la cabeza: gira en el cuello).
  cabeza: [
    S([0, 0.5, 0.22], 0.06, 0.06, 0.08, 2, { cap: 0.02 }),
    S([0, 0.54, 0.27], 0.068, 0.064, 0.08),
    S([0, 0.585, 0.31], 0.064, 0.058, 0.066),
    S([0, 0.625, 0.335], 0.064, 0.06, 0.06),
    S([0, 0.645, 0.355], 0.062, 0.056, 0.058, 2.2), // nuca
    S([0, 0.65, 0.39], 0.064, 0.056, 0.058, 2.3), // cráneo
    S([0, 0.645, 0.42], 0.06, 0.052, 0.054, 2.4), // frente y pómulos
    S([0, 0.628, 0.446], 0.047, 0.038, 0.048, 2.5), // stop
    S([0, 0.618, 0.475], 0.04, 0.032, 0.044, 2.6), // hocico
    S([0, 0.612, 0.508], 0.035, 0.029, 0.038, 2.7),
    S([0, 0.608, 0.535], 0.029, 0.025, 0.03, 2.7, { cap: 0.006 }), // trufa
  ],
  // Quijada bajo el hocico (más angosta, se ve la boca).
  quijada: [
    S([0, 0.6, 0.43], 0.04, 0.022, 0.025, 2, { cap: 0.006 }),
    S([0, 0.585, 0.47], 0.03, 0.018, 0.017),
    S([0, 0.583, 0.51], 0.022, 0.014, 0.012, 2, { cap: 0.005 }),
  ],
  nariz: [0, 0.611, 0.543, 0.018, 0.014, 0.012],
  ojos: { y: 0.655, z: 0.437, r: 0.0105 },
  // Oreja: base sobre el cráneo, sube y se dobla hacia adelante (criollo de oreja semicaída).
  oreja: [
    { c: [0.045, 0.68, 0.375], w: 0.028, t: 0.007, b: 0.007, side: [0.3, 0, 1], cap: 0.002 },
    { c: [0.06, 0.712, 0.376], w: 0.027, t: 0.006, b: 0.005, side: [0.3, 0, 1] },
    { c: [0.072, 0.73, 0.388], w: 0.021, t: 0.005, b: 0.004, side: [0.3, 0, 1] },
    { c: [0.082, 0.724, 0.41], w: 0.013, t: 0.004, b: 0.003, side: [0.3, 0, 1] },
    { c: [0.088, 0.708, 0.425], w: 0.004, t: 0.003, b: 0.002, side: [0.3, 0, 1], cap: 0.003 },
  ],
  // Patas (x del lado izquierdo; la derecha se refleja). Arriba de la sección = adelante.
  delantera: [
    S([0, 0.52, 0], 0.026, 0.035, 0.035, 2, { cap: 0.03 }), // escápula (dentro del pecho)
    S([0, 0.44, 0.005], 0.036, 0.048, 0.046), // hombro
    S([0, 0.35, -0.018], 0.031, 0.036, 0.04), // brazo hasta el codo
    S([0, 0.28, -0.006], 0.026, 0.026, 0.03), // antebrazo
    S([0, 0.16, 0.0], 0.021, 0.02, 0.021),
    S([0, 0.075, 0.004], 0.018, 0.016, 0.017), // carpo
    S([0, 0.04, 0.014], 0.018, 0.015, 0.015), // metacarpo, inclinado
    S([0, 0.02, 0.022], 0.017, 0.013, 0.013, 2, { cap: 0.004 }),
  ],
  trasera: [
    S([0, 0.49, 0.01], 0.028, 0.04, 0.04, 2, { cap: 0.03 }), // cadera (dentro del anca)
    S([0, 0.44, 0.02], 0.044, 0.062, 0.066), // muslo
    S([0, 0.34, 0.045], 0.034, 0.045, 0.045),
    S([0, 0.27, 0.04], 0.026, 0.028, 0.03), // rodilla
    S([0, 0.18, -0.02], 0.02, 0.02, 0.026), // pierna
    S([0, 0.13, -0.045], 0.018, 0.016, 0.022), // corvejón
    S([0, 0.07, -0.03], 0.016, 0.014, 0.015),
    S([0, 0.035, -0.012], 0.017, 0.014, 0.014), // metatarso
    S([0, 0.02, 0.0], 0.017, 0.013, 0.013, 2, { cap: 0.004 }),
  ],
  pie: { w: 0.022, h: 0.02, l: 0.036, z: 0.02 },
  // Para el pelaje: alto y z del cráneo, largo y alto de la cabeza (hocico y quijada de otro color).
  coatHead: [0.64, 0.42, 0.1, 0.07],
};

// ------------------------------------------------------------------ gato de la calle (unos 4 kg)
export const GATO = {
  tronco: [
    S([0, 0.27, -0.21], 0.028, 0.026, 0.032, 2.2, { cap: 0.008 }),
    S([0, 0.272, -0.195], 0.046, 0.038, 0.055, 2.3),
    S([0, 0.268, -0.155], 0.058, 0.046, 0.075, 2.2),
    S([0, 0.258, -0.09], 0.056, 0.046, 0.088, 2.1), // barriga (cuelga un poco)
    S([0, 0.252, -0.01], 0.058, 0.048, 0.092, 2.1),
    S([0, 0.254, 0.06], 0.06, 0.05, 0.098, 2.1), // costillas
    S([0, 0.262, 0.12], 0.054, 0.048, 0.092), // pecho
    S([0, 0.278, 0.16], 0.045, 0.042, 0.07),
    S([0, 0.295, 0.18], 0.032, 0.032, 0.04, 2, { cap: 0.01 }),
  ],
  cabeza: [
    S([0, 0.27, 0.13], 0.036, 0.034, 0.05, 2, { cap: 0.01 }),
    S([0, 0.3, 0.16], 0.04, 0.036, 0.042),
    S([0, 0.33, 0.178], 0.05, 0.046, 0.04, 2.1),
    S([0, 0.348, 0.198], 0.062, 0.054, 0.046, 2.2), // cráneo y cachetes
    S([0, 0.348, 0.222], 0.06, 0.05, 0.048, 2.4),
    S([0, 0.344, 0.238], 0.05, 0.04, 0.042, 2.7), // cara (plana adelante)
    S([0, 0.336, 0.25], 0.034, 0.024, 0.03, 2.8), // almohadillas de los bigotes
    S([0, 0.334, 0.26], 0.024, 0.016, 0.02, 2.6, { cap: 0.004 }),
  ],
  quijada: [
    S([0, 0.322, 0.226], 0.024, 0.012, 0.014, 2, { cap: 0.004 }),
    S([0, 0.315, 0.248], 0.016, 0.009, 0.008, 2, { cap: 0.003 }),
  ],
  nariz: [0, 0.34, 0.267, 0.0075, 0.0055, 0.004],
  ojos: { y: 0.356, z: 0.241, r: 0.0105, giro: 0.45 },
  // Oreja parada, ancha en la base y de punta (hueca adelante: secciones aplastadas e inclinadas).
  oreja: [
    { c: [0.028, 0.385, 0.203], w: 0.021, t: 0.006, b: 0.006, cap: 0.001 },
    { c: [0.033, 0.402, 0.205], w: 0.016, t: 0.005, b: 0.004 },
    { c: [0.038, 0.418, 0.207], w: 0.009, t: 0.003, b: 0.003 },
    { c: [0.041, 0.428, 0.208], w: 0.003, t: 0.002, b: 0.002, cap: 0.003 },
  ],
  delantera: [
    S([0, 0.28, 0], 0.016, 0.02, 0.02, 2, { cap: 0.018 }),
    S([0, 0.23, 0.004], 0.021, 0.025, 0.026), // hombro
    S([0, 0.165, -0.012], 0.018, 0.019, 0.022), // codo
    S([0, 0.12, -0.003], 0.014, 0.014, 0.015),
    S([0, 0.045, 0.002], 0.012, 0.011, 0.012),
    S([0, 0.016, 0.01], 0.012, 0.009, 0.009, 2, { cap: 0.003 }),
  ],
  trasera: [
    S([0, 0.28, 0.005], 0.018, 0.025, 0.025, 2, { cap: 0.02 }),
    S([0, 0.23, 0.015], 0.028, 0.04, 0.04), // muslo grueso (salta)
    S([0, 0.17, 0.035], 0.02, 0.026, 0.025),
    S([0, 0.12, 0.012], 0.014, 0.015, 0.016), // rodilla
    S([0, 0.075, -0.03], 0.011, 0.01, 0.013), // corvejón
    S([0, 0.04, -0.018], 0.011, 0.009, 0.01),
    S([0, 0.016, -0.004], 0.011, 0.008, 0.008, 2, { cap: 0.003 }),
  ],
  pie: { w: 0.013, h: 0.012, l: 0.02, z: 0.01 },
  coatHead: [0.345, 0.225, 0.05, 0.045],
};

/**
 * Punto de la superficie a la altura y y la profundidad z (de lado, x > 0):
 * para poner los ojos a ras del cráneo y no enterrados ni flotando.
 */
export function bordeEn(sections, y, z) {
  let i = 0;
  while (i < sections.length - 2 && sections[i + 1].c[2] < z) i++;
  const a = sections[i];
  const b = sections[i + 1];
  const u = Math.min(1, Math.max(0, (z - a.c[2]) / (b.c[2] - a.c[2] || 1)));
  const L = (p, q) => p + (q - p) * u;
  const cy = L(a.c[1], b.c[1]);
  const w = L(a.w, b.w);
  const e = L(a.e ?? 2, b.e ?? 2);
  const dy = y - cy;
  const h = dy >= 0 ? L(a.t, b.t) : L(a.b, b.b);
  const f = Math.min(0.999, Math.abs(dy) / h);
  return w * Math.pow(1 - Math.pow(f, e), 1 / e);
}

/** Secciones movidas a (dx, dy, dz) y, con `espejo`, reflejadas en x. */
export function mover(sections, [dx, dy, dz], espejo = false) {
  return sections.map((s) => ({ ...s, c: [(espejo ? -s.c[0] : s.c[0]) + dx, s.c[1] + dy, s.c[2] + dz], side: s.side ? [espejo ? -s.side[0] : s.side[0], s.side[1], s.side[2]] : undefined }));
}
