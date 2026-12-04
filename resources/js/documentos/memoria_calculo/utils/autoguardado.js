// utils/autoguardado.js - Autoguardado de la Memoria de Cálculo en el navegador
//
// Texto (cover + sections) → localStorage: se lee de forma síncrona, ANTES de
// que arranquen los componentes, para que ninguno lo pise con valores por
// defecto. Imágenes (previews, data URLs) → IndexedDB: sin el límite de ~5 MB
// de localStorage; se restauran justo después del arranque.
//
// Un borrador por usuario y por memoria (ver ambitoDe). Es la primera capa:
// lo que aún no llegó al servidor (utils/sincronizacion.js) sigue aquí si se
// recarga, se cierra la pestaña o se corta la conexión. Al restaurar, lo
// guardado se FUSIONA sobre los valores por defecto de la versión actual: un
// campo nuevo que traiga una actualización del sistema toma su valor por
// defecto y lo demás se conserva.

const VERSION = 1;
const PREFIJO = "memoriaCalculo_borrador_v1";
const IDB_NOMBRE = "memoriaCalculo_borradores";
const IDB_TABLA = "borradores";

const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const tipo = (v) => (Array.isArray(v) ? "array" : esObjeto(v) ? "objeto" : "simple");

/**
 * Fusiona `guardado` dentro de `destino` (lo modifica). Los objetos se fusionan
 * clave por clave; arreglos y valores simples se reemplazan. Si el tipo cambió
 * entre versiones (p. ej. un campo que antes era texto y ahora es objeto), se
 * queda el valor por defecto de la versión actual para no romper la página.
 */
export function fusionar(destino, guardado) {
  if (!esObjeto(destino) || !esObjeto(guardado)) return destino;
  for (const [clave, valor] of Object.entries(guardado)) {
    if (valor === undefined) continue;
    const actual = destino[clave];
    if (actual === undefined || actual === null) {
      destino[clave] = valor;
    } else if (esObjeto(actual) && esObjeto(valor)) {
      fusionar(actual, valor);
    } else if (valor === null) {
      // un null guardado no borra un objeto/arreglo que la versión actual espera
      if (tipo(actual) === "simple") destino[clave] = null;
    } else if (tipo(actual) === tipo(valor)) {
      destino[clave] = valor;
    }
  }
  return destino;
}

const copia = (v) => JSON.parse(JSON.stringify(v ?? null));

function abrirIDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB no disponible"));
    const req = indexedDB.open(IDB_NOMBRE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_TABLA);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(modo, accion) {
  const db = await abrirIDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_TABLA, modo);
      const req = accion(tx.objectStore(IDB_TABLA));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const idbLeer = (clave) => idb("readonly", (t) => t.get(clave));
const idbGuardar = (clave, valor) => idb("readwrite", (t) => t.put(valor, clave));
const idbBorrar = (clave) => idb("readwrite", (t) => t.delete(clave));

/** Clave del borrador: un usuario y un "ámbito" (m{id} memoria guardada, cad{N} proyecto CAD aún sin memoria, "nueva"). */
export const claveBorrador = (usuario, ambito) => `${PREFIJO}_${usuario ?? "guest"}_${ambito}`;

export function ambitoDe({ id, cadModelId } = {}) {
  if (id) return `m${id}`;
  if (cadModelId) return `cad${cadModelId}`;
  return "nueva";
}

/** Borra el borrador de un ámbito (al eliminar una memoria desde "Mis memorias"). */
export async function borrarBorrador({ usuario, ambito, almacen } = {}) {
  const ls = almacen ?? (typeof localStorage !== "undefined" ? localStorage : null);
  const clave = claveBorrador(usuario, ambito);
  try { ls?.removeItem(`${clave}:texto`); } catch (e) { /* nada */ }
  await Promise.allSettled([idbBorrar(`${clave}:texto`), idbBorrar(`${clave}:imagenes`)]);
}

/**
 * Borrador local de UNA memoria. Solo lee y escribe; qué se aplica al store y
 * qué se sube al servidor lo decide utils/sincronizacion.js.
 *
 * @param {object} opciones
 * @param {string|number} opciones.usuario  id del usuario (window.RZ_AUTH_USER_ID)
 * @param {string} opciones.ambito  ver ambitoDe()
 * @param {() => object} [opciones.obtenerSync]  huellas de lo que ya está en el servidor; viajan con el texto
 * @param {Storage} [opciones.almacen]  localStorage (inyectable en pruebas)
 */
