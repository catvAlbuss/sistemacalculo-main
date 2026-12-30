// Diseño de vigas de pórtico por resistencia (E.060, DS 010-2009-VIVIENDA), para dibujar y metrar el
// mismo acero:
//   φ 9.3.2 · acero mínimo 10.5.2 (sin 10.5.3) · máximo 0.75 ρb 10.3.4 y 0.025 (21.5.2.1) · dos barras
//   corridas arriba y abajo 21.5.2.1 · positivo en la cara ≥ 1/2 del negativo y en todo el largo ≥ 1/4
//   del mayor 21.5.2.2 · confinamiento en 2h 21.5.3.1 a 21.5.3.4 · cortante por capacidad con Mpr =
//   1.25 Mn 21.5.4.1 · concreto 11.3.1.1, estribos 11.5.7.2 y Vs ≤ 0.66 √f'c bw d 11.5.7.9.
// Como el despacho: barras corridas por sección y, en cada apoyo o tramo que lo pide, bastones.
// La demanda sale del análisis (envolventes de Análisis Estructural) o, si no hay, de la gravedad.
// Unidades: t, m; f'c y fy en kg/cm².

import {aceroFlexion, FI_CORTE, FI_FLEXION, VARILLAS} from "./zapata.js";
import {envolvente} from "./vigueta.js";
// fy y recubrimientos del proyecto (criterios/materiales.js los pone en CRITERIOS; por defecto, los del despacho).
import {CRITERIOS, posicionesEstribos} from "../criterios/criteriosEstructurales.js";
// Cuadros de la lámina (empalmes, ganchos y desarrollo): el despiece usa los mismos valores.
import {EMPALMES_DESPACHO, DESARROLLO_DESPACHO} from "../laminas/detallesTipicos.js";

const V = (d) => VARILLAS.find((v) => v.d === d);
const raizMPa = (fc) => Math.sqrt(fc * 0.0980665), T_M2 = 101.97162;
// REC0: recubrimiento con el que se escribieron los peraltes efectivos (0.06 y 0.09). El de cada llamada es el del
// proyecto (CRITERIOS.vigas.recubrimiento), leído en el momento: puede cambiar entre un proyecto y otro.
const REC0 = 0.04, ESTRIBO = V('3/8"');
const recVigas = () => CRITERIOS.vigas?.recubrimiento ?? REC0;
const fyProyecto = () => CRITERIOS.acero?.fy ?? 4200;
const fcVigas = () => CRITERIOS.concreto?.vigas ?? 210;
const r2 = (v) => Math.round(v * 100) / 100;
const arriba05 = (v) => Math.round(Math.ceil(v / 0.05 - 1e-6) * 5) / 100;
const arriba01 = (v) => Math.ceil(v * 100 - 1e-6) / 100;

// d = h − (recubrimiento + estribo + db/2): 0.06 con 4 cm de recubrimiento; 0.09 con dos capas.
export const peralteEfectivo = (h, capas = 1, recubrimiento = recVigas()) => h - (capas > 1 ? 0.09 : 0.06) - (recubrimiento - REC0);
// Barras que entran en una capa: separación libre ≥ 2.5 cm entre barras.
export const barrasPorCapa = (b, barra, recubrimiento = recVigas()) => Math.floor((b - 2 * (recubrimiento + ESTRIBO.db) + 0.025) / (V(barra).db + 0.025) + 1e-9);

// ---- Longitudes del despiece (E.060 cap. 12), leídas en storage/app/private/normas/e060-2009 ----
// Los cuadros del despacho (detallesTipicos.js: EMPALMES_DESPACHO, DESARROLLO_DESPACHO) son de f'c = 210 y
// fy = 4200 kg/cm²; con f'c mayor o fy menor Ld baja (∝ fy/√f'c) y siguen del lado seguro. Fuera de eso,
// la fórmula de la norma.
const conCuadro = ({fc = 210, fy = 4200} = {}) => fc >= 210 && fy <= 4200;
const delCuadro = (barra) => EMPALMES_DESPACHO.find((e) => e.barra === barra) ?? null;

// Longitud de desarrollo en tracción (m). E.060 12.2.2, Tabla 12.1 (espaciamiento libre ≥ db, recubrimiento
// ≥ db y estribos ≥ 11.5.6, como en las vigas de pórtico): ℓd = fy·ψt·ψe·λ·db / (2.6 √f'c) en barras de 3/4" y
// menores y / (2.1 √f'c) en las mayores (MPa); ψt = 1.3 en barras superiores (> 30 cm de concreto fresco
// debajo, 12.2.4 Tabla 12.2); ψe = λ = 1; nunca menor que 300 mm (12.2.1). Si el cuadro del despacho da más,
// se usa el del cuadro (es el que lee el obrero en la lámina).
export function longitudDesarrollo(barra, {fc = fcVigas(), fy = fyProyecto(), superior = false} = {}) {
  const db = V(barra).db, k = db <= V('3/4"').db + 1e-9 ? 2.6 : 2.1;
  const norma = Math.max(0.3, (fy * 0.0980665 * (superior ? 1.3 : 1) * db) / (k * raizMPa(fc)));
  const cuadro = conCuadro({fc, fy}) ? DESARROLLO_DESPACHO.find((d) => d.barra === barra)?.[superior ? "sup" : "inf"] ?? 0 : 0;
  return arriba01(Math.max(norma, cuadro));
}

