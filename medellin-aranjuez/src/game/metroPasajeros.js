// La gente de las estaciones del Metroplús: espera en la plataforma, se baja
// del articulado cuando para (y se va por la rampa) y se sube por las puertas
// que quedan frente a la plataforma. Solo en la estación más cercana al
// jugador (unos pocos peatones, como la gente de los comercios).
//
// La estación es el prop 'estacionMetroplus' (sim/cityLayout.js): andén de
// s -24 a 24 a lo largo (u) y t -2,1 a 2,13 hacia el carril de adelante (v),
// piso a 0,9 m sobre su asiento (y, pitch), taquilla en s 20,2 a 23,2 del lado
// t < 0 y rampa por la punta +s (s 24 a 33, t -2 a -0,2). El bus se arrima a
// la plataforma (sim/rutasBus.js, muelleMetroplus) y espera ahí unos segundos.
import { makeRng } from '../sim/rng.js';
import { yawFromDir } from '../sim/math.js';

/** Ajustables. */
export const PASAJEROS = {
  /** Se arma la estación con el jugador a menos de `radio` m y se suelta pasados `suelta`. */
  radio: 75,
  suelta: 95,
  /** Gente esperando: mínimo y máximo; llega uno nuevo cada `llega` s (subiendo por la rampa). */
  esperan: [3, 7],
  llega: [7, 14],
  /** Cuántos se bajan en cada parada. */
  bajan: [1, 4],
  /** Velocidad al caminar (m/s) y al apurarse hacia la puerta. */
  vel: 1.25,
  apuro: 1.7,
  corre: 3.4,
  /** Zona donde se queda la gente en la plataforma (s y |t| en m). */
  zona: [-21, 19, 1.55],
  /** El bus no arranca mientras alguien vaya subiendo, hasta `aguante` s de más. */
  aguante: 10,
  /** Puertas del articulado: a lo largo del cabezote desde su centro, y del remolque desde el suyo (m). */
  puertas: [2.6, -2.2],
  puertasRemolque: [0],
  piso: 0.9,
};

const PASO = 0.3; // (s) cada cuánto se revisa qué estación toca

/**
 * De la plataforma al pie de la rampa: por el lado t > 0 de la taquilla, al
 * hueco entre ella y la punta del andén (s 23,2 a 24) y por la rampa abajo
 * (la baranda de la punta deja pasar solo por t < -0,1).
 */
export const RAMPA = [
  { s: 19.5, t: 0.9 },
  { s: 23.6, t: 0.9 },
  { s: 23.6, t: -1.1 },
  { s: 33.4, t: -1.1 },
];

/**
 * La segunda rampa (la del parque, por la punta -s; sim/cityLayout.js
 * RAMPA_NORTE): por el lado t < -0,1 de la punta, derecho hacia abajo.
 */
export const RAMPA_NORTE = [
  { s: -22, t: -1.1 },
  { s: -33.4, t: -1.1 },
];

/** Rampa por la que llega o se va alguien: la segunda, si la estación la tiene, una de cada dos veces más o menos. */
export function rampaDe(M, azar) {
  return M.p.rampa2 && azar < 0.45 ? RAMPA_NORTE : RAMPA;
}

/** Marco de una estación: ejes y alturas (pura, para las pruebas). */
export function marcoEstacion(p) {
  const vx = Math.sin(p.rot ?? 0);
  const vz = Math.cos(p.rot ?? 0);
  const sn = Math.sin(p.pitch ?? 0);
  const cs = Math.cos(p.pitch ?? 0);
  const y0 = p.y ?? 0;
  return {
    p,
    x: p.x,
    z: p.z,
    u: { x: vz, z: -vx },
    v: { x: vx, z: vz },
    /** Punto del mundo del punto (s, t) del modelo. */
    mundo(s, t) {
      return { x: p.x + vz * s + vx * t, z: p.z - vx * s + vz * t };
    },
    /** (s, t) del modelo del punto del mundo (x, z). */
    local(x, z) {
      const dx = x - p.x;
      const dz = z - p.z;
      return { s: dx * vz - dz * vx, t: dx * vx + dz * vz };
    },
    /** Altura del mundo a la altura h del modelo en s. */
    Y(s, h) {
      return y0 + s * sn + h * cs;
    },
  };
}

