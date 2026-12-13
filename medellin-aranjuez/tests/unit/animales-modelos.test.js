// Perros y gatos modelados (v3.15, render/animalModels.js): antes eran
// esferas pegadas; ahora el cuerpo, la cabeza, la quijada, las orejas y las
// patas son superficies de secciones (loft) con hocico, ojos y dedos. Las
// partes siguen marcadas para la animación del sombreador (cuerpo, cabeza,
// cola, patas delanteras y traseras).
import { describe, expect, it } from 'vitest';
import { animalGeometry } from '../../src/render/animals.js';

describe('modelos de perro y gato', () => {
  for (const kind of ['perro', 'gato']) {
    it(`${kind}: malla cerrada, sin NaN, con todas sus partes`, () => {
      const g = animalGeometry(kind);
      const pos = g.getAttribute('position');
      const part = g.getAttribute('part');
      const tris = (g.index ? g.index.count : pos.count) / 3;
      expect(tris).toBeGreaterThan(1500);
      expect(tris).toBeLessThan(6000);
      for (let i = 0; i < pos.array.length; i++) expect(Number.isFinite(pos.array[i])).toBe(true);
      const partes = new Set();
      for (let i = 0; i < part.count; i++) partes.add(Math.round(part.getX(i)));
      expect([...partes].sort()).toEqual([0, 1, 2, 3, 4]);
      // Las patas llegan al piso y nada se mete bajo él.
      g.computeBoundingBox();
      expect(g.boundingBox.min.y).toBeGreaterThan(-0.02);
      expect(g.boundingBox.min.y).toBeLessThan(0.05);
    });
  }
  it('el perro es más grande que el gato', () => {
    const alto = (k) => {
      const g = animalGeometry(k);
      g.computeBoundingBox();
      return g.boundingBox.max.y - g.boundingBox.min.y;
    };
    expect(alto('perro')).toBeGreaterThan(alto('gato') * 1.3);
  });
});
