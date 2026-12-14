import { describe, expect, it } from 'vitest';
import { AIM_ASSIST, anglesTo, assistCone, assistStep, pickAssistTarget } from '../../src/sim/aimAssist.js';

const eye = { x: 0, y: 1.6, z: 0 };
// Mirando a -Z (yaw 0, pitch 0); un blanco 20 m adelante, un poquito a la derecha.
const blanco = { x: 0.9, y: 1.3, z: -20 };

describe('autoapuntado', () => {
  it('apagado (0%) no hace nada', () => {
    expect(assistCone(0)).toBe(0);
    expect(pickAssistTarget(eye, 0, 0, [blanco], 0)).toBe(null);
    expect(assistStep(eye, 0, 0, blanco, 0, 1 / 60)).toEqual({ dyaw: 0, dpitch: 0 });
  });

  it('escoge el más cercano a la mira, dentro del cono y del alcance', () => {
    const lejosDeLaMira = { x: 6, y: 1.3, z: -20 };
    const muyLejos = { x: 0, y: 1.3, z: -200 };
    expect(pickAssistTarget(eye, 0, 0, [lejosDeLaMira, blanco, muyLejos], 0.5)).toBe(blanco);
    expect(pickAssistTarget(eye, 0, 0, [lejosDeLaMira], 0.5)).toBe(null);
    expect(pickAssistTarget(eye, 0, 0, [muyLejos], 1)).toBe(null);
  });

  it('arrima de a poco, sin saltos y sin pasarse del blanco', () => {
    let yaw = 0;
    let pitch = 0;
    const a = anglesTo(eye, blanco);
    const e0 = Math.hypot(a.yaw - yaw, a.pitch - pitch);
    const s1 = assistStep(eye, yaw, pitch, blanco, 0.5, 1 / 60);
    // Un cuadro: menos del 5% del camino.
    expect(Math.hypot(s1.dyaw, s1.dpitch)).toBeLessThan(e0 * 0.05);
    expect(Math.sign(s1.dyaw)).toBe(Math.sign(a.yaw));
    for (let i = 0; i < 120; i++) {
      const s = assistStep(eye, yaw, pitch, blanco, 0.5, 1 / 60);
      yaw += s.dyaw;
      pitch += s.dpitch;
    }
    const e = Math.hypot(a.yaw - yaw, a.pitch - pitch);
    expect(e).toBeLessThan(e0 * 0.35); // en dos segundos se arrimó bastante
    expect(Math.sign(a.yaw - yaw)).toBe(Math.sign(a.yaw)); // y no se pasó
  });

  it('el cono es chico: a lo sumo ~6° al 100%', () => {
    expect(assistCone(1)).toBeCloseTo(AIM_ASSIST.cone, 9);
    expect(assistCone(1)).toBeLessThan(0.12);
    expect(assistCone(0.5)).toBeLessThan(assistCone(1));
  });
});
