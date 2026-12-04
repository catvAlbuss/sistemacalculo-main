// utils/sincronizacion.js - Memoria de Cálculo: navegador ⇄ servidor
//
// Dos capas:
//   1. Borrador en el navegador (utils/autoguardado.js), al instante.
//   2. Servidor (MemoriaCalculoController), unos segundos después, solo lo que
//      cambió: texto por partes (portada y cada sección) e imágenes por casilla.
//
// Para saber qué cambió se guarda una huella (hash) de lo que el servidor ya
// tiene, por parte y por casilla. Esas huellas viajan con el borrador local:
// al volver a abrir, una parte cuya huella local no coincide es un cambio que
// no alcanzó a subir y gana sobre la del servidor; las demás se toman del
// servidor (pueden venir de otra computadora o del CAD).
//
// Una memoria nueva se crea en el servidor recién cuando el usuario escribe,
// pega o sube algo (no por solo abrir la página), y respetando el límite por
// usuario: si está lleno, sigue guardada en el navegador y se avisa.

import { fusionar } from "./autoguardado.js";

export const PARTES = [
  "cover",
  "generalidades",
  "analisisCargas",
  "analisisSismico",
  "disenoElementos",
  "estructuraMetalica",
  "conclusiones",
  "recomendaciones",
];

/** Huella rápida de un texto (cyrb53): no es criptográfica, solo detecta cambios. */
export function huella(texto) {
  const str = String(texto ?? "");
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ":" + str.length.toString(36);
}

export const huellaValor = (v) => huella(JSON.stringify(v ?? null));

export const parteDe = (store, parte) => (parte === "cover" ? store.cover : store.sections?.[parte]);

function ponerParte(store, parte, valor) {
  if (valor === undefined || valor === null) return;
  const actual = parteDe(store, parte);
  if (actual && typeof actual === "object" && !Array.isArray(actual) && typeof valor === "object" && !Array.isArray(valor)) {
    fusionar(actual, valor);
  } else if (parte !== "cover") {
    store.sections[parte] = valor;
  }
}

// ── Casillas de imagen ────────────────────────────────────────────────────────
// previews.grupo puede ser un data URL (portada), un arreglo de data URLs o un
// arreglo de arreglos (losaImages[sección][imagen]). Casilla = "grupo|i|j".

const esImagen = (v) => typeof v === "string" && v.startsWith("data:image/");
export const claveCasilla = (grupo, indice, sub) => `${grupo}|${indice}|${sub ?? ""}`;

export function leerClave(clave) {
  const [grupo, i, j] = clave.split("|");
  return { grupo, indice: Number(i), sub: j === "" ? null : Number(j) };
}

/** Map clave → data URL de todas las imágenes de previews. */
export function casillas(previews) {
  const mapa = new Map();
  for (const [grupo, valor] of Object.entries(previews || {})) {
    if (grupo.endsWith("Dims")) continue;
    if (esImagen(valor)) mapa.set(claveCasilla(grupo, 0, null), valor);
    else if (Array.isArray(valor)) {
      valor.forEach((v, i) => {
        if (esImagen(v)) mapa.set(claveCasilla(grupo, i, null), v);
        else if (Array.isArray(v)) v.forEach((w, j) => { if (esImagen(w)) mapa.set(claveCasilla(grupo, i, j), w); });
      });
    }
  }
  return mapa;
}

/** Pone (o quita, con valor null) una imagen respetando la forma de previews.grupo. */
export function ponerCasilla(previews, grupo, indice, sub, valor) {
  const actual = previews[grupo];
  const esUnica = !Array.isArray(actual) && sub === null && indice === 0 && (actual === null || typeof actual === "string");
  if (esUnica && grupo in previews) {
    previews[grupo] = valor;
    return;
  }
  if (!Array.isArray(previews[grupo])) previews[grupo] = [];
  const arr = previews[grupo];
  while (arr.length <= indice) arr.push(sub === null ? null : []);
  if (sub === null) {
    arr[indice] = valor;
  } else {
    if (!Array.isArray(arr[indice])) arr[indice] = [];
    while (arr[indice].length <= sub) arr[indice].push(null);
    arr[indice][sub] = valor;
  }
}

// ── Servidor ──────────────────────────────────────────────────────────────────

