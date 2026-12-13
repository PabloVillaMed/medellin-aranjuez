// Manubrio de las motos (v3.16.0): cuánto se ve girado el manubrio (y con él
// la rueda de adelante, el guardabarros y la mordaza) según la dirección.
//
// La física (vehiclePhysics) gira la rueda lo que pide la curva: quieta hasta
// ~35° pero a 15 m/s apenas 2 o 3°, que en pantalla no se nota. Aquí el
// manubrio sigue al mando (-1..1: la tecla del jugador ya filtrada en
// v.steerCmd, o el giro de las motos de la calle sobre su tope) con un tope
// que baja con la rapidez: casi 30° parada o despacio y unos 8° rápido, como
// cuando uno corrige en la vía. Nunca menos que el ángulo de la física.
// Es solo de dibujo: no entra a la trayectoria.
import { steerLimitAt } from './vehiclePhysics.js';

export const MANUBRIO = {
  /** rad de manubrio a fondo parada o muy despacio. */
  quieta: 0.5,
  /** rad de manubrio a fondo a alta rapidez. */
  rapida: 0.14,
  /** m/s en que el tope va por la mitad entre quieta y rapida. */
  vMedia: 7,
  /** rad: inclinación del eje de dirección hacia atrás (ángulo de dirección de una moto de calle, ~25°). */
  rake: (25 * Math.PI) / 180,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Tope de giro del manubrio (rad) a esa rapidez (m/s, en valor absoluto). */
export function topeManubrio(speedAbs) {
  const k = speedAbs / MANUBRIO.vMedia;
  return MANUBRIO.rapida + (MANUBRIO.quieta - MANUBRIO.rapida) / (1 + k * k);
}

/**
 * Ángulo del manubrio (rad; + = a la derecha, como v.steer) que se dibuja para
 * el estado `v` de una moto (steer, steerCmd, forwardSpeed, spec).
 */
export function anguloManubrio(v) {
  const steer = v.steer ?? 0;
  const speedAbs = Math.abs(v.forwardSpeed ?? 0);
  let mando = v.steerCmd ?? 0;
  if (Math.abs(mando) < 1e-4) {
    const lim = v.spec ? steerLimitAt(v.spec, speedAbs) : 0.6;
    mando = lim > 1e-6 ? clamp(steer / lim, -1, 1) : 0;
  }
  const visual = clamp(mando, -1, 1) * topeManubrio(speedAbs);
  // Nunca menos girado que la rueda de la física (y del mismo lado).
  return Math.abs(steer) > Math.abs(visual) ? steer : visual;
}
