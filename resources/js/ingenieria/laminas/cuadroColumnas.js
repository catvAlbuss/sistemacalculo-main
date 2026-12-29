// Cuadro de columnas con el formato del expediente de referencia (módulo XIV):
//
//   ESCALA 1/25 |            CUADRO DE COLUMNAS
//   NIVEL       | CONCRETO   |  C1   |  C2   |  C3
//   1° Piso     | f'c 210    | sección con estribos y varillas
//               | Refuerzo y estribaje | medidas · nØ5/8" · estribaje
//   DESPIECE DE ESTRIBOS     | cada estribo suelto con su gancho
//
// Las columnas en L llevan dos estribos, uno por ala, que se cruzan en la esquina
// (así los dibuja el ingeniero). Todo en unidades de lámina (1 = 1 m a 1/50).

import {L, line, pline, circle, text, cota} from "../cad/primitives.js";
import {CRITERIOS, textoEstribos} from "../criterios/criteriosEstructurales.js";
import {desplazarPoligono} from "../planos/aligeradoPlano.js";
import {refuerzoMinimo} from "./laminaEstructuras.js";
import {anchoTexto} from "./rotulo.js";
import {diametro, ejeDelEstribo, estriboDetallado, llamadaAbanico, varilla} from "./aceroDetalle.js";

const r4 = (v) => Math.round(v * 10000) / 10000;
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const add = (a, b) => ({x: a.x + b.x, y: a.y + b.y});
const cruz = (a, b) => a.x * b.y - a.y * b.x;
const area2 = (pts) => pts.reduce((s, p, i) => s + cruz(p, pts[(i + 1) % pts.length]), 0);

// Contorno sin vértices repetidos ni alineados.
function limpiar(pts) {
  let out = pts.filter((p, i) => Math.hypot(p.x - pts[(i + 1) % pts.length].x, p.y - pts[(i + 1) % pts.length].y) > 1e-4);
  out = out.filter((b, i) => {
    const a = out[(i - 1 + out.length) % out.length], c = out[(i + 1) % out.length];
    const u = sub(b, a), v = sub(c, b);
    return Math.abs(cruz(u, v)) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1) > 0.03;
  });
  return out.length >= 3 ? out : pts;
}

// Estribos de una sección: uno por ala en las L (rectángulos que comparten la
// esquina exterior), uno solo en las demás. Devuelve los contornos de concreto de
// cada estribo; el recubrimiento se descuenta después.
export function alasDeSeccion(contorno) {
  const pts = limpiar(contorno);
  if (pts.length !== 6) return [pts];
  const s = Math.sign(area2(pts)) || 1;
  const i = pts.findIndex((b, j) => s * cruz(sub(b, pts[(j + 5) % 6]), sub(pts[(j + 1) % 6], b)) < 0); // vértice entrante
  if (i < 0) return [pts];
  const v = (j) => pts[(i + j) % 6];
  const o = v(3); // esquina exterior opuesta
  const ala1 = [o, v(4), v(5), add(v(5), sub(o, v(4)))];
  const ala2 = [o, v(2), v(1), add(v(1), sub(o, v(2)))];
  return [ala1, ala2];
}

// Varillas: esquinas de cada estribo (sin repetir) y las que faltan repartidas en los lados.
export function varillasDeSeccion(alas, n, rec) {
  const puntos = [];
  const lados = [];
  for (const ala of alas) {
    let q = ala;
    try { q = desplazarPoligono(ala, -rec); } catch { /* contorno raro */ }
    for (const p of q) if (!puntos.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 0.04)) puntos.push(p);
    q.forEach((a, j) => lados.push({a, b: q[(j + 1) % q.length]}));
  }
  // Las que faltan, repartidas a lo largo de los lados según su largo (como el ingeniero dibuja
  // las 22 varillas de una placa, no solo las esquinas y el centro de cada lado).
  const largo = (l) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
  for (let intento = 0; puntos.length < n && intento < 6; intento++) {
    const faltan = n - puntos.length, total = lados.reduce((s, l) => s + largo(l), 0) || 1;
    const cuota = lados.map((l) => (faltan * largo(l)) / total);
    const k = cuota.map(Math.floor);
    cuota.map((c, j) => [c - Math.floor(c), j]).sort((x, y) => y[0] - x[0]).slice(0, faltan - k.reduce((s, v) => s + v, 0)).forEach(([, j]) => k[j]++);
    const antes = puntos.length;
    lados.forEach((l, j) => {
      const existentes = puntos.filter((o) => {
        const t = ((o.x - l.a.x) * (l.b.x - l.a.x) + (o.y - l.a.y) * (l.b.y - l.a.y)) / (largo(l) ** 2 || 1);
        const d = Math.abs((o.x - l.a.x) * (l.b.y - l.a.y) - (o.y - l.a.y) * (l.b.x - l.a.x)) / (largo(l) || 1);
        return d < 0.02 && t > 0.02 && t < 0.98;
      }).length;
      const m = k[j] + existentes;
      for (let i = 1; i <= m && puntos.length < n; i++) {
        const q = {x: l.a.x + ((l.b.x - l.a.x) * i) / (m + 1), y: l.a.y + ((l.b.y - l.a.y) * i) / (m + 1)};
        if (!puntos.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.045)) puntos.push(q);
      }
    });
    if (puntos.length === antes) break;
  }
  return puntos;
}

// Renglones centrados en (x, yc), cada uno un texto propio, con la letra ajustada para
// que el más largo quepa en `ancho` (sin MTEXT: no se encima con la columna vecina).
// Con `franja` = [yArriba, yAbajo] la lista tampoco se sale por alto: con 9 pisos la columna NIVEL
// subía hasta pisar la escala del encabezado.
function renglones(lineas, x, yc, ancho, hMax, franja = null) {
  const lista = lineas.filter((l) => String(l).trim());
  // Con la holgura del visor (□, Ø y comillas se dibujan más anchos que la estimación).
  let h = Math.min(hMax, ...lista.map((l) => ancho / Math.max(0.1, anchoTexto(l, 1) * 1.2)));
  if (franja) {
    h = Math.min(h, (franja[0] - franja[1]) / (lista.length * 1.45));
    const medio = (lista.length * h * 1.45) / 2;
    yc = Math.max(franja[1] + medio, Math.min(franja[0] - medio, yc));
  }
  const paso = h * 1.45;
  return lista.map((l, i) => text(L.LAMINA, [r4(x), r4(yc + ((lista.length - 1) / 2 - i) * paso)], l, r4(h)));
}

// Esquinas dobladas del estribo: cada vértice se reemplaza por un arco de radio `radio` (m)
// tangente a los dos lados, como se dobla la varilla en obra. Devuelve la polilínea (puntos) y,
// por vértice, los puntos de tangencia y el centro del doblez.
export function contornoDoblado(q, radio, segmentos = 6) {
  const pts = [], dobleces = [];
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const c = q[i], a = q[(i + n - 1) % n], b = q[(i + 1) % n];
    const ua = sub(a, c), ub = sub(b, c);
    const la = Math.hypot(ua.x, ua.y) || 1, lb = Math.hypot(ub.x, ub.y) || 1;
    const va = {x: ua.x / la, y: ua.y / la}, vb = {x: ub.x / lb, y: ub.y / lb};
    const phi = Math.acos(Math.max(-1, Math.min(1, va.x * vb.x + va.y * vb.y))); // ángulo interior
    if (phi < 0.1 || phi > Math.PI - 0.05) { pts.push(c); dobleces.push({t0: c, t1: c, centro: c}); continue; }
    const r = Math.min(radio, 0.3 * Math.min(la, lb) * Math.tan(phi / 2)); // no más que el lado permite
    const dt = r / Math.tan(phi / 2);
    const t0 = {x: c.x + va.x * dt, y: c.y + va.y * dt}, t1 = {x: c.x + vb.x * dt, y: c.y + vb.y * dt};
    const bis = {x: va.x + vb.x, y: va.y + vb.y}, lbis = Math.hypot(bis.x, bis.y) || 1;
    const centro = {x: c.x + (bis.x / lbis) * (r / Math.sin(phi / 2)), y: c.y + (bis.y / lbis) * (r / Math.sin(phi / 2))};
    let a0 = Math.atan2(t0.y - centro.y, t0.x - centro.x), a1 = Math.atan2(t1.y - centro.y, t1.x - centro.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= segmentos; k++) {
      const ang = a0 + (da * k) / segmentos;
      pts.push({x: centro.x + r * Math.cos(ang), y: centro.y + r * Math.sin(ang)});
    }
    dobleces.push({t0, t1, centro});
  }
  return {pts, dobleces};
}