// Anclaje con gancho estándar de 90° en tracción (m), E.060 12.5.2: ℓdg = 0.24·ψe·λ·fy·db / √f'c (MPa), sin los
// factores de 12.5.3; 12.5.1 pide no menos de 8 db ni de 150 mm (el texto guardado dice «el menor valor entre»;
// se toma el mayor, como ACI 318, del lado seguro). En los nudos de pórtico va hasta la cara más distante del
// núcleo de la columna (21.7.2.3) y con ℓdg de 12.5 (21.7.5.1). La pata del gancho: 12 db (7.1) o la del
// cuadro del despacho si es mayor (GANCHO 30 cm en 5/8"). Con el cuadro y su «ANCLAJE CON GANCHO» se usa ese.
export function anclajeConGancho(barra, {fc = fcVigas(), fy = fyProyecto()} = {}) {
  const db = V(barra).db, cuadro = conCuadro({fc, fy}) ? delCuadro(barra) : null;
  const norma = Math.max(8 * db, 0.15, (0.24 * fy * 0.0980665 * db) / raizMPa(fc));
  // Nunca menos que la norma: el cuadro del despacho da 0.25 en 1/2" contra 0.28 de 12.5.2.
  return {ldg: Math.max(cuadro?.anclaje ?? 0, arriba01(norma)), gancho: Math.max(arriba05(12 * db), (cuadro?.gancho ?? 0) / 100), ldgNorma: arriba01(norma)};
}

// Empalme por traslape en tracción (m). E.060 12.15.1 y 12.15.2 (Tabla 12.3): Clase B = 1.3 ℓd (ℓd de 12.2 sin
// el tope de 12.2.5), nunca menos de 300 mm; es la que corresponde al empalmar más del 50 % del acero o con As
// colocado < 2 As requerido. Con f'c ≥ 210 y fy ≤ 4200 se compara con el TRASLAPE INF./SUP. del cuadro del
// despacho y se toma el mayor.
export function longitudTraslape(barra, {fc = fcVigas(), fy = fyProyecto(), superior = false} = {}) {
  const db = V(barra).db, k = db <= V('3/4"').db + 1e-9 ? 2.6 : 2.1;
  const norma = arriba05(Math.max(0.3, (1.3 * fy * 0.0980665 * (superior ? 1.3 : 1) * db) / (k * raizMPa(fc))));
  const cuadro = conCuadro({fc, fy}) ? delCuadro(barra)?.[superior ? "sup" : "inf"] : null;
  // Nunca menos que la clase B: el cuadro del despacho da 0.50 en 5/8" inferior contra 0.75 de la norma.
  const largo = Math.max(cuadro ?? 0, norma);
  return {largo, norma, fuente: cuadro && cuadro >= norma ? "cuadro del despacho" : "E.060 12.15.1 clase B"};
}

// Largo comercial de la varilla corrugada en el Perú (9 m): define dónde hace falta empalmar el acero corrido.
export const LARGO_VARILLA = 9;

// Primer punto (fracción de ℓn desde la cara izquierda) donde el momento negativo baja a Mres, con las caras
// empotradas y la carga w del tramo: M(ξ) = W ξ(1−ξ) − Mi (1−ξ) − Md ξ, W = w ℓn²/2 (t·m, negativo arriba).
// null: el negativo no baja a Mres en el tramo.
export function corteNegativo(Mi, Md, W, Mres) {
  if (!(Mi > Mres)) return 0;
  const B = W + Mi - Md, C = Mi - Mres;
  if (W < 1e-9) return Mi - Md > 1e-9 && C / (Mi - Md) <= 1 ? C / (Mi - Md) : null;
  const disc = B * B - 4 * W * C;
  if (disc < 0) return null;
  const xi = (B - Math.sqrt(disc)) / (2 * W);
  return xi >= 0 && xi <= 1 ? xi : null;
}

