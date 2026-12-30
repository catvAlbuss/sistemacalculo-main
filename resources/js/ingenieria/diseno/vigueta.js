// Diseño de las viguetas de un aligerado en una dirección (E.060, DS 010-2009-VIVIENDA), para dibujar
// su acero y metrar el mismo que está dibujado:
//   cargas U = 1.4 CM + 1.7 CV (9.2.1) · φ 0.90 flexión y 0.85 cortante (9.3.2) · vigueta de 0.10 a
//   0.40 con losa de 0.05 (8.11) · acero mínimo 10.5.1 a 10.5.3 · cortante del concreto + 10 % (8.11.8).
// Los momentos salen de analizar la vigueta continua (apoyos simples en las vigas) con la carga viva
// alternada por tramos; en los apoyos extremos se pone como mínimo el momento w·ln²/24.
// Unidades: t, m; f'c y fy en kg/cm².

import {aceroFlexion, FI_CORTE, VARILLAS} from "./zapata.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";

// recubrimiento: de la cara al centro de la barra = el de la losa del proyecto (2 cm del despacho, E.060
// 7.7.1) + 1 cm hasta el centro de una barra de 3/8" a 5/8" (los 0.03 m que usaba el despacho).
export const VIGUETA = {bw: 0.1, bf: 0.4, hf: 0.05, alCentro: 0.01, get recubrimiento() { return CRITERIOS.aligerado.recubrimiento + this.alCentro; }};
// Peralte útil de una losa (vigueta o maciza) de espesor h con el recubrimiento del proyecto.
export const peralteUtilLosa = (h) => h - VIGUETA.recubrimiento;
const area = (d) => VARILLAS.find((v) => v.d === d).area;
// Combinaciones que entran en una vigueta de 0.10 m, de menor a mayor área.
export const COMBINACIONES = [[[1, '3/8"']], [[1, '1/2"']], [[2, '3/8"']], [[1, '5/8"']], [[1, '1/2"'], [1, '3/8"']], [[2, '1/2"']], [[1, '5/8"'], [1, '3/8"']], [[1, '5/8"'], [1, '1/2"']]]
  .map((c) => ({barras: c.map(([n, d]) => ({n, d})), area: c.reduce((s, [n, d]) => s + n * area(d), 0)})).sort((a, b) => a.area - b.area);
export const textoBarras = (barras) => barras.map((b) => `${b.n}Ø${b.d}`).join(" + ");
export const areaBarras = (barras) => (barras ?? []).reduce((t, b) => t + b.n * area(b.d), 0);
const elegir = (as) => COMBINACIONES.find((c) => c.area >= as - 0.005) ?? null;

// Momentos en los apoyos de una viga continua de tramos `luces` con carga w[i] en cada tramo (inercia
// constante, o I[i] por tramo cuando cambia el peralte; extremos simples): ecuación de los tres momentos. Devuelve M en cada apoyo (negativo arriba).
export function momentosApoyos(luces, w, I = null) {
  const n = luces.length, M = Array(n + 1).fill(0);
  if (n < 2) return M;
  const a = [], b = [], c = [], d = [], f0 = luces.map((l, i) => (I ? (l * I[0]) / I[i] : l)); // flexibilidad de cada tramo
  for (let i = 1; i < n; i++) {
    a.push(f0[i - 1]); b.push(2 * (f0[i - 1] + f0[i])); c.push(f0[i]);
    d.push(-(w[i - 1] * luces[i - 1] ** 2 * f0[i - 1] + w[i] * luces[i] ** 2 * f0[i]) / 4);
  }
  for (let i = 1; i < d.length; i++) { const f = a[i] / b[i - 1]; b[i] -= f * c[i - 1]; d[i] -= f * d[i - 1]; }
  for (let i = d.length - 1; i >= 0; i--) M[i + 1] = (d[i] - (i + 1 < d.length ? c[i] * M[i + 2] : 0)) / b[i];
  return M;
}