export class ErrorServidor extends Error {
  constructor(status, datos) {
    super(datos?.message || `Error ${status}`);
    this.status = status;
    this.datos = datos || {};
  }
}

export function crearApi(base = "/software/memorias-calculo") {
  const token = () => document.querySelector('meta[name="csrf-token"]')?.content || "";
  async function pedir(metodo, url, cuerpo) {
    let resp;
    try {
      resp = await fetch(url, {
        method: metodo,
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          "X-CSRF-TOKEN": token(),
        },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
    } catch (e) {
      throw new ErrorServidor(0, { message: "Sin conexión" });
    }
    const datos = await resp.json().catch(() => null);
    if (!resp.ok) {
      const err = new ErrorServidor(resp.status, datos);
      err.reintentarEn = Number(resp.headers.get("Retry-After")) || null;
      throw err;
    }
    return datos;
  }
  return {
    lista: () => pedir("GET", base),
    crear: (cuerpo) => pedir("POST", base, cuerpo),
    actualizar: (id, cuerpo) => pedir("PATCH", `${base}/${id}`, cuerpo),
    eliminar: (id) => pedir("DELETE", `${base}/${id}`),
    imagenes: (id) => pedir("GET", `${base}/${id}/imagenes`),
    guardarImagenes: (id, cuerpo) => pedir("PUT", `${base}/${id}/imagenes`, cuerpo),
  };
}

// ── Restauración ──────────────────────────────────────────────────────────────

/**
 * Síncrono, sobre el store recién creado (antes de Alpine): texto del servidor
 * (viene en la página) + cambios del borrador local que no alcanzaron a subir.
 * Devuelve las huellas de lo que el servidor tiene.
 */
export function restaurarTexto(store, { inicial, borrador }) {
  const sync = { partes: {}, imagenes: { ...(borrador?.sync?.imagenes || {}) } };
  const servidor = inicial?.partes || {};
  const huellasLocales = borrador?.sync?.partes || {};
  const local = (p) => (p === "cover" ? borrador?.cover : borrador?.sections?.[p]);
  let restauradoLocal = false;

  for (const p of PARTES) {
    const lv = local(p);
    if (!inicial?.id) {
      // Memoria aún no creada en el servidor: todo es del borrador local.
      // (Un borrador que nunca se editó es el formulario en blanco: no cuenta como cambios.)
      if (lv !== undefined) { ponerParte(store, p, lv); if (borrador.editado !== false) restauradoLocal = true; }
      continue;
    }
    const sucia = lv !== undefined && huellaValor(lv) !== huellasLocales[p];
    if (sucia) {
      ponerParte(store, p, lv);
      restauradoLocal = true;
      sync.partes[p] = null; // pendiente de subir
    } else {
      ponerParte(store, p, servidor[p]);
      sync.partes[p] = huellaValor(parteDe(store, p));
    }
  }
  // Secciones que el formulario tiene y no son partes conocidas: del borrador local.
  for (const [k, v] of Object.entries(borrador?.sections || {})) {
    if (!PARTES.includes(k) && store.sections[k] && typeof v === "object") fusionar(store.sections[k], v);
  }
  return { sync, restauradoLocal };
}

/**
 * Asíncrono: imágenes del servidor y, encima, las del navegador que no
 * alcanzaron a subir. `sync.imagenes` queda con lo que el servidor tiene.
 * Devuelve cuántas imágenes se tomaron del navegador.
 */
export async function restaurarImagenes(store, { id, api, previewsLocales, sync }) {
  const huellasLocales = { ...sync.imagenes };
  sync.imagenes = {};
  const delServidor = new Map();

  if (id) {
    const { imagenes } = await api.imagenes(id);
    for (const img of imagenes || []) {
      ponerCasilla(store.previews, img.grupo, img.indice, img.sub, img.base64);
      const clave = claveCasilla(img.grupo, img.indice, img.sub);
      sync.imagenes[clave] = huella(img.base64);
      delServidor.set(clave, sync.imagenes[clave]);
      const dims = `${img.grupo}Dims`;
      if (img.ancho && img.alto && Array.isArray(store.previews[dims])) {
        ponerCasilla(store.previews, dims, img.indice, img.sub, { width: img.ancho, height: img.alto });
      }
    }
  }

  if (!previewsLocales) return 0;
  if (!id) {
    // Memoria aún no creada en el servidor: las imágenes son las del navegador.
    for (const [k, v] of Object.entries(previewsLocales)) if (v !== undefined) store.previews[k] = v;
    return casillas(previewsLocales).size;
  }
  let aplicadas = 0;
  const locales = casillas(previewsLocales);
  for (const [clave, valor] of locales) {
    if (huella(valor) !== huellasLocales[clave]) {
      const { grupo, indice, sub } = leerClave(clave);
      ponerCasilla(store.previews, grupo, indice, sub, valor); // cambio local sin subir
      aplicadas++;
    }
  }
  for (const [clave, h] of Object.entries(huellasLocales)) {
    // Quitada en el navegador sin subir: solo si el servidor aún tiene esa misma imagen.
    if (!locales.has(clave) && delServidor.get(clave) === h) {
      const { grupo, indice, sub } = leerClave(clave);
      ponerCasilla(store.previews, grupo, indice, sub, null);
      aplicadas++;
    }
  }
  return aplicadas;
}

// ── Subida ────────────────────────────────────────────────────────────────────

const LOTE_BYTES = 5 * 1024 * 1024;

/**
 * @param {object} o
 * @param {object} o.store         store de Alpine
 * @param {object} o.api           crearApi()
 * @param {object} o.sync          huellas de lo que el servidor tiene { partes, imagenes }
 * @param {number|null} o.id       memoria en el servidor (null = aún no creada)
 * @param {number|null} o.cadModelId
 * @param {(r) => void} o.alCrear  la memoria se creó (r = respuesta del servidor)
 * @param {() => void} o.alSubir   algo se subió (para guardar las huellas en el borrador)
 */
export function crearSincronizador({ store, api, sync, id = null, cadModelId = null, alCrear, alSubir, esperaMs = 4000 }) {
  let memoriaId = id;
  let puedeCrear = !!id;
  let detenido = false;
  let subiendo = false;
  let otraVez = false;
  let timer = null;

  const estado = (valores) => {
    store.ui.nube = { ...(store.ui.nube || {}), ...valores };
  };

  function partesSucias() {
    return PARTES.filter((p) => parteDe(store, p) !== undefined && huellaValor(parteDe(store, p)) !== sync.partes[p]);
  }

  function imagenesSucias() {
    const actuales = casillas(store.previews);
    const cambios = [];
    for (const [clave, valor] of actuales) {
      const h = huella(valor);
      if (h !== sync.imagenes[clave]) cambios.push({ clave, h, base64: valor });
    }
    for (const clave of Object.keys(sync.imagenes)) {
      if (!actuales.has(clave)) cambios.push({ clave, h: null, base64: null });
    }
    return cambios;
  }

  /** Avance medido (utils/progreso.js), solo cuando ya es confiable (tras restaurar las imágenes). */
  function progresoActual() {
    const p = store.ui?.progreso;
    return p?.listo && Number.isFinite(p.porcentaje) ? p.porcentaje : undefined;
  }

  function progresoSucio() {
    const p = progresoActual();
    return p !== undefined && p !== sync.progreso;
  }

  function hayPendientes() {
    return partesSucias().length > 0 || imagenesSucias().length > 0;
  }

  function programar(ms = esperaMs) {
    if (detenido) return;
    clearTimeout(timer);
    if (!memoriaId && !puedeCrear) return;
    estado({ estado: "pendiente" });
    timer = setTimeout(subir, ms);
  }

  function manejarError(e) {
    const s = e?.status;
    if (s === 422 && e.datos?.code === "limite_memorias") {
      estado({ estado: "limite", mensaje: e.message });
      return; // espera a que el usuario libere un lugar (reintentar())
    }
    if (s === 422 || s === 413) {
      // Tope de imágenes, imagen demasiado pesada o dato inválido: reintentar igual no sirve.
      estado({ estado: "error", mensaje: e.message || "El servidor no aceptó los cambios." });
      return; // se reintenta con el próximo cambio
    }
    if (s === 404) {
      detenido = true;
      estado({ estado: "error", mensaje: "Esta memoria ya no existe en el servidor (se eliminó). Lo escrito sigue solo en este navegador." });
      return;
    }
    if (s === 401 || s === 419) {
      estado({ estado: "sesion", mensaje: "La sesión expiró: vuelva a iniciar sesión para subir los cambios. Siguen guardados en este navegador." });
      clearTimeout(timer);
      timer = setTimeout(subir, 60_000);
      return;
    }
    if (s === 403) {
      detenido = true;
      estado({ estado: "error", mensaje: e.message || "Su cuenta no puede guardar memorias en el servidor. Siguen guardadas en este navegador." });
      return;
    }
    const espera = s === 429 ? (e.reintentarEn || 30) * 1000 : 30_000;
    estado({ estado: "sin-conexion", mensaje: s === 0 ? "Sin conexión: se guarda en este navegador y se subirá al volver." : "No se pudo subir; se reintentará en unos segundos." });
    clearTimeout(timer);
    timer = setTimeout(subir, espera);
  }

  async function subir() {
    clearTimeout(timer);
    timer = null;
    if (detenido) return;
    if (subiendo) { otraVez = true; return; }
    subiendo = true;
    try {
      let sucias = partesSucias();
      const imgs = imagenesSucias();
      const soloProgreso = !sucias.length && !imgs.length && !!memoriaId && progresoSucio();
      if (!sucias.length && !imgs.length && !soloProgreso) {
        if (memoriaId) estado({ estado: "ok", mensaje: null });
        return;
      }
      // El avance viaja con cada envío; se anota como subido cuando el servidor responde.
      let progreso;
      const conProgreso = (cuerpo) => {
        progreso = progresoActual();
        return progreso === undefined ? cuerpo : { ...cuerpo, progreso };
      };
      const progresoSubido = () => { if (progreso !== undefined) sync.progreso = progreso; };
      if (soloProgreso) {
        await api.actualizar(memoriaId, conProgreso({ partes: {} }));
        progresoSubido();
        alSubir?.();
      }
      if (!memoriaId) {
        if (!puedeCrear) return;
        sucias = PARTES.filter((p) => parteDe(store, p) !== undefined);
      }
      if (sucias.length) {
        const partes = {};
        const huellas = {};
        for (const p of sucias) {
          const json = JSON.stringify(parteDe(store, p) ?? null);
          partes[p] = JSON.parse(json);
          huellas[p] = huella(json);
        }
        estado({ estado: "subiendo" });
        if (!memoriaId) {
          const r = await api.crear(conProgreso({ partes, cad_model_id: cadModelId || null }));
          memoriaId = r.id;
          Object.assign(sync.partes, huellas);
          progresoSubido();
          await alCrear?.(r);
        } else {
          await api.actualizar(memoriaId, conProgreso({ partes }));
          Object.assign(sync.partes, huellas);
          progresoSubido();
        }
        alSubir?.();
      }

      // Imágenes en lotes de hasta ~5 MB (una petición por lote).
      let lote = [];
      let bytes = 0;
      const enviar = async () => {
        if (!lote.length) return;
        estado({ estado: "subiendo" });
        await api.guardarImagenes(memoriaId, conProgreso({
          cambios: lote.map(({ clave, base64 }) => ({ ...leerClave(clave), base64 })),
        }));
        progresoSubido();
        for (const c of lote) {
          if (c.h) sync.imagenes[c.clave] = c.h;
          else delete sync.imagenes[c.clave];
        }
        alSubir?.();
        lote = [];
        bytes = 0;
      };
      for (const c of imgs) {
        const peso = c.base64?.length || 0;
        if (lote.length && (bytes + peso > LOTE_BYTES || lote.length >= 150)) await enviar();
        lote.push(c);
        bytes += peso;
      }
      await enviar();

      estado({ estado: "ok", mensaje: null, hora: new Date().toISOString() });
      if (hayPendientes() || progresoSucio()) otraVez = true;
    } catch (e) {
      manejarError(e);
    } finally {
      subiendo = false;
      if (otraVez) { otraVez = false; programar(1500); }
    }
  }

  return {
    get id() { return memoriaId; },
    get detenido() { return detenido; },
    programar,
    subir,
    hayPendientes,
    /** El usuario escribió/pegó/subió algo: ya se puede crear la memoria en el servidor. */
    permitirCrear() { if (!puedeCrear) { puedeCrear = true; programar(); } },
    /** Tras liberar un lugar ("Mis memorias") o reconectar. */
    reintentar() { if (!detenido) programar(200); },
    detener() { detenido = true; clearTimeout(timer); },
  };
}
