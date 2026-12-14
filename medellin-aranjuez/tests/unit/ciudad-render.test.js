// La ciudad se dibuja entera sin errores (en Node, con un canvas de mentira).
// v3.20.1: el río usaba el generador aleatorio como función y el juego no cargaba.
import { it, expect } from 'vitest';
import * as THREE from 'three';
const mkCtx = () => new Proxy({ canvas: null }, { get: (o, k) => {
  if (k in o) return o[k];
  if (k === 'createImageData' || k === 'getImageData') return (a, b, w, h) => { const W = typeof a === 'number' && w == null ? a : (w ?? a); const H = typeof b === 'number' && h == null ? b : (h ?? b); return { width: W, height: H, data: new Uint8ClampedArray(Math.max(1, W * H * 4)) }; };
  if (/Gradient|Pattern/.test(k)) return () => ({ addColorStop() {} });
  if (k === 'measureText') return (t) => ({ width: String(t).length * 10 });
  return () => {};
}, set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document = { createElement: () => { const c = { width: 1, height: 1, style: {} }; const ctx = mkCtx(); ctx.canvas = c; c.getContext = () => ctx; c.toDataURL = () => ''; return c; } };
import { city } from './helpers.js';
import { CityRenderer } from '../../src/render/cityRenderer.js';
import { createTextureLibrary } from '../../src/render/textures.js';
it('CityRenderer arma la ciudad completa', async () => {
  const c = await city();
  const scene = new THREE.Scene();
  const tex = createTextureLibrary('alta');
  const cr = new CityRenderer(scene, c, tex, { key: 'alta' });
  cr.update?.(0.016, {});
  expect(cr.root.children.length).toBeGreaterThan(5);
}, 120000);
