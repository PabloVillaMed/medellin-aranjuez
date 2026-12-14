// Pantalla de carga con la ciudad en movimiento (ui/grabacionCarga.js): el
// juego graba el fondo del menú y la carga lo muestra, con el lugar de cada
// toma y un fundido en cada corte.
import { describe, expect, it } from 'vitest';
import { GRAB, GrabadorMenu, formatoGrabacion, grabacionValida, momento, puedeGrabar } from '../../src/ui/grabacionCarga.js';

/** MediaRecorder de mentira: guarda lo que le piden y entrega un pedazo al parar. */
class FakeRec {
  static isTypeSupported = (t) => t.startsWith('video/webm');
  constructor(stream, opts) {
    this.opts = opts;
    this.state = 'inactive';
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['x']) });
    this.onstop?.();
  }
}
const lienzo = () => ({ captureStream: () => ({ getTracks: () => [] }) });

describe('grabación del menú para la pantalla de carga', () => {
  it('escoge un formato que el navegador grabe, y en calidad Baja o sin MediaRecorder no graba', () => {
    expect(formatoGrabacion(FakeRec)).toBe('video/webm;codecs=vp8');
    expect(formatoGrabacion({ isTypeSupported: (t) => t === 'video/mp4' })).toBe('video/mp4');
    expect(formatoGrabacion(undefined)).toBe(null);
    expect(puedeGrabar(lienzo(), 'alta', FakeRec)).toBe(true);
    expect(puedeGrabar(lienzo(), 'baja', FakeRec)).toBe(false);
    expect(puedeGrabar({}, 'alta', FakeRec)).toBe(false);
  });

  it('en cada momento del video sabe qué lugar se ve y funde a negro en los cortes', () => {
    const cortes = [0, 11.2, 22.1, 33.4];
    const tomas = [2, 3, 4];
    expect(momento(5, cortes, tomas)).toMatchObject({ k: 0, toma: 2, velo: 0 });
    expect(momento(12, cortes, tomas).toma).toBe(3);
    expect(momento(30, cortes, tomas).toma).toBe(4);
    // Justo en el corte, negro; a GRAB.fundido de él, nada.
    expect(momento(11.2, cortes, tomas).velo).toBeCloseTo(1, 5);
    expect(momento(11.2 + GRAB.fundido, cortes, tomas).velo).toBeCloseTo(0, 5);
    expect(momento(11.0, cortes, tomas).velo).toBeGreaterThan(0.4);
    // Vuelve a empezar al terminar la vuelta.
    expect(momento(33.4 + 5, cortes, tomas).toma).toBe(2);
  });

  it('graba una vuelta del menú desde un cambio de toma y anota los cortes', async () => {
    let ahora = 0;
    const g = new GrabadorMenu(lienzo(), '9.9.9', { MR: FakeRec, ahora: () => ahora });
    g.toma(1);
    expect(g.rec.opts.videoBitsPerSecond).toBe(GRAB.bitrate);
    for (let i = 1; i <= GRAB.tomas; i++) {
      ahora = i * 11000;
      g.toma((1 + i) % GRAB.tomas);
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(g.rec).toBe(null);
    expect(g.cortes).toEqual([0, 11, 22, 33, 44, 55]);
    expect(g.tomas).toEqual([1, 2, 3, 4, 0]);
    expect(g.hecho).toBe(true);
    // Sin IndexedDB (Node) no queda guardada, pero no revienta.
    expect(g.guardada).toBe(false);
  });

  it('si sale del menú antes de dos tomas enteras, o se oculta la pestaña, no guarda nada y lo intenta otra vez', async () => {
    let ahora = 0;
    const g = new GrabadorMenu(lienzo(), '9.9.9', { MR: FakeRec, ahora: () => ahora });
    g.toma(0);
    ahora = 11000;
    g.toma(1);
    ahora = 15000;
    g.update(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(g.hecho).toBe(false);
    // Otra visita: se oculta la pestaña.
    g.toma(2);
    ahora = 40000;
    g.toma(3);
    g.toma(4);
    g.update(true, false);
    await new Promise((r) => setTimeout(r, 0));
    expect(g.hecho).toBe(false);
  });

  it('solo sirve una grabación con video y al menos dos tomas enteras', () => {
    expect(grabacionValida({ blob: {}, cortes: [0, 11, 22], tomas: [0, 1] })).toBe(true);
    expect(grabacionValida({ blob: {}, cortes: [0, 11], tomas: [0] })).toBe(false);
    expect(grabacionValida({ cortes: [0, 11, 22], tomas: [0, 1] })).toBe(false);
    expect(grabacionValida({ blob: {}, cortes: [0, 11, 22], tomas: [0] })).toBe(false);
    expect(grabacionValida(null)).toBe(false);
  });
});
