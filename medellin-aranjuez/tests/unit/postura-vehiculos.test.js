// Postura en todos los vehículos (v3.25.0). La moto urbana (tipo CB110),
// la doble propósito 125 (XR), la TT y la de la Policía medían los puños en
// la máscara del farol o el tablero (el manubrio de las doble propósito va
// alto y casi encima del sillín, fuera de la ventana de búsqueda): el piloto
// cogía el manubrio por el centro, encorvado, con la cadera sobre el tanque y
// en la urbana un pie en el escape. Y en las camionetas compactas, la van y
// el hatch pequeño la cabeza del conductor asomaba por el techo.
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import * as THREE from 'three';
import { groundHeight } from '../../src/sim/terrain.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';
import { sinTexturas } from './glbSinTexturas.js';
async function cargar(key, file, post) {
  await MeshoptDecoder.ready;
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(sinTexturas(file), '');
  assets.items.set(key, post ? (post(g) ?? g) : g);
}
let R;
let V;
const noop = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'canvas' ? {} : noop), apply: () => noop, set: () => true });
const docPrevio = globalThis.document;
beforeAll(async () => {
  // (Los rótulos del taxi, la patrulla y los buses se pintan en un canvas.)
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => noop, style: {} }) };
  const rig = await import('../../src/render/characterRig.js');
  V = (await import('../../src/sim/vehicleVariants.js')).VEHICLE_VARIANTS;
  await cargar('personajes/jugador', 'public/models/personajes/jugador.glb');
  await cargar('personajes/animaciones', 'public/models/personajes/animaciones.glb', rig.unpackClips);
  const models = new Set(Object.values(V).map((v) => v.model ?? v.type));
  for (const m of models) if (fs.existsSync('public/models/vehiculos/' + m + '.glb')) await cargar('vehiculos/' + m, 'public/models/vehiculos/' + m + '.glb');
  const { VehicleView } = await import('../../src/render/vehicleMesh.js');
  R = { ...rig, VehicleView };
  return () => {
    if (docPrevio === undefined) delete globalThis.document;
  };
}, 200000);

/** Monta al jugador como Game._seatPlayer y lo anima (andando, derecho). */
function montar(id) {
  const tipo = V[id].type;
  const view = new R.VehicleView(tipo, { variant: id });
  const scene = new THREE.Scene();
  scene.add(view.group);
  const rig = new R.CharacterRig(R.PLAYER_LOOK);
  const seat = view.seat;
  rig.root.position.set(seat.x, seat.y - 0.5 + (tipo === 'moto' ? 0.35 : 0), seat.z);
  view.group.add(rig.root);
  const ride = view.group.userData.ride;
  if (ride) Object.assign(ride, { speed: 9, lean: 0, steer: 0, wheelie: 0 });
  for (let i = 0; i < 60; i++) {
    view.group.updateMatrixWorld(true);
    rig.viewDist = 3;
    rig.rendered = rig.frame;
    rig.animate(1 / 30, { speed: 0, onGround: true, driving: tipo === 'moto' ? 'moto' : 'car', aiming: false, steer: 0, sway: 0 });
  }
  scene.updateMatrixWorld(true);
  const W = (n) => rig.bones[n].getWorldPosition(new THREE.Vector3());
  const L = (n) => view.group.worldToLocal(W(n));
  const mallas = [];
  view.group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    for (let a = o; a; a = a.parent) if (a === rig.root) return;
    mallas.push(o);
  });
  return { view, ride, W, L, mallas, seat };
}

const MOTOS = () => Object.keys(V).filter((id) => V[id].type === 'moto');
const CARROS = () => Object.keys(V).filter((id) => V[id].type !== 'moto');

