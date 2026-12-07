// Lo que el ingeniero pide AGREGAR a las láminas: cotas (entre ejes o de lo seleccionado), notas,
// llamadas con flecha y líneas. Se ubican en un hueco libre (sin pisar textos, cotas ni burbujas de
// eje), con la capa y la letra de las cotas de ese plano, y se guardan con el proyecto en coordenadas
// del plano: al rehacer las láminas vuelven a su sitio. Cada una lleva la marca "<lámina>|<id>":
// es de su lámina (se quita y se revisa con ella) pero se puede quitar sola.

import {cajaTexto, renglonesMtext} from "../../laminas/cajasTexto.js";
import {cota, L, line, text} from "../../cad/primitives.js";
import {marcaDe} from "../../cad/drawingContext.js";
import {textoLimpio} from "../coherencia.js";
import {cajaDeConjunto} from "./edicionDirecta.js";

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esTexto = (e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName));
const nombreEje = (n) => String(n ?? "").trim().toUpperCase().replace(/^0+(?=\d)/, "");
const mismoEje = (a, b) => nombreEje(a) === nombreEje(b);
const hoy = () => new Date().toISOString().slice(0, 10);
const r3 = (v) => Math.round(v * 1000) / 1000;
// Ancho de un renglón con la misma medida que el revisor de encimados (cajasTexto.js): lo que se
// agrega nunca sale marcado como encimado. Con 0.62 h por letra la nota pisaba una línea que creía libre.
const anchoTexto = (t, h) => Math.max(...renglonesMtext(t, h).map((r) => r.w));

export function anotacionesDe(ctx) {
  const v = ctx?.memoria?.anotacionesLaminas ?? ctx?.datosProyecto?.()?.anotacionesLaminas;
  return Array.isArray(v) ? v : [];
}
export function guardarAnotaciones(ctx, lista) {
  ctx.memoria.anotacionesLaminas = lista;
  try { ctx.guardarDatosProyecto?.({anotacionesLaminas: lista}); } catch { /* vale para esta sesión */ }
}

// ---- Planos de las láminas y sus coordenadas ----
// Lámina (metros) = punto del plano · escala + origen; el dibujo va en metros × k.
export const aLamina = (u, [x, y]) => [x * u.escala + u.origen.x, y * u.escala + u.origen.y];
export const deDibujo = (u, p) => [(p.x / (u.k || 1) - u.origen.x) / u.escala, (p.y / (u.k || 1) - u.origen.y) / u.escala];
const esPlanta = (u) => /^PLANO DE /i.test(u.titulo ?? "") && !/P[OÓ]RTICO/i.test(u.titulo ?? "");

export function planoPorTitulo(ubicaciones = [], q) {
  const n = sinTildes(q).replace(/\s+/g, " ").trim();
  if (!n) return null;
  const con = ubicaciones.filter((u) => u.origen && u.escala && sinTildes(u.titulo).includes(n));
  return con.find((u) => sinTildes(u.titulo) === n) ?? con.sort((a, b) => a.titulo.length - b.titulo.length)[0] ?? null;
}
// El plano donde está un punto del dibujo (unidades del dibujo).
export function planoEnPunto(ubicaciones = [], p) {
  return ubicaciones.find((u) => u.origen && u.caja && p.x >= u.caja.x0 && p.x <= u.caja.x1 && p.y >= u.caja.y0 && p.y <= u.caja.y1) ?? null;
}
// Caja del plano en sus propias coordenadas.
function cajaLocal(u) {
  const a = deDibujo(u, {x: u.caja.x0, y: u.caja.y0}), b = deDibujo(u, {x: u.caja.x1, y: u.caja.y1});
  return {x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1])};
}

// Textos del agente como obstáculos, en coordenadas del plano. Las burbujas de eje (una letra o un
// número solos) ocupan su círculo, no solo su letra.
export function obstaculos(entidades, u) {
  const out = [];
  for (const e of entidades) {
    if (!esTexto(e)) continue;
    const c = cajaTexto(e);
    if (!c) continue;
    const a = deDibujo(u, {x: c.x0, y: c.y0}), b = deDibujo(u, {x: c.x1, y: c.y1});
    const caja = {x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1])};
    const t = textoLimpio(e.contents ?? e.textString ?? "").trim();
    const m = /^([A-Z]{1,2}|\d{1,2})'?$/.test(t) ? (caja.y1 - caja.y0) * 0.9 : 0;
    out.push({x0: caja.x0 - m, y0: caja.y0 - m, x1: caja.x1 + m, y1: caja.y1 + m, ...(/^\d+[.,]\d{2}$/.test(t) ? {cota: true} : {})});
  }
  return out;
}

