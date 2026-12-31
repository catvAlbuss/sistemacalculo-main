// Cambios del ingeniero a un elemento PUNTUAL: «la viga del eje B es de 30x60», «la columna B/3 de 40x40»,
// «la zapata A/1 de 1.50x1.80». No son rótulos: el elemento se vuelve a diseñar, dibujar, metrar y modelar
// con esa medida. Puro: aquí se entiende el pedido, se guarda y se aplica a la lectura; las medidas se
// respetan aunque no cumplan (el diseño lo dice, no las agranda por su cuenta).
//
// Acero de una columna sin tocar su medida: {elemento: "acero_columna", As (cm²), cruces}.
// Cambio: {elemento: "viga"|"columna"|"zapata"|"viga_cimentacion", b, h, eje?, entre?: [n1, n2], planta?, cruces?: ["3/B"…]}
// b = medida en X (columna, zapata) o ancho (viga); h = medida en Y o peralte. Metros.

import {orientacionColumna} from "../analisis/orientacionColumna.js";
import {areasTributarias} from "../diseno/estructura.js";
import {tiposDeColumna} from "../lectura/lectorPlano.js";

const r3 = (v) => Math.round(v * 1000) / 1000;
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// "05" y "5", "V'" y "V´" son el mismo eje.
export const nombreEje = (n) => String(n ?? "").trim().toUpperCase().replace(/"/g, "´´").replace(/[`’']/g, "´").replace(/^0+(?=\d)/, "");
export const claveCruce = (c) => String(c ?? "").split("/").map(nombreEje).filter(Boolean).sort().join("/");
export const mismoCruce = (a, b) => claveCruce(a) === claveCruce(b);

// "30x60", "0.30 x 0.60", "1,50 por 1.80" → metros. Un número mayor que 5 está en centímetros.
export function medidas(texto) {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:cm|m)?\s*(?:x|×|por)\s*(\d+(?:[.,]\d+)?)/i.exec(String(texto ?? ""));
  if (!m) return null;
  const v = [m[1], m[2]].map((q) => Number(q.replace(",", "."))), enCm = v.some((q) => q > 5);
  return v.map((q) => r3(enCm ? q / 100 : q));
}

