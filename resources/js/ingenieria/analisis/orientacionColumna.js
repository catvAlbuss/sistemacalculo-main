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

// {D, B, ang, segura}: segura = false cuando la forma no se pudo orientar con el contorno.
export function orientacionColumna(c) {
  const b = Number(c?.b) || 0.25, h = Number(c?.h) || 0.25, pts = c?.contorno;
  const recta = {D: b, B: h, ang: 0, segura: true};
  if (c?.forma !== "L" && c?.forma !== "T") {
    const g = rectanguloGirado(pts);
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
