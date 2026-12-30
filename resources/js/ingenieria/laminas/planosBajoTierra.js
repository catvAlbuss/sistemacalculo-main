// Plantas de lo que va bajo tierra: el nivel de sótano con su muro perimetral y la cisterna (fondo y techo).
// No diseñan nada: dibujan el muro de diseno/muroSotano.js y la cisterna de diseno/cisterna.js, los mismos del
// corte y del modelo. Los dos llevan acero mínimo o del despacho, sin el empuje del terreno ni del agua (faltan el
// EMS y la altura de agua): el plano lo dice con «POR VERIFICAR».

import {L, line, pline, hatch, text} from "../cad/primitives.js";
import {planoTabiqueria, tramosFuera} from "../planos/cimentacionPlano.js";
import {anchoTexto} from "./rotulo.js";

const r3 = (v) => Math.round(v * 1000) / 1000;
const P = ([x, y]) => [r3(x), r3(y)];

// Bandas del muro en los cuatro lados: la cara exterior al ras de la cara exterior de las columnas del borde (criterio
// del despacho, diseno/muroSotano.js), interrumpidas en las columnas y placas.
export function bandasDeMuro(lectura, e) {
  const ejes = (lectura?.ejes ?? []).filter((x) => x?.p && x?.q && !x.inclinado), vertical = (x) => Math.abs(x.q.y - x.p.y) >= Math.abs(x.q.x - x.p.x);
  const cols = lectura?.columnas ?? [], contornos = cols.map((c) => c.contorno).filter((q) => q?.length >= 3);
  if (ejes.filter(vertical).length < 2 || ejes.filter((x) => !vertical(x)).length < 2 || contornos.length < 4) return null;
  const pts = contornos.flat(), X = pts.map((p) => p.x), Y = pts.map((p) => p.y);
  const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  return [
    {lado: "abajo", caja: {x0, y0, x1, y1: y0 + e}}, {lado: "arriba", caja: {x0, y0: y1 - e, x1, y1}},
    {lado: "izquierda", caja: {x0, y0: y0 + e, x1: x0 + e, y1: y1 - e}}, {lado: "derecha", caja: {x0: x1 - e, y0: y0 + e, x1, y1: y1 - e}},
  ].map(({lado, caja: c}) => {
    const h = lado === "abajo" || lado === "arriba", medio = h ? (c.y0 + c.y1) / 2 : (c.x0 + c.x1) / 2;
    const [a, b] = h ? [{x: c.x0, y: medio}, {x: c.x1, y: medio}] : [{x: medio, y: c.y0}, {x: medio, y: c.y1}];
    // Los trozos entre columnas, por el eje de la banda.
    const tramos = tramosFuera(a, b, contornos).filter(([p, q]) => Math.hypot(q.x - p.x, q.y - p.y) > 0.05);
    return {lado, horizontal: h, caja: c, tramos: tramos.map(([p, q]) => (h ? {x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: c.y0, y1: c.y1} : {x0: c.x0, x1: c.x1, y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y)}))};
  });
}