/** Altura del piso de la estación en (s, t): el andén o la rampa (o null afuera). */
export function pisoEstacion(M, s, t) {
  if (s >= -24 && s <= 24 && t >= -2.1 && t <= 2.13) return M.Y(s, PASAJEROS.piso);
  if (s > 24 && s <= 33.5 && t >= -2.2 && t <= 0) return M.Y(s, 0.92 + ((Math.min(s, 33) - 24) / 9) * (0.02 - 0.92));
  const R2 = M.p.rampa2;
  if (R2 && s < -24 && s >= R2.s[0] - 0.5 && t >= -2.2 && t <= 0) return M.Y(s, R2.y0 + ((R2.s[1] - Math.max(s, R2.s[0])) / (R2.s[1] - R2.s[0])) * (R2.pie - R2.y0));
  return null;
}

/**
 * Puntos de las puertas del bus `v` (estado del vehículo con su remolque) que
 * dan a la plataforma de la estación M: {s, t} sobre el borde del andén y la
 * del lado del bus. `lado` es +1 si el bus va por el lado t > 0.
 */
export function puertasFrente(M, vs, lado) {
  const out = [];
  const fx = -Math.sin(vs.heading);
  const fz = -Math.cos(vs.heading);
  const borde = lado > 0 ? 2.13 - 0.35 : -2.1 + 0.35;
  const add = (x, z) => {
    const l = M.local(x, z);
    if (l.s < PASAJEROS.zona[0] - 1 || l.s > PASAJEROS.zona[1] + 1) return;
    out.push({ s: l.s, t: borde, tBus: l.t });
  };
  for (const d of PASAJEROS.puertas) add(vs.x + fx * d, vs.z + fz * d);
  const r = vs.remolque;
  if (r?.obb) {
    const a = r.obb.angle ?? vs.heading;
    const rx = -Math.sin(a);
    const rz = -Math.cos(a);
    for (const d of PASAJEROS.puertasRemolque) add(r.obb.x + rx * d, r.obb.z + rz * d);
  }
  return out;
}

export class MetroPasajeros {
  constructor(game, seed = 977) {
    this.game = game;
    this.rng = makeRng(seed);
    this.E = null; // estación activa: {M, gente: [], llega, bus}
    this.t = 0;
    this._revisa = 0;
    this.act = { dress: (p, st) => this._dress(p, st), threat: (p) => this._susto(p) };
    this.subieron = 0;
    this.bajaron = 0;
  }

  /** Estaciones del Metroplús de la ciudad. */
  _estaciones() {
    return (this._est ??= (this.game.city?.props ?? []).filter((p) => p.type === 'estacionMetroplus'));
  }

  update(dt) {
    const g = this.game;
    const pl = g.player;
    if (!pl || !g.world) return;
    this.t += dt;
    this._revisa -= dt;
    if (this._revisa <= 0) {
      this._revisa = PASO;
      this._elegir(pl);
    }
    const E = this.E;
    if (!E) return;
    this._bus(E, dt);
    E.llega -= dt;
    const esperando = E.gente.filter((q) => q.estado === 'espera' || q.estado === 'llega').length;
    if (E.llega <= 0) {
      E.llega = this.rng.range(PASAJEROS.llega[0], PASAJEROS.llega[1]);
      if (esperando < PASAJEROS.esperan[1] && !E.bus) this._llega(E);
    }
    for (const q of E.gente) this._mover(E, q, dt);
    E.gente = E.gente.filter((q) => !q.fuera);
  }

