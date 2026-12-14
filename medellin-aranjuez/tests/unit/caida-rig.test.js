// La caída rodando del jugador con el esqueleto de verdad (v3.24.0).
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';
import * as THREE from 'three';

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

import { CaidaJugador } from '../../src/game/caidaJugador.js';
import { createPlayerState } from '../../src/sim/playerController.js';

describe('el jugador rueda por el piso al caerse de la moto (v3.24.0)', () => {
  it('va tendido y girando cerca del piso, y al final queda de pie y derecho', async () => {
    const { CharacterRig, PLAYER_LOOK } = await import('../../src/render/characterRig.js');
    const rig = new CharacterRig(PLAYER_LOOK);
    const scene = new THREE.Scene();
    scene.add(rig.root);
    const player = { rig, dead: false, aiming: false, state: createPlayerState(0, 0, () => 0, 0) };
    const game = {
      player,
      scene,
      city: { collision: { resolveCircle: (x, z) => ({ x, z, hit: false }) } },
    };
    const caida = new CaidaJugador(game);
    // Moto a 50 km/h hacia −z, cayendo a la derecha.
    caida.empezar({ x: 0, y: 0, z: 0, vx: 0, vz: -14, heading: 0 }, 1);
    const B = rig.bones;
    const v = new THREE.Vector3();
    let rodando = 0;
    let rollMin = Infinity;
    let rollMax = -Infinity;
    for (let i = 0; i < 60 * 12 && caida.activa; i++) {
      rig.viewDist = 3;
      rig.rendered = rig.frame;
      caida.update(1 / 60);
      if (!caida.activa) break;
      if (caida.c.fase === 'rueda' && caida.c.tumbado > 0.99 && rig.deadBlend > 0.95) {
        rodando++;
        rig.root.updateMatrixWorld(true);
        // Alturas sobre el piso donde va (el terreno de la ciudad no es plano).
        const piso = caida.c.y;
        const cab = B.Bip01_Head.getWorldPosition(v).y - piso;
        const pel = B.Bip01_Pelvis.getWorldPosition(v).y - piso;
        // Tendido: cabeza y pelvis cerca del piso, no de pie.
        expect(cab).toBeLessThan(0.9);
        expect(pel).toBeLessThan(0.9);
        // Nada del cuerpo se mete en el piso al dar la vuelta.
        for (const n of ['Bip01_Head', 'Bip01_Pelvis', 'Bip01_L_Hand', 'Bip01_R_Hand', 'Bip01_L_Forearm', 'Bip01_R_Forearm']) {
          expect(B[n].getWorldPosition(v).y - piso).toBeGreaterThan(0.03);
        }
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.root.quaternion);
        rollMin = Math.min(rollMin, up.y);
        rollMax = Math.max(rollMax, up.y);
      }
    }
    expect(rodando).toBeGreaterThan(20);
    // De verdad da vueltas: el "arriba" del personaje pasa por abajo.
    expect(rollMin).toBeLessThan(-0.5);
    expect(rollMax).toBeGreaterThan(0.5);
    expect(caida.activa).toBe(false);
    // Termina de pie, derecho y donde paró.
    for (let i = 0; i < 90; i++) {
      rig.viewDist = 3;
      rig.rendered = rig.frame;
      rig.animate(1 / 60, { speed: 0, onGround: true });
    }
    rig.root.updateMatrixWorld(true);
    expect(rig.root.quaternion.x).toBeCloseTo(0, 6);
    expect(rig.root.quaternion.z).toBeCloseTo(0, 6);
    expect(B.Bip01_Head.getWorldPosition(v).y - player.state.pos.y).toBeGreaterThan(1.3);
    expect(player.state.pos.z).toBeLessThan(-8);
  }, 60000);
});
