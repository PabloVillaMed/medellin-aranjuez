// Autoapuntado suave (puro, sin three.js): apuntando con un arma de fuego, la
// mira se arrima de a poquito al cuerpo más cercano a ella. No engancha ni
// salta: dentro de un cono chico (que crece con el ajuste) tira hacia el
// pecho con una fuerza que se apaga hacia el borde del cono. El jugador sigue
// mandando: con el ajuste en 0 no hace nada.
//
// Convención de la cámara (game/cameraRig.js): mira hacia
// (-sin yaw · cos pitch, sin pitch, -cos yaw · cos pitch).

export const AIM_ASSIST = {
  /** Cono (rad) con el ajuste al 100%; con menos ajuste, más chico (al 50%: ~4,6°). */
  cone: 0.11,
  coneMin: 0.05,
  /** Hasta dónde ayuda (m). */
  range: 55,
  /** Qué tan rápido arrima (1/s) con el ajuste al 100%. */
  rate: 6,
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Rumbo y altura (yaw, pitch) desde `eye` hacia `p`. */
export function anglesTo(eye, p) {
  const dx = p.x - eye.x;
  const dy = p.y - eye.y;
  const dz = p.z - eye.z;
  const h = Math.hypot(dx, dz);
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, h), dist: Math.hypot(h, dy) };
}

/** Cono (rad) según el ajuste (0-1). */
export function assistCone(strength, cfg = AIM_ASSIST) {
  return strength <= 0 ? 0 : cfg.coneMin + (cfg.cone - cfg.coneMin) * Math.min(1, strength);
}

/**
 * El blanco más cercano a la mira dentro del cono, o null. `cands`: [{x, y, z}]
 * (el pecho); `range`: hasta dónde (m).
 */
export function pickAssistTarget(eye, yaw, pitch, cands, strength, range = AIM_ASSIST.range) {
  const cone = assistCone(strength);
  if (!cone) return null;
  let best = null;
  let bestErr = cone;
  for (const c of cands) {
    const a = anglesTo(eye, c);
    if (a.dist > range || a.dist < 1) continue;
    const err = Math.hypot(wrap(a.yaw - yaw), a.pitch - pitch);
    if (err < bestErr) {
      bestErr = err;
      best = c;
    }
  }
  return best;
}

/**
 * Cuánto mover la mira este cuadro hacia `target`: {dyaw, dpitch}. Fuerte
 * cerca del centro del cono, nada en el borde; nunca se pasa del blanco.
 */
export function assistStep(eye, yaw, pitch, target, strength, dt, cfg = AIM_ASSIST) {
  const cone = assistCone(strength, cfg);
  if (!target || !cone || dt <= 0) return { dyaw: 0, dpitch: 0 };
  const a = anglesTo(eye, target);
  const ey = wrap(a.yaw - yaw);
  const ep = a.pitch - pitch;
  const err = Math.hypot(ey, ep);
  if (err >= cone) return { dyaw: 0, dpitch: 0 };
  const fall = 1 - err / cone;
  const k = Math.min(1, cfg.rate * Math.min(1, strength) * fall * dt);
  return { dyaw: ey * k, dpitch: ep * k };
}
