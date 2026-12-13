// Zoom y desplazamiento del mapa completo (sin DOM: se prueba en tests/unit).
//
// La vista guarda el zoom y el centro en píxeles del mapa pre-renderizado
// (hud.mapCanvas). viewTransform da cómo se pinta: pantalla = mapa · s + o,
// en píxeles del canvas del mapa completo (S × S).

export const MAP_ZOOM = { min: 1, max: 6, paso: 1.4 };

export function createMapView() {
  return { zoom: 1, cx: null, cy: null };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Deja el centro dentro del mapa (sin bordes vacíos cuando hay zoom). */
export function clampView(view, S, w, h) {
  view.zoom = clamp(view.zoom, MAP_ZOOM.min, MAP_ZOOM.max);
  const s = Math.min(S / w, S / h) * view.zoom;
  const half = S / (2 * s); // medio ancho visible, en píxeles del mapa
  view.cx = half * 2 >= w ? w / 2 : clamp(view.cx ?? w / 2, half, w - half);
  view.cy = half * 2 >= h ? h / 2 : clamp(view.cy ?? h / 2, half, h - half);
  return view;
}

/** {s, ox, oy}: escala y corrimiento del mapa en el canvas. */
export function viewTransform(view, S, w, h) {
  clampView(view, S, w, h);
  const s = Math.min(S / w, S / h) * view.zoom;
  return { s, ox: S / 2 - view.cx * s, oy: S / 2 - view.cy * s };
}

/** Punto del canvas -> píxel del mapa. */
export function screenToMap(view, sx, sy, S, w, h) {
  const t = viewTransform(view, S, w, h);
  return { u: (sx - t.ox) / t.s, v: (sy - t.oy) / t.s };
}

/** Zoom por `factor` dejando quieto el punto del canvas (sx, sy) (la rueda, el pellizco). */
export function zoomAt(view, factor, sx, sy, S, w, h) {
  const m = screenToMap(view, sx, sy, S, w, h);
  view.zoom = clamp(view.zoom * factor, MAP_ZOOM.min, MAP_ZOOM.max);
  const s = Math.min(S / w, S / h) * view.zoom;
  view.cx = m.u - (sx - S / 2) / s;
  view.cy = m.v - (sy - S / 2) / s;
  return clampView(view, S, w, h);
}

/** Arrastra la vista (dx, dy en píxeles del canvas). */
export function panView(view, dx, dy, S, w, h) {
  const t = viewTransform(view, S, w, h);
  view.cx -= dx / t.s;
  view.cy -= dy / t.s;
  return clampView(view, S, w, h);
}

/** Centra la vista en un píxel del mapa (por ejemplo, el jugador). */
export function centerView(view, u, v, S, w, h) {
  view.cx = u;
  view.cy = v;
  return clampView(view, S, w, h);
}
