// Ningún rótulo encima de otro: los textos fijos (ejes, cotas, niveles, títulos) se
// quedan donde están; los rótulos de elementos (vigas, losas, canaletas, cimiento,
// códigos, acero) que pisan otro texto se corren a la posición libre más cercana.
// Las cajas usan el ancho real de la fuente del visor (rotulo.js → anchoTexto).

import {L} from "../cad/primitives.js";
import {anchoTexto} from "./rotulo.js";
// Mismo margen que la medida del visor (cajasTexto.js): si no, dos rótulos que aquí se ven
// separados aparecen encimados en la lámina (el visor dibuja la letra ~20 % más ancha).
import {HOLGURA, seEncima} from "./cajasTexto.js";
import {cajaComoVisor} from "./colocarTextos.js";
import {crearIndice, celdaPara} from "./indiceEspacial.js";

const MOVIBLES = new Set([L.TEXTO, L.TEXTO_LOSA, L.LETRAS, L.VIGAS, L.CIMIENTO, L.CODIGOS, L.VIGUETAS, L.COLUMNAS_ID, L.ESTRIBOS, L.VIGAS_CIM, L.LAMINA, L.PLATEA, L.MUROS_E, L.COBERTURA, L.ZAPATAS]);

// Caja (alineada a los ejes) de un texto, con su rotación y sus renglones.
export function cajaTexto(p) {
  const lineas = String(p.value).split("\\P");
  const w = Math.max(...lineas.map((l) => anchoTexto(l, p.h) * HOLGURA)), hh = p.h * (1 + (lineas.length - 1) * 1.45);
  const a = ((p.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // Esquinas locales: centrado o apoyado a la izquierda en su base.
  const [x0, x1] = p.align === "izq" ? [0, w] : [-w / 2, w / 2];
  const [y0, y1] = p.align === "izq" ? [0, hh] : [-hh / 2, hh / 2];
  // Un rótulo girado (vigas y canaletas a lo largo de un eje vertical o inclinado) ocupa en el visor más
  // que su altura nominal a lo ancho del renglón: se le da 0.35 h de aire a cada lado. Sin eso «CANALETA»,
  // «V(0.25x0.40)» y el tipo de la columna quedaban pegados, uno sobre otro (VINCHOS 14, borde del alero).
  const aire = Math.abs(s) > 0.05 ? 0.35 * p.h : 0;
  // También en las puntas: el rótulo vertical de una viga terminaba pegado al tipo de la columna («C2»).
  const pts = [[x0 - aire, y0 - aire], [x1 + aire, y0 - aire], [x1 + aire, y1 + aire], [x0 - aire, y1 + aire]].map(([x, y]) => [p.at[0] + x * c - y * s, p.at[1] + x * s + y * c]);
  return {x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])), pts: Math.abs(s * c) > 0.05 ? pts : null};
}

const esquinas = (c) => c.pts ?? [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]];
// Dos rótulos inclinados y paralelos (la viga del techo y sus estribos) no se pisan aunque sus cajas
// alineadas sí: se comparan los rectángulos girados (ejes separadores).
const pisaGirados = (a, b, holgura) => {
  for (const P of [esquinas(a), esquinas(b)]) for (const [i, j] of [[0, 1], [1, 2]]) {
    const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], l = Math.hypot(dx, dy) || 1;
    const [p, q] = [esquinas(a), esquinas(b)].map((V) => { const t = V.map((v) => (v[0] * dx + v[1] * dy) / l); return [Math.min(...t), Math.max(...t)]; });
    if (p[0] >= q[1] + holgura || p[1] <= q[0] - holgura) return false;
  }
  return true;
};
const pisa = (a, b, holgura) => a.x0 < b.x1 + holgura && a.x1 > b.x0 - holgura && a.y0 < b.y1 + holgura && a.y1 > b.y0 - holgura && (!(a.pts || b.pts) || pisaGirados(a, b, holgura));

