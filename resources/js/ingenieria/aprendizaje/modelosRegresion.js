// Modelos de REGRESIÓN sin dependencias, para corregir una medida sobre la regla (Δh, Δb en m).
// Mismo espíritu que modelos.js (clasificación): JSON plano, semilla fija, el navegador predice con
// exactamente lo que se entrenó (scripts/agente/entrenar-dimensiones.mjs).
//   - boosting: árboles de regresión potenciados (gradient boosting, pérdida cuadrática, contracción y
//     submuestreo). Empieza en 0 = la regla: con pocos datos se queda cerca de ella.
//   - red: red neuronal de dos capas ocultas (tanh), salida lineal, Adam y L2.
//   - sesgo: la corrección media del entrenamiento (línea base trivial: si un modelo no le gana a
//     esto, solo aprendió el estilo de un proyecto).
//   - bosqueClases: bosque aleatorio que elige la corrección discreta (pasos de 5 cm) y se abstiene
//     (corrección 0) si la clase ganadora no junta «umbral» de los votos.
import {aleatorio} from "./modelos.js";

const vector = (rasgos, nombres) => nombres.map((k) => Number(rasgos?.[k]) || 0);
const media = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
const r = (z) => Math.round(z * 1e5) / 1e5;

// ---------- Árbol de regresión (CART, varianza) ----------

function umbrales(valores, max = 24) {
  const u = [...new Set(valores)].sort((a, b) => a - b);
  if (u.length <= 1) return [];
  const medios = u.slice(1).map((v, i) => (v + u[i]) / 2);
  if (medios.length <= max) return medios;
  return Array.from({length: max}, (_, i) => medios[Math.floor(((i + 0.5) * medios.length) / max)]);
}

function crecer(X, y, idx, opc, prof, rnd) {
  const n = idx.length, suma = idx.reduce((s, i) => s + y[i], 0);
  const hoja = {v: r(suma / (n || 1))};
  if (prof >= opc.profundidad || n < 2 * opc.minHoja) return hoja;
  const d = X[0].length;
  let rasgos = [...Array(d).keys()];
  if (opc.rasgosPorNodo && opc.rasgosPorNodo < d) {
    for (let i = d - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rasgos[i], rasgos[j]] = [rasgos[j], rasgos[i]]; }
    rasgos = rasgos.slice(0, opc.rasgosPorNodo);
  }
  // Reducción de la suma de cuadrados: maximizar sI²/nI + sD²/nD.
  const base = (suma * suma) / n;
  let mejor = null;
  for (const f of rasgos) {
    for (const t of umbrales(idx.map((i) => X[i][f]))) {
      let nI = 0, sI = 0;
      for (const i of idx) if (X[i][f] <= t) { nI++; sI += y[i]; }
      const nD = n - nI;
      if (nI < opc.minHoja || nD < opc.minHoja) continue;
      const ganancia = (sI * sI) / nI + ((suma - sI) ** 2) / nD - base;
      if (!mejor || ganancia > mejor.ganancia) mejor = {f, t, ganancia};
    }
  }
  if (!mejor || mejor.ganancia <= 1e-9) return hoja;
  const izq = idx.filter((i) => X[i][mejor.f] <= mejor.t), der = idx.filter((i) => X[i][mejor.f] > mejor.t);
  return {f: mejor.f, t: r(mejor.t), izq: crecer(X, y, izq, opc, prof + 1, rnd), der: crecer(X, y, der, opc, prof + 1, rnd)};
}
const bajar = (nodo, x) => { let q = nodo; while (q.izq) q = x[q.f] <= q.t ? q.izq : q.der; return q.v; };

export function entrenarBoosting(X, y, rasgos, {rondas = 120, profundidad = 3, minHoja = 10, tasa = 0.08, submuestra = 0.7, semilla = 5} = {}) {
  const rnd = aleatorio(semilla), n = X.length, F = Array(n).fill(0), arboles = [];
  const d = X[0]?.length ?? 0;
  for (let k = 0; k < rondas; k++) {
    const residuo = y.map((v, i) => v - F[i]);
    const idx = [...Array(n).keys()].filter(() => rnd() < submuestra);
    if (idx.length < 2 * minHoja) continue;
    const arbol = crecer(X, residuo, idx, {profundidad, minHoja, rasgosPorNodo: Math.max(1, Math.round(0.7 * d))}, 0, rnd);
    arboles.push(arbol);
    for (let i = 0; i < n; i++) F[i] += tasa * bajar(arbol, X[i]);
  }
  return {tipo: "boosting", rasgos, tasa, arboles};
}

// ---------- Red neuronal de dos capas ocultas (regresión) ----------