// Largos de los bastones de un tramo (m, medidos desde la cara del apoyo), con la regla que manda:
//  - superiores (12.10 y 12.12): diagrama del negativo con el momento de diseño en cada cara y la carga que lo
//    produce (1.4 CM + 1.7 CV con la viva en el tramo, 9.2.1 y 8.9.2 a; con sismo 1.25 (CM + CV), 9.2.3, y en la
//    otra cara el positivo del sismo si el análisis lo da). El bastón llega a lo mayor de:
//      · el punto de inflexión más d, 12 db o ℓn/16 (12.12.3; la norma lo pide para 1/3 del acero del apoyo: se
//        aplica a todos los bastones porque el diagrama es estimado y así el corte queda en compresión, 12.10.5);
//      · d o 12 db más allá de donde las corridas bastan (12.10.3);
//      · ℓd desde la cara (12.2; la cara es sección crítica, 12.10.2).
//    Si el negativo no se anula en el tramo (tramo corto entre dos largos), el bastón cruza el tramo.
//  - inferior del tramo (12.10 y 12.11): el positivo con la forma de 1.4 CM + 1.7 CV (9.2.1) y el máximo de diseño;
//    cubre donde las corridas no bastan más d o 12 db a cada lado (12.10.3), hasta donde las corridas dan el
//    doble del acero que pide la flexión (12.10.5 b) y 2 ℓd centrado en el máximo (12.2).
//  - inferiores de las caras (21.5.2.2): el positivo de la cara (sismo o la mitad del negativo) que baja a cero
//    en el centro; las mismas reglas.
// Redondeados arriba a 5 cm; un bastón que llega a la mitad de la luz se junta con el del otro lado.
export function largosBastones({ln, h, b, wcm = 0, wcv = 0, demanda, corr, sup, inf}, {fc = fcVigas(), fy = fyProyecto(), recubrimiento = recVigas()} = {}) {
  const op = {fc, fy}, d = peralteEfectivo(h, 1, recubrimiento);
  const Mn = (As) => FI_FLEXION * momentoNominal(As, b, d, op);
  const AsCorr = corr.n * V(corr.barra).area, Mc = Mn(AsCorr);
  const ext = (barra) => Math.max(d, 12 * V(barra).db);
  const mitad = r2(ln / 2);
  const tope = (L) => Math.min(arriba05(L), mitad);
  const neg = demanda?.neg ?? [0, 0, 0], pos = demanda?.pos ?? [0, 0, 0];
  const sismo = demanda?.fuente === "análisis";
  const W = ((sismo ? 1.25 * (wcm + wcv) : 1.4 * wcm + 1.7 * wcv) * ln ** 2) / 2;
  const mayor = (reglas) => reglas.reduce((m, r) => (r[1] > m[1] ? r : m));
  const superior = (q, Mi, Md) => {
    if (!q?.n) return {largo: 0};
    const xi = (Mres) => { const x = corteNegativo(Mi, Md, W, Mres); return x === null ? 0.5 : Math.min(0.5, x); };
    const [regla, L] = mayor([
      ["E.060 12.12.3", xi(0) * ln + Math.max(ext(q.barra), ln / 16)],
      ["E.060 12.10.3", xi(Mc) * ln + ext(q.barra)],
      ["E.060 12.2", longitudDesarrollo(q.barra, {...op, superior: true})],
    ]);
    return {largo: tope(L), regla};
  };
  // Con sismo, la otra cara del mismo sentido del sismo suele quedar en positivo (si el análisis lo da).
  const otra = (n, p) => (sismo && p > 0 ? -p : Math.max(n, 0));
  const supIzq = superior(sup.izq, Math.max(neg[0], 0), otra(neg[2], pos[2])), supDer = superior(sup.der, Math.max(neg[2], 0), otra(neg[0], pos[0]));
  // Inferior del tramo: M(ξ) = 4 A ξ(1−ξ) − E con máximo pos[1] y la forma de la carga 1.4 CM + 1.7 CV.
  let infMed = {largo: 0};
  if (inf.med?.n) {
    const A = Math.max(((1.4 * wcm + 1.7 * wcv) * ln ** 2) / 8, pos[1], 1e-6), E = A - pos[1];
    const lado = (M) => { const k = (M + E) / (4 * A); return k >= 0.25 ? 0.5 : (1 - Math.sqrt(1 - 4 * k)) / 2; };
    const reglas = [
      ["E.060 12.10.3", (1 - 2 * lado(Mc)) * ln + 2 * ext(inf.med.barra)],
      ["E.060 12.10.5 b", (1 - 2 * lado(Mc / 2)) * ln],
      ["E.060 12.2", 2 * longitudDesarrollo(inf.med.barra, op)],
    ];
    const [regla, L] = mayor(reglas);
    infMed = {largo: Math.min(arriba05(L), r2(ln)), regla};
  }
  // Inferiores de las caras: positivo P0 en la cara (el del análisis o la mitad del negativo, 21.5.2.2) que
  // baja linealmente a cero en el centro: M(ξ) = P0 (1 − 2ξ).
  const cara = (q, P, Nsup) => {
    if (!q?.n) return {largo: 0};
    const P0 = Math.max(P, Nsup / 2, 1e-6), xi = (M) => (M >= P0 ? 0 : (1 - M / P0) / 2);
    const [regla, L] = mayor([["E.060 12.10.3", xi(Mc) * ln + ext(q.barra)], ["E.060 12.10.5 b", xi(Mc / 2) * ln], ["E.060 12.2", longitudDesarrollo(q.barra, op)]]);
    return {largo: tope(L), regla};
  };
  return {
    sup: {izq: supIzq, der: supDer},
    inf: {izq: cara(inf.izq, pos[0], Mn(sup.izq.As)), med: infMed, der: cara(inf.der, pos[2], Mn(sup.der.As))},
  };
}
export const aceroMinimo = (b, d, {fc = 210, fy = 4200} = {}) => ((0.22 * raizMPa(fc)) / (fy * 0.0980665)) * b * d * 1e4;
export const aceroMaximo = (b, d, {fc = 210, fy = 4200} = {}) => {
  const balanceada = 0.85 * 0.85 * (fc / fy) * (6000 / (6000 + fy)); // β1 = 0.85 hasta f'c = 280
  return Math.min(0.75 * balanceada, 0.025) * b * d * 1e4;
};
// Momento nominal (t·m) de As (cm²) en tracción.
export const momentoNominal = (As, b, d, {fc = 210, fy = 4200} = {}) => (As * fy * (d * 100 - (As * fy) / (1.7 * fc * b * 100))) / 1e5;

// Momentos de diseño de una línea de vigas por gravedad. tramos: [{luz, libre, wcm, wcv, I?}] en t/m, continuos
// sobre sus columnas. Apoyos simples con la viva alternada; en los extremos, como mínimo w·ln²/16.
// Momento sísmico aproximado en las vigas del primer entrepiso (el que manda en el cuadro, que es uno por
// sección para todos los pisos), cuando aún no hay análisis: cortante basal estático E.030 V = ZUCS/R·P
// (C = 2.5, el máximo de la meseta, lado seguro), repartido en altura con k = 1 (pisos iguales, T ≤ 0.5 s,
// E.030 art. 28.3.2) y entre los pórticos paralelos; en cada pórtico, método aproximado del portal: las
// columnas interiores toman el doble que las de borde y la viga, en el nudo, el momento de las columnas
// (mitad de la altura de piso). V en t; devuelve t·m. Lo reemplaza la envolvente del análisis.
export function momentoSismoPortal({V, pisos = 1, alturaPiso = 3, porticos = 1, columnas = 2}) {
  if (!(V > 0) || columnas < 2) return 0;
  const n = Math.max(1, Math.round(pisos)), S = (n * (n + 1)) / 2;
  const V1 = V / Math.max(1, porticos), V2 = n > 1 ? (V * (S - 1)) / S / Math.max(1, porticos) : 0;
  return ((V1 + V2) * alturaPiso) / (2 * (columnas - 1));
}

