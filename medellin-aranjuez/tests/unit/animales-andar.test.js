// Andar de perros, gatos y ratas (v3.18.2, render/animals.js GAIT): cada pata
// se dobla en sus dos articulaciones al ir hacia adelante. Las articulaciones
// tienen que caer donde el modelo tiene el codo, el carpo, la rodilla y el
// corvejón (animalModels.js), o la pata se doblaría por la mitad de un hueso.
import { describe, expect, it } from 'vitest';
import { ANIMAL_SHAPES, GAIT } from '../../src/render/animals.js';
import { GATO, PERRO } from '../../src/render/animalModels.js';

describe('andar de los animales', () => {
  it('cada especie tiene dos articulaciones por pata, en orden y dentro de la pata', () => {
    for (const [kind, s] of Object.entries(ANIMAL_SHAPES)) {
      for (const lado of ['front', 'back']) {
        const [[f1], [f2]] = s.joints[lado];
        expect(f1, kind).toBeGreaterThan(0.1);
        expect(f2, kind).toBeGreaterThan(f1 + 0.15);
        expect(f2, kind).toBeLessThan(0.9);
      }
    }
  });

  it('en el perro y el gato caen en las articulaciones del modelo (a 2 cm)', () => {
    for (const [kind, M] of [['perro', PERRO], ['gato', GATO]]) {
      const s = ANIMAL_SHAPES[kind];
      for (const [lado, secs] of [['front', M.delantera], ['back', M.trasera]]) {
        for (const [f] of s.joints[lado]) {
          const y = s.leg * (1 - f);
          // Hay una sección del modelo cerca de esa altura.
          const d = Math.min(...secs.map((q) => Math.abs(q.c[1] - y)));
          expect(d, `${kind} ${lado} ${f}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('adelante la mano se echa para atrás y atrás el pie sube por debajo; el cuerpo se mece poco', () => {
    expect(GAIT.front[0]).toBeGreaterThan(0);
    expect(GAIT.front[1]).toBeGreaterThan(GAIT.front[0]);
    expect(GAIT.back[0]).toBeGreaterThan(0);
    expect(GAIT.back[1]).toBeLessThan(0);
    expect(GAIT.roll).toBeLessThan(0.06);
    expect(GAIT.pitch).toBeLessThan(0.12);
  });
});
