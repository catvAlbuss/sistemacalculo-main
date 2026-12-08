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
  const libre = (caja, holgura) => !indice.cerca(caja, holgura + margen(caja)).some((it) => choca(caja, it.caja, holgura));
  const colocar = (c) => { colocadas.push(c); indice.agregar(c, c, margen(c)); };
  for (const t of textos.filter(esMovible).sort((a, b) => b.h - a.h)) {
    const holgura = t.h * 0.15;
    if (libre(t.caja, holgura)) { colocar(t.caja); continue; }
    let elegido = null;
    const paso = t.h * 0.6;
    for (let k = 1; k <= 14 && !elegido; k++) for (const [ux, uy] of DIRS) {
      const dx = ux * paso * k, dy = uy * paso * k, prueba = trasladar(t.caja, dx, dy);
      if (libre(prueba, holgura)) { elegido = {dx, dy, caja: prueba}; break; }
    }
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
  return {x0, y0, x1: x0 + w, y1: y0 + (vm === 0 ? 1.2 * h : h), h};
}

// Se encima si comparten más que un roce (fracción del área del más chico). Las letras
// ocupan algo más que su altura (colas de g, y, p; acentos; subrayado): la caja suma un 25 %
// de su altura de letra del lado donde sobresale (5 % si no: un título en mayúsculas sin
// acentos), así dos renglones que se tocan cuentan como encimados. A lo
// ancho, un roce menor a 0.2 alturas de letra no cuenta (un rótulo "a.-" pegado a su nota).
export function seEncima(a, b, minimo = 0.08) {
  const h0 = a.h ?? 0, h1 = b.h ?? 0;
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
        if (t.e.height > t.h0 * minimo) { t.e.height *= paso; achicados.add(t.e); cambio = true; }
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