// Dónde cierra cada estribo (sus ganchos), como el detalle del ingeniero: el primero arriba a la
// derecha y, en las L, el segundo en su esquina más alejada del primero (ganchos alternados,
// no apilados en la misma esquina). Devuelve los polígonos con ese vértice primero.
export function cierresAlternados(ejes) {
  const desde = (q, i) => [...q.slice(i), ...q.slice(0, i)];
  const out = [];
  let previo = null;
  for (const q of ejes) {
    const i = previo
      ? q.reduce((m, p, k) => (Math.hypot(p.x - previo.x, p.y - previo.y) > Math.hypot(q[m].x - previo.x, q[m].y - previo.y) ? k : m), 0)
      : q.reduce((m, p, k) => (p.x + p.y > q[m].x + q[m].y ? k : m), 0);
    out.push(desde(q, i));
    previo = previo ?? q[i];
  }
  return out;
}

// Título como lo pone el ingeniero: "CUADRO DE COLUMNA(S)", "CUADRO DE PLACA(S)" o
// "CUADRO DE PLACA Y COLUMNA" según los tipos del cuadro.
export function tituloDelCuadro(secciones) {
  const placas = secciones.filter((c) => c.clase === "placa").length, columnas = secciones.length - placas;
  return placas && columnas ? "CUADRO DE PLACA Y COLUMNA" : placas ? (placas > 1 ? "CUADRO DE PLACAS" : "CUADRO DE PLACA") : columnas === 1 ? "CUADRO DE COLUMNA" : "CUADRO DE COLUMNAS";
}

// Medidas como en el cuadro del ingeniero: L y T con su espesor (1.00x0.60x0.30m),
// el resto lado x lado (0.90x0.90m).
export function medidasDeSeccion(c) {
  const b = Math.max(c.b, c.h), h = Math.min(c.b, c.h);
  // Espesor al módulo de 5 cm si la lectura difiere en 1 cm (0.31 por el encuentro con la columna).
  const e = c.espesor && Math.abs(c.espesor - Math.round(c.espesor / 0.05) * 0.05) <= 0.011 ? Math.round(c.espesor / 0.05) * 0.05 : c.espesor;
  return (c.forma === "L" || c.forma === "T" || c.forma === "U") && e ? `${b.toFixed(2)}x${h.toFixed(2)}x${e.toFixed(2)}m` : `${b.toFixed(2)}x${h.toFixed(2)}m`;
}

const cotaCortaCol = (v) => v.toFixed(2).replace(/^0(?=\.)/, "");

// Cotas de una sección como las pone el ingeniero (".40", ".25"): en un rectángulo, el
// lado de arriba y el de la derecha; en L, T o irregulares, cada lado exterior (no los
// que llegan a una esquina entrante). Por fuera del contorno, alineadas con su lado.
export function cotasDeContorno(contorno, S, {separacion, alto, capa = L.COTAS_E}) {
  const pts = limpiar(contorno);
  const s = Math.sign(area2(pts)) || 1;
  const n = pts.length;
  const entrante = pts.map((b, j) => s * cruz(sub(b, pts[(j - 1 + n) % n]), sub(pts[(j + 1) % n], b)) < 0);
  let lados = pts.map((a, j) => ({a, b: pts[(j + 1) % n], j})).filter(({a, b, j}) => Math.hypot(b.x - a.x, b.y - a.y) > 0.05 && !entrante[j] && !entrante[(j + 1) % n]);
  const rectangulo = n === 4 && pts.every((b, j) => {
    const u = sub(b, pts[(j - 1 + n) % n]), v = sub(pts[(j + 1) % n], b);
    return Math.abs(u.x * v.x + u.y * v.y) < 1e-3 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) + 1e-9;
  });
  if (rectangulo) {
    const medio = (l) => ({x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2});
    const arriba = [...lados].sort((p, q) => medio(q).y - medio(p).y)[0];
    const derecha = [...lados].sort((p, q) => medio(q).x - medio(p).x)[0];
    lados = [arriba, derecha];
  }
  // cota() desplaza hacia la izquierda de a→b: hacia afuera es a la derecha si el contorno gira antihorario.
  return lados.flatMap(({a, b}) => cota(capa, S(a), S(b), -s * separacion, alto, cotaCortaCol(Math.hypot(b.x - a.x, b.y - a.y))));
}

// Formato del despacho (medido en los 44 cuadros de columnas de la biblioteca): secciones a la
// escala real que dice el encabezado (1/25), una celda por tipo tan ancha como su sección pide
// (mínimo 2.2 unidades de lámina), columnas de rótulos de 1.4 y 2.1, filas de título 0.83,
// nombres 0.68, sección ≥ 2.25, refuerzo 0.87 y despiece ≥ 1.55; las placas alargadas se dibujan
// de pie (lado largo vertical), como el ingeniero. En NIVEL van los pisos que cubre ("1° Piso",
// "2° Piso"…). Unidades de lámina (1 = 1 m a 1/50).
export const FORMATO_CUADRO_COLUMNAS = {c0: 1.4, c1: 2.1, titulo: 0.83, nombres: 0.68, seccion: 2.25, refuerzo: 0.87, despiece: 1.55, celdaMin: 2.2, margenCelda: 1.3, margenFila: 1.2};

// Rectángulo alargado (placa) girado 90° alrededor de su centro: el lado largo queda vertical.
export function dePie(c) {
  const pts = limpiar(c.contorno);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (pts.length !== 4 || w <= h * 1.5) return c;
  const g = (p) => ({x: c.x - (p.y - c.y), y: c.y + (p.x - c.x)});
  return {...c, contorno: c.contorno.map(g)};
}

// Tramos rectos de una placa (alas de espesor t): la franja de ancho t hacia adentro de cada lado
// exterior largo que cae entera dentro de la sección; las que caben en otra se descartan. Una U da
// tres tramos, una L dos, una T dos y un rectángulo uno. Cajas alineadas a los ejes, en metros.
function dentroDe(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
export function tramosDePlaca(contorno, t) {
  const pts = limpiar(contorno), s = Math.sign(area2(pts)) || 1;
  const cajas = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], L0 = Math.hypot(b.x - a.x, b.y - a.y);
    if (L0 < 1.5 * t || (Math.abs(b.x - a.x) > 1e-3 && Math.abs(b.y - a.y) > 1e-3)) return;
    const n = {x: (-s * (b.y - a.y)) / L0, y: (s * (b.x - a.x)) / L0}; // hacia adentro
    const punto = (u, v) => ({x: a.x + (b.x - a.x) * u + n.x * t * v, y: a.y + (b.y - a.y) * u + n.y * t * v});
    if (![0.03, 0.5, 0.97].every((u) => [0.25, 0.75].every((v) => dentroDe(punto(u, v), pts)))) return;
    const q = [a, b, punto(1, 1), punto(0, 1)];
    cajas.push({x0: Math.min(...q.map((p) => p.x)), x1: Math.max(...q.map((p) => p.x)), y0: Math.min(...q.map((p) => p.y)), y1: Math.max(...q.map((p) => p.y))});
  });
  const contiene = (A, B) => A.x0 <= B.x0 + 0.01 && A.x1 >= B.x1 - 0.01 && A.y0 <= B.y0 + 0.01 && A.y1 >= B.y1 - 0.01;
  return cajas.filter((B, i) => !cajas.some((A, j) => j !== i && contiene(A, B) && (!contiene(B, A) || j < i)));
}

