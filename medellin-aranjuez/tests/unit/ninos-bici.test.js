// Niños en bicicleta (v3.22.2): la cicla, el pedaleo y la postura del niño.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';
import * as THREE from 'three';
import { CICLA, deDia, gira, inclinacion, pedales } from '../../src/sim/bicis.js';

/** GLB sin texturas (en Node no hay con qué decodificarlas; la pose no las necesita). */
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

beforeAll(async () => {
  const rig = await import('../../src/render/characterRig.js');
  await cargar('personajes/jugador', 'public/models/personajes/jugador.glb');
  await cargar('personajes/animaciones', 'public/models/personajes/animaciones.glb', rig.unpackClips);
}, 60000);

describe('niños en bicicleta (v3.22.2)', () => {
  it('los pedales giran opuestos y el de abajo va hacia atrás', () => {
    const [l, r] = pedales(0);
    expect(r.y).toBeLessThan(l.y);
    expect(l.x).toBeLessThan(0);
    expect(r.x).toBeGreaterThan(0);
    const [, r2] = pedales(0.3);
    expect(r2.z).toBeGreaterThan(r.z); // el de abajo, hacia atrás (+z)
    expect(gira(2 * Math.PI * CICLA.rueda * CICLA.plato)).toBeCloseTo(2 * Math.PI, 6); // una vuelta de pedal
  });
  it('se inclina hacia adentro como la moto y solo de día', () => {
    expect(inclinacion(4, 0.5)).toBeLessThan(0);
    expect(inclinacion(4, -0.5)).toBeGreaterThan(0);
    expect(Math.abs(inclinacion(20, 5))).toBeLessThanOrEqual(CICLA.inclinaMax);
    expect(deDia(10)).toBe(true);
    expect(deDia(22)).toBe(false);
  });
  it('el niño va sentado en el sillín con los pies en los pedales', async () => {
    const { crearCicla } = await import('../../src/game/bicis.js');
    const { CharacterRig, PLAYER_LOOK } = await import('../../src/render/characterRig.js');
    const b = crearCicla(0xd8282f);
    const look = { ...PLAYER_LOOK, scale: CICLA.escala };
    const rig = new CharacterRig(look);
    b.cuerpo.add(rig.root);
    rig.root.position.set(0, 0, CICLA.sillin.z);
    const ride = b.cuerpo.userData.ride;
    ride.speed = 3.5;
    let th = 0;
    for (let i = 0; i < 60; i++) {
      th += gira(3.5 / 60);
      pedales(th, ride.pegs);
      b.group.updateMatrixWorld(true);
      rig.viewDist = 3;
      rig.rendered = rig.frame;
      rig.animate(1 / 60, { speed: 0, onGround: true, driving: 'moto', steer: 0, sway: 0 });
    }
    b.group.updateMatrixWorld(true);
    const B = rig.bones;
    const pel = B.Bip01_Pelvis.getWorldPosition(new THREE.Vector3());
    expect(Math.abs(pel.y - CICLA.sillin.y)).toBeLessThan(0.2);
    expect(Math.abs(pel.z - CICLA.sillin.z)).toBeLessThan(0.2);
    for (const [i, side] of [[0, 'L'], [1, 'R']]) {
      const f = B[`Bip01_${side}_Foot`].getWorldPosition(new THREE.Vector3());
      const p = ride.pegs[i];
      expect(Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z)).toBeLessThan(0.12);
    }
    // Las manos en el manubrio.
    const h = B.Bip01_R_Hand.getWorldPosition(new THREE.Vector3());
    const g = ride.grips[1];
    expect(Math.hypot(h.x - g.x, h.y - g.y, h.z - g.z)).toBeLessThan(0.25);
  });
});