// Pórtico de una planta: vigas de inercia I[i] (m⁴) sobre columnas que giran con ellas. K[j] = Σ 4·Ic/h de las columnas
// del nudo j, empotradas en su extremo lejano (E.060 8.9.2 y 8.10: para carga vertical basta la planta y sus columnas).
// Ecuaciones de giro (pendiente-deformación, E constante). Devuelve [[M izq, M der]…] por tramo, negativo arriba: a los
// dos lados de una columna los momentos ya no son iguales, la columna toma la diferencia.
export function momentosPortico(luces, w, I, K) {
  const n = luces.length, k = luces.map((l, i) => I[i] / l), fem = luces.map((l, i) => (w[i] * l * l) / 12);
  const diag = Array.from({length: n + 1}, (_, j) => (K[j] ?? 0) + (j > 0 ? 4 * k[j - 1] : 0) + (j < n ? 4 * k[j] : 0));
  const b = Array.from({length: n + 1}, (_, j) => (j < n ? fem[j] : 0) - (j > 0 ? fem[j - 1] : 0));
  const c = k.map((x) => 2 * x);
  for (let j = 1; j <= n; j++) { const f = c[j - 1] / diag[j - 1]; diag[j] -= f * c[j - 1]; b[j] -= f * b[j - 1]; }
  const g = Array(n + 1).fill(0);
  for (let j = n; j >= 0; j--) g[j] = (b[j] - (j < n ? c[j] * g[j + 1] : 0)) / diag[j];
  return luces.map((_, i) => [Math.min(0, -fem[i] + 4 * k[i] * g[i] + 2 * k[i] * g[i + 1]), Math.min(0, -fem[i] - 4 * k[i] * g[i + 1] - 2 * k[i] * g[i])]);
}

// Envolvente con la carga muerta en todos los tramos y la viva en todas sus combinaciones de tramos.
// Con K (rigidez de las columnas de cada nudo) se resuelve como pórtico y `lados` da el momento a cada lado del nudo.
export function envolvente(luces, wd, wl, I = null, K = null) {
  const n = luces.length, combos = n <= 8 ? 2 ** n : 2 ** 8;
  const de = (w, i) => (Array.isArray(w) ? w[i] : w); // una carga para todos los tramos o una por tramo
  const out = {apoyos: Array(n + 1).fill(0), tramos: Array(n).fill(0), cortes: Array.from({length: n}, () => [0, 0]), lados: Array.from({length: n}, () => [0, 0])};
  for (let k = 0; k < combos; k++) {
    const w = luces.map((_, i) => de(wd, i) + ((k >> (i % 8)) & 1 ? de(wl, i) : 0)), F = I && K ? momentosPortico(luces, w, I, K) : null, M = F ? null : momentosApoyos(luces, w, I);
    luces.forEach((l, i) => {
      const [Mi, Md] = F ? F[i] : [M[i], M[i + 1]];
      out.apoyos[i] = Math.min(out.apoyos[i], Mi); out.apoyos[i + 1] = Math.min(out.apoyos[i + 1], Md);
      out.lados[i] = [Math.min(out.lados[i][0], Mi), Math.min(out.lados[i][1], Md)];
      const Vi = (w[i] * l) / 2 + (Md - Mi) / l, Vd = w[i] * l - Vi;
      out.cortes[i][0] = Math.max(out.cortes[i][0], Vi); out.cortes[i][1] = Math.max(out.cortes[i][1], Vd);
      const x = Math.max(0, Math.min(l, w[i] > 0 ? Vi / w[i] : 0));
      out.tramos[i] = Math.max(out.tramos[i], Mi + Vi * x - (w[i] * x * x) / 2);
    });
  }
  return out;
}

