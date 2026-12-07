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

const V = (d) => VARILLAS.find((v) => v.d === d);
const raizMPa = (fc) => Math.sqrt(fc * 0.0980665), T_M2 = 101.97162;
const REC = 0.04, ESTRIBO = V('3/8"');
const r2 = (v) => Math.round(v * 100) / 100;
const arriba05 = (v) => Math.round(Math.ceil(v / 0.05 - 1e-6) * 5) / 100;

export const peralteEfectivo = (h, capas = 1) => h - (capas > 1 ? 0.09 : 0.06);
// Barras que entran en una capa: separación libre ≥ 2.5 cm entre barras.
export const barrasPorCapa = (b, barra) => Math.floor((b - 2 * (REC + ESTRIBO.db) + 0.025) / (V(barra).db + 0.025) + 1e-9);
export const aceroMinimo = (b, d, {fc = 210, fy = 4200} = {}) => ((0.22 * raizMPa(fc)) / (fy * 0.0980665)) * b * d * 1e4;
export const aceroMaximo = (b, d, {fc = 210, fy = 4200} = {}) => {
  const balanceada = 0.85 * 0.85 * (fc / fy) * (6000 / (6000 + fy)); // β1 = 0.85 hasta f'c = 280
  return Math.min(0.75 * balanceada, 0.025) * b * d * 1e4;
};
// Momento nominal (t·m) de As (cm²) en tracción.
export const momentoNominal = (As, b, d, {fc = 210, fy = 4200} = {}) => (As * fy * (d * 100 - (As * fy) / (1.7 * fc * b * 100))) / 1e5;

