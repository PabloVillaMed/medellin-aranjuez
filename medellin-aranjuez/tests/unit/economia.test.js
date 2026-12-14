// La economía en pesos colombianos (sim/economia.js): los precios de
// referencia del barrio, la escala de todo lo demás y la conversión de las
// partidas guardadas con la escala vieja.
import { describe, it, expect } from 'vitest';
import { MONEDA, PESOS_POR_VIEJO, PLATA_INICIAL, PLATA_PEATON, REFERENCIA, pesos, plataGuardada, redondearPesos } from '../../src/sim/economia.js';
import { MENUS_COMERCIO } from '../../src/sim/interiors.js';
import { ROPA, priceIn, ROPA_STORES } from '../../src/sim/ropa.js';
import { WEAPONS } from '../../src/sim/weapons.js';
import { createMissionDefs } from '../../src/sim/missions.js';
import { city } from './helpers.js';
import { CHAPTERS } from '../../src/game/storyLines.js';
import { PRECIO as PRECIO_DAMA } from '../../src/sim/companions.js';
import { PROPINA } from '../../src/sim/danceGame.js';
import { ROBO } from '../../src/game/robosCalle.js';

const todosLosMenus = () => Object.values(MENUS_COMERCIO).flat();

describe('economía en pesos', () => {
  it('formatea como en Colombia', () => {
    expect(pesos(1000)).toBe('$1.000');
    expect(pesos(1000000)).toBe('$1.000.000');
    expect(pesos(950)).toBe('$950');
    expect(pesos(-20000)).toBe('-$20.000');
    expect(redondearPesos(162499, 5000)).toBe(160000);
  });

  it('el tinto vale $1.000 y la camisa unos $50.000', () => {
    const tintos = todosLosMenus().filter((m) => m.id === 'tinto');
    expect(tintos.length).toBeGreaterThan(0);
    for (const t of tintos) expect(t.price).toBe(REFERENCIA.tinto);
    const camisas = ROPA.filter((r) => r.price > 0 && (r.type === 'camisa' || r.type === 'camiseta'));
    const prom = camisas.reduce((a, r) => a + r.price, 0) / camisas.length;
    expect(prom).toBeGreaterThan(35000);
    expect(prom).toBeLessThan(65000);
  });

  it('todo lo que se vende tiene precio de pesos (redondo y sin centavos)', () => {
    for (const m of todosLosMenus()) {
      expect(m.price, m.id).toBeGreaterThanOrEqual(200);
      expect(m.price % 100, m.id).toBe(0);
    }
    for (const r of ROPA.filter((x) => x.price > 0)) {
      expect(r.price, r.id).toBeGreaterThanOrEqual(10000);
      for (const st of Object.keys(ROPA_STORES)) expect(priceIn(r, st) % 1000).toBe(0);
    }
    for (const w of WEAPONS.filter((x) => x.price > 0)) {
      expect(w.price, w.id).toBeGreaterThanOrEqual(20000);
      if (w.kind === 'gun') expect(w.ammoPrice, w.id).toBeGreaterThanOrEqual(10000);
    }
  });

  it('los encargos y el arriendo van a la misma escala', () => {
    const defs = createMissionDefs(city());
    const MISSIONS = Array.isArray(defs) ? defs : Object.values(defs);
    const cap = CHAPTERS[0];
    expect(cap.rent).toBe(REFERENCIA.arriendo);
    const plata = cap.steps.find((s) => s.kind === 'money');
    expect(plata.amount).toBe(REFERENCIA.arriendo);
    expect(plata.text).toContain('$1.000.000');
    for (const m of MISSIONS) {
      expect(m.reward, m.id).toBeGreaterThanOrEqual(100000);
      expect(m.reward, m.id).toBeLessThanOrEqual(1000000);
      expect(m.reward % 5000, m.id).toBe(0);
    }
    // Con unos cuantos encargos se junta el arriendo (ni uno solo, ni cincuenta).
    const prom = MISSIONS.reduce((a, m) => a + m.reward, 0) / MISSIONS.length;
    const encargos = REFERENCIA.arriendo / prom;
    expect(encargos).toBeGreaterThan(2);
    expect(encargos).toBeLessThan(8);
  });

  it('la plata de la calle, las propinas y los robos van en pesos', () => {
    expect(PLATA_PEATON.civil[0]).toBeGreaterThanOrEqual(2000);
    expect(PLATA_PEATON.otro[1]).toBeLessThanOrEqual(100000);
    expect(PRECIO_DAMA).toBeGreaterThanOrEqual(20000);
    expect(PROPINA.MAX_TANDA % PROPINA.REDONDEO).toBe(0);
    expect(PROPINA.TOPE_NOCHE).toBeGreaterThanOrEqual(PROPINA.MAX_TANDA);
    expect(ROBO.premio).toBeGreaterThanOrEqual(10000);
    expect(ROBO.plataMax).toBeGreaterThan(ROBO.plataMin);
  });

  it('convierte las partidas viejas sin perder el avance', () => {
    // La escala vieja: el arriendo era $5.000.
    expect(plataGuardada({ money: 5000 })).toBe(REFERENCIA.arriendo);
    expect(plataGuardada({ money: 500 })).toBe(500 * PESOS_POR_VIEJO);
    expect(plataGuardada({ money: 0 })).toBe(0);
    // Las nuevas se cargan tal cual.
    expect(plataGuardada({ money: 123450, moneda: MONEDA })).toBe(123450);
    // Sin partida (o sin plata guardada): la plata inicial.
    expect(plataGuardada(null)).toBe(PLATA_INICIAL);
    expect(plataGuardada({})).toBe(PLATA_INICIAL);
  });
});
