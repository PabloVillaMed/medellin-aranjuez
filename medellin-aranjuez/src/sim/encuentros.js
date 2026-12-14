// Encuentros entre la gente de la calle (v3.22.0): dos vecinos que se cruzan
// en el andén se paran, se saludan y conversan un rato, y el que pasa junto a
// una carreta a veces se detiene a comprarle al ventero. Solo decide quién se
// para, cuánto y mirando a dónde (sim); los gestos los pone game/world.js.

import { yawFromDir } from './math.js';

export const ENCUENTRO = {
  cada: 0.8, // cada cuánto se buscan parejas (s)
  cerca: 60, // solo cerca del jugador, donde se ve (m)
  radio: 2.4, // a esta distancia se reconocen (m)
  prob: 0.16, // probabilidad de pararse a hablar al cruzarse
  dur: [4, 10], // cuánto conversan (s)
  enfriar: 50, // después no se vuelve a parar en un buen rato (s)
  turno: 2.3, // cada cuánto cambia quién habla (s)
  ventero: 3.0, // a esta distancia de la carreta (m)
  probVentero: 0.1,
  compra: [4, 7], // cuánto se demora comprando (s)
};

const TIPOS = ['saludo', 'charla', 'charla', 'chiste'];

/** ¿Este peatón puede pararse a saludar o a comprar? */
export function libre(p, now) {
  const s = p.sim;
  return p.alive && p.faction === 'civil' && !p.club && !p.act && !(p.downT > 0) && s.mode === 'walk' && !s.fixed && !s.hostile && !s.desliz && !(s.encuentroHasta > now);
}

/**
 * Busca parejas que se cruzan y gente que pasa junto a una carreta. `peds`:
 * los peatones del mundo ({sim, alive, faction...}); `puestos`: [{x, z, ped}]
 * (el ped es el ventero, si hay); `rand`: 0..1; `now`: reloj (s); `cx, cz`:
 * dónde está el jugador. Devuelve cuántos encuentros empezaron.
 */
export function buscarEncuentros(peds, puestos, rand, now, cx, cz) {
  const E = ENCUENTRO;
  const cand = [];
  for (const p of peds) {
    const s = p.sim;
    if (Math.abs(s.x - cx) > E.cerca || Math.abs(s.z - cz) > E.cerca) continue;
    if (libre(p, now)) cand.push(p);
  }
  let n = 0;
  const usados = new Set();
  for (let i = 0; i < cand.length; i++) {
    const a = cand[i];
    if (usados.has(a)) continue;
    for (let j = i + 1; j < cand.length; j++) {
      const b = cand[j];
      if (usados.has(b)) continue;
      const dx = b.sim.x - a.sim.x;
      const dz = b.sim.z - a.sim.z;
      if (dx * dx + dz * dz > E.radio * E.radio) continue;
      // Una sola tirada por pareja: si no se saludan, los dos siguen un rato sin buscar.
      usados.add(a);
      usados.add(b);
      if (rand() < E.prob) {
        const tipo = TIPOS[Math.floor(rand() * TIPOS.length)];
        const dur = tipo === 'saludo' ? 2.2 + rand() * 1.5 : E.dur[0] + rand() * (E.dur[1] - E.dur[0]);
        parar(a, b.sim.x, b.sim.z, dur, now, { tipo, otro: b, lider: true });
        parar(b, a.sim.x, a.sim.z, dur, now, { tipo, otro: a, lider: false });
        n++;
      } else {
        a.sim.encuentroHasta = b.sim.encuentroHasta = now + 6;
      }
      break;
    }
  }
  // Comprarle al ventero.
  if (puestos?.length) {
    for (const p of cand) {
      if (usados.has(p)) continue;
      const s = p.sim;
      for (const v of puestos) {
        const dx = v.x - s.x;
        const dz = v.z - s.z;
        if (dx * dx + dz * dz > E.ventero * E.ventero) continue;
        if (v.ocupado > now || !(v.ped?.alive ?? true)) break;
        if (rand() < E.probVentero) {
          const dur = E.compra[0] + rand() * (E.compra[1] - E.compra[0]);
          parar(p, v.x, v.z, dur, now, { tipo: 'compra', otro: v.ped ?? null, lider: true });
          v.ocupado = now + dur;
          if (v.ped) v.ped.atiende = { desde: now, hasta: now + dur };
          n++;
        } else s.encuentroHasta = now + 8;
        break;
      }
    }
  }
  return n;
}

function parar(p, tx, tz, dur, now, e) {
  const s = p.sim;
  s.mode = 'idle';
  s.speed = 0;
  s.timer = dur;
  s.faceYaw = yawFromDir(tx - s.x, tz - s.z);
  s.encuentro = { ...e, desde: now, hasta: now + dur, gesto: false };
  s.encuentroHasta = now + dur + ENCUENTRO.enfriar;
}

/**
 * Qué hace con los brazos en el encuentro `e` en el instante `now`:
 * {gesto} una vez (al empezar), {upper} mientras dura. En la charla se turnan
 * para hablar; el que escucha asiente o se ríe ({escucha: true}).
 */
export function gestoEncuentro(e, now) {
  const t = now - e.desde;
  if (e.tipo === 'compra') {
    if (t < 1.8) return { upper: 'talk' };
    if (!e.gesto) return { gesto: 'take' };
    return { upper: null };
  }
  if (!e.gesto) return { gesto: 'wave' };
  if (e.tipo === 'saludo') return { upper: null };
  const turno = Math.floor(t / ENCUENTRO.turno) % 2 === 0;
  const habla = turno === e.lider;
  if (habla) return { upper: e.tipo === 'chiste' ? 'talk_excited' : 'talk' };
  return { upper: 'listen', escucha: true, risa: e.tipo === 'chiste' };
}