// Líneas del agente dentro del plano (muros, contornos, cotas), en coordenadas del plano: una nota no
// se escribe encima de un muro. Los cuadros y detalles cuentan igual (sus bordes son líneas).
export function segmentosDelPlano(entidades, u) {
  // Con un margen alrededor del plano: si la nota no cabe dentro y sale, tampoco debe cruzar el
  // borde de la lámina ni lo del plano vecino.
  const m = 0.25 * Math.max(u.caja.x1 - u.caja.x0, u.caja.y1 - u.caja.y0);
  const x0 = u.caja.x0 - m, y0 = u.caja.y0 - m, x1 = u.caja.x1 + m, y1 = u.caja.y1 + m, out = [];
  // Cuenta la línea que toca la zona aunque sus extremos queden fuera (el marco de la lámina).
  const toca = (a, b) => Math.min(a.x, b.x) <= x1 && Math.max(a.x, b.x) >= x0 && Math.min(a.y, b.y) <= y1 && Math.max(a.y, b.y) >= y0;
  const local = (p) => deDibujo(u, p);
  for (const e of entidades) {
    const t = String(e.dxfTypeName);
    // Un rótulo sobre la línea de un eje es normal en los planos; sobre un muro o una viga no.
    if (/EJE/i.test(e.layer ?? "")) continue;
    if (t === "LINE") { if (toca(e.startPoint, e.endPoint)) out.push([local(e.startPoint), local(e.endPoint)]); }
    else if (t === "LWPOLYLINE") {
      const n = e.numberOfVertices ?? 0, v = Array.from({length: n}, (_, i) => e.getPoint2dAt(i));
      for (let i = 0; i + 1 < n + (e.closed ? 1 : 0); i++) { const a = v[i], b = v[(i + 1) % n]; if (toca(a, b)) out.push([local(a), local(b)]); }
    } else if (t === "CIRCLE" && toca(e.center, e.center)) {
      const c = local(e.center), r = e.radius / (u.k || 1) / u.escala;
      out.push([[c[0] - r, c[1] - r], [c[0] + r, c[1] - r]], [[c[0] + r, c[1] - r], [c[0] + r, c[1] + r]], [[c[0] + r, c[1] + r], [c[0] - r, c[1] + r]], [[c[0] - r, c[1] + r], [c[0] - r, c[1] - r]]);
    }
  }
  return out;
}

