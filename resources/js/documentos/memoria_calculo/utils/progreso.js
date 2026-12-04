// Avance de la Memoria de Cálculo: qué parte del formulario ya está llena.
//
// Se mide sobre lo que el formulario muestra, para que llegue a 100 % justo
// cuando el usuario llenó todo lo que tiene delante:
//   - campo de texto o lista: un input/textarea/select con x-model
//     (no casillas de marcar, ni archivos, ni campos de solo lectura);
//   - casilla de imagen: un <template x-if="!…"> que dibuja el cuadro para
//     subir la imagen cuando está vacía (todas las casillas siguen ese patrón).
//     Está llena si la condición del x-if es falsa.
// Lo que el formulario no dibuja (x-if: por ejemplo vigas o columnas que no
// existen según la cantidad elegida) no cuenta. Lo plegado (x-show) sí cuenta.
//
// Marcas en las vistas (atributo data-progreso):
//   "no"        no cuenta (secciones de predimensionamiento sin seleccionar, y
//               campos que no aplican: Fc del acero, Fy del concreto);
//   "opcional"  bloque que el proyecto puede no tener (losa maciza, nervada,
//               muro, escalera, cisterna, cimiento corrido, albañilería,
//               estructura metálica): cuenta solo si se subió alguna imagen
//               del bloque. Sus textos no lo "empiezan": muchos traen un
//               texto de ejemplo ya escrito.

export const SECCIONES = [
  ["section-info-general", "Información General"],
  ["section-ubicacion", "Ubicación"],
  ["section-parametros", "Parámetros Sísmicos"],
  ["section-tabla-resumen", "Tabla Resumen"],
  ["section-material-diseno", "Material de Diseño"],
  ["section-analisis-cargas", "Análisis de Cargas"],
  ["section-analisis-sismico", "Análisis Sísmico"],
  ["section-diseno-elementos", "Diseño de Elementos"],
  ["section-diseno-estructura", "Estructura Metálica"],
  ["section-conclusiones-recomendaciones", "Conclusiones y Recomendaciones"],
];

const TIPOS_SIN_TEXTO = new Set(["checkbox", "radio", "file", "hidden", "button", "submit", "reset", "range", "color", "image"]);

/**
 * Núcleo, sin DOM (se prueba en Node).
 * @param {Array<{seccion: string, lleno: boolean, opcional?: any, iniciado?: boolean}>} items
 *   opcional: el bloque opcional al que pertenece (cualquier valor que lo identifique);
 *   iniciado: este ítem, por sí solo, cuenta como "se empezó el bloque" (por defecto, lleno).
 * @returns {{porcentaje: number, llenos: number, total: number, faltan: number,
 *   secciones: Object<string, {llenos: number, total: number, porcentaje: number|null}>}}
 *   porcentaje de una sección es null si no tiene nada que llenar (p. ej. un bloque opcional sin empezar).
 */
export function resumirProgreso(items, secciones = SECCIONES.map(([id]) => id)) {
  const iniciados = new Set();
  for (const it of items) {
    if (it.opcional != null && (it.iniciado ?? it.lleno)) iniciados.add(it.opcional);
  }
  const porSeccion = {};
  for (const id of secciones) porSeccion[id] = { llenos: 0, total: 0, porcentaje: null };
  let llenos = 0;
  let total = 0;
  for (const it of items) {
    if (it.opcional != null && !iniciados.has(it.opcional)) continue;
    const s = (porSeccion[it.seccion] ??= { llenos: 0, total: 0, porcentaje: null });
    s.total++;
    total++;
    if (it.lleno) { s.llenos++; llenos++; }
  }
  // Hacia abajo: 100 % solo cuando no falta nada.
  const pct = (a, b) => (b ? Math.floor((a * 100) / b) : null);
  for (const s of Object.values(porSeccion)) s.porcentaje = pct(s.llenos, s.total);
  return { porcentaje: pct(llenos, total) ?? 0, llenos, total, faltan: total - llenos, secciones: porSeccion };
}

const tieneXModel = (el) => el.getAttributeNames().some((n) => n === "x-model" || n.startsWith("x-model."));

/** Bloque opcional y exclusión según las marcas data-progreso de los ancestros. */
function marcas(el) {
  let opcional = null;
  for (let n = el.closest("[data-progreso]"); n; n = n.parentElement?.closest("[data-progreso]")) {
    const v = n.getAttribute("data-progreso");
    if (v === "no") return null;
    if (v === "opcional" && !opcional) opcional = n;
  }
  return { opcional };
}

/**
 * Recorre el formulario y devuelve los ítems a contar.
 * @param {Element} raiz  el formulario (x-data="memoriaCalculo")
 * @param {(el: Element, expresion: string) => any} evaluar  Alpine.evaluate
 * @returns {Array<{seccion: string, lleno: boolean, opcional: Element|null, iniciado: boolean, el: Element, tipo: string}>}
 */
export function recogerItems(raiz, evaluar) {
  const items = [];
  const seccionDe = (el) => el.closest('section[id^="section-"]')?.id || null;

  for (const el of raiz.querySelectorAll("input, textarea, select")) {
    if (!tieneXModel(el)) continue;
    if (el.tagName === "INPUT" && TIPOS_SIN_TEXTO.has((el.type || "").toLowerCase())) continue;
    if (el.disabled || el.readOnly) continue;
    const seccion = seccionDe(el);
    const m = seccion && marcas(el);
    if (!m) continue;
    const valor = String(el.value ?? "").trim();
    items.push({ seccion, lleno: valor !== "", opcional: m.opcional, iniciado: false, el, tipo: "texto" });
  }

  for (const t of raiz.querySelectorAll("template[x-if]")) {
    const expr = (t.getAttribute("x-if") || "").trim();
    if (!expr.startsWith("!") || !t.content?.querySelector('input[type="file"]')) continue;
    const seccion = seccionDe(t);
    const m = seccion && marcas(t);
    if (!m) continue;
    let vacia;
    try {
      vacia = !!evaluar(t, expr);
    } catch {
      continue;
    }
    items.push({ seccion, lleno: !vacia, opcional: m.opcional, iniciado: !vacia, el: t.parentElement || t, tipo: "imagen" });
  }
  return items;
}

/**
 * Lleva la vista al primer ítem vacío (en el orden del formulario), abriendo
 * los paneles plegados (x-show="showSection…") que lo esconden.
 * @returns {boolean} si encontró algo pendiente
 */
export function irAlPendiente(items, evaluar, { seccion } = {}) {
  const cuentan = items.filter((it) => {
    if (seccion && it.seccion !== seccion) return false;
    if (it.opcional == null) return true;
    return items.some((o) => o.opcional === it.opcional && (o.iniciado ?? o.lleno));
  });
  const pendientes = cuentan.filter((it) => !it.lleno);
  pendientes.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const it = pendientes[0];
  if (!it) return false;
  for (let n = it.el; n; n = n.parentElement) {
    const show = n.getAttribute?.("x-show")?.trim();
    if (show && /^showSection\w*$/.test(show)) {
      try { evaluar(n, `${show} = true`); } catch { /* sigue */ }
    }
  }
  setTimeout(() => {
    it.el.scrollIntoView({ behavior: "smooth", block: "center" });
    it.el.classList.add("rz-pendiente");
    setTimeout(() => it.el.classList.remove("rz-pendiente"), 2400);
    if (it.tipo === "texto") it.el.focus({ preventScroll: true });
  }, 350);
  return true;
}