export function crearAutoguardado({ usuario, ambito = "nueva", obtenerSync, almacen } = {}) {
  const ls = almacen ?? (typeof localStorage !== "undefined" ? localStorage : null);
  let clave = claveBorrador(usuario, ambito);
  const claveTexto = () => `${clave}:texto`;
  const claveImagenes = () => `${clave}:imagenes`;

  let listo = false; // no se guarda nada hasta terminar de restaurar
  let anulado = false; // tras borrar no se vuelve a guardar hasta recargar
  // El usuario escribió algo en esta memoria (o ya lo había hecho antes). Un
  // borrador sin editar es solo el formulario en blanco: no se restaura como
  // "cambios" ni hace crear la memoria en el servidor (ver restaurarTexto).
  let editado = false;
  const puedeGuardar = () => listo && !anulado;
  let timerTexto = null;
  let timerImagenes = null;

  const estado = (store, valores) => {
    if (store?.ui) store.ui.borrador = { ...(store.ui.borrador || {}), ...valores };
  };

  function textoDe(store) {
    return {
      v: VERSION,
      savedAt: new Date().toISOString(),
      editado,
      cover: copia(store.cover),
      sections: copia(store.sections),
      sync: obtenerSync ? copia(obtenerSync()) : null,
    };
  }

  async function guardarTexto(store) {
    clearTimeout(timerTexto);
    timerTexto = null;
    if (!puedeGuardar()) return;
    const datos = textoDe(store);
    try {
      ls.setItem(claveTexto(), JSON.stringify(datos));
    } catch (e) {
      // Cuota de localStorage llena: el texto va a IndexedDB y aquí queda una marca.
      try {
        await idbGuardar(claveTexto(), datos);
        ls.setItem(claveTexto(), JSON.stringify({ v: VERSION, enIDB: true, savedAt: datos.savedAt }));
      } catch (e2) {
        console.error("❌ Autoguardado: no se pudo guardar el texto", e2);
        estado(store, { estado: "error" });
        return;
      }
    }
    estado(store, { estado: "guardado", savedAt: datos.savedAt });
  }

  async function guardarImagenes(store) {
    clearTimeout(timerImagenes);
    timerImagenes = null;
    if (!puedeGuardar()) return;
    try {
      await idbGuardar(claveImagenes(), { v: VERSION, previews: copia(store.previews) });
      estado(store, { estado: "guardado", savedAt: new Date().toISOString() });
    } catch (e) {
      console.error("❌ Autoguardado: no se pudieron guardar las imágenes", e);
      estado(store, { estado: "error" });
    }
  }

  return {
    get clave() { return clave; },

    /** Síncrono. null si no hay borrador; { enIDB: true } si el texto quedó en IndexedDB. */
    leerTexto() {
      try {
        return JSON.parse(ls?.getItem(claveTexto()) || "null");
      } catch (e) {
        console.warn("⚠️ Autoguardado: borrador de texto ilegible, se ignora", e);
        return null;
      }
    },

    async leerTextoIDB() {
      try { return (await idbLeer(claveTexto())) ?? null; } catch (e) { return null; }
    },

    /** previews guardados, o null. */
    async leerImagenes() {
      try {
        const imgs = await idbLeer(claveImagenes());
        return imgs?.previews && esObjeto(imgs.previews) ? imgs.previews : null;
      } catch (e) {
        console.warn("⚠️ Autoguardado: no se pudieron leer las imágenes", e);
        return null;
      }
    },

    /** Desde aquí se guarda (llamar al terminar de restaurar). */
    habilitar() { listo = true; },

    /** El usuario escribió, pegó o subió algo. */
    marcarEditado() { editado = true; },
    get editado() { return editado; },

    programarTexto(store, ms = 800) {
      if (!puedeGuardar()) return;
      estado(store, { estado: "pendiente" });
      clearTimeout(timerTexto);
      timerTexto = setTimeout(() => guardarTexto(store), ms);
    },

    programarImagenes(store, ms = 1500) {
      if (!puedeGuardar()) return;
      estado(store, { estado: "pendiente" });
      clearTimeout(timerImagenes);
      timerImagenes = setTimeout(() => guardarImagenes(store), ms);
    },

    /** Guarda lo pendiente ya (al salir o cambiar de pestaña). */
    guardarPendiente(store) {
      if (timerTexto) guardarTexto(store);
      if (timerImagenes) guardarImagenes(store);
    },

    guardarTexto,
    guardarImagenes,

    /**
     * La memoria nueva ya tiene id en el servidor: el borrador pasa a su
     * clave (m{id}) y se borra el de "nueva"/"cad{N}".
     */
    async cambiarAmbito(nuevoAmbito, store) {
      const anterior = { texto: claveTexto(), imagenes: claveImagenes() };
      clave = claveBorrador(usuario, nuevoAmbito);
      if (anterior.texto === claveTexto()) return;
      await guardarTexto(store);
      await guardarImagenes(store);
      try { ls?.removeItem(anterior.texto); } catch (e) { /* nada */ }
      await Promise.allSettled([idbBorrar(anterior.texto), idbBorrar(anterior.imagenes)]);
    },

    /** Borra el borrador de esta memoria y deja de guardar. */
    async borrar() {
      anulado = true;
      clearTimeout(timerTexto);
      clearTimeout(timerImagenes);
      try { ls?.removeItem(claveTexto()); } catch (e) { /* nada */ }
      await Promise.allSettled([idbBorrar(claveTexto()), idbBorrar(claveImagenes())]);
    },
  };
}