// Acero mínimo de la vigueta (cm²): positivo por 10.5.2; negativo (ala en tracción) el que da 1.2 Mcr (10.5.1).
export function minimosVigueta(h, {fc = CRITERIOS.concreto.losa, fy = CRITERIOS.acero.fy} = {}) {
  const {bw, bf, hf, recubrimiento} = VIGUETA, d = h - recubrimiento, raiz = Math.sqrt(fc * 0.0980665);
  const pos = ((0.22 * raiz) / (fy * 0.0980665)) * bw * d * 1e4;
  const A1 = bf * hf, A2 = bw * (h - hf), yb = (A1 * (h - hf / 2) + (A2 * (h - hf)) / 2) / (A1 + A2);
  const I = (bf * hf ** 3) / 12 + A1 * (h - hf / 2 - yb) ** 2 + (bw * (h - hf) ** 3) / 12 + A2 * (yb - (h - hf) / 2) ** 2;
  const Mcr = ((0.62 * raiz * 101.97162 * I) / (h - yb));
  return {pos, neg: aceroFlexion(1.2 * Mcr * 0.9, bw, d, {fc, fy}) ?? Infinity, Mcr};
}

// tramos: [{luz (entre ejes de apoyo), libre (entre caras)}] de una vigueta continua. cm y cv en t/m².
// Devuelve por tramo su acero inferior y el de cada apoyo, y si cumple cortante.
export function disenarVigueta(tramos, {h, cm, cv, fc = CRITERIOS.concreto.losa, fy = CRITERIOS.acero.fy} = {}) {
  const {bw, bf, hf, recubrimiento} = VIGUETA, d = h - recubrimiento;
  const wd = 1.4 * cm * bf, wl = 1.7 * cv * bf;
  const env = envolvente(tramos.map((t) => t.luz), wd, wl);
  const min = minimosVigueta(h, {fc, fy});
  const flex = (Mu, b, minimo) => {
    const as = aceroFlexion(Mu, b, d, {fc, fy});
    return as === null ? null : Math.max(as, Math.min(minimo, (4 / 3) * as)); // 10.5.3
  };
  // Momento negativo en cada apoyo, llevado a la cara de la viga.
  const n = tramos.length;
  const negativo = Array.from({length: n + 1}, (_, i) => {
    const izq = tramos[i - 1], der = tramos[i];
    const ancho = Math.max(0, ((izq ? izq.luz - izq.libre : 0) + (der ? der.luz - der.libre : 0)) / (izq && der ? 2 : 1));
    const V = Math.max(izq ? env.cortes[i - 1][1] : 0, der ? env.cortes[i][0] : 0);
    const enCara = Math.max(0, -env.apoyos[i] - (V * ancho) / 2 / 1.5);
    return i === 0 || i === n ? Math.max(enCara, ((wd + wl) * (izq ?? der).libre ** 2) / 24) : enCara;
  });
  const fiVc = FI_CORTE * 1.1 * 0.17 * Math.sqrt(fc * 0.0980665) * 101.97162 * bw * d;
  const avisos = [];
  const apoyos = negativo.map((Mu) => ({Mu, barras: elegir(flex(Mu, bw, min.neg) ?? Infinity)?.barras ?? null}));
  const salida = tramos.map((t, i) => {
    const Mu = env.tramos[i], as = flex(Mu, bf, min.pos);
    const bloque = as === null ? Infinity : (as * fy) / (0.85 * fc * bf * 100) / 100; // m
    const inferior = as === null || bloque > hf ? null : elegir(as)?.barras ?? null;
    const w = wd + wl, caras = (t.luz - t.libre) / 2;
    const vu = Math.max(...env.cortes[i].map((v) => v - w * (caras + d)));
    // Ensanche de la vigueta en la zona donde el concreto solo no alcanza (8.11.8).
    const ensanche = vu > fiVc ? Math.ceil(((Math.max(...env.cortes[i]) - fiVc) / w - caras) / 0.05) * 0.05 : 0;
    if (!inferior) avisos.push(`tramo de ${t.libre.toFixed(2)} m: el acero inferior no entra en la vigueta`);
    return {Mu, vu, fiVc, inferior, ensanche: Math.round(ensanche * 100) / 100};
  });
  apoyos.forEach((a, i) => { if (!a.barras) avisos.push(`apoyo ${i + 1}: el acero negativo no entra en la vigueta`); });
  return {tramos: salida, apoyos, avisos, cumple: !avisos.length, d, min, wu: wd + wl};
}
