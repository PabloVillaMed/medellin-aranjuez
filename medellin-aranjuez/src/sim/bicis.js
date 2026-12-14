// Niños en bicicleta (v3.22.2): la cicla (medidas para un niño de ~1,27 m),
// el pedaleo y la inclinación en las curvas. Puro cálculo; la malla y el
// personaje están en game/bicis.js.

export const CICLA = {
  rueda: 0.27, // radio de la rueda con la llanta (rin 20) (m)
  atras: 0.4, // eje trasero (z, adelante es −z)
  adelante: -0.5, // eje delantero
  sillin: { y: 0.7, z: 0.17 },
  manubrio: { y: 0.86, z: -0.3, ancho: 0.25 },
  biela: { y: 0.29, z: 0.02, largo: 0.14, pedal: 0.11 },
  plato: 2.2, // vueltas de la rueda por cada vuelta de pedal
  escala: 0.72, // estatura del niño frente a un adulto
  velocidad: [2.6, 4.2], // m/s
  inclinaMax: 0.35,
  cuantos: 4, // a la vez cerca del jugador
  horas: [7, 18.5], // salen de día
};

/** Pedales (izq, der) en el marco de la cicla para el ángulo de biela `th`: el izquierdo va media vuelta atrás. */
export function pedales(th, out = [{}, {}]) {
  const B = CICLA.biela;
  for (let i = 0; i < 2; i++) {
    const a = th + (i === 0 ? Math.PI : 0);
    out[i].x = (i === 0 ? -1 : 1) * B.pedal;
    out[i].y = B.y - B.largo * Math.cos(a);
    out[i].z = B.z + B.largo * Math.sin(a); // abajo va hacia atrás: arriba, hacia adelante
  }
  return out;
}

/** Cuánto gira la biela al avanzar `ds` metros. */
export const gira = (ds) => ds / CICLA.rueda / CICLA.plato;

/**
 * Inclinación hacia adentro de la curva (rad, el mismo signo que la moto:
 * vehiclePhysics) para `vel` m/s girando `yawRate` rad/s (+ = a la derecha).
 */
export function inclinacion(vel, yawRate) {
  const t = -Math.atan((vel * yawRate) / 9.81);
  return Math.max(-CICLA.inclinaMax, Math.min(CICLA.inclinaMax, t));
}

/** ¿Es hora de niños en la calle? (`h` 0..24) */
export const deDia = (h) => h == null || (h >= CICLA.horas[0] && h <= CICLA.horas[1]);
