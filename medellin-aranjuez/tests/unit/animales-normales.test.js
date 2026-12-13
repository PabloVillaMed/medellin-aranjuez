// Las superficies de los perros y gatos (loft) miran hacia afuera: con el
// material de una sola cara (el de siempre), una malla con los triángulos al
// revés se ve "por dentro". El volumen con signo de una malla cerrada es
// positivo solo si sus triángulos giran hacia afuera.
import { describe, expect, it } from 'vitest';
import { GATO, PERRO, loft, mover, suavizar } from '../../src/render/animalModels.js';
import { animalGeometry } from '../../src/render/animals.js';

function volumen(g) {
  const p = g.getAttribute('position');
  const ix = g.index;
  const n = ix ? ix.count : p.count;
  let v = 0;
  for (let t = 0; t < n; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (ix ? ix.getX(t + k) : t + k));
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
    const bx = p.getX(b), by = p.getY(b), bz = p.getZ(b);
    const cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c);
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

describe('superficies de perros y gatos hacia afuera', () => {
  for (const [kind, M] of [['perro', PERRO], ['gato', GATO]]) {
    for (const [parte, secs] of Object.entries(M)) {
      if (!Array.isArray(secs) || !secs[0]?.c) continue;
      it(`${kind}: ${parte}`, () => {
        expect(volumen(loft(suavizar(secs, 2), 10))).toBeGreaterThan(0);
        // Reflejada (la oreja y la pata del otro lado) también.
        expect(volumen(loft(suavizar(mover(secs, [0, 0, 0], true), 2), 10))).toBeGreaterThan(0);
      });
    }
    it(`${kind}: el animal completo`, () => {
      expect(volumen(animalGeometry(kind))).toBeGreaterThan(0);
    });
  }
});