  /** Arma la estación más cercana al jugador o suelta la que se quedó lejos. */
  _elegir(pl) {
    const x = pl.x;
    const z = pl.z;
    if (this.E) {
      if (Math.hypot(this.E.M.x - x, this.E.M.z - z) < PASAJEROS.suelta) return;
      this._soltar();
    }
    let best = null;
    let bd = PASAJEROS.radio;
    for (const p of this._estaciones()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (!best) return;
    const M = marcoEstacion(best);
    this.E = { M, gente: [], llega: this.rng.range(2, 6), bus: null };
    const n = this.rng.int(PASAJEROS.esperan[0], PASAJEROS.esperan[1] - 1);
    for (let i = 0; i < n; i++) {
      const s = this.rng.range(PASAJEROS.zona[0], PASAJEROS.zona[1]);
      const t = this.rng.range(-PASAJEROS.zona[2], PASAJEROS.zona[2]);
      this._persona(this.E, s, t, 'espera');
    }
  }

  _soltar() {
    const E = this.E;
    this.E = null;
    if (!E) return;
    const w = this.game.world;
    for (const q of E.gente) if (q.m && w.peds.includes(q.m)) w.removePed(q.m);
  }

  /** Pone a alguien en (s, t) de la estación. */
  _persona(E, s, t, estado) {
    const M = E.M;
    const w = this.game.world;
    const p = M.mundo(s, t);
    const m = w.spawnPedAt(p.x, p.z, { outfit: 'civil' });
    if (!m) return null;
    const st = m.sim;
    st.x = p.x;
    st.z = p.z;
    st.fixed = true;
    st.mode = 'idle';
    st.speed = 0;
    st.timer = Infinity;
    st.elev = pisoEstacion(M, s, t) ?? undefined;
    // Mirando hacia el carril (con algo de azar), de pie esperando.
    st.yaw = yawFromDir(M.v.x * (t >= 0 ? 1 : -1), M.v.z * (t >= 0 ? 1 : -1)) + this.rng.range(-0.6, 0.6);
    m.act = this.act;
    m.metro = true;
    const q = { m, s, t, estado, ruta: [], vel: PASAJEROS.vel, fuera: false };
    m._metro = q;
    E.gente.push(q);
    return q;
  }

  /** Llega alguien a esperar: sube por la rampa hasta un sitio libre. */
  _llega(E) {
    const rampa = rampaDe(E.M, this.rng.next());
    const pie = rampa[rampa.length - 1];
    const q = this._persona(E, pie.s, pie.t, 'llega');
    if (!q) return;
    const s = this.rng.range(PASAJEROS.zona[0], PASAJEROS.zona[1] - 2);
    const t = this.rng.range(-PASAJEROS.zona[2], PASAJEROS.zona[2]);
    q.ruta = [...rampa].reverse().slice(1).concat([{ s, t }]);
  }

  /** El articulado de la estación: cuando se arrima y para, baja y sube la gente. */
  _bus(E, dt) {
    const M = E.M;
    if (E.bus) {
      const v = E.bus.v;
      const b = v.bus;
      // (Sigue si lo maneja el tráfico, está quieto y sigue parado en esta estación: si el jugador se lo roba, se acabó.)
      const sigue = b && this.game.world.vehicles.includes(v) && b.espera > 0 && this._parado(v, M);
      if (!sigue) {
        // Se fue: los que no alcanzaron vuelven a esperar.
        for (const q of E.gente) if (q.estado === 'sube' || q.estado === 'puerta') this._volver(q);
        // (Si solo se movió un poco, un empujón, y sigue en su parada: al volver
        // a quedar quieto se retoma la misma parada, sin otra bajada ni más espera.)
        E.hecho = b && b.espera > 0 && v.driver !== 'player' ? { v, ultima: b.ultima, extra: E.bus.extra } : null;
        E.bus = null;
        return;
      }
      E.bus.t += dt;
      // Que no arranque con gente a medio subir (hasta un límite).
      const subiendo = E.gente.some((q) => q.estado === 'sube' || q.estado === 'puerta' || q.estado === 'baja');
      if (subiendo && b.espera < 0.6 && E.bus.extra < PASAJEROS.aguante) {
        E.bus.extra += 0.6 - b.espera;
        b.espera = 0.6;
      }
      return;
    }
    // (La parada a medias se olvida cuando el bus ya arrancó de ella.)
    const h = E.hecho;
    if (h && !(h.v.bus?.espera > 0 && h.v.bus.ultima === h.ultima && this.game.world.vehicles.includes(h.v))) E.hecho = null;
    for (const v of this.game.world.vehicles) {
      const b = v.bus;
      if (!b || v.ruta?.variante !== 'metroplus' || !(b.espera > 0) || !b.ultima || !this._parado(v, M)) continue;
      if (Math.hypot(b.ultima.x - M.x, b.ultima.z - M.z) > 1) continue;
      const vs = v.state;
      const l = M.local(vs.x, vs.z);
      if (Math.abs(l.t) > 6 || Math.abs(l.s) > 30) continue;
      const lado = l.t >= 0 ? 1 : -1;
      const puertas = puertasFrente(M, vs, lado);
      if (!puertas.length) continue;
      const previo = E.hecho?.v === v ? E.hecho : null;
      E.hecho = null;
      E.bus = { v, lado, puertas, t: 0, extra: previo?.extra ?? 0 };
      this._abordar(E, !previo);
      // (Aunque llegue en el último cuadro de la parada: que alcancen a bajarse y a subirse.)
      if (b.espera < 0.6 && E.bus.extra < PASAJEROS.aguante) {
        E.bus.extra += 0.6 - b.espera;
        b.espera = 0.6;
      }
      return;
    }
  }

  /** ¿El articulado está quieto, en manos del tráfico y frente a esta estación? */
  _parado(v, M) {
    if (v.driver === 'player') return false;
    if (Math.abs(v.state.forwardSpeed ?? 0) > 1) return false;
    const l = M.local(v.state.x, v.state.z);
    return Math.abs(l.t) <= 6 && Math.abs(l.s) <= 30;
  }

  /** Se baja la gente (primero, si `bajan`) y se sube la que esperaba, por la puerta más cercana. */
  _abordar(E, bajan = true) {
    const B = E.bus;
    const P = B.puertas;
    const n = bajan ? this.rng.int(PASAJEROS.bajan[0], PASAJEROS.bajan[1]) : 0;
    for (let i = 0; i < n; i++) {
      const d = P[i % P.length];
      const q = this._persona(E, d.s, d.tBus, 'baja');
      if (!q) break;
      q.demora = i * 0.7 + this.rng.range(0, 0.4);
      q.m.rig.root.visible = false;
      // Del bus al borde, se hace a un lado y se va por la rampa.
      const t2 = B.lado * this.rng.range(0.2, 1.2);
      q.ruta = [{ s: d.s, t: d.t }, { s: d.s + this.rng.range(-1, 1), t: t2 }, ...rampaDe(E.M, this.rng.next())];
    }
    let k = 0;
    for (const q of E.gente) if (q.estado === 'espera') this._subir(E, q, 1.6 + k++ * 0.45);
  }

  /** Uno que esperaba se sube por la puerta más cercana, después de `demora` segundos. */
  _subir(E, q, demora) {
    const P = E.bus.puertas;
    let d = P[0];
    for (const o of P) if (Math.abs(o.s - q.s) < Math.abs(d.s - q.s)) d = o;
    q.reaborda = false;
    q.estado = 'sube';
    // (El que quedó lejos de la puerta corre.)
    q.vel = Math.min(PASAJEROS.corre, Math.max(PASAJEROS.apuro, Math.abs(d.s - q.s) / 7));
    q.demora = demora + this.rng.range(0, 0.5);
    const off = this.rng.range(-0.5, 0.5);
    q.ruta = [{ s: d.s + off, t: d.t }, { s: d.s, t: d.tBus }];
  }

  /** No alcanzó a subir: vuelve a esperar, y si quedó entre el borde y el bus, camina de vuelta a la plataforma. */
  _volver(q) {
    this._esperar(q);
    const [s0, s1, tz] = PASAJEROS.zona;
    if (Math.abs(q.t) <= tz && q.s >= s0 && q.s <= s1) return;
    q.estado = 'llega';
    q.ruta = [{ s: Math.min(s1, Math.max(s0, q.s)), t: Math.sign(q.t) * tz * 0.8 }];
    // (Si fue un empujón y el bus vuelve a quedar quieto, al llegar a la plataforma lo intenta otra vez.)
    q.reaborda = true;
  }

  _esperar(q) {
    q.estado = 'espera';
    q.ruta = [];
    q.vel = PASAJEROS.vel;
    q.m.sim.speed = 0;
  }

  /** Un paso de cada quien por su ruta (sobre el piso de la estación). */
  _mover(E, q, dt) {
    const m = q.m;
    const st = m.sim;
    if (!m.alive || !st.fixed) {
      // Lo asustaron o lo mataron: ya no es de la estación.
      this._libre(q);
      return;
    }
    if (q.demora > 0) {
      q.demora -= dt;
      st.speed = 0;
      return;
    }
    if (q.estado === 'baja' && !m.rig.root.visible) m.rig.root.visible = true;
    const w = q.ruta[0];
    if (!w) {
      st.speed = 0;
      if (q.estado === 'llega') {
        q.estado = 'espera';
        // Volvió a la plataforma después de un empujón: si el bus sigue parado, se sube.
        if (q.reaborda) {
          q.reaborda = false;
          if (E.bus) {
            this._subir(E, q, 0.3);
            return;
          }
        }
      }
      if (q.estado === 'sube' || q.estado === 'puerta') {
        // Adentro del bus.
        this.subieron++;
        this._quitar(q);
      } else if (q.estado === 'baja') {
        this.bajaron++;
        this._libre(q, true);
      }
      return;
    }
    const ds = w.s - q.s;
    const dtt = w.t - q.t;
    const d = Math.hypot(ds, dtt);
    const paso = q.vel * dt;
    if (d <= paso) {
      q.s = w.s;
      q.t = w.t;
      q.ruta.shift();
      if (q.estado === 'sube' && q.ruta.length === 1) q.estado = 'puerta';
    } else {
      q.s += (ds / d) * paso;
      q.t += (dtt / d) * paso;
    }
    const M = E.M;
    const p = M.mundo(q.s, q.t);
    st.x = p.x;
    st.z = p.z;
    st.speed = q.vel;
    // Hacia dónde camina en el mundo.
    st.yaw = yawFromDir(M.u.x * ds + M.v.x * dtt, M.u.z * ds + M.v.z * dtt);
    const y = pisoEstacion(M, q.s, q.t);
    // (Entre el borde y la puerta va sobre el piso del bus, a la altura de la plataforma.)
    st.elev = y ?? M.Y(Math.max(-24, Math.min(24, q.s)), PASAJEROS.piso);
  }

  /** Se subió: sale del mundo. */
  _quitar(q) {
    q.fuera = true;
    const w = this.game.world;
    if (w.peds.includes(q.m)) w.removePed(q.m);
  }

  /** Sigue como un peatón más (bajó por la rampa, o se asustó). */
  _libre(q, caminando = false) {
    q.fuera = true;
    const m = q.m;
    const st = m.sim;
    if (m.act === this.act) m.act = null;
    m.metro = false;
    m._metro = null;
    m.rig.root.visible = true;
    st.elev = undefined;
    if (caminando && m.alive) {
      st.fixed = false;
      st.mode = 'walk';
      st.timer = 6 + this.rng.next() * 8;
    }
  }

  _dress(p, st) {
    const q = p._metro;
    if (!q) return;
    st.fidget = q.estado === 'espera' && !(q.demora > 0) && !(p.sim.speed > 0);
  }

  /** Un susto (balacera, carro encima): suelta a la persona para que huya como cualquiera. */
  _susto(p) {
    const q = p._metro;
    if (q) this._libre(q);
    return false;
  }

  /** Estado para las pruebas y la consola. */
  info() {
    const E = this.E;
    return {
      estacion: E ? { x: E.M.x, z: E.M.z } : null,
      gente: E ? E.gente.map((q) => ({ estado: q.estado, s: q.s, t: q.t })) : [],
      bus: !!E?.bus,
      subieron: this.subieron,
      bajaron: this.bajaron,
    };
  }
}
