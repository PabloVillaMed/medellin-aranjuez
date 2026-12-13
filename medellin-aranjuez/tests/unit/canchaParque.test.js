// Cancha mallada de la esquina norte del Parque de Aranjuez y segunda rampa
// de la estación del Metroplús (v3.14), como en Street View.
import { describe, expect, it } from 'vitest';
import { city } from './helpers.js';
import { GRID, groundHeight, onRoad, terrainHeight } from '../../src/sim/terrain.js';
import { pointInObb, obbFromAxis } from '../../src/sim/collision.js';
import { CANCHA as C, aLocalCancha, pisoCancha } from '../../src/sim/canchaParque.js';
import { aMundo } from '../../src/sim/gimnasioParque.js';
import { activitySpots } from '../../src/sim/activities.js';
import { marcoEstacion, pisoEstacion, rampaDe, RAMPA_NORTE } from '../../src/game/metroPasajeros.js';

describe('cancha mallada del parque', () => {
  const c = city();
  const cancha = c.props.find((p) => p.type === 'canchaParque');
  const est = c.props.find((p) => p.type === 'estacionMetroplus' && p.rampa2);
  const propias = cancha.collider.cajas.map((b) => obbFromAxis(...b.obb));
  const enPropia = (x, z) => propias.some((o) => pointInObb(x, z, o));
  const L = C.largo / 2;
  const W = C.ancho / 2;
  const w = (x, z) => aMundo(C.x, C.z, C.rot, x, z);

  it('está en la esquina, al pie de la segunda rampa, y es un lugar del mapa', () => {
    expect(cancha).toBeTruthy();
    expect(est).toBeTruthy();
    const M = marcoEstacion(est);
    const pie = M.mundo(est.rampa2.s[0], -1.1);
    expect(Math.hypot(pie.x - C.x, pie.z - C.z)).toBeLessThan(22);
    expect(c.pois.some((p) => p.id === 'canchaParque')).toBe(true);
  });

  it('no pisa la calle ni la estación, y deja libre el sendero de la Carrera 49A', () => {
    for (const [x, z] of [[-L, -W], [-L, W + 1], [L, -W], [L, W + 1], [0, 0]]) expect(onRoad(...w(x, z))).toBe(false);
    const M = marcoEstacion(est);
    for (const s of [-33, -28, -24, 0]) {
      const p = M.mundo(s, 0);
      expect(aLocalCancha(p.x, p.z)[1]).toBeGreaterThan(W + 1.5);
    }
    // El sendero (a 1 m de los kioscos) queda sin colisión de la cancha.
    for (let x = -L; x <= L; x += 1) expect(enPropia(...w(x, W + 1.6))).toBe(false);
  });

  it('el muro con la malla encierra el campo y la puerta deja entrar', () => {
    expect(enPropia(...w(0, -W + 0.1))).toBe(true);
    expect(enPropia(...w(0, W - 0.1))).toBe(true);
    expect(enPropia(...w(-L + 0.1, 0))).toBe(true);
    // Alturas del mundo, desde la placa (planoSuelo): de bajo el piso a más de 2 m sobre él.
    for (const b of cancha.collider.cajas) {
      const [x, z] = b.obb;
      const suelo = terrainHeight(x, z) + GRID.curb;
      expect(b.minY).toBeLessThan(suelo - 0.5);
      expect(b.maxY - suelo).toBeGreaterThan(2);
    }
    const [p0, p1] = C.puerta.z;
    expect(enPropia(...w(L - 0.1, (p0 + p1) / 2))).toBe(false);
    for (let x = -L + 1; x < L - 1; x += 1) for (let z = -W + 1; z < W - 1; z += 1) expect(enPropia(...w(x, z))).toBe(false);
  });

  it('adentro no quedan matas, árboles ni jardineras', () => {
    for (const p of c.props) {
      if (p === cancha || p.x === undefined || p.type === 'jardineras') continue;
      const [x, z] = aLocalCancha(p.x, p.z);
      if (Math.abs(x) < L && Math.abs(z) < W) throw new Error(`${p.type} adentro de la cancha`);
    }
    const j = c.props.find((p) => p.type === 'jardineras');
    for (const [i, k] of j.celdas) {
      const [x, z] = aLocalCancha(j.x0 + i + 0.5, j.z0 + k + 0.5);
      expect(Math.abs(x) < L + 0.2 && Math.abs(z) < W + 0.2).toBe(false);
    }
  });

  it('la placa sigue la loma en un plano, sin quedar enterrada, y se camina encima', () => {
    const pl = pisoCancha();
    expect(cancha.y).toBeCloseTo(pl.y, 6);
    expect(cancha.ladera).toEqual([pl.ax, pl.az]);
    const L = C.largo / 2 - 0.4;
    const W = C.ancho / 2 - 0.4;
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        const [x, z] = w(-L + (2 * L * i) / 8, -W + (2 * W * j) / 8);
        const plano = pl.y + pl.ax * (x - C.x) + pl.az * (z - C.z);
        const suelo = terrainHeight(x, z) + GRID.curb;
        // Ni enterrada ni flotando más de lo que tapa el zócalo del modelo (15 cm).
        expect(plano - suelo).toBeGreaterThan(-0.02);
        expect(plano - suelo).toBeLessThan(0.15);
        // Se pisa la placa, no el terreno de abajo.
        expect(groundHeight(x, z, plano + 0.2)).toBeCloseTo(plano + 0.04, 5);
      }
    }
  });

  it('se arma el picadito con los arcos de la cancha', () => {
    const s = activitySpots(c).find((q) => q.kind === 'futbol' && Math.hypot(q.x - C.x, q.z - C.z) < 1);
    expect(s).toBeTruthy();
    expect(s.goals).toBe('porteria');
    // goalW es medio ancho (stepBall compara con |v|): el arco mide C.arcos.ancho.
    expect(s.goalW).toBe(C.arcos.ancho / 2);
    expect(s.goalH).toBe(C.arcos.alto);
  });
});