// Momentos de diseño de una línea de vigas por gravedad. tramos: [{luz, libre, wcm, wcv}] en t/m, continuos
// sobre sus columnas. Apoyos simples con la viva alternada; en los extremos, como mínimo w·ln²/16.
export function demandaGravedad(tramos) {
  const env = envolvente(tramos.map((t) => t.luz), tramos.map((t) => 1.4 * t.wcm), tramos.map((t) => 1.7 * t.wcv));
  return tramos.map((t, i) => {
    const wu = 1.4 * t.wcm + 1.7 * t.wcv, cara = (t.luz - t.libre) / 2;
    const enCara = (apoyo, V0, extremo) => {
      const M = Math.max(0, -env.apoyos[apoyo] - (V0 * cara * 2) / 3);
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
function bastonesPara(As, corr, b, opciones = ['5/8"', '3/4"', '1"']) {
  const base = corr.n * V(corr.barra).area;
  if (As <= base + 0.02) return {n: 0, barra: corr.barra, As: base};
  // Del mismo diámetro que las corridas mientras entren; si no, el siguiente (no se mezclan 5/8" y 1").
  for (const barra of opciones) {
    if (V(barra).area < V(corr.barra).area - 1e-9) continue;
    const n = Math.max(1, Math.ceil((As - base) / V(barra).area - 0.01));
    if (n <= Math.max(2, barrasPorCapa(b, barra))) return {n, barra, As: base + n * V(barra).area};
  }
  return null;
}

// tramos: [{b, h, libre, wcm, wcv, demanda: {neg[3], pos[3], V[2], fuente}}]. Las corridas y los estribos se
// uniforman por sección (como el cuadro de vigas); los bastones son de cada apoyo y tramo.
export function disenarVigas(tramos, {fc = 210, fy = 4200, base = {n: 3, barra: '5/8"'}} = {}) {
  const op = {fc, fy};
  const porSeccion = new Map();
  for (const t of tramos) { const k = `${t.b.toFixed(2)}x${t.h.toFixed(2)}`; (porSeccion.get(k) ?? porSeccion.set(k, []).get(k)).push(t); }
  const salida = new Map(), tipos = {};
  for (const [clave, lista] of porSeccion) {
    const {b, h} = lista[0], d = peralteEfectivo(h), min = aceroMinimo(b, d, op);
    // Acero que pide cada sección; con muchas barras, en dos capas (menor peralte efectivo).
    const pide = (M, corr) => {
      let As = Math.max(min, aceroFlexion(M, b, d, op) ?? Infinity);
      const x = bastonesPara(As, corr, b);
      if (x && corr.n + x.n > barrasPorCapa(b, V(x.barra).db > V(corr.barra).db ? x.barra : corr.barra)) As = Math.max(min, aceroFlexion(M, b, peralteEfectivo(h, 2), op) ?? Infinity);
      return As;
    };
    // Corridas: las del despacho o las que pidan el mínimo y 1/4 del mayor acero de las caras.
    const mayor = Math.max(0, ...lista.flatMap((t) => [t.demanda.neg[0], t.demanda.neg[2]]).map((M) => aceroFlexion(M, b, d, op) ?? 0));
    const necesita = Math.max(min, mayor / 4, ...lista.map((t) => aceroFlexion(t.demanda.neg[1], b, d, op) ?? 0));
    let corr = null;
    for (const barra of ['5/8"', '3/4"', '1"'].filter((x) => V(x).area >= V(base.barra).area - 1e-9)) {
      const n = Math.max(2, barra === base.barra ? Math.min(base.n, barrasPorCapa(b, barra)) : 2, Math.ceil(necesita / V(barra).area - 1e-6));
      if (n <= barrasPorCapa(b, barra)) { corr = {n, barra}; break; }
    }
    const avisosTipo = [];
    if (!corr) { avisosTipo.push("el acero corrido no entra en una capa"); corr = {n: Math.max(2, barrasPorCapa(b, '1"')), barra: '1"'}; }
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
      const cara = (M) => { const As = pide(M, corr), x = Number.isFinite(As) ? bastonesPara(As, corr, b) : null; if (!x) avisos.push("el acero no entra en la sección"); return x ?? {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area}; };
      const sup = {izq: cara(t.demanda.neg[0]), der: cara(t.demanda.neg[2])};
      // El positivo en cada cara: la demanda y la mitad del negativo puesto ahí (21.5.2.2).
      const infCara = (M, s) => { const As = Math.max(pide(M, corr), s.As / 2), x = Number.isFinite(As) ? bastonesPara(As, corr, b) : null; if (!x) avisos.push("el acero no entra en la sección"); return x ?? {n: 0, barra: corr.barra, As: corr.n * V(corr.barra).area}; };
      const inf = {izq: infCara(t.demanda.pos[0], sup.izq), med: cara(t.demanda.pos[1]), der: infCara(t.demanda.pos[2], sup.der)};
      const max = aceroMaximo(b, d, op), puesto = Math.max(sup.izq.As, sup.der.As, inf.izq.As, inf.med.As, inf.der.As);
      if (puesto > max + 0.05) avisos.push(`acero de ${puesto.toFixed(1)} cm² mayor que el máximo ${max.toFixed(1)} cm² (E.060 10.3.4)`);
      // Cortante por capacidad, en los dos sentidos del sismo, y el del análisis o la gravedad.
      const Mpr = (As) => 1.25 * momentoNominal(As, b, d, op), Vg = (1.25 * (t.wcm + t.wcv) * t.libre) / 2;
      const Vcap = Math.max(Mpr(sup.izq.As) + Mpr(inf.der.As), Mpr(inf.izq.As) + Mpr(sup.der.As)) / t.libre + Vg;
      const Vu = Math.max(Vcap, ...t.demanda.V);
      const Vc = 0.17 * raizMPa(fc) * T_M2 * b * d, Vs = Vu / FI_CORTE - Vc, VsMax = 0.66 * raizMPa(fc) * T_M2 * b * d;
      if (Vs > VsMax) avisos.push(`cortante ${Vu.toFixed(1)} t: pide más sección (E.060 11.5.7.9)`);
      const sDe = (vs) => (vs > 0 ? (2 * ESTRIBO.area * (fy / 1000) * d) / vs : Infinity); // Vs = Av·fy·d/s
      const wu = 1.25 * (t.wcm + t.wcv), Vfuera = Math.max(0, Vu - wu * Math.min(zona, t.libre / 2)) / FI_CORTE - Vc;
      s0 = Math.min(s0, sDe(Vs));
      s1 = Math.min(s1, sDe(Vfuera), 2 * ESTRIBO.area * fy * 0.0980665 / (0.35 * b * 1e4)); // Av ≥ 0.35 bw s/fy (11.5.6.2)
      const largo = (x) => arriba05(t.libre / 4 + d);
      salida.set(t, {corridas: corr,
        sup: {izq: {...sup.izq, largo: sup.izq.n ? Math.min(largo(), r2(t.libre / 2)) : 0}, der: {...sup.der, largo: sup.der.n ? Math.min(largo(), r2(t.libre / 2)) : 0}},
        inf: {izq: {...inf.izq, largo: inf.izq.n ? Math.min(largo(), r2(t.libre / 2)) : 0}, med: {...inf.med, largo: inf.med.n ? arriba05(0.7 * t.libre) : 0}, der: {...inf.der, largo: inf.der.n ? Math.min(largo(), r2(t.libre / 2)) : 0}},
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
    for (const t of lista) Object.assign(salida.get(t), {estribo: ESTRIBO.d, distribucion: salida.get(t).corto ? `1@0.05, Rto.@${sEst.toFixed(3).replace(/0$/, "")}` : distribucion});
  }
  return {tramos: tramos.map((t) => salida.get(t)), tipos};
}

// Viga que no es parte del pórtico sismorresistente (chata, de borde, cumbrera, volado, cimentación): barras
// corridas arriba y abajo que cubren el mayor momento de cada cara, mínimo 10.5.2 y estribos por cortante
// (11.5). Msup y Minf: momentos que traccionan arriba y abajo (t·m); Vu en t. sMax: tope extra de estribos.
export function disenarSecundaria({b, h, Msup = 0, Minf = 0, Vu = 0, fc = 210, fy = 4200, barras = ['1/2"', '5/8"', '3/4"', '1"'], recubrimiento = 0.04, sMax = 0.3}) {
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

// Viga de cimentación entre dos zapatas. excentricidades: {M0, M1} = Pu·e en cada extremo (t·m, con el signo
// que tracciona arriba); la viga lo toma y lo lleva al otro extremo (varía linealmente). wu: peso propio y
// muro (t/m), que además la flexiona hacia abajo como continua. Pu: la mayor carga de sus columnas, para el
// 10 % de tracción con que amarra las zapatas. E.060 21.12.3.1 y 21.12.3.2 (acero continuo, dimensión menor
// ≥ L/20 sin pasar de 0.40 m, estribos ≤ la menor dimensión, 0.30 m y 16 db).
export function disenarVigaCimentacion({b, h, libre, entreColumnas, M0 = 0, M1 = 0, wu = 0, Pu = 0, fc = 210, fy = 4200}) {
  const M = Math.max(M0, M1), q = (wu * libre ** 2) / 10;
  const amarre = (0.1 * Pu * 1000) / (FI_FLEXION * fy) / 2; // cm² por cara
  const r = disenarSecundaria({b, h, Msup: M + q, Minf: Math.max(q, M / 2), Vu: Math.abs(M0 - M1) / Math.max(0.3, libre) + (wu * libre) / 2, fc, fy, barras: ['5/8"', '3/4"', '1"'], recubrimiento: 0.07, sMax: Math.min(b, h, 0.3, 16 * V('5/8"').db)});
  for (const k of ["sup", "inf"]) if (r[k] && r[k].As < amarre) r[k] = {...r[k], n: Math.ceil(amarre / V(r[k].barra).area - 0.01), As: Math.ceil(amarre / V(r[k].barra).area - 0.01) * V(r[k].barra).area};
  const minima = Math.min(0.4, (entreColumnas ?? libre) / 20);
  if (Math.min(b, h) < minima - 1e-6) { r.avisos.push(`el ancho ${b.toFixed(2)} m es menor que L/20 = ${minima.toFixed(2)} m (E.060 21.12.3.2)`); r.cumple = false; }
  return {...r, M, minima};
}

export {FI_FLEXION};
