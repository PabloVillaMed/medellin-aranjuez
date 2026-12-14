import { describe, expect, it } from 'vitest';
import { RIVER, backdropHeight, terrainHeight } from '../../src/sim/terrain.js';
import { RIO, cruce, enVentana, nivelAgua, orillaAgua, tramosEnVentana } from '../../src/render/rioMedellin.js';

describe('río Medellín', () => {
  const tramos = tramosEnVentana();

  it('corre de sur a norte y cruza la zona del mapa', () => {
    const p = RIVER.pts;
    expect(p[0][1]).toBeGreaterThan(p[p.length - 1][1]); // norte = -z
    const largo = tramos.reduce((a, t) => a + (t.S[t.S.length - 1] - t.S[0]), 0);
    expect(largo).toBeGreaterThan(1500);
    for (const t of tramos) for (const [x, z] of t.P) expect(enVentana(x, z)).toBe(true);
  });

  it('el agua queda dentro del cauce y toca el talud donde dice orillaAgua', () => {
    const t = tramos[0];
    let vistos = 0;
    for (let i = 0; i < t.P.length; i += 40) {
      const [x, z] = t.P[i];
      if (cruce(x, z)) continue; // los puentes van a nivel: ahí no hay cauce
      vistos++;
      const y = nivelAgua(x, z);
      const fondo = terrainHeight(x, z);
      expect(y - fondo).toBeCloseTo(RIO.agua, 1);
      expect(backdropHeight(x, z) - y).toBeGreaterThan(2.5); // muro de concreto a la vista
      const f = t.F[i];
      const w = orillaAgua();
      for (const sg of [-1, 1]) {
        const ox = x + f.nx * w * sg * f.miter;
        const oz = z + f.nz * w * sg * f.miter;
        expect(Math.abs(terrainHeight(ox, oz) - nivelAgua(ox, oz))).toBeLessThan(0.35);
      }
    }
    expect(vistos).toBeGreaterThan(5);
  });

  it('la baranda corre casi todo el borde y se corta solo en los puentes y vías', () => {
    const ob = RIVER.half + RIVER.bank + RIO.baranda;
    let n = 0;
    let libres = 0;
    for (const t of tramos) {
      for (let i = 0; i < t.P.length; i++) {
        const f = t.F[i];
        for (const sg of [-1, 1]) {
          n++;
          if (!cruce(t.P[i][0] + f.nx * ob * sg * f.miter, t.P[i][1] + f.nz * ob * sg * f.miter)) libres++;
        }
      }
    }
    expect(libres / n).toBeGreaterThan(0.9);
    expect(libres).toBeLessThan(n); // hay cruces (puentes)
  });
});