// Suma el sismo a la demanda de gravedad de un tramo (E.060 9.2.3: U = 1.25(CM + CV) ± CS y U = 0.9 CM ± CS):
// en los apoyos, el negativo crece y aparece positivo (inversión de momento); el cortante suma 2·Ms/ln.
export function conSismo(demanda, {Ms, wcm, wcv, libre}) {
  if (!(Ms > 0)) return demanda;
  const f = (1.4 * wcm + 1.7 * wcv) / Math.max(1e-6, wcm + wcv), fm = wcm / Math.max(1e-6, wcm + wcv);
  const neg = demanda.neg.map((M, k) => (k === 1 ? M : Math.max(M, 1.25 * (M / f) + Ms)));
  const pos = demanda.pos.map((M, k) => (k === 1 ? M : Math.max(M, Ms - 0.9 * fm * (demanda.neg[k] / f))));
  const V = demanda.V.map((v) => Math.max(v, 1.25 * (v / f) + (2 * Ms) / Math.max(0.5, libre)));
  return {...demanda, fuente: "gravedad + sismo aproximado (portal)", neg, pos, V, Ms};
}

export function demandaGravedad(tramos, {columnas = null} = {}) {
  const env = envolvente(tramos.map((t) => t.luz), tramos.map((t) => 1.4 * t.wcm), tramos.map((t) => 1.7 * t.wcv), tramos.every((t) => t.I > 0) ? tramos.map((t) => t.I) : null, columnas);
  return tramos.map((t, i) => {
    const wu = 1.4 * t.wcm + 1.7 * t.wcv, cara = (t.luz - t.libre) / 2;
    const enCara = (apoyo, V0, extremo) => {
      const M = Math.max(0, -env.lados[i][apoyo - i] - (V0 * cara * 2) / 3);
      return extremo ? Math.max(M, (wu * t.libre ** 2) / 16) : M;
    };
    const [Vi, Vd] = env.cortes[i];
    return {fuente: "gravedad", neg: [enCara(i, Vi, i === 0), 0, enCara(i + 1, Vd, i === tramos.length - 1)], pos: [0, env.tramos[i], 0],
      V: [Math.max(0, Vi - wu * cara), Math.max(0, Vd - wu * cara)]};
  });
}

// Demanda de un tramo con las envolventes del análisis. tramo: {a, b} (caras) en el marco de las barras;
// barras: [{z, x1, y1, x2, y2, r: [0..1], M: [[máx, mín]…], V: [|V|…]}] (t, m). Devuelve null si las barras
// no cubren el tramo (no se inventa la parte que falta).
export function demandaAnalisis(tramo, barras, tolerancia = 0.35) {
  const dx = tramo.b.x - tramo.a.x, dy = tramo.b.y - tramo.a.y, L = Math.hypot(dx, dy);
  if (!(L > 0.2)) return null;
  const d = {x: dx / L, y: dy / L}, pts = [];
  const cubiertos = [];
  for (const f of barras) {
    // Analizada con otra sección: sus fuerzas ya no son las de esta viga.
    if (tramo.seccion && !(Math.abs(f.b - tramo.seccion.b) < 0.02 && Math.abs(f.h - tramo.seccion.h) < 0.02)) continue;
    const lf = Math.hypot(f.x2 - f.x1, f.y2 - f.y1);
    if (lf < 0.05 || Math.abs(((f.x2 - f.x1) * d.x + (f.y2 - f.y1) * d.y) / lf) < 0.99) continue;
    const en = (x, y) => ({s: (x - tramo.a.x) * d.x + (y - tramo.a.y) * d.y, n: Math.abs(-(x - tramo.a.x) * d.y + (y - tramo.a.y) * d.x)});
    const p = en(f.x1, f.y1), q = en(f.x2, f.y2);
    if (p.n > tolerancia || q.n > tolerancia || Math.max(p.s, q.s) < 0.01 || Math.min(p.s, q.s) > L - 0.01) continue;
    cubiertos.push([Math.max(0, Math.min(p.s, q.s)), Math.min(L, Math.max(p.s, q.s))]);
    f.r.forEach((r, i) => pts.push({s: p.s + (q.s - p.s) * r, mx: f.M[i][0], mn: f.M[i][1], v: f.V[i], z: f.z, f}));
  }
  // Cada nivel debe cubrir el tramo completo.
  const niveles = [...new Set(pts.map((p) => p.z))];
  if (!niveles.length) return null;
  const largo = (lista) => { let fin = 0, total = 0; for (const [a, b] of [...lista].sort((x, y) => x[0] - y[0])) { total += Math.max(0, b - Math.max(a, fin)); fin = Math.max(fin, b); } return total; };
  if (largo(cubiertos) < 0.95 * L) return null;
  // Valores en las caras y en los límites de cada zona, interpolados en la barra que los contiene (el
  // resultado no depende de cuántas estaciones mandó el análisis).
  const porBarra = new Map();
  for (const p of pts) (porBarra.get(p.f) ?? porBarra.set(p.f, []).get(p.f)).push(p);
  for (const lista of porBarra.values()) {
    lista.sort((x, y) => x.s - y.s);
    for (const cara of [0, 0.15, 0.25, 0.5, 0.75, 0.85, 1].map((q) => q * L)) for (let i = 1; i < lista.length; i++) {
      const [p, q] = [lista[i - 1], lista[i]];
      if (!(p.s < cara && q.s > cara)) continue;
      const t = (cara - p.s) / (q.s - p.s), mezcla = (k) => p[k] + (q[k] - p[k]) * t;
      pts.push({s: cara, mx: mezcla("mx"), mn: mezcla("mn"), v: mezcla("v"), z: p.z});
    }
  }
  const zona = (a, b, f) => Math.max(0, ...pts.filter((p) => p.s >= a - 1e-6 && p.s <= b + 1e-6).map(f));
  const neg = (p) => -p.mn, pos = (p) => p.mx;
  return {fuente: "análisis",
    neg: [zona(0, 0.25 * L, neg), zona(0.25 * L, 0.75 * L, neg), zona(0.75 * L, L, neg)],
    pos: [zona(0, 0.15 * L, pos), zona(0.15 * L, 0.85 * L, pos), zona(0.85 * L, L, pos)],
    V: [zona(0, 0.5 * L, (p) => p.v), zona(0.5 * L, L, (p) => p.v)]};
}

