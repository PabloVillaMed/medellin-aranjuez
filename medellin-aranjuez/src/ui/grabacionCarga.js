// Pantalla de carga con la ciudad en movimiento (v3.19.0).
//
// La carga no puede dibujar la ciudad (todavía no existe), así que el juego
// se graba a sí mismo: la primera vez que se queda en el menú, graba el fondo
// (las tomas de cámara sobre el barrio vivo: gente, carros, metro, luces) con
// MediaRecorder y lo guarda en el navegador (IndexedDB). Desde la siguiente
// carga, esa grabación es lo que se ve detrás del letrero, con el nombre de
// cada lugar y un fundido entre tomas. Sin grabación (primera vez, navegador
// sin MediaRecorder, calidad Baja) quedan las fotos de siempre.
// Con cada versión nueva se vuelve a grabar, para que muestre lo último.

export const GRAB = {
  /** Tomas que se graban (una vuelta entera del menú) y las mínimas para guardar una grabación cortada. */
  tomas: 5,
  minTomas: 2,
  fps: 30,
  /** Bits por segundo del video (~14 MB por vuelta). */
  bitrate: 2_000_000,
  /** Fundido a negro entre tomas (s, a cada lado del corte). */
  fundido: 0.45,
  db: 'aranjuez-carga',
  store: 'grabaciones',
  clave: 'menu',
};

/** Formato que el navegador sabe grabar (webm en Chrome, Edge y Firefox; mp4 en Safari), o null. VP8 primero: se codifica más liviano que VP9 mientras el menú sigue andando. */
export function formatoGrabacion(MR = globalThis.MediaRecorder) {
  if (!MR?.isTypeSupported) return null;
  for (const t of ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4']) if (MR.isTypeSupported(t)) return t;
  return null;
}

/** ¿Se puede grabar aquí? Canvas con captureStream, MediaRecorder con un formato y calidad mayor que Baja. */
export function puedeGrabar(canvas, calidad, MR = globalThis.MediaRecorder) {
  return !!(canvas?.captureStream && formatoGrabacion(MR) && calidad !== 'baja');
}

/**
 * En el segundo `t` de la grabación: qué toma se ve y cuánto negro poner (0
 * a 1) para fundir el corte con la vecina. `cortes`: segundos del video en
 * que cambia la toma (el primero, 0; el último, donde termina la vuelta, y
 * de ahí vuelve a empezar); `tomas`: el índice en MENU_SHOTS de cada una.
 */
export function momento(t, cortes, tomas) {
  const largo = cortes[cortes.length - 1];
  const tt = ((t % largo) + largo) % largo;
  let k = 0;
  while (k < cortes.length - 2 && tt >= cortes[k + 1]) k++;
  const f = GRAB.fundido;
  const velo = Math.max(0, 1 - (tt - cortes[k]) / f, 1 - (cortes[k + 1] - tt) / f);
  return { k, toma: tomas[k], velo: Math.min(1, velo), largo };
}

/** ¿Sirve una grabación leída? (con su video y al menos GRAB.minTomas tomas enteras). */
export function grabacionValida(g) {
  const c = g?.cortes;
  return !!(g?.blob && Array.isArray(c) && Array.isArray(g.tomas) && c.length >= GRAB.minTomas + 1 && g.tomas.length === c.length - 1 && c.every((x, i) => i === 0 || x > c[i - 1] + 1));
}

// ------------------------------------------------------------- IndexedDB
function abrir(idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) return reject(new Error('sin IndexedDB'));
    const req = idb.open(GRAB.db, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(GRAB.store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** La grabación guardada ({ blob, version, cortes, tomas, tipo }) o null. Nunca falla. */
export async function leerGrabacion(idb) {
  try {
    const db = await abrir(idb);
    return await new Promise((resolve) => {
      const tx = db.transaction(GRAB.store, 'readonly');
      const req = tx.objectStore(GRAB.store).get(GRAB.clave);
      req.onsuccess = () => {
        const g = req.result;
        resolve(grabacionValida(g) ? g : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

/** Guarda la grabación (reemplaza la anterior). Devuelve si quedó guardada. */
export async function guardarGrabacion(g, idb) {
  try {
    const db = await abrir(idb);
    return await new Promise((resolve) => {
      const tx = db.transaction(GRAB.store, 'readwrite');
      tx.objectStore(GRAB.store).put(g, GRAB.clave);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  }
}

// ------------------------------------------------------------- grabar
/**
 * Graba el fondo del menú. Empieza en el próximo cambio de toma (así los
 * cortes del video quedan anotados en `cortes`) y para al completar la vuelta o al
 * salir del menú; con menos de GRAB.minTomas completas no guarda nada (se
 * intenta en la próxima visita al menú). Si la pestaña se oculta, se
 * descarta (el navegador deja de dibujar y el video saldría congelado).
 */
export class GrabadorMenu {
  constructor(canvas, version, { MR = globalThis.MediaRecorder, idb, ahora = () => performance.now() } = {}) {
    this.canvas = canvas;
    this.version = version;
    this.MR = MR;
    this.idb = idb;
    this.ahora = ahora;
    this.rec = null;
    this.hecho = false;
  }

  /** Llamar en cada cambio de toma del menú, con el índice de la toma nueva. */
  toma(k) {
    if (this.hecho) return;
    if (this.rec) {
      // Un corte más: con la vuelta completa, se para.
      this.cortes.push((this.ahora() - this.t0) / 1000);
      if (this.cortes.length > GRAB.tomas && this.rec.state === 'recording') this.rec.stop();
      else this.tomas.push(k);
      return;
    }
    const tipo = formatoGrabacion(this.MR);
    if (!tipo) {
      this.hecho = true;
      return;
    }
    let stream;
    try {
      stream = this.canvas.captureStream(GRAB.fps);
      this.rec = new this.MR(stream, { mimeType: tipo, videoBitsPerSecond: GRAB.bitrate });
    } catch {
      this.hecho = true;
      return;
    }
    this.tipo = tipo;
    this.cortes = [0];
    this.tomas = [k];
    this.t0 = this.ahora();
    this.partes = [];
    this.descartar = false;
    this.rec.ondataavailable = (e) => {
      if (e.data?.size) this.partes.push(e.data);
    };
    this.rec.onstop = () => {
      stream.getTracks?.().forEach((t) => t.stop());
      this._cerrar();
    };
    this.rec.start(1000);
  }

  /** Cada cuadro: si ya no está en el menú (o la pestaña se ocultó), para. */
  update(enMenu, visible = true) {
    if (!this.rec || this.rec.state !== 'recording') return;
    if (!visible) this.descartar = true;
    if (!enMenu || !visible) this.rec.stop();
  }

  async _cerrar() {
    // Solo las tomas enteras (la última, cortada al salir del menú, no cuenta).
    const cortes = this.cortes.slice(0, GRAB.tomas + 1);
    const tomas = this.tomas.slice(0, cortes.length - 1);
    this.rec = null;
    const g = { version: this.version, cortes, tomas, tipo: this.tipo, fecha: Date.now() };
    if (this.descartar || !grabacionValida({ ...g, blob: true })) return;
    this.hecho = true;
    g.blob = new Blob(this.partes, { type: this.tipo });
    this.partes = [];
    this.guardada = await guardarGrabacion(g, this.idb);
  }
}
