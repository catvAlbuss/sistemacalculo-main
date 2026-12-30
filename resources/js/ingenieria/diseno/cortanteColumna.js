// Cortante de las columnas de pórtico y de dual tipo II (E.060 21.6.5.1): el que aparece cuando los dos extremos de la
// altura libre llegan a su resistencia probable (Mpr = 1.25 Mn), nunca menor que el del análisis. Resistencia
// φ(Vc + Vs), φ = 0.85 (9.3.2.3): Vc = 0.17√f'c·bw·d (11.3.1.1, sin contar la compresión: lado seguro),
// Vs = Av·fy·d/s (11.5.7.2) y Vs ≤ 0.66√f'c·bw·d (11.5.7.9).
// La norma pide el mayor Mpr del rango de Pu. Sin el análisis ese rango no se conoce, así que se toma el mayor Mn que la
// sección puede dar con cualquier carga axial: no depende de un supuesto. En los nudos con vigas el extremo no pasa del
// Mpr de esas vigas (mismo artículo), sin repartirlo entre la columna de arriba y la de abajo: lado seguro. En la base,
// el de la columna. Se revisa cada piso con su altura libre, desde el piso terminado: la más corta da el mayor cortante.
// Unidades: m, cm² y toneladas.

import {vigasPorNudo} from "./columnaFuerte.js";
import {axialMaxima, momentoNominalColumna} from "./interaccionColumna.js";

const PHI = 0.85, r2 = (v) => Math.round(v * 100) / 100;
const medio = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const vec = (a, b) => ({x: b.x - a.x, y: b.y - a.y}), largo = (v) => Math.hypot(v.x, v.y);

/** El mayor Mn (t·m) hacia u que puede dar la sección, con cualquier carga axial. */
export function momentoMaximo(S, u) {
  const Po = axialMaxima(S);
  return Math.max(...Array.from({length: 21}, (_, i) => momentoNominalColumna(S, (i * Po) / 25, u)));
}

/**
 * Lo que pide el cortante en cada dirección en que trabaja la columna: los dos lados de un rectángulo, el largo de cada
 * ala en L y T (solo cuenta el ala paralela al sismo: lado seguro).
 * S: seccionDeColumna; alas: [[4 puntos]]; analisis: Vu del análisis (t); tramos(u) → [{ln, arriba, abajo}] de tramosDeColumnas
 * (Mpr de las vigas de cada extremo); sin él, `alturaLibre` (m) y los dos extremos con la resistencia de la columna.
 * Devuelve [{u, bw, d, Vu, Vc, Vs, VsMax, cortes: [{a, b}]}]: `cortes` son las líneas donde se cuentan las ramas.
 */
export function demandaCortante({S, alas, alturaLibre, tramos = null, analisis = 0, recubrimiento = 0.04, de = 0.0095, db = 0.0159}) {
  if (!(alturaLibre > 0) && !tramos) return [];
  const raiz = Math.sqrt(S.fc);
  return alas.flatMap((q) => {
    if (q.length !== 4) return [];
    const ejes = [[medio(q[0], q[3]), medio(q[1], q[2]), [q[0], q[1], q[3], q[2]]], [medio(q[0], q[1]), medio(q[3], q[2]), [q[0], q[3], q[1], q[2]]]].map(([a, b, e]) => ({v: vec(a, b), e}));
    // En L y T, solo a lo largo del ala.
    const usar = alas.length > 1 ? [ejes.reduce((m, x) => (largo(x.v) > largo(m.v) ? x : m))] : ejes;
    return usar.map(({v, e: [a0, a1, b0, b1]}) => {
      const L = largo(v), u = {x: v.x / L, y: v.y / L}, en = (p, r, k) => ({x: p.x + (r.x - p.x) * k, y: p.y + (r.y - p.y) * k});
      // Ancho del alma: el del medio del ala (en un trapecio, el promedio).
      const w = vec(en(a0, a1, 0.5), en(b0, b1, 0.5)), bw = Math.abs(w.x * u.y - w.y * u.x), d = L - recubrimiento - de - db / 2;
      const Mc = 1.25 * Math.max(momentoMaximo(S, u), momentoMaximo(S, {x: -u.x, y: -u.y})), pisos = tramos?.(u) ?? [];
      const peor = (pisos.length ? pisos : [{ln: alturaLibre, arriba: Infinity, abajo: Infinity}]).map((t) => ({...t, M: Math.min(Mc, t.arriba) + Math.min(Mc, t.abajo)})).reduce((m, t) => (t.M / t.ln > m.M / m.ln ? t : m));
      const capacidad = peor.M / peor.ln, Vu = Math.max(capacidad, analisis || 0);
      const base = (raiz * bw * d * 1e4) / 1000, Vc = 0.53 * base;
      return {u, bw, d, Mpr: Mc, suma: peor.M, ln: peor.ln, vigas: Math.min(peor.arriba, peor.abajo) < Mc, Vu, gobierna: Vu > capacidad ? "análisis" : "capacidad", Vc, Vs: Math.max(0, Vu / PHI - Vc), VsMax: 2.1 * base, VsMitad: 1.06 * base,
        cortes: [0.3, 0.5, 0.7].map((k) => [en(a0, a1, k), en(b0, b1, k)])};
    });
  });
}