// Menor refuerzo adicional (bastones) que, con las corridas, da As en la sección; null si no entra en dos capas.
function bastonesPara(As, corr, b, opciones = ['5/8"', '3/4"', '1"'], recubrimiento = recVigas()) {
  const base = corr.n * V(corr.barra).area;
  if (As <= base + 0.02) return {n: 0, barra: corr.barra, As: base};
  // Del mismo diámetro que las corridas mientras entren; si no, el siguiente (no se mezclan 5/8" y 1").
  for (const barra of opciones) {
    if (V(barra).area < V(corr.barra).area - 1e-9) continue;
    const n = Math.max(1, Math.ceil((As - base) / V(barra).area - 0.01));
    if (n <= Math.max(2, barrasPorCapa(b, barra, recubrimiento))) return {n, barra, As: base + n * V(barra).area};
  }
  return null;
}

// tramos: [{b, h, libre, wcm, wcv, demanda: {neg[3], pos[3], V[2], fuente}}]. Las corridas y los estribos se
// uniforman por sección (como el cuadro de vigas); los bastones son de cada apoyo y tramo.
// fc, fy (kg/cm²) y recubrimiento (m): los del proyecto; por defecto, los del despacho.
export function disenarVigas(tramos, {fc = fcVigas(), fy = fyProyecto(), recubrimiento = recVigas(), base = {n: 3, barra: '5/8"'}, soloCorridas = CRITERIOS.vigas?.soloCorridas === true} = {}) {
  const op = {fc, fy}, rec = recubrimiento, capa = (b, barra) => barrasPorCapa(b, barra, rec);
  const porSeccion = new Map();
  for (const t of tramos) { const k = `${t.b.toFixed(2)}x${t.h.toFixed(2)}`; (porSeccion.get(k) ?? porSeccion.set(k, []).get(k)).push(t); }
  const salida = new Map(), tipos = {};
  for (const [clave, lista] of porSeccion) {
    const {b, h} = lista[0], d = peralteEfectivo(h, 1, rec), min = aceroMinimo(b, d, op);
    // Acero que pide cada sección; con muchas barras, en dos capas (menor peralte efectivo).
    const pide = (M, corr) => {
      let As = Math.max(min, aceroFlexion(M, b, d, op) ?? Infinity);
      const x = bastonesPara(As, corr, b, undefined, rec);
      if (x && corr.n + x.n > capa(b, V(x.barra).db > V(corr.barra).db ? x.barra : corr.barra)) As = Math.max(min, aceroFlexion(M, b, peralteEfectivo(h, 2, rec), op) ?? Infinity);
      return As;
    };
    // Corridas: las del despacho o las que pidan el mínimo y 1/4 del mayor acero de las caras.
    const mayor = Math.max(0, ...lista.flatMap((t) => [t.demanda.neg[0], t.demanda.neg[2]]).map((M) => aceroFlexion(M, b, d, op) ?? 0));
    const necesita = Math.max(min, mayor / 4, ...lista.map((t) => aceroFlexion(t.demanda.neg[1], b, d, op) ?? 0));
    let corr = null;
    for (const barra of ['5/8"', '3/4"', '1"'].filter((x) => V(x).area >= V(base.barra).area - 1e-9)) {
      const n = Math.max(2, barra === base.barra ? Math.min(base.n, capa(b, barra)) : 2, Math.ceil(necesita / V(barra).area - 1e-6));
      if (n <= capa(b, barra)) { corr = {n, barra}; break; }
    }
    const avisosTipo = [];
    if (!corr) { avisosTipo.push("el acero corrido no entra en una capa"); corr = {n: Math.max(2, capa(b, '1"')), barra: '1"'}; }
    // Solo corridas (criterio del despacho): las corridas cubren el mayor momento de la sección, arriba y
    // abajo, en una capa; si no entran así, quedan las corridas de arriba y los bastones que falten.
    if (soloCorridas && corr) {
      // La que recibe la escalera lleva sus bastones: sus corridas no se reparten a todas las de su sección.
      const comunes = lista.some((t) => !t.escalera) ? lista.filter((t) => !t.escalera) : lista;
      const todas = comunes.flatMap((t) => (t.libre < 4 * h ? [] : [...t.demanda.neg, ...t.demanda.pos])).map((M) => Math.max(min, aceroFlexion(M, b, d, op) ?? Infinity));
      const necesitaTodo = Math.max(min, ...todas);
      if (Number.isFinite(necesitaTodo)) {
        for (const barra of ['5/8"', '3/4"', '1"'].filter((x) => V(x).area >= V(corr.barra).area - 1e-9)) {
          // 1 % de una barra de tolerancia, como en los bastones: 20.41 cm² pedidos con 4Ø1" (20.40) no cambian el armado.
          const n = Math.max(corr.n, Math.ceil(necesitaTodo / V(barra).area - 0.01));
          if (n <= capa(b, barra)) { corr = {n, barra}; break; }
        }
      }
    }
    // Si con esas corridas los bastones que faltan no entran en su capa (vigas de gran luz), corridas más gruesas o
    // más numerosas: las menores con las que todas las caras y tramos entran en dos capas, sin pasar el máximo.
    const momentos = lista.flatMap((t) => (t.libre < 4 * h ? [] : [...t.demanda.neg, ...t.demanda.pos]));
    const tope = aceroMaximo(b, d, op) + 0.05;
    const cuantas = (c) => momentos.filter((M) => { const As = pide(M, c), x = Number.isFinite(As) ? bastonesPara(As, c, b, undefined, rec) : null; return x && x.As <= tope; }).length;
    const antes = cuantas(corr);
    if (!avisosTipo.length && antes < momentos.length) {
      const otra = ['5/8"', '3/4"', '1"'].filter((x) => V(x).area >= V(corr.barra).area - 1e-9)
        .flatMap((barra) => Array.from({length: capa(b, barra)}, (_, i) => ({n: i + 1, barra}))).filter((c) => c.n >= 2 && c.n * V(c.barra).area > corr.n * V(corr.barra).area)
        .sort((p, q) => p.n * V(p.barra).area - q.n * V(q.barra).area).map((c) => ({c, n: cuantas(c)})).reduce((m, x) => (x.n > m.n ? x : m), {c: corr, n: antes});
      corr = otra.c;
    }
    // La sección no alcanza: se dibuja lo más que entra (no solo las corridas) y el aviso queda igual.
    const loQueEntra = () => {
      const base = corr.n * V(corr.barra).area, n = Math.min(capa(b, corr.barra), Math.floor((tope - base) / V(corr.barra).area));
      return {n: Math.max(0, n), barra: corr.barra, As: base + Math.max(0, n) * V(corr.barra).area};
    };
    let s0 = Math.min(d / 4, 8 * V(corr.barra).db, 24 * ESTRIBO.db, 0.3), s1 = d / 2, zona = 2 * h;
    for (const t of lista) {
      const avisos = [...avisosTipo];
      // Luz libre menor que 4 veces el peralte (E.060 21.5.1.2): no es una viga del pórtico sino la unión de
      // dos apoyos casi pegados (en la lectura, dos columnas a pocos centímetros). Con ℓn chica, la cortante
      // por capacidad (ΣMpr/ℓn) se dispara y arrastraba a toda la sección (peralte y estribos). Va confinado en
      // todo su largo, no manda en el tipo y queda como observación: unir los apoyos o diseñarlo como viga de
      // gran peralte (E.060 10.7 y 11.8).
      if (t.libre < 4 * h) {
        salida.set(t, {corridas: corr, sup: {izq: {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area, largo: 0}, der: {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area, largo: 0}},
          inf: {izq: {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area, largo: 0}, med: {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area, largo: 0}, der: {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area, largo: 0}},
          Vu: Math.max(0, ...t.demanda.V), fuente: t.demanda.fuente, avisos, cumple: !avisos.length, corto: true,
          observaciones: [`luz libre ${t.libre.toFixed(2)} m menor que 4h = ${(4 * h).toFixed(2)} m (E.060 21.5.1.2): une los dos apoyos o revísalo como viga de gran peralte (E.060 10.7 y 11.8)`]});
        continue;
      }
      const cara = (M) => { const As = pide(M, corr), x = Number.isFinite(As) ? bastonesPara(As, corr, b, undefined, rec) : null; if (!x) avisos.push("el acero no entra en la sección"); return x ?? loQueEntra(); };
      const sup = {izq: cara(t.demanda.neg[0]), der: cara(t.demanda.neg[2])};
      // El positivo en cada cara: la demanda y la mitad del negativo puesto ahí (21.5.2.2).
      const infCara = (M, s) => { const As = Math.max(pide(M, corr), s.As / 2), x = Number.isFinite(As) ? bastonesPara(As, corr, b, undefined, rec) : null; if (!x) avisos.push("el acero no entra en la sección"); return x ?? loQueEntra(); };
      const inf = {izq: infCara(t.demanda.pos[0], sup.izq), med: cara(t.demanda.pos[1]), der: infCara(t.demanda.pos[2], sup.der)};
      const max = aceroMaximo(b, d, op), puesto = Math.max(sup.izq.As, sup.der.As, inf.izq.As, inf.med.As, inf.der.As);
      if (puesto > max + 0.05) avisos.push(`acero de ${puesto.toFixed(1)} cm² mayor que el máximo ${max.toFixed(1)} cm² (E.060 10.3.4)`);
      // Cortante por capacidad, en los dos sentidos del sismo, y el del análisis o la gravedad.
      const Mpr = (As) => 1.25 * momentoNominal(As, b, d, op), Vg = (1.25 * (t.wcm + t.wcv) * t.libre) / 2 + Math.max(0, ...(t.escalera?.efectos?.V ?? [])); // con la escalera, si llega a ella
      const Vcap = Math.max(Mpr(sup.izq.As) + Mpr(inf.der.As), Mpr(inf.izq.As) + Mpr(sup.der.As)) / t.libre + Vg;
      const Vu = Math.max(Vcap, ...t.demanda.V);
      const Vc = 0.17 * raizMPa(fc) * T_M2 * b * d, Vs = Vu / FI_CORTE - Vc, VsMax = 0.66 * raizMPa(fc) * T_M2 * b * d;
      if (Vs > VsMax) avisos.push(`cortante ${Vu.toFixed(1)} t: pide más sección (E.060 11.5.7.9)`);
      const sDe = (vs) => (vs > 0 ? (2 * ESTRIBO.area * (fy / 1000) * d) / vs : Infinity); // Vs = Av·fy·d/s
      const wu = 1.25 * (t.wcm + t.wcv), Vfuera = Math.max(0, Vu - wu * Math.min(zona, t.libre / 2)) / FI_CORTE - Vc;
      s0 = Math.min(s0, sDe(Vs));
      s1 = Math.min(s1, sDe(Vfuera), 2 * ESTRIBO.area * fy * 0.0980665 / (0.35 * b * 1e4)); // Av ≥ 0.35 bw s/fy (11.5.6.2)
      // Largo de cada bastón desde la cara del apoyo, con la regla de la E.060 que lo fija (largosBastones).
      const L = largosBastones({ln: t.libre, h, b, wcm: t.wcm, wcv: t.wcv, demanda: t.demanda, corr, sup, inf}, {...op, recubrimiento: rec});
      const con = (q, l) => ({...q, largo: q.n ? l.largo : 0, ...(q.n ? {regla: l.regla} : {})});
      salida.set(t, {corridas: corr,
        sup: {izq: con(sup.izq, L.sup.izq), der: con(sup.der, L.sup.der)},
        inf: {izq: con(inf.izq, L.inf.izq), med: con(inf.med, L.inf.med), der: con(inf.der, L.inf.der)},
        Vu, fuente: t.demanda.fuente, avisos, cumple: !avisos.length});
    }
    // Separaciones constructivas: confinamiento en múltiplos de 2.5 cm; el resto, de 5 cm y ≤ 0.25.
    const paso0 = Math.floor(s0 / 0.025 + 1e-6) * 0.025, paso1 = Math.max(paso0, Math.min(0.25, Math.floor(s1 / 0.05 + 1e-6) * 0.05));
    const s0c = Math.min(0.15, Math.round(paso0 * 1000) / 1000);
    if (s0c < 0.05 - 1e-9) for (const t of lista) { const a = salida.get(t); a.cumple = false; a.avisos.push("los estribos salen a menos de 5 cm"); }
    const sEst = Math.max(0.05, s0c), n0 = Math.max(1, Math.ceil((zona - 0.05) / sEst - 1e-6));
    const distribucion = `1@0.05, ${n0}@${sEst.toFixed(3).replace(/0$/, "")}, Rto.@${Math.max(sEst, r2(paso1)).toFixed(2)} C/E`;
    tipos[clave] = {b, h, corridas: corr, estribo: ESTRIBO.d, distribucion, cumple: lista.every((t) => salida.get(t).cumple), fuente: lista.every((t) => t.demanda.fuente === "análisis") ? "análisis" : "gravedad", tramos: lista.length, cortos: lista.filter((t) => salida.get(t).corto).length};
    // El tramo corto va confinado en todo su largo (con la separación del confinamiento del tipo).
    // Materiales del diseño: el pórtico calcula con ellos los anclajes y traslapes del despiece.
    for (const t of lista) Object.assign(salida.get(t), {materiales: {fc, fy, recubrimiento: rec}, estribo: ESTRIBO.d, distribucion: salida.get(t).corto ? `1@0.05, Rto.@${sEst.toFixed(3).replace(/0$/, "")}` : distribucion});
  }
  return {tramos: tramos.map((t) => salida.get(t)), tipos};
}