// ---- Entender el pedido sin IA ----
const EJE = "([a-z]{1,2}|\\d{1,3})(´{1,2}|'{1,2}|\")?(?![a-z0-9])";
// El pedido del ingeniero como cambio, o null si no es inequívoco (entonces lo interpreta el modelo).
export function cambioDelTexto(texto) {
  const t = sinTildes(texto).replace(/\s+/g, " ").trim();
  if (!t || t.length > 200 || /^[¿]?\s*(por que|porque|como|que|cual|cuanto|cuando|donde|explica|puedes|podrias)\b/.test(t)) return null;
  if (/^(quita|deshaz|anula|elimina|revierte)\w* (mi|el|ese|este) (ultimo )?cambio\b/.test(t)) return {accion: "quitar"};
  // La medida nueva: la que no va detrás de «en vez de»; en «de 25x40 a 30x60», la segunda.
  const medida = "\\d+(?:[.,]\\d+)?\\s*(?:cm|m)?\\s*(?:x|×|por)\\s*\\d+(?:[.,]\\d+)?";
  const sinVieja = t.replace(new RegExp(`\\b(en vez de|en lugar de|no de|y no) ${medida}`), "");
  const todas = [...sinVieja.matchAll(new RegExp(medida, "g"))].map((m) => m[0]);
  if (!todas.length || todas.length > 2 || (todas.length === 2 && !new RegExp(`${medida} (a|por|a una de|a uno de) ${medida}`).test(sinVieja))) return null;
  const [b, h] = medidas(todas.at(-1));
  const q = sinVieja.replace(new RegExp(medida, "g"), " ");
  const eje = (m, i) => nombreEje(`${m[i]}${m[i + 1] ?? ""}`);
  if (/\bvigas? de ciment/.test(q) || /\bvc\b/.test(q)) return {elemento: "viga_cimentacion", b, h};
  const par = new RegExp(`(?:ejes?|cruce|en|columna|placa|zapata|de)\\s+${EJE}\\s*(?:/|-|con(?: el)?(?: eje)?|y)\\s*${EJE}`).exec(q);
  const tipo = /\b(ct|pl|c|z)\s?(\d{1,2})\b/.exec(q);
  const deTipo = (re) => (tipo && re.test(tipo[1]) ? `${tipo[1]}${tipo[2]}`.toUpperCase() : null);
  if (/\bzapatas?\b/.test(q) || (tipo?.[1] === "z" && !/\bvigas?\b/.test(q))) {
    const z = deTipo(/^z$/);
    return z ? {elemento: "zapata", b, h, tipo: z} : par ? {elemento: "zapata", b, h, cruces: [`${eje(par, 1)}/${eje(par, 3)}`]} : null;
  }
  if (/\b(columnas?|placas?)\b/.test(q) || (tipo && tipo[1] !== 'z' && !/\b(vigas?|zapatas?|columnetas?|losas?)\b/.test(q))) {
    const c = deTipo(/^(c|ct|pl)$/);
    return c ? {elemento: "columna", b, h, tipo: c} : par ? {elemento: "columna", b, h, cruces: [`${eje(par, 1)}/${eje(par, 3)}`]} : null;
  }
  if (/\bvigas?\b/.test(q)) {
    const e = new RegExp(`\\beje\\s+${EJE}`).exec(q);
    if (!e) return null;
    const entre = new RegExp(`\\bentre\\s+(?:los\\s+)?(?:el\\s+)?(?:ejes?\\s+)?${EJE}\\s+y\\s+(?:el\\s+)?(?:eje\\s+)?${EJE}`).exec(q);
    const planta = /\b(techo|azotea|ultimo (piso|nivel))\b/.test(q) ? "techo" : /\b(entrepiso|1er|primer|segundo|2do|1°|2°)\b/.test(q) ? "entrepiso" : null;
    return {elemento: "viga", b, h, eje: eje(e, 1), ...(entre ? {entre: [eje(entre, 1), eje(entre, 3)]} : {}), ...(planta ? {planta} : {})};
  }
  return null;
}

// ---- Guardar ----
// Con el proyecto (sobrevive a recargar la página) y en la memoria de la sesión.
export function cambiosDe(ctx) {
  const guardados = ctx?.memoria?.cambiosElementos ?? ctx?.datosProyecto?.()?.cambiosElementos;
  return Array.isArray(guardados) ? guardados : [];
}
export function guardarCambios(ctx, lista) {
  ctx.memoria.cambiosElementos = lista;
  try { ctx.guardarDatosProyecto?.({cambiosElementos: lista}); } catch { /* vale para esta sesión */ }
}
export const destino = (c) => JSON.stringify([c.elemento, c.eje ? nombreEje(c.eje) : "", (c.entre ?? []).map(nombreEje).sort(), c.planta ?? "", (c.cruces ?? []).map(claveCruce).sort()]);
// El pedido nuevo reemplaza al anterior sobre lo mismo; en columnas y zapatas, cruce por cruce.
export function agregarCambio(lista, nuevo) {
  const quedan = nuevo.cruces
    ? lista.map((c) => (c.elemento === nuevo.elemento && c.cruces ? {...c, cruces: c.cruces.filter((x) => !nuevo.cruces.some((y) => mismoCruce(x, y)))} : c)).filter((c) => !c.cruces || c.cruces.length)
    : lista.filter((c) => destino(c) !== destino(nuevo));
  return [...quedan, nuevo];
}
export function textoCambio(c) {
  if (c.elemento === "acero_columna") return `acero de la${c.cruces.length > 1 ? "s" : ""} columna${c.cruces.length > 1 ? "s" : ""} ${c.cruces.join(", ")}: ${c.As.toFixed(1)} cm² o más`;
  const s = `${c.b.toFixed(2)}x${c.h.toFixed(2)} m`;
  if (c.elemento === "viga") return `viga del eje ${c.eje}${c.entre ? ` entre ${c.entre.join(" y ")}` : ""}${c.planta ? ` (${c.planta})` : ""} de ${s}`;
  if (c.elemento === "viga_cimentacion") return `vigas de cimentación de ${s}`;
  return `${c.elemento === "zapata" ? "zapata" : "columna"}${c.cruces.length > 1 ? "s" : ""} ${c.cruces.join(", ")} de ${s} (X × Y)`;
}

