// Pedir taxi y montar en las rutas de bus (v3.23.0).
//
// Taxi: a pie, T (hacer la parada) llama al taxi libre más cercano (o sale
// uno); viene por la red vial hasta el andén, para y espera. Con E se sube el
// jugador de copiloto; el taxi va al punto marcado en el mapa (M) o al de la
// misión, con el taxímetro corriendo, y al llegar cobra y lo deja en el andén.
// En el camino: F se baja donde esté (paga lo que marque) y E salta el viaje
// (llega de una, pagando la carrera completa).
//
// Bus y Metroplús: en un paradero (o donde sea, con la mano alzada: T junto
// a la vía de una ruta) el bus para; con E se sube pagando el pasaje y va de
// pasajero por su recorrido. Cuando para en un paradero, E o F lo bajan.
//
// Mientras va de pasajero, Player.pasajeroDe es el vehículo (x, y, z y
// inVehicle salen de él) y la cámara lo sigue como al manejar.

import { dist2D } from '../sim/math.js';
import { onRoad } from '../sim/terrain.js';
import { PASAJE, TAXI, ladoDe, pasajeDe, puertaBus, rutaAlPunto, tarifaTaxi } from '../sim/transporte.js';
import { pesos } from '../sim/economia.js';

export class Transporte {
  constructor(game) {
    this.g = game;
    this.llamado = null; // {v, punto, estado: 'viene' | 'espera', t}
    this.viaje = null; // {tipo, v, m, lx, lz, destino, ruta, parada0}
    this.mano = null; // {p: {x, z, manoAlzada}, t}
    this._prompt = null;
  }

  get world() {
    return this.g.world;
  }

  // ------------------------------------------------------------ pedir
  /** T a pie: mano alzada. Para el bus de una ruta que venga y llama un taxi. */
  pedir() {
    const g = this.g;
    const p = g.player;
    if (this.viaje || p.inVehicle || p.dead) return false;
    if (p.rig.hasClip?.('wave')) p.rig.play('wave');
    // Mano alzada para los buses que pasen (sim/rutasBus.js paradaAdelante la ve como un paradero).
    this.mano = { p: { x: p.x, z: p.z, manoAlzada: true, jugador: true }, t: PASAJE.mano };
    if (this.llamado) {
      g.hud.toast('El taxi ya viene en camino.', 2);
      return true;
    }
    const v = this._taxiLibre(p.x, p.z) ?? this.world.spawnTraffic(p.x, p.z, 60, TAXI.buscar, 'taxi');
    if (!v) {
      g.hud.toast('No pasa ningún taxi por acá. Probá en una vía más grande.', 3);
      return true;
    }
    const r = rutaAlPunto(this.world.graph, v.agent.to, p.x, p.z);
    if (!r) {
      g.hud.toast('No pasa ningún taxi por acá. Probá en una vía más grande.', 3);
      return true;
    }
    this._tomar(v, r.path);
    this.llamado = { v, punto: r.punto, estado: 'viene', t: 0 };
    g.hud.toast('¡Taxi! Ya viene uno.', 2.5);
    return true;
  }

