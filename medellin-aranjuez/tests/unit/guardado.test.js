import { describe, expect, it } from 'vitest';
import {
  RESPALDO_KEY,
  SAVE_KEY,
  compararVersion,
  escribirPartida,
  historiaPorMisiones,
  leerPartida,
} from '../../src/game/guardado.js';
import { StorySystem } from '../../src/game/story.js';
import { CHAPTERS } from '../../src/game/storyLines.js';

function memoria() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    raw: m,
  };
}

const partidaCap3 = () => ({
  partida: 'abc',
  money: 9000,
  missions: ['raponazo', 'mandingas', 'cobradores', 'firmas', 'papeles'],
  stats: { playTime: 3600 },
  story: { chapter: 'cap3', step: 1, stepId: 'mural', done: false },
});

describe('guardado de la partida', () => {
  it('compara versiones', () => {
    expect(compararVersion('3.14.1', '3.14.0')).toBeGreaterThan(0);
    expect(compararVersion('3.9.0', '3.14.0')).toBeLessThan(0);
    expect(compararVersion('3.14.0', '3.14.0')).toBe(0);
    expect(compararVersion(undefined, '1.0.0')).toBeLessThan(0);
  });

  it('guarda con marca de versión y deja el respaldo', () => {
    const s = memoria();
    expect(escribirPartida(s, partidaCap3(), '3.14.1')).toBe(true);
    expect(JSON.parse(s.getItem(SAVE_KEY)).build).toBe('3.14.1');
    const r = JSON.parse(s.getItem(RESPALDO_KEY));
    expect(r.partida).toBe('abc');
    expect(r.story.chapter).toBe('cap3');
    expect(leerPartida(s, CHAPTERS).story.stepId).toBe('mural');
  });

  it('recupera el capítulo 3 cuando una versión vieja reescribió la partida en el capítulo 1', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.1');
    // Pestaña vieja (sin marca ni capítulos 2 y 3) que guarda lo que tenía en memoria.
    s.setItem(
      SAVE_KEY,
      JSON.stringify({ money: 7000, missions: ['raponazo', 'mandingas', 'cobradores'], stats: { playTime: 3000 }, story: { chapter: 'cap1', step: 0, done: false } }),
    );
    const save = leerPartida(s, CHAPTERS);
    expect(save.story.chapter).toBe('cap3');
    expect(save.story.stepId).toBe('mural');
    expect(save.missions).toEqual(expect.arrayContaining(['firmas', 'papeles']));
    expect(save.money).toBe(7000);
    expect(save.partida).toBe('abc');
    const story = new StorySystem(CHAPTERS);
    story.restore(save.story);
    expect(story.chapter.id).toBe('cap3');
    expect(story.current.id).toBe('mural');
  });

  it('no mezcla el respaldo con una partida nueva empezada en la versión vieja', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.1');
    s.setItem(SAVE_KEY, JSON.stringify({ money: 500, missions: [], stats: { playTime: 60 }, story: { chapter: 'cap1', step: 0 } }));
    expect(leerPartida(s, CHAPTERS).story.chapter).toBe('cap1');
    s.setItem(SAVE_KEY, JSON.stringify({ money: 900, missions: ['mandingas'], stats: { playTime: 300 }, story: { chapter: 'cap1', step: 0 } }));
    const save = leerPartida(s, CHAPTERS);
    expect(save.story.chapter).toBe('cap1');
    expect(save.missions).toEqual(['mandingas']);
  });

  it('no mezcla el respaldo de otra partida', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.1');
    escribirPartida(s, { partida: 'nueva', money: 500, missions: [], stats: { playTime: 10 }, story: { chapter: 'cap1', step: 0 } }, '3.14.1');
    expect(leerPartida(s, CHAPTERS).story.chapter).toBe('cap1');
  });

  it('la historia no queda por detrás de las misiones cumplidas', () => {
    expect(historiaPorMisiones(['mandingas'], CHAPTERS)).toBeNull();
    expect(historiaPorMisiones(['cobradores'], CHAPTERS)).toMatchObject({ chapter: 'cap2', stepId: 'firmas' });
    expect(historiaPorMisiones(['cobradores', 'firmas'], CHAPTERS)).toMatchObject({ chapter: 'cap2', stepId: 'contar' });
    expect(historiaPorMisiones(['cobradores', 'firmas', 'papeles', 'mural'], CHAPTERS)).toMatchObject({ chapter: 'cap3', stepId: 'novena' });
    const s = memoria();
    s.setItem(SAVE_KEY, JSON.stringify({ missions: ['cobradores', 'firmas'], story: { chapter: 'cap1', step: 1 } }));
    expect(leerPartida(s, CHAPTERS).story).toMatchObject({ chapter: 'cap2', stepId: 'contar' });
  });

  it('una versión vieja con guardia no escribe encima de una partida más nueva', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.15.0');
    expect(escribirPartida(s, { ...partidaCap3(), story: { chapter: 'cap1', step: 0 } }, '3.14.1')).toBe(false);
    expect(JSON.parse(s.getItem(SAVE_KEY)).story.chapter).toBe('cap3');
    expect(escribirPartida(s, partidaCap3(), '3.15.0')).toBe(true);
  });

  it('sin partida guardada devuelve null y aguanta datos dañados', () => {
    const s = memoria();
    expect(leerPartida(s, CHAPTERS)).toBeNull();
    s.setItem(SAVE_KEY, '{roto');
    expect(leerPartida(s, CHAPTERS)).toBeNull();
    s.setItem(SAVE_KEY, JSON.stringify({ money: 1 }));
    s.setItem(RESPALDO_KEY, '{roto');
    expect(leerPartida(s, CHAPTERS).money).toBe(1);
  });
});