function escalado(X) {
  const d = X[0].length;
  const m = Array.from({length: d}, (_, j) => media(X.map((x) => x[j])));
  // Un rasgo constante da una desviación ~1e-17 que al redondear el JSON queda en 0: se usa 1.
  const s = Array.from({length: d}, (_, j) => { const v = Math.sqrt(media(X.map((x) => (x[j] - m[j]) ** 2))); return v > 1e-6 ? v : 1; });
  return {media: m, desv: s};
}
const escalar = (x, e) => x.map((v, j) => (v - e.media[j]) / e.desv[j]);

export function entrenarRedProfunda(X, y, rasgos, {capas = [24, 12], epocas = 250, lote = 32, aprendizaje = 0.004, l2 = 2e-3, semilla = 9} = {}) {
  const rnd = aleatorio(semilla), e = escalado(X), Z = X.map((x) => escalar(x, e));
  const sy = Math.sqrt(media(y.map((v) => v * v))) || 1; // sin centrar: 0 sigue siendo "la regla"
  const Y = y.map((v) => v / sy);
  const gauss = () => { const u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const tam = [Z[0].length, ...capas, 1];
  const W = tam.slice(1).map((m, l) => Array.from({length: m}, () => Array.from({length: tam[l]}, () => gauss() * Math.sqrt(1 / tam[l]))));
  const B = tam.slice(1).map((m) => Array(m).fill(0));
  // La salida empieza en cero: al inicio la red ES la regla.
  W.at(-1).forEach((fila) => fila.fill(0));
  const ceros = () => ({W: W.map((c) => c.map((f) => f.map(() => 0))), B: B.map((c) => c.map(() => 0))});
  const m1 = ceros(), m2 = ceros();
  const B1 = 0.9, B2 = 0.999, EPS = 1e-8;
  let paso = 0;
  const orden = [...Z.keys()];
  const L = W.length;
  for (let ep = 0; ep < epocas; ep++) {
    for (let i = orden.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [orden[i], orden[j]] = [orden[j], orden[i]]; }
    for (let s = 0; s < orden.length; s += lote) {
      const g = ceros(), tanda = orden.slice(s, s + lote);
      for (const i of tanda) {
        // Adelante
        const a = [Z[i]];
        for (let l = 0; l < L; l++) {
          const z = W[l].map((w, k) => w.reduce((t, wj, j) => t + wj * a[l][j], B[l][k]));
          a.push(l < L - 1 ? z.map(Math.tanh) : z);
        }
        // Atrás (pérdida cuadrática)
        let delta = [a[L][0] - Y[i]];
        for (let l = L - 1; l >= 0; l--) {
          for (let k = 0; k < W[l].length; k++) {
            g.B[l][k] += delta[k];
            for (let j = 0; j < W[l][k].length; j++) g.W[l][k][j] += delta[k] * a[l][j];
          }
          if (l > 0) delta = a[l].map((aj, j) => (1 - aj * aj) * W[l].reduce((t, w, k) => t + w[j] * delta[k], 0));
        }
      }
      paso++;
      const nT = tanda.length;
      const adam = (val, grad, l, k, j) => {
        const M = j === undefined ? m1.B[l] : m1.W[l][k], V = j === undefined ? m2.B[l] : m2.W[l][k], q = j === undefined ? k : j;
        M[q] = B1 * M[q] + (1 - B1) * grad; V[q] = B2 * V[q] + (1 - B2) * grad * grad;
        return val - (aprendizaje * (M[q] / (1 - B1 ** paso))) / (Math.sqrt(V[q] / (1 - B2 ** paso)) + EPS);
      };
      for (let l = 0; l < L; l++) for (let k = 0; k < W[l].length; k++) {
        for (let j = 0; j < W[l][k].length; j++) W[l][k][j] = adam(W[l][k][j], g.W[l][k][j] / nT + l2 * W[l][k][j], l, k, j);
        B[l][k] = adam(B[l][k], g.B[l][k] / nT, l, k);
      }
    }
  }
  return {tipo: "red2", rasgos, escala: {media: e.media.map(r), desv: e.desv.map(r)}, escalaY: r(sy), W: W.map((c) => c.map((f) => f.map(r))), B: B.map((c) => c.map(r))};
}

export function entrenarSesgo(X, y, rasgos) {
  return {tipo: "sesgo", rasgos, v: r(media(y))};
}

// ---------- Bosque de clasificación (corrección discreta en pasos de 5 cm) ----------
// La medida del despacho es comercial: aprender la CLASE de corrección (−0.10, −0.05, 0, +0.05, …)
// acierta la sección exacta mejor que una regresión que promedia. Si la clase ganadora no llega a
// «umbral» de votos, el modelo se abstiene (corrección 0 = la regla).

function crecerClases(X, y, K, idx, opc, prof, rnd) {
  const n = idx.length, cuenta = Array(K).fill(0);
  for (const i of idx) cuenta[y[i]]++;
  const hoja = {p: cuenta.map((c) => r(c / (n || 1)))};
  if (prof >= opc.profundidad || n < 2 * opc.minHoja || cuenta.filter(Boolean).length < 2) return hoja;
  const d = X[0].length;
  let rasgos = [...Array(d).keys()];
  for (let i = d - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rasgos[i], rasgos[j]] = [rasgos[j], rasgos[i]]; }
  rasgos = rasgos.slice(0, opc.rasgosPorNodo);
  const gini = (c, m) => (m ? 1 - c.reduce((s, v) => s + (v / m) ** 2, 0) : 0);
  const base = gini(cuenta, n);
  let mejor = null;
  for (const f of rasgos) {
    for (const t of umbrales(idx.map((i) => X[i][f]))) {
      const cI = Array(K).fill(0);
      let nI = 0;
      for (const i of idx) if (X[i][f] <= t) { cI[y[i]]++; nI++; }
      const nD = n - nI;
      if (nI < opc.minHoja || nD < opc.minHoja) continue;
      const ganancia = base - (nI / n) * gini(cI, nI) - (nD / n) * gini(cuenta.map((c, k) => c - cI[k]), nD);
      if (!mejor || ganancia > mejor.ganancia) mejor = {f, t, ganancia};
    }
  }
  if (!mejor || mejor.ganancia <= 1e-6) return hoja;
  const izq = idx.filter((i) => X[i][mejor.f] <= mejor.t), der = idx.filter((i) => X[i][mejor.f] > mejor.t);
  return {f: mejor.f, t: r(mejor.t), izq: crecerClases(X, y, K, izq, opc, prof + 1, rnd), der: crecerClases(X, y, K, der, opc, prof + 1, rnd)};
}
const hojaClases = (nodo, x) => { let q = nodo; while (q.izq) q = x[q.f] <= q.t ? q.izq : q.der; return q.p; };