  _taxiLibre(x, z) {
    let best = null;
    let bd = TAXI.buscar;
    for (const v of this.world.vehicles) {
      if (v.type !== 'taxi' || v.kind !== 'traffic' || v.driver !== 'npc' || !v.agent || v.state.destroyed || v.taxiDe) continue;
      const d = dist2D(v.state.x, v.state.z, x, z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  _tomar(v, path) {
    v.taxiDe = this;
    v.persistent = true;
    this._ir(v, path);
  }

  _ir(v, path) {
    v.agent.path = path;
    v.agent.pi = undefined;
    v.agent.next = null;
  }

  /** Si se salió de la ruta (lo empujaron, se pasó de largo), la calcula otra vez. */
  _reencaminar(v, punto, dt) {
    v._reTaxi = (v._reTaxi ?? 0) - dt;
    const a = v.agent;
    if (v._reTaxi > 0 || (a.path && a.path.includes(a.to) && a.to !== a.path[a.path.length - 1])) return;
    // En el último tramo: sigue si el punto le queda adelante; si se lo pasó, da la vuelta a la manzana.
    if (a.path?.includes(a.to)) {
      const s = v.state;
      const adelante = (punto.x - s.x) * -Math.sin(s.heading) + (punto.z - s.z) * -Math.cos(s.heading);
      if (adelante > -2) return;
    }
    v._reTaxi = 2;
    const r = rutaAlPunto(this.world.graph, a.to, punto.x, punto.z);
    if (r) this._ir(v, r.path);
  }

  _soltar(v) {
    if (!v) return;
    v.taxiDe = null;
    v.persistent = false;
    if (v.agent) {
      v.agent.path = null;
      v.agent.next = null;
    }
  }

  /**
   * Para world._updateVehicles: cuánto espacio libre tiene adelante el taxi
   * que lleva al jugador o que viene por él (0 = se detiene). `blocked` es lo
   * que ya ve adelante.
   */
  frenoTaxi(v, blocked) {
    const L = this.llamado;
    if (L?.v === v) {
      if (L.estado === 'espera') return 0;
      const d = dist2D(v.state.x, v.state.z, L.punto.x, L.punto.z);
      if (d < TAXI.llega + 8 && v.agent.path && v.agent.to === v.agent.path[v.agent.path.length - 1]) return Math.min(blocked, Math.max(0, d - TAXI.llega));
      return blocked;
    }
    const V = this.viaje;
    if (V?.v === v) {
      if (!V.destino || V.llego) return 0;
      const d = dist2D(v.state.x, v.state.z, V.destino.x, V.destino.z);
      if (d < TAXI.destino + 10 && v.agent.path && v.agent.to === v.agent.path[v.agent.path.length - 1]) return Math.min(blocked, Math.max(0, d - TAXI.destino));
      return blocked;
    }
    return blocked;
  }

  /** Paradas de un bus con la mano alzada del jugador (si la hay). */
  paradasCon(paradas) {
    return this.mano && !this.viaje ? [...paradas, this.mano.p] : paradas;
  }

  // ------------------------------------------------------------ cada cuadro
  update(dt) {
    const g = this.g;
    const p = g.player;
    if (this.mano && (this.mano.t -= dt) <= 0) this.mano = null;
    // El taxi que viene: llegó, se cansó de esperar o lo perdimos.
    const L = this.llamado;
    if (L) {
      L.t += dt;
      const v = L.v;
      const s = v.state;
      if (s.destroyed || !this.world.vehicles.includes(v) || v.driver !== 'npc') this._cancelarLlamado('Al taxi le pasó algo. Pedí otro.');
      else if (L.estado === 'viene') {
        this._reencaminar(v, L.punto, dt);
        if (Math.abs(s.forwardSpeed) < 0.4 && dist2D(s.x, s.z, L.punto.x, L.punto.z) < TAXI.llega + 4) {
          L.estado = 'espera';
          L.t = 0;
          if (dist2D(s.x, s.z, p.x, p.z) > 15) g.hud.toast('El taxi te está esperando.', 2.5);
        } else if (L.t > 90) this._cancelarLlamado('El taxi no pudo llegar. Pedí otro.');
      } else if (L.t > TAXI.espera || dist2D(s.x, s.z, p.x, p.z) > 120) this._cancelarLlamado('El taxi se aburrió de esperar y se fue.');
    }
    if (this.viaje) this._viajeCuadro(dt);
    this._mostrarPrompt();
  }

  _cancelarLlamado(msg) {
    if (!this.llamado) return;
    this._soltar(this.llamado.v);
    this.llamado = null;
    if (msg) this.g.hud.toast(msg, 3);
  }

  /** El aviso de qué hace la E (subirse, bajarse, saltar el viaje). */
  prompt() {
    const p = this.g.player;
    const V = this.viaje;
    if (V?.tipo === 'taxi') return V.destino ? `Taxímetro: <b>${pesos(tarifaTaxi(V.m))}</b>. <kbd>E</kbd> saltar el viaje, <kbd>F</kbd> bajarte.` : 'Marcá en el mapa (<kbd>M</kbd>) a dónde vas. <kbd>F</kbd> para bajarte.';
    if (V?.tipo === 'bus') return this._busParado(V.v) && V.v.bus.ultima !== V.parada0 ? 'Presiona <kbd>E</kbd> para bajarte en este paradero.' : null;
    if (p.inVehicle || p.dead) return null;
    const L = this.llamado;
    if (L?.estado === 'espera' && this._cerca(L.v, TAXI.subir)) return 'Presiona <kbd>E</kbd> para subirte al taxi.';
    const b = this._busCerca();
    if (b) return `Presiona <kbd>E</kbd> para subirte a la ruta <b>${b.ruta.numero} ${b.ruta.letrero}</b> (${pesos(pasajeDe(b.ruta))}).`;
    return null;
  }

  _mostrarPrompt() {
    const t = this.prompt();
    if (t !== this._prompt) {
      this._prompt = t;
      if (t) this.g.hud.help(t, 6);
    }
  }

  _cerca(v, r) {
    const p = this.g.player;
    const s = v.state;
    return dist2D(s.x, s.z, p.x, p.z) < r + s.spec.width / 2 + s.spec.length / 3;
  }

  _busParado(v) {
    return !!v.bus && v.bus.espera > 0 && Math.abs(v.state.forwardSpeed) < 0.6;
  }

  /** Un bus de ruta parado con la puerta junto al jugador. */
  _busCerca() {
    const p = this.g.player;
    for (const v of this.world.vehicles) {
      if (!v.ruta || !v.bus || v.driver !== 'npc' || !this._busParado(v)) continue;
      const s = v.state;
      if (Math.abs(s.x - p.x) > 20 || Math.abs(s.z - p.z) > 20) continue;
      const metro = v.ruta.variante === 'metroplus';
      const pu = puertaBus(s, s.spec.length, s.spec.width);
      // (El Metroplús abre todas sus puertas hacia la plataforma: basta con estar al lado.)
      if (metro ? this._cerca(v, 3) : dist2D(pu.x, pu.z, p.x, p.z) < PASAJE.subir) return v;
    }
    return null;
  }

  /** E: subirse o bajarse (true si la usó). */
  interact() {
    const p = this.g.player;
    const V = this.viaje;
    if (V?.tipo === 'taxi') {
      if (V.destino) this._saltar();
      return true;
    }
    if (V?.tipo === 'bus') {
      if (this._busParado(V.v) && V.v.bus.ultima !== V.parada0) this.bajar();
      return true;
    }
    if (p.inVehicle || p.dead) return false;
    const L = this.llamado;
    if (L?.estado === 'espera' && this._cerca(L.v, TAXI.subir)) return this._subirTaxi(L.v);
    const b = this._busCerca();
    if (b) return this._subirBus(b);
    return false;
  }

  // ------------------------------------------------------------ viajes
  _subirTaxi(v) {
    const g = this.g;
    const p = g.player;
    if (p.money < TAXI.minima) {
      g.hud.toast(`No te alcanza: la carrera mínima es ${pesos(TAXI.minima)}.`, 3);
      return true;
    }
    this.llamado = null;
    this.viaje = { tipo: 'taxi', v, m: 0, lx: v.state.x, lz: v.state.z, destino: null };
    this._sentar(v, true);
    this._destino();
    if (!this.viaje.destino) g.hud.toast('"¿Pa\' dónde vamos, parcero?" Marcá el destino en el mapa.', 4);
    return true;
  }

  _subirBus(v) {
    const g = this.g;
    const p = g.player;
    const precio = pasajeDe(v.ruta);
    if (p.money < precio) {
      g.hud.toast(`No te alcanza para el pasaje (${pesos(precio)}).`, 3);
      return true;
    }
    p.money -= precio;
    g.audio?.ui?.('money');
    this.mano = null;
    this.viaje = { tipo: 'bus', v, m: 0, lx: v.state.x, lz: v.state.z, ruta: v.ruta, parada0: v.bus.ultima };
    v.persistent = true;
    this._sentar(v, false);
    g.hud.toast(`Pasaje: -${pesos(precio)}. Vas en la ${v.ruta.numero} (${v.ruta.letrero}).`, 3);
    return true;
  }

  /** El jugador adentro: de copiloto en el taxi (se ve), en el bus no se ve. */
  _sentar(v, verse) {
    const p = this.g.player;
    p.pasajeroDe = v;
    p.aiming = false;
    if (verse) {
      const seat = v.view.seat;
      p.rig.root.position.set(-seat.x, seat.y - 0.5, seat.z);
      p.rig.root.rotation.set(0, 0, 0);
      v.view.group.add(p.rig.root);
      p.rig.root.visible = true;
    } else p.rig.root.visible = false;
    this.g.camRig.yaw = v.state.heading;
  }

  /** El destino del taxi: el punto del mapa o el de la misión. */
  _destino() {
    const V = this.viaje;
    const g = this.g;
    const d = g.waypoint ?? g.target;
    if (!d || V.destino) return;
    const r = rutaAlPunto(this.world.graph, V.v.agent.to, d.x, d.z);
    if (!r) return;
    V.destino = r.punto;
    this._ir(V.v, r.path);
    V.v.cruise = TAXI.crucero;
    g.hud.toast('"Listo, de una." El taxímetro va corriendo.', 3);
  }

  _viajeCuadro(dt) {
    const V = this.viaje;
    const g = this.g;
    const p = g.player;
    const v = V.v;
    const s = v.state;
    if (s.destroyed || !this.world.vehicles.includes(v) || p.dead) {
      this.bajar(true);
      return;
    }
    V.m += dist2D(s.x, s.z, V.lx, V.lz);
    V.lx = s.x;
    V.lz = s.z;
    if (V.tipo === 'taxi') {
      if (!V.destino) this._destino();
      else if (!V.llego) this._reencaminar(v, V.destino, dt);
      else if (!V.llego && Math.abs(s.forwardSpeed) < 0.4 && dist2D(s.x, s.z, V.destino.x, V.destino.z) < TAXI.destino + 4) {
        V.llego = true;
        this.bajar();
      }
    }
  }

  _animar(dt) {
    const p = this.g.player;
    const V = this.viaje;
    if (!V || V.tipo !== 'taxi') return;
    const s = V.v.state;
    p.rig.animate(dt, { speed: 0, onGround: true, driving: 'car', handsFree: true, sway: s.bodyRoll });
  }

  /** Cuadro de Game.updatePlaying mientras va de pasajero (en vez de caminar o manejar). */
  updatePasajero(dt, a) {
    if (a.enterVehicle) {
      const V = this.viaje;
      if (V.tipo === 'taxi') this.bajar();
      else if (this._busParado(V.v)) this.bajar();
      else this.g.hud.toast('Esperá a que pare en un paradero.', 2);
      if (!this.viaje) return;
    }
    this._animar(dt);
  }

  /** Saltar el viaje en taxi: llega de una al destino, pagando la carrera completa. */
  _saltar() {
    const V = this.viaje;
    if (!V?.destino) return;
    const s = V.v.state;
    // Lo que faltaba, contado por la vía (un poco más que en línea recta).
    V.m += dist2D(s.x, s.z, V.destino.x, V.destino.z) * 1.3;
    V.salto = true;
    this.bajar();
  }

  /** Bajarse (`forzado`: el vehículo se destruyó o el jugador murió). */
  bajar(forzado = false) {
    const V = this.viaje;
    if (!V) return;
    const g = this.g;
    const p = g.player;
    const v = V.v;
    const s = v.state;
    this.viaje = null;
    p.pasajeroDe = null;
    // Dónde queda: al lado del vehículo (por la derecha si no da a la calle), o en el destino si saltó el viaje.
    let pos;
    if (V.salto && V.destino) pos = this._andenJunto(V.destino.x, V.destino.z);
    else {
      const w = s.spec.width;
      const adel = V.tipo === 'bus' ? s.spec.length / 2 - 1.2 : 0;
      const der = ladoDe(s, w, 1, adel);
      const izq = ladoDe(s, w, -1, adel);
      pos = !onRoad(der.x, der.z) || onRoad(izq.x, izq.z) ? der : izq;
      if (g.city.collision.pointBlocked?.(pos.x, pos.z)) pos = pos === der ? izq : der;
    }
    p.rig.root.visible = true;
    g.scene.add(p.rig.root);
    p.state.pos.x = pos.x;
    p.state.pos.z = pos.z;
    p.state.pos.y = s.y;
    p.state.vel.x = p.state.vel.y = p.state.vel.z = 0;
    p.state.yaw = s.heading;
    p.rig.root.position.set(pos.x, s.y, pos.z);
    if (V.tipo === 'taxi') {
      const cobro = tarifaTaxi(V.m);
      const paga = Math.min(cobro, p.money);
      p.money -= paga;
      g.audio?.ui?.('money');
      if (!forzado) g.hud.toast(V.llego || V.salto ? `"Llegamos, parce." Carrera: -${pesos(paga)}.` : `Te bajaste. Carrera: -${pesos(paga)}.`, 3.5);
      this._soltar(v);
    } else {
      v.persistent = false;
      if (!forzado) g.hud.toast(`Te bajaste de la ${V.ruta.numero}.`, 2);
    }
    g.save?.();
  }

  /** Un punto de andén junto a (x, z) (al lado de la vía, sin pared). */
  _andenJunto(x, z) {
    const ne = this.world.graph.nearestEdge(x, z);
    if (!ne) return { x, z };
    const e = ne.edge;
    // Perpendicular al tramo en el punto proyectado.
    const i = Math.min(Math.floor(ne.t * (e.pts.length - 1)), e.pts.length - 2);
    const a = e.pts[i];
    const b = e.pts[i + 1];
    const ax = Array.isArray(a) ? a[0] : a.x;
    const az = Array.isArray(a) ? a[1] : a.z;
    const bx = Array.isArray(b) ? b[0] : b.x;
    const bz = Array.isArray(b) ? b[1] : b.z;
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / l;
    const nz = (bx - ax) / l;
    for (const off of [e.width / 2 + 1.5, -(e.width / 2 + 1.5), e.width / 2 + 3, -(e.width / 2 + 3)]) {
      const px = ne.x + nx * off;
      const pz = ne.z + nz * off;
      if (!onRoad(px, pz) && !this.g.city.collision.pointBlocked?.(px, pz)) return { x: px, z: pz };
    }
    return { x: ne.x + nx * (e.width / 2 + 1.5), z: ne.z + nz * (e.width / 2 + 1.5) };
  }

  /** Al reaparecer (o cargar): nada de viajes a medias. */
  reset() {
    if (this.viaje) this.bajar(true);
    this._cancelarLlamado(null);
    this.mano = null;
  }
}