// ---- Aplicar ----
const caja = (pts) => ({x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y))});
const areaDe = (pts) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;

// Estira el contorno en un eje hasta la medida pedida sin cambiar los espesores: se mueve la cara libre
// (o las dos, si va centrada). ancla: "min" | "max" (cara que no se mueve) | null.
function estirar(pts, k, medida, ancla) {
  const v = pts.map((p) => p[k]), min = Math.min(...v), max = Math.max(...v), d = medida - (max - min);
  const dMin = ancla === "min" ? 0 : ancla === "max" ? -d : -d / 2, dMax = ancla === "max" ? 0 : ancla === "min" ? d : d / 2;
  return pts.map((p) => ({...p, [k]: Math.abs(p[k] - min) < 0.011 ? p[k] + dMin : Math.abs(p[k] - max) < 0.011 ? p[k] + dMax : p[k]}));
}

// Cara que no se mueve: en una L la de su esquina y en una T la de su ala; en las demás, la exterior si
// la columna está en el borde de su bloque (no invade el lindero ni la junta).
function anclas(c, columnas) {
  if (c.forma === "L" || c.forma === "T") {
    const {ang, segura} = orientacionColumna(c);
    if (!segura) return null;
    return c.forma === "L" ? {0: {x: "min", y: "max"}, 90: {x: "min", y: "min"}, 180: {x: "max", y: "min"}, 270: {x: "max", y: "max"}}[ang]
      : {0: {x: "max", y: null}, 90: {x: null, y: "max"}, 180: {x: "min", y: null}, 270: {x: null, y: "min"}}[ang];
  }
  const N = (o) => o.nodo ?? o, n = N(c), propias = columnas.filter((o) => o !== c && (o.bloque ?? 0) === (c.bloque ?? 0));
  const lado = (k, otra) => {
    const linea = propias.filter((o) => Math.abs(N(o)[otra] - n[otra]) < 0.3), antes = linea.some((o) => N(o)[k] < n[k] - 0.05), despues = linea.some((o) => N(o)[k] > n[k] + 0.05);
    return antes === despues ? null : antes ? "max" : "min";
  };
  return {x: lado("x", "y"), y: lado("y", "x")};
}

// Placas y columnas en L o T (las que aportan rigidez al alargarse), con sección que se sabe estirar.
export const esAlargable = (c) => c?.contorno?.length >= 4 && (c.forma === "L" || c.forma === "T" ? orientacionColumna(c).segura : c.clase === "placa" && c.forma === "rectangular");
// Contorno de la columna con otras medidas, sin mover las caras que no deben moverse. null si no se sabe.
export function contornoConMedidas(c, columnas, {b, h}) {
  const a = anclas(c, columnas);
  return a ? estirar(estirar(c.contorno, "x", b, a.x), "y", h, a.y) : null;
}

