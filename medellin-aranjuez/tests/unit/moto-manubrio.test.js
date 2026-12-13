// Manubrio de las motos (v3.16.0, sim/manubrio.js y render/vehicleMesh.js
// splitManubrio / _turnBars): cada moto separa del cuerpo su manubrio (puños,
// manetas y espejos) y lo gira con la dirección sobre un eje inclinado, junto
// con la rueda de adelante; las manos del piloto (ride.grips) van con él.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assets } from '../../src/render/assets.js';
import { VehicleView } from '../../src/render/vehicleMesh.js';
import { VEHICLE_VARIANTS } from '../../src/sim/vehicleVariants.js';
import { createVehicleState, emptyDriveInput, stepVehicle, steerLimitAt } from '../../src/sim/vehiclePhysics.js';
import { MANUBRIO, anguloManubrio, topeManubrio } from '../../src/sim/manubrio.js';

const DEG = Math.PI / 180;
const flat = { groundHeight: () => 0, collision: { query: () => [] }, bounds: { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 } };
const MOTOS = Object.entries(VEHICLE_VARIANTS).filter(([, v]) => v.type === 'moto');

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  for (const model of new Set(MOTOS.map(([, v]) => v.model))) {
    const buf = fs.readFileSync(path.resolve('public/models/vehiculos', `${model}.glb`));
    const gltf = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
    assets.items.set(`vehiculos/${model}`, gltf);
  }
});

/** Caja del manubrio en el espacio del vehículo. */
function caja(view) {
  view.group.position.set(0, 0, 0);
  view.group.rotation.set(0, 0, 0);
  view.group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(view.manubrio);
}

describe('manubrio: cuánto se ve girado', () => {
  it('a fondo: ~29° parada, menos rápido, nunca menos que la rueda de la física', () => {
    expect(topeManubrio(0)).toBeCloseTo(MANUBRIO.quieta, 6);
    expect(topeManubrio(0)).toBeGreaterThan(25 * DEG);
    expect(topeManubrio(25)).toBeLessThan(10 * DEG);
    expect(topeManubrio(25)).toBeGreaterThan(6 * DEG); // se sigue notando rápido
    for (let v = 0; v < 40; v += 1) expect(topeManubrio(v + 1)).toBeLessThan(topeManubrio(v));
    const s = createVehicleState('moto', 0, 0, 0, () => 0, 'moto');
    // Jugador: sigue el mando ya filtrado (steerCmd).
    Object.assign(s, { forwardSpeed: 0, steerCmd: 1, steer: 0.3 });
    expect(anguloManubrio(s)).toBeCloseTo(MANUBRIO.quieta, 6);
    Object.assign(s, { forwardSpeed: 20, steerCmd: -1, steer: -0.03 });
    expect(anguloManubrio(s)).toBeCloseTo(-topeManubrio(20), 6);
    // Si la física gira más que el tope (moto que se cae), se ve lo de la física.
    Object.assign(s, { forwardSpeed: 20, steerCmd: 0, steer: 0.5 });
    expect(anguloManubrio(s)).toBeCloseTo(0.5, 6);
    // Motos de la calle (sin steerCmd): su giro sobre el tope de la física.
    // (Las de la calle giran la rueda bastante: ahí manda la física.)
    Object.assign(s, { forwardSpeed: 10, steerCmd: 0, steer: steerLimitAt(s.spec, 10) * 0.5 });
    expect(anguloManubrio(s)).toBeCloseTo(Math.max(0.5 * topeManubrio(10), s.steer), 6);
    Object.assign(s, { forwardSpeed: 30, steerCmd: 0, steer: -steerLimitAt(s.spec, 30) * 0.2 });
    expect(anguloManubrio(s)).toBeCloseTo(-Math.max(0.2 * topeManubrio(30), -s.steer), 6);
    Object.assign(s, { forwardSpeed: 10, steerCmd: 0, steer: 0 });
    expect(anguloManubrio(s)).toBe(0);
  });

  it('con la tecla del jugador sostenida el manubrio entra hacia ese lado', () => {
    const s = createVehicleState('moto', 0, 0, 0, () => 0, 'moto');
    const env = { ...flat, isPlayer: true };
    for (let i = 0; i < 90; i++) stepVehicle(s, { ...emptyDriveInput(), throttle: s.forwardSpeed < 8 ? 1 : 0 }, 1 / 60, env);
    for (let i = 0; i < 30; i++) stepVehicle(s, { ...emptyDriveInput(), throttle: 0.3, steer: 1 }, 1 / 60, env);
    const a = anguloManubrio(s);
    expect(a).toBeGreaterThan(12 * DEG);
    expect(a).toBeGreaterThan(s.steer * 1.4); // se nota más que la rueda de la física
  });

  it('al bajarse con el giro apretado, el manubrio vuelve con la rueda', () => {
    const s = createVehicleState('moto', 0, 0, 0, () => 0, 'moto');
    const env = { ...flat, isPlayer: true };
    for (let i = 0; i < 90; i++) stepVehicle(s, { ...emptyDriveInput(), throttle: s.forwardSpeed < 8 ? 1 : 0 }, 1 / 60, env);
    for (let i = 0; i < 30; i++) stepVehicle(s, { ...emptyDriveInput(), throttle: 0.3, steer: 1 }, 1 / 60, env);
    expect(Math.abs(s.steerCmd)).toBeGreaterThan(0.5);
    // Parqueada rodando hasta detenerse: ya sin el mando del jugador.
    for (let i = 0; i < 120; i++) stepVehicle(s, { ...emptyDriveInput(), brake: 0.4 }, 1 / 60, flat);
    expect(s.steerCmd).toBe(0);
    expect(Math.abs(anguloManubrio(s))).toBeLessThan(2 * DEG);
  });
});

