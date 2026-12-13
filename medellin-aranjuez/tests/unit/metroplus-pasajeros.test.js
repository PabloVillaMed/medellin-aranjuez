// El Metroplús para de verdad en la estación: se arrima a la plataforma
// (sim/rutasBus.js, muelleMetroplus), espera, y la gente se baja y se sube
// (game/metroPasajeros.js).
import { describe, expect, it } from 'vitest';
import { city } from './helpers.js';
import { RoadGraph, autopilot, lanePoint } from '../../src/sim/roadNav.js';
import { BUS, MUELLE, RUTA, circuitoRuta, muelleAdelante, paradaAdelante, paradasRuta, retornoRuta } from '../../src/sim/rutasBus.js';
import { ARTICULADOS, crearRemolque, pasoRemolque } from '../../src/sim/articulado.js';
import { createVehicleState, stepVehicle } from '../../src/sim/vehiclePhysics.js';
import { groundHeight } from '../../src/sim/terrain.js';
import { makeRng } from '../../src/sim/rng.js';
import { MetroPasajeros, PASAJEROS, RAMPA, marcoEstacion, pisoEstacion } from '../../src/game/metroPasajeros.js';

const C = city();
const estaciones = C.props.filter((p) => p.type === 'estacionMetroplus');

/** Recorre la ruta del Metroplús `segs` s y anota cada parada: estación, distancia del costado a la plataforma y del remolque. */
function recorrido(segs) {
  const g = new RoadGraph(C);
  const ruta = RUTA.metroplus;
  const path = circuitoRuta(g, ruta);
  const paradas = paradasRuta(C, g, ruta);
  const rng = makeRng(3);
  const p = lanePoint(g, path[0], path[1], 0.5);
  const s = createVehicleState('buseta', p.x, p.z, p.yaw, groundHeight, 'metroplus');
  s.remolque = crearRemolque(s, ARTICULADOS.metroplus);
  const agent = { from: path[0], to: path[1], next: null, path, pi: 1, loop: true };
  const env = { groundHeight, collision: C.collision };
  const bus = { espera: 0, ultima: null };
  const opts = { cruise: BUS.cruceroMetroplus, blockedAhead: Infinity, rand: rng.next, dt: 1 / 30, target: undefined, muelle: null };
  const dt = 1 / 30;
  const paros = [];
  for (let t = 0; t < segs; t += dt) {
    let blocked = Infinity;
    if (bus.ultima && Math.hypot(s.x - bus.ultima.x, s.z - bus.ultima.z) > BUS.olvido) bus.ultima = null;
    opts.muelle = muelleAdelante(s, paradas);
    if (bus.espera > 0) {
      bus.espera -= dt;
      blocked = 0;
    } else {
      const pa = paradaAdelante(s, paradas, bus.ultima, true);
      if (pa && pa.along < 7 && Math.abs(s.forwardSpeed) < 1.2) {
        bus.espera = BUS.esperaMetroplus[0];
        bus.ultima = pa.p;
        const e = estaciones.find((q) => Math.hypot(q.x - pa.p.x, q.z - pa.p.z) < 0.5);
        const M = marcoEstacion(e);
        const tb = M.local(s.x, s.z).t;
        const tr = M.local(s.remolque.obb.x, s.remolque.obb.z).t;
        const borde = tb > 0 ? MUELLE.plataforma[1] : -MUELLE.plataforma[0];
        paros.push({ e, hueco: Math.abs(tb) - MUELLE.mitad - borde, huecoRemolque: Math.abs(tr) - MUELLE.mitad - borde });
        blocked = 0;
      } else if (pa) blocked = pa.along + 0.5;
    }
    opts.blockedAhead = blocked;
    retornoRuta(g, ruta, agent, s, true);
    stepVehicle(s, autopilot(g, agent, s, opts), dt, env);
    pasoRemolque(s, s.remolque);
  }
  return paros;
}

