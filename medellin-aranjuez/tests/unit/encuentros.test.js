import { describe, expect, it } from 'vitest';
import { ENCUENTRO, buscarEncuentros, gestoEncuentro, libre } from '../../src/sim/encuentros.js';

const ped = (id, x, z, extra = {}) => ({ id, alive: true, faction: 'civil', sim: { x, z, mode: 'walk', yaw: 0, timer: 5 }, ...extra });

describe('encuentros entre la gente (v3.22.0)', () => {
  it('dos vecinos que se cruzan se paran mirándose', () => {
    const a = ped(1, 0, 0);
    const b = ped(2, 1.5, 0);
    const n = buscarEncuentros([a, b], [], () => 0, 10, 0, 0);
    expect(n).toBe(1);
    expect(a.sim.mode).toBe('idle');
    expect(b.sim.mode).toBe('idle');
    expect(a.sim.encuentro.otro).toBe(b);
    expect(b.sim.encuentro.otro).toBe(a);
    // a mira hacia +x (b), b hacia −x (a).
    expect(Math.abs(Math.abs(a.sim.faceYaw - b.sim.faceYaw) - Math.PI)).toBeLessThan(1e-6);
    expect(a.sim.timer).toBe(b.sim.timer);
    // Después se enfrían y no se vuelven a parar enseguida.
    a.sim.mode = b.sim.mode = 'walk';
    expect(libre(a, 10 + a.sim.timer + 1)).toBe(false);
    expect(libre(a, 10 + a.sim.timer + ENCUENTRO.enfriar + 1)).toBe(true);
  });
  it('lejos, armados, sentados o huyendo no se paran', () => {
    const peds = [ped(1, 0, 0), ped(2, 5, 0), ped(3, 0.5, 0.5, { faction: 'police' }), ped(4, 200, 0), ped(5, 200.5, 0)];
    peds[0].sim.mode = 'flee';
    expect(buscarEncuentros(peds, [], () => 0, 0, 0, 0)).toBe(0);
  });
  it('se turnan para hablar y el que escucha asiente', () => {
    const a = ped(1, 0, 0);
    const b = ped(2, 1, 0);
    let k = 0;
    const r = () => [0, 0.3, 0.5][k++ % 3]; // charla
    buscarEncuentros([a, b], [], r, 0, 0, 0);
    expect(gestoEncuentro(a.sim.encuentro, 0).gesto).toBe('wave');
    a.sim.encuentro.gesto = b.sim.encuentro.gesto = true;
    const g1 = gestoEncuentro(a.sim.encuentro, 0.5);
    const g2 = gestoEncuentro(b.sim.encuentro, 0.5);
    expect(g1.upper).toMatch(/talk/);
    expect(g2.escucha).toBe(true);
    const g3 = gestoEncuentro(a.sim.encuentro, 0.5 + ENCUENTRO.turno);
    expect(g3.escucha).toBe(true);
  });
  it('el que pasa junto a la carreta le compra al ventero', () => {
    const vend = { alive: true };
    const comprador = ped(1, 0, 0);
    const puestos = [{ x: 1.5, z: 0, ped: vend, ocupado: 0 }];
    expect(buscarEncuentros([comprador], puestos, () => 0, 3, 0, 0)).toBe(1);
    expect(comprador.sim.encuentro.tipo).toBe('compra');
    expect(vend.atiende.hasta).toBeGreaterThan(3);
    // Mientras tanto la carreta está ocupada.
    const otro = ped(2, 0, 0.3);
    expect(buscarEncuentros([otro], puestos, () => 0, 4, 0, 0)).toBe(0);
    const e = comprador.sim.encuentro;
    expect(gestoEncuentro(e, 3.5).upper).toBe('talk');
    expect(gestoEncuentro(e, 5.5).gesto).toBe('take');
  });
});
