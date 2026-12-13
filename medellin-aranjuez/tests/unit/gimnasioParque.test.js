import { describe, expect, it } from 'vitest';
import { city } from './helpers.js';
import { pointInPoly } from '../../src/sim/geom2d.js';
import { GRID, onRoad, terrainHeight } from '../../src/sim/terrain.js';
import { pointInObb, obbFromAxis } from '../../src/sim/collision.js';
import { GIMNASIO as G, aMundo, aLocal, puestosGimnasio } from '../../src/sim/gimnasioParque.js';

// Gimnasio al aire libre de la esquina del Parque de Aranjuez (v3.14), como en
// Street View: muro de grama hacia la calle y máquinas verdes detrás.
describe('gimnasio al aire libre del parque', () => {
  const c = city();
  const gim = c.props.find((p) => p.type === 'gimnasioParque');
  const parque = c.areas.find((a) => a.kind === 'parque' && /Aranjuez/.test(a.name));
  const totem = c.props.find((p) => p.type === 'totemParque');
  const propias = gim.collider.cajas.map((b) => obbFromAxis(...b.obb));
  const enPropia = (x, z) => propias.some((o) => pointInObb(x, z, o));

  it('está en la esquina del parque junto al tótem, con sus máquinas', () => {
    expect(gim).toBeTruthy();
    expect(Math.hypot(gim.x - totem.x, gim.z - totem.z)).toBeLessThan(12);
    expect(gim.maquinas.length).toBeGreaterThanOrEqual(6);
    expect(new Set(gim.maquinas.map((m) => m.tipo)).size).toBe(gim.maquinas.length);
    expect(c.pois.some((p) => p.id === 'gimnasioParque')).toBe(true);
  });

  it('todo el gimnasio queda adentro del parque, fuera de la calle y de la estación', () => {
    const L = G.largo / 2 + G.muro.grueso;
    const F = G.fondo / 2;
    for (let x = -L; x <= L; x += 0.5) {
      for (let z = -F; z <= F; z += 0.5) {
        const [wx, wz] = aMundo(G.x, G.z, G.rot, x, z);
        expect(pointInPoly(wx, wz, parque.poly), `${x},${z}`).toBe(true);
        expect(onRoad(wx, wz)).toBe(false);
        expect(c.inStation(wx, wz)).toBe(false);
      }
    }
  });

  it('el muro de grama mira a la calle (la vía del Metroplús por la Carrera 49A)', () => {
    const [fx, fz] = aMundo(G.x, G.z, G.rot, 0, G.fondo / 2 + 3);
    const [bx, bz] = aMundo(G.x, G.z, G.rot, 0, -G.fondo / 2 - 3);
    expect(pointInPoly(fx, fz, parque.poly)).toBe(false);
    expect(pointInPoly(bx, bz, parque.poly)).toBe(true);
  });

  it('el piso libre entre las máquinas se camina, y nada queda debajo de ellas', () => {
    const [ax, az, ar] = G.arbol;
    let libres = 0;
    for (let x = -G.largo / 2 + 0.3; x < G.largo / 2; x += 0.4) {
      for (let z = -G.fondo / 2 + 0.3; z < G.fondo / 2 - G.muro.grueso; z += 0.4) {
        const [wx, wz] = aMundo(G.x, G.z, G.rot, x, z);
        if (enPropia(wx, wz) || Math.hypot(x - ax, z - az) < ar + 0.4) continue;
        expect(c.collision.pointBlocked(wx, wz), `${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
        libres++;
      }
    }
    expect(libres).toBeGreaterThan(80);
    for (const p of c.props) {
      if (p === gim || p.type === 'tree') continue;
      const [x, z] = aLocal(p.x, p.z);
      expect(Math.abs(x) < G.largo / 2 + 0.2 && Math.abs(z) < G.fondo / 2, `${p.type} ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
    }
  });

  it('se entra por detrás y por el lado de las escalas, sin jardinera de por medio', () => {
    const L = G.largo / 2 + G.muro.grueso;
    const F = G.fondo / 2;
    const e = G.entrada / 2;
    for (let x = -L - e; x < L - 0.5; x += 0.4) {
      const [wx, wz] = aMundo(G.x, G.z, G.rot, x, -F - e);
      expect(c.collision.pointBlocked(wx, wz), `atrás ${x.toFixed(1)}`).toBe(false);
    }
    for (let z = -F - e; z < G.muro.escalasDesde - 0.2; z += 0.4) {
      const [wx, wz] = aMundo(G.x, G.z, G.rot, -L - e, z);
      expect(c.collision.pointBlocked(wx, wz), `escalas ${z.toFixed(1)}`).toBe(false);
    }
  });

  it('las cajas de choque van a la altura del mundo, desde el piso del gimnasio', () => {
    for (const b of gim.collider.cajas) {
      const [x, z] = b.obb;
      const piso = terrainHeight(x, z) + GRID.curb;
      expect(b.minY).toBeLessThan(piso - 0.5);
      expect(b.maxY).toBeGreaterThan(piso + 0.3);
      expect(b.maxY).toBeLessThan(piso + 3);
    }
  });

  it('el árbol del medio sigue en su materita', () => {
    const [ax, az] = aMundo(G.x, G.z, G.rot, G.arbol[0], G.arbol[1]);
    expect(c.props.some((p) => p.type === 'tree' && Math.hypot(p.x - ax, p.z - az) < 0.6)).toBe(true);
  });

  it('cuatro puestos de ejercicio, cada uno junto a su máquina y sin chocar con las otras', () => {
    const P = puestosGimnasio();
    expect(P.map((p) => p.ejercicio).sort()).toEqual(['dominadas', 'eliptica', 'hombros', 'prensa']);
    for (const p of P) {
      expect(Math.hypot(p.x - p.maq.x, p.z - p.maq.z)).toBeLessThan(1.2);
      const ajenas = G.maquinas.filter((m) => m.tipo !== p.tipo).map((m) => {
        const [x, z] = aMundo(G.x, G.z, G.rot, m.x, m.z);
        return obbFromAxis(x, z, Math.cos(G.rot), -Math.sin(G.rot), m.w / 2 + 0.25, m.d / 2 + 0.25);
      });
      expect(ajenas.some((o) => pointInObb(p.x, p.z, o)), p.ejercicio).toBe(false);
    }
  });
});

describe('gente haciendo ejercicio en el gimnasio del parque', () => {
  it('el gimnasio es un lugar de actividad con sus cuatro puestos', async () => {
    const { activitySpots, ACTIVITY_COST } = await import('../../src/sim/activities.js');
    const c = city();
    const s = activitySpots({ ...c, buildings: [] }, { edges: [] }).filter((q) => q.kind === 'ejercicio');
    expect(s.length).toBe(1);
    expect(s[0].puestos.length).toBe(4);
    expect(ACTIVITY_COST.ejercicio).toBe(4);
    const elip = s[0].puestos.find((p) => p.ejercicio === 'eliptica');
    expect(elip.sube).toBeGreaterThan(0.2);
    expect(s[0].puestos.find((p) => p.ejercicio === 'prensa').sentado).toBe(true);
  });
});