// base: la planta principal, corrida a los ejes de esta. Una columna que no sigue hacia arriba no está en el cuadro ni en
// el modelo: no lleva tipo sino «(1)» y su nota de por diseñar.
export function plantaDeSotano({lectura: leida, items, k = 1, muro, nombre = "SÓTANO", cota = null, base = null, corrida = {x: 0, y: 0}}) {
  const sigue = (c) => base.columnas.find((q) => Math.hypot(q.x + corrida.x - c.x, q.y + corrida.y - c.y) < 0.6), sueltas = [];
  const lectura = base ? {...leida, columnas: leida.columnas.map((c) => { const q = sigue(c); if (q) return {...c, tipo: q.tipo}; sueltas.push(c); return {...c, tipo: "(1)"}; })} : leida;
  const bandas = bandasDeMuro(lectura, muro.espesor);
  if (!bandas) return null;
  // La lectura cruda de una vista trae las columnetas en listaColumnetas (columnetas es su cuenta).
  const {contenido} = planoTabiqueria({lectura: {...lectura, columnetas: lectura.listaColumnetas ?? (Array.isArray(lectura.columnetas) ? lectura.columnetas : [])}, items, k});
  // El muro perimetral que calca la arquitectura es este mismo: solo queda el de concreto.
  const enBanda = ([x, y]) => bandas.some(({caja: c}) => x > c.x0 - 0.12 && x < c.x1 + 0.12 && y > c.y0 - 0.12 && y < c.y1 + 0.12);
  const prim = contenido.primitivas.filter((p) => !(p.layer === L.MUROS_E && p.type === "line" && enBanda(p.a) && enBanda(p.b)));
  const malla = (a) => (a ? `Ø${a.barra} @${a.sep.toFixed(2)}` : "");
  const rotulo = [`MURO DE SÓTANO e=${muro.espesor.toFixed(2)}`, `${malla(muro.vertical)} VERT. Y ${malla(muro.horizontal)} HORIZ.${muro.capas === 2 ? ", 2 CARAS" : ""}`];
  const h = 0.14;
  for (const b of bandas) {
    for (const t of b.tramos) {
      const q = [[t.x0, t.y0], [t.x1, t.y0], [t.x1, t.y1], [t.x0, t.y1]].map(P);
      prim.push(pline(L.CIMIENTO, q, true), hatch(L.ACHURADO, q, {patron: "AR-CONC", escala: 0.012}));
    }
    // Rótulo por dentro, en el tramo más largo de cada lado, si entra.
    const largo = (t) => (b.horizontal ? t.x1 - t.x0 : t.y1 - t.y0), t = [...b.tramos].sort((p, q) => largo(q) - largo(p))[0];
    if (!t || largo(t) < anchoTexto(rotulo[1], h) + 0.2) continue;
    rotulo.forEach((s, i) => {
      const d = 0.2 + (b.lado === "abajo" || b.lado === "derecha" ? 1 - i : i) * h * 1.7;
      const at = b.lado === "abajo" ? [(t.x0 + t.x1) / 2, t.y1 + d] : b.lado === "arriba" ? [(t.x0 + t.x1) / 2, t.y0 - d] : b.lado === "izquierda" ? [t.x1 + d, (t.y0 + t.y1) / 2] : [t.x0 - d, (t.y0 + t.y1) / 2];
      prim.push(text(L.TEXTO, P(at), s, h, b.horizontal ? 0 : 90));
    });
  }
  const m = contenido.marco, medida = (c) => `${c.b.toFixed(2)}x${c.h.toFixed(2)}`, pie = [`N.P.T. ${Number.isFinite(cota) ? cota.toFixed(2) : "POR CONFIRMAR"}`, "MURO CON ACERO MÍNIMO (E.060 14.3): POR VERIFICAR CON EL EMPUJE DEL TERRENO (EMS)",
    ...(sueltas.length ? [`(1) COLUMNA ${[...new Set(sueltas.map(medida))].join(", ")} SOLO EN ESTE NIVEL: POR CONFIRMAR Y DISEÑAR`] : [])];
  pie.forEach((s, i) => prim.push(text(L.TEXTO, P([m.x0, m.y0 - 0.25 - i * h * 1.8]), s, h, 0, "izq")));
  return {...contenido, sueltas: sueltas.map(medida), titulo: `PLANO DE ${nombre}`, primitivas: prim, marco: {...m, y0: r3(m.y0 - 0.35 - pie.length * h * 1.8)}};
}