// Columnas con sus cambios y sus tipos (C1, PL1…) vueltos a numerar. Devuelve las mismas si no hay cambios.
export function columnasConCambios(columnas, cambios) {
  const suyos = cambios.filter((c) => c.elemento === "columna"), aceros = cambios.filter((c) => c.elemento === "acero_columna");
  if (aceros.length) columnas = columnas.map((c) => { const q = c.clase !== "placa" && aceros.findLast((x) => x.cruces.some((y) => mismoCruce(y, c.eje))); return q ? {...c, aceroPedido: q.As} : c; });
  if (!suyos.length) { if (aceros.length) tiposDeColumna(columnas); return columnas; }
  let toco = false;
  // En un mismo cruce puede haber una columna y una placa (la C2 y el núcleo del ascensor en 2/B): la medida pedida es
  // de la más parecida a ella. Aplicarla a las dos dejaba el núcleo de 2.45x3.31 convertido en una columna.
  const lejos = (c, q) => Math.abs(c.b - q.b) + Math.abs(c.h - q.h);
  const esSuya = (c, q) => q.cruces.some((x) => mismoCruce(x, c.eje) && !columnas.some((o) => o !== c && mismoCruce(x, o.eje) && lejos(o, q) < lejos(c, q) - 1e-6));
  const nuevas = columnas.map((c) => {
    const cambio = suyos.findLast((q) => esSuya(c, q));
    if (!cambio || !(c.contorno?.length >= 3)) return c;
    const contorno = contornoConMedidas(c, columnas, cambio);
    if (!contorno) return c;
    toco = true;
    const k = caja(contorno);
    return {...c, contorno, b: r3(cambio.b), h: r3(cambio.h), x: (k.x0 + k.x1) / 2, y: (k.y0 + k.y1) / 2, area: Math.round(areaDe(contorno) * 10000) / 10000};
  });
  if (!toco) return columnas;
  tiposDeColumna(nuevas);
  return areasTributarias(nuevas);
}
export function lecturaConCambios(lectura, cambios) {
  const columnas = columnasConCambios(lectura.columnas ?? [], cambios);
  return columnas === lectura.columnas ? lectura : {...lectura, columnas};
}

// Sección pedida para un tramo de viga, o null. desde/hasta: sus columnas; columnas: las del eje.
export function cambioDeViga(cambios, {eje, desde, hasta, columnas = [], planta = null}) {
  const e = nombreEje(eje), enEje = (c, n) => String(c.eje ?? "").split("/").map(nombreEje).includes(n);
  return cambios.findLast((c) => {
    if (c.elemento !== "viga" || nombreEje(c.eje) !== e) return false;
    if (c.planta && planta && c.planta !== planta) return false;
    if (!c.entre) return true;
    const [p, q] = c.entre.map((n) => columnas.find((o) => enEje(o, e) && enEje(o, nombreEje(n))));
    if (!p || !q) return false;
    const N = (o) => o.nodo ?? o, u = {x: N(q).x - N(p).x, y: N(q).y - N(p).y}, l2 = u.x * u.x + u.y * u.y || 1;
    const t = (o) => ((N(o).x - N(p).x) * u.x + (N(o).y - N(p).y) * u.y) / l2;
    return [desde, hasta].every((o) => t(o) > -0.01 && t(o) < 1.01);
  }) ?? null;
}

// Pone la medida pedida a las zapatas de esos cruces: conserva al ras la cara que ya lo está (lindero o
// junta) y si no, queda centrada en su columna. columnas[i] es la columna de zapatas[i].
export function aplicarAZapatas(zapatas, columnas, cambios) {
  let n = 0;
  zapatas.forEach((z, i) => {
    const c = columnas[i], cambio = cambios.findLast((q) => q.elemento === "zapata" && q.cruces.some((x) => mismoCruce(x, c.eje)));
    if (!cambio) return;
    const k = c.contorno?.length ? caja(c.contorno) : {x0: c.x - c.b / 2, x1: c.x + c.b / 2, y0: c.y - c.h / 2, y1: c.y + c.h / 2};
    for (const [eje, medida, lado] of [["x", cambio.b, "B"], ["y", cambio.h, "L"]]) {
      const a = `${eje}0`, b = `${eje}1`, alRasMin = Math.abs(z[a] - k[a]) < 0.011, alRasMax = Math.abs(z[b] - k[b]) < 0.011, centro = (k[a] + k[b]) / 2;
      [z[a], z[b]] = alRasMin && !alRasMax ? [k[a], k[a] + medida] : alRasMax && !alRasMin ? [k[b] - medida, k[b]] : [centro - medida / 2, centro + medida / 2];
      [z[a], z[b], z[lado]] = [r3(z[a]), r3(z[b]), r3(medida)];
    }
    z.fija = true; n++;
  });
  return n;
}