describe('postura del piloto en todas las motos', () => {
  it('hay motos y carros que revisar', () => {
    expect(MOTOS().length).toBeGreaterThanOrEqual(9);
    expect(CARROS().length).toBeGreaterThanOrEqual(15);
  });
  it.each(['moto', 'moto_urbana', 'moto_xr', 'domicilio', 'moto_2t', 'moto_enduro', 'moto_tt', 'scooter', 'policia_moto'])('%s: sentado en el sillín, manos en los puños de las puntas del manubrio, pies en las estriberas', (id) => {
    const { ride, L, mallas } = montar(id);
    const pel = L('Bip01_Pelvis');
    expect(pel.y - ride.seatY).toBeGreaterThan(0);
    expect(pel.y - ride.seatY).toBeLessThan(0.08);
    // Puños a los lados (no en el centro) y sobre el manubrio de verdad: hay malla a menos de 6 cm.
    const p = new THREE.Vector3();
    const cerca = (g) => {
      const q = new THREE.Vector3(g.x, g.y, g.z);
      let d = Infinity;
      for (const m of mallas) {
        const a = m.geometry.attributes.position;
        const inv = m.matrixWorld;
        for (let i = 0; i < a.count; i++) {
          p.fromBufferAttribute(a, i).applyMatrix4(inv);
          d = Math.min(d, p.distanceTo(q));
        }
      }
      return d;
    };
    for (const [s, i, sg] of [['L', 0, -1], ['R', 1, 1]]) {
      const g = ride.grips[i];
      expect(Math.sign(g.x)).toBe(sg);
      expect(Math.abs(g.x)).toBeGreaterThan(0.2);
      expect(Math.abs(g.x)).toBeLessThan(0.48);
      expect(g.y - ride.seatY).toBeGreaterThan(0.1);
      expect(cerca(g)).toBeLessThan(0.06);
      // La cadera detrás del manubrio (no sobre el tanque) pero sin quedar lejos de él.
      expect(pel.z - g.z).toBeGreaterThan(0.38);
      expect(pel.z - g.z).toBeLessThan(0.65);
      const m = L(`Bip01_${s}_Hand`);
      expect(Math.hypot(m.x - g.x, m.y - g.y, m.z - g.z)).toBeLessThan(0.1);
      const h = L(`Bip01_${s}_UpperArm`);
      const c = L(`Bip01_${s}_Forearm`);
      const r = h.distanceTo(m) / (h.distanceTo(c) + c.distanceTo(m));
      expect(r).toBeGreaterThan(0.55);
      expect(r).toBeLessThan(0.87);
      // Antebrazos sin cruzarse: el codo por fuera de la mano o casi.
      expect(sg * (c.x - m.x)).toBeGreaterThan(-0.08);
      // El metatarso en su estribera (o en el piso de la scooter).
      const peg = ride.pegs[i];
      expect(Math.sign(peg.x)).toBe(sg);
      const dedo = L(`Bip01_${s}_Toe0`);
      expect(Math.hypot(dedo.y - peg.y, dedo.z - peg.z)).toBeLessThan(0.12);
      expect(Math.abs(dedo.x - peg.x)).toBeLessThan(0.08);
      // Y la estribera cerca de la vertical del sillín, no en el escape de atrás.
      expect(Math.abs(peg.z - pel.z)).toBeLessThan(0.36);
    }
  });
});

describe('conductor de carros y buses', () => {
  it('ningún conductor asoma la cabeza por el techo', () => {
    const rc = new THREE.Raycaster();
    const malos = [];
    for (const id of CARROS()) {
      const { W, mallas } = montar(id);
      const cab = W('Bip01_Head');
      rc.set(new THREE.Vector3(cab.x, cab.y + 4, cab.z), new THREE.Vector3(0, -1, 0));
      const h = rc.intersectObjects(mallas, false);
      expect(h.length, id).toBeGreaterThan(0);
      // Coronilla unos 20 cm sobre el hueso de la cabeza; el techo por encima, con su lámina.
      if (h[0].point.y - (cab.y + 0.2) < 0.02) malos.push(`${id}: ${(h[0].point.y - cab.y - 0.2).toFixed(2)}`);
    }
    expect(malos).toEqual([]);
  });
});
