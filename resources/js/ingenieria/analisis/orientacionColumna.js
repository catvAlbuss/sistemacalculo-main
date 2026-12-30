// Orientación en planta de una columna o placa para el modelo de análisis. En ETABS (y en el motor
// propio) el peralte D de una columna va sobre su eje local 2 = X de la planta con ANG 0, y el ancho B
// sobre el eje local 3 = Y. Una rectangular de 0.30 (X) x 1.50 (Y) es D 0.30, B 1.50: al revés queda
// girada 90° y cambia la rigidez de todo el edificio. Las L y T se orientan con ANG (giro
// antihorario); sus vértices sin girar están en cad/lib/sectionPolygon.js:
//   L: esquina arriba-izquierda (−X, +Y) · T: ala a la derecha (+X), alma hacia −X.
// Puro: recibe la columna leída (b = medida en X, h = medida en Y, contorno en planta).

const dentro = (pts, x, y) => {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) d = !d;
  }
  return d;
};

// Rectángulo girado (ejes inclinados): sus lados reales y su ángulo. null si no es un rectángulo.
function rectanguloGirado(pts) {
  if (pts?.length !== 4) return null;
  const lado = (i) => ({x: pts[(i + 1) % 4].x - pts[i].x, y: pts[(i + 1) % 4].y - pts[i].y});
  const L = [0, 1, 2, 3].map(lado), m = L.map((v) => Math.hypot(v.x, v.y));
  if (m.some((v) => !(v > 0.05))) return null;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    if (Math.abs(L[i].x * L[j].x + L[i].y * L[j].y) > 0.03 * m[i] * m[j]) return null;
  }
  let ang = (Math.atan2(L[0].y, L[0].x) * 180) / Math.PI, D = m[0], B = m[1];
  while (ang > 45) { ang -= 90; [D, B] = [B, D]; }
  while (ang <= -45) { ang += 90; [D, B] = [B, D]; }
  return {D, B, ang};
}

// Lados reales de una columna rectangular girada en planta: {b, h, giro} (b a lo largo del giro, en grados antihorarios);
// null si está a escuadra o si no es un rectángulo (un trapecio no pasa). b y h de la columna siguen siendo su caja, que
// sirve para dibujar y ubicar; para calcular o rotular van estos (ILO 8, C3: 0.43x0.43 y no 0.56x0.56).
export function ladosGirados(pts) {
  const g = rectanguloGirado(pts);
  return g && Math.abs(g.ang) > 2 ? {b: Math.round(g.D * 100) / 100, h: Math.round(g.B * 100) / 100, giro: Math.round(g.ang * 100) / 100} : null;
}

// Medidas de cálculo de una columna: sus lados si está girada, b y h si no.
export const ladosDe = (c) => ({b: c?.lados?.b ?? c?.b, h: c?.lados?.h ?? c?.h});

// Rectángulo equivalente de una sección que no es rectangular, L ni T (el trapecio de un lindero en esquina): la misma
// área, la misma relación entre sus dos inercias principales y girado con ellas. Con la caja que la envuelve el análisis
// recibía hasta 18 % más de área. `desvio`: cuánto se aparta cada inercia (en un trapecio, menos de 5 %).
export function rectanguloEquivalente(pts) {
  if (!(pts?.length >= 3)) return null;
  const o = pts[0], q = pts.map((p) => ({x: p.x - o.x, y: p.y - o.y}));
  let A = 0, X = 0, Y = 0, xx = 0, yy = 0, xy = 0;
  q.forEach((p, i) => {
    const n = q[(i + 1) % q.length], c = p.x * n.y - n.x * p.y;
    A += c / 2; X += ((p.x + n.x) * c) / 6; Y += ((p.y + n.y) * c) / 6;
    xx += ((p.x ** 2 + p.x * n.x + n.x ** 2) * c) / 12; yy += ((p.y ** 2 + p.y * n.y + n.y ** 2) * c) / 12; xy += ((p.x * n.y + 2 * p.x * p.y + 2 * n.x * n.y + n.x * p.y) * c) / 24;
  });
  if (Math.abs(A) < 1e-6) return null;
  const s = Math.sign(A); xx = s * (xx - (X * X) / A); yy = s * (yy - (Y * Y) / A); xy = s * (xy - (X * Y) / A); A = Math.abs(A);
  let ang = Math.atan2(2 * xy, xx - yy) / 2; // eje de la mayor inercia ∫s² dA
  const m = (xx + yy) / 2, r = Math.hypot((xx - yy) / 2, xy);
  let ID = m + r, IB = m - r;                 // a lo largo de ang y perpendicular
  if (r < 0.01 * m) { ang = 0; ID = xx; IB = yy; }
  while (ang > Math.PI / 4 + 1e-9) { ang -= Math.PI / 2; [ID, IB] = [IB, ID]; }
  while (ang <= -Math.PI / 4 - 1e-9) { ang += Math.PI / 2; [ID, IB] = [IB, ID]; }
  const razon = Math.sqrt(ID / IB), D = Math.sqrt(A * razon), B = A / D;
  return {D, B, ang: (ang * 180) / Math.PI, desvio: (B * D ** 3) / 12 / ID - 1};
}

// {D, B, ang, segura}: segura = false cuando la forma no se pudo orientar con el contorno.
export function orientacionColumna(c) {
  const b = Number(c?.b) || 0.25, h = Number(c?.h) || 0.25, pts = c?.contorno;
  const recta = {D: b, B: h, ang: 0, segura: true};
  if (c?.forma !== "L" && c?.forma !== "T") {
    const g = rectanguloGirado(pts), caja = pts?.length >= 3 && !g ? rectanguloEquivalente(pts) : null;
    const r4 = (v) => Math.round(v * 1e4) / 1e4;
    // Solo si de verdad no llena su caja: un rectángulo leído con vértices de más queda como estaba.
    if (caja && caja.D * caja.B < 0.98 * b * h) return {D: r4(caja.D), B: r4(caja.B), ang: Math.abs(caja.ang) > 2 ? Math.round(caja.ang * 100) / 100 : 0, segura: true, equivalente: true};
    return g && Math.abs(g.ang) > 2 ? {D: Math.round(g.D * 100) / 100, B: Math.round(g.B * 100) / 100, ang: Math.round(g.ang * 100) / 100, segura: true} : recta;
  }
  if (!(pts?.length >= 4)) return {...recta, segura: false};
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // ¿Hay concreto en cada esquina de la caja? 5 % hacia adentro.
  const en = (u, v) => dentro(pts, x0 + (x1 - x0) * (u > 0 ? 0.95 : 0.05), y0 + (y1 - y0) * (v > 0 ? 0.95 : 0.05));
  const e = {NO: en(-1, 1), NE: en(1, 1), SE: en(1, -1), SO: en(-1, -1)};
  const faltan = Object.keys(e).filter((k) => !e[k]);
  const giro = (ang) => (ang % 180 ? {D: h, B: b, ang, segura: true} : {D: b, B: h, ang, segura: true});
  if (c.forma === "L") {
    // La esquina de la L es la opuesta a la única que falta.
    const ANG = {SE: 0, NE: 90, NO: 180, SO: 270};
    return faltan.length === 1 ? giro(ANG[faltan[0]]) : {...recta, segura: false};
  }
  const ala = {"SE,SO": 90, "NE,NO": 270, "NO,SO": 0, "NE,SE": 180}[faltan.slice().sort().join(",")];
  return ala == null ? {...recta, segura: false} : giro(ala);
}
