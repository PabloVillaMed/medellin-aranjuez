import { describe, expect, it } from 'vitest';
import { MENU_VENTERO, RADIO_VENTERO, puestoDe, venteroCerca } from '../../src/game/venteros.js';
import { Embriaguez, TRAGO } from '../../src/game/embriaguez.js';
import { city } from './helpers.js';

describe('venteros ambulantes', () => {
  it('cada carreta del mapa tiene qué vender, en pesos de la calle', async () => {
    const c = await city();
    const vs = c.props.filter((p) => p.type === 'vendor');
    expect(vs.length).toBeGreaterThan(5);
    for (const v of vs) expect(MENU_VENTERO[v.kind], v.kind).toBeTruthy();
    for (const { menu } of Object.values(MENU_VENTERO)) {
      expect(menu.length).toBeGreaterThan(1);
      for (const f of menu) {
        expect(f.price % 100).toBe(0);
        expect(f.price).toBeGreaterThanOrEqual(200);
        expect(f.price).toBeLessThanOrEqual(8000);
        if (!f.cosa) expect(f.heal).toBeGreaterThan(0);
      }
    }
  });

  it('a pie junto a la carreta aparece su puesto, siempre el mismo objeto', () => {
    const vs = [{ x: 0, z: 0, kind: 'arepas' }, { x: 10, z: 0, kind: 'helados' }];
    expect(venteroCerca(vs, 9, 0.5)).toBe(vs[1]);
    expect(venteroCerca(vs, 5, 0)).toBeNull();
    const cache = new WeakMap();
    const p = puestoDe(vs[0], cache);
    expect(p).toBe(puestoDe(vs[0], cache));
    expect(p.type).toBe('ventero');
    expect(p.name).toBe('Arepas');
    expect(p.radius).toBe(RADIO_VENTERO);
  });
});

describe('embriaguez', () => {
  it('un trago dura un minuto, varios hasta dos, y se pasa solo', () => {
    const e = new Embriaguez();
    expect(e.intensidad).toBe(0);
    expect(e.tomar()).toBe(TRAGO.duracion);
    expect(e.caminaBorracho).toBe(true);
    e.tomar();
    e.tomar();
    expect(e.tomar()).toBe(TRAGO.max);
    expect(e.nivel).toBeLessThanOrEqual(1);
    let antes = e.intensidad;
    for (let t = 0; t < TRAGO.max - 5; t += 0.5) e.update(0.5);
    expect(e.intensidad).toBeLessThan(antes);
    for (let t = 0; t < 10; t += 0.5) e.update(0.5);
    expect(e.intensidad).toBe(0);
    expect(e.nivel).toBe(0);
  });

  it('el vaivén crece con los tragos y nunca se pasa de la raya', () => {
    const e = new Embriaguez();
    e.tomar();
    const v = {};
    let max = 0;
    for (let t = 0; t < 50; t += 0.1) {
      e.update(0.1);
      e.vaiven(v);
      max = Math.max(max, Math.abs(v.lado));
      expect(Math.abs(v.roll)).toBeLessThan(0.08);
      expect(Math.abs(v.timon)).toBeLessThan(0.2);
      expect(v.borroso).toBeLessThanOrEqual(1.2);
    }
    expect(max).toBeGreaterThan(0.1);
  });
});
