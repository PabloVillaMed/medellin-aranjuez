import { describe, expect, it } from 'vitest';
import { StorySystem } from '../../src/game/story.js';
import { CHAPTERS, CHAPTER_1, MISSION_LINES, STORY_CAST, STORY_LINE, STORY_LINES } from '../../src/game/storyLines.js';
import { VOICES } from '../../src/game/dialogueLines.js';
import { createMissionDefs } from '../../src/sim/missions.js';
import { city } from './helpers.js';

const kinds = (evs) => evs.map((e) => e.type);

describe('historia: textos y lugares', () => {
  it('las líneas tienen personaje con voz existente e ids únicos', () => {
    const ids = new Set();
    for (const l of STORY_LINES) {
      expect(ids.has(l.id), l.id).toBe(false);
      ids.add(l.id);
      expect(STORY_CAST[l.who], l.id).toBeDefined();
      expect(VOICES[STORY_CAST[l.who].voice], l.who).toBeDefined();
    }
  });

  it('cada capítulo usa lugares, misiones y líneas que existen', () => {
    const c = city();
    const defs = createMissionDefs(c);
    expect(c.pois.find((p) => p.id === 'abuela')?.type).toBe('food');
    expect(c.buildings.some((b) => b.local?.name === 'Tienda Doña Rosa')).toBe(true);
    for (const ch of CHAPTERS) {
      for (const st of ch.steps) {
        if (st.poi) expect(c.pois.some((p) => p.id === st.poi), st.poi).toBe(true);
        if (st.mission) expect(defs[st.mission], st.mission).toBeDefined();
        for (const id of [...(st.lines ?? []), ...(st.say ?? [])]) expect(STORY_LINE[id], id).toBeDefined();
      }
      for (const id of ch.finale.lines) expect(STORY_LINE[id], id).toBeDefined();
    }
    for (const [id, l] of Object.entries(MISSION_LINES)) {
      expect(defs[id], id).toBeDefined();
      for (const x of [...(l.start ?? []), ...(l.complete ?? [])]) expect(STORY_LINE[x], x).toBeDefined();
    }
  });
});

describe('historia: capítulo 1', () => {
  it('no obliga a ninguna misión: juntar la plata (sin marcador) y pagarle a la abuela', () => {
    const s = new StorySystem(CHAPTERS);
    expect(s.update({ completed: new Set(), money: 0 })).toEqual([]); // sin empezar
    s.start();
    const done = new Set();
    let evs = s.update({ completed: done, money: 100000 });
    expect(s.current.id).toBe('plata');
    // El objetivo no queda marcado en el mapa: no tiene lugar.
    expect(evs[0]).toMatchObject({ type: 'objective', poi: null });
    expect(evs[0].text).toContain('$100.000');
    expect(s.update({ completed: done, money: 100000 })).toEqual([]); // no repite
    expect(s.pendingMission).toBeNull();
    // Hablar con la abuela antes de tiempo no cuenta.
    expect(s.talk('abuela', 380000)).toEqual([]);
    evs = s.update({ completed: done, money: 1040000 });
    expect(s.current.id).toBe('pagar');
    expect(evs[0]).toMatchObject({ type: 'objective', poi: 'abuela' });
    // Si gasta la plata, vuelve a juntarla.
    s.update({ completed: done, money: 800000 });
    expect(s.current.id).toBe('plata');
    s.update({ completed: done, money: 1200000 });
    expect(kinds(s.talk('parque', 1200000))).toEqual([]);
    expect(kinds(s.talk('abuela', 1200000))).toEqual(['pay', 'chapterEnd']);
    expect(s.done).toBe(true);
    expect(s.current).toBeNull();
  });

  it('se guarda y se recupera (también las partidas de antes, que empezaban con Don Óscar)', () => {
    const s = new StorySystem(CHAPTERS);
    s.start();
    s.update({ completed: new Set(), money: 1200000 });
    const t = new StorySystem(CHAPTERS);
    t.restore(JSON.parse(JSON.stringify(s.serialize())));
    expect(t.current.id).toBe('pagar');
    const viejo = new StorySystem(CHAPTERS);
    viejo.restore({ chapter: 'cap1', step: 1 }); // v3.8: paso 1 = juntar la plata
    expect(viejo.current.id).toBe('plata');
    const viejo2 = new StorySystem(CHAPTER_1);
    viejo2.restore({ chapter: 'cap1', step: 0 }); // v3.8: paso 0 = Don Óscar
    expect(viejo2.current.id).toBe('plata');
  });
});

describe('historia: capítulos 2 y 3', () => {
  it('sigue con el capítulo 2: Don Faber, los cobradores, las firmas y la abuela', () => {
    const s = new StorySystem(CHAPTERS);
    s.start();
    s.update({ completed: new Set(), money: 1200000 });
    s.talk('abuela', 1200000);
    expect(s.hasNext).toBe(true);
    expect(s.nextChapter()).toBe(true);
    expect(s.chapter.id).toBe('cap2');
    const done = new Set();
    let evs = s.update({ completed: done, money: 0 });
    expect(evs[0]).toMatchObject({ type: 'objective', poi: 'billares92' });
    evs = s.talk('billares92', 0);
    expect(kinds(evs)).toEqual(['lines']);
    expect(evs[0].ids[0]).toBe('faber-01');
    expect(s.pendingMission).toBe('cobradores');
    done.add('cobradores');
    evs = s.update({ completed: done, money: 0 });
    expect(s.current.id).toBe('firmas');
    expect(evs.find((e) => e.type === 'lines').ids).toEqual(['gloria-03']);
    expect(s.pendingMission).toBe('firmas');
    done.add('firmas');
    s.update({ completed: done, money: 0 });
    expect(kinds(s.talk('abuela', 0))).toEqual(['chapterEnd']);
    // Guardado justo antes de la escena final: al cargar sigue el capítulo 3.
    const t = new StorySystem(CHAPTERS);
    t.restore(JSON.parse(JSON.stringify(s.serialize())));
    expect(t.chapter.id).toBe('cap3');
    expect(t.pendingMission).toBe('papeles');
  });

  it('el capítulo 3 termina la historia', () => {
    const s = new StorySystem(CHAPTERS);
    s.restore({ chapter: 'cap3', stepId: 'papeles', step: 0 });
    const done = new Set(['papeles', 'mural']);
    s.update({ completed: done, money: 0 });
    expect(s.current.id).toBe('novena');
    expect(kinds(s.talk('abuela', 0))).toEqual(['chapterEnd']);
    expect(s.hasNext).toBe(false);
    expect(s.nextChapter()).toBe(false);
  });
});
