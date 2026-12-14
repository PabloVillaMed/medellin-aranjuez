// Postura en la moto (v3.14.1, render/characterRig.js _rideMoto y RIDE): el
// personaje de verdad (jugador.glb con sus clips) montado en la moto civil.
// Antes quedaba casi de pie (la cadera 9 cm sobre el cojín y las piernas
// estiradas), con los brazos rectos y el pie de la estribera con la punta
// hacia el cielo (se apuntaba el eje del hueso del pie, que no va a los dedos).
// Ahora: sentado, la planta casi plana en la estribera, codos doblados,
// parado con la punta del pie en el piso (la moto se ladea) y, al girar, el
// pecho, los hombros y los codos acompañan la curva.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import * as THREE from 'three';
import { groundHeight } from '../../src/sim/terrain.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';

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

let R;
beforeAll(async () => {
  const rig = await import('../../src/render/characterRig.js');
  await cargar('personajes/jugador', 'public/models/personajes/jugador.glb');
  await cargar('personajes/animaciones', 'public/models/personajes/animaciones.glb', rig.unpackClips);
  await cargar('vehiculos/moto', 'public/models/vehiculos/moto.glb');
  await cargar('vehiculos/moto_2t', 'public/models/vehiculos/moto_2t.glb');
  const { VehicleView } = await import('../../src/render/vehicleMesh.js');
  R = { ...rig, VehicleView };
}, 60000);

/** Monta al jugador como Game._seatPlayer y lo anima `n` cuadros con la moto a `speed` m/s. */
function montar({ speed = 9, lean = 0, steer = 0, n = 90, variant = 'moto' } = {}) {
  const view = new R.VehicleView('moto', { variant });
  // Sobre el piso, como en el juego (en el origen el terreno no está en y = 0).
  view.group.position.y = groundHeight(0, 0, 10);
  const scene = new THREE.Scene();
  scene.add(view.group);
  const rig = new R.CharacterRig(R.PLAYER_LOOK);
  const seat = view.seat;
  rig.root.position.set(seat.x, seat.y - 0.5 + 0.35, seat.z);
  view.group.add(rig.root);
  const ride = view.group.userData.ride;
  Object.assign(ride, { speed, lean, steer, wheelie: 0 });
  for (let i = 0; i < n; i++) {
    // (El ladeo de la moto parada lo pone vehicleMesh.sync con ride.apoyo.)
    view.group.rotation.z = lean + (ride.apoyo ?? 0);
    view.group.updateMatrixWorld(true);
    rig.viewDist = 3;
    rig.rendered = rig.frame;
    rig.animate(1 / 30, { speed: 0, onGround: true, driving: 'moto', aiming: false, steer, sway: 0 });
  }
  scene.updateMatrixWorld(true);
  const B = rig.bones;
  const mundo = (n) => B[n].getWorldPosition(new THREE.Vector3());
  const local = (n) => view.group.worldToLocal(mundo(n));
  return { rig, view, ride, B, mundo, local };
}

