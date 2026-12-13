// El raponazo de la cinemática de entrada (v3.15, game/cineRaponazo.js): antes
// solo se oía ("¡Ese muchacho de la moto se llevó la plata del día!") y no se
// veía ninguna moto. Ahora una moto con piloto y parrillero llega por la
// calle, pasa pegada a la silla de la abuela, el parrillero le arranca el
// bolso (cámara lenta) y se van esquivando a Santi.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';
import { makeRng } from '../../src/sim/rng.js';
import { RAPONAZO, lentoRaponazo, puntoRuta, rutaRaponazo, velocidadRaponazo } from '../../src/game/cineRaponazo.js';

/** GLB sin texturas (en Node no hay con qué decodificarlas). */
function sinTexturas(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString());
  delete j.images;
  delete j.textures;
  delete j.samplers;
  for (const m of j.materials ?? []) {
    if (m.pbrMetallicRoughness) {
      delete m.pbrMetallicRoughness.baseColorTexture;
      delete m.pbrMetallicRoughness.metallicRoughnessTexture;
    }
    delete m.normalTexture;
    delete m.emissiveTexture;
    delete m.occlusionTexture;
  }
  j.extensionsUsed = (j.extensionsUsed ?? []).filter((e) => e !== 'EXT_texture_webp');
  let js = Buffer.from(JSON.stringify(j));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const rest = b.subarray(20 + n);
  const out = Buffer.alloc(20 + js.length + rest.length);
  b.copy(out, 0, 0, 12);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(js.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  js.copy(out, 20);
  rest.copy(out, 20 + js.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}
async function cargar(key, file, post) {
  await MeshoptDecoder.ready;
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(sinTexturas(file), '');
  assets.items.set(key, post ? (post(g) ?? g) : g);
}

// La tienda mira hacia +X (n) y el andén va a lo largo de Z (u).
const F = { nx: 1, nz: 0, ux: 0, uz: 1 };
const seat = { x: 0, z: 0, yaw: Math.atan2(-1, 0) };
const santi = { x: 1.35, z: -2.2 };

describe('ruta y ritmo del raponazo', () => {
  const ruta = rutaRaponazo(seat, F, 5, { u: -2.2, n: 1.35 });
  it('pasa pegada a la silla justo donde arrebata', () => {
    // (El arrebato es cuando pasa el parrillero, que va detrás del centro de la moto.)
    const p = puntoRuta(ruta, ruta.sGrab - RAPONAZO.atras);
    expect(Math.abs(p.x - RAPONAZO.pasaN)).toBeLessThan(0.05);
    expect(Math.abs(p.z)).toBeLessThan(0.05);
    // ... y va hacia -u (de donde vino +u hacia donde se escapa).
    expect(Math.cos(p.yaw)).toBeGreaterThan(0.6); // forward = (-sin, -cos): -Z
  });
  it('no atropella a Santi ni se mete en la fachada', () => {
    let min = Infinity;
    for (const q of ruta.pts) {
      min = Math.min(min, Math.hypot(q.x - santi.x, q.z - santi.z));
      expect(q.x).toBeGreaterThan(1);
    }
    expect(min).toBeGreaterThan(1.1);
  });
  it('frena al llegar, acelera al irse; la cámara lenta solo cerca del bolso', () => {
    const g = ruta.sGrab;
    expect(velocidadRaponazo(0, g)).toBeCloseTo(RAPONAZO.vLlega);
    expect(velocidadRaponazo(g, g)).toBeCloseTo(RAPONAZO.vArrebata);
    expect(Math.abs(velocidadRaponazo(g + 0.01, g) - velocidadRaponazo(g - 0.01, g))).toBeLessThan(0.2);
    expect(velocidadRaponazo(g + 60, g)).toBeCloseTo(RAPONAZO.vHuye);
    expect(lentoRaponazo(g - 20, g)).toBe(1);
    expect(lentoRaponazo(g, g)).toBeCloseTo(RAPONAZO.lento);
    expect(lentoRaponazo(g + 20, g)).toBe(1);
  });
});

describe('la moto del raponazo en escena', () => {
  let M;
  beforeAll(async () => {
    const rig = await import('../../src/render/characterRig.js');
    await cargar('personajes/animaciones', 'public/models/personajes/animaciones.glb', rig.unpackClips);
    await cargar('personajes/pandilla-1', 'public/models/personajes/pandilla-1.glb');
    await cargar('personajes/pandilla-2', 'public/models/personajes/pandilla-2.glb');
    await cargar('vehiculos/moto_2t', 'public/models/vehiculos/moto_2t.glb');
    const { World } = await import('../../src/game/world.js');
    const { MotoRaponazo } = await import('../../src/game/cineRaponazo.js');
    M = { World, MotoRaponazo };
  }, 60000);

  it('el parrillero alcanza el bolso, se lo lleva en la mano y la moto se va', () => {
    const scene = new THREE.Scene();
    const world = { scene, rng: makeRng(3), lanePointNear: (x, z) => ({ x, z, yaw: 0 }) };
    world._seatPillion = M.World.prototype._seatPillion.bind(world);
    world._clearPillion = M.World.prototype._clearPillion.bind(world);
    const moto = new M.MotoRaponazo({ world, scene }, { seat, F, abuela: null, santi });
    expect(moto.v.driverRig?.bones?.Bip01_R_Hand).toBeTruthy();
    expect(moto.u.pillion?.rig?.bones?.Bip01_R_Hand).toBeTruthy();
    moto.update(1 / 30);
    expect(moto.v.view.group.visible).toBe(false); // escondida hasta su toma
    const lap = moto.bolso.position.clone();
    moto.start();
    let cerca = Infinity;
    let lejosDelBolso = 0;
    for (let i = 0; i < 900 && moto.s < moto.ruta.length; i++) {
      const dt = (1 / 30) * moto.lento;
      moto.update(dt);
      scene.updateMatrixWorld(true);
      const pl = moto.u.pillion.rig;
      const side = moto.lado;
      const mano = pl.bones[side < 0 ? 'Bip01_L_Hand' : 'Bip01_R_Hand'].getWorldPosition(new THREE.Vector3());
      if (!moto.grabbed) cerca = Math.min(cerca, mano.distanceTo(lap));
      else if (moto.v.view.group.visible) lejosDelBolso = Math.max(lejosDelBolso, mano.distanceTo(moto.bolso.position));
    }
    expect(moto.grabbed).toBe(true);
    expect(cerca).toBeLessThan(0.3); // la mano llega al regazo
    expect(lejosDelBolso).toBeLessThan(0.2); // y el bolso no se le despega
    expect(moto.s).toBeCloseTo(moto.ruta.length);
    expect(moto.v.view.group.visible).toBe(false); // al final de la calle desaparece
    expect(moto.bolso.visible).toBe(false);
    moto.dispose();
    expect(moto.bolso.parent).toBe(null);
  });
});
