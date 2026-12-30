// Flexocompresión de una columna de cualquier forma (rectangular, girada, L, T, trapecio) en JavaScript puro: momento
// nominal para una carga axial y una dirección, con las hipótesis de E.060 10.2 (deformación última 0.003, bloque de
// 0.85 f'c con β1, acero elastoplástico con Es = 2×10⁶ kg/cm²). La usan la columna fuerte – viga débil (21.6.2) y la
// excepción del núcleo (21.6.4.1 d). El diseño con las combinaciones sísmicas sigue en Análisis Estructural.
// Unidades: m, cm² y toneladas.

const DIAMETRO = {'3/8"': 0.9525, '1/2"': 1.27, '5/8"': 1.5875, '3/4"': 1.905, '1"': 2.54};
export const areaBarra = (b) => Math.PI * ((DIAMETRO[b] ?? DIAMETRO['5/8"']) / 2) ** 2;
const ES = 2e6;
export const beta1 = (fc) => Math.max(0.65, Math.min(0.85, 0.85 - (0.05 * (fc - 280)) / 70));

const orientado = (pts) => (pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - p.y * q.x; }, 0) < 0 ? [...pts].reverse() : pts);
function areaYCentro(pts) {
  let A = 0, X = 0, Y = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], c = p.x * q.y - q.x * p.y; A += c; X += (p.x + q.x) * c; Y += (p.y + q.y) * c; });
  return Math.abs(A) < 1e-12 ? {A: 0, x: 0, y: 0} : {A: A / 2, x: X / (3 * A), y: Y / (3 * A)};
}
// Parte del polígono con (p·u) ≥ s (Sutherland-Hodgman; en una L puede dejar un puente de área nula, que no cuenta).
function recorte(pts, u, s) {
  const out = [], d = (p) => p.x * u.x + p.y * u.y - s;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], a = d(p), b = d(q);
    if (a >= 0) out.push(p);
    if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); out.push({x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t}); }
  });
  return out;
}

/** Sección lista para calcular. varillas: [{x, y, As (cm²)}]; centro: respecto a qué punto se toma el momento. */
export function seccionDeColumna(contorno, varillas, {fc = 210, fy = 4200, centro = null} = {}) {
  // Con el origen en la propia columna: con coordenadas de obra (miles de metros) el área perdía todos sus decimales.
  const o = contorno[0], local = (p) => ({...p, x: p.x - o.x, y: p.y - o.y}), pts = orientado(contorno.map(local)), g = areaYCentro(pts), c = centro ? local(centro) : g;
  return {pts, varillas: varillas.map(local), fc, fy, Ag: g.A, centro: {x: c.x, y: c.y}, centroPlanta: {x: c.x + o.x, y: c.y + o.y}, As: varillas.reduce((s, v) => s + v.As, 0)};
}
export const axialMaxima = (S) => (0.85 * S.fc * (S.Ag * 1e4 - S.As) + S.fy * S.As) / 1000; // Po, 10.3.6

/** Momento nominal (t·m) con la carga axial P (t, compresión +) y la compresión hacia u = {x, y}. 0 si P no cabe. */
export function momentoNominalColumna(S, P, u) {
  const L = Math.hypot(u.x, u.y), n = {x: u.x / L, y: u.y / L}, s = (p) => p.x * n.x + p.y * n.y;
  const max = Math.max(...S.pts.map(s)), min = Math.min(...S.pts.map(s)), s0 = s(S.centro), b1 = beta1(S.fc);
  const en = (c) => {
    const eje = max - c, bloque = max - b1 * c, g = areaYCentro(recorte(S.pts, n, bloque));
    let N = 0.85 * S.fc * g.A * 10, M = N * (s(g) - s0); // t
    for (const v of S.varillas) {
      const f = Math.max(-S.fy, Math.min(S.fy, (0.003 * (s(v) - eje) * ES) / c)) - (s(v) >= bloque ? 0.85 * S.fc : 0), F = (f * v.As) / 1000;
      N += F; M += F * (s(v) - s0);
    }
    return {N, M};
  };
  let a = 1e-4, b = (max - min) * 20;
  if (P > en(b).N || P < en(a).N) return 0;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (en(m).N < P) a = m; else b = m; }
  return Math.max(0, en((a + b) / 2).M);
}

/**
 * ¿El núcleo confinado, solo, resiste las combinaciones del análisis (E.060 21.6.4.1 d)? El análisis entrega la relación
 * demanda/capacidad de la sección completa; el núcleo basta si esa relación no pasa la menor razón entre las dos
 * resistencias, medida sobre el mismo rayo P–M en todas las direcciones. Sin análisis no hay demostración: false.
 */
export function nucleoResiste({contorno, nucleo, varillas, porBarra, ratio, fc = 210, fy = 4200}) {
  if (!(ratio > 0) || !nucleo || nucleo === contorno) return false;
  const barras = conArea(varillas, porBarra), T = seccionDeColumna(contorno, barras, {fc, fy}), N = seccionDeColumna(nucleo, barras, {fc, fy, centro: T.centroPlanta}), Po = axialMaxima(T);
  let k = (0.8 * axialMaxima(N)) / (0.8 * Po);
  for (let a = 0; a < 360; a += 30) for (const f of [0, 0.1, 0.2, 0.3, 0.45, 0.6]) {
    const u = {x: Math.cos((a * Math.PI) / 180), y: Math.sin((a * Math.PI) / 180)}, P = f * Po, M = momentoNominalColumna(T, P, u);
    if (!(M > 0)) continue;
    let lo = 0, hi = 1;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (momentoNominalColumna(N, m * P, u) >= m * M) lo = m; else hi = m; }
    k = Math.min(k, lo);
  }
  return ratio <= k + 1e-9;
}

/** Área de cada varilla: los grupos en el orden en que el cuadro las reparte. */
export const conArea = (varillas, porBarra) => varillas.map((p, i) => { let k = i; return {x: p.x, y: p.y, As: areaBarra((porBarra.find((g) => (k -= g.n) < 0) ?? porBarra.at(-1)).barra)}; });
