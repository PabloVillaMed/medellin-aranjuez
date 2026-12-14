// Embriaguez (v3.22.0): un trago (guaro en la barra, cerveza en la tienda)
// prende al jugador uno o dos minutos. Camina de borracho, la cámara se
// mece, la vista se pone borrosa y el paso (o el timón) se le va de lado.
// Se pasa solo: los últimos segundos se desvanece hasta quedar sobrio.

export const TRAGO = {
  /** Segundos del primer trago; cada trago más suma `extra`, hasta `max`. */
  duracion: 60,
  extra: 30,
  max: 120,
  /** Cuánto prende cada trago (0..1). */
  sube: 0.4,
  /** Segundos finales en que se va pasando. */
  pasa: 15,
  /** Desde esta intensidad camina de borracho. */
  caminar: 0.3,
};

const smooth = (t) => t * t * (3 - 2 * t);

export class Embriaguez {
  constructor() {
    this.nivel = 0;
    this.t = 0;
    this.fase = 0;
  }

  /** Un trago. Devuelve los segundos que va a durar. */
  tomar() {
    this.t = this.t > 0 ? Math.min(TRAGO.max, this.t + TRAGO.extra) : TRAGO.duracion;
    this.nivel = Math.min(1, this.nivel + TRAGO.sube);
    return this.t;
  }

  update(dt) {
    if (this.t <= 0) return;
    this.t = Math.max(0, this.t - dt);
    this.fase += dt;
    if (this.t === 0) this.nivel = 0;
  }

  /** Intensidad actual (0 sobrio .. 1 bien prendido). */
  get intensidad() {
    if (this.t <= 0) return 0;
    return this.nivel * smooth(Math.min(1, this.t / TRAGO.pasa));
  }

  get caminaBorracho() {
    return this.intensidad >= TRAGO.caminar;
  }

  /**
   * El vaivén de este momento, sin asignar memoria: `roll` y `yaw` de la
   * cámara (rad), `lado` (cuánto se va de lado el paso, -1..1) y `timon`
   * (el timón que se le va en el carro o la moto, -1..1). Mezcla de senos
   * lentos que no se repiten igual.
   */
  vaiven(out = {}) {
    const I = this.intensidad;
    const f = this.fase;
    out.roll = I * (0.045 * Math.sin(f * 0.83) + 0.02 * Math.sin(f * 2.1 + 1.7));
    out.yaw = I * (0.025 * Math.sin(f * 0.57 + 0.4) + 0.01 * Math.sin(f * 1.9));
    out.lado = I * (0.32 * Math.sin(f * 0.71 + 1.3) + 0.12 * Math.sin(f * 1.63));
    out.timon = I * (0.1 * Math.sin(f * 0.93 + 0.6) + 0.05 * Math.sin(f * 2.3));
    out.borroso = I > 0.12 ? Math.min(1.2, I * 1.3) : 0;
    return out;
  }
}