// Viga que no es parte del pórtico sismorresistente (chata, de borde, cumbrera, volado, cimentación): barras
// corridas arriba y abajo que cubren el mayor momento de cada cara, mínimo 10.5.2 y estribos por cortante
// (11.5). Msup y Minf: momentos que traccionan arriba y abajo (t·m); Vu en t. sMax: tope extra de estribos.
export function disenarSecundaria({b, h, Msup = 0, Minf = 0, Vu = 0, fc = 210, fy = fyProyecto(), barras = ['1/2"', '5/8"', '3/4"', '1"'], recubrimiento = recVigas(), sMax = 0.3}) {
  const op = {fc, fy}, d = h - recubrimiento - 0.02, min = aceroMinimo(b, d, op), max = aceroMaximo(b, d, op), avisos = [];
  const pide = (M) => Math.max(min, aceroFlexion(M, b, d, op) ?? Infinity);
  const cara = (M) => {
    const As = pide(M);
    if (As > max + 0.05) return null;
    const entra = (barra) => Math.floor((b - 2 * (recubrimiento + ESTRIBO.db) + 0.025) / (V(barra).db + 0.025) + 1e-9);
    for (const barra of barras) { const n = Math.max(2, Math.ceil(As / V(barra).area - 0.01)); if (n <= entra(barra)) return {n, barra, As: n * V(barra).area}; }
    return null;
  };
  const sup = cara(Msup), inf = cara(Minf);
  if (!sup || !inf) avisos.push("el acero no entra en la sección");
  const Vc = 0.17 * raizMPa(fc) * T_M2 * b * d, Vs = Vu / FI_CORTE - Vc;
  if (Vs > 0.66 * raizMPa(fc) * T_M2 * b * d) avisos.push("el cortante pide más sección (E.060 11.5.7.9)");
  const s = Math.min(d / 2, sMax, Vs > 0 ? (2 * ESTRIBO.area * (fy / 1000) * d) / Vs : Infinity, (2 * ESTRIBO.area * fy * 0.0980665) / (0.35 * b * 1e4));
  const paso = Math.floor(s / 0.025 + 1e-6) * 0.025;
  if (paso < 0.05 - 1e-9) avisos.push("los estribos salen a menos de 5 cm");
  return {sup, inf, estribo: ESTRIBO.d, distribucion: `1@0.05, Rto.@${Math.max(0.05, paso).toFixed(3).replace(/0$/, "")} C/E`, Vu, avisos, cumple: !avisos.length};
}