describe('Metroplús en la estación', () => {
  it('la estación del parque queda junto a la calzada, como las del separador', () => {
    const E = estaciones[0];
    const M = marcoEstacion(E);
    // El borde del andén (t = 2,13) a menos de un metro del borde de la calzada del Metroplús
    // (con la calle algo curva, en una punta puede tocarlo apenas).
    let mejor = Infinity;
    for (const ed of C.edges) {
      if (ed.name !== 'Metroplús') continue;
      for (let i = 1; i < ed.pts.length; i++) {
        const [ax, az] = ed.pts[i - 1];
        const [bx, bz] = ed.pts[i];
        for (let k = 0; k <= 40; k++) {
          const l = M.local(ax + ((bx - ax) * k) / 40, az + ((bz - az) * k) / 40);
          if (Math.abs(l.s) < 24 && l.t > 0) mejor = Math.min(mejor, l.t - ed.width / 2 - 2.13);
        }
      }
    }
    expect(mejor).toBeGreaterThan(-0.3);
    expect(mejor).toBeLessThan(1);
  });

  it('se arrima a la plataforma de cada estación y para pegado a ella', () => {
    const paros = recorrido(560);
    const vistas = new Set(paros.map((p) => p.e));
    expect(vistas.size).toBe(estaciones.length);
    for (const p of paros) {
      expect(p.hueco).toBeGreaterThan(0);
      expect(p.hueco).toBeLessThan(0.6);
      expect(p.huecoRemolque).toBeLessThan(0.8);
    }
  }, 60000);
});

/** Mundo de mentiras: peatones como objetos simples y un Metroplús parado en la estación. */
function mundoFalso(E, lado) {
  const M = marcoEstacion(E);
  const peds = [];
  const vehicles = [];
  const world = {
    peds,
    vehicles,
    spawnPedAt(x, z) {
      const m = { alive: true, sim: { x, z, mode: 'walk', fixed: false }, rig: { root: { visible: true } } };
      peds.push(m);
      return m;
    },
    removePed(m) {
      peds.splice(peds.indexOf(m), 1);
    },
  };
  const bp = M.mundo(-6, lado * (2.13 + 1.28 + 0.3));
  const fwd = M.u; // el bus va hacia +s
  const heading = Math.atan2(-fwd.x, -fwd.z);
  const rp = M.mundo(-16.5, lado * (2.13 + 1.28 + 0.3));
  const bus = {
    bus: { espera: 0, ultima: null },
    ruta: { variante: 'metroplus' },
    state: { x: bp.x, z: bp.z, heading, remolque: { obb: { x: rp.x, z: rp.z, angle: heading } } },
  };
  const game = { city: C, world, player: { x: E.x, z: E.z + 3 } };
  return { M, world, bus, game };
}

