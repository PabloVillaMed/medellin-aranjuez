// La cinemática de entrada con el raponazo a la vista (v3.15,
// game/storyDirector.js playIntro + game/cineRaponazo.js): después de la
// conversación con la abuela vienen tres tomas por corte seco (la moto llega,
// el arrebato en cámara lenta y la huida con "¡RAPONAZO!"), y al terminar
// (o al saltarla) la moto y el bolso se van de la escena.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { makeRng } from '../../src/sim/rng.js';

const clases = () => ({ add() {}, remove() {}, toggle() {} });
globalThis.document ??= { getElementById: () => null, body: { classList: clases() } };

async function juego() {
  const { World } = await import('../../src/game/world.js');
  const { CharacterRig, PLAYER_LOOK } = await import('../../src/render/characterRig.js');
  const scene = new THREE.Scene();
  const world = {
    scene,
    rng: makeRng(9),
    fixedSpots: [],
    populate() {},
    update() {},
    lanePointNear: (x, z) => ({ x, z, yaw: 0 }),
  };
  world._seatPillion = World.prototype._seatPillion.bind(world);
  world._clearPillion = World.prototype._clearPillion.bind(world);
  const rig = new CharacterRig(PLAYER_LOOK);
  scene.add(rig.root);
  const g = {
    scene,
    world,
    city: {
      pois: [
        { id: 'abuela', x: 0, z: 0 },
        { id: 'metro', x: 120, z: 40 },
        { id: 'mirador', x: -80, z: 60 },
      ],
      buildings: [],
      props: [{ type: 'chair', owner: 'abuela', x: 0, z: 0, rot: 0 }],
    },
    player: { rig, state: { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }, vehicle: null, x: 0, z: 0 },
    camera: new THREE.PerspectiveCamera(),
    camRig: { pos: new THREE.Vector3() },
    hud: { show() {}, big() {}, help() {} },
    effects: { markers: new Map() },
    env: { setTime() {}, night: 0 },
    audio: { hit: vi.fn(), updateTraffic: vi.fn(), listener: null },
    quality: {},
    settings: {},
    missions: { defs: {}, completed: new Set(), active: null },
    fade: 0,
    setFade(f) {
      g.fade = f;
    },
    save: vi.fn(),
  };
  const { StoryDirector } = await import('../../src/game/storyDirector.js');
  return { g, dir: new StoryDirector(g) };
}

describe('cinemática de entrada con el raponazo', () => {
  it('muestra la moto, el arrebato en cámara lenta y la huida, y luego la quita', async () => {
    const { g, dir } = await juego();
    const nada = {};
    dir.playIntro();
    const shots = dir.cinematic.shots;
    expect(shots.length).toBe(7);
    expect(shots[3].lines).not.toContain('intro-08'); // la conversación ya no "cuenta" el robo
    expect(shots[6].lines).toEqual(['intro-08', 'intro-09']);
    const moto = dir.moto;
    expect(moto).toBeTruthy();
    expect(moto.v.view.group.visible).toBe(false);
    const vistas = new Set();
    let lento = 1;
    let fadeEnCortes = 0;
    let titulo = false;
    let calladas = 0;
    for (let i = 0; i < 60 * 240 && dir.cinematic && !dir.cinematic.ending; i++) {
      // (Sin audio, cada línea dura según su texto.)
      dir.updateCinematic(1 / 60, nada);
      const c = dir.cinematic;
      if (!c || c.ending) break;
      vistas.add(c.i);
      if (c.i >= 4) {
        lento = Math.min(lento, dir.timeScale);
        if (c.t > 0.05 && !c.out) fadeEnCortes = Math.max(fadeEnCortes, g.fade);
        expect(moto.v.view.group.visible || moto.s >= moto.ruta.length).toBe(true);
        // Ya perdida de vista al final de la calle, su motor se calla.
        if (moto.s >= moto.ruta.length) calladas += g.audio.updateTraffic.mock.lastCall?.[0].length === 0 ? 1 : 0;
      }
      if (c.i === 6 && c.shots[6].title === '¡RAPONAZO!') titulo = true;
    }
    expect([...vistas]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(moto.grabbed).toBe(true);
    expect(lento).toBeLessThan(0.3);
    expect(g.audio.hit).toHaveBeenCalledTimes(1); // el golpe del arrebato
    expect(titulo).toBe(true);
    expect(calladas).toBeGreaterThan(0);
    // Corte seco entre la llegada, el arrebato y la huida (sin pasar por negro).
    expect(fadeEnCortes).toBeLessThan(0.05);
    // El final: la moto y el bolso ya no están y el tiempo vuelve a la normalidad.
    expect(dir.moto).toBe(null);
    expect(moto.bolso.parent).toBe(null);
    expect(moto.v.view.group.parent).toBe(null);
    expect(dir.timeScale).toBe(1);
  });

  it('saltarla también suelta la moto', async () => {
    const { dir } = await juego();
    dir.playIntro();
    const moto = dir.moto;
    for (let i = 0; i < 30; i++) dir.updateCinematic(1 / 60, {});
    dir.updateCinematic(1 / 60, { jump: true });
    expect(dir.moto).toBe(null);
    expect(moto.bolso.parent).toBe(null);
  });
});