describe('segunda rampa de la estación del parque', () => {
  const c = city();
  const est = c.props.find((p) => p.type === 'estacionMetroplus' && p.rampa2);
  const M = marcoEstacion(est);

  it('solo la estación del parque la tiene, y el pie llega al piso', () => {
    expect(c.props.filter((p) => p.type === 'estacionMetroplus' && p.rampa2)).toHaveLength(1);
    const R = est.rampa2;
    expect(R.s).toEqual([-33, -24]);
    // El pie: a ras del andén de concreto de afuera.
    const y = pisoEstacion(M, R.s[0], -1.1);
    const pie = M.mundo(R.s[0], -1.1);
    const piso = terrainHeight(pie.x, pie.z) + GRID.curb;
    expect(Number.isFinite(y)).toBe(true);
    expect(Math.abs(y - piso)).toBeLessThan(0.35);
    expect(y).toBeLessThan(pisoEstacion(M, -24, -1.1));
  });

  it('se puede subir de la calle al andén por ella', () => {
    for (let s = -33.4; s <= -22; s += 0.5) expect(pisoEstacion(M, s, -1.1)).not.toBeNull();
    // Las alturas bajan parejo, sin escalones de más de 12 cm por medio metro.
    let prev = null;
    for (let s = -24; s >= -33; s -= 0.5) {
      const y = pisoEstacion(M, s, -1.1);
      if (prev !== null) expect(Math.abs(y - prev)).toBeLessThan(0.12);
      prev = y;
    }
  });

  it('la gente llega o se va por cualquiera de las dos rampas', () => {
    expect(rampaDe(M, 0.1)).toBe(RAMPA_NORTE);
    expect(rampaDe(M, 0.9)).not.toBe(RAMPA_NORTE);
    const otra = c.props.find((p) => p.type === 'estacionMetroplus' && !p.rampa2);
    expect(rampaDe(marcoEstacion(otra), 0.1)).not.toBe(RAMPA_NORTE);
  });
});