// Armado de una placa como el cuadro del despacho: en cada tramo, núcleos confinados en sus dos
// extremos (libre o encuentro) y el alma entre ellos con varillas a `separacion` en dos capas
// (una sola si t < 0.20 m). Devuelve los núcleos (cajas) y las varillas de núcleo y de alma.
export function armadoDePlaca(c, {recubrimiento, estribo}) {
  const P = CRITERIOS.placas, t = c.espesor ?? Math.min(c.b, c.h);
  const de = diametro(estribo), dN = diametro(P.barraNucleo), dA = diametro(P.barraAlma);
  const tramos = tramosDePlaca(c.contorno, t);
  if (!tramos.length) return null;
  const Ln = Math.max(P.nucleo, t + 0.3);
  const nucleos = [], almas = [];
  for (const T of tramos) {
    const enX = T.x1 - T.x0 >= T.y1 - T.y0, largo = enX ? T.x1 - T.x0 : T.y1 - T.y0;
    const corte = (a, b) => (enX ? {x0: a, x1: b, y0: T.y0, y1: T.y1} : {x0: T.x0, x1: T.x1, y0: a, y1: b});
    const ini = enX ? T.x0 : T.y0, fin = ini + largo;
    if (largo <= 2 * Ln + P.separacion) { nucleos.push(corte(ini, fin)); continue; }
    nucleos.push(corte(ini, ini + Ln), corte(fin - Ln, fin));
    almas.push({...corte(ini + Ln, fin - Ln), enX});
  }
  // Varillas del núcleo: esquinas y, en cada cara, las necesarias para no pasar de la separación.
  const cerca = (lista, p, d) => lista.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < d);
  const repartir = (a, b, sep) => { const L0 = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(L0 / sep - 1e-6)); return Array.from({length: m + 1}, (_, i) => ({x: a.x + ((b.x - a.x) * i) / m, y: a.y + ((b.y - a.y) * i) / m})); };
  const barrasNucleo = [], porNucleo = [];
  const rN = recubrimiento + de + dN / 2;
  for (const N of nucleos) {
    const q = [{x: N.x0 + rN, y: N.y0 + rN}, {x: N.x1 - rN, y: N.y0 + rN}, {x: N.x1 - rN, y: N.y1 - rN}, {x: N.x0 + rN, y: N.y1 - rN}];
    const propias = [];
    q.forEach((a, i) => { for (const p of repartir(a, q[(i + 1) % 4], P.separacion)) if (!cerca(barrasNucleo, p, 0.045)) { barrasNucleo.push(p); propias.push(p); } });
    porNucleo.push(propias);
  }
  // Alma: dos capas (o una al centro) entre los núcleos, sin repetir las del núcleo.
  const barrasAlma = [], porAlma = [];
  const rA = recubrimiento + de + dA / 2, dos = t >= P.dosCapasDesde - 1e-6;
  for (const A of almas) {
    const capas = A.enX ? (dos ? [A.y0 + rA, A.y1 - rA] : [(A.y0 + A.y1) / 2]) : (dos ? [A.x0 + rA, A.x1 - rA] : [(A.x0 + A.x1) / 2]);
    const propias = [];
    for (const v of capas) {
      const a = A.enX ? {x: A.x0, y: v} : {x: v, y: A.y0}, b = A.enX ? {x: A.x1, y: v} : {x: v, y: A.y1};
      for (const p of repartir(a, b, P.separacion).slice(1, -1)) if (!cerca(barrasNucleo, p, 0.06) && !cerca(barrasAlma, p, 0.045)) { barrasAlma.push(p); propias.push(p); }
    }
    porAlma.push(propias);
  }
  return {nucleos, almas, barrasNucleo, barrasAlma, porNucleo, porAlma, dN, dA, t};
}

// Placa en el cuadro: contorno, núcleos con su estribo detallado, varillas de núcleo y de alma,
// una llamada por grupo (a una varilla de cada núcleo / de cada alma) y su refuerzo y despiece.
function dibujarPlaca(c, a, {S, fs, out, x0, wTipo, xm, y, hT, C}) {
  const P = CRITERIOS.placas, de = diametro(C.estribo);
  const ejes = a.nucleos.map((N) => ejeDelEstribo([{x: N.x0, y: N.y0}, {x: N.x1, y: N.y0}, {x: N.x1, y: N.y1}, {x: N.x0, y: N.y1}], C.recubrimiento, de));
  for (const q of cierresAlternados(ejes)) out.push(...estriboDetallado(q, S, {de, db: a.dN}));
  for (const p of a.barrasNucleo) out.push(varilla(p, a.dN, S, fs));
  for (const p of a.barrasAlma) out.push(varilla(p, a.dA, S, fs));
  out.push(...cotasDeContorno(c.contorno, S, {separacion: hT * 0.16, alto: hT * 0.15}));
  const hL = hT * 0.14, xFinL = r4(x0 + wTipo * 0.97);
  const yMin = Math.min(...c.contorno.map((p) => S(p)[1])), yMax = Math.max(...c.contorno.map((p) => S(p)[1]));
  // Una llamada por grupo, como el ingeniero: a la varilla más cercana a la etiqueta, por fuera de
  // las cotas (arriba los núcleos, abajo el alma).
  const etiquetaN = `${a.barrasNucleo.length}Ø${P.barraNucleo} (NÚCLEOS)`;
  const etiquetaA = `Ø${P.barraAlma}@${P.separacion.toFixed(2)}${a.t >= P.dosCapasDesde ? " (2 CAPAS)" : ""}`;
  for (const [g, etiqueta, arriba] of [[a.barrasNucleo, etiquetaN, true], [a.barrasAlma, etiquetaA, false]]) {
    if (!g.length) continue;
    const wL = anchoTexto(etiqueta, hL) * HOLGURA_VISOR;
    const yG = arriba ? r4(Math.min(y[2] - hL * 1.6, yMax + hT * 0.5)) : r4(Math.max(y[3] + hL * 0.6, yMin - hT * 0.75));
    const quiebre = [r4(xFinL - wL), yG];
    const cercana = g.reduce((m, p) => { const d = (q) => Math.hypot(S(q)[0] - quiebre[0], S(q)[1] - quiebre[1]); return d(p) < d(m) ? p : m; }, g[0]);
    out.push(...llamadaAbanico([cercana], etiqueta, {S, fs, db: arriba ? a.dN : a.dA, quiebre, fin: [xFinL, yG], h: hL}));
  }
  const dims = medidasDeSeccion(c);
  const refuerzo = `${a.barrasNucleo.length}Ø${P.barraNucleo}+${a.barrasAlma.length}Ø${P.barraAlma}`;
  const estribaje = textoEstribos(C.estribo, C.distribucionPorSeccion ? C.distribucionPorSeccion(c) : C.distribucion, a.nucleos.length);
  const [e1, e2] = estribaje.split(/,\s*(?=Rto)/);
  out.push(...renglones([dims, refuerzo, e2 ? `${e1},` : e1, e2 ?? ""], xm, (y[3] + y[4]) / 2, wTipo * 0.9, hT * 0.15));
  // Despiece: un estribo por medida distinta de núcleo (hasta 3), con sus cotas.
  const distintos = [];
  a.nucleos.forEach((N, j) => { const k = [N.x1 - N.x0, N.y1 - N.y0].map((v) => v.toFixed(2)).sort().join("x"); if (!distintos.some((d) => d.k === k)) distintos.push({k, j}); });
  const muestra = distintos.slice(0, 3), ancho1 = wTipo / muestra.length;
  muestra.forEach(({j}, i) => {
    const N = a.nucleos[j];
    const q = [{x: N.x0, y: N.y0}, {x: N.x1, y: N.y0}, {x: N.x1, y: N.y1}, {x: N.x0, y: N.y1}].map((p) => p);
    let ext = q; try { ext = desplazarPoligono(q, -C.recubrimiento); } catch { /* caja simple */ }
    const m = {x: (N.x0 + N.x1) / 2, y: (N.y0 + N.y1) / 2};
    const f = Math.min(fs * 1.2, (ancho1 * 0.5) / Math.max(0.1, N.x1 - N.x0), ((y[4] - y[5]) * 0.5) / Math.max(0.1, N.y1 - N.y0));
    const ex = x0 + ancho1 * (i + 0.5), ey = (y[4] + y[5]) / 2;
    const SE = (p) => [r4(ex + (p.x - m.x) * f), r4(ey + (p.y - m.y) * f)];
    out.push(...estriboDetallado(ejes[j], SE, {de, db: a.dN}));
    out.push(...cotasDeContorno(ext, SE, {separacion: hT * 0.14, alto: hT * 0.14}));
  });
  return {dimensiones: dims, refuerzo, estribos: estribaje, varillas: a.barrasNucleo.length + a.barrasAlma.length};
}

