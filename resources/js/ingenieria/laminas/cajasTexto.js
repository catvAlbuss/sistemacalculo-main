// Caja que ocupa un texto (TEXT o MTEXT) tal como lo dibuja el visor, y regla "ningún texto
// encima de otro". Es la vista del agente sobre una lámina: con ella se ve qué se encima y
// se corrige achicando la letra, en vez de mirarlo a ojo. La usa el generador de la
// plantilla (detalles del expediente) y sirve para revisar las láminas del agente.
//
// Medida: anchoTexto (calibrada en el visor) con un margen; MTEXT con su ancho de párrafo
// se corta en palabras como lo hace el visor; renglones a 1.667 alturas.

import {anchoTexto} from "./rotulo.js";
import {textoPlano} from "../lectura/lectorPlano.js";
import {L} from "../cad/primitives.js";
import {celdaPara, crearIndice, paresCercanos} from "./indiceEspacial.js";
// (Ciclo a propósito: colocarTextos usa estas cajas; aquí sus dos funciones solo se llaman al dibujar.)
import {cajaComoVisor, segmentoCruzaCaja} from "./colocarTextos.js";

// Rótulos de elementos que SÍ se pueden reubicar (como separarTextos, pero sobre entidades del
// dibujo): mover un nombre de viga o un código a un hueco no lo descoloca. Los textos fijos
// (cotas, nombres de eje, niveles, títulos del cuadro) quedan anclados a su geometría.
// En la lámina terminada los textos ya están en las capas del despacho (estiloLaminas.js): los
// rótulos de vigas, cimiento y zapatas van a "Texto", los códigos y números de corte a ".D1 Texto 01",
// los C1… a "COTAS & TEXTOS", los de losa a "TEXT" y las letras a "Letras". ".D1 Texto" no: también
// la usan los títulos y las celdas de los cuadros, que no se mueven.
const MOVIBLES = new Set([L.TEXTO, L.TEXTO_LOSA, L.LETRAS, L.VIGAS, L.CIMIENTO, L.CODIGOS, L.VIGUETAS, L.COLUMNAS_ID, L.ESTRIBOS, L.VIGAS_CIM, L.PLATEA, L.MUROS_E, L.COBERTURA, L.ZAPATAS,
  "Texto", ".D1 Texto 01", "COTAS & TEXTOS", "TEXT", "Letras"].filter(Boolean));
const r4 = (v) => Math.round(v * 10000) / 10000;
// Dos cajas se tocan con una holgura (margen) alrededor.
const tocan = (a, b, m) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m;
const trasladar = (c, dx, dy) => ({...c, x0: c.x0 + dx, y0: c.y0 + dy, x1: c.x1 + dx, y1: c.y1 + dy});
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Planea reubicar los rótulos de elementos que se enciman con otro texto, al hueco libre más
// cercano (busca perpendicular, a lo largo y en diagonal, a pasos crecientes). No mueve los
// textos fijos; los usa de obstáculo. factorDe(e): ancho de la letra del estilo del texto.
// Si la lista trae también las líneas y polilíneas de la lámina, el hueco se busca libre de ellas, y el
// rótulo que una línea tacha se corre al sitio libre que tenga al lado (sin líneas, todo sigue igual).
// Devuelve {moves:[{entidad, dx, dy}], quedan} sin tocar el dibujo: el que mueve es el llamador.
export function planearSeparacion(entidades, factorDe = () => 1, {movibles = MOVIBLES} = {}) {
  const textos = entidades.map((e) => ({e, caja: cajaTexto(e, factorDe(e)), h: e.height ?? 0.1})).filter((t) => t.caja);
  const esMovible = (t) => movibles.has(String(t.e.layer));
  const colocadas = textos.filter((t) => !esMovible(t)).map((t) => t.caja);
  const moves = [];
  // Mismo criterio que la revisión (seEncima, con los márgenes de cada renglón): si no, la revisión
  // cuenta un par "muy junto" que aquí no se mueve.
  const choca = (a, b, m) => tocan(a, b, m) || seEncima(a, b);
  // Lo colocado, en un índice espacial: antes cada prueba se comparaba con todo (cuadrático).
  const margen = (c) => 0.3 * (c.h ?? 0);
  const indice = crearIndice(celdaPara(textos.map((t) => t.caja)));
  for (const c of colocadas) indice.agregar(c, c, margen(c));
  const inclinados = entidades.map((e) => esquinasInclinado(e, factorDe(e))).filter(Boolean);
  const libre = (caja, holgura) => !indice.cerca(caja, holgura + margen(caja)).some((it) => choca(caja, it.caja, holgura)) && !inclinados.some((q) => pisaInclinado(q, caja));
  const lineas = rejillaDeEntidades(entidades);
  const tachada = (c) => { if (!lineas) return false; const l = cajaLetras(c, -0.05 * c.h); return lineas.en(l).some((q) => segmentoCruzaCaja(q.s, l)); };
  const colocar = (c) => { colocadas.push(c); indice.agregar(c, c, margen(c)); };
  for (const t of textos.filter(esMovible).sort((a, b) => b.h - a.h)) {
    const holgura = t.h * 0.15;
    const encimado = !libre(t.caja, holgura);
    if (!encimado && !tachada(t.caja)) { colocar(t.caja); continue; }
    let elegido = null, conLinea = null;
    const paso = t.h * 0.6;
    // Solo tachado: a lo más 3 letras, para no alejarlo de su elemento.
    for (let k = 1; k <= (encimado ? 14 : 5) && !elegido; k++) for (const [ux, uy] of DIRS) {
      const dx = ux * paso * k, dy = uy * paso * k, prueba = trasladar(t.caja, dx, dy);
      if (!libre(prueba, holgura)) continue;
      if (tachada(prueba)) { conLinea ??= {dx, dy, caja: prueba}; continue; }
      elegido = {dx, dy, caja: prueba};
      break;
    }
    if (encimado) elegido ??= conLinea;
    if (elegido) { moves.push({entidad: t.e, dx: r4(elegido.dx), dy: r4(elegido.dy)}); colocar(elegido.caja); }
    else colocar(t.caja);
  }
  const quedan = paresCercanos(colocadas, margen).filter(([i, j]) => choca(colocadas[i], colocadas[j], 0)).length;
  return {moves, quedan};
}

export const HOLGURA = 1.2;
const PASO = 1.667;

// Renglones de un MTEXT como los corta el visor: por \P y, con ancho de párrafo, en palabras.
export function renglonesMtext(contenido, alto, ancho, factor = 1) {
  const medida = (t) => anchoTexto(t, alto) * HOLGURA * factor;
  const salida = [];
  for (const parte of String(contenido ?? "").split(/\\P/)) {
    const t = textoPlano(parte);
    if (!(ancho > 0) || medida(t) <= ancho) { salida.push(t); continue; }
    let actual = "";
    for (const p of t.split(/\s+/).filter(Boolean)) {
      const prueba = actual ? `${actual} ${p}` : p;
      if (actual && medida(prueba) > ancho) { salida.push(actual); actual = p; } else actual = prueba;
    }
    salida.push(actual);
  }
  return salida.map((t) => ({t, w: medida(t)}));
}