describe('postura en la moto', () => {
  it('andando: sentado sobre el sillín, no de pie', () => {
    const { ride, local } = montar();
    const pel = local('Bip01_Pelvis');
    expect(pel.y - ride.seatY).toBeLessThan(0.07);
    expect(pel.y - ride.seatY).toBeGreaterThan(0.0);
    // Rodilla bien doblada: el muslo va hacia adelante más que hacia abajo... casi.
    for (const s of ['L', 'R']) {
      const cad = local(`Bip01_${s}_Thigh`);
      const rod = local(`Bip01_${s}_Calf`);
      const tob = local(`Bip01_${s}_Foot`);
      const muslo = rod.clone().sub(cad);
      const canilla = tob.clone().sub(rod);
      const angulo = muslo.angleTo(canilla);
      expect(angulo).toBeGreaterThan(1.1); // > ~63° de rodilla doblada
    }
  });

  it('andando: los pies en las estriberas con la punta hacia adelante y abajo (no al cielo)', () => {
    const { ride, local } = montar();
    for (const [s, i] of [['L', 0], ['R', 1]]) {
      const tob = local(`Bip01_${s}_Foot`);
      const dedo = local(`Bip01_${s}_Toe0`);
      const peg = ride.pegs[i];
      expect(dedo.y).toBeLessThan(tob.y); // la punta abajo
      expect(dedo.z).toBeLessThan(tob.z - 0.08); // y hacia adelante (-Z)
      // El metatarso sobre la estribera.
      expect(Math.hypot(dedo.y - peg.y, dedo.z - peg.z)).toBeLessThan(0.11);
    }
  });

  it('andando: los brazos sin estirar (codo doblado) y el torso hacia el manubrio', () => {
    const { local } = montar();
    for (const s of ['L', 'R']) {
      const h = local(`Bip01_${s}_UpperArm`);
      const c = local(`Bip01_${s}_Forearm`);
      const m = local(`Bip01_${s}_Hand`);
      const largo = h.distanceTo(c) + c.distanceTo(m);
      expect(h.distanceTo(m) / largo).toBeLessThan(0.87);
    }
    const sp = local('Bip01_Spine');
    const cu = local('Bip01_Neck');
    const incl = Math.atan2(sp.z - cu.z, cu.y - sp.y);
    expect(incl).toBeGreaterThan(0.45);
    expect(incl).toBeLessThan(0.9);
  });

  it('parado: la moto se ladea y la punta del pie izquierdo llega al piso', () => {
    const { ride, view, mundo, local } = montar({ speed: 0 });
    expect(ride.apoyo).toBeGreaterThan(0.15);
    expect(ride.apoyo).toBeLessThan(0.32);
    const dedo = mundo('Bip01_L_Toe0');
    // El piso bajo el pie (no bajo la moto: en la loma cambia).
    const suelo = groundHeight(dedo.x, dedo.z, view.group.position.y + 0.5);
    expect(dedo.y - suelo).toBeLessThan(0.05);
    expect(dedo.y - suelo).toBeGreaterThan(-0.01);
    expect(dedo.y).toBeLessThan(mundo('Bip01_L_Foot').y);
    // El derecho sigue en su estribera.
    expect(Math.abs(local('Bip01_R_Toe0').y - ride.pegs[1].y)).toBeLessThan(0.09);
  });

  it('parado y recostado sobre el pie: no cuenta como giro', () => {
    const { rig } = montar({ speed: 0, lean: 0.06 });
    expect(Math.abs(rig.giro)).toBeLessThan(0.03);
  });

  it('al girar: el codo de adentro baja, el de afuera se abre y el pecho mira a la curva', () => {
    const recto = montar({ speed: 10 });
    const izq = montar({ speed: 10, lean: 0.3 });
    // (En el marco de la moto, que en la curva va inclinada.)
    const codo = (m, s) => m.local(`Bip01_${s}_Forearm`);
    expect(codo(izq, 'L').y).toBeLessThan(codo(recto, 'L').y - 0.02);
    // El de afuera se abre (más afuera de su hombro) y sube.
    const abre = (m) => codo(m, 'R').x - m.local('Bip01_R_UpperArm').x;
    expect(abre(izq)).toBeGreaterThan(abre(recto) + 0.02);
    expect(codo(izq, 'R').y).toBeGreaterThan(codo(recto, 'R').y + 0.03);
    // El hombro de afuera (derecho) adelante del de adentro.
    expect(izq.local('Bip01_R_UpperArm').z).toBeLessThan(izq.local('Bip01_L_UpperArm').z - 0.04);
    expect(Math.abs(recto.local('Bip01_R_UpperArm').z - recto.local('Bip01_L_UpperArm').z)).toBeLessThan(0.02);
    const der = montar({ speed: 10, lean: -0.3 });
    expect(codo(der, 'R').y).toBeLessThan(codo(recto, 'R').y - 0.02);
  });

  // v3.18.1: la RX115 (moto_2t) salía 29 % más grande (la carrocería del modelo
  // no llega a la rueda de adelante y se escalaba solo con ella), el sillín
  // marcado quedaba sobre el tanque y los puños medidos eran las direccionales.
  it('RX115: a escala, sentado detrás del tanque y con los brazos doblados al manubrio', () => {
    const { view, ride, local } = montar({ variant: 'moto_2t' });
    const box = new THREE.Box3().setFromObject(view.group);
    const largo = box.max.z - box.min.z;
    expect(largo).toBeGreaterThan(1.9);
    expect(largo).toBeLessThan(2.0);
    // Sillín de una RX115: unos 77 cm del piso (local, sin el terreno).
    expect(ride.seatY).toBeGreaterThan(0.7);
    expect(ride.seatY).toBeLessThan(0.84);
    const pel = local('Bip01_Pelvis');
    expect(pel.y - ride.seatY).toBeLessThan(0.07);
    expect(pel.y - ride.seatY).toBeGreaterThan(0.0);
    // El tanque termina hacia z = 0,15: la cadera va bien atrás de él.
    expect(pel.z).toBeGreaterThan(0.25);
    for (const [s, i] of [['L', 0], ['R', 1]]) {
      // Puños en el manubrio de verdad: arriba del sillín y no allá adelante.
      const g = ride.grips[i];
      expect(g.y - ride.seatY).toBeGreaterThan(0.18);
      expect(pel.z - g.z).toBeLessThan(0.65);
      const h = local(`Bip01_${s}_UpperArm`);
      const c = local(`Bip01_${s}_Forearm`);
      const m = local(`Bip01_${s}_Hand`);
      const r = h.distanceTo(m) / (h.distanceTo(c) + c.distanceTo(m));
      expect(r).toBeLessThan(0.85);
      expect(r).toBeGreaterThan(0.5);
      expect(m.distanceTo(new THREE.Vector3(g.x, g.y, g.z))).toBeLessThan(0.1);
    }
    // La cabeza no se cae sobre el manubrio.
    expect(local('Bip01_Head').y - ride.grips[0].y).toBeGreaterThan(0.25);
    const sp = local('Bip01_Spine');
    const cu = local('Bip01_Neck');
    expect(Math.atan2(sp.z - cu.z, cu.y - sp.y)).toBeLessThan(0.8);
  });
});