const areaCon = (Q) => Q.reduce((s, p, i) => s + p.x * Q[(i + 1) % Q.length].y - Q[(i + 1) % Q.length].x * p.y, 0) / 2;
// Contorno desplazado d hacia afuera (d < 0, hacia adentro), con sus esquinas a inglete.
export function desplazarContorno(contorno, d) {
  let Q = contorno.filter((p, i) => { const q = contorno[(i + 1) % contorno.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6; });
  if (areaCon(Q) < 0) Q = [...Q].reverse();
  const lados = Q.map((p, i) => { const q = Q[(i + 1) % Q.length], l = Math.hypot(q.x - p.x, q.y - p.y); return {x: (q.y - p.y) / l, y: -(q.x - p.x) / l}; });
  return Q.map((p, i) => { const a = lados[(i - 1 + Q.length) % Q.length], b = lados[i], f = d / Math.max(0.2, 1 + a.x * b.x + a.y * b.y); return {x: p.x + (a.x + b.x) * f, y: p.y + (a.y + b.y) * f}; });
}
// Barras rectas dentro de un contorno, a su separación y repartidas al centro.
function barrasEn(Q, sep, enX) {
  const s = Q.map((p) => (enX ? p.y : p.x)), a = Math.min(...s), b = Math.max(...s), n = Math.floor((b - a - 0.1) / sep + 1e-9), ini = (a + b - n * sep) / 2, salen = [];
  for (let i = 0; i <= n; i++) {
    const v = ini + i * sep, cortes = [];
    Q.forEach((p, j) => { const q = Q[(j + 1) % Q.length], [p1, q1, p2, q2] = enX ? [p.y, q.y, p.x, q.x] : [p.x, q.x, p.y, q.y]; if ((p1 <= v) !== (q1 <= v)) cortes.push(p2 + ((v - p1) / (q1 - p1)) * (q2 - p2)); });
    cortes.sort((x, y) => x - y);
    for (let j = 0; j + 1 < cortes.length; j += 2) salen.push(enX ? [[cortes[j], v], [cortes[j + 1], v]] : [[v, cortes[j]], [v, cortes[j + 1]]]);
  }
  return salen;
}

// Dos plantas de la cisterna (diseno/cisterna.js cisternaCompleta), como las dibuja el despacho: la de fondo y muros,
// con el corte A-A marcado, y la superior con su malla y la tapa de acceso.
export function plantasDeCisterna(c, {nivel = null, fondoPlatea = null} = {}) {
  if (!c?.contorno || c.contorno.length < 3) return [];
  const {x0, y0} = c.caja, dentro = desplazarContorno(c.contorno.map((p) => ({x: p.x - x0, y: p.y - y0})), 0), fuera = desplazarContorno(dentro, c.muro);
  const X = c.caja.x1 - x0, Y = c.caja.y1 - y0, m = c.muro, h = 0.09, malla = `Ø${c.acero.barra} @${c.acero.sep.toFixed(2)}${c.acero.capas >= 2 ? " EN 2 CAPAS" : ""}, AMBAS DIRECCIONES`;
  const poli = (Q) => Q.map((p) => P([p.x, p.y])), sufijo = nivel ? ` (${String(nivel).toUpperCase()})` : "";
  const cotas = () => {
    const out = [], ch = (a, b, y, t) => out.push(line(L.COTAS_E, P([a, y]), P([b, y])), line(L.COTAS_E, P([a, y - 0.05]), P([a, y + 0.05])), line(L.COTAS_E, P([b, y - 0.05]), P([b, y + 0.05])), text(L.COTAS_E, P([(a + b) / 2, y + h * 0.9]), t, h));
    const cv = (a, b, x, t) => out.push(line(L.COTAS_E, P([x, a]), P([x, b])), line(L.COTAS_E, P([x - 0.05, a]), P([x + 0.05, a])), line(L.COTAS_E, P([x - 0.05, b]), P([x + 0.05, b])), text(L.COTAS_E, P([x - h * 0.9, (a + b) / 2]), t, h, 90));
    ch(0, X, Y + m + 0.2, X.toFixed(2)); ch(-m, X + m, Y + m + 0.5, (X + 2 * m).toFixed(2));
    cv(0, Y, -m - 0.2, Y.toFixed(2)); cv(-m, Y + m, -m - 0.5, (Y + 2 * m).toFixed(2));
    return out;
  };
  const armar = (titulo, prim, notas) => {
    notas.forEach((s, i) => prim.push(text(L.TEXTO, P([-m, -m - 0.35 - i * h * 1.9]), s, h, 0, "izq")));
    const ancho = Math.max(...notas.map((s) => anchoTexto(s, h))) * 1.1;
    return {titulo: `${titulo}${sufijo}`, primitivas: prim, marco: {x0: r3(-m - 0.75), y0: r3(-m - 0.35 - notas.length * h * 1.9), x1: r3(Math.max(X + m + 0.45, ancho - m)), y1: r3(Y + m + 0.75)}, h, notas: []};
  };
  // Fondo y muros.
  const A = [pline(L.ZAPATAS, poli(fuera), true), pline(L.ZAPATAS, poli(dentro), true)];
  dentro.forEach((p, i) => { const j = (i + 1) % dentro.length, q = [p, dentro[j], fuera[j], fuera[i]].map((v) => P([v.x, v.y])); A.push(hatch(L.ACHURADO, q, {patron: "AR-CONC", escala: 0.01})); });
  // Corte A-A a lo largo del lado mayor, como lo dibuja corteCisterna.
  const enX = X >= Y, medio = enX ? Y / 2 : X / 2, tramo = (a, b) => (enX ? line(L.CORTE, P([a, medio]), P([b, medio])) : line(L.CORTE, P([medio, a]), P([medio, b])));
  const fin = enX ? X : Y;
  A.push(tramo(0.05, 0.35), tramo(fin - 0.35, fin - 0.05), ...[0.2, fin - 0.2].map((s) => text(L.CORTE, P(enX ? [s, medio + 0.14] : [medio + 0.14, s]), "A", h * 1.3)));
  if (Math.min(X, Y) > 0.9) A.push(text(L.TEXTO, P([X / 2, Y / 2 + (enX ? 0.28 : 0.2)]), "CISTERNA", h * 1.4, enX ? 0 : 0));
  // Techo con su tapa.
  const B = [pline(L.ZAPATAS, poli(fuera), true)], a = Math.min(0.2, Math.max(0.1, ((enX ? X : Y) - c.tapa) / 2)), a2 = Math.min(0.2, Math.max(0.05, (Math.min(X, Y) - c.tapa) / 2));
  const T = enX ? {x0: a, y0: a2, x1: a + c.tapa, y1: a2 + c.tapa} : {x0: a2, y0: a, x1: a2 + c.tapa, y1: a + c.tapa};
  const hueco = [{x: T.x0 - 0.04, y: T.y0 - 0.04}, {x: T.x1 + 0.04, y: T.y0 - 0.04}, {x: T.x1 + 0.04, y: T.y1 + 0.04}, {x: T.x0 - 0.04, y: T.y1 + 0.04}], recorte = desplazarContorno(fuera, -c.recubrimiento.techo);
  for (const eje of [true, false]) for (const [p, q] of barrasEn(recorte, c.acero.sep, eje)) for (const [u, v] of tramosFuera({x: p[0], y: p[1]}, {x: q[0], y: q[1]}, [hueco])) B.push(line(L.ESTRIBOS, P([u.x, u.y]), P([v.x, v.y])));
  B.push(pline(L.ZAPATAS, [[T.x0, T.y0], [T.x1, T.y0], [T.x1, T.y1], [T.x0, T.y1]].map(P), true), line(L.ZAPATAS, P([T.x0, T.y0]), P([T.x1, T.y1])), line(L.ZAPATAS, P([T.x0, T.y1]), P([T.x1, T.y0])));
  const porVerificar = "EMPUJE DEL AGUA Y DEL SUELO: POR VERIFICAR";
  return [
    armar("PLANO DE CISTERNA", [...A, ...cotas()], [`MUROS e=${m.toFixed(2)}, f'c=${c.fc} kg/cm²: ${malla}`, fondoPlatea ? `FONDO: PLATEA e=${fondoPlatea.toFixed(2)}` : `FONDO e=${c.espesor.toFixed(2)}: ${malla}`, porVerificar]),
    armar("PLANO DE CISTERNA - PLANTA SUPERIOR", [...B, ...cotas()], [`LOSA MACIZA e=${c.techo.toFixed(2)}, f'c=${c.fc} kg/cm²: ${malla}`, `TAPA DE ACCESO ${c.tapa.toFixed(2)}x${c.tapa.toFixed(2)} m`, porVerificar]),
  ];
}