// Capa y altura de letra de las cotas y de los textos de ese plano (como los dibujó el agente).
export function estiloDelPlano(entidades, u) {
  const k = u.k || 1, cotas = [], textos = [];
  for (const e of entidades) {
    if (!esTexto(e) || !(e.height > 0)) continue;
    const p = e.location ?? e.position;
    if (!p || p.x < u.caja.x0 || p.x > u.caja.x1 || p.y < u.caja.y0 || p.y > u.caja.y1) continue;
    const t = textoLimpio(e.contents ?? e.textString ?? "").trim();
    const color = e.color?.colorIndex;
    (/^\d+[.,]\d{2}$/.test(t) ? cotas : textos).push({capa: e.layer, h: e.height / k / u.escala, color: Number.isInteger(color) && color > 0 && color < 256 ? color : null});
  }
  const mediana = (l) => { const v = l.map((x) => x.h).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const masUsada = (l, campo = "capa") => { const n = new Map(); for (const x of l) if (x[campo] !== null) n.set(x[campo], (n.get(x[campo]) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
  const hBase = 0.1 / u.escala;
  // El color propio (estilo del despacho: cotas en amarillo sobre su capa), no solo la capa.
  return {capaCota: masUsada(cotas) ?? L.COTAS_E, hCota: mediana(cotas) ?? mediana(textos) ?? hBase, colorCota: masUsada(cotas, "color"),
    capaTexto: masUsada(textos) ?? L.TEXTO, hTexto: mediana(textos) ?? mediana(cotas) ?? hBase, colorTexto: masUsada(textos, "color")};
}

// ---- Choques ----
const seTocan = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const crecer = (c, m) => ({x0: c.x0 - m, y0: c.y0 - m, x1: c.x1 + m, y1: c.y1 + m});
function segmentoCruza(a, b, c) {
  // Liang–Barsky: ¿el segmento a→b pasa por la caja c?
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - c.x0], [dx, c.x1 - a[0]], [-dy, a[1] - c.y0], [dy, c.y1 - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}
// Caja de un texto de las primitivas (centrado o apoyado a la izquierda, con su giro).
function cajaDePrimitiva(p) {
  const w = anchoTexto(p.value, p.h), h = p.h * Math.max(1, String(p.value).split("\\P").length);
  const a = ((p.rot ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const W = w * c + h * s, H = w * s + h * c;
  const cx = p.align === "izq" ? p.at[0] + W / 2 : p.at[0], cy = p.align === "izq" ? p.at[1] + H / 2 : p.at[1];
  return {x0: cx - W / 2, y0: cy - H / 2, x1: cx + W / 2, y1: cy + H / 2};
}
// segs: líneas que un texto no debe pisar (solo notas y llamadas; el número de una cota sí va
// sobre su línea de extensión y la cadena cruza ejes).
export function choca(prims, obst, h, segs = []) {
  const holgura = 0.2 * h;
  for (const p of prims) {
    if (p.type !== "text") continue;
    const c = crecer(cajaDePrimitiva(p), holgura);
    if (obst.some((o) => seTocan(c, o))) return true;
    // Más aire frente a las líneas: una nota encajada entre las dos líneas de un cimiento no se lee.
    const c2 = crecer(c, 0.2 * h);
    if (segs.some(([a, b]) => segmentoCruza(a, b, c2))) return true;
  }
  // La línea de cota (la tercera primitiva de cota()) no debe atravesar textos.
  const linea = prims.filter((p) => p.type === "line")[2];
  return Boolean(linea && obst.some((o) => segmentoCruza(linea.a, linea.b, crecer(o, -0.05 * h))));
}

// ---- Ejes ----
function cruceDe(e1, e2) {
  const d1 = {x: e1.q.x - e1.p.x, y: e1.q.y - e1.p.y}, d2 = {x: e2.q.x - e2.p.x, y: e2.q.y - e2.p.y}, den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-9) return null;
  const s = ((e2.p.x - e1.p.x) * d2.y - (e2.p.y - e1.p.y) * d2.x) / den;
  return [e1.p.x + d1.x * s, e1.p.y + d1.y * s];
}
export function puntoDeCruce(ejes, nombre) {
  const partes = String(nombre ?? "").toUpperCase().split(/\s*[/\-x×]\s*|\s+/).filter(Boolean);
  if (partes.length !== 2) return {error: `«${nombre}» no es un cruce: dilo como B/2.`};
  const [a, b] = partes.map((n) => ejes.find((e) => mismoEje(e.nombre, n)));
  if (!a || !b) return {error: `No encuentro el eje «${!a ? partes[0] : partes[1]}». Los ejes son: ${ejes.map((e) => e.nombre).join(", ")}.`};
  const p = cruceDe(a, b);
  return p ? {punto: p} : {error: `Los ejes ${partes.join(" y ")} son paralelos: no se cruzan.`};
}
// Extensión del edificio sobre la dirección t: los cruces de todos los ejes proyectados.
function extension(ejes, t) {
  const v = [];
  for (let i = 0; i < ejes.length; i++) for (let j = i + 1; j < ejes.length; j++) { const p = cruceDe(ejes[i], ejes[j]); if (p) v.push(p[0] * t[0] + p[1] * t[1]); }
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
}
const VEC = {abajo: [0, -1], arriba: [0, 1], izquierda: [-1, 0], derecha: [1, 0]};

// Cota en un hueco libre: base a, b (los extremos medidos), dirección hacia afuera `afuera`
// (unitaria), desde `desde` hasta `hasta` (distancias sobre `afuera`, medidas desde la base).
function cotaLibre({a, b, afuera, desde, hasta, h, capa, color = null, etiqueta, obst, segs = []}) {
  const paso = 1.5 * h, u = [b[0] - a[0], b[1] - a[1]], lu = Math.hypot(u[0], u[1]) || 1;
  const izq = [-u[1] / lu, u[0] / lu], signo = Math.sign(izq[0] * afuera[0] + izq[1] * afuera[1]) || 1;
  const armar = (d) => {
    // Las líneas de extensión arrancan un poco antes de la línea de cota (como el dibujante).
    const ext = Math.min(d, 1.2 * h), base = d - ext;
    const pa = [a[0] + afuera[0] * base, a[1] + afuera[1] * base], pb = [b[0] + afuera[0] * base, b[1] + afuera[1] * base];
    const prims = cota(capa, pa, pb, signo * ext, h, etiqueta);
    return color ? prims.map((p) => ({...p, color})) : prims;
  };
  for (let d = desde; d <= hasta + 1e-9; d += paso) {
    const prims = armar(d);
    if (!choca(prims, obst, h, segs)) return {prims, libre: true};
  }
  // Sin hueco dentro del plano: afuera, pasando lo más lejano.
  for (let d = hasta + 2 * h; d <= hasta + 20 * h; d += paso) {
    const prims = armar(d);
    if (!choca(prims, obst, h, segs)) return {prims, libre: false};
  }
  return {prims: armar(hasta + 2 * h), libre: false};
}

export function cotaEntreEjes({ejes, nombres, lado, u, estilo, obst, segs = [], etiqueta}) {
  const [e1, e2] = (nombres ?? []).map((n) => ejes.find((e) => mismoEje(e.nombre, n)));
  if (!nombres || nombres.length !== 2) return {error: "Dime entre qué dos ejes va la cota (ej. entre A y C)."};
  if (!e1 || !e2) return {error: `No encuentro el eje «${!e1 ? nombres[0] : nombres[1]}». Los ejes son: ${ejes.map((e) => e.nombre).join(", ")}.`};
  const t1 = [e1.q.x - e1.p.x, e1.q.y - e1.p.y], l1 = Math.hypot(...t1), t = [t1[0] / l1, t1[1] / l1];
  const t2 = [e2.q.x - e2.p.x, e2.q.y - e2.p.y];
  if (Math.abs(t[0] * t2[1] - t[1] * t2[0]) / Math.hypot(...t2) > 0.02) return {error: `Los ejes ${nombres.join(" y ")} no son paralelos: la cota va entre ejes paralelos (A y C, o 1 y 4).`};
  const n = [-t[1], t[0]], dist = Math.abs((e2.p.x - e1.p.x) * n[0] + (e2.p.y - e1.p.y) * n[1]);
  if (dist < 1e-3) return {error: `${nombres[0]} y ${nombres[1]} son el mismo eje.`};
  // Lado: por defecto abajo para ejes verticales e izquierda para horizontales.
  const vertical = Math.abs(t[1]) >= Math.abs(t[0]);
  const ladoV = VEC[lado] ?? (vertical ? VEC.abajo : VEC.izquierda);
  const s = Math.sign(ladoV[0] * t[0] + ladoV[1] * t[1]);
  if (!s) return {error: `Con ejes ${vertical ? "verticales" : "horizontales"} la cota va ${vertical ? "abajo o arriba" : "a la izquierda o a la derecha"}.`};
  const afuera = [t[0] * s, t[1] * s];
  const edif = extension(ejes, t), caja = cajaLocal(u);
  const esquinas = [[caja.x0, caja.y0], [caja.x1, caja.y0], [caja.x0, caja.y1], [caja.x1, caja.y1]].map((p) => p[0] * afuera[0] + p[1] * afuera[1]);
  const borde = edif ? (s > 0 ? edif[1] : -edif[0]) : Math.min(...esquinas);
  // Base: los dos ejes a la altura del borde del edificio.
  const proy = (e) => { const k = borde * s - (e.p.x * t[0] + e.p.y * t[1]); return [e.p.x + t[0] * k, e.p.y + t[1] * k]; };
  const a = proy(e1), b = proy(e2);
  const h = estilo.hCota;
  // Como el dibujante: la cota nueva (una total, por lo general) va por fuera de las cadenas que ya
  // hay de ese lado, no entre ellas y el edificio. Se miran los números de cota a lo ancho de lo medido.
  const ancho = [a, b].map((p) => p[0] * n[0] + p[1] * n[1]).sort((x, y) => x - y);
  const deEseLado = obst.filter((o) => o.cota).map((o) => {
    const esq = [[o.x0, o.y0], [o.x1, o.y0], [o.x0, o.y1], [o.x1, o.y1]];
    const lat = esq.map((p) => p[0] * n[0] + p[1] * n[1]), fuera = esq.map((p) => p[0] * afuera[0] + p[1] * afuera[1]);
    return Math.max(...lat) >= ancho[0] && Math.min(...lat) <= ancho[1] ? Math.max(...fuera) - borde : -Infinity;
  }).filter((d) => d > 0);
  const hasta = Math.max(...esquinas) - borde - h;
  const desde = Math.max(2 * h, deEseLado.length ? Math.max(...deEseLado) + 1.2 * h : 0);
  const r = cotaLibre({a, b, afuera, desde, hasta: Math.max(hasta, desde), h, capa: estilo.capaCota, color: estilo.colorCota, etiqueta: etiqueta || dist.toFixed(2), obst, segs});
  return {...r, medida: dist, descripcion: `cota ${dist.toFixed(2)} m entre los ejes ${nombreEje(nombres[0])} y ${nombreEje(nombres[1])}`};
}

// Cota de lo seleccionado: su ancho (horizontal) o su alto (vertical), en las medidas del plano.
export function cotaDeCaja({caja, direccion, lado, u, estilo, obst, segs = [], etiqueta}) {
  const horizontal = direccion ? direccion === "horizontal" : caja.x1 - caja.x0 >= caja.y1 - caja.y0;
  const largo = horizontal ? caja.x1 - caja.x0 : caja.y1 - caja.y0;
  if (!(largo > 1e-3)) return {error: "Lo seleccionado no tiene largo en esa dirección."};
  const ladoV = VEC[lado] ?? (horizontal ? VEC.abajo : VEC.izquierda);
  if (horizontal ? ladoV[0] !== 0 : ladoV[1] !== 0) return {error: `Una cota ${horizontal ? "horizontal va abajo o arriba" : "vertical va a la izquierda o a la derecha"}.`};
  const y = ladoV[1] < 0 ? caja.y0 : caja.y1, x = ladoV[0] < 0 ? caja.x0 : caja.x1;
  const a = horizontal ? [caja.x0, y] : [x, caja.y0], b = horizontal ? [caja.x1, y] : [x, caja.y1];
  const h = estilo.hCota, cl = cajaLocal(u);
  const hasta = Math.max(ladoV[0] < 0 ? caja.x0 - cl.x0 : ladoV[0] > 0 ? cl.x1 - caja.x1 : 0, ladoV[1] < 0 ? caja.y0 - cl.y0 : ladoV[1] > 0 ? cl.y1 - caja.y1 : 0);
  const r = cotaLibre({a, b, afuera: ladoV, desde: 1.5 * h, hasta: Math.max(hasta - h, 2 * h), h, capa: estilo.capaCota, color: estilo.colorCota, etiqueta: etiqueta || largo.toFixed(2), obst, segs});
  return {...r, medida: largo, descripcion: `cota ${largo.toFixed(2)} m (${horizontal ? "horizontal" : "vertical"}) de lo seleccionado`};
}

// Solo las líneas cerca del punto (la búsqueda prueba cientos de posiciones).
function cercanos(segs, p, r) {
  return segs.filter(([a, b]) => Math.min(a[0], b[0]) <= p[0] + r && Math.max(a[0], b[0]) >= p[0] - r && Math.min(a[1], b[1]) <= p[1] + r && Math.max(a[1], b[1]) >= p[1] - r);
}

// Texto en el hueco libre más cercano a un punto (en espiral), centrado.
export function textoLibre({punto, valor, h, capa, obst, segs = [], radioMax = 30, dentro = null}) {
  const prueba = (p) => [text(capa, p, valor, h)];
  const cerca = cercanos(segs, punto, radioMax * 0.8 * h + anchoTexto(valor, h));
  const cabe = (prims) => !dentro || contiene(dentro, cajaDePrimitiva(prims[0]));
  for (let r = 0; r <= radioMax; r++) {
    const n = r ? 8 * r : 1;
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n, p = [punto[0] + Math.cos(ang) * r * 0.8 * h, punto[1] + Math.sin(ang) * r * 0.8 * h];
      if (cabe(prueba(p)) && !choca(prueba(p), obst, h, cerca)) return {prims: prueba(p), libre: true};
    }
  }
  // Sin hueco dentro del plano: el más cercano aunque salga del plano.
  return dentro ? textoLibre({punto, valor, h, capa, obst, segs, radioMax}) : {prims: prueba(punto), libre: false};
}
const contiene = (c, b) => b.x0 >= c.x0 && b.x1 <= c.x1 && b.y0 >= c.y0 && b.y1 <= c.y1;

// Llamada: flecha desde el punto señalado hasta el texto, que va en un hueco libre arriba a la
// derecha (o donde haya sitio), con su línea de apoyo bajo el texto.
export function llamadaLibre({punto, valor, h, capa, obst, segs: todos = [], dentro = null}) {
  const w = anchoTexto(valor, h);
  const segs = cercanos(todos, punto, 24 * h + 2 * w);
  // lado: hacia dónde sigue el texto desde el codo (+1 derecha, −1 izquierda).
  const armar = (dx, dy, lado = dx >= 0 ? 1 : -1) => {
    const codo = [punto[0] + dx, punto[1] + dy], dir = lado;
    const fin = [codo[0] + dir * (w + 0.6 * h), codo[1]];
    const centro = [(codo[0] + fin[0]) / 2, codo[1] + 0.75 * h];
    const v = [codo[0] - punto[0], codo[1] - punto[1]], lv = Math.hypot(...v) || 1, u = [v[0] / lv, v[1] / lv];
    const f = 0.9 * h, rot = (a) => [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[0] * Math.sin(a) + u[1] * Math.cos(a)];
    const [p1, p2] = [rot(0.35), rot(-0.35)].map((q) => [punto[0] + q[0] * f, punto[1] + q[1] * f]);
    return [line(capa, punto, codo), line(capa, codo, fin), line(capa, punto, p1), line(capa, punto, p2), text(capa, centro, valor, h)];
  };
  // Del codo más cercano al más lejano, en 16 direcciones y con el texto a uno u otro lado; las
  // diagonales hacia arriba primero (así lo hace el dibujante).
  const preferencia = (a) => (Math.sin(a) > 0.3 && Math.abs(Math.cos(a)) > 0.3 ? 0 : 1);
  const angulos = Array.from({length: 16}, (_, i) => (Math.PI * 2 * i) / 16).sort((a, b) => preferencia(a) - preferencia(b));
  for (let r = 3; r <= 28; r++) {
    for (const a of angulos) {
      const dx = Math.cos(a) * r * h * 0.8, dy = Math.sin(a) * r * h * 0.8;
      for (const lado of dx >= 0 ? [1, -1] : [-1, 1]) {
        const prims = armar(dx, dy, lado);
        const t = prims[4], tramo = [prims[0].a, prims[0].b];
        if ((!dentro || contiene(dentro, cajaDePrimitiva(t))) && !choca([t], obst, h, segs) && !obst.some((o) => segmentoCruza(tramo[0], tramo[1], crecer(o, -0.05 * h)))) return {prims, libre: true};
      }
    }
  }
  return dentro ? llamadaLibre({punto, valor, h, capa, obst, segs: todos}) : {prims: armar(4 * h * 0.8, 4 * h * 0.6), libre: false};
}

// ---- Dibujar, guardar y volver a dibujar ----
const transformar = (prims, f, s) => prims.map((p) => {
  if (p.type === "line") return {...p, a: f(p.a), b: f(p.b)};
  if (p.type === "pline" || p.type === "hatch") return {...p, points: p.points.map(f)};
  if (p.type === "circle" || p.type === "arc") return {...p, c: f(p.c), r: p.r * s};
  if (p.type === "text") return {...p, at: f(p.at), h: p.h * s};
  return p;
});
const redondear = (prims) => transformar(prims, ([x, y]) => [r3(x), r3(y)], 1).map((p) => (p.type === "text" ? {...p, h: r3(p.h)} : p));

export function dibujarAnotacion(ctx, a, u, {zoom = false} = {}) {
  const prims = transformar(a.prim, (p) => aLamina(u, p), u.escala), k = u.k || 1, marca = `${a.clave}|${a.id}`;
  let z = null;
  if (zoom) {
    const xs = prims.flatMap((p) => (p.type === "line" ? [p.a[0], p.b[0]] : p.type === "text" ? [p.at[0]] : [])), ys = prims.flatMap((p) => (p.type === "line" ? [p.a[1], p.b[1]] : p.type === "text" ? [p.at[1]] : []));
    const m = 3;
    z = {x0: (Math.min(...xs) - m) * k, y0: (Math.min(...ys) - m) * k, x1: (Math.max(...xs) + m) * k, y1: (Math.max(...ys) + m) * k};
  }
  ctx.iniciarGeneracion?.(marca);
  try { ctx.draw(prims, `Agente: ${a.descripcion}`, {unitsPerMeter: k, ...(z ? {zoom: z} : {})}); }
  finally { ctx.cerrarGeneracion?.(marca); }
}

// Tras rehacer las láminas de `clave`: vuelven las anotaciones del ingeniero. Devuelve avisos de las
// que se quedaron sin plano.
export function reaplicarAnotaciones(ctx, clave) {
  const avisos = [];
  const lista = anotacionesDe(ctx);
  lista.forEach((a, i) => {
    if (a.clave !== clave) return;
    const u = planoPorTitulo(ctx.memoria?.ubicacionesPlanos ?? [], a.plano);
    if (!u || sinTildes(u.titulo) !== sinTildes(a.plano)) { avisos.push(`Tu anotación ${i + 1} (${a.descripcion}) no se dibujó: el plano «${a.plano}» ya no está en las láminas.`); return; }
    try { dibujarAnotacion(ctx, a, u); } catch (error) { avisos.push(`Tu anotación ${i + 1} no se pudo dibujar: ${error?.message ?? error}.`); }
  });
  return avisos;
}

export const ANOTACION_SKILLS = [
  {
    name: "anotar_lamina",
    description: "AGREGA a las láminas del agente lo que pide el ingeniero: una COTA entre dos ejes paralelos ('acota entre A y C en el plano de cimentación') o de lo seleccionado ('acota esto'), una NOTA o texto ('pon la nota «ver detalle 1» junto a B/2'), una LLAMADA con flecha a un cruce o a lo seleccionado ('señala la zapata de A/1 con «Z-1 ver cuadro»') o una LÍNEA entre dos cruces. Busca un hueco libre (no pisa cotas, textos ni burbujas), usa la capa y la letra de las cotas de ese plano, y queda guardado: al rehacer las láminas vuelve a su sitio. accion 'listar' muestra las anotaciones y 'quitar' borra las indicadas. Para mover, borrar o reescribir lo que ya está dibujado usa editar_laminas.",
    parameters: {type: "object", properties: {
      accion: {type: "string", enum: ["agregar", "listar", "quitar"], description: "agregar (por defecto), listar o quitar"},
      tipo: {type: "string", enum: ["cota", "texto", "llamada", "linea"], description: "Qué agregar"},
      plano: {type: "string", description: "Parte del título del plano donde va (ej. 'cimentación', 'aligerado', 'cimiento corrido'). Con seleccion no hace falta."},
      ejes: {type: "array", items: {type: "string"}, description: "cota: los dos ejes paralelos (['A','C'] o ['1','4'])"},
      cruces: {type: "array", items: {type: "string"}, description: "texto o llamada: un cruce ('B/2'); linea: dos cruces"},
      seleccion: {type: "boolean", description: "true: sobre lo que el ingeniero tiene seleccionado en el dibujo"},
      direccion: {type: "string", enum: ["horizontal", "vertical"], description: "cota de lo seleccionado: qué medida"},
      lado: {type: "string", enum: ["abajo", "arriba", "izquierda", "derecha"], description: "Dónde va la cota respecto a lo medido"},
      texto: {type: "string", description: "texto o llamada: lo que dice"},
      etiqueta: {type: "string", description: "cota: texto en lugar de la medida (ej. 'VAR.')"},
      numeros: {type: "array", items: {type: "integer"}, description: "quitar: los números de la lista (vacío = todas)"},
    }},
    async run(args, ctx) {
      const lista = anotacionesDe(ctx), accion = args.accion ?? "agregar";
      if (accion === "listar") return {ok: true, sinCambios: true, mensaje: lista.length ? `Tus anotaciones en las láminas: ${lista.map((a, i) => `${i + 1}) ${a.descripcion} en ${a.plano}`).join("; ")}.` : "No has agregado anotaciones a las láminas."};
      if (accion === "quitar") {
        if (!lista.length) return {ok: true, sinCambios: true, mensaje: "No hay anotaciones tuyas que quitar."};
        const nums = (args.numeros ?? []).filter((n) => n >= 1 && n <= lista.length);
        if (args.numeros?.length && !nums.length) return {ok: false, error: `No hay anotaciones con esos números: van del 1 al ${lista.length}.`};
        const quitar = nums.length ? nums.map((n) => lista[n - 1]) : lista;
        const marcas = new Set(quitar.map((a) => `${a.clave}|${a.id}`));
        const ids = (ctx.entidadesDelAgente?.() ?? []).filter((e) => marcas.has(marcaDe(e))).map((e) => e.objectId);
        if (ids.length) ctx.borrarEntidades?.("Agente: quitar anotaciones", ids);
        guardarAnotaciones(ctx, lista.filter((a) => !quitar.includes(a)));
        return {ok: true, mensaje: `Quité ${quitar.length} anotación(es): ${quitar.map((a) => a.descripcion).join("; ")}.`};
      }
      const clave = ctx.memoria?.ultimaGeneracion?.clave;
      const ubicaciones = ctx.memoria?.ubicacionesPlanos ?? [];
      if (!clave || !ubicaciones.some((u) => u.origen)) return {ok: false, error: "Aún no hay láminas del agente en esta sesión: genera (o rehaz) el plano de estructuras y luego te agrego la cota o la nota."};
      const tipo = args.tipo ?? (args.ejes?.length === 2 ? "cota" : args.texto ? "texto" : null);
      if (!tipo) return {ok: false, error: "Dime qué agrego: una cota (entre qué ejes o de lo seleccionado), una nota, una llamada o una línea."};
      const propias = ctx.entidadesDelAgente?.() ?? [];
      // El plano: por su título o por dónde está lo seleccionado.
      let u = null, cajaSel = null;
      if (args.seleccion) {
        const sel = new Set(ctx.seleccion?.() ?? []);
        if (!sel.size) return {ok: false, error: "No hay nada seleccionado en el dibujo: selecciona en la lámina lo que quieres acotar o señalar y vuelve a pedírmelo."};
        const ents = [...propias, ...(ctx.entidadesDelUsuario?.() ?? [])].filter((e) => sel.has(e.objectId));
        const c = cajaDeConjunto(ents);
        if (!c) return {ok: false, error: "No ubiqué lo seleccionado en el dibujo."};
        u = planoEnPunto(ubicaciones, c.centro);
        if (!u) return {ok: false, error: "Lo seleccionado no está dentro de un plano de las láminas: selecciónalo en la lámina (no en la arquitectura)."};
        const a = deDibujo(u, {x: c.x0, y: c.y0}), b = deDibujo(u, {x: c.x1, y: c.y1});
        cajaSel = {x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1])};
      } else {
        if (!args.plano) return {ok: false, error: `Dime en qué plano va. Los que hay: ${ubicaciones.filter(esPlanta).map((x) => x.titulo).slice(0, 10).join("; ")}.`};
        u = planoPorTitulo(ubicaciones, args.plano);
        if (!u) return {ok: false, error: `No encuentro un plano «${args.plano}» en las láminas. Los que hay: ${ubicaciones.map((x) => x.titulo).slice(0, 14).join("; ")}.`};
      }
      const ejes = ctx.memoria?.estructura?.ejesNombrados ?? [];
      const necesitaEjes = !args.seleccion && (tipo === "cota" || args.cruces?.length);
      if (necesitaEjes && !esPlanta(u)) return {ok: false, error: `«${u.titulo}» no es una planta con ejes: ahí selecciona lo que quieres acotar o señalar y pídemelo con «esto».`};
      const estilo = estiloDelPlano(propias, u), obst = obstaculos(propias, u), segs = segmentosDelPlano(propias, u);
      let r;
      if (tipo === "cota") {
        r = args.seleccion ? cotaDeCaja({caja: cajaSel, direccion: args.direccion, lado: args.lado, u, estilo, obst, segs, etiqueta: args.etiqueta})
          : cotaEntreEjes({ejes, nombres: args.ejes, lado: args.lado, u, estilo, obst, segs, etiqueta: args.etiqueta});
      } else if (tipo === "texto" || tipo === "llamada") {
        const valor = String(args.texto ?? "").trim();
        if (!valor) return {ok: false, error: "Dime qué dice la nota."};
        let punto;
        if (cajaSel) punto = [(cajaSel.x0 + cajaSel.x1) / 2, (cajaSel.y0 + cajaSel.y1) / 2];
        else if (args.cruces?.length) { const c = puntoDeCruce(ejes, args.cruces[0]); if (c.error) return {ok: false, error: c.error}; punto = c.punto; }
        else if (tipo === "llamada") return {ok: false, error: "Dime a qué apunta la llamada: un cruce (B/2) o selecciónalo en el dibujo."};
        else { const c = cajaLocal(u); punto = [(c.x0 + c.x1) / 2, c.y0 + 0.15 * (c.y1 - c.y0)]; }
        const h = estilo.hTexto;
        const dentro = cajaLocal(u);
        r = tipo === "texto" ? textoLibre({punto, valor, h, capa: estilo.capaTexto, obst, segs, dentro}) : llamadaLibre({punto, valor, h, capa: estilo.capaTexto, obst, segs, dentro});
        r.descripcion = `${tipo === "texto" ? "nota" : "llamada"} «${valor}»${args.cruces?.length ? ` en ${args.cruces[0]}` : cajaSel ? " junto a lo seleccionado" : ""}`;
      } else if (tipo === "linea") {
        if (args.cruces?.length !== 2) return {ok: false, error: "Dime entre qué dos cruces va la línea (ej. de A/1 a C/1)."};
        const ps = args.cruces.map((c) => puntoDeCruce(ejes, c));
        const mal = ps.find((p) => p.error);
        if (mal) return {ok: false, error: mal.error};
        r = {prims: [line(estilo.capaCota, ps[0].punto, ps[1].punto)], libre: true, descripcion: `línea de ${args.cruces[0]} a ${args.cruces[1]}`};
      } else return {ok: false, error: `No conozco el tipo «${tipo}».`};
      if (r.error) return {ok: false, error: r.error};
      // Notas, llamadas y líneas con el color propio de los textos del plano (las cotas ya traen el suyo).
      const colorTexto = tipo === "cota" ? null : tipo === "linea" ? estilo.colorCota : estilo.colorTexto;
      if (colorTexto) r.prims = r.prims.map((p) => (p.color ? p : {...p, color: colorTexto}));
      // ¿Ya había esa medida acotada en el plano? Se agrega igual (lo pidió), pero se le dice.
      const repetida = tipo === "cota" && !args.etiqueta && propias.some((e) => {
        if (!esTexto(e)) return false;
        const p = e.location ?? e.position;
        return p && p.x >= u.caja.x0 && p.x <= u.caja.x1 && p.y >= u.caja.y0 && p.y <= u.caja.y1 && textoLimpio(e.contents ?? e.textString ?? "").trim() === r.medida.toFixed(2);
      });
      const a = {id: Math.random().toString(36).slice(2, 8), clave, plano: u.titulo, tipo, descripcion: r.descripcion, fecha: hoy(), prim: redondear(r.prims)};
      dibujarAnotacion(ctx, a, u, {zoom: true});
      guardarAnotaciones(ctx, [...lista, a]);
      return {ok: true, mensaje: `Agregué la ${r.descripcion} en «${u.titulo}»${r.libre ? "" : " (no había hueco libre dentro del plano: quedó por fuera, muévela si prefieres)"}.${repetida ? ` Ojo: ese plano ya tenía una cota de ${r.medida.toFixed(2)}; si sobra, «quita la anotación ${lista.length + 1}».` : ""} Queda guardada: si rehaces las láminas vuelve a su sitio; «quita la anotación ${lista.length + 1}» la borra.`, anotacion: lista.length + 1};
    },
  },
];