describe('manubrio: todas las motos lo giran', () => {
  for (const [id] of MOTOS) {
    it(id, () => {
      const view = new VehicleView('moto', { variant: id });
      expect(view.fromModel, id).toBe(true);
      expect(view.manubrio, id).toBeTruthy();
      const ride = view.group.userData.ride;
      // Lo separado es el manubrio: ancho, por encima del sillín, delante de él.
      const b = caja(view);
      expect(b.max.x - b.min.x, id).toBeGreaterThan(0.6);
      expect(b.min.y, id).toBeGreaterThan(ride.seatY);
      expect(b.max.z, id).toBeLessThan(ride.seatZ - 0.2);
      let tris = 0;
      view.manubrio.traverse((o) => o.isMesh && (tris += o.geometry.index.count / 3));
      expect(tris, id).toBeGreaterThan(80);
      // Y ya no queda en la carrocería (no se dibuja dos veces).
      const body = new THREE.Box3();
      view.bodyMesh.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry;
        const p = new THREE.Vector3();
        const idx = g.index.array;
        for (let i = 0; i < idx.length; i++) {
          p.fromBufferAttribute(g.attributes.position, idx[i]).applyMatrix4(o.matrixWorld);
          if (p.y > ride.seatY + 0.05 && p.z < ride.seatZ - 0.2) body.expandByPoint(p);
        }
      });
      expect(body.max.x, id).toBeLessThan(b.max.x - 0.04);

      // Derecho: nada girado.
      const s = createVehicleState('moto', 0, 0, 0, () => 0, id);
      view.sync(s, 0, 0);
      expect(view.barAngle).toBe(0);
      const g0 = ride.grips.map((g) => ({ ...g }));
      const front0 = view.frontPivots[0].quaternion.clone();

      // Parada con el manubrio a la derecha: el puño derecho va hacia atrás
      // (+Z) y el izquierdo hacia adelante; la rueda gira igual.
      Object.assign(s, { steerCmd: 1, steer: 0.35, forwardSpeed: 0 });
      view.sync(s, 0, 0);
      expect(view.barAngle, id).toBeCloseTo(MANUBRIO.quieta, 6);
      const der = ride.grips[g0[0].x > 0 ? 0 : 1];
      const izq = ride.grips[g0[0].x > 0 ? 1 : 0];
      const der0 = g0[g0[0].x > 0 ? 0 : 1];
      const izq0 = g0[g0[0].x > 0 ? 1 : 0];
      expect(der.z - der0.z, id).toBeGreaterThan(0.02);
      expect(izq.z - izq0.z, id).toBeLessThan(-0.02);
      // Los puños siguen a la misma distancia del eje (giran, no se estiran).
      const piv = view.manubrioPivote;
      const ax = view.manubrioEje;
      const radio = (g) => {
        const d = new THREE.Vector3(g.x - piv.x, g.y - piv.y, g.z - piv.z);
        return d.sub(ax.clone().multiplyScalar(d.dot(ax))).length();
      };
      expect(radio(der), id).toBeCloseTo(radio(der0), 6);
      // El eje se inclina hacia atrás como el de una moto de verdad.
      expect(Math.acos(ax.y) / DEG, id).toBeGreaterThan(20);
      expect(ax.z, id).toBeGreaterThan(0);
      // La rueda de adelante también giró hacia la derecha.
      expect(view.frontPivots[0].quaternion.angleTo(front0), id).toBeGreaterThan(0.3);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(view.frontPivots[0].quaternion);
      expect(fwd.x, id).toBeGreaterThan(0.2);
      // La carrocería de la plantilla no se tocó (otra moto con el mismo GLB la usa).
      const otra = new VehicleView('moto', { variant: id });
      expect(otra.group.userData.ride.grips[0].x, id).toBeCloseTo(g0[0].x, 6);
    });
  }
});
