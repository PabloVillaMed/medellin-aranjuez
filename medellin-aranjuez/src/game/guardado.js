// Guardado de la partida, a prueba de versiones viejas del juego (sin DOM: se prueba solo).
//
// La partida va en `aranjuez.save.v1`, la misma casilla de siempre, para que
// las versiones de antes la sigan leyendo. Pero las anteriores a la 3.9 no
// conocen los capítulos 2 y 3: si una de ellas queda abierta en otra pestaña
// (o se vuelve a una versión vieja en el mismo navegador) reescribe esa casilla
// con la historia en el capítulo 1 y se perdía el avance. Por eso:
//   1. Cada guardado deja también un respaldo del avance (historia y misiones)
//      en `aranjuez.progreso.v2`, que las versiones viejas no tocan, y una marca
//      de la partida y de la versión que la escribió.
//   2. Al cargar, si la partida la escribió una versión sin marca y sus misiones
//      caben en las del respaldo, se recupera del respaldo la historia más
//      avanzada y las misiones cumplidas.
//   3. La historia nunca queda por detrás de lo que dicen las misiones cumplidas
//      (cumplir la de Doña Gloria quiere decir que ya va en el capítulo 2).
//   4. Una versión no escribe encima de una partida guardada por otra más nueva.

export const SAVE_KEY = 'aranjuez.save.v1';
export const RESPALDO_KEY = 'aranjuez.progreso.v2';

function leerJSON(storage, key) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Compara versiones "3.14.1": negativo si a < b, 0 si iguales, positivo si a > b. Sin versión cuenta como la más vieja. */
export function compararVersion(a, b) {
  const pa = String(a ?? '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b ?? '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** ¿La partida guardada la escribió una versión más nueva que `build`? */
export function esDeVersionNueva(data, build) {
  return !!data?.build && compararVersion(data.build, build) > 0;
}

/** Qué tan avanzada va una historia guardada: [capítulo, paso] (o null si no se reconoce). */
export function rangoHistoria(story, chapters) {
  if (!story) return null;
  const ci = chapters.findIndex((c) => c.id === story.chapter);
  if (ci < 0) return null;
  const steps = chapters[ci].steps;
  let step = story.step ?? -1;
  if (story.stepId) {
    const k = steps.findIndex((s) => s.id === story.stepId);
    if (k >= 0) step = k;
  }
  if (story.done) step = steps.length;
  return [ci, step];
}

function comparaRango(a, b) {
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  return a[0] - b[0] || a[1] - b[1];
}

/** La más avanzada de dos historias guardadas. */
export function historiaMasAvanzada(a, b, chapters) {
  return comparaRango(rangoHistoria(a, chapters), rangoHistoria(b, chapters)) >= 0 ? (a ?? b) : b;
}

/**
 * La historia mínima que implican las misiones cumplidas (o null si ninguna de
 * la historia): justo después de la última misión de la historia cumplida.
 * Las misiones de la historia solo se ofrecen cuando la historia llega a ellas.
 */
export function historiaPorMisiones(missions, chapters) {
  const hechas = new Set(missions ?? []);
  let mejor = null;
  chapters.forEach((ch, ci) => {
    ch.steps.forEach((st, si) => {
      if (st.kind === 'mission' && hechas.has(st.mission)) mejor = [ci, si + 1];
    });
  });
  if (!mejor) return null;
  const [ci, si] = mejor;
  const ch = chapters[ci];
  const sig = ch.steps[si];
  return { chapter: ch.id, step: si, stepId: sig?.id ?? null, done: si >= ch.steps.length };
}

/**
 * Lee la partida guardada y la repara con el respaldo si hace falta.
 * Devuelve null si no hay partida.
 */
export function leerPartida(storage, chapters) {
  const save = leerJSON(storage, SAVE_KEY);
  if (!save || typeof save !== 'object') return null;
  const resp = leerJSON(storage, RESPALDO_KEY);
  const out = { ...save };
  const misiones = Array.isArray(save.missions) ? save.missions : [];
  if (resp?.partida && (!save.partida || save.partida === resp.partida)) {
    const respMis = new Set(resp.missions ?? []);
    const mismaPartida = save.partida === resp.partida;
    // Escrita por una versión vieja (sin marca): es la misma partida si ya
    // llevaba alguna misión, no trae misiones que el respaldo no conozca y
    // lleva al menos la mitad del tiempo jugado (una partida nueva empezada en
    // la versión vieja arranca de cero).
    const tiempo = save.stats?.playTime ?? 0;
    const viejaDeLaMisma =
      !save.partida && misiones.length > 0 && misiones.every((m) => respMis.has(m)) && tiempo >= (resp.playTime ?? 0) * 0.5;
    if (mismaPartida || viejaDeLaMisma) {
      out.missions = [...new Set([...misiones, ...respMis])];
      out.story = historiaMasAvanzada(save.story, resp.story, chapters);
      out.partida = resp.partida;
    }
  }
  const minima = historiaPorMisiones(out.missions, chapters);
  if (minima) out.story = historiaMasAvanzada(out.story, minima, chapters);
  return out;
}

/**
 * Guarda la partida y su respaldo. No escribe si la partida guardada es de una
 * versión más nueva (otra pestaña ya actualizada): devuelve false.
 */
export function escribirPartida(storage, data, build) {
  const actual = leerJSON(storage, SAVE_KEY);
  if (esDeVersionNueva(actual, build)) return false;
  const conMarca = { ...data, build };
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(conMarca));
    storage.setItem(
      RESPALDO_KEY,
      JSON.stringify({ partida: data.partida, build, story: data.story, missions: data.missions, playTime: data.stats?.playTime ?? 0 }),
    );
  } catch {
    // Sin almacenamiento (modo privado lleno): se sigue jugando sin guardar.
  }
  return true;
}

/** Marca nueva para una partida. */
export function nuevaPartida() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