// Clase de una viga secundaria: la cumbrera, las chatas y las demás no se mezclan aunque midan lo mismo.
export const claseSecundaria = (v) => (/CUMBRERA/i.test(v.tipo ?? "") ? "CUMBRERA" : /^VCH/i.test(v.tipo ?? "") ? "VCH" : /VARIABLE/i.test(v.tipo ?? "") ? "VOLADO" : "V");
export const claveSecundaria = (v) => `${claseSecundaria(v)}|${v.b.toFixed(2)}x${v.h.toFixed(2)}`;

// Una secundaria lleva el mismo acero en todas las plantas (un solo cuadro): por clase y sección gobierna el mayor
// acero de cada cara y la menor separación de estribos. Como cada viga cumplía con menos y la sección es la misma,
// sigue cumpliendo mínimo, máximo y espaciamiento (E.060 10.3.4, 10.5.2 y 11.5.5): cada juego ya entró en una capa de
// esa sección. Cambia el objeto `secundaria` en su sitio: es el mismo que lee el pórtico en los volados.
export function uniformarSecundarias(vigas) {
  const grupos = new Map();
  for (const v of vigas) if (v.secundaria?.sup && v.secundaria?.inf) { const k = claveSecundaria(v); grupos.set(k, [...(grupos.get(k) ?? []), v.secundaria]); }
  for (const g of grupos.values()) {
    const mayor = (cara) => g.map((s) => s[cara]).reduce((p, q) => (q.As > p.As + 1e-9 ? q : p));
    const est = g.reduce((p, q) => (posicionesEstribos(q.distribucion, 5).length > posicionesEstribos(p.distribucion, 5).length ? q : p));
    const juego = {sup: mayor("sup"), inf: mayor("inf"), estribo: est.estribo, distribucion: est.distribucion};
    for (const s of g) Object.assign(s, juego);
  }
  return grupos.size;
}