// Caja {x0, y0, x1, y1, h} de una entidad de texto en sus coordenadas, o null (rotada o vacía).
// factor: ancho de la letra del estilo (Arial ×0.82 en las angostas). Visto en el visor real:
// solo los TEXT lo respetan; los MTEXT se dibujan a ancho completo.
export function cajaTexto(e, factor = 1) {
  const caja = cajaSinMargen(e, factor);
  if (!caja) return null;
  const crudo = String(e.textString ?? e.contents ?? "");
  const t = textoPlano(crudo);
  // Lo que la letra ocupa fuera de su altura: acentos arriba; colas (g, j, p, q, y, coma,
  // paréntesis) y subrayado abajo. Un renglón solo de mayúsculas sin acentos no sobresale.
  caja.ma = /[ÁÉÍÓÚÑÜáéíóúñü´`^~¨]/.test(t) ? 0.25 : 0.05;
  caja.mb = /[gjpqy,;()_\[\]{}@$|Ç]/.test(t) || /%%U|\\L/i.test(crudo) ? 0.25 : 0.05;
  // A 90° lo que sobresale de la letra va a lo ancho: se suma a la caja y arriba/abajo no lleva margen extra.
  if (caja.girado) { const m = caja.h * 0.25; caja.x0 -= m; caja.x1 += m; caja.ma = 0; caja.mb = 0; }
  return caja;
}

// Textos a 90° (rótulos de vigas y canaletas a lo largo de un eje vertical): su caja es la del texto sin
// girar, girada alrededor de su punto. Antes no se medían y la revisión no veía sus encimados (en un
// módulo chico, 111 de 685 textos). Los inclinados siguen sin medirse: su caja alineada a los ejes
// ocuparía mucho más que el texto y daría encimados falsos.
function cajaSinMargen(e, factor) {
  const giro = e.rotation ?? 0;
  if (Math.abs(giro) <= 1e-3) return cajaDerecha(e, factor);
  const cuartos = Math.round(giro / (Math.PI / 2));
  if (Math.abs(giro - cuartos * (Math.PI / 2)) > 0.035) return null;
  const derecha = cajaDerecha({dxfTypeName: e.dxfTypeName, textString: e.textString, contents: e.contents, height: e.height, width: e.width, widthFactor: e.widthFactor,
    attachmentPoint: e.attachmentPoint, horizontalMode: e.horizontalMode, verticalMode: e.verticalMode, alignmentPoint: e.alignmentPoint, position: e.position, location: e.location}, factor);
  if (!derecha) return null;
  const tipo = String(e.dxfTypeName ?? "").toUpperCase();
  const alineado = (e.horizontalMode ?? 0) !== 0 || (e.verticalMode ?? 0) !== 0;
  const p = tipo === "MTEXT" ? (e.location ?? e.position) : alineado && e.alignmentPoint ? e.alignmentPoint : (e.position ?? e.location);
  const c = Math.round(Math.cos(cuartos * Math.PI / 2)), sn = Math.round(Math.sin(cuartos * Math.PI / 2));
  const pts = [[derecha.x0, derecha.y0], [derecha.x1, derecha.y1]].map(([x, y]) => [p.x + (x - p.x) * c - (y - p.y) * sn, p.y + (x - p.x) * sn + (y - p.y) * c]);
  return {x0: Math.min(pts[0][0], pts[1][0]), y0: Math.min(pts[0][1], pts[1][1]), x1: Math.max(pts[0][0], pts[1][0]), y1: Math.max(pts[0][1], pts[1][1]), h: derecha.h, girado: cuartos % 2 !== 0};
}

// Texto inclinado (las notas de un pórtico a dos aguas): sus cuatro esquinas, o null si está derecho o a 90°.
// Es un obstáculo para los textos derechos, que antes se corrían encima de él.
export function esquinasInclinado(e, factor = 1) {
  const r = e?.rotation ?? 0;
  if (!e || Math.abs(Math.sin(2 * r)) < 0.08) return null;
  const c = cajaDerecha({dxfTypeName: e.dxfTypeName, textString: e.textString, contents: e.contents, height: e.height, width: e.width, widthFactor: e.widthFactor,
    attachmentPoint: e.attachmentPoint, horizontalMode: e.horizontalMode, verticalMode: e.verticalMode, alignmentPoint: e.alignmentPoint, position: e.position, location: e.location}, factor);
  if (!c) return null;
  const {x, y} = String(e.dxfTypeName ?? "").toUpperCase() === "MTEXT" ? (e.location ?? e.position) : ((e.horizontalMode || e.verticalMode) && e.alignmentPoint) || (e.position ?? e.location);
  return [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]].map(([a, b]) => [x + (a - x) * Math.cos(r) - (b - y) * Math.sin(r), y + (a - x) * Math.sin(r) + (b - y) * Math.cos(r)]);
}
// ¿Se pisan el inclinado y una caja derecha? (ejes separadores; un roce menor a una décima de letra no cuenta)
export function pisaInclinado(q, c) {
  const k = [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]], aire = 0.1 * (c.h ?? 0);
  return [q, k].every((r) => [0, 1].every((i) => {
    const d = [r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]], l = Math.hypot(...d) || 1, a = q.map((v) => (v[0] * d[0] + v[1] * d[1]) / l), b = k.map((v) => (v[0] * d[0] + v[1] * d[1]) / l);
    return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) > aire;
  }));
}

function cajaDerecha(e, factor) {
  const tipo = String(e.dxfTypeName ?? "").toUpperCase();
  if (tipo !== "MTEXT" && tipo !== "TEXT") return null;
  const h = e.height > 0 ? e.height : 0;
  if (!h) return null;
  if (tipo === "MTEXT") {
    // Factor de ancho propio del texto ("{\W0.82;CUADRO DE VIGUETAS}"): el visor lo aplica.
    const propio = Number(String(e.contents ?? "").match(/\\W([\d.]+);/)?.[1]);
    const lineas = renglonesMtext(e.contents, h, e.width, propio > 0 ? propio : 1);
    if (!lineas.some((l) => l.t)) return null;
    const w = Math.max(...lineas.map((l) => l.w));
    const alto = h + (lineas.length - 1) * PASO * h;
    const p = e.location ?? e.position;
    const att = e.attachmentPoint || 1, col = (att - 1) % 3, fila = Math.ceil(att / 3);
    // Con ancho de párrafo, la alineación es dentro de esa caja; sin él, respecto del punto.
    const base = e.width > 0 ? e.width : w;
    const x0 = p.x - (col === 0 ? 0 : col === 1 ? base / 2 : base) + (col === 1 ? (base - w) / 2 : col === 2 ? base - w : 0);
    const y1 = fila === 1 ? p.y : fila === 2 ? p.y + alto / 2 : p.y + alto;
    return {x0, y0: y1 - alto, x1: x0 + w, y1, h};
  }
  const t = textoPlano(e.textString ?? e.contents);
  if (!t) return null;
  const w = anchoTexto(t, h) * HOLGURA * factor * (e.widthFactor > 0 ? e.widthFactor : 1);
  const alineado = (e.horizontalMode ?? 0) !== 0 || (e.verticalMode ?? 0) !== 0;
  const p = alineado && e.alignmentPoint ? e.alignmentPoint : (e.position ?? e.location);
  const hm = e.horizontalMode ?? 0, vm = e.verticalMode ?? 0;
  const x0 = hm === 2 ? p.x - w : hm === 0 ? p.x : p.x - w / 2;
  const y0 = vm === 3 ? p.y - h : vm === 2 ? p.y - h / 2 : vm === 1 ? p.y : p.y - 0.2 * h;
  return {x0, y0, x1: x0 + w, y1: y0 + (vm === 0 ? 1.2 * h : h), h, ...(vm === 0 ? {pie: 0.2 * h} : {})}; // pie: sitio de las colas, ya dentro de la caja
}

// Se encima si comparten más que un roce (fracción del área del más chico). Las letras
// ocupan algo más que su altura (colas de g, y, p; acentos; subrayado): la caja suma un 25 %
// de su altura de letra del lado donde sobresale (5 % si no: un título en mayúsculas sin
// acentos), así dos renglones que se tocan cuentan como encimados. A lo
// ancho, un roce menor a 0.2 alturas de letra no cuenta (un rótulo "a.-" pegado a su nota).
// Dos renglones que se tocan (menos de un sexto de letra entre uno y otro, a lo largo de una letra o más)
// también se leen encimados, aunque compartan poca área: «Ø3/4"@15cm» pegado sobre «SUPERIOR».
export function seEncima(a, b, minimo = 0.08) {
  const h0 = a.h ?? 0, h1 = b.h ?? 0, hm = Math.min(h0, h1);
  if (hm > 0 && !a.girado && !b.girado && Math.max(a.y0 + (a.pie ?? 0), b.y0 + (b.pie ?? 0)) - Math.min(a.y1, b.y1) < 0.16 * hm && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > hm) return true;
  a = {...a, y0: a.y0 - h0 * (a.mb ?? 0.25), y1: a.y1 + h0 * (a.ma ?? 0.25)};
  b = {...b, y0: b.y0 - h1 * (b.mb ?? 0.25), y1: b.y1 + h1 * (b.ma ?? 0.25)};
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0.2 * Math.min(a.h ?? 0, b.h ?? 0) || h <= 0) return false;
  const menor = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
  return menor > 0 && (w * h) / menor > minimo;
}

// Texto en n renglones parejos, cortado en palabras (MTEXT: \P).
export function enRenglones(texto, n) {
  const palabras = String(texto).split(/\s+/).filter(Boolean);
  if (n <= 1 || palabras.length < 2) return palabras.join(" ");
  const meta = palabras.join(" ").length / n, salida = [];
  let actual = "";
  for (const p of palabras) {
    if (actual && actual.length + 1 + p.length > meta * 1.15 && salida.length < n - 1) { salida.push(actual); actual = p; } else actual = actual ? `${actual} ${p}` : p;
  }
  salida.push(actual);
  return salida.join("\\P");
}

// Notas largas en un renglón que pisan a otro texto: en el DWG del ingeniero son MTEXT con ancho de
// párrafo (saltan de línea) y copiadas quedan en una línea (los rótulos "MURO DE LADRILLO King Kong
// APAREJO DE SOGA" de un detalle de tabiquería, a 0.4 m entre sí). Antes de achicar la letra, la que
// choca se parte en los renglones justos (2 a 4) para quedar libre, como la tenía el ingeniero.
// Solo MTEXT sin formato, sin saltos ni ancho de párrafo y de 3 palabras o más. Devuelve los partidos.
// entidades: las que tienen caja (desencimarTextos ya las filtró).
function partirEncimados(entidades, factorDe) {
  const partidos = [];
  const simple = (e) => String(e.dxfTypeName ?? "").toUpperCase() === "MTEXT" && !(e.width > 0)
    && !/\\[A-Za-z]|[{}]/.test(String(e.contents ?? "")) && String(e.contents ?? "").trim().split(/\s+/).length >= 3;
  const cajas = entidades.map((e) => cajaTexto(e, factorDe(e)));
  const margen = (c) => 0.3 * (c.h ?? 0);
  const vecinos = new Map();
  for (const [i, j] of paresCercanos(cajas, margen)) {
    if (!cajas[i] || !cajas[j] || !seEncima(cajas[i], cajas[j])) continue;
    (vecinos.get(i) ?? vecinos.set(i, new Set()).get(i)).add(j);
    (vecinos.get(j) ?? vecinos.set(j, new Set()).get(j)).add(i);
  }
  // Con cuántos textos choca: contra todos (partida crece hacia arriba o abajo y puede caer sobre otro).
  const choques = (i, c) => cajas.reduce((n, o, j) => n + (j !== i && o && seEncima(c, o) ? 1 : 0), 0);
  // Los más largos primero: partir uno suele liberar también a su vecino.
  for (const i of [...vecinos.keys()].sort((a, b) => String(entidades[b].contents).length - String(entidades[a].contents).length)) {
    const e = entidades[i];
    if (!simple(e)) continue;
    const original = e.contents;
    let mejor = {n: 1, choques: choques(i, cajas[i])};
    for (let n = 2; n <= 4 && mejor.choques > 0; n++) {
      e.contents = enRenglones(original, n);
      const c = cajaTexto(e, factorDe(e)), k = c ? choques(i, c) : Infinity;
      if (k < mejor.choques) mejor = {n, choques: k};
    }
    e.contents = mejor.n > 1 ? enRenglones(original, mejor.n) : original;
    if (mejor.n === 1) continue;
    cajas[i] = cajaTexto(e, factorDe(e));
    partidos.push(e);
  }
  return partidos;
}

// Achica de a poco (hasta el 70 % de su tamaño) los textos que se enciman, hasta separarlos.
// entidades: TEXT/MTEXT de un mismo espacio (un bloque o el modelo). factorDe(e): ancho de su
// estilo. Devuelve cuántos textos se achicaron y cuántos pares quedaron encimados.
export function desencimarTextos(entidades, factorDe = () => 1, {minimo = 0.7, paso = 0.94} = {}) {
  const textos = entidades.map((e) => ({e, h0: e.height})).filter(({e}) => cajaTexto(e, factorDe(e)));
  const achicados = new Set();
  // Nunca por debajo de la letra más chica que ya había: es la mínima impresa de la lámina (laminasPlantilla).
  const piso = Math.min(...textos.map((t) => t.h0));
  // Pares candidatos por índice espacial (antes, todos contra todos en cada vuelta: minutos en un plano grande).
  // Se recorren en el mismo orden (i, luego j) que antes, así el resultado es idéntico.
  const margen = (c) => 0.3 * (c.h ?? 0);
  for (const e of partirEncimados(textos.map((t) => t.e), factorDe)) achicados.add(e);
  for (let vuelta = 0; vuelta < 12; vuelta++) {
    const cajas = textos.map(({e}) => cajaTexto(e, factorDe(e)));
    let cambio = false;
    for (const [i, j] of paresCercanos(cajas, margen).sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
      if (!cajas[i] || !cajas[j] || !seEncima(cajas[i], cajas[j])) continue;
      for (const k of [i, j]) {
        const t = textos[k];
        if (t.e.height > Math.max(t.h0 * minimo, piso) * 1.0001) { t.e.height = Math.max(t.e.height * paso, piso); achicados.add(t.e); cambio = true; }
      }
    }
    if (!cambio) break;
  }
  const finales = textos.map(({e}) => cajaTexto(e, factorDe(e)));
  const quedan = paresCercanos(finales, margen).filter(([i, j]) => seEncima(finales[i], finales[j])).length;
  return {achicados: achicados.size, quedan};
}

// Texto con un hueco de espacios para un símbolo dibujado aparte ("1 □ 1/4\" Ø: 1@0.05…",
// el □ es la polilínea del estribo). El ancho de los espacios cambia con la fuente: en el
// visor el hueco no coincide con el símbolo y este cae sobre el texto. Devuelve las dos
// partes y la caja del símbolo para anclarlas a sus lados, o null.
// texto: MTEXT de un renglón sin rotar; entidades: las del mismo bloque.
const TIPOS_TEXTO = /^(MTEXT|TEXT|ATTRIB|ATTDEF|DIMENSION|HATCH|MULTILEADER|LEADER)$/;
export function huecoDeSimbolo(texto, entidades) {
  if (String(texto.dxfTypeName ?? "").toUpperCase() !== "MTEXT") return null;
  const contenido = String(texto.contents ?? "");
  if (/\\[A-Za-z]|[{}]/.test(contenido)) return null;
  const m = contenido.match(/^(\s*\S.*?)\s{3,}(\S.*)$/);
  if (!m) return null;
  const caja = cajaTexto(texto);
  if (!caja) return null;
  const h = caja.h;
  let s = null;
  for (const e of entidades) {
    if (e === texto || TIPOS_TEXTO.test(String(e.dxfTypeName ?? "").toUpperCase())) continue;
    let b;
    try { b = e.geometricExtents; } catch { continue; }
    if (!b || !Number.isFinite(b.min?.x)) continue;
    const w = b.max.x - b.min.x, alto = b.max.y - b.min.y;
    if (w > 1.5 * h || alto > 1.5 * h || Math.max(w, alto) < 0.2 * h) continue;
    const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2;
    if (cx < caja.x0 || cx > caja.x1 || cy < caja.y0 - 0.25 * h || cy > caja.y1 + 0.25 * h) continue;
    s = s ? {x0: Math.min(s.x0, b.min.x), y0: Math.min(s.y0, b.min.y), x1: Math.max(s.x1, b.max.x), y1: Math.max(s.y1, b.max.y)}
      : {x0: b.min.x, y0: b.min.y, x1: b.max.x, y1: b.max.y};
  }
  if (!s || s.x1 - s.x0 > 2 * h) return null;
  return {izquierda: m[1], derecha: m[2], simbolo: s, separacion: 0.25 * h};
}

// Renglón que sigue a otro texto en la misma línea y se corrió con espacios iniciales
// ("caso con dosificación 1:12 + 30 " y luego "              %P. G. evitandose"): en el
// visor los espacios miden otro ancho y los dos textos se pisan. Devuelve el texto sin los
// espacios, el vecino y la x donde empezaría después de él, o null. Lo seguro es unirlo al
// vecino (un solo renglón se ve bien con cualquier fuente): la x es solo para cuando no se
// puede (otro estilo o tipo); visto en el visor real, con la fuente BIL el vecino se dibuja
// más ancho que su caja medida y el renglón movido igual lo pisaba.
export function sangriaConEspacios(texto, entidades, factorDe = () => 1) {
  const tipo = String(texto.dxfTypeName ?? "").toUpperCase();
  const crudo = String(tipo === "TEXT" ? texto.textString ?? "" : texto.contents ?? "");
  const m = crudo.match(/^( {3,})(\S.*)$/s);
  if (!m || /\\P/.test(crudo)) return null;
  if (tipo === "TEXT" && ((texto.horizontalMode ?? 0) !== 0 || (texto.verticalMode ?? 0) !== 0)) return null;
  if (tipo === "MTEXT" && ((texto.attachmentPoint || 1) - 1) % 3 !== 0) return null;
  const c = cajaTexto(texto, factorDe(texto));
  if (!c) return null;
  let vecino = null, entidadVecina = null;
  for (const e of entidades) {
    if (e === texto) continue;
    const b = cajaTexto(e, factorDe(e));
    if (!b || Math.abs(b.y0 - c.y0) > 0.3 * c.h || Math.abs(b.h - c.h) > 0.3 * c.h) continue;
    if (b.x0 > c.x0 + 1e-9 || b.x1 <= c.x0) continue; // empieza antes y llega hasta el renglón
    if (!vecino || b.x1 > vecino.x1) { vecino = b; entidadVecina = e; }
  }
  if (!vecino) return null;
  return {contenido: m[2], vecino: entidadVecina, x: vecino.x1 + 0.3 * c.h};
}

// Bordes verticales (líneas y tramos de polilínea) de un bloque: [x, y0, y1].
function bordesVerticales(entidades) {
  const bordes = [];
  const tramo = (a, b) => { if (a && b && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) > 1e-9) bordes.push([a.x, Math.min(a.y, b.y), Math.max(a.y, b.y)]); };
  for (const e of entidades) {
    const tipo = String(e.dxfTypeName ?? "").toUpperCase();
    if (tipo === "LINE") tramo(e.startPoint, e.endPoint);
    else if (/POLYLINE/.test(tipo) && Number.isInteger(e.numberOfVertices)) {
      const leer = e.getPoint3dAt ?? e.getPointAt;
      if (!leer) continue;
      const pts = Array.from({length: e.numberOfVertices}, (_, i) => leer.call(e, i));
      for (let i = 0; i + 1 < pts.length; i++) tramo(pts[i], pts[i + 1]);
      if (e.closed && pts.length > 2) tramo(pts.at(-1), pts[0]);
    }
  }
  return bordes;
}

// Texto que cruza el borde de su casilla (una línea vertical lo atraviesa: "f´c= 210kg/cm2"
// saliendo de la casilla de VIGA BORDE). Devuelve la escala (0.7–1) para que quepa sin
// mover su anclaje, o null si ya cabe o haría falta achicarlo demasiado.
export function escalaParaCasilla(texto, entidades, factor = 1, {minimo = 0.7, bordes} = {}) {
  const caja = cajaTexto(texto, factor);
  if (!caja) return null;
  const tipo = String(texto.dxfTypeName ?? "").toUpperCase();
  if (tipo === "MTEXT" && /\\P/.test(String(texto.contents ?? ""))) return null;
  // Anclaje: 0 izquierda, 1 centro, 2 derecha.
  const col = tipo === "MTEXT" ? ((texto.attachmentPoint || 1) - 1) % 3
    : (texto.horizontalMode ?? 0) === 0 ? 0 : (texto.horizontalMode ?? 0) === 2 ? 2 : 1;
  // Visto en el visor real: los TEXT se dibujan aun algo más anchos que su caja con holgura
  // ("f´c= 210kg/cm2" seguía rozando el borde: +5 % y 0.4 h de aire); los MTEXT, más angostos
  // (con la holgura entera, títulos que caben se achicaban): a ellos, un 12 % de margen.
  const ancho = tipo === "TEXT" ? (caja.x1 - caja.x0) * 1.05 : ((caja.x1 - caja.x0) / HOLGURA) * 1.12;
  const x0 = col === 0 ? caja.x0 : col === 2 ? caja.x1 - ancho : (caja.x0 + caja.x1 - ancho) / 2;
  const c = {...caja, x0, x1: x0 + ancho};
  const medio = (c.y0 + c.y1) / 2, w = c.x1 - c.x0, cx = (c.x0 + c.x1) / 2, holgura = (tipo === "TEXT" ? 0.4 : 0.15) * c.h;
  let izq = -Infinity, der = Infinity;
  for (const [x, y0, y1] of bordes ?? bordesVerticales(entidades)) {
    if (x <= c.x0 || x >= c.x1 || y0 > medio || y1 < medio) continue;
    if (x >= cx) der = Math.min(der, x - holgura);
    else izq = Math.max(izq, x + holgura);
  }
  if (der === Infinity && izq === -Infinity) return null;
  let s = 1;
  if (col === 0) { if (izq > c.x0) return null; s = (der - c.x0) / w; }
  else if (col === 2) { if (der < c.x1) return null; s = (c.x1 - izq) / w; }
  else s = Math.min((der - cx) * 2 / w, (cx - izq) * 2 / w);
  if (!(s < 1) || s < minimo) return null;
  return s;
}

// ---- Textos tachados por líneas -------------------------------------------------------------------
// Las reglas de arriba separan texto de texto; aquí, texto de línea: «Cimiento corrido» montado en el
// borde de su cimiento, «C1» sobre los estribos, «NFP» cruzado por la cara de la columna. Trabaja sobre
// las primitivas de la lámina ya compuesta, justo antes de dibujarla, como lo haría el dibujante:
//  1. corre el texto lo justo a un sitio libre de líneas, textos y rellenos, sin saltar por encima de
//     ninguna línea que no lo cruzara ya (así no cambia de paño, de casilla ni de elemento);
//  2. si no hay sitio, interrumpe la línea bajo el texto, solo donde un hueco no se confunde con otra cosa:
//     las series de trazos iguales (estribos, malla) y las líneas de extensión de una cota, que se siguen
//     viendo a los lados. Nunca un contorno de columna, muro o viga, una barra longitudinal, un eje ni un cuadro;
//  3. si no, lo parte en dos o tres renglones y prueba otra vez;
//  4. si tampoco se puede, lo aleja hasta 7 letras con una directriz corta que vuelve a su lugar;
//  5. el nombre de una viga puede irse más lejos a lo largo o a lo alto de su paño (bajo la ventana, junto a la
//     solera), entero o en dos renglones;
//  6. y al final se abre lo que haya detrás, como la máscara de fondo de AutoCAD: también un contorno o una barra,
//     pero donde menos se corte y con la línea a la vista a los dos lados. Un cuadro o el marco, nunca;
//  7. si ni así, lo deja y lo cuenta en `quedan`. Nunca borra un texto ni achica su letra.
const SIN_TACHAR = {eje: /EJES?\b|AXIS/i, cuadro: /CUADRO/i, marco: /^E-LAMINA$/i,
  // Capas que no se interrumpen nunca: barras longitudinales (cortadas parecerían de otro largo) y contornos.
  entera: /LONG|COLUMNA|PLACA|MURO|VIGA|ZAPATA|CIMIENTO|CONCRETO/i};
// Número de una medida: va junto a su línea de cota y casi no se mueve.
const ES_MEDIDA = /^[-+]?\d*[.,]\d+$/;
// Código de un elemento: C1, PL2, CT1, PA, pb.
const ES_CODIGO = /^(?:C|PL|CT)-?\d+$|^P[A-Z]$/i;
const ES_CODIGO_Z = /^Z-?\d+$/;
// Distancia de un punto a una caja, y los contornos chicos (columna, placa, columneta, zapata) de unos tramos.
const aCaja = ([x, y], c) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.y0 - y, 0, y - c.y1));
function elementosDe(tramos) {
  const r = [];
  for (const q of new Set(tramos.map((t) => t.p))) {
    if (!(q.closed || q.type === "hatch") || !(q.points?.length > 2)) continue;
    const X = q.points.map((v) => v[0]), Y = q.points.map((v) => v[1]), c = {x0: Math.min(...X), y0: Math.min(...Y), x1: Math.max(...X), y1: Math.max(...Y), capa: q.layer};
    const w = c.x1 - c.x0, a = c.y1 - c.y0;
    if (Math.max(w, a) < 4 && Math.min(w, a) > 0.08) r.push(c);
  }
  return r;
}
// El texto con su renglón más largo partido en dos (por el « · » o entre palabras), o null si no se debe.
function partirRenglon(valor) {
  const r = String(valor).split("\\P");
  if (/[{}]|\\[A-OQ-Za-z]/.test(valor) || r.length > 4) return null;
  const i = r.reduce((m, x, k) => (x.length > r[m].length ? k : m), 0), partes = r[i].split(" · ");
  if (partes.length > 1) r.splice(i, 1, partes[0], partes.slice(1).join(" · "));
  else {
    if (r[i].length < 16 || /^V[-(C ]/.test(r[i])) return null;
    // Por el espacio que deja más corto el renglón más largo («LOSA ALIGERADA / E=20CM»).
    const w = r[i].split(" "), dos = w.slice(1).map((_, k) => [w.slice(0, k + 1).join(" "), w.slice(k + 1).join(" ")]).sort((a, b) => Math.max(...a.map((x) => x.length)) - Math.max(...b.map((x) => x.length)))[0];
    if (!dos) return null;
    r.splice(i, 1, ...dos);
  }
  return r.join("\\P");
}

// Lo que ocupan las letras: la caja medida sin su holgura (a lo ancho) ni sus márgenes de acentos.
// La Arial que imprime AutoCAD sale un 9 % más ancha que anchoTexto (medido en los rótulos de los pórticos).
const LETRA_REAL = 1.1;
function cajaLetras(c, aire = 0) {
  const lado = (0.5 * (1 - LETRA_REAL / HOLGURA)) * (c.girado ? c.y1 - c.y0 : c.x1 - c.x0);
  // A 90° la caja trae 0.25 h de más a cada lado de la letra (cajaTexto).
  const m = c.girado ? 0.25 * c.h : 0;
  return c.girado ? {x0: c.x0 + m - aire, x1: c.x1 - m + aire, y0: c.y0 + lado - aire, y1: c.y1 - lado + aire}
    : {x0: c.x0 + lado - aire, x1: c.x1 - lado + aire, y0: c.y0 - aire, y1: c.y1 + aire};
}
const tramosDe = (p) => {
  if (p.type === "line") return [[p.a, p.b]];
  if (p.type === "circle" || p.type === "arc") {
    const a0 = p.type === "arc" ? p.a0 : 0, a1 = p.type === "arc" ? (p.a1 < p.a0 ? p.a1 + 2 * Math.PI : p.a1) : 2 * Math.PI;
    const n = p.r < 0.03 ? 6 : 24, q = Array.from({length: n + 1}, (_, i) => [p.c[0] + p.r * Math.cos(a0 + ((a1 - a0) * i) / n), p.c[1] + p.r * Math.sin(a0 + ((a1 - a0) * i) / n)]);
    return q.slice(1).map((b, i) => [q[i], b]);
  }
  const q = p.points ?? [], r = q.slice(1).map((b, i) => [q[i], b]);
  if ((p.closed || p.type === "hatch") && q.length > 2) r.push([q.at(-1), q[0]]);
  return r;
};
// Rejilla de tramos: cada uno solo en las celdas por donde pasa (un borde largo en diagonal no llena
// su rectángulo). Consultar una caja cuesta lo que hay cerca de ella, no la lámina entera.
function rejillaTramos(celda) {
  const g = new Map();
  let consulta = 0;
  return {
    poner(t) {
      const [a, b] = t.s, n = Math.max(1, Math.ceil((2 * Math.hypot(b[0] - a[0], b[1] - a[1])) / celda));
      if (!(n < 20000)) return;
      let previa = null;
      for (let j = 0; j <= n; j++) {
        const x = Math.floor((a[0] + ((b[0] - a[0]) * j) / n) / celda), y = Math.floor((a[1] + ((b[1] - a[1]) * j) / n) / celda);
        if (previa && previa[0] === x && previa[1] === y) continue;
        // Al pasar de una celda a la que está en diagonal, la línea pisa también una de las otras dos.
        const celdas = previa && previa[0] !== x && previa[1] !== y ? [[previa[0], y], [x, previa[1]], [x, y]] : [[x, y]];
        for (const [i, k] of celdas) { const c = `${i},${k}`; (g.get(c) ?? g.set(c, []).get(c)).push(t); }
        previa = [x, y];
      }
    },
    en(c) {
      const r = [];
      consulta++;
      for (let x = Math.floor(c.x0 / celda) ; x <= Math.floor(c.x1 / celda); x++) for (let y = Math.floor(c.y0 / celda); y <= Math.floor(c.y1 / celda); y++) {
        for (const t of g.get(`${x},${y}`) ?? []) if (!t.muerto && t.visto !== consulta) { t.visto = consulta; r.push(t); }
      }
      return r;
    },
  };
}
// Las líneas y polilíneas de una lista de entidades del dibujo (sin los ejes), en la rejilla; null si no hay.
function rejillaDeEntidades(entidades) {
  let g = null;
  const poner = (a, b) => { if (a && b) (g ??= rejillaTramos(0.5)).poner({s: [[a.x, a.y], [b.x, b.y]]}); };
  for (const e of entidades) {
    const tipo = String(e.dxfTypeName ?? "").toUpperCase();
    if (SIN_TACHAR.eje.test(String(e.layer ?? ""))) continue;
    if (tipo === "LINE") poner(e.startPoint, e.endPoint);
    else if (/POLYLINE/.test(tipo) && Number.isInteger(e.numberOfVertices)) {
      const leer = e.getPoint3dAt ?? e.getPointAt;
      if (!leer) continue;
      const pts = Array.from({length: e.numberOfVertices}, (_, i) => leer.call(e, i));
      for (let i = 0; i + 1 < pts.length; i++) poner(pts[i], pts[i + 1]);
      if (e.closed && pts.length > 2) poner(pts.at(-1), pts[0]);
    }
  }
  return g;
}
// Luz entre dos cajas (negativa si se pisan).
const separados = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
const seCortan = ([a, b], [c, d]) => {
  const lado = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
};
const adentro = (x, y, q) => {
  let si = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) si = !si;
  return si;
};
// Parte del tramo a–b que cae dentro de la caja, en fracción de su largo [t0, t1], o null.
function dentroDeCaja([a, b], c) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a[0] - c.x0], [dx, c.x1 - a[0]], [-dy, a[1] - c.y0], [dy, c.y1 - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t0 < t1 ? [t0, t1] : null;
}
// Una línea o polilínea sin la parte que cae en la caja: los trozos que quedan (abiertos), con su estilo.
function interrumpir(p, caja) {
  const r5 = (v) => Math.round(v * 1e5) / 1e5, trozos = [];
  let actual = null;
  for (const [a, b] of tramosDe(p)) {
    const d = dentroDeCaja([a, b], caja), en = (t) => [r5(a[0] + (b[0] - a[0]) * t), r5(a[1] + (b[1] - a[1]) * t)];
    const seguir = (desde, hasta) => { if (actual) actual.push(hasta); else trozos.push(actual = [desde, hasta]); };
    if (!d) { seguir(a, b); continue; }
    if (d[0] > 1e-6) seguir(a, en(d[0]));
    actual = null;
    if (d[1] < 1 - 1e-6) seguir(en(d[1]), b);
  }
  // Contorno cerrado: el último trozo sigue en el primero.
  if (p.closed && trozos.length > 1 && trozos.at(-1).at(-1).every((v, i) => v === p.points[0][i]) && trozos[0][0].every((v, i) => v === p.points[0][i])) trozos[0] = [...trozos.pop(), ...trozos[0].slice(1)];
  return trozos.map((q) => (p.type === "line" ? {...p, a: q[0], b: q[1]} : {...p, points: q, closed: false}));
}
const largoDe = (p) => tramosDe(p).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

// Los achurados sin el sitio de esas cajas: cada uno partido en piezas alrededor (igual que el alzado del pórtico).
function abrirAchurado(primitivas, cajas) {
  if (!cajas.length) return primitivas;
  const area = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  // La parte del polígono donde f ≥ 0.
  const parte = (P, f) => P.flatMap((a, i) => {
    const b = P[(i + 1) % P.length], da = f(a), db = f(b), t = da / (da - db);
    return [...(da >= 0 ? [a] : []), ...((da >= 0) !== (db >= 0) ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]] : [])];
  });
  return primitivas.flatMap((p) => {
    if (p?.type !== "hatch" || p.solido || !(p.points?.length > 2)) return [p];
    // Coordenadas respecto de su primer punto: las láminas van a decenas de miles de metros del origen.
    const [ox, oy] = p.points[0], X = p.points.map((q) => q[0]), Y = p.points.map((q) => q[1]);
    const suyas = cajas.filter((c) => c.x0 < Math.max(...X) && c.x1 > Math.min(...X) && c.y0 < Math.max(...Y) && c.y1 > Math.min(...Y));
    let piezas = [p.points.map(([x, y]) => [x - ox, y - oy])], abierto = false;
    for (const c of suyas) piezas = piezas.flatMap((P) => {
      const lados = [(q) => q[1] - (c.y0 - oy), (q) => c.y1 - oy - q[1], (q) => q[0] - (c.x0 - ox), (q) => c.x1 - ox - q[0]];
      if (area(lados.reduce((Q, f) => (Q.length ? parte(Q, f) : Q), P)) < 1e-5) return [P];
      abierto = true;
      const fuera = [];
      let dentro = P;
      for (const f of lados) { fuera.push(parte(dentro, (q) => -f(q))); dentro = parte(dentro, f); }
      return fuera.filter((Q) => Q.length > 2 && area(Q) > 5e-4);
    });
    return abierto ? piezas.map((P) => ({...p, points: P.map(([x, y]) => [x + ox, y + oy])})) : [p];
  });
}

// primitivas: las de las láminas ya compuestas. No toca las dadas: devuelve otra lista.
// Devuelve {primitivas, tachados, movidos, interrumpidas (textos), directrices, partidos, quedan}.
export function destacharTextos(primitivas) {
  const out = primitivas.map((p) => (p?.type === "text" ? {...p} : p));
  const textos = [];
  const clase = (v) => String(v).replace(/[\d.]+/g, "#").toUpperCase();
  for (const p of out) { const caja = cajaComoVisor(p); if (caja) textos.push({p, caja, origen: [(caja.x0 + caja.x1) / 2, (caja.y0 + caja.y1) / 2], clase: clase(p.value)}); }
  // Los inclinados no se mueven, pero ningún texto puede correrse encima de ellos.
  const inclinados = out.filter((p) => p?.type === "text" && p.rot && p.h > 0).map((p) => esquinasInclinado({dxfTypeName: "MTEXT", contents: p.value, height: p.h, width: 0, location: {x: p.at[0], y: p.at[1]}, attachmentPoint: p.ancla ?? (p.align === "izq" ? 7 : 5), rotation: (p.rot * Math.PI) / 180})).filter(Boolean);
  const resumen = {tachados: 0, movidos: 0, interrumpidas: 0, directrices: 0, quedan: 0, partidos: 0};
  if (!textos.length) return {primitivas: out, ...resumen};
  const lineas = rejillaTramos(0.5), indice = crearIndice(celdaPara(textos.map((t) => t.caja))), margen = (c) => 0.3 * (c.h ?? 0);
  for (const t of textos) indice.agregar(t.caja, t, margen(t.caja));
  const tramosPuestos = new Map(); // primitiva → sus tramos en la rejilla
  const ponerLinea = (p, extra = {}) => { const ts = tramosDe(p).map((s) => ({s, p, ...extra})); tramosPuestos.set(p, ts); for (const t of ts) lineas.poner(t); };
  for (const p of out) {
    if (p?.type === "hatch") { if (p.points?.length > 2) ponerLinea(p, {relleno: p.solido ? 2 : 1}); }
    else if (["line", "pline", "circle", "arc"].includes(p?.type)) ponerLinea(p, {eje: SIN_TACHAR.eje.test(p.layer)});
  }
  // Línea de cota: lleva en sus dos extremos la marca corta a 45° (la de extensión, a lo más en uno).
  const memoCota = new Map();
  const marcas = (p) => {
    if (p.type !== "line") return 0;
    if (!memoCota.has(p)) memoCota.set(p, [p.a, p.b].filter(([x, y]) => lineas.en({x0: x - 0.12, y0: y - 0.12, x1: x + 0.12, y1: y + 0.12}).some((t) => {
      if (t.p === p || t.p.type !== "line" || t.p.layer !== p.layer) return false;
      const [a, b] = t.s, dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
      return dx > 1e-4 && dx < 0.25 && Math.abs(dx - dy) < 0.1 * dx && Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y) < 0.12;
    })).length);
    return memoCota.get(p);
  };
  const esCota = (p) => marcas(p) === 2;
  const choques = (letras, cerca) => cerca.filter((t) => !t.eje && !t.relleno && segmentoCruzaCaja(t.s, letras));

  const tachados = [];
  // Largo de la barra o trazo del que salió cada pedazo ya interrumpido: sigue siendo de su serie.
  const entero = new Map(), largoEntero = (q) => entero.get(q) ?? largoDe(q);
  for (const t of textos) {
    // Una línea que apenas roza el pie o la cabeza de las letras (un subrayado) no las tacha.
    const m = 0.12 * t.caja.h, c = cajaLetras(t.caja), roce = t.caja.girado ? {...c, x0: c.x0 + m, x1: c.x1 - m} : {...c, y0: c.y0 + m, y1: c.y1 - m};
    // Una llamada de acero o el nombre de una viga que viene encima de otro texto también busca su sitio.
    const llamada = /[□Ø@]|^V-?\d/.test(t.p.value) && indice.cerca(t.caja, margen(t.caja)).some((o) => o.dato !== t && seEncima(t.caja, o.dato.caja));
    if (llamada || choques(roce, lineas.en(roce)).length) tachados.push(t);
  }
  resumen.tachados = tachados.length;
  const orden = (t) => (ES_MEDIDA.test(String(t.p.value).trim()) ? 0 : 1);
  tachados.sort((a, b) => orden(a) - orden(b) || b.caja.h - a.caja.h);

  const enAchurado = new Set(), agregadas = [], cambiadas = new Map(); // primitiva → trozos que la reemplazan
  // Un intento con un texto; true si dejó de estar tachado. guia: también vale alejarlo con directriz;
  // partido: acaba de partirse en renglones y puede quedar donde está.
  // recolocar: el nombre de una viga, por todo su paño; mascara: abrir lo que haya detrás ("corta": solo cruces cortos).
  const intentar = (t, {guia = false, partido = false, recolocar = false, mascara = null, enTrama = false, justo = false, alto = 2.5, sube = false} = {}) => {
    const {p, caja} = t, h = caja.h, medida = orden(t) === 0;
    const largo = (caja.girado ? caja.y1 - caja.y0 : caja.x1 - caja.x0) / h;
    const u = caja.girado ? [0, 1] : [1, 0], n = [u[1], u[0]];
    const centro = [(caja.x0 + caja.x1) / 2, (caja.y0 + caja.y1) / 2];
    // El nombre de una viga se corre a lo largo de ella; una nota de varios renglones no se aleja de su sitio.
    const deViga = /^V[-(C ]/.test(p.value), alargado = largo > 4 && (deViga || !/\\P/.test(p.value));
    // Todo lo que hay a su alrededor, una sola vez.
    const lejos = Math.max(7.5, largo / 2 + 4.5, recolocar ? largo + 14 : 0, guia === "lejos" ? largo / 2 + 17 : 0) * h, zona = {x0: caja.x0 - lejos, y0: caja.y0 - lejos, x1: caja.x1 + lejos, y1: caja.y1 + lejos};
    const cerca = lineas.en(zona), vecinos = indice.cerca(zona, margen(caja)).map((it) => it.dato).filter((o) => o !== t);
    const propias = choques(cajaLetras(caja), cerca);
    // Venía encimado con otro texto: aunque ya no lo cruce ninguna línea, no puede quedarse donde está.
    const encimado = vecinos.some((o) => seEncima(caja, o.caja));
    if (!propias.length && !partido && !encimado) return true; // la liberó otro texto (línea ya interrumpida)
    const suyas = new Set(propias), hermanos = vecinos.filter((o) => o.clase === t.clase), rellenos = [...new Set(cerca.filter((q) => q.relleno).map((q) => q.p))];
    const enSolido = (c) => rellenos.some((q) => q.solido && (adentro((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, q.points) || adentro(c.x0, c.y0, q.points) || adentro(c.x1, c.y1, q.points)));
    // El achurado se dibujó con un hueco a la medida de su texto: al correrlo no puede quedar más sobre la
    // trama de lo que ya estaba (muestra de 7 × 3 puntos de sus letras).
    const tramas = rellenos.filter((q) => !q.solido);
    const sobreTrama = (c) => {
      let k = 0;
      if (tramas.length) for (let i = 0; i <= 6; i++) for (let j = 0; j <= 2; j++) { const x = c.x0 + ((c.x1 - c.x0) * i) / 6, y = c.y0 + ((c.y1 - c.y0) * j) / 2; if (tramas.some((q) => adentro(x, y, q.points))) k++; }
      return k;
    };
    const tramaAntes = t.trama ??= sobreTrama(cajaLetras(caja)), enCuadro = propias.some((q) => SIN_TACHAR.cuadro.test(q.p.layer));
    // El elemento que nombra un código (la columneta, la zapata más cercana a él) y los demás de su capa.
    const suCapa = ES_CODIGO.test(p.value) || ES_CODIGO_Z.test(p.value) ? elementosDe(cerca) : [];
    const suyos = new Map();
    for (const e of suCapa) { e.d = aCaja(t.origen, e); if (!(suyos.get(e.capa)?.d <= e.d)) suyos.set(e.capa, e); }
    const ajenos = suCapa.filter((e) => !tocan(e, suyos.get(e.capa), 0));
    const libre = (dx, dy, aire, {conGuia, cortando, enTrama, salta} = {}) => {
      const c = trasladar(caja, dx, dy), letras = cajaLetras(c, aire);
      // Mientras haya sitio holgado, a un tercio de letra del otro texto: a un sexto, AutoCAD ya los imprime tocándose.
      const junto = aire >= 0.149 * h ? 0.35 * h : 0.1 * h;
      for (const q of cerca) if (!q.muerto && !q.eje && q.relleno !== 1 && segmentoCruzaCaja(q.s, letras) && !(cortando && q.relleno !== 2)) return null;
      // (Al renglón que ya tenía pegado puede seguir pegado, no más cerca. 0.06: algo menos de lo que mide la revisión,
      // que el redondeo del sitio no lo pase del límite.)
      if (vecinos.some((o) => seEncima(c, o.caja, 0.06) || (!justo && tocan(c, o.caja, junto) && !(separados(c, o.caja) >= separados(caja, o.caja) - 1e-6 && !seEncima(caja, o.caja)))) || inclinados.some((q) => pisaInclinado(q, c))) return null;
      if (enSolido(letras) || (!enTrama && sobreTrama(cajaLetras(c)) > tramaAntes)) return null;
      // Sin saltar otra línea: del lugar viejo al nuevo solo se cruza lo que ya tachaba el texto.
      // Más cerca de su lugar que del de otro rótulo de su clase (otro C1, otro pa): no cambia de elemento.
      const x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2, suya = Math.hypot(x - t.origen[0], y - t.origen[1]);
      if (!((medida || guia === "lejos") && conGuia) && hermanos.some((o) => Math.hypot(x - o.origen[0], y - o.origen[1]) < 1.5 * suya)) return null; // una medida con directriz ya dice cuál es
      if (ajenos.some((e) => { const k = aCaja([x, y], e); return k < e.d && k < aCaja([x, y], suyos.get(e.capa)); })) return null;
      // En un alzado los códigos van a 90° sobre su columna: no entra en la franja donde ya está otro código.
      if (caja.girado && ES_CODIGO.test(p.value) && vecinos.some((o) => o.caja.girado && o.clase !== t.clase && ES_CODIGO.test(o.p.value) && Math.abs((o.caja.x0 + o.caja.x1) / 2 - x) < h)) return null;
      if (conGuia) return vecinos.some((o) => segmentoCruzaCaja([centro, [Math.min(Math.max(centro[0], c.x0), c.x1), Math.min(Math.max(centro[1], c.y0), c.y1)]], {x0: o.caja.x0 - 0.3 * h, y0: o.caja.y0 - 0.3 * h, x1: o.caja.x1 + 0.3 * h, y1: o.caja.y1 + 0.3 * h})) ? null : c;
      if (salta) return c;
      const paso = [centro, [centro[0] + dx, centro[1] + dy]];
      if (cerca.some((q) => !q.muerto && !q.eje && !q.relleno && (!suyas.has(q) || SIN_TACHAR.cuadro.test(q.p.layer)) && !(medida && esCota(q.p)) && seCortan(paso, q.s))) return null;
      return c;
    };
    const cruzaEje = (c) => cerca.some((q) => q.eje && segmentoCruzaCaja(q.s, cajaLetras(c)));
    // Cuánto se puede correr: una medida, casi nada; un código, 2.5 letras; un rótulo largo (viga, cimiento)
    // puede deslizarse más a lo largo de su elemento, que es paralelo a él.
    const buscar = (aLoLargo, aLoAlto, aires, peso, modo = {}) => {
      const paso = 0.2 * h, fino = modo.fino ?? 1, opciones = [];
      for (let i = -Math.floor(aLoLargo / 0.2); i <= aLoLargo / 0.2; i += fino) for (let j = -Math.floor(aLoAlto / 0.2); j <= aLoAlto / 0.2; j++) if (i || j) opciones.push([i, j, Math.hypot(i * peso, j)]);
      opciones.sort((x, y) => x[2] - y[2]);
      for (const aire of aires) {
        let conEje = null;
        for (const [i, j, costo] of opciones) {
          if (conEje && costo > conEje.costo + 4) break;
          const dx = (u[0] * i + n[0] * j) * paso, dy = (u[1] * i + n[1] * j) * paso, c = libre(dx, dy, aire * h, modo);
          if (!c || (modo.cortando && !modo.cortando(c))) continue;
          if (!cruzaEje(c)) return {dx, dy, c};
          conEje ??= {dx, dy, c, costo};
        }
        if (conEje) return conEje;
      }
      return null;
    };
    const mover = ({dx, dy, c}) => {
      p.at = [r4(p.at[0] + dx), r4(p.at[1] + dy)];
      t.caja = c;
      indice.agregar(c, t, margen(c));
      if (sobreTrama(cajaLetras(c)) > 0) enAchurado.add(t);
    };
    const cerquita = (aires, modo) => (medida ? buscar(1.2, 1.6, aires, 1) : buscar(enCuadro ? 5 : !alargado ? 2.5 : deViga ? Math.max(6, largo / 2 + 2) : 6, enCuadro ? 1 : 2.5, aires, alargado ? 0.5 : 1, modo));
    if (guia) {
      // Más lejos, con directriz hasta donde estaba.
      // Un código de un alzado, no: la directriz saldría de la columna vecina y nombraría a la que no es.
      const tramoCorto = medida && Math.abs(Number(String(p.value).replace(",", "."))) < 0.15; // la medida de un tramo más corto que su letra: afuera, con directriz
      const conGuia = (medida && !tramoCorto) || enCuadro || (caja.girado && ES_CODIGO.test(p.value)) ? null : guia === "lejos" ? buscar(16, 12, [0.15, 0.14], 1, {conGuia: true, enTrama}) : buscar(Math.min(12, Math.max(7, largo / 2 + 4)), 7, [0.15, 0.14], 1, {conGuia: true});
      if (!conGuia) return false;
      const c = cajaLetras(conGuia.c, 0.15 * h), a = [Math.min(Math.max(centro[0], c.x0), c.x1), Math.min(Math.max(centro[1], c.y0), c.y1)];
      const linea = {type: "line", layer: p.layer, a: a.map(r4), b: centro.map(r4), ...(p.color !== undefined ? {color: p.color} : {})};
      mover(conGuia);
      // Si el lugar viejo sigue bajo sus letras, no hay nada que señalar (la directriz lo tacharía).
      if (largoDe(linea) < 0.3 * h) { resumen.movidos++; return true; }
      agregadas.push(linea);
      ponerLinea(linea);
      resumen.directrices++;
      return true;
    }
    if (justo) {
      const sitio = buscar(0, 0.8, [-0.08], 1, {fino: 1});
      if (!sitio) return false;
      mover(sitio);
      resumen.movidos++;
      return true;
    }
    if (recolocar) {
      const sitio = buscar(Math.max(8, largo / 2 + 8), 12, [0.3, 0.15, 0.14], 1, {salta: true});
      if (!sitio) return false;
      mover(sitio);
      resumen.movidos++;
      return true;
    }
    if (mascara) {
      const [aLoLargo, aLoAlto] = medida ? [1.2, 1.6] : [2.5, alto], grueso = caja.girado ? caja.x1 - caja.x0 : caja.y1 - caja.y0;
      let mejor = null;
      for (let i = -Math.floor(aLoLargo / 0.2); i <= aLoLargo / 0.2; i++) for (let j = sube ? 1 : -Math.floor(aLoAlto / 0.2); j <= aLoAlto / 0.2; j++) {
        const dx = (u[0] * i + n[0] * j) * 0.2 * h, dy = (u[1] * i + n[1] * j) * 0.2 * h, c = i || j ? libre(dx, dy, 0.05 * h, {cortando: true, enTrama: true, salta: sube}) : encimado ? null : caja;
        if (!c) continue;
        const m = abrirEn(c, grueso);
        if (m && (!mejor || m.corte + 0.4 * h * Math.hypot(i, j) * 0.2 < mejor.costo)) mejor = {dx, dy, c, partes: m.partes, costo: m.corte + 0.4 * h * Math.hypot(i, j) * 0.2};
      }
      if (!mejor) return false;
      if (mejor.dx || mejor.dy) mover(mejor);
      cortar(mejor.partes);
      return true;
    }
    if (partido && libre(0, 0, 0.07 * h)) { mover({dx: 0, dy: 0, c: caja}); return true; }
    let sitio = cerquita([0.15, 0.07]);
    if (sitio) { mover(sitio); resumen.movidos++; return true; }
    // Interrumpir la línea bajo el texto. Bajo el número de una cota, solo la que lo atraviesa (la extensión
    // de otra cadena, la cara de una columna: el corte de cota de AutoCAD), no la suya, que va a lo largo.
    const iguales = (q, total) => igualesA(q, total);
    function igualesA(q, total) { return new Set(cerca.filter((x) => !x.muerto && x.p !== q && x.p.type === "line" && x.p.layer === q.layer && Math.abs(largoEntero(x.p) - largoEntero(q)) < 0.02 * largoEntero(q)
      && Math.abs((x.p.b[0] - x.p.a[0]) * (q.b[1] - q.a[1]) - (x.p.b[1] - x.p.a[1]) * (q.b[0] - q.a[0])) < 0.02 * largoDe(x.p) * total).map((x) => x.p)).size; }
    // Malla: barras de una capa en dos direcciones, tres o más en cada una junto al texto.
    const enMalla = (q) => {
      if (q.type !== "line" || !/LONG|ACERO/i.test(q.layer)) return false;
      const l = largoDe(q), v = [(q.b[0] - q.a[0]) / l, (q.b[1] - q.a[1]) / l], juntas = [...new Set(cerca.map((x) => x.p))].filter((p) => p.type === "line" && p.layer === q.layer && largoEntero(p) > 10 * h);
      const cruz = (p) => Math.abs((p.b[0] - p.a[0]) * v[1] - (p.b[1] - p.a[1]) * v[0]) / largoDe(p);
      return juntas.filter((p) => cruz(p) < 0.05).length >= 3 && juntas.filter((p) => cruz(p) > 0.95).length >= 3;
    };
    const cortesEn = (c, aire) => {
      const cruzan = choques(cajaLetras(c, 0.02 * h), cerca.filter((q) => !q.muerto)), debajo = [...new Set(cruzan.map((q) => q.p))];
      if (medida && !cruzan.every(({s: [a, b]}) => Math.abs((b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1]) < 0.3 * Math.hypot(b[0] - a[0], b[1] - a[1]))) return null;
      const partes = new Map();
      for (const q of debajo) {
        if (!["line", "pline"].includes(q.type) || SIN_TACHAR.cuadro.test(q.layer) || SIN_TACHAR.marco.test(q.layer)) return null;
        const quedan = interrumpir(q, cajaLetras(c, aire * h)).filter((x) => largoDe(x) > 1e-3), total = largoDe(q), resto = quedan.reduce((s, x) => s + largoDe(x), 0);
        // Una línea de cota se interrumpe solo si sigue leyéndose entera (tres cuartos a la vista).
        if (esCota(q) && resto < 0.75 * total) return null;
        // Solo una línea de cota o de extensión, o un trazo de una serie (estribo, malla) entre otros iguales:
        // el hueco se lee como sitio del rótulo (la malla de una platea, también). Un contorno o una barra cortados dirían otra cosa.
        if (!marcas(q) && !enMalla(q) && (q.type !== "line" || SIN_TACHAR.entera.test(q.layer) || iguales(q, total) < 4)) return null;
        // Y tiene que quedar a la vista: un estribo tapado entero ya no se contaría.
        if ((resto < Math.min(0.08 * total, 0.5 * h) || resto <= 0.01) && !entero.has(q)) return null;
        partes.set(q, quedan);
      }
      return partes;
    };
    // Lo que habría que abrir detrás de las letras en c: {partes, corte (largo quitado)}, o null si no se debe.
    // Una medida nunca abre la línea que va a lo largo de ella: es la suya.
    function abrirEn(c, grueso) {
      const letras = cajaLetras(c, (/^□/.test(p.value) ? 0.4 : 0.12) * h), partes = new Map();
      let corte = 0;
      for (const q of new Set(choques(cajaLetras(c, 0.02 * h), cerca.filter((x) => !x.muerto)).map((x) => x.p))) {
        if (!["line", "pline"].includes(q.type) || SIN_TACHAR.cuadro.test(q.layer) || SIN_TACHAR.marco.test(q.layer)) return null;
        const quedan = interrumpir(q, letras).filter((x) => largoDe(x) > 1e-3), total = largoDe(q), quitado = total - quedan.reduce((s, x) => s + largoDe(x), 0);
        if (medida && tramosDe(q).some((s) => segmentoCruzaCaja(s, letras) && Math.abs((s[1][0] - s[0][0]) * u[0] + (s[1][1] - s[0][1]) * u[1]) > 0.97 * Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))) return null;
        if (mascara === "corta" && quitado > 1.8 * grueso) return null;
        // De una serie (los estribos de una columneta) puede quedar alguno del todo detrás de la nota: su acero va rotulado.
        if (total - quitado < Math.max(0.35 * total, 0.5 * h) && !entero.has(q) && !(mascara === "larga" && q.type === "line" && igualesA(q, total) >= 4)) return null;
        partes.set(q, quedan);
        corte += quitado;
      }
      return {partes, corte};
    }
    function cortar(partes) {
      for (const [q, trozos] of partes) {
        // Todos sus tramos, también los lejanos: si quedaban vivos, otro texto cortaba el contorno viejo y deshacía este corte.
        for (const x of tramosPuestos.get(q) ?? []) x.muerto = true;
        cambiadas.set(q, trozos);
        for (const x of trozos) { entero.set(x, largoEntero(q)); ponerLinea(x); }
      }
      resumen.interrumpidas++;
    }
    const aqui = cortesEn(caja, 0.2) ?? cortesEn(caja, 0.05);
    if (aqui && (!(partido || encimado) || libre(0, 0, 0.05 * h, {cortando: true}))) { cortar(aqui); return true; }
    // Muy justo (el nombre del dintel dentro del dintel), o sobre la trama de un muro, que después se abre
    // alrededor del texto como en los rótulos del alzado.
    sitio = cerquita([0.02], {fino: 0.25}) ?? (medida ? null : cerquita([0.1], {enTrama: true}));
    if (sitio) { mover(sitio); resumen.movidos++; return true; }
    // Las dos cosas: correrlo un poco para salir de lo que no se corta (la marca de una cota, una flecha,
    // un contorno, un estribo que quedaría tapado entero) e interrumpir lo demás.
    let partes = null;
    sitio = buscar(medida ? 1.2 : 2.5, medida ? 1.6 : 2.5, [0.05], 1, {cortando: (c) => (partes = cortesEn(c, 0.1))});
    if (sitio) { partes = cortesEn(sitio.c, 0.1); mover(sitio); cortar(partes); return true; }
    return false;
  };
  for (const t of tachados) {
    if (intentar(t)) continue;
    // En dos o tres renglones ocupa menos a lo largo y suele caber en su mismo sitio («V-101 (0.30x0.60)» y
    // debajo «LOSA E=25CM»). El nombre de la viga con su sección no se separa.
    const entero = t.p.value, caja = t.caja;
    const volver = () => { t.p.value = entero; t.caja = caja; };
    let listo = false;
    for (let n = 1, v = partirRenglon(entero); v && n <= 2 && !listo; n++, v = partirRenglon(v)) {
      t.p.value = v;
      t.caja = cajaComoVisor(t.p);
      if ((listo = intentar(t, {partido: true}))) resumen.partidos++;
    }
    if (listo) continue;
    volver();
    // El nombre de una viga y sus estribos van uno sobre otro: no se separan, detrás de los dos se abre el aspa de la ventana.
    const esNombre = /^V-?\d/.test(entero), suPar = esNombre ? /^(\d+ )?□/ : /^(\d+ )?□/.test(entero) ? /^V-?\d/ : null;
    const conEstribos = suPar && !caja.girado && textos.some((o) => suPar.test(o.p.value) && !o.caja.girado && Math.min(Math.abs(o.caja.y1 - caja.y0), Math.abs(o.caja.y0 - caja.y1)) < 1.5 * caja.h && o.caja.x0 < caja.x1 && o.caja.x1 > caja.x0);
    if (conEstribos && intentar(t, {mascara: "corta"})) continue;
    if (esNombre && !caja.girado && !conEstribos) {
      if (intentar(t, {recolocar: true})) continue;
      const v = partirRenglon(entero);
      if (v) {
        t.p.value = v;
        t.caja = cajaComoVisor(t.p);
        if (intentar(t, {recolocar: true})) { resumen.partidos++; continue; }
        volver();
      }
    }
    if (intentar(t, {guia: true})) continue;
    // Si la línea solo roza la orilla de las letras (el nombre justo del dintel en su dintel), no se abre nada.
    const letras = cajaLetras(caja, -0.15 * caja.h);
    if (!choques(letras, lineas.en(letras)).length) { resumen.quedan++; continue; }
    if (intentar(t, {mascara: "corta"})) continue;
    // «TRASLAPE 0.75» y «Estr. @0.075» en un solo renglón: entre la solera y el dintel no caben dos.
    if (/^TRASLAPE [\d.]+\\P/.test(entero)) {
      t.p.value = entero.replace("\\P", " · ");
      t.caja = cajaComoVisor(t.p);
      if (intentar(t, {partido: true})) continue;
      volver();
    }
    if (intentar(t, {mascara: "larga"}) || (!caja.girado && intentar(t, {guia: "lejos"}))) continue;
    // Entre la solera y la cota del traslape no hay sitio: el nombre de la viga, en dos renglones y con directriz, al muro
    // de abajo; o en el vano que tiene su viga encima, abriendo el aspa (abajo y sin directriz se leería como nota del muro).
    const dos = esNombre && !caja.girado && partirRenglon(entero);
    if (dos) {
      t.p.value = dos;
      t.caja = cajaComoVisor(t.p);
      if (intentar(t, {guia: "lejos", enTrama: true}) || intentar(t, {mascara: "larga", alto: 9, sube: true})) { resumen.partidos++; continue; }
      volver();
    }
    // Una medida encajada entre su cota y la cara del muro: centrada entre las dos.
    if (ES_MEDIDA.test(String(entero).trim()) && intentar(t, {justo: true})) continue;
    resumen.quedan++;
  }
  // Sin encimarse pueden quedar pegados (ILO 5, eje G-G: «0.80» sobre «V-101» y sus estribos contra el TRASLAPE vecino):
  // el nombre de la viga baja a la letra mínima del alzado y la llamada de estribos se corre hasta una letra y media.
  const LETRA_NOMBRE = 0.09;
  const pegadoA = (t, caja, k) => indice.cerca(caja, 0.6 * caja.h).map((it) => it.dato).filter((o) => {
    if (o === t || o.caja.girado) return false;
    const a = cajaLetras(caja), b = cajaLetras(o.caja), m = k * Math.min(caja.h, o.caja.h);
    return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 + (caja.pie ?? 0) < b.y1 + m && a.y1 > b.y0 + (o.caja.pie ?? 0) - m;
  });
  const cruces = (caja) => { const l = cajaLetras(caja); return choques(l, lineas.en(l).filter((q) => !q.muerto)).length; };
  for (const t of textos) {
    if (t.caja.girado || t.p.rot || !/^V-?\d/.test(t.p.value) || !(t.p.h > LETRA_NOMBRE + 1e-6) || !pegadoA(t, t.caja, 0.25).length) continue;
    const h = t.p.h, caja = t.caja, antes = cruces(caja);
    t.p.h = LETRA_NOMBRE;
    const nueva = cajaComoVisor(t.p);
    if (!nueva || cruces(nueva) > antes) { t.p.h = h; continue; }
    t.caja = nueva; indice.agregar(nueva, t, margen(nueva)); enAchurado.add(t);
    resumen.aliviados = (resumen.aliviados ?? 0) + 1;
  }
  for (const t of textos) {
    if (t.caja.girado || t.p.rot || !/^(\d+ )?□/.test(t.p.value)) continue;
    const antes = pegadoA(t, t.caja, 0.25).length, lineasAntes = cruces(t.caja);
    if (!antes) continue;
    for (let k = 2; k < 30; k++) {
      const dx = (k % 2 ? -1 : 1) * Math.floor(k / 2) * 0.15 * t.caja.h, c = trasladar(t.caja, dx, 0);
      if (pegadoA(t, c, 0.25).length >= antes || cruces(c) > lineasAntes) continue;
      t.p.at = [r4(t.p.at[0] + dx), t.p.at[1]]; t.caja = c; indice.agregar(c, t, margen(c)); enAchurado.add(t);
      resumen.aliviados = (resumen.aliviados ?? 0) + 1;
      break;
    }
  }
  // El achurado se abrió a la medida de la letra con que se dibujó: donde un texto creció o lo corrió la composición,
  // la trama (ladrillo, piedras del concreto) lo cruzaba.
  const conTrama = crearIndice(celdaPara(textos.map((t) => t.caja)));
  for (const p of out) if (p?.type === "hatch" && !p.solido && p.points?.length > 2) {
    const X = p.points.map((q) => q[0]), Y = p.points.map((q) => q[1]), c = {x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y)};
    conTrama.agregar(c, p.points);
  }
  for (const t of textos) {
    if (enAchurado.has(t)) continue;
    const c = cajaLetras(t.caja, 0.12 * t.caja.h), tramas = conTrama.cerca(c);
    if (tramas.some(({dato}) => [0, 0.25, 0.5, 0.75, 1].some((i) => [0, 0.5, 1].some((j) => adentro(c.x0 + (c.x1 - c.x0) * i, c.y0 + (c.y1 - c.y0) * j, dato))))) enAchurado.add(t);
  }
  // Un trozo pudo interrumpirse otra vez bajo otro texto.
  const finales = (p) => (cambiadas.has(p) ? cambiadas.get(p).flatMap(finales) : [p]);
  return {primitivas: [...abrirAchurado(out.flatMap(finales), [...enAchurado].map((t) => cajaLetras(t.caja, 0.12 * t.caja.h))), ...agregadas], ...resumen};
}
