import { describe, expect, it } from 'vitest';
import { MAP_ZOOM, centerView, createMapView, panView, screenToMap, viewTransform, zoomAt } from '../../src/ui/mapView.js';

const S = 900;
const W = 1800;
const H = 1600;

describe('zoom del mapa completo', () => {
  it('sin zoom se ve todo el mapa, centrado', () => {
    const v = createMapView();
    const t = viewTransform(v, S, W, H);
    expect(t.s).toBeCloseTo(0.5);
    expect(screenToMap(v, 0, S / 2, S, W, H).u).toBeCloseTo(0);
    expect(screenToMap(v, S, S / 2, S, W, H).u).toBeCloseTo(W);
  });

  it('el punto bajo el cursor se queda quieto al hacer zoom', () => {
    const v = createMapView();
    const antes = screenToMap(v, 200, 300, S, W, H);
    zoomAt(v, 2, 200, 300, S, W, H);
    const despues = screenToMap(v, 200, 300, S, W, H);
    expect(v.zoom).toBe(2);
    expect(despues.u).toBeCloseTo(antes.u);
    expect(despues.v).toBeCloseTo(antes.v);
  });

  it('el zoom tiene tope y arrastrar no saca el mapa de la pantalla', () => {
    const v = createMapView();
    zoomAt(v, 100, S / 2, S / 2, S, W, H);
    expect(v.zoom).toBe(MAP_ZOOM.max);
    panView(v, -1e6, -1e6, S, W, H);
    expect(screenToMap(v, S, S, S, W, H).u).toBeCloseTo(W);
    expect(screenToMap(v, S, S, S, W, H).v).toBeCloseTo(H);
    zoomAt(v, 0.001, 0, 0, S, W, H);
    expect(v.zoom).toBe(MAP_ZOOM.min);
    expect(viewTransform(v, S, W, H).ox).toBeCloseTo(0);
  });

  it('centrar en un punto lo deja en el medio de la pantalla', () => {
    const v = createMapView();
    v.zoom = 3;
    centerView(v, 900, 800, S, W, H);
    const m = screenToMap(v, S / 2, S / 2, S, W, H);
    expect(m.u).toBeCloseTo(900);
    expect(m.v).toBeCloseTo(800);
  });
});
