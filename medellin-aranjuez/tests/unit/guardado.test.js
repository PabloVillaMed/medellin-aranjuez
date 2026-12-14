import { describe, expect, it } from 'vitest';
import {
  RESCATE_KEY,
  RESPALDO_KEY,
  SAVE_KEY,
  aplicarRescate,
  compararVersion,
  escribirPartida,
  historiaPorMisiones,
  leerPartida,
  recuperarRescate,
  rescatePendiente,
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

  it('un respaldo dañado no tumba la partida buena', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.2');
    s.setItem(RESPALDO_KEY, JSON.stringify({ partida: 'abc', missions: {} }));
    const save = leerPartida(s, CHAPTERS);
    expect(save.story.chapter).toBe('cap3');
    expect(save.missions).toHaveLength(5);
  });

  it('no escribe encima de un respaldo que dejó una versión más nueva', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.15.0');
    // Una versión sin guardia reescribe solo la partida.
    s.setItem(SAVE_KEY, JSON.stringify({ money: 1, missions: [], story: { chapter: 'cap1', step: 0 } }));
    expect(escribirPartida(s, { ...partidaCap3(), story: { chapter: 'cap1', step: 0 } }, '3.14.2')).toBe(false);
    expect(JSON.parse(s.getItem(RESPALDO_KEY)).story.chapter).toBe('cap3');
  });

  it('si no se sabe si es la misma partida, el avance queda para recuperarlo', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.2', CHAPTERS);
    // Una pestaña vieja de la misma partida, abierta hace rato: poco tiempo y una misión que el respaldo no conoce.
    s.setItem(SAVE_KEY, JSON.stringify({ money: 700, missions: ['otra'], stats: { playTime: 900 }, story: { chapter: 'cap1', step: 0 } }));
    const cargada = leerPartida(s, CHAPTERS);
    expect(cargada.story.chapter).toBe('cap1');
    expect(rescatePendiente(s, CHAPTERS)).toMatchObject({ story: { chapter: 'cap3' } });
    // Se sigue jugando esa partida (con marca nueva): el respaldo pasa al rescate en vez de borrarse.
    escribirPartida(s, { ...cargada, partida: 'otra-partida' }, '3.14.2', CHAPTERS);
    expect(JSON.parse(s.getItem(RESCATE_KEY)).partida).toBe('abc');
    expect(rescatePendiente(s, CHAPTERS)).toMatchObject({ story: { chapter: 'cap3' }, playTime: 3600 });
    const rec = recuperarRescate(s, CHAPTERS);
    expect(rec).toMatchObject({ partida: 'abc', money: 700, story: { chapter: 'cap3' } });
    expect(rec.missions).toEqual(expect.arrayContaining(['otra', 'raponazo', 'papeles']));
    escribirPartida(s, rec, '3.14.2', CHAPTERS);
    expect(rescatePendiente(s, CHAPTERS)).toBeNull();
    expect(leerPartida(s, CHAPTERS).story.chapter).toBe('cap3');
  });

  it('una partida nueva no borra la anterior más avanzada', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.2', CHAPTERS);
    escribirPartida(s, { partida: 'nueva', money: 500, missions: [], stats: { playTime: 10 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    expect(leerPartida(s, CHAPTERS).story.chapter).toBe('cap1');
    expect(rescatePendiente(s, CHAPTERS)?.story.chapter).toBe('cap3');
    // Un rescate menos avanzado no pisa al que ya hay.
    escribirPartida(s, { partida: 'otra', money: 500, missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    expect(JSON.parse(s.getItem(RESCATE_KEY)).partida).toBe('abc');
    expect(rescatePendiente(memoria(), CHAPTERS)).toBeNull();
  });

  it('dos avances distintos guardados aparte se juntan, no se pisan', () => {
    const s = memoria();
    // Rescate A: capítulo 2 con una misión que B no tiene.
    escribirPartida(s, { partida: 'A', missions: ['raponazo', 'mandingas', 'cobradores'], stats: { playTime: 1200 }, story: { chapter: 'cap2', step: 1, stepId: 'firmas' } }, '3.14.2', CHAPTERS);
    escribirPartida(s, { partida: 'X', missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    // B: capítulo 3 sin esa misión; luego otra partida nueva lo pisaría.
    escribirPartida(s, { partida: 'B', missions: ['cobradores', 'firmas', 'papeles'], stats: { playTime: 3000 }, story: { chapter: 'cap3', step: 1, stepId: 'mural' } }, '3.14.2', CHAPTERS);
    escribirPartida(s, { partida: 'C', missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    const r = rescatePendiente(s, CHAPTERS);
    expect(r.story.chapter).toBe('cap3');
    expect(r.missions).toEqual(expect.arrayContaining(['raponazo', 'mandingas', 'papeles']));
  });

  it('ofrece el rescate aunque sea la misma partida si va más adelante', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.2', CHAPTERS);
    escribirPartida(s, { partida: 'B', missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    // Una pestaña vieja de la misma partida guarda en el capítulo 2.
    escribirPartida(s, { ...partidaCap3(), missions: ['raponazo', 'mandingas', 'cobradores'], story: { chapter: 'cap2', step: 1, stepId: 'firmas' } }, '3.14.2', CHAPTERS);
    expect(rescatePendiente(s, CHAPTERS)?.story.chapter).toBe('cap3');
    expect(recuperarRescate(s, CHAPTERS).story.chapter).toBe('cap3');
  });

  it('recuperar guarda en el mismo paso, con lo último que otra pestaña guardó', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.16.1', CHAPTERS);
    escribirPartida(s, { partida: 'B', money: 50, missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.16.1', CHAPTERS);
    // Otra pestaña guarda la partida B con más plata antes de recuperar.
    escribirPartida(s, { partida: 'B', money: 777, inventory: ['machete'], pos: { x: 3, z: 4 }, missions: [], stats: { playTime: 60 }, story: { chapter: 'cap1', step: 0 } }, '3.16.1', CHAPTERS);
    const r = aplicarRescate(s, '3.16.1', CHAPTERS);
    expect(r.ok).toBe(true);
    // Ya quedó guardada: "Continuar" trae el capítulo 3 con la plata y el inventario de la otra pestaña.
    const g = leerPartida(s, CHAPTERS);
    expect(g).toMatchObject({ partida: 'abc', money: 777, inventory: ['machete'], pos: { x: 3, z: 4 }, story: { chapter: 'cap3' } });
    expect(r.save).toMatchObject({ money: 777, story: { chapter: 'cap3' } });
    expect(rescatePendiente(s, CHAPTERS)).toBeNull();
    expect(aplicarRescate(s, '3.16.1', CHAPTERS)).toBeNull();
  });

  it('recuperar no escribe sobre lo que guardó una versión más nueva', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.16.1', CHAPTERS);
    escribirPartida(s, { partida: 'B', money: 50, missions: [], stats: { playTime: 5 }, story: { chapter: 'cap1', step: 0 } }, '3.16.1', CHAPTERS);
    s.setItem(SAVE_KEY, JSON.stringify({ ...JSON.parse(s.getItem(SAVE_KEY)), money: 999, build: '3.17.0' }));
    const r = aplicarRescate(s, '3.16.1', CHAPTERS);
    expect(r.ok).toBe(false);
    expect(JSON.parse(s.getItem(SAVE_KEY))).toMatchObject({ money: 999, build: '3.17.0' });
  });

  it('si el rescate no cabe, guarda la partida y no pisa el respaldo', () => {
    const s = memoria();
    escribirPartida(s, partidaCap3(), '3.14.2', CHAPTERS);
    const set = s.setItem;
    s.setItem = (k, v) => {
      if (k === RESCATE_KEY) throw new Error('QuotaExceededError');
      set(k, v);
    };
    escribirPartida(s, { partida: 'nueva', money: 500, missions: [], stats: { playTime: 10 }, story: { chapter: 'cap1', step: 0 } }, '3.14.2', CHAPTERS);
    expect(JSON.parse(s.getItem(SAVE_KEY)).partida).toBe('nueva');
    expect(JSON.parse(s.getItem(RESPALDO_KEY)).partida).toBe('abc');
    expect(rescatePendiente(s, CHAPTERS)?.story.chapter).toBe('cap3');
  });
});
