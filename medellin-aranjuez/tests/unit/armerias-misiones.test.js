import { describe, expect, it } from 'vitest';
import { generateCity } from '../../src/sim/cityLayout.js';
import { insideMap } from '../../src/sim/terrain.js';

describe('armerías y misiones en el mapa', () => {
  const city = generateCity();

  it('hay varias armerías repartidas, cada una con su punto en el mapa', () => {
    const arms = city.pois.filter((p) => p.shop === 'armeria');
    expect(arms.length).toBeGreaterThanOrEqual(3);
    expect(new Set(arms.map((a) => a.id)).size).toBe(arms.length);
    expect(arms.some((a) => a.id === 'armeria')).toBe(true);
    for (const a of arms) {
      expect(insideMap(a.x, a.z)).toBe(true);
      for (const b of arms) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(200);
    }
    // Cada punto queda frente a su local (un lote puede partirse en dos casas).
    const tiendas = city.buildings.filter((b) => b.shop === 'armeria');
    for (const a of arms) expect(tiendas.some((b) => Math.hypot(b.frame.x - a.x, b.frame.z - a.z) < 25)).toBe(true);
    const taller = city.pois.find((p) => p.id === 'taller');
    expect(taller).toBeTruthy();
    for (const a of arms) expect(Math.hypot(a.x - taller.x, a.z - taller.z)).toBeGreaterThan(5);
  });
});

describe('marcador que cambia de color', () => {
  it('la misión verde aceptada pasa a dorada (se rearma el marcador)', async () => {
    const THREE = await import('three');
    const { Effects } = await import('../../src/render/effects.js');
    // Solo los marcadores (el constructor completo pide un canvas del navegador).
    const fx = Object.assign(Object.create(Effects.prototype), { scene: new THREE.Scene(), markers: new Map() });
    const p = new THREE.Vector3(1, 0, 2);
    const verde = fx.setMarker('mission', p, 0x5fd068);
    const dorado = fx.setMarker('mission', p, 0xffd200);
    expect(dorado).not.toBe(verde);
    expect(dorado.group.children[1].material.color.getHex()).toBe(0xffd200);
    expect(fx.setMarker('mission', p, 0xffd200)).toBe(dorado);
  });
});
