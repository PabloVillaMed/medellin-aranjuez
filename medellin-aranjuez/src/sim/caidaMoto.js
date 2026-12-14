// Caída de la moto (v3.24.0): el piloto sale despedido con la velocidad que
// llevaba, toca el piso y rueda (vueltas de tronco a lo largo del camino) hasta
// frenarse con el roce, se queda un momento tendido y se para. Cuentas puras:
// game/caidaJugador.js las lleva al personaje.
//
// Fases: 'aire' (en vuelo, ya girando), 'rueda' (rodando por el piso),
// 'tendido' (quieto en el piso), 'pararse' (se incorpora) y 'fin'.

export const CAIDA = {
  lleva: 0.8, // fracción de la velocidad de la moto con la que sale el cuerpo
  lado: 1.2, // m/s hacia el lado contrario al que cae la moto
  salto: 2.2, // m/s hacia arriba al salir despedido (más con más velocidad: saltoPor)
  saltoPor: 0.06, // m/s de salto por cada m/s de velocidad
  saltoMax: 4,
  gravedad: 9.8,
  radio: 0.2, // m: radio con el que rueda el cuerpo (vueltas = distancia / (2π radio))
  giroMax: 13, // rad/s, rodando
  giroAire: 0.55, // el giro en el aire, en fracción del de rodar
  roce: 5.5, // m/s² con que se frena rodando
  roceLento: 9, // m/s² ya casi parado (se arrastra)
  rebote: 0.25, // fracción de la caída vertical que rebota al tocar el piso
  ruedaHasta: 1.4, // m/s: debajo de esto deja de rodar y se acomoda
  acomoda: 6, // rad/s con que termina la vuelta en curso (de espaldas o de lado)
  tendido: [1.1, 2.2], // s en el piso (más con más golpe)
  pararse: 1.1, // s que tarda en pararse
  despacio: 6, // m/s: más despacio que esto no rueda, solo se va al piso de lado
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Arranca la caída: (x, y, z) donde va el piloto, (vx, vz) la velocidad de la
 * moto, `lado` hacia donde cae la moto (1 derecha, −1 izquierda, 0 de frente)
 * en el marco del rumbo `heading`.
 */
export function iniciarCaida(x, y, z, vx, vz, heading, lado = 0, azar = Math.random) {
  const v = Math.hypot(vx, vz);
  // El cuerpo sale para el lado contrario al de la moto (no queda debajo).
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const s = lado === 0 ? (azar() < 0.5 ? -1 : 1) : -lado;
  const cvx = vx * CAIDA.lleva + rx * CAIDA.lado * s;
  const cvz = vz * CAIDA.lleva + rz * CAIDA.lado * s;
  const rapida = v >= CAIDA.despacio;
  return {
    x,
    y,
    z,
    vx: cvx,
    vz: cvz,
    vy: rapida ? Math.min(CAIDA.saltoMax, CAIDA.salto + v * CAIDA.saltoPor) : 0.6,
    fase: 'aire',
    t: 0,
    // Va tendido de través al camino, así rueda como un tronco a lo largo de él.
    rumbo: Math.atan2(cvx, cvz) || heading,
    rueda: 0, // ángulo de la vuelta (0: de espaldas)
    // Tumbado de lado al ir despacio: un cuarto de vuelta.
    acomodar: null,
    rapida,
    v0: v,
    tendido: CAIDA.tendido[0] + (CAIDA.tendido[1] - CAIDA.tendido[0]) * clamp((v - CAIDA.despacio) / 20, 0, 1),
    tumbado: 0, // 0 de pie, 1 en el piso (para el rig)
    lado: s,
  };
}

/**
 * Un paso de la caída. env = {suelo(x, z) → y, choque(x, z, r) → {x, z, hit}}.
 * Devuelve la fase.
 */
export function pasoCaida(c, dt, env) {
  c.t += dt;
  const sp = Math.hypot(c.vx, c.vz);
  if (c.fase === 'aire' || c.fase === 'rueda') {
    // Se mueve (sin meterse en paredes: contra una, frena en seco y rebota un poco).
    if (sp > 1e-3) {
      const r = env.choque(c.x + c.vx * dt, c.z + c.vz * dt, 0.35);
      if (r.hit) {
        c.vx *= -0.15;
        c.vz *= -0.15;
      }
      c.x = r.x;
      c.z = r.z;
    }
    const gy = env.suelo(c.x, c.z);
    if (c.fase === 'aire') {
      c.vy -= CAIDA.gravedad * dt;
      c.y += c.vy * dt;
      // Rápido ya va girando en el aire; despacio solo se ladea hacia donde cae.
      if (c.rapida) c.rueda += Math.min(CAIDA.giroMax, sp / CAIDA.radio) * CAIDA.giroAire * dt;
      else c.rueda += clamp((c.lado * Math.PI) / 2 - c.rueda, -CAIDA.acomoda * dt, CAIDA.acomoda * dt);
      c.tumbado = Math.min(1, c.tumbado + dt * 4);
      if (c.y <= gy) {
        c.y = gy;
        // Al tocar el piso pierde algo y, si venía de alto, rebota un poquito.
        const golpe = -c.vy;
        c.vy = golpe > 3 ? golpe * CAIDA.rebote : 0;
        if (c.vy > 0) c.y = gy + 0.01;
        else c.fase = c.rapida ? 'rueda' : 'tendido';
        c.vx *= 0.85;
        c.vz *= 0.85;
        if (c.fase === 'tendido') {
          c.t = 0;
          // Despacio se va de lado; si venía girando, termina la vuelta en curso.
          c.acomodar = c.rapida ? cercaDe(c.rueda, c.lado) : (c.lado * Math.PI) / 2;
        }
      }
      return c.fase;
    }
    // Rodando: vueltas de tronco al ritmo de lo que avanza, frenándose con el roce.
    c.y = gy;
    c.tumbado = 1;
    const roce = sp > 4 ? CAIDA.roce : CAIDA.roceLento;
    const k = Math.max(0, sp - roce * dt) / (sp || 1);
    c.vx *= k;
    c.vz *= k;
    c.rueda += Math.min(CAIDA.giroMax, (sp * k) / CAIDA.radio) * dt;
    if (sp * k < CAIDA.ruedaHasta) {
      c.fase = 'tendido';
      c.t = 0;
      c.acomodar = cercaDe(c.rueda, c.lado);
    }
    return c.fase;
  }
  if (c.fase === 'tendido') {
    // Se arrastra lo poco que le queda y termina la vuelta en curso.
    const k = Math.max(0, sp - CAIDA.roceLento * dt) / (sp || 1);
    c.vx *= k;
    c.vz *= k;
    if (sp > 1e-3) {
      const r = env.choque(c.x + c.vx * dt, c.z + c.vz * dt, 0.35);
      c.x = r.x;
      c.z = r.z;
    }
    c.y = env.suelo(c.x, c.z);
    if (c.acomodar !== null) {
      const d = c.acomodar - c.rueda;
      const paso = CAIDA.acomoda * dt;
      c.rueda = Math.abs(d) <= paso ? c.acomodar : c.rueda + Math.sign(d) * paso;
    }
    if (c.t >= c.tendido && (c.acomodar === null || c.rueda === c.acomodar)) {
      c.fase = 'pararse';
      c.t = 0;
      // Se para desde de espaldas: la vuelta que quede se deshace mientras se incorpora.
      c.rueda = ((c.rueda % TAU) + TAU) % TAU;
      if (c.rueda > Math.PI) c.rueda -= TAU;
      c.ruedaIni = c.rueda;
    }
    return c.fase;
  }
  if (c.fase === 'pararse') {
    c.y = env.suelo(c.x, c.z);
    const f = clamp(c.t / CAIDA.pararse, 0, 1);
    const e = f * f * (3 - 2 * f);
    c.rueda = c.ruedaIni * (1 - e);
    c.tumbado = 1 - e;
    if (f >= 1) {
      c.fase = 'fin';
      c.rueda = 0;
      c.tumbado = 0;
    }
    return c.fase;
  }
  return c.fase;
}

/** La posición de reposo más cercana: de espaldas (vuelta entera) o de lado (un cuarto, hacia `lado`). */
function cercaDe(rueda, lado) {
  const q = Math.PI / 2;
  const n = Math.round(rueda / q);
  // De boca abajo (media vuelta) no se queda: se termina de voltear.
  const m = ((n % 4) + 4) % 4;
  return (m === 2 ? n + (lado >= 0 ? 1 : -1) : n) * q;
}
