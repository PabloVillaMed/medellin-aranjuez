// Raponazos en la calle (game/robosCalle.js): a quién se escoge, el marco de
// la calle y la ruta de la moto sin Santi (la de la cinemática, más corta).
import { describe, it, expect } from 'vitest';
import { ROBO, puedeSerVictima, elegirVictima, marcoCalle, rutaLibre } from '../../src/game/robosCalle.js';
import { rutaRaponazo, puntoRuta } from '../../src/game/cineRaponazo.js';

const ped = (x, z, extra = {}) => ({ x, z, alive: true, faction: 'civil', sim: { mode: 'walk', fixed: false }, ...extra });

describe('robos en la calle', () => {
  it('solo civiles que van por la calle', () => {
    expect(puedeSerVictima(ped(0, 0))).toBe(true);
    expect(puedeSerVictima(ped(0, 0, { faction: 'banda' }))).toBe(false);
    expect(puedeSerVictima(ped(0, 0, { sim: { mode: 'walk', fixed: true } }))).toBe(false);
    expect(puedeSerVictima(ped(0, 0, { calle: true }))).toBe(false);
    expect(puedeSerVictima(ped(0, 0, { alive: false }))).toBe(false);
    expect(puedeSerVictima(ped(0, 0, { robado: true }))).toBe(false);
  });

  it('elige al frente de la cámara, a buena distancia y cerca del carril', () => {
    const p = { x: 0, z: 0 };
    const cam = { x: 0, z: 0, fx: 0, fz: -1 }; // mira a -z
    const atras = ped(0, 35);
    const lejos = ped(0, -120);
    const pegado = ped(0, -8);
    const bien = ped(2, -36);
    const sinCarril = ped(-2, -30, { carril: 20 });
    const carril = (q) => q.carril ?? 4;
    expect(elegirVictima([atras, lejos, pegado, sinCarril, bien], p, cam, carril)).toBe(bien);
    expect(elegirVictima([atras, lejos], p, cam, carril)).toBe(null);
  });

  it('el marco pone n hacia el carril y la moto pasa pegada a la víctima', () => {
    const q = { x: 10, z: 20 };
    const ln = { x: 15, z: 20, yaw: 0 }; // carril al este, hacia -z
    const { F, carrilN } = marcoCalle(q, ln);
    expect(F.nx).toBeCloseTo(1);
    expect(carrilN).toBeCloseTo(5);
    expect(F.ux * F.nx + F.uz * F.nz).toBeCloseTo(0);
    const ruta = rutaRaponazo(q, F, carrilN, null, ROBO.ruta);
    const g = puntoRuta(ruta, ruta.sGrab - ROBO.ruta.atras);
    expect(Math.hypot(g.x - q.x, g.z - q.z)).toBeLessThan(1.6);
    // Sale y termina por el carril, y avanza en el sentido del carril (-z).
    const a = puntoRuta(ruta, 0);
    const b = puntoRuta(ruta, ruta.length);
    expect(a.x - q.x).toBeCloseTo(5, 0);
    expect(b.x - q.x).toBeCloseTo(5, 0);
    expect(b.z).toBeLessThan(a.z);
  });

  it('descarta la ruta que se mete en una pared', () => {
    const q = { x: 0, z: 0 };
    const ruta = rutaRaponazo(q, { ux: 0, uz: 1, nx: 1, nz: 0 }, 5, null, ROBO.ruta);
    expect(rutaLibre(ruta, (x, z) => ({ x, z }))).toBe(true);
    expect(rutaLibre(ruta, (x, z) => (z > 30 ? { x: x + 1, z } : { x, z }))).toBe(false);
  });
});