// y: corrección en metros; se discretiza a pasos de «paso» m.
export function entrenarBosqueClases(X, y, rasgos, {arboles = 60, profundidad = 6, minHoja = 5, paso = 0.05, umbral = 0.5, semilla = 13} = {}) {
  const rnd = aleatorio(semilla), n = X.length, d = X[0]?.length ?? 1;
  const clases = [...new Set(y.map((v) => Math.round(v / paso)))].sort((a, b) => a - b);
  const yc = y.map((v) => clases.indexOf(Math.round(v / paso)));
  const lista = [];
  for (let k = 0; k < arboles; k++) {
    const idx = Array.from({length: n}, () => Math.floor(rnd() * n));
    lista.push(crecerClases(X, yc, clases.length, idx, {profundidad, minHoja, rasgosPorNodo: Math.max(1, Math.round(Math.sqrt(d)))}, 0, rnd));
  }
  return {tipo: "bosqueClases", rasgos, valores: clases.map((c) => r(c * paso)), umbral, arboles: lista};
}

// Probabilidad de cada corrección (en el orden de modelo.valores).
export function probabilidadesClases(modelo, rasgos) {
  const x = Array.isArray(rasgos) ? rasgos : vector(rasgos, modelo.rasgos);
  const p = Array(modelo.valores.length).fill(0);
  for (const a of modelo.arboles) hojaClases(a, x).forEach((v, k) => { p[k] += v / modelo.arboles.length; });
  return p;
}

// ---------- Predicción ----------

export function predecirRegresion(modelo, rasgos) {
  const x = Array.isArray(rasgos) ? rasgos : vector(rasgos, modelo.rasgos);
  switch (modelo.tipo) {
    case "boosting": return modelo.arboles.reduce((s, a) => s + modelo.tasa * bajar(a, x), 0);
    case "red2": {
      let a = escalar(x, modelo.escala);
      modelo.W.forEach((capa, l) => {
        const z = capa.map((w, k) => w.reduce((t, wj, j) => t + wj * a[j], modelo.B[l][k]));
        a = l < modelo.W.length - 1 ? z.map(Math.tanh) : z;
      });
      return a[0] * modelo.escalaY;
    }
    case "sesgo": return modelo.v;
    case "bosqueClases": {
      const p = probabilidadesClases(modelo, x);
      const k = p.indexOf(Math.max(...p));
      return p[k] >= modelo.umbral ? modelo.valores[k] : 0;
    }
    default: throw new Error(`Modelo de regresión desconocido: ${modelo.tipo}`);
  }
}

export const ENTRENADORES_REGRESION = {boosting: entrenarBoosting, red2: entrenarRedProfunda, sesgo: entrenarSesgo, bosqueClases: entrenarBosqueClases};
export const matrizRegresion = (muestras, rasgos, objetivo) => ({X: muestras.map((m) => vector(m.rasgos, rasgos)), y: muestras.map(objetivo)});
