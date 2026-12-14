import { describe, expect, it } from 'vitest';
import { EMPUJON, tambaleoDe } from '../../src/render/characterRig.js';

describe('tropiezo según ángulo y fuerza (v3.22.0)', () => {
  it('fuerte dura más, se inclina más y dobla las rodillas', () => {
    const suave = tambaleoDe(1, 0, 0.35, 0.5);
    const duro = tambaleoDe(1, 0, 1, 0.5);
    expect(duro.dur).toBeGreaterThan(suave.dur);
    expect(duro.inc).toBeGreaterThan(suave.inc * 2);
    expect(suave.agacha).toBe(0);
    expect(duro.agacha).toBeGreaterThan(0);
  });
  it('de frente se resiste y manotea; de lado sube el contrapeso', () => {
    const detras = tambaleoDe(1, 0, 0.8);
    const frente = tambaleoDe(-1, 0, 0.8);
    expect(frente.inc).toBeLessThan(detras.inc);
    expect(frente.aleteo).toBeGreaterThan(0);
    expect(detras.aleteo).toBe(0);
    expect(frente.brazos).toBeGreaterThan(detras.brazos);
    const lado = tambaleoDe(0, 1, 0.8);
    expect(lado.r).toBe(1);
    expect(lado.inc).toBeGreaterThan(detras.inc);
  });
  it('cada empujón tiene su ritmo y nada se sale de rango', () => {
    const a = tambaleoDe(0.3, -0.7, 0.6, 0);
    const b = tambaleoDe(0.3, -0.7, 0.6, 1);
    expect(a.frec).not.toBe(b.frec);
    expect(a.dur).not.toBe(b.dur);
    for (const f of [0, 0.35, 1, 3]) {
      const T = tambaleoDe(Math.cos(f), Math.sin(f), f, 0.7);
      expect(T.dur).toBeGreaterThan(0.5);
      expect(T.dur).toBeLessThan(EMPUJON.dur * 2);
      expect(T.inc).toBeLessThanOrEqual(EMPUJON.inclina * 1.8);
      expect(T.agacha).toBeLessThanOrEqual(0.12);
    }
  });
});