// Líneas del dibujo que cruzan la letra de un rótulo (sin su aire): al correrlo no debe quedar sobre una viga.
const segmentosDe = (p) => (p.type === "line" ? [[p.a, p.b]] : p.type === "pline" ? p.points.slice(1).map((q, i) => [p.points[i], q]).concat(p.closed ? [[p.points.at(-1), p.points[0]]] : []) : []);
const lineasEncima = (p, segmentos) => {
  const c = cajaTexto({...p, at: [0, 0], rot: 0}), a = ((p.rot ?? 0) * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  const loc = (q) => [(q[0] - p.at[0]) * co + (q[1] - p.at[1]) * si, -(q[0] - p.at[0]) * si + (q[1] - p.at[1]) * co];
  return segmentos.filter(([A, B]) => {
    const u = loc(A), v = loc(B), d = [v[0] - u[0], v[1] - u[1]];
    let t0 = 0, t1 = 1;
    for (const [pk, qk] of [[-d[0], u[0] - c.x0], [d[0], c.x1 - u[0]], [-d[1], u[1] - c.y0], [d[1], c.y1 - u[1]]]) {
      if (Math.abs(pk) < 1e-12) { if (qk <= 0) return false; continue; }
      if (pk < 0) t0 = Math.max(t0, qk / pk); else t1 = Math.min(t1, qk / pk);
      if (t0 >= t1) return false;
    }
    return true;
  }).length;
};

export function separarTextos(primitivas) {
  const textos = primitivas.filter((p) => p.type === "text" && String(p.value ?? "").trim());
  const fijos = textos.filter((p) => !MOVIBLES.has(p.layer));
  const colocadas = fijos.map(cajaTexto);
  // Además, la caja con que la revisión de las láminas mide los encimados (cajaComoVisor + seEncima), contra
  // TODOS los textos donde están (también los rótulos que aún no se revisaron): con solo la caja de aquí y lo
  // ya colocado, un rótulo se corría al sitio de otro que venía después (dos "Cimiento corrido" de muros vecinos).
  const visor = new Map(textos.map((p) => [p, cajaComoVisor(p)]).filter(([, c]) => c));
  const indice = crearIndice(celdaPara([...visor.values()]));
  const margen = (c) => 0.3 * (c.h ?? 0);
  for (const [p, c] of visor) indice.agregar(c, p, margen(c));
  // soloColocados: para decidir si se mueve, solo cuenta lo fijo y lo ya acomodado (el rótulo grande conserva su
  // sitio y el chico que viene después se corre); el destino, en cambio, no puede pisar a ninguno.
  const colocados = new Set(fijos);
  const pisaVisor = (v, p, soloColocados = false) => v && indice.alguno(v, margen(v), (it) => it.dato !== p && (!soloColocados || colocados.has(it.dato)) && visor.get(it.dato) === it.caja && seEncima(v, it.caja));
  let movidos = 0;
  const lineas = primitivas.flatMap(segmentosDe);
  // Los rótulos más grandes primero (CANALETA, VCUMBRERA) y los chicos se acomodan.
  const movibles = textos.filter((p) => MOVIBLES.has(p.layer)).sort((a, b) => b.h - a.h);
  for (const p of movibles) {
    let caja = cajaTexto(p), v = cajaComoVisor(p);
    const holgura = p.h * 0.15;
    if (colocadas.some((c) => pisa(caja, c, holgura)) || pisaVisor(v, p, true)) {
      // Direcciones: perpendicular al texto primero (sube/baja), luego a lo largo y diagonales.
      const a = ((p.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], n = [-Math.sin(a), Math.cos(a)];
      const dirs = [n, [-n[0], -n[1]], u, [-u[0], -u[1]], [n[0] + u[0], n[1] + u[1]], [n[0] - u[0], n[1] - u[1]], [-n[0] + u[0], -n[1] + u[1]], [-n[0] - u[0], -n[1] - u[1]]];
      let hecho = false;
      const r = p.h * 9 + (cajaTexto({...p, rot: 0}).x1 - cajaTexto({...p, rot: 0}).x0);
      const cerca = lineas.filter(([A, B]) => Math.min(A[0], B[0]) < p.at[0] + r && Math.max(A[0], B[0]) > p.at[0] - r && Math.min(A[1], B[1]) < p.at[1] + r && Math.max(A[1], B[1]) > p.at[1] - r);
      const antes = lineasEncima(p, cerca);
      // Primero un sitio que no quede más cruzado que ahora; si no hay, el primero libre de textos.
      for (const cuidado of [true, false]) for (let k = 1; k <= 12 && !hecho; k++) {
        for (const d of dirs) {
          const paso = p.h * 0.6 * k;
          const at = [p.at[0] + d[0] * paso, p.at[1] + d[1] * paso];
          const prueba = cajaTexto({...p, at}), pruebaV = cajaComoVisor({...p, at});
          if (!colocadas.some((c) => pisa(prueba, c, holgura)) && !pisaVisor(pruebaV, p) && !(cuidado && lineasEncima({...p, at}, cerca) > antes)) {
            p.at = [Math.round(at[0] * 10000) / 10000, Math.round(at[1] * 10000) / 10000]; caja = prueba; hecho = true; movidos++;
            const nueva = cajaComoVisor(p);
            if (nueva) { visor.set(p, nueva); indice.agregar(nueva, p, margen(nueva)); }
            break;
          }
        }
      }
    }
    colocadas.push(caja);
    colocados.add(p);
  }
  return {primitivas, movidos};
}