describe('gente del Metroplús', () => {
  it('rampa y andén: el camino de la rampa va siempre sobre el piso de la estación', () => {
    const M = marcoEstacion(estaciones[0]);
    for (let i = 1; i < RAMPA.length; i++) {
      const a = RAMPA[i - 1];
      const b = RAMPA[i];
      for (let k = 0; k <= 10; k++) {
        const s = a.s + ((b.s - a.s) * k) / 10;
        const t = a.t + ((b.t - a.t) * k) / 10;
        expect(pisoEstacion(M, s, t)).not.toBeNull();
        // Nunca por la taquilla (s 20,2 a 23,2 del lado t < 0).
        expect(s > 20 && s < 23.4 && t < 0.05).toBe(false);
      }
    }
    // Abajo de la rampa, casi al nivel del suelo de su asiento.
    expect(pisoEstacion(M, 33.4, -1.1) - M.Y(33.4, 0)).toBeLessThan(0.1);
  });

  for (const lado of [1, -1]) {
    it(`esperan, se bajan y se suben cuando el articulado para (lado ${lado > 0 ? 'de adelante' : 'de atrás'})`, () => {
      const E = estaciones[1];
      const { M, world, bus, game } = mundoFalso(E, lado);
      const mp = new MetroPasajeros(game, 5);
      const dt = 1 / 30;
      for (let t = 0; t < 2; t += dt) mp.update(dt);
      const antes = mp.info().gente.filter((q) => q.estado === 'espera');
      expect(antes.length).toBeGreaterThanOrEqual(3);
      // Todos sobre la plataforma, a la altura del andén.
      for (const q of mp.E.gente) {
        expect(Math.abs(q.t)).toBeLessThan(2.1);
        expect(q.m.sim.elev).toBeCloseTo(M.Y(q.s, 0.9), 5);
        expect(q.m.sim.fixed).toBe(true);
      }
      // Llega el bus y para.
      world.vehicles.push(bus);
      bus.bus.espera = 3; // (poco: la gente lo hace esperar hasta que suban)
      bus.bus.ultima = { x: E.x, z: E.z };
      let maxEspera = 0;
      for (let t = 0; t < 30 && bus.bus.espera > 0; t += dt) {
        bus.bus.espera -= dt;
        mp.update(dt);
        maxEspera = Math.max(maxEspera, t);
        // Los que se bajan caminan del lado del bus.
        for (const q of mp.E.gente) if (q.estado === 'puerta') expect(Math.sign(q.t)).toBe(lado);
      }
      const info = mp.info();
      expect(info.subieron).toBe(antes.length);
      expect(info.bajaron).toBe(0); // (todavía van por la rampa)
      expect(maxEspera).toBeGreaterThan(3); // esperó a que subieran
      expect(maxEspera).toBeLessThan(3 + PASAJEROS.aguante + 1);
      const bajando = mp.E.gente.filter((q) => q.estado === 'baja');
      expect(bajando.length).toBeGreaterThanOrEqual(1);
      // Se van por la rampa y siguen como peatones.
      world.vehicles.length = 0;
      for (let t = 0; t < 60; t += dt) mp.update(dt);
      expect(mp.info().bajaron).toBe(bajando.length);
      for (const q of bajando) {
        expect(q.m.sim.fixed).toBe(false);
        expect(q.m.sim.elev).toBeUndefined();
        const l = M.local(q.m.sim.x, q.m.sim.z);
        expect(l.s).toBeGreaterThan(33);
      }
    });
  }

  it('si el jugador se roba el articulado parado, nadie se sube a la estación vacía', () => {
    const E = estaciones[1];
    const { world, bus, game } = mundoFalso(E, 1);
    const mp = new MetroPasajeros(game, 5);
    const dt = 1 / 30;
    for (let t = 0; t < 2; t += dt) mp.update(dt);
    const n = mp.info().gente.filter((q) => q.estado === 'espera').length;
    world.vehicles.push(bus);
    // Llega en el último cuadro de la parada: igual lo hacen esperar.
    bus.bus.espera = 0.01;
    bus.bus.ultima = { x: E.x, z: E.z };
    mp.update(dt);
    expect(mp.E.bus).not.toBeNull();
    expect(bus.bus.espera).toBeGreaterThanOrEqual(0.5);
    // Se lo roba (el jugador no descuenta la espera) y arranca.
    bus.driver = 'player';
    bus.state.forwardSpeed = 6;
    for (let t = 0; t < 10; t += dt) mp.update(dt);
    expect(mp.E.bus).toBeNull();
    expect(mp.info().subieron).toBe(0);
    expect(mp.E.gente.filter((q) => q.estado === 'espera').length).toBe(n);
    // (Los que iban del borde a la puerta vuelven a pararse en la plataforma, no en el hueco.)
    for (const q of mp.E.gente) if (q.estado === 'espera') expect(Math.abs(q.t)).toBeLessThanOrEqual(PASAJEROS.zona[2] + 1e-6);
  });

  it('un empujón en plena parada no repite la bajada ni la espera de más', () => {
    const E = estaciones[1];
    const { world, bus, game } = mundoFalso(E, 1);
    const mp = new MetroPasajeros(game, 5);
    const dt = 1 / 30;
    for (let t = 0; t < 2; t += dt) mp.update(dt);
    world.vehicles.push(bus);
    bus.bus.espera = 0.01;
    bus.bus.ultima = { x: E.x, z: E.z };
    mp.update(dt);
    expect(mp.E.bus).not.toBeNull();
    const extra = mp.E.bus.extra;
    const bajan = mp.E.gente.filter((q) => q.estado === 'baja').length;
    expect(bajan).toBeGreaterThan(0);
    // Un choque lo mueve un instante: se suspende la subida...
    bus.state.forwardSpeed = 2;
    mp.update(dt);
    expect(mp.E.bus).toBeNull();
    // ...y al frenar se retoma la misma parada: ni otra tanda bajando ni la espera desde cero.
    bus.state.forwardSpeed = 0;
    mp.update(dt);
    expect(mp.E.bus).not.toBeNull();
    expect(mp.E.bus.extra).toBeGreaterThanOrEqual(extra);
    expect(mp.E.gente.filter((q) => q.estado === 'baja').length).toBeLessThanOrEqual(bajan);
  });

  it('si el bus arranca con alguien entre el borde y la puerta, esa persona vuelve a la plataforma', () => {
    const E = estaciones[1];
    const { world, bus, game } = mundoFalso(E, 1);
    const mp = new MetroPasajeros(game, 5);
    const dt = 1 / 30;
    for (let t = 0; t < 2; t += dt) mp.update(dt);
    world.vehicles.push(bus);
    bus.bus.espera = 30;
    bus.bus.ultima = { x: E.x, z: E.z };
    let t = 0;
    for (; t < 15 && !mp.E.gente.some((q) => q.estado === 'puerta'); t += dt) mp.update(dt);
    const enHueco = mp.E.gente.filter((q) => q.estado === 'puerta');
    expect(enHueco.length).toBeGreaterThan(0);
    bus.state.forwardSpeed = 6;
    for (let k = 0; k < 10; k += dt) mp.update(dt);
    for (const q of enHueco) {
      expect(q.estado).toBe('espera');
      expect(Math.abs(q.t)).toBeLessThanOrEqual(PASAJEROS.zona[2] + 1e-6);
    }
  });

  it('tras un empujón, quien volvió a la plataforma se sube cuando el bus queda quieto otra vez', () => {
    const E = estaciones[1];
    const { world, bus, game } = mundoFalso(E, 1);
    const mp = new MetroPasajeros(game, 5);
    const dt = 1 / 30;
    for (let t = 0; t < 2; t += dt) mp.update(dt);
    world.vehicles.push(bus);
    bus.bus.espera = 60;
    bus.bus.ultima = { x: E.x, z: E.z };
    for (let t = 0; t < 15 && !mp.E.gente.some((q) => q.estado === 'puerta'); t += dt) mp.update(dt);
    const enHueco = mp.E.gente.filter((q) => q.estado === 'puerta');
    expect(enHueco.length).toBeGreaterThan(0);
    // Un empujón de un cuadro: vuelven a la plataforma...
    bus.state.forwardSpeed = 6;
    mp.update(dt);
    bus.state.forwardSpeed = 0;
    expect(enHueco.every((q) => q.estado === 'espera' || q.estado === 'llega')).toBe(true);
    // ...y como el bus sigue parado, al llegar se suben.
    const antes = mp.subieron;
    for (let k = 0; k < 20 && enHueco.some((q) => mp.E.gente.includes(q)); k += dt) mp.update(dt);
    for (const q of enHueco) expect(mp.E.gente.includes(q)).toBe(false);
    expect(mp.subieron).toBeGreaterThanOrEqual(antes + enHueco.length);
  });

  it('un susto suelta a la persona y se suelta todo al alejarse', () => {
    const E = estaciones[0];
    const { world, game } = mundoFalso(E, 1);
    const mp = new MetroPasajeros(game, 9);
    mp.update(0.5);
    const q = mp.E.gente[0];
    expect(q.m.act.threat(q.m)).toBe(false);
    expect(q.m.act).toBeNull();
    expect(q.m.sim.elev).toBeUndefined();
    game.player.x += 500;
    mp.update(0.5);
    expect(mp.E).toBeNull();
    expect(world.peds.every((m) => m === q.m)).toBe(true);
  });
});
