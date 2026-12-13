// Máquina de estados de la historia (sin DOM ni three.js: se prueba sola).
// La historia es una lista de capítulos y cada capítulo una lista de pasos
// (ver CHAPTERS en storyLines.js):
//   mission  termina cuando se cumple la misión `mission` (dador en `poi`)
//   money    termina cuando el jugador junta `amount` (o `chapter.rent`)
//   talk     termina al hablar (E) en `poi`; con `pay`, si alcanza la plata
// update() y talk() devuelven eventos que ejecuta el juego:
//   {type:'objective', text, poi, hint} · {type:'lines', ids} · {type:'line', id}
//   {type:'pay', amount} · {type:'chapterEnd', chapter}
// Al terminar un capítulo la historia queda en pausa (done) hasta nextChapter(),
// que el juego llama después de la escena final.

export class StorySystem {
  constructor(chapters) {
    this.chapters = Array.isArray(chapters) ? chapters : [chapters];
    this.ch = 0;
    this.step = -1; // -1 = sin empezar (antes de la cinemática)
    this.done = false;
    this._shown = null;
    this._entered = -1; // último paso cuyas líneas `say` ya se dijeron
  }

  get chapter() {
    return this.chapters[this.ch];
  }

  get current() {
    return this.step >= 0 && !this.done ? (this.chapter.steps[this.step] ?? null) : null;
  }

  /** ¿Se terminaron todos los capítulos? */
  get finished() {
    return this.done && this.ch >= this.chapters.length - 1;
  }

  /** ¿Hay otro capítulo esperando después de la escena final? */
  get hasNext() {
    return this.done && this.ch < this.chapters.length - 1;
  }

  start() {
    this.step = 0;
    this.done = false;
    this._shown = null;
    this._entered = -1;
  }

  /** Pasa al capítulo siguiente (después de la escena final del actual). */
  nextChapter() {
    if (!this.hasNext) return false;
    this.ch++;
    this.start();
    return true;
  }

  _amount(st) {
    return st.amount ?? st.pay ?? this.chapter.rent ?? 0;
  }

  /** Texto del objetivo actual (con el avance de la plata). */
  objectiveText(money) {
    const st = this.current;
    if (!st) return '';
    if (st.kind === 'money') {
      const need = this._amount(st);
      return `${st.text} ($${Math.min(money, need).toLocaleString('es-CO')} / $${need.toLocaleString('es-CO')})`;
    }
    return st.text;
  }

  /** ctx = {completed: Set de misiones cumplidas, money} */
  update(ctx) {
    const events = [];
    for (let guard = 0; guard < 6; guard++) {
      const st = this.current;
      if (!st) break;
      const prev = this.chapter.steps[this.step - 1];
      if (st.kind === 'mission' && ctx.completed.has(st.mission)) this.step++;
      else if (st.kind === 'money' && ctx.money >= this._amount(st)) this.step++;
      else if (st.kind === 'talk' && st.pay && ctx.money < st.pay && prev?.kind === 'money') {
        this.step--;
        this._entered = this.step; // al volver a juntar la plata no se repiten las líneas
      } else break;
    }
    const st = this.current;
    if (st && this._entered !== this.step) {
      this._entered = this.step;
      if (st.say?.length) events.push({ type: 'lines', ids: [...st.say] });
    }
    const text = this.objectiveText(ctx.money);
    if (st && text !== this._shown) {
      this._shown = text;
      events.push({ type: 'objective', text, poi: st.poi ?? null, hint: st.hint ?? null });
    }
    return events;
  }

  /** Misión de la historia que toca ahora (para desbloquearla), o null. */
  get pendingMission() {
    const st = this.current;
    return st?.kind === 'mission' ? st.mission : null;
  }

  /** El jugador presiona E en un lugar. Devuelve eventos (vacío si no es de la historia). */
  talk(poiId, money) {
    const st = this.current;
    if (!st || st.kind !== 'talk' || st.poi !== poiId) return [];
    if (st.pay && money < st.pay) return [{ type: 'line', id: 'rosa-falta' }];
    const events = [];
    if (st.pay) events.push({ type: 'pay', amount: st.pay });
    if (st.lines?.length) events.push({ type: 'lines', ids: [...st.lines] });
    this.step++;
    this._shown = null;
    if (this.step >= this.chapter.steps.length) {
      this.done = true;
      events.push({ type: 'chapterEnd', chapter: this.chapter });
    }
    return events;
  }

  serialize() {
    return { chapter: this.chapter.id, step: this.step, stepId: this.current?.id ?? null, done: this.done };
  }

  restore(data) {
    if (!data) return;
    const ci = this.chapters.findIndex((c) => c.id === data.chapter);
    if (ci < 0) return;
    this.ch = ci;
    const steps = this.chapter.steps;
    let step = data.step ?? -1;
    if (data.stepId) {
      const k = steps.findIndex((s) => s.id === data.stepId);
      if (k >= 0) step = k;
    } else if (data.chapter === 'cap1' && step >= 0 && !data.done) {
      // Partidas de antes (v3.8): el capítulo 1 empezaba con el paso de Don Óscar.
      step = Math.max(0, step - 1);
    }
    this.step = Math.max(-1, Math.min(steps.length, step));
    this.done = !!data.done;
    this._shown = null;
    this._entered = this.step; // al cargar no se repiten las líneas del paso
    // Capítulo terminado y guardado antes de la escena final: sigue el siguiente.
    if (this.done) this.nextChapter();
  }
}