/**
 * Tramos libres de las columnas de un tipo, piso por piso: {ln, arriba, abajo}, con el Mpr de las vigas que llegan a cada
 * extremo en la dirección u. Un nudo sin vigas en esa dirección no pone tope (Infinity), y la base tampoco.
 * niveles: [{vigas, losa}] de abajo a arriba; cotas: nivel de cada uno desde ±0.00; peralte: el de respaldo sin vigas.
 */
export function tramosDeColumnas({columnas = [], niveles = [], cotas = [], peralte = 0.4, fcVigas = 210, fy = 4200}) {
  const en = vigasPorNudo({columnas, niveles, fcVigas, fy});
  const nudo = (c, n, u) => {
    const vs = en(c, n).map((e) => ({...e, cos: e.u.x * u.x + e.u.y * u.y})).filter((e) => Math.abs(e.cos) > 0.35);
    const suma = (s) => vs.reduce((m, e) => m + (e.cos * s > 0 ? e.pos : e.neg) * Math.abs(e.cos), 0);
    return {M: vs.length ? 1.25 * Math.max(suma(1), suma(-1)) : Infinity, h: vs.length ? Math.max(...vs.map((e) => e.v.h)) : peralte};
  };
  return (tipo, u) => columnas.filter((c) => c.tipo === tipo).flatMap((c) => cotas.flatMap((z, n) => {
    if (n > 0 && !en(c, n).length) return []; // la columna no llega a ese piso
    const a = nudo(c, n, u), b = n > 0 ? nudo(c, n - 1, u) : {M: Infinity};
    return [{piso: n + 1, ln: Math.max(0.5, z - (n ? cotas[n - 1] : 0) - a.h), arriba: a.M, abajo: b.M}];
  }));
}

/** Separación máxima por cortante de una dirección con `Av` (cm²): s = Av·fy·d/Vs, sin pasar de d/2 (11.5.5.1; d/4 si Vs > 0.33√f'c·bw·d, 11.5.5.3).
 * Si Vu ≤ 0.5φVc no hace falta refuerzo por cortante (11.5.6.1) y no limita. */
export function separacionPorCortante(x, Av, fy = 4200) {
  if (x.Vs > x.VsMax + 1e-6) return 0;
  if (x.Vu <= 0.5 * PHI * x.Vc) return Infinity;
  return Math.min(x.Vs > 0 ? (Av * fy * x.d) / (x.Vs * 1000) : Infinity, x.Vs > x.VsMitad ? x.d / 4 : x.d / 2);
}

/** φVn (t) con los estribos puestos a `s`. */
export const resistenciaCortante = (x, Av, s, fy = 4200) => PHI * (x.Vc + Math.min((Av * fy * x.d) / (s * 1000), x.VsMax));

/** Lo que se guarda y se escribe: por dirección, cortante, resistencia en Lo y en el resto. */
export const resumenCortante = (cortante, sLo, resto, fy = 4200) => cortante.map((x) => ({bw: r2(x.bw), d: r2(x.d), Mpr: r2(x.Mpr), suma: r2(x.suma), ln: r2(x.ln), vigas: x.vigas, gobierna: x.gobierna, Vu: r2(x.Vu), Av: r2(x.Av), VnLo: r2(resistenciaCortante(x, x.Av, sLo, fy)), VnResto: r2(resistenciaCortante(x, x.Av, resto, fy))}));