// `diseno` (opcional): por tipo, el armado que dejó verificado Análisis Estructural
// ({n, ratio, aumentado}, ver cad/engine/disenoAgente.js). Un tipo con más acero se dibuja con ese
// número de varillas; uno que cumplió con el mínimo conserva el del cuadro y queda marcado verificado.
// Separación del resto de estribos por piso, solo con el cortante del análisis (cortantes: [{z, Vu (t), b, h}]
// del tipo, de abajo hacia arriba). E.060: no mayor que la requerida por cortante (Vs = Vu/φ − Vc, φ = 0.85
// 9.3.2.3; Vc = 0.17√f'c·bw·d = 0.53√f'c en kg/cm², 11.3.1.1, sin el beneficio de la compresión: lado seguro;
// s = Av·fy·d/Vs, 11.5.7.2) y, en el resto: con muros o dual tipo I (hay placas) ≤ 0.30 m, 16 db, 48 de, la
// menor dimensión y d/2 (21.4.5.4, 7.10.5.2, 11.5.5.1); en pórticos o dual tipo II ≤ 10 db y 0.25 m (21.6.4.5).
// Tope del despacho: 0.25 m (lo más abierto de su cuadro en pisos altos). Sin análisis: null (queda 0.20).
export function restoPorPiso(cortantes, {conPlacas = false, barra = CRITERIOS.columnas.barra, estribo = CRITERIOS.columnas.estribo, fc = CRITERIOS.concreto?.columnas ?? 210, fy = CRITERIOS.acero?.fy ?? 4200} = {}) {
  if (!cortantes?.length) return null;
  const db = diametro(barra), de = diametro(estribo), Av = 2 * Math.PI * (de * 100) ** 2 / 4; // cm², dos ramas
  const valores = cortantes.map(({Vu, V2 = Vu, V3 = Vu, b, h}) => {
    // Cada dirección con su cortante: V2 a lo largo del peralte h (bw = b) y V3 a lo largo del ancho b
    // (bw = h), como los ejes locales de ETABS; sin separar, el mayor en las dos (lado seguro). d/2 solo
    // donde hace falta refuerzo por cortante (Vu > 0.5·φVc, 11.5.6.1).
    const sDir = [[b, h, V2], [h, b, V3]].map(([ancho, alto, Vu]) => {
      const bw = ancho * 100, d = (alto - CRITERIOS.columnas.recubrimiento - de - db / 2) * 100, Vc = 0.53 * Math.sqrt(fc) * bw * d;
      const Vs = Math.max(0, (Vu * 1000) / 0.85 - Vc);
      return Math.min(Vs > 0 ? (Av * fy * d) / Vs / 100 : Infinity, conPlacas && Vu * 1000 > 0.5 * 0.85 * Vc ? d / 200 : Infinity);
    });
    const lim = conPlacas ? Math.min(0.3, 16 * db, 48 * de, Math.min(b, h)) : Math.min(10 * db, 0.25);
    return Math.round(Math.floor(Math.min(...sDir, lim, 0.25) / 0.025 + 1e-9) * 25) / 1000;
  });
  const tramos = [];
  valores.forEach((v, i) => { const u = tramos.at(-1); if (u && Math.abs(u.v - v) < 1e-6) u.hasta = i + 1; else tramos.push({v, desde: i + 1, hasta: i + 1}); });
  const fmt = (v) => (Math.round(v * 1000) / 1000).toFixed(Math.round(v * 1000) % 10 ? 3 : 2);
  const texto = tramos.length === 1 ? `Rto.@${fmt(tramos[0].v)} C/E`
    : `Rto.@${tramos.map((t) => `${fmt(t.v)} (${t.desde === t.hasta ? `${t.desde}°` : `${t.desde}°-${t.hasta}°`} P)`).join(", @")} C/E`;
  return {valores, tramos, texto};
}