// Viga de cimentación entre dos zapatas. excentricidades: {M0, M1} = Pu·e en cada extremo (t·m, con el signo
// que tracciona arriba); la viga lo toma y lo lleva al otro extremo (varía linealmente). wu: peso propio y
// muro (t/m), que además la flexiona hacia abajo como continua. Pu: la mayor carga de sus columnas, para el
// 10 % de tracción con que amarra las zapatas. E.060 21.12.3.1 y 21.12.3.2 (acero continuo, dimensión menor
// ≥ L/20 sin pasar de 0.40 m, estribos ≤ la menor dimensión, 0.30 m y 16 db).
export function disenarVigaCimentacion({b, h, libre, entreColumnas, M0 = 0, M1 = 0, wu = 0, Pu = 0, fc = CRITERIOS.concreto?.cimentacion ?? 210, fy = fyProyecto(), recubrimiento = CRITERIOS.cimentacion?.recubrimiento ?? 0.075}) {
  const M = Math.max(M0, M1), q = (wu * libre ** 2) / 10;
  const amarre = (0.1 * Pu * 1000) / (FI_FLEXION * fy) / 2; // cm² por cara
  const r = disenarSecundaria({b, h, Msup: M + q, Minf: Math.max(q, M / 2), Vu: Math.abs(M0 - M1) / Math.max(0.3, libre) + (wu * libre) / 2, fc, fy, barras: ['5/8"', '3/4"', '1"'], recubrimiento, sMax: Math.min(b, h, 0.3, 16 * V('5/8"').db)});
  for (const k of ["sup", "inf"]) if (r[k] && r[k].As < amarre) r[k] = {...r[k], n: Math.ceil(amarre / V(r[k].barra).area - 0.01), As: Math.ceil(amarre / V(r[k].barra).area - 0.01) * V(r[k].barra).area};
  const minima = Math.min(0.4, (entreColumnas ?? libre) / 20);
  if (Math.min(b, h) < minima - 1e-6) { r.avisos.push(`el ancho ${b.toFixed(2)} m es menor que L/20 = ${minima.toFixed(2)} m (E.060 21.12.3.2)`); r.cumple = false; }
  return {...r, M, Msup: M + q, Minf: Math.max(q, M / 2), minima, recubrimiento};
}

// Acero lateral (superficial) de una viga peraltada: E.060 9.9.6 lo pide con h > 900 mm, repartido en las dos
// caras laterales a s ≤ 300 mm; el despacho lo pone desde h = 0.90 a ≈0.20 m (CRITERIOS.vigaCimentacion.lateral,
// edificio9: 0.40x0.90 con «+6Ø3/8"», 3 por cara). Devuelve {porCara, barra, separacion} o null si no lleva.
export function aceroLateralViga(h, {recubrimiento = CRITERIOS.cimentacion?.recubrimiento ?? 0.075, barraPrincipal = '5/8"', criterio = CRITERIOS.vigaCimentacion?.lateral} = {}) {
  if (!criterio || h < Math.min(criterio.desde, 0.9 + 1e-9) - 1e-9) return null;
  const s = Math.min(criterio.separacion, 0.3);                       // 9.9.6: s ≤ 300 mm
  const libre = h - 2 * (recubrimiento + ESTRIBO.db + V(barraPrincipal).db / 2);
  const porCara = Math.max(1, Math.ceil(libre / s - 1e-9) - 1);
  return {porCara, n: 2 * porCara, barra: criterio.barra, separacion: libre / (porCara + 1)};
}

export {FI_FLEXION};
