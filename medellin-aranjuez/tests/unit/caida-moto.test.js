import { describe, expect, it } from 'vitest';
import { CAIDA, iniciarCaida, pasoCaida } from '../../src/sim/caidaMoto.js';

const plano = { suelo: () => 0, choque: (x, z) => ({ x, z, hit: false }) };

function correr(c, env = plano, dt = 1 / 60, max = 30) {
  const fases = [];
  let dist = 0;
  let maxRueda = 0;
  let lx = c.x;
  let lz = c.z;
  for (let t = 0; t < max && c.fase !== 'fin'; t += dt) {
    const f = pasoCaida(c, dt, env);
    if (fases[fases.length - 1] !== f) fases.push(f);
    dist += Math.hypot(c.x - lx, c.z - lz);
    lx = c.x;
    lz = c.z;
    maxRueda = Math.max(maxRueda, Math.abs(c.rueda));
    expect(c.y).toBeGreaterThanOrEqual(-1e-9);
  }
  return { fases, dist, maxRueda };
}

describe('caída de la moto rodando (v3.24.0)', () => {
  it('a 60 km/h sale despedido, rueda varias vueltas a lo largo del camino y se para', () => {
    // Rumbo 0 mira a −z: la moto iba a 16,7 m/s hacia −z.
    const c = iniciarCaida(0, 0.8, 0, 0, -16.7, 0, 1, () => 0.3);
    expect(c.vy).toBeGreaterThan(2);
    const r = correr(c);
    expect(r.fases).toEqual(['aire', 'rueda', 'tendido', 'pararse', 'fin']);
    // Avanzó en la dirección en que iba (más de 15 m) y dio varias vueltas.
    expect(c.z).toBeLessThan(-15);
    const vueltas = r.maxRueda / (2 * Math.PI);
    expect(vueltas).toBeGreaterThan(3);
    expect(vueltas).toBeLessThan(40);
    // Cae al lado contrario de la moto (que cayó a la derecha, +x): queda a la izquierda.
    expect(c.x).toBeLessThan(0);
    // Al final, de pie y derecho.
    expect(c.rueda).toBe(0);
    expect(c.tumbado).toBe(0);
  });

  it('el giro va al ritmo de lo que avanza, sin pasar del máximo', () => {
    const c = iniciarCaida(0, 0.8, 0, 0, -20, 0, -1);
    let prev = c.rueda;
    for (let i = 0; i < 600 && c.fase !== 'tendido'; i++) {
      pasoCaida(c, 1 / 60, plano);
      if (c.fase === 'rueda') {
        const w = (c.rueda - prev) * 60;
        expect(w).toBeLessThanOrEqual(CAIDA.giroMax + 1e-6);
        expect(w).toBeGreaterThanOrEqual(0);
      }
      prev = c.rueda;
    }
  });

  it('nunca se queda boca abajo: termina de espaldas o de lado', () => {
    for (const v of [7, 9, 12, 15, 18, 22, 27, 33]) {
      const c = iniciarCaida(0, 0.8, 0, v, 0, Math.PI / 2, 1);
      while (c.fase !== 'pararse' && c.fase !== 'fin') pasoCaida(c, 1 / 60, plano);
      const q = Math.round(c.ruedaIni / (Math.PI / 2));
      expect(((q % 4) + 4) % 4).not.toBe(2);
    }
  });

  it('despacio no rueda: se va de lado al piso y se para', () => {
    const c = iniciarCaida(0, 0.8, 0, 0, -4, 0, 1);
    expect(c.rapida).toBe(false);
    const r = correr(c);
    expect(r.fases).not.toContain('rueda');
    expect(r.maxRueda).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
    expect(Math.hypot(c.x, c.z)).toBeLessThan(4);
  });

  it('contra una pared se frena en seco y no la atraviesa', () => {
    // Pared en z = −6 (va hacia −z).
    const env = { suelo: () => 0, choque: (x, z) => (z < -6 ? { x, z: -6, hit: true } : { x, z, hit: false }) };
    const c = iniciarCaida(0, 0.8, 0, 0, -20, 0, 1);
    correr(c, env);
    expect(c.z).toBeGreaterThanOrEqual(-6);
  });

  it('en loma sigue el piso', () => {
    const env = { suelo: (x, z) => -z * 0.1, choque: (x, z) => ({ x, z, hit: false }) };
    const c = iniciarCaida(0, 0.8, 0, 0, -15, 0, 1);
    for (let i = 0; i < 1200 && c.fase !== 'fin'; i++) {
      pasoCaida(c, 1 / 60, env);
      if (c.fase !== 'aire') expect(c.y).toBeCloseTo(env.suelo(c.x, c.z), 6);
    }
    expect(c.fase).toBe('fin');
  });
});