export function cuadroColumnas(columnas, {escala = 2, niveles = 1, diseno = null, cortantes = null, conPlacas = false} = {}) {
  const tipos = [];
  for (const c of columnas) {
    const t = tipos.find((x) => x.tipo === c.tipo);
    if (t) { t.cantidad++; t.miembros.push(c); } else tipos.push({tipo: c.tipo, muestra: dePie(c), cantidad: 1, miembros: [c]});
  }
  // Muestra del tipo: la medida más repetida entre sus columnas (en el módulo 8 la C2 son tres de
  // 0.30x0.30 y una lectura de 0.32x0.30; antes se dibujaba la primera que apareciera).
  for (const t of tipos) {
    const clave = (c) => [c.b, c.h].map((v) => Math.round(v * 100)).sort((p, q) => p - q).join("x");
    const cuenta = new Map();
    for (const c of t.miembros) cuenta.set(clave(c), (cuenta.get(clave(c)) ?? 0) + 1);
    const moda = [...cuenta].sort((p, q) => q[1] - p[1])[0]?.[0];
    if (moda && clave(t.muestra) !== moda) t.muestra = dePie(t.miembros.find((c) => clave(c) === moda));
  }
  tipos.sort((a, b) => a.tipo.localeCompare(b.tipo, "es", {numeric: true}));
  const C = CRITERIOS.columnas, F = FORMATO_CUADRO_COLUMNAS;
  const medida = (c) => { const xs = c.contorno.map((p) => p.x), ys = c.contorno.map((p) => p.y); return {w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys)}; };
  const fs = escala; // la escala del encabezado, sin achicar
  const anchos = tipos.map((t) => Math.max(F.celdaMin, medida(t.muestra).w * fs + F.margenCelda));
  // Las placas llevan sus llamadas por fuera de las cotas (con 0.5 la del alma tocaba la cota de abajo).
  const altoSeccion = Math.max(F.seccion, ...tipos.map((t) => medida(t.muestra).h * fs + F.margenFila + (t.muestra.clase === "placa" ? 1 : 0)));
  const c0 = F.c0, c1 = F.c1;
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const filas = [F.titulo, F.nombres, altoSeccion, F.refuerzo, F.despiece];
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f)); // y[0]=H … y[5]=0
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const hT = 1; // altura de referencia de textos (la del cuadro de 6 de alto del módulo XIV)
  const out = [];
  // Marco y líneas.
  out.push(pline(L.LAMINA, [[0, 0], [r4(W), 0], [r4(W), r4(H)], [0, r4(H)]], true));
  out.push(line(L.LAMINA, [0, r4(y[1])], [r4(W), r4(y[1])]));
  out.push(line(L.LAMINA, [c0 + c1, r4(y[2])], [r4(W), r4(y[2])]));
  out.push(line(L.LAMINA, [0, r4(y[3])], [r4(W), r4(y[3])]));
  out.push(line(L.LAMINA, [0, r4(y[4])], [r4(W), r4(y[4])]));
  out.push(line(L.LAMINA, [c0, r4(y[0])], [c0, r4(y[4])]));
  out.push(line(L.LAMINA, [c0 + c1, r4(y[1])], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), r4(y[1])], [r4(inicios[i]), 0]));
  // Rótulos fijos.
  out.push(...renglones(["ESCALA", `1/${Math.round(50 / escala)}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.85, hT * 0.2));
  out.push(text(L.LAMINA, [r4(c0 + (W - c0) / 2), r4((y[0] + y[1]) / 2)], tituloDelCuadro(tipos.map((t) => t.muestra)), Math.min(hT * 0.38, (W - c0) * 0.8 / Math.max(1, anchoTexto(tituloDelCuadro(tipos.map((t) => t.muestra)), 1) * HOLGURA_VISOR))));
  const pisos = Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`);
  out.push(...renglones(["NIVEL", ...pisos], c0 / 2, y[1] - (y[1] - y[3]) * (pisos.length > 2 ? 0.4 : 0.3), c0 * 0.85, hT * 0.28, [y[1], y[3]]));
  out.push(...renglones(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) / 2, c1 * 0.88, hT * 0.24));
  out.push(text(L.LAMINA, [r4(c0 + c1 / 2), r4((y[2] + y[3]) / 2)], String(CRITERIOS.concreto.columnas), hT * 0.32));
  out.push(...renglones(["Refuerzo", "y estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.88, hT * 0.24));
  out.push(...renglones(["DESPIECE DE", "ESTRIBOS"], (c0 + c1) / 2, (y[4] + y[5]) / 2, (c0 + c1) * 0.85, hT * 0.3));

  const resumen = tipos.map((t, i) => {
    const c = t.muestra, d = diseno?.[t.tipo], minimo = refuerzoMinimo(c.area);
    const ref = d?.aumentado && d.n > minimo.n ? {n: d.n, texto: `${d.n}Ø${C.barra}`} : minimo;
    const x0 = inicios[i], wTipo = anchos[i], xm = x0 + wTipo / 2;
    out.push(text(L.LAMINA, [r4(xm), r4((y[1] + y[2]) / 2)], t.tipo, Math.min(hT * 0.42, wTipo * 0.3)));
    // Sección a la escala del encabezado, centrada en su celda (un poco a la izquierda para el
    // rótulo de varillas); alrededor van las cotas de la sección.
    const cx = xm - Math.min(wTipo * 0.08, 0.25), cy = (y[2] + y[3]) / 2;
    const S = (p) => [r4(cx + (p.x - c.x) * fs), r4(cy + (p.y - c.y) * fs)];
    out.push(pline(L.COLUMNAS, c.contorno.map(S), true));
    // Placa: núcleos y alma (no una columna de 1 % de cuantía con todas las varillas iguales).
    const armado = c.clase === "placa" ? armadoDePlaca(c, {recubrimiento: C.recubrimiento, estribo: C.estribo}) : null;
    if (armado) return {tipo: t.tipo, cantidad: t.cantidad, ...dibujarPlaca(c, armado, {S, fs, out, x0, wTipo, xm, y, hT, C})};
    // Acero como el detalle del ingeniero: estribo a doble línea con dobleces y ganchos a 135°,
    // varillas al diámetro real tangentes al estribo (dentro de los dobleces).
    const de = diametro(C.estribo), db = diametro(C.barra);
    const alas = alasDeSeccion(c.contorno);
    const estribos = alas.map((a) => { try { return desplazarPoligono(a, -C.recubrimiento); } catch { return a; } }); // cara exterior
    const ejes = cierresAlternados(alas.map((a) => ejeDelEstribo(a, C.recubrimiento, de)));
    for (const q of ejes) out.push(...estriboDetallado(q, S, {de, db}));
    const varillas = varillasDeSeccion(alas, ref.n, C.recubrimiento + de + db / 2);
    for (const p of varillas) out.push(varilla(p, db, S, fs));
    out.push(...cotasDeContorno(c.contorno, S, {separacion: hT * 0.16, alto: hT * 0.15}));
    // Llamadas en abanico: las varillas de la mitad de arriba a una etiqueta arriba a la derecha
    // y las de abajo a otra abajo; el texto termina dentro de su celda.
    const hL = hT * 0.14, xFinL = r4(x0 + wTipo * 0.97);
    const grupos = [varillas.filter((p) => p.y >= c.y), varillas.filter((p) => p.y < c.y)].filter((g) => g.length);
    const yMin = Math.min(...c.contorno.map((p) => S(p)[1])), yMax = Math.max(...c.contorno.map((p) => S(p)[1]));
    grupos.forEach((g, k) => {
      const etiqueta = `${g.length}Ø${C.barra}`, wL = anchoTexto(etiqueta, hL) * HOLGURA_VISOR;
      const yG = k === 0 ? r4(Math.min(y[2] - hT * 0.25, yMax + hT * 0.3)) : r4(Math.max(y[3] + hL * 0.6, yMin - hT * 0.42));
      const xIni = r4(xFinL - wL);
      out.push(...llamadaAbanico(g, etiqueta, {S, fs, db, quiebre: [xIni, yG], fin: [xFinL, yG], h: hL}));
    });
    // Refuerzo y estribaje.
    const n = alas.length;
    const dims = medidasDeSeccion(c);
    // El resto por piso, solo si el análisis lo justifica (restoPorPiso); si no, el del despacho en todos.
    const porPiso = restoPorPiso(cortantes?.[t.tipo], {conPlacas});
    const estribaje = textoEstribos(C.estribo, C.distribucionPorSeccion ? C.distribucionPorSeccion(c) : C.distribucion, n).replace(/Rto\.@[\d.]+ C\/E/, (x) => porPiso?.texto ?? x);
    const [e1, e2] = estribaje.split(/,\s*(?=Rto)/);
    out.push(...renglones([dims, ref.texto, e2 ? `${e1},` : e1, e2 ?? ""], xm, (y[3] + y[4]) / 2, wTipo * 0.9, hT * 0.15));
    // Despiece: cada estribo suelto, uno al lado del otro.
    const ancho1 = wTipo / n;
    estribos.forEach((q, j) => {
      const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
      const m = {x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2};
      const f = Math.min(escala * 1.2, (ancho1 * 0.5) / Math.max(0.1, Math.max(...xs) - Math.min(...xs)), ((y[4] - y[5]) * 0.5) / Math.max(0.1, Math.max(...ys) - Math.min(...ys)));
      const ex = x0 + ancho1 * (j + 0.5), ey = (y[4] + y[5]) / 2;
      const SE = (p) => [r4(ex + (p.x - m.x) * f), r4(ey + (p.y - m.y) * f)];
      out.push(...estriboDetallado(ejes[j], SE, {de, db}));
      out.push(...cotasDeContorno(q, SE, {separacion: hT * 0.14, alto: hT * 0.14}));
    });
    return {tipo: t.tipo, cantidad: t.cantidad, dimensiones: dims, refuerzo: ref.texto, estribos: estribaje, varillas: varillas.length,
      ...(d && d.n > 0 ? {verificado: {ratio: d.ratio, ratioOriginal: d.ratioOriginal, aumentado: ref !== minimo, cumple: d.cumple, minimo: minimo.texto}} : {})};
  });
  return {filas: resumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

// Cuadro de columnetas con el formato del expediente: una columna por código (pa, pb…)
// con la sección, sus medidas (".20", ".13"), varillas de 3/8" con su llamada en cada
// cara ("2Ø3/8\""), estribo de 1/4" con gancho, y el refuerzo y estribaje.
// Las secciones van a 1/25, la escala de todos los cuadros de columnetas del despacho, y el
// encabezado lo dice. Unidades de lámina (1 = 1 m a 1/50).
// El visor dibuja algo más ancho que la estimación de anchoTexto: margen para no encimar.
const HOLGURA_VISOR = 1.15;
const cotaCorta = (v) => v.toFixed(2).replace(/^0(?=\.)/, "");

// disenos: Map(código → diseño E.070 de ese tipo: {barras: {n, barra}, estribo, distribucion}); sin él, el
// criterio del despacho (CRITERIOS.columnetas) como siempre.
export function cuadroColumnetas(columnetas, {alto = 2.9, niveles = 1, disenos = null} = {}) {
  const tipos = [];
  for (const c of columnetas) {
    if (!c.codigo) continue;
    const t = tipos.find((x) => x.codigo === c.codigo);
    if (t) t.cantidad++; else tipos.push({codigo: c.codigo, muestra: c, cantidad: 1});
  }
  if (!tipos.length) return null;
  tipos.sort((a, b) => a.codigo.localeCompare(b.codigo));
  const CT = CRITERIOS.columnetas;
  const H = alto;
  // Formato del despacho (37 cuadros de columnetas de la biblioteca): rótulos de 1.0 y 1.3,
  // filas de título 0.5, códigos 0.4, sección 1.4 y refuerzo 0.6 (en 2.9 de alto), secciones a
  // 1/25 como dice su encabezado y celdas según el largo de la columneta (mínimo 1.6).
  const c0 = 1.0, c1 = 1.3;
  const filas = [0.5, 0.4, 1.4, 0.6].map((f) => (f * H) / 2.9);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f));
  const hT = H / 2.9 * 0.3;
  const CT0 = CRITERIOS.columnetas;
  const medidas = tipos.map((t) => ({b: Math.max(t.muestra.b, t.muestra.h), h: Math.min(t.muestra.b, t.muestra.h)}));
  // Cada celda se reparte sin encimar nada: margen | llamadas "2Ø3/8\"" | sección | cota | margen.
  // La letra de cotas y llamadas baja solo si las llamadas apiladas (una por par de varillas)
  // no entran en el alto de la fila.
  const filaSeccion = y[2] - y[3];
  // Refuerzo de cada tipo: el del diseño (E.070 Art. 27) o el del despacho.
  const armadoDe = (t, b) => { const d = disenos?.get?.(t.codigo); return d ? {porCara: Math.max(2, d.barras.n / 2), barra: d.barras.barra, estribo: d.estribo ?? "6mm", distribucion: d.distribucion, diseno: true} : {porCara: CT0.varillasPorCara(b), barra: CT0.barra, estribo: CT0.estribo, distribucion: CT0.distribucion, diseno: false}; };
  const armados = tipos.map((t, i) => armadoDe(t, medidas[i].b));
  const maxPares = Math.max(...armados.map((a) => a.porCara));
  const llamadaMax = armados.map((a) => `2Ø${a.barra}`).sort((x, y) => y.length - x.length)[0];
  const fijoDe = (h) => h * 0.8 + anchoTexto(llamadaMax, h) * HOLGURA_VISOR + h * 1.2 + h * 2.6;
  const hc = Math.min(hT * 0.4, (filaSeccion * 0.86) / (maxPares * 1.7));
  const margen = hc * 0.4;
  const anchoLlamada = anchoTexto(llamadaMax, hc) * HOLGURA_VISOR;
  const anchoCota = hc * 2.6;
  const fijo = fijoDe(hc);
  const den = 25, fs = 50 / den;
  const anchos = medidas.map((m) => Math.max(fijo + m.b * fs, 1.6, 2.4 * m.b + 1.1));
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const out = [];
  out.push(pline(L.LAMINA, [[0, 0], [W, 0], [W, H], [0, H]], true));
  out.push(line(L.LAMINA, [0, y[1]], [W, y[1]]), line(L.LAMINA, [c0 + c1, y[2]], [W, y[2]]), line(L.LAMINA, [c0, y[3]], [W, y[3]]));
  out.push(line(L.LAMINA, [c0, y[0]], [c0, 0]), line(L.LAMINA, [c0 + c1, y[1]], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), y[1]], [r4(inicios[i]), 0]));
  // Encabezados ajustados al ancho de su columna (en el visor la letra es más ancha).
  const ajusta = (lineas, x, yc, ancho, hMax, franja) => renglones(lineas, x, yc, ancho / HOLGURA_VISOR, hMax, franja);
  out.push(...ajusta(["ESCALA", `1/${den}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.8, hT * 0.42));
  out.push(text(L.LAMINA, [c0 + (W - c0) / 2, (y[0] + y[1]) / 2], "CUADRO DE COLUMNETAS", Math.min(hT * 0.85, (W - c0) * 0.8 / (anchoTexto("CUADRO DE COLUMNETAS", 1) * HOLGURA_VISOR))));
  out.push(...ajusta(["NIVEL", ...Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`)], c0 / 2, (y[1] + y[3]) / 2, c0 * 0.8, hT * 0.55, [y[1], y[3]]));
  out.push(...ajusta(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) * 0.5 - hT * 0.55, c1 * 0.84, hT * 0.45));
  out.push(text(L.LAMINA, [c0 + c1 / 2, (y[2] + y[3]) / 2 - hT * 0.6], String(CRITERIOS.concreto.columnetas), hT * 0.7));
  out.push(...ajusta(["Refuerzo y", "estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.84, hT * 0.48));
  const resumen = tipos.map((t, i) => {
    const {b, h: hh} = medidas[i];
    const x0 = inicios[i], wTipo = anchos[i], xm = x0 + wTipo / 2;
    out.push(text(L.LAMINA, [xm, (y[1] + y[2]) / 2], t.codigo, Math.min(hT * 0.8, wTipo * 0.5)));
    // Sección a continuación de las llamadas (a su izquierda), centrada en lo que queda.
    const izq = x0 + margen + anchoLlamada + hc * 1.2;
    const cx = izq + (wTipo - margen - anchoCota - (izq - x0) - b * fs) / 2 + (b * fs) / 2;
    const cy = (y[2] + y[3]) / 2 - hc * 0.6;
    const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs);
    out.push(pline(L.COLUMNAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
    // Estribo de 1/4" a doble línea con ganchos y varillas de 3/8" al diámetro real, tangentes.
    const A = armados[i];
    const r = CT.recubrimiento, de = diametro(A.estribo), db = diametro(A.barra);
    const e = r + de / 2; // eje del estribo
    const est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
    const SX = (p) => [X(p.x), Y(p.y)];
    out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db})); // cierra arriba a la derecha
    const n = A.porCara;
    const v = r + de + db / 2; // centro de las varillas a la cara
    const xb = (j) => -b / 2 + v + (j * (b - 2 * v)) / Math.max(1, n - 1);
    const caras = [hh / 2 - v, -hh / 2 + v];
    for (let j = 0; j < n; j++) for (const yy of caras) out.push(varilla({x: xb(j), y: yy}, db, SX, fs));
    // Medidas de la sección (".20" arriba, ".13" a la derecha), como el ingeniero.
    out.push(...cota(L.COTAS_E, [X(-b / 2), Y(hh / 2)], [X(b / 2), Y(hh / 2)], hc * 1.1, hc, cotaCorta(b)));
    out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, cotaCorta(hh)));
    // Llamadas como el ingeniero: una "2Ø3/8\"" por cada par de varillas (las dos caras),
    // apiladas a la izquierda con 1.7 alturas de letra entre renglones (no se tocan),
    // centradas en la sección y sin salir de la fila; cada una con su línea hasta su par.
    const llamada = `2Ø${A.barra}`;
    const paso = hc * 1.7;
    const techo = y[2] - hc * 1.6, piso = y[3] + hc * 0.5;
    const arriba = Math.min(techo, Math.max(piso + (n - 1) * paso, cy + ((n - 1) * paso) / 2));
    const xFin = r4(x0 + margen);
    const xe = r4(xFin + anchoLlamada + hc * 0.4);
    for (let j = 0; j < n; j++) {
      const yTxt = r4(arriba - j * paso);
      out.push(line(L.COTAS_E, [X(xb(j)), Y(caras[1])], [xe, yTxt]), line(L.COTAS_E, [xe, yTxt], [xFin, yTxt]));
      out.push(text(L.COTAS_E, [xFin, r4(yTxt + hc * 0.3)], llamada, hc, 0, "izq"));
    }
    const total = 2 * n;
    const refuerzo = `${total}Ø${A.barra}`;
    const estribaje = textoEstribos(A.estribo, A.distribucion);
    // Refuerzo y estribaje: tres renglones que caben en el ancho de la celda.
    const renglon2 = `□ ${A.estribo}Ø: ${A.distribucion.split(", Rto")[0]},`;
    const renglon3 = `Rto.@${A.distribucion.split("Rto.@")[1] ?? "0.20 C/E"}`;
    out.push(...renglones([refuerzo, renglon2, renglon3], xm, (y[3] + y[4]) / 2, (wTipo * 0.9) / HOLGURA_VISOR, hT * 0.36));
    return {codigo: t.codigo, cantidad: t.cantidad, medida: `${hh.toFixed(2)}x${b.toFixed(2)}`, refuerzo, estribos: estribaje, escala: `1/${den}`, ...(A.diseno ? {diseno: "E.070", barras: total, barra: A.barra, estribo: A.estribo, distribucion: A.distribucion} : {})};
  });
  return {filas: resumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

const anchoAprox = (s) => [...String(s)].reduce((a, ch) => a + (/[A-Z0-9@]/.test(ch) ? 0.68 : /[ .,:;'"]/.test(ch) ? 0.3 : 0.55), 0) * 0.55;

// Cuadro de vigas como el despacho ("CUADRO DE VIGA (30x40cm)", "(30x60cm)", "VIGA BORDE",
// "VIGA CHATA"): una columna por sección de viga del modelo, con la sección a 1/25, sus varillas
// arriba y abajo, el estribo con ganchos, sus medidas y el refuerzo y estribaje. Armado:
//   peraltadas: el corrido aprendido del despacho (armado.barras Ø armado.barra) y el estribo de vigas;
//   chatas y de borde (peralte < 0.35 m): 4Ø1/2" con estribo de 3/8" 1@0.05, 4@0.10, Rto.@0.20 C/E,
//   como el ingeniero. Es predimensionamiento: el diseño por flexión y cortante lo verifica el ingeniero.
const CHATA = {barras: 4, barra: '1/2"', estribo: '3/8"', distribucion: "1@0.05, 4@0.10, Rto.@0.20 C/E"};
const cm = (v) => Math.round(v * 100);
// diseno: {"0.30x0.60": {corridas, estribo, distribucion, …}} (diseno/viga.js); los bastones van en los pórticos.
export function cuadroVigas(vigas, {niveles = 1, armado = {barras: 6, barra: '5/8"'}, diseno = null} = {}) {
  const tipos = [];
  for (const v of vigas ?? []) {
    if (!(v?.b > 0 && v?.h > 0)) continue;
    const b = Math.round(v.b / 0.05) * 0.05, h = Math.round(v.h / 0.05) * 0.05;
    let t = tipos.find((x) => Math.abs(x.b - b) < 1e-6 && Math.abs(x.h - h) < 1e-6);
    if (!t) tipos.push(t = {b, h, codigos: new Set(), cantidad: 0});
    t.cantidad++;
    if (v.tipo) t.codigos.add(String(v.tipo));
  }
  if (!tipos.length) return null;
  tipos.sort((p, q) => q.h - p.h || q.b - p.b);
  const V = CRITERIOS.vigas;
  const disenada = (t) => diseno?.[`${t.b.toFixed(2)}x${t.h.toFixed(2)}`];
  // Secundarias (chatas, volado, internas): el mayor de las de esa sección.
  const secundaria = (t) => (vigas ?? []).filter((q) => q.secundaria?.sup && q.secundaria?.inf && Math.abs(q.b - t.b) < 0.01 && Math.abs(q.h - t.h) < 0.01).map((q) => q.secundaria).sort((p, q) => q.sup.As + q.inf.As - p.sup.As - p.inf.As)[0];
  const armadoDe = (t) => (!disenada(t) && secundaria(t) ? (({sup, inf, estribo, distribucion}) => { const m = sup.As >= inf.As ? sup : inf; return {barras: 2 * m.n, barra: m.barra, estribo, distribucion}; })(secundaria(t)) : disenada(t) ? {barras: 2 * disenada(t).corridas.n, barra: disenada(t).corridas.barra, estribo: disenada(t).estribo, distribucion: disenada(t).distribucion} : t.h < 0.35 ? CHATA : {barras: Math.max(4, armado.barras ?? 6), barra: armado.barra ?? '5/8"', estribo: V.estribo, distribucion: V.distribucion});
  const den = 25, fs = 50 / den;
  // Filas: título, nombre de la sección, sección (alto según la viga más peraltada), refuerzo.
  const hMax = Math.max(...tipos.map((t) => t.h));
  const filas = [0.5, 0.55, Math.max(1.4, hMax * fs + 0.7), 0.75];
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f));
  const hT = 0.3, hc = 0.09;
  const c0 = 1.0, c1 = 1.3;
  const anchoLlamada = anchoTexto(`3Ø${armado.barra ?? '5/8"'}`, hc) * HOLGURA_VISOR;
  const anchos = tipos.map((t) => Math.max(1.9, 0.12 + anchoLlamada + 0.15 + t.b * fs + hc * 4));
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const out = [];
  out.push(pline(L.LAMINA, [[0, 0], [W, 0], [W, H], [0, H]], true));
  out.push(line(L.LAMINA, [0, y[1]], [W, y[1]]), line(L.LAMINA, [c0 + c1, y[2]], [W, y[2]]), line(L.LAMINA, [c0, y[3]], [W, y[3]]));
  out.push(line(L.LAMINA, [c0, y[0]], [c0, 0]), line(L.LAMINA, [c0 + c1, y[1]], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), y[1]], [r4(inicios[i]), 0]));
  const ajusta = (lineas, x, yc, ancho, hm, franja) => renglones(lineas, x, yc, ancho / HOLGURA_VISOR, hm, franja);
  out.push(...ajusta(["ESCALA", `1/${den}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.8, hT * 0.42));
  out.push(text(L.LAMINA, [c0 + (W - c0) / 2, (y[0] + y[1]) / 2], "CUADRO DE VIGAS", Math.min(hT * 0.85, (W - c0) * 0.8 / (anchoTexto("CUADRO DE VIGAS", 1) * HOLGURA_VISOR))));
  out.push(...ajusta(["NIVEL", ...Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`)], c0 / 2, (y[1] + y[3]) / 2, c0 * 0.8, hT * 0.55, [y[1], y[3]]));
  out.push(...ajusta(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) * 0.5, c1 * 0.84, hT * 0.45));
  out.push(text(L.LAMINA, [c0 + c1 / 2, (y[2] + y[3]) / 2], String(CRITERIOS.concreto.vigas), hT * 0.7));
  out.push(...ajusta(["Refuerzo y", "estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.84, hT * 0.48));
  const filasResumen = tipos.map((t, i) => {
    const A = armadoDe(t);
    const x0 = inicios[i], w = anchos[i], xm = x0 + w / 2;
    const nombre = t.h < 0.35 ? (t.codigos.has("VCH") ? "VIGA CHATA" : "VIGA BORDE") : "VIGA";
    const codigos = [...t.codigos].filter((c) => !/^V(IGA)?$/i.test(c)).slice(0, 3).join(", ");
    out.push(...ajusta([`${nombre} (${cm(t.b)}x${cm(t.h)}cm)`, ...(codigos ? [codigos] : [])], xm, (y[1] + y[2]) / 2, w * 0.92, hT * 0.4));
    // Sección: a la derecha de las llamadas, centrada en lo que queda de la celda.
    const izq = x0 + 0.12 + anchoLlamada + 0.15;
    const cx = izq + (x0 + w - hc * 3 - izq) / 2, cy = (y[2] + y[3]) / 2;
    const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs);
    const b = t.b, hh = t.h;
    out.push(pline(L.VIGAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
    const r = V.recubrimiento, de = diametro(A.estribo), db = diametro(A.barra);
    const e = r + de / 2;
    const est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
    const SX = (p) => [X(p.x), Y(p.y)];
    out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db}));
    const porCara = Math.max(2, Math.ceil(A.barras / 2));
    const v = r + de + db / 2;
    const xb = (j) => -b / 2 + v + (j * (b - 2 * v)) / Math.max(1, porCara - 1);
    const caras = [hh / 2 - v, -hh / 2 + v];
    for (const yy of caras) for (let j = 0; j < porCara; j++) out.push(varilla({x: xb(j), y: yy}, db, SX, fs));
    out.push(...cota(L.COTAS_E, [X(-b / 2), Y(hh / 2)], [X(b / 2), Y(hh / 2)], hc * 1.1, hc, cotaCorta(b)));
    out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, cotaCorta(hh)));
    // Llamadas a la izquierda: arriba y abajo, cada una con su línea a la primera varilla de su cara.
    const llamada = `${porCara}Ø${A.barra}`;
    const conBastones = (vigas ?? []).some((q) => q.armado && Math.abs(q.b - t.b) < 0.01 && Math.abs(q.h - t.h) < 0.01 && [q.armado.sup.izq, q.armado.sup.der, q.armado.inf.med, q.armado.inf.izq, q.armado.inf.der].some((x) => x.n > 0));
    const xFin = r4(x0 + 0.12), xe = r4(xFin + anchoLlamada + hc * 0.3);
    for (const [k, yy] of caras.entries()) {
      const yTxt = r4(Y(yy) + (k === 0 ? hc * 0.9 : -hc * 0.9));
      out.push(line(L.COTAS_E, [X(xb(0)), Y(yy)], [xe, yTxt]), line(L.COTAS_E, [xe, yTxt], [xFin, yTxt]));
      out.push(text(L.COTAS_E, [xFin, r4(yTxt + hc * 0.3)], llamada, hc, 0, "izq"));
    }
    const refuerzo = `${porCara * 2}Ø${A.barra}${conBastones ? " + bastones" : ""}`;
    const [inicio, resto] = A.distribucion.split(", Rto");
    out.push(...renglones([refuerzo, `□ ${A.estribo}Ø: ${inicio},`, `Rto${resto ?? ".@0.20 C/E"}`], xm, (y[3] + y[4]) / 2, (w * 0.9) / HOLGURA_VISOR, hT * 0.36));
    return {seccion: `${cm(t.b)}x${cm(t.h)}`, cantidad: t.cantidad, codigos: [...t.codigos], refuerzo, estribos: textoEstribos(A.estribo, A.distribucion), escala: `1/${den}`};
  });
  return {filas: filasResumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

// Cortes de vigas (observación del ingeniero, 08/12): por cada sección de viga con bastones, el
// CORTE 1-1 en el apoyo (corridas + bastones superiores) y el CORTE 2-2 al centro de la luz (corridas
// + bastones inferiores), con las barras del despiece (diseno/viga.js) de su tramo más armado. Sección a
// 1/25 (metros, como los demás cortes). Las marcas 1-1 y 2-2 van en los pórticos.
// Cortes de vigas numerados como el ingeniero: cada corte es lo que se ve del acero en ese punto. En el
// apoyo (corridas + bastones de arriba) no se ve lo mismo que al centro (corridas + bastones de abajo):
// el tramo lleva «1 · 2 · 1»; si el acero no cambia a lo largo, un solo corte y «1 · 1 · 1». El número es
// global (mismo acero, mismo número en todos los pórticos). Devuelve {tipos, porSeccion: Map "bxh" →
// {apoyo, centro}} para que el pórtico ponga las marcas con el número de su corte.
export function numeracionCortes(vigas, {diseno = null, maximo = 4} = {}) {
  const grupos = new Map();
  for (const q of vigas ?? []) {
    if (!(q?.b > 0 && q?.h > 0) || !q.armado?.corridas) continue;
    const k = `${q.b.toFixed(2)}x${q.h.toFixed(2)}`;
    (grupos.get(k) ?? grupos.set(k, []).get(k)).push(q);
  }
  const suma = (gs) => gs.filter((g) => g.n > 0);
  const tipos = [];
  for (const [k, qs] of grupos) {
    const arm = qs.map((q) => q.armado);
    const corr = arm[0].corridas;
    const apoyo = arm.map((a) => [a.sup?.izq, a.sup?.der].filter(Boolean).sort((p, r) => (r.n ?? 0) - (p.n ?? 0))[0]).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const apoyoInf = arm.map((a) => [a.inf?.izq, a.inf?.der].filter(Boolean).sort((p, r) => (r.n ?? 0) - (p.n ?? 0))[0]).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const centro = arm.map((a) => a.inf?.med).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const bast = (g) => (g?.n > 0 && g.largo !== 0 ? g : null);
    const sup1 = suma([corr, bast(apoyo)].filter(Boolean)), inf1 = suma([corr, bast(apoyoInf)].filter(Boolean));
    const sup2 = suma([corr]), inf2 = suma([corr, bast(centro)].filter(Boolean));
    const d = diseno?.[k];
    const igual = !bast(apoyo) && !bast(centro) && !bast(apoyoInf);
    tipos.push({k, b: qs[0].b, h: qs[0].h, codigos: [...new Set(qs.map((q) => q.tipo).filter(Boolean))].slice(0, 3), igual, partes: igual ? [["TODO EL TRAMO", sup1, inf1]] : [["APOYO", sup1, inf1], ["CENTRO DE LUZ", sup2, inf2]],
      estribo: d?.estribo ?? CRITERIOS.vigas.estribo, distribucion: d?.distribucion ?? CRITERIOS.vigas.distribucion});
  }
  tipos.sort((p, q) => q.h - p.h || q.b - p.b);
  const dibujados = tipos.slice(0, maximo), porSeccion = new Map();
  let n = 0;
  for (const t of dibujados) {
    t.cortes = t.partes.map(([donde, sup, inf]) => { n++; return [`${n}-${n}`, donde, sup, inf, String(n)]; });
    porSeccion.set(t.k, {apoyo: t.cortes[0][4], centro: t.cortes.at(-1)[4]});
  }
  return {tipos: dibujados, porSeccion};
}

export function cortesVigas(vigas, {diseno = null} = {}) {
  const {tipos} = numeracionCortes(vigas, {diseno});
  if (!tipos.length) return null;
  const fs = 1, hc = 0.05, out = [], filas = [];
  const texto = (g) => g.map((x) => `${x.n}Ø${x.barra}`).join(" + ");
  let x = 0;
  for (const t of tipos.slice(0, 4)) {
    // Una sección de un solo corte lleva el título de la viga en un solo ancho: más ancho para que entre.
    const w = Math.max(t.cortes.length === 1 ? 1.3 : 0.85, t.b + 0.6), r = CRITERIOS.vigas.recubrimiento, de = diametro(t.estribo);
    for (const [i, [nombre, donde, sup, inf]] of t.cortes.entries()) {
      const cx = x + w / 2 + i * w, cy = t.h / 2 + 0.58;
      const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs), SX = (p) => [X(p.x), Y(p.y)];
      const b = t.b, hh = t.h;
      out.push(pline(L.VIGAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
      const e = r + de / 2, est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
      const dbMax = Math.max(...[...sup, ...inf].map((g) => diametro(g.barra)));
      out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db: dbMax}));
      // Barras de cada cara: las corridas en las esquinas y los bastones entre ellas; si no entran en
      // una capa (separación libre ≥ 2.5 cm, E.060 7.6.1), la segunda capa a 2.5 cm.
      const cara = (grupo, signo) => {
        const lista = grupo.flatMap((g) => Array.from({length: g.n}, () => diametro(g.barra)));
        const orden = [...lista.slice(0, 2), ...lista.slice(2)];
        const libre = b - 2 * (r + de);
        const porCapa = Math.max(2, Math.floor((libre + 0.025) / (Math.max(...orden) + 0.025) + 1e-9));
        orden.forEach((db, j) => {
          const capa = Math.floor(j / porCapa), enCapa = Math.min(porCapa, orden.length - capa * porCapa), k = j % porCapa;
          const v = r + de + db / 2 + capa * (db + 0.025);
          const xx = enCapa === 1 ? 0 : -b / 2 + r + de + db / 2 + (k * (libre - db)) / (enCapa - 1);
          out.push(varilla({x: xx, y: signo * (hh / 2 - v)}, db, SX, fs));
        });
      };
      cara(sup, 1); cara(inf, -1);
      out.push(...cota(L.COTAS_E, [X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], -hc * 1.1, hc, b.toFixed(2).replace(/^0/, "")));
      out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, hh.toFixed(2).replace(/^0/, "")));
      out.push(text(L.COTAS_E, [cx, Y(hh / 2) + hc * 1.2], texto(sup), hc));
      out.push(text(L.COTAS_E, [cx, Y(-hh / 2) - hc * 3.4], texto(inf), hc));
      out.push(text(L.LAMINA, [cx, 0.2], `CORTE ${nombre}`, hc * 1.6), text(L.LAMINA, [cx, 0.09], donde, hc * 0.9));
    }
    const xm = x + (t.cortes.length * w) / 2;
    out.push(text(L.LAMINA, [xm, t.h + 0.96], `VIGA ${Math.round(t.b * 100)}x${Math.round(t.h * 100)} cm${t.codigos.length ? ` (${t.codigos.join(", ")})` : ""}`, hc * 1.4));
    out.push(text(L.COTAS_E, [xm, t.h + 0.83], `□ ${t.estribo}Ø: ${t.distribucion}`, hc));
    filas.push({seccion: `${Math.round(t.b * 100)}x${Math.round(t.h * 100)}`, cortes: t.cortes.map(([n, , s, i]) => `${n}: sup ${texto(s)}, inf ${texto(i)}`)});
    x += t.cortes.length * w + 0.15;
  }
  const H = Math.max(...tipos.slice(0, 4).map((t) => t.h)) + 1.06;
  return {filas, contenido: {titulo: "CORTES DE VIGAS", primitivas: out, marco: {x0: -0.1, y0: 0, x1: r4(x), y1: r4(H)}}};
}
