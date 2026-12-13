// Puertas corredizas de las estaciones del Metroplús (render/puertasEstacion.js, v3.14).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PUERTAS, PuertasEstacion, busEnPuertas, corridas } from '../../src/render/puertasEstacion.js';
import { marcoEstacion } from '../../src/game/metroPasajeros.js';

const P = { x: 100, z: -50, y: 1.5, rot: 0.7, pitch: 0.01 };
const M = marcoEstacion(P);

function bus(s, t, { espera = 5, vel = 0, variante = 'metroplus' } = {}) {
  const w = M.mundo(s, t);
  return { ruta: { variante }, bus: { espera, ultima: { x: P.x, z: P.z } }, state: { x: w.x, z: w.z, forwardSpeed: vel } };
}

// Las seis hojas del modelo (x de cada una, en el marco del modelo).
const HOJAS = [[-14.35, -12.05], [-11.95, -9.65], [-2.35, -0.05], [0.05, 2.35], [9.65, 11.95], [12.05, 14.35]];

function plantilla() {
  return HOJAS.map(([a, b]) => {
    const g = new THREE.PlaneGeometry(b - a, 2.05);
    g.translate((a + b) / 2, 1.97, 2.07);
    return { geometry: g, material: new THREE.MeshBasicMaterial() };
  });
}

describe('puertas de la estación del Metroplús', () => {
  it('cada hoja se corre hacia afuera de su par', () => {
    const c = corridas(HOJAS.map(([x0, x1]) => ({ x0, x1 })));
    expect(c.map((h) => h.dir)).toEqual([-1, 1, -1, 1, -1, 1]);
    for (const h of c) expect(h.ancho).toBeCloseTo(2.3, 5);
  });

  it('el articulado parado del lado de las puertas las abre; de otro lado, andando o arrancando, no', () => {
    expect(busEnPuertas(P, [bus(0, 3.4)])).toBe(true);
    expect(busEnPuertas(P, [bus(-20, 3.4)])).toBe(true);
    expect(busEnPuertas(P, [bus(0, -3.4)])).toBe(false); // del lado de los paneles
    expect(busEnPuertas(P, [bus(45, 3.4)])).toBe(false); // ya pasó la estación
    expect(busEnPuertas(P, [bus(0, 3.4, { vel: 6 })])).toBe(false);
    expect(busEnPuertas(P, [bus(0, 3.4, { espera: PUERTAS.cierra / 2 })])).toBe(false);
    expect(busEnPuertas(P, [bus(0, 3.4, { variante: 'normal' })])).toBe(false);
    expect(busEnPuertas(P, [])).toBe(false);
  });

  it('abren despacio cuando llega el bus y cierran cuando se va', () => {
    const root = new THREE.Group();
    const pe = new PuertasEstacion();
    pe.add(root, P, plantilla());
    expect(pe.info()[0].hojas).toBe(6);
    const hojas = root.children[0].children;
    const v = bus(0, 3.4);
    // Sin bus: cerradas.
    pe.update(0.5, []);
    expect(pe.info()[0].abre).toBe(0);
    expect(hojas[0].position.x).toBe(0);
    // Llega y para: a medio camino al rato, y del todo después.
    pe.update(PUERTAS.abre / 2, [v]);
    expect(pe.info()[0].abre).toBeGreaterThan(0.3);
    expect(pe.info()[0].abre).toBeLessThan(0.7);
    for (let i = 0; i < 30; i++) pe.update(0.1, [v]);
    expect(pe.info()[0].abre).toBe(1);
    // Abiertas del todo se quedan quietas (no titilan entre abrir y cerrar).
    for (let i = 0; i < 5; i++) {
      pe.update(0.05, [v]);
      expect(pe.info()[0].abre).toBe(1);
    }
    // Se mueven: freezeStatic no las congela, y alcanzan a cerrar antes de que arranque.
    expect(root.children[0].userData.dinamico).toBe(true);
    expect(PUERTAS.cierra).toBeGreaterThan(PUERTAS.abre);
    expect(hojas[0].position.x).toBeLessThan(-2);
    expect(hojas[1].position.x).toBeGreaterThan(2);
    // Se le acaba la parada: cierran antes de que arranque.
    v.bus.espera = 0.2;
    for (let i = 0; i < 30; i++) pe.update(0.1, [v]);
    expect(pe.info()[0].abre).toBe(0);
    expect(hojas[0].position.x).toBeCloseTo(0, 6);
  });

  it('las lejanas no se actualizan', () => {
    const pe = new PuertasEstacion();
    pe.add(new THREE.Group(), P, plantilla());
    pe.update(5, [bus(0, 3.4)], { x: P.x + PUERTAS.radio + 50, z: P.z });
    expect(pe.info()[0].abre).toBe(0);
  });
});
