import { describe, expect, it } from 'vitest';
import { RoadGraph } from '../../src/sim/roadNav.js';
import { PASAJE, TAXI, ladoDe, pasajeDe, puertaBus, rutaAlPunto, tarifaTaxi } from '../../src/sim/transporte.js';
import { paradasRuta } from '../../src/sim/rutasBus.js';
import { RUTAS } from '../../src/sim/rutasBus.js';
import { Transporte } from '../../src/game/transporte.js';
import { city } from './helpers.js';

describe('taxis y rutas (v3.23.0)', () => {
  it('el taxímetro arranca en la mínima y sube por tramos de a 100 pesos', () => {
    expect(tarifaTaxi(0)).toBe(TAXI.minima);
    expect(tarifaTaxi(5000)).toBeGreaterThan(TAXI.minima);
    expect(tarifaTaxi(5000) % 100).toBe(0);
    expect(tarifaTaxi(8000)).toBeGreaterThan(tarifaTaxi(4000));
    // Una carrera de unos 3 km por Aranjuez: entre 7.000 y 12.000.
    expect(tarifaTaxi(3000)).toBeGreaterThanOrEqual(7000);
    expect(tarifaTaxi(3000)).toBeLessThanOrEqual(12000);
  });

  it('el pasaje del bus y el del Metroplús', () => {
    expect(pasajeDe({ variante: 'metroplus' })).toBe(5000);
    expect(pasajeDe({})).toBe(PASAJE.bus);
  });

  it('la puerta queda adelante a la derecha y el lado para bajarse, afuera', () => {
    const s = { x: 0, z: 0, heading: 0 };
    const p = puertaBus(s, 12, 2.5);
    const d = ladoDe(s, 2.5, 1);
    const i = ladoDe(s, 2.5, -1);
    // (heading 0 mira a −z; la derecha es +x.)
    expect(p.z).toBeLessThan(-4);
    expect(p.x).toBeCloseTo(1.25, 5);
    expect(d.x).toBeGreaterThan(1.25);
    expect(i.x).toBeLessThan(-1.25);
  });

  it('la ruta al punto pasa por los dos nodos del tramo donde está el punto', () => {
    const c = city();
    const g = new RoadGraph(c);
    const meta = c.props.find((p) => p.type === 'busStop');
    const desde = 0;
    const r = rutaAlPunto(g, desde, meta.x, meta.z);
    expect(r).not.toBeNull();
    expect(r.path[0]).toBe(desde);
    for (let i = 1; i < r.path.length; i++) expect(g.link(r.path[i - 1], r.path[i])).toBeTruthy();
    const ne = g.nearestEdge(meta.x, meta.z).edge;
    const fin = r.path.slice(-2).sort();
    expect(fin).toEqual([ne.a, ne.b].sort());
    expect(Math.hypot(r.punto.x - meta.x, r.punto.z - meta.z)).toBeLessThan(15);
  });

  it('hay paraderos de sobra (más de 50) y las rutas paran en varios', () => {
    const c = city();
    expect(c.props.filter((p) => p.type === 'busStop').length).toBeGreaterThan(50);
    const g = new RoadGraph(c);
    const normales = RUTAS.filter((r) => r.variante !== 'metroplus');
    const conParadas = normales.filter((r) => paradasRuta(c, g, r).length >= 3);
    expect(conParadas.length).toBeGreaterThan(0);
  });

  it('subirse al taxi que espera, ir de pasajero y pagar al bajarse', () => {
    const toasts = [];
    const v = {
      type: 'taxi',
      kind: 'traffic',
      driver: 'npc',
      agent: { from: 0, to: 1, path: null },
      state: { x: 0, z: 0, y: 0, heading: 0, forwardSpeed: 0, bodyRoll: 0, spec: { width: 1.8, length: 4.4 } },
      view: { seat: { x: 0.4, y: 1, z: 0.1 }, group: { add: () => {} } },
    };
    const player = {
      money: 50000,
      dead: false,
      inVehicle: false,
      x: 3,
      z: 0,
      state: { pos: { x: 3, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0 },
      rig: { root: { position: { set() {} }, rotation: { set() {} }, visible: true }, animate() {} },
    };
    const game = {
      player,
      world: { vehicles: [v], graph: null },
      hud: { toast: (t) => toasts.push(t), help() {} },
      camRig: { yaw: 0 },
      scene: { add() {} },
      city: { collision: { pointBlocked: () => false } },
      waypoint: null,
      target: null,
    };
    const t = new Transporte(game);
    t.llamado = { v, punto: { x: 0, z: 0 }, estado: 'espera', t: 0 };
    v.taxiDe = t;
    // Esperando: no arranca.
    expect(t.frenoTaxi(v, 30)).toBe(0);
    expect(t.prompt()).toMatch(/subirte al taxi/);
    expect(t.interact()).toBe(true);
    expect(player.pasajeroDe).toBe(v);
    expect(t.viaje.tipo).toBe('taxi');
    // Sin destino marcado: el taxi no arranca y pide que lo marquen.
    expect(t.frenoTaxi(v, 30)).toBe(0);
    expect(t.prompt()).toMatch(/Marcá en el mapa/);
    // Anda 2 km y el jugador se baja con F: paga el taxímetro.
    player.inVehicle = true;
    v.state.z = -2000;
    t.update(0.1);
    t.updatePasajero(0.1, { enterVehicle: true });
    expect(t.viaje).toBeNull();
    expect(player.pasajeroDe).toBeNull();
    expect(player.money).toBe(50000 - tarifaTaxi(2000));
    expect(v.taxiDe).toBeNull();
    expect(v.persistent).toBe(false);
  });

  it('no deja subirse al taxi sin la carrera mínima', () => {
    const v = { state: { x: 0, z: 0, spec: { width: 1.8, length: 4.4 } } };
    const player = { money: 1000, x: 1, z: 0, dead: false, inVehicle: false };
    const toasts = [];
    const t = new Transporte({ player, world: { vehicles: [v] }, hud: { toast: (m) => toasts.push(m), help() {} } });
    t.llamado = { v, punto: { x: 0, z: 0 }, estado: 'espera', t: 0 };
    expect(t.interact()).toBe(true);
    expect(t.viaje).toBeNull();
    expect(toasts[0]).toMatch(/carrera mínima/);
  });
});
