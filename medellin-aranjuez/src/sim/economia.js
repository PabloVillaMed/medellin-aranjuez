// La plata del juego en pesos colombianos (Medellín). Los precios de
// referencia: un tinto $1.000, el pasaje del Metroplús $5.000, una camisa
// unos $50.000 y el arriendo del local $1.000.000. Lo demás va a esa escala
// (los menús, la ropa, las armas, los encargos y lo que cargan los peatones).
//
// Las partidas de antes (moneda 1) guardaban la plata en la escala vieja, en
// la que el arriendo era $5.000: al cargarlas se multiplica por PESOS_POR_VIEJO.

/** Versión de la moneda de las partidas guardadas (1: la escala vieja; 2: pesos). */
export const MONEDA = 2;

/** Cuántos pesos vale un "peso" de la escala vieja (el arriendo: 5.000 → 1.000.000). */
export const PESOS_POR_VIEJO = 200;

/** Precios de referencia (también los usan las pruebas). */
export const REFERENCIA = {
  tinto: 1000,
  pasajeMetroplus: 5000,
  camisa: 50000,
  arriendo: 1000000,
};

/** Servicios del juego (Game.js). */
export const PRECIO_HOSPITAL = 50000; // curarse en el hospital
export const PRECIO_TALLER = 80000; // reparar el vehículo
export const PRECIO_CHALECO = 500000;
export const PRECIO_BOTIQUIN = 40000;
export const PLATA_DESCUBRIR = 20000; // por cada lugar nuevo del barrio

/** Plata que suelta un peatón al caer: [mínimo, máximo] por bando. */
export const PLATA_PEATON = { civil: [4000, 20000], otro: [12000, 40000] };

/** Plata con que arranca una partida nueva. */
export const PLATA_INICIAL = 100000;

/** Redondea a la denominación (por defecto, a los $50 más cercanos). */
export function redondearPesos(n, a = 50) {
  return Math.round(n / a) * a;
}

/** "$1.000.000" (separador de miles con punto, como en Colombia). */
export function pesos(n) {
  const v = Math.round(Math.abs(n));
  const s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${n < 0 ? '-' : ''}$${s}`;
}

/** La plata de una partida guardada, ya en pesos (convierte las de la escala vieja). */
export function plataGuardada(save) {
  if (!save || save.money == null) return PLATA_INICIAL;
  const m = save.money;
  return (save.moneda ?? 1) >= MONEDA ? m : redondearPesos(m * PESOS_POR_VIEJO);
}
