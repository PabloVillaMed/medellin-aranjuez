import { describe, expect, it } from 'vitest';
import { exposicion } from '../../src/render/environment.js';

describe('brillo de noche', () => {
  it('de día no cambia nada; de noche sube con el brillo de noche', () => {
    expect(exposicion(1, 0, 1, 1.4)).toBeCloseTo(exposicion(1, 0, 1, 1), 9);
    expect(exposicion(0, 1, 1, 1.4) / exposicion(0, 1, 1, 1)).toBeCloseTo(1.4, 9);
    // En el atardecer, a medias.
    expect(exposicion(0.5, 0.5, 1, 1.4) / exposicion(0.5, 0.5, 1, 1)).toBeCloseTo(1.2, 9);
    // Y se suma al brillo general.
    expect(exposicion(0, 1, 1.2, 1.4) / exposicion(0, 1, 1, 1)).toBeCloseTo(1.68, 9);
  });
});
