// Detalles típicos que dependen solo de datos de ESTE proyecto (espesor de losa leído o
// decidido; f'c, fy y recubrimientos del proyecto o, sin corrección, del despacho: criterios/materiales.js). No copian piezas de otro proyecto. Unidades: metros.

import {L, line, pline, rect, text, hatch, circle} from "../cad/primitives.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";

const cm = (m) => String(Math.round(Number(m) * 1000) / 10);

// Corte típico de losa aligerada en una dirección: losa de 0.05, viguetas de 0.10 a 0.40 entre
// ejes y ladrillo de techo de 0.30 con el alto que falta (h - 0.05), como E.060 y el despacho.
export function detalleTipicoAligerado(espesor = 0.2) {
  const h = 0.045, e = Number(espesor) || 0.2, losa = 0.05, bv = 0.1, paso = 0.4, n = 3;
  const largo = n * paso + bv;
  const prim = [];
  // Contorno: losa superior continua y viguetas.
  prim.push(line(L.ALIGERADO, [0, e], [largo, e]), line(L.ALIGERADO, [0, e - losa], [0, e]), line(L.ALIGERADO, [largo, e - losa], [largo, e]));
  for (let i = 0; i <= n; i++) {
    const x = i * paso;
    prim.push(rect(L.VIGUETAS, x, 0, x + bv, e - losa));
    prim.push(hatch(L.ACHURADO, [[x, 0], [x + bv, 0], [x + bv, e - losa], [x, e - losa]], {patron: "AR-CONC", escala: 0.005}));
    // Acero inferior de la vigueta (una barra) y el de temperatura en la losa.
    prim.push(circle(L.ESTRIBOS, [x + bv / 2, 0.025 + 0.006], 0.006));
    if (i < n) {
      // Ladrillo de techo (hueco) entre viguetas.
      const x0 = x + bv, x1 = x + paso;
      prim.push(rect(L.MUROS_E, x0, 0, x1, e - losa));
      for (let k = 1; k <= 2; k++) prim.push(rect(L.MUROS_E, x0 + 0.02 + (k - 1) * ((x1 - x0) / 2), 0.03, x0 + k * ((x1 - x0) / 2) - 0.02, e - losa - 0.03));
    }
  }
  prim.push(hatch(L.ACHURADO, [[0, e - losa], [largo, e - losa], [largo, e], [0, e]], {patron: "AR-CONC", escala: 0.005}));
  prim.push(line(L.ESTRIBOS, [0.02, e - 0.025], [largo - 0.02, e - 0.025]));
  // Cotas y leyendas.
  const cot = (a, b, t, rot = 0, d = [0, -0.08]) => [line(L.COTAS_E, [a[0] + d[0], a[1] + d[1]], [b[0] + d[0], b[1] + d[1]]),
    text(L.COTAS_E, [(a[0] + b[0]) / 2 + d[0] * 1.9, (a[1] + b[1]) / 2 + d[1] * 1.9], t, h, rot)];
  prim.push(...cot([0, 0], [bv, 0], ".10"), ...cot([bv, 0], [paso, 0], ".30"), ...cot([0, -0.14], [paso, -0.14], ".40"));
  prim.push(...cot([largo, 0], [largo, e - losa], (e - losa).toFixed(2).replace(/^0/, ""), 90, [0.08, 0]), ...cot([largo, e - losa], [largo, e], ".05", 90, [0.08, 0]));
  prim.push(...cot([largo + 0.2, 0], [largo + 0.2, e], e.toFixed(2).replace(/^0/, ""), 90, [0.08, 0]));
  const xl = largo + 0.45;
  prim.push(text(L.TEXTO, [xl, e - 0.01], `LOSA e=0.05 m, f'c=${CRITERIOS.concreto.losa} kg/cm²`, h * 0.9, 0, "izq"));
  prim.push(text(L.TEXTO, [xl, e - 0.07], "ACERO DE TEMPERATURA Ø1/4\" @0.25", h * 0.9, 0, "izq"));
  prim.push(text(L.TEXTO, [xl, e / 2 - 0.04], `LADRILLO DE TECHO 0.30x0.30x${(e - losa).toFixed(2)}`, h * 0.9, 0, "izq"));
  prim.push(text(L.TEXTO, [xl, 0.03], `VIGUETA 0.10 m @0.40 · recubrimiento ${cm(CRITERIOS.aligerado.recubrimiento)} cm`, h * 0.9, 0, "izq"));
  return {titulo: `DETALLE TÍPICO DE ALIGERADO h=${e.toFixed(2)} m`, primitivas: prim, marco: {x0: -0.1, y0: -0.4, x1: xl + 1.9, y1: e + 0.1}};
}

// Empalmes traslapados y ganchos estándar (E.060 7.1, 7.2 y 12.15) con los valores del despacho
// (los mismos en sus dos proyectos estudiados: no dependen del proyecto, solo de la barra).
// db: diámetro nominal (m); traslape inferior y superior (m); longitud del gancho (cm).
export const EMPALMES_DESPACHO = [
  {barra: '3/8"', db: 0.00952, inf: 0.30, sup: 0.40, gancho: 20, anclaje: 0.20},
  {barra: '1/2"', db: 0.0127, inf: 0.40, sup: 0.60, gancho: 25, anclaje: 0.25},
  {barra: '5/8"', db: 0.01588, inf: 0.50, sup: 0.75, gancho: 30, anclaje: null},
  {barra: '3/4"', db: 0.01905, inf: 0.65, sup: 0.90, gancho: 35, anclaje: null},
  {barra: '1"', db: 0.0254, inf: 0.85, sup: 1.15, gancho: 45, anclaje: 0.55},
];

// Cuadro de empalmes y ganchos con los ganchos dibujados (90°, 135° de estribo y 180°).
// Unidades de lámina (1 = 1 m a 1/50), como las especificaciones técnicas.
// filas: las del despacho o las que dibujan los pórticos (nunca más cortas que la E.060), para que el cuadro
// y el despiece digan lo mismo.
export function detalleEmpalmesGanchos(filas0 = EMPALMES_DESPACHO) {
  const h = 0.1, fila = 0.26, prim = [];
  const cols = [["Ø", 0.55], ["D = 6db (cm)", 1.0], ["GANCHO (cm)", 1.0], ["TRASLAPE INF. (m)", 1.35], ["TRASLAPE SUP. (m)", 1.35], ["ANCLAJE CON GANCHO (m)", 1.6]];
  const W = cols.reduce((s, [, w]) => s + w, 0), filas = filas0.length + 1, H = filas * fila;
  prim.push(line(L.LAMINA, [0, 0], [W, 0]), line(L.LAMINA, [W, 0], [W, H]), line(L.LAMINA, [W, H], [0, H]), line(L.LAMINA, [0, H], [0, 0]));
  for (let i = 1; i < filas; i++) prim.push(line(L.LAMINA, [0, H - i * fila], [W, H - i * fila]));
  let x = 0;
  const xs = cols.map(([t, w]) => { const c = x + w / 2; x += w; return c; });
  x = 0;
  for (const [, w] of cols.slice(0, -1)) { x += w; prim.push(line(L.LAMINA, [x, 0], [x, H])); }
  cols.forEach(([t, w], j) => prim.push(text(L.TEXTO, [xs[j], H - fila / 2], t, Math.min(h * 0.8, (w * 0.9) / (t.length * 0.62)))));
  filas0.forEach((e, i) => {
    const y = H - (i + 1.5) * fila;
    const vals = [e.barra, (6 * e.db * 100).toFixed(2), String(e.gancho), e.inf.toFixed(2), e.sup.toFixed(2), e.anclaje ? e.anclaje.toFixed(2) : "—"];
    vals.forEach((v, j) => prim.push(text(L.TEXTO, [xs[j], y], v, h * 0.9)));
  });
  // Notas de la norma bajo el cuadro.
  const notas = [
    "Empalmes en tracción tipo B (E.060 12.15), nunca menos de 30 cm; fuera de los nudos",
    "y de las zonas de confinamiento; no más del 50 % de las barras en una misma sección.",
    "Diámetro mínimo de doblado de barras y estribos: 6db (E.060 7.2 pide 4db en estribos).",
  ];
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [0, -0.22 - i * 0.17], t, h * 0.85, 0, "izq")));
  // Ganchos estándar, esquemáticos (E.060 7.1): 90° con 12db, 135° de estribo con 6db ≥ 7.5 cm y
  // 180° con 4db ≥ 6.5 cm.
  const yG = -0.22 - notas.length * 0.17 - 0.55, s = 0.5, r = 0.08;
  const arco = (cx, cy, a0, a1, n = 8) => Array.from({length: n + 1}, (_, k) => { const a = a0 + ((a1 - a0) * k) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  const poli = (pts) => ({type: "pline", layer: L.ESTRIBOS, points: pts.map(([px, py]) => [Math.round(px * 1e4) / 1e4, Math.round(py * 1e4) / 1e4]), closed: false});
  // 90°
  prim.push(poli([[0.1, yG], [0.1 + s, yG], ...arco(0.1 + s, yG - r, Math.PI / 2, 0), [0.1 + s + r, yG - r - 0.35]]));
  prim.push(text(L.TEXTO, [0.1 + s + r + 0.32, yG - r - 0.2], "12db", h * 0.85), text(L.TEXTO, [0.45, yG - 0.62], "GANCHO 90°", h * 0.9));
  // 135° (estribo)
  const x1 = 1.9;
  prim.push(poli([[x1, yG], [x1 + s, yG], ...arco(x1 + s, yG - r, Math.PI / 2, -Math.PI / 4), [x1 + s + r * Math.cos(-Math.PI / 4) - 0.25, yG - r + r * Math.sin(-Math.PI / 4) - 0.25]]));
  prim.push(text(L.TEXTO, [x1 + s + 0.15, yG - 0.42], "6db ≥ 7.5 cm", h * 0.85), text(L.TEXTO, [x1 + 0.35, yG - 0.62], "GANCHO 135° (ESTRIBO)", h * 0.9));
  // 180°
  const x2 = 4.1;
  prim.push(poli([[x2, yG], [x2 + s, yG], ...arco(x2 + s, yG - r, Math.PI / 2, -Math.PI / 2), [x2 + s - 0.2, yG - 2 * r]]));
  prim.push(text(L.TEXTO, [x2 + s + 0.45, yG - r], "4db ≥ 6.5 cm", h * 0.85), text(L.TEXTO, [x2 + 0.35, yG - 0.62], "GANCHO 180°", h * 0.9));
  return {titulo: "EMPALMES Y GANCHOS ESTÁNDAR (E.060)", sinEscala: true, primitivas: prim, marco: {x0: 0, y0: yG - 0.75, x1: W, y1: H}};
}

// Ubicación y longitud de empalmes traslapados para vigas, como el detalle del despacho: elevación de
// una viga entre dos columnas (sin escala) con las zonas donde se permite empalmar y la tabla «VALORES
// DE "M"». E.060 21.5.2.3: nada dentro del nudo ni a menos de 2h de su cara (el superior va en el tercio
// central, donde no trabaja a tracción; el inferior, entre 2h y el tercio de la luz). M es el traslape
// clase B (E.060 12.15) con el factor 1.3 de barra superior si hay más de 0.30 m de concreto debajo
// (12.2.4, Tabla 12.2). filas: [{barra, inf, sup}] (m), las mismas del despiece de los pórticos.
export function detalleEmpalmesVigas(filas = []) {
  const h = 0.1, prim = [];
  const L0 = 6, hc = 0.5, hv = 0.6, ys = 0, yi = -hv; // viga de 6 de luz libre entre columnas de 0.5
  const xc = [-hc, L0]; // caras: columna izquierda [-hc, 0], derecha [L0, L0 + hc]
  // Columnas con líneas de corte arriba y abajo.
  for (const x0 of xc) {
    for (const x of [x0, x0 + hc]) prim.push(line(L.LAMINA, [x, ys + 0.7], [x, ys]), line(L.LAMINA, [x, yi], [x, yi - 0.7]));
    for (const y of [ys + 0.7, yi - 0.7]) prim.push({type: "pline", layer: L.LAMINA, closed: false,
      points: [[x0 - 0.1, y], [x0 + hc * 0.4, y], [x0 + hc * 0.47, y + 0.08], [x0 + hc * 0.53, y - 0.08], [x0 + hc * 0.6, y], [x0 + hc + 0.1, y]]});
  }
  // Viga y su acero corrido (superior e inferior).
  prim.push(line(L.LAMINA, [-hc - 0.3, ys], [L0 + hc + 0.3, ys]), line(L.LAMINA, [-hc - 0.3, yi], [L0 + hc + 0.3, yi]));
  const r = 0.07;
  prim.push(line(L.ESTRIBOS, [-hc - 0.3, ys - r], [L0 + hc + 0.3, ys - r]), line(L.ESTRIBOS, [-hc - 0.3, yi + r], [L0 + hc + 0.3, yi + r]));
  // Zonas de empalme: superior en el tercio central; inferior entre 2h y L/3 de cada cara. La barra que
  // traslapa va dentro de la viga, junto a la corrida; la cota M, por fuera.
  const cotaH = (x0, x1, y, rotulo, arriba = true) => {
    prim.push(line(L.COTAS_E, [x0, y], [x1, y]), line(L.COTAS_E, [x0, y - 0.05], [x0, y + 0.05]), line(L.COTAS_E, [x1, y - 0.05], [x1, y + 0.05]));
    prim.push(text(L.COTAS_E, [(x0 + x1) / 2, y + (arriba ? 0.1 : -0.1)], rotulo, h * 0.9));
  };
  const zona = (x0, x1, yBarra, haciaAdentro, yCota, rotulo, arriba) => {
    prim.push(line(L.ESTRIBOS, [x0, yBarra + haciaAdentro], [x1, yBarra + haciaAdentro]));
    cotaH(x0, x1, yCota, rotulo, arriba);
  };
  const dosH = 2 * hv;
  zona(L0 / 3, (2 * L0) / 3, ys - r, -0.05, ys + 0.18, "M SUPERIOR", true);
  zona(dosH, L0 / 3, yi + r, 0.05, yi - 0.18, "M INF.", false);
  zona((2 * L0) / 3, L0 - dosH, yi + r, 0.05, yi - 0.18, "M INF.", false);
  cotaH(0, dosH, yi - 0.45, "2h", false);
  cotaH(L0 - dosH, L0, yi - 0.45, "2h", false);
  cotaH(0, L0, yi - 0.75, "L (LUZ LIBRE)", false);
  for (let i = 0; i < 3; i++) cotaH((i * L0) / 3, ((i + 1) * L0) / 3, ys + 0.48, "L/3", true);
  // Tabla «VALORES DE "M"» a la derecha.
  const xT = L0 + hc + 0.8, fila = 0.26, cols = [["Ø", 0.6], ["M INF.", 1.0], ["M SUP. H ≤ 0.30", 1.25], ["M SUP. H > 0.30", 1.25]];
  const W = cols.reduce((s, [, w]) => s + w, 0), nf = filas.length + 2, yT = ys + 0.7, H = nf * fila;
  prim.push({type: "pline", layer: L.LAMINA, closed: true, points: [[xT, yT], [xT + W, yT], [xT + W, yT - H], [xT, yT - H]]});
  for (let i = 1; i < nf; i++) prim.push(line(L.LAMINA, [xT, yT - i * fila], [xT + W, yT - i * fila]));
  prim.push(text(L.TEXTO, [xT + W / 2, yT - fila / 2], 'VALORES DE "M" (m)', h));
  let x = xT;
  const xs = cols.map(([, w]) => { const c = x + w / 2; x += w; return c; });
  x = xT;
  for (const [, w] of cols.slice(0, -1)) { x += w; prim.push(line(L.LAMINA, [x, yT - fila], [x, yT - H])); }
  cols.forEach(([t, w], j) => prim.push(text(L.TEXTO, [xs[j], yT - 1.5 * fila], t, Math.min(h * 0.8, (w * 0.9) / (t.length * 0.62)))));
  filas.forEach((e, i) => {
    const y = yT - (i + 2.5) * fila;
    [e.barra, e.inf.toFixed(2), e.inf.toFixed(2), e.sup.toFixed(2)].forEach((v, j) => prim.push(text(L.TEXTO, [xs[j], y], v, h * 0.9)));
  });
  const notas = [
    "No empalmar más del 50 % del área total en una misma sección (empalme clase B, E.060 12.15).",
    "Sin empalmes dentro de los nudos ni a menos de 2h de su cara; en el empalme, estribos",
    "a no más de d/4 ni de 0.15 m (E.060 21.5.2.3).",
    "M SUP. con H > 0.30 m: factor 1.3 de barra superior (E.060 12.2.4, Tabla 12.2).",
  ];
  const yN = Math.min(yT - H, yi - 1.0) - 0.2;
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [-hc - 0.3, yN - i * 0.17], t, h * 0.85, 0, "izq")));
  return {titulo: "DETALLE DE LA UBICACIÓN Y LONGITUD DE EMPALMES TRASLAPADOS PARA VIGAS", sinEscala: true, primitivas: prim,
    marco: {x0: -hc - 0.4, y0: yN - notas.length * 0.17 - 0.05, x1: xT + W + 0.05, y1: yT + 0.05}};
}

// Tabla genérica con rejilla (en unidades de lámina, como el cuadro de empalmes).
// cols: [[encabezado, ancho]]; filas: [[celda, ...]]. Devuelve primitivas, ancho y alto.
function tablaLamina(cols, filas, {h = 0.1, fila = 0.26} = {}) {
  const prim = [], W = cols.reduce((s, [, w]) => s + w, 0), nf = filas.length + 1, H = nf * fila;
  prim.push(line(L.LAMINA, [0, 0], [W, 0]), line(L.LAMINA, [W, 0], [W, H]), line(L.LAMINA, [W, H], [0, H]), line(L.LAMINA, [0, H], [0, 0]));
  for (let i = 1; i < nf; i++) prim.push(line(L.LAMINA, [0, H - i * fila], [W, H - i * fila]));
  let x = 0; const xs = cols.map(([, w]) => { const c = x + w / 2; x += w; return c; });
  x = 0; for (const [, w] of cols.slice(0, -1)) { x += w; prim.push(line(L.LAMINA, [x, 0], [x, H])); }
  cols.forEach(([t, w], j) => prim.push(text(L.TEXTO, [xs[j], H - fila / 2], t, Math.min(h * 0.8, (w * 0.9) / (String(t).length * 0.6)))));
  filas.forEach((f, i) => { const y = H - (i + 1.5) * fila; f.forEach((v, j) => prim.push(text(L.TEXTO, [xs[j], y], String(v), h * 0.9))); });
  return {prim, W, H};
}

// E.060 12.2: longitud de desarrollo de barras corrugadas a tracción (f'c=210, fy=4200). Las
// superiores (con más de 30 cm de concreto fresco debajo) llevan el factor 1.3. Valores del despacho.
export const DESARROLLO_DESPACHO = [
  {barra: '3/8"', inf: 0.40, sup: 0.52}, {barra: '1/2"', inf: 0.45, sup: 0.60},
  {barra: '5/8"', inf: 0.55, sup: 0.75}, {barra: '3/4"', inf: 0.70, sup: 0.90}, {barra: '1"', inf: 1.05, sup: 1.35},
];
// Ld crece con fy/√f'c (E.060 12.2): la tabla de f'c=210 y fy=4200 queda del lado seguro con f'c mayor o fy
// menor; si el proyecto baja algún f'c estructural de 210 (zona 1, categoría C, E.060 21.2.11), se avisa.
function notaDesarrollo() {
  const fcs = [CRITERIOS.concreto.columnas, CRITERIOS.concreto.vigas, CRITERIOS.concreto.losa, CRITERIOS.concreto.cimentacion], fy = CRITERIOS.acero.fy;
  if (fcs.every((v) => v === 210) && fy === 4200) return "";
  return fcs.every((v) => v >= 210) && fy <= 4200 ? `; con f'c=${[...new Set(fcs)].join("/")} y fy=${fy} del proyecto quedan del lado seguro` : `; OJO: el proyecto usa f'c=${Math.min(...fcs)}: recalcular Ld`;
}
// filas: las del despacho o las que usa el despiece (nunca menos que la E.060 12.2 con el f'c y fy de las
// vigas del proyecto, `materiales`), para que el cuadro y el dibujo digan lo mismo.
export function cuadroLongitudesDesarrollo(filas = DESARROLLO_DESPACHO, materiales = null) {
  const {prim, W, H} = tablaLamina([["Ø ACERO", 0.8], ["INFERIOR Ld (m)", 1.4], ["SUPERIOR Ld (m)", 1.4]],
    filas.map((d) => [d.barra, d.inf.toFixed(2), d.sup.toFixed(2)]));
  const base = materiales ? `f'c=${materiales.fc}, fy=${materiales.fy} (E.060 12.2, Tabla 12.1)` : `f'c=210, fy=4200 (E.060 12.2)${notaDesarrollo()}`;
  prim.push(text(L.TEXTO, [0, -0.22], `Barras corrugadas a tracción · ${base}. Superior: > 30 cm de concreto debajo.`, 0.082, 0, "izq"));
  return {titulo: "LONGITUDES DE DESARROLLO", sinEscala: true, primitivas: prim, marco: {x0: 0, y0: -0.36, x1: W, y1: H}};
}

// Tiempos mínimos de desencofrado (E.060 6.2.2 y práctica del despacho). Texto, sin escala.
export function tablaDesencofrado() {
  const h = 0.1, prim = [], filas = [
    "Columnas ................................................. 24 horas mínimo",
    "Fondo de vigas y losa maciza .................. 20 días mínimo",
    "Lateral de vigas y losas ........................... 24 horas mínimo",
    "Zapatas y cimiento corrido (c/c): monolíticamente.",
    "Las armaduras no deben soldarse.",
  ];
  filas.forEach((t, i) => prim.push(text(L.TEXTO, [0, -i * 0.2], t, h * 0.9, 0, "izq")));
  return {titulo: "DESENCOFRADO", sinEscala: true, primitivas: prim, marco: {x0: -0.05, y0: -filas.length * 0.2 - 0.05, x1: 3.8, y1: 0.14}};
}

// Especificación del ladrillo y mortero (E.070), con un isométrico del ladrillo. Sin escala.
export function especificacionLadrillo() {
  const h = 0.1, prim = [], bx = 0.6, by = 0.3, dz = 0.16;
  prim.push(rect(L.MUROS_E, 0, 0, bx, by));
  prim.push(line(L.MUROS_E, [0, by], [dz, by + dz]), line(L.MUROS_E, [bx, by], [bx + dz, by + dz]), line(L.MUROS_E, [bx, 0], [bx + dz, dz]));
  prim.push(line(L.MUROS_E, [dz, by + dz], [bx + dz, by + dz]), line(L.MUROS_E, [bx + dz, by + dz], [bx + dz, dz]));
  prim.push(hatch(L.ACHURADO, [[0, 0], [bx, 0], [bx, by], [0, by]], {patron: "AR-CONC", escala: 0.01}));
  const tx = [
    "Ladrillo King Kong 18 huecos 9x13x24 cm, f'b ≥ 145 kg/cm².",
    "Muro de soga; f'm ≥ 65 kg/cm² (E.070).",
    "Mortero 1:4 (cemento:arena), junta ≤ 1.5 cm.",
  ];
  tx.forEach((t, i) => prim.push(text(L.TEXTO, [0, -0.22 - i * 0.18], t, h * 0.85, 0, "izq")));
  return {titulo: "ESPECIFICACIÓN LADRILLO - MORTERO", sinEscala: true, primitivas: prim, marco: {x0: -0.05, y0: -0.22 - tx.length * 0.18 - 0.05, x1: bx + dz + 0.1, y1: by + dz + 0.1}};
}

// Cuadro de viguetas: la sección de la vigueta (0.10 × espesor) con su acero y estribaje, como
// el "VSa" del despacho. Depende solo del espesor de losa y del f'c de viguetas.
export function cuadroViguetas(espesor = 0.2, fc = null) {
  const h = 0.1, prim = [], e = Number(espesor) || 0.2, fcv = fc ?? CRITERIOS.concreto.columnetas ?? 175;
  const bw = 0.1, esc = 2.4, w = bw * esc, hh = e * esc, x0 = 0.25, y0 = -hh - 0.15;
  prim.push(rect(L.VIGUETAS, x0, y0, x0 + w, y0 + hh));
  prim.push(hatch(L.ACHURADO, [[x0, y0], [x0 + w, y0], [x0 + w, y0 + hh], [x0, y0 + hh]], {patron: "AR-CONC", escala: 0.01}));
  prim.push(circle(L.ESTRIBOS, [x0 + w / 2, y0 + hh - 0.045], 0.013), circle(L.ESTRIBOS, [x0 + w / 2, y0 + 0.045], 0.016));
  prim.push(text(L.TEXTO, [x0 + w + 0.08, y0 + hh - 0.045], "1Ø3/8\"", h * 0.8, 0, "izq"), text(L.TEXTO, [x0 + w + 0.08, y0 + 0.045], "1Ø1/2\"", h * 0.8, 0, "izq"));
  prim.push(text(L.TEXTO, [x0 + w / 2, y0 - 0.1], "VSa", h));
  prim.push(text(L.TEXTO, [0.1, 0.08], `1° PISO · f'c=${fcv} kg/cm² · estribo Ø1/4": 1@0.05, Rto.@0.25`, h * 0.82, 0, "izq"));
  return {titulo: "CUADRO DE VIGUETAS", sinEscala: false, primitivas: prim, marco: {x0: -0.05, y0: y0 - 0.22, x1: 2.3, y1: 0.2}};
}

// Cuadro de zapatas: medidas, peralte y acero de cada tipo (diseno/zapata.js).
export function cuadroZapatas(tipos, {df = 1.5, fc = CRITERIOS.concreto.cimentacion} = {}) {
  const conSuperior = tipos.some((t) => t.superior);
  const cols = [["TIPO", 0.7], ["CANT.", 0.6], ["B x L (m)", 1.15], ["h (m)", 0.6], ["ACERO EN B", 1.35], ["ACERO EN L", 1.35], ...(conSuperior ? [["ACERO SUPERIOR", 2.6]] : []), ["N.F.Z.", 0.75]];
  // Zapata corrida (bajo placa): B es su ancho y no tiene un L único (sigue la placa).
  const filas = tipos.map((t) => [t.tipo, t.cantidad, t.corrida ? `B=${t.B.toFixed(2)} corrida` : `${t.B.toFixed(2)} x ${t.L.toFixed(2)}`, t.h.toFixed(2), t.x, t.y, ...(conSuperior ? [t.superior ?? "—"] : []), `-${df.toFixed(2)}`]);
  const {prim, W, H} = tablaLamina(cols, filas);
  const notas = [`Concreto f'c=${fc} kg/cm², acero fy=${CRITERIOS.acero.fy} kg/cm², recubrimiento ${cm(CRITERIOS.cimentacion.recubrimiento)} cm (E.060 7.7.1).`, "B: lado horizontal en la planta; L: lado vertical. Acero inferior, barras con gancho en los dos extremos.",
    ...(tipos.some((t) => t.corrida) ? ["ZC: zapata corrida bajo la placa, a lo largo de sus tramos; acero en B transversal, en L longitudinal."] : [])];
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [0, -0.2 - i * 0.17], t, 0.085, 0, "izq")));
  return {titulo: "CUADRO DE ZAPATAS", sinEscala: true, primitivas: prim, marco: {x0: 0, y0: -0.2 - notas.length * 0.17, x1: W, y1: H}};
}

// Sección de la viga de cimentación con su acero (diseno/viga.js), en metros a 1/10.
export function detalleVigaCimentacion(v) {
  // Recubrimiento: el del diseño de la viga (v.recubrimiento, el de la cimentación del proyecto) o 7.5 cm.
  const h = 0.05, r = v.recubrimiento ?? 0.075, prim = [rect(L.VIGAS_CIM, 0, 0, v.b, v.h), rect(L.ESTRIBOS, r, r, v.b - r, v.h - r)];
  const fila = (a, y) => { for (let i = 0; i < a.n; i++) prim.push(circle(L.ESTRIBOS, [r + 0.02 + (i * (v.b - 2 * r - 0.04)) / Math.max(1, a.n - 1), y], 0.009)); };
  fila(v.sup, v.h - r - 0.02); fila(v.inf, r + 0.02);
  const x = v.b + 0.06;
  prim.push(text(L.TEXTO, [x, v.h - r - 0.02], `${v.sup.n}Ø${v.sup.barra} SUPERIOR CORRIDOS`, h, 0, "izq"), text(L.TEXTO, [x, r + 0.02], `${v.inf.n}Ø${v.inf.barra} INFERIOR CORRIDOS`, h, 0, "izq"));
  prim.push(text(L.TEXTO, [x, v.h / 2], `□ ${v.estribo}Ø: ${v.distribucion}`, h, 0, "izq"));
  prim.push(text(L.COTAS_E, [v.b / 2, -0.05], v.b.toFixed(2), h), text(L.COTAS_E, [-0.05, v.h / 2], v.h.toFixed(2), h, 90));
  prim.push(text(L.TEXTO, [0, -0.12], `f'c=${CRITERIOS.concreto.cimentacion} kg/cm² · recubrimiento ${cm(r)} cm · anclada en las zapatas (E.060 21.12.3)`, h * 0.9, 0, "izq"));
  return {titulo: `VIGA DE CIMENTACIÓN VC ${v.b.toFixed(2)}x${v.h.toFixed(2)}`, primitivas: prim, marco: {x0: -0.1, y0: -0.16, x1: Math.max(1.4, x + 0.95), y1: v.h + 0.05}};
}

// Diámetro (m) de una barra en pulgadas ("5/8\"") y "Ø5/8\" @0.20" → {barra, db, sep}.
const DB = {'3/8"': 0.00952, '1/2"': 0.0127, '5/8"': 0.01588, '3/4"': 0.01905, '1"': 0.0254};
export function leerAcero(texto) {
  const m = /Ø?\s*([\d/]+")\s*@\s*([\d.]+)/.exec(String(texto ?? ""));
  return m ? {barra: m[1], db: DB[m[1]] ?? 0.016, sep: Number(m[2])} : null;
}
// Gancho de 90°: extensión de 12 db (E.060 7.1), redondeada a 5 cm hacia arriba.
const gancho90 = (db) => Math.ceil((12 * db) / 0.05 - 1e-9) * 0.05;
const nivelCon = (prim, h) => (x, y, t) => prim.push(line(L.NIVELES, [x - 0.3, y], [x + 0.3, y]), {type: "pline", layer: L.NIVELES, points: [[x - 0.06, y + 0.08], [x + 0.06, y + 0.08], [x, y]], closed: true}, text(L.NIVELES, [x - 0.32, y + 0.13], t, h, 0, "izq"));
const cotaVCon = (prim, h) => (x, y0, y1, t) => prim.push(line(L.COTAS_E, [x, y0], [x, y1]), line(L.COTAS_E, [x - 0.05, y0], [x + 0.05, y0]), line(L.COTAS_E, [x - 0.05, y1], [x + 0.05, y1]), text(L.COTAS_E, [x - h * 0.8, (y0 + y1) / 2], t, h, 90));
const cotaHCon = (prim, h) => (x0, x1, y, t) => prim.push(line(L.COTAS_E, [x0, y], [x1, y]), line(L.COTAS_E, [x0, y - 0.05], [x0, y + 0.05]), line(L.COTAS_E, [x1, y - 0.05], [x1, y + 0.05]), text(L.COTAS_E, [(x0 + x1) / 2, y - h * 1.1], t, h));
// Posiciones de las barras a separación s dentro de [a, b] (centradas, primera a s/2 del borde como máximo).
function posiciones(a, b, s) {
  const n = Math.max(2, Math.floor((b - a) / s + 1e-9) + 1), libre = b - a - (n - 1) * s;
  return Array.from({length: n}, (_, i) => a + libre / 2 + i * s);
}
// Llamada: línea de la barra al texto.
const llamada = (prim, h, desde, hasta, t) => prim.push(line(L.COTAS_E, desde, hasta), line(L.COTAS_E, hasta, [hasta[0] + 0.25, hasta[1]]), text(L.COTAS_E, [hasta[0] + 0.28, hasta[1]], t, h, 0, "izq"));

// Detalle de una zapata de ESTE proyecto (metros, a 1/25): corte A-A con su parrilla (acero del diseño,
// diseno/zapata.js) y la planta con la malla en las dos direcciones, como el ingeniero en su cuadro de
// zapatas. tipo: {tipo, B, L, h, x: "Ø5/8\" @0.20", y, superior?}; columna: {b, h} (la que apoya).
// Sin tipo: el corte típico de siempre (zapata de 1.40) con los niveles del proyecto.
export function detalleZapata({hz = 0.6, df = 1.5, solado = 0.1, tipo = null, columna = null, barraColumna = '5/8"'} = {}) {
  const h = 0.045, prim = [], npt = CRITERIOS.terreno.npt, rec = CRITERIOS.cimentacion.recubrimiento;
  const B = tipo?.B ?? 1.4, Lz = tipo?.L ?? B, hzz = tipo?.h ?? hz, yb = -df, yt = -df + hzz;
  // Zapata con varias columnas o excéntrica: cada una en su sitio (tipo.apoyos, desde el centro).
  const apoyos = tipo?.apoyos?.length ? tipo.apoyos : null, primero = apoyos?.[0];
  const c = primero ? primero.x1 - primero.x0 : Math.min(B - 0.2, columna?.b ?? 0.3), xc = primero ? (primero.x0 + primero.x1) / 2 : 0;
  const ax = leerAcero(tipo?.x) ?? {barra: '5/8"', db: DB['5/8"'], sep: 0.15}, ay = leerAcero(tipo?.y) ?? ax;
  const sup = /en x/.test(tipo?.superior ?? "") ? leerAcero(tipo.superior) : null;
  const nivel = nivelCon(prim, h), cotaV = cotaVCon(prim, h), cotaH = cotaHCon(prim, h);
  // --- Corte A-A (a lo largo de B) ---
  prim.push(rect(L.ZAPATAS, -B / 2, yb, B / 2, yt), rect(L.ACHURADO, -B / 2 - 0.05, yb - solado, B / 2 + 0.05, yb));
  prim.push(hatch(L.ACHURADO, [[-B / 2 - 0.05, yb - solado], [B / 2 + 0.05, yb - solado], [B / 2 + 0.05, yb], [-B / 2 - 0.05, yb]], {patron: "AR-CONC", escala: 0.008}));
  // Columna (cortada arriba) y sus barras hasta la parrilla con pata de 90°.
  const yc = npt + 0.35, dbc = DB[barraColumna] ?? DB['5/8"'], pata = Math.max(0.25, gancho90(dbc));
  prim.push(line(L.COLUMNAS, [xc - c / 2, yt], [xc - c / 2, yc]), line(L.COLUMNAS, [xc + c / 2, yt], [xc + c / 2, yc]), line(L.COLUMNAS, [xc - c / 2 - 0.05, yc], [xc + c / 2 + 0.05, yc + 0.06]));
  const yParrilla = yb + rec + ax.db / 2;
  for (const s of [-1, 1]) {
    // Al ras del borde la pata va hacia adentro: afuera se saldría de la zapata.
    const x = xc + s * (c / 2 - 0.05), afuera = x + s * pata;
    prim.push({type: "pline", layer: L.ESTRIBOS, points: [[x, yc], [x, yParrilla + ax.db], [Math.abs(afuera) > B / 2 - rec ? x - s * pata : afuera, yParrilla + ax.db]], closed: false});
  }
  // Parrilla inferior: barra en B con ganchos de 90° y las de L en punta (a su separación real).
  const gx = Math.min(hzz - 2 * rec, gancho90(ax.db));
  prim.push({type: "pline", layer: L.ESTRIBOS, points: [[-B / 2 + rec, yParrilla + gx], [-B / 2 + rec, yParrilla], [B / 2 - rec, yParrilla], [B / 2 - rec, yParrilla + gx]], closed: false});
  const puntos = posiciones(-B / 2 + rec + 0.03, B / 2 - rec - 0.03, ay.sep);
  for (const x of puntos) prim.push(circle(L.ESTRIBOS, [x, yParrilla + ax.db / 2 + ay.db / 2], Math.max(0.007, ay.db / 2)));
  if (sup) {
    const ys = yt - rec - sup.db / 2;
    prim.push({type: "pline", layer: L.ESTRIBOS, points: [[-B / 2 + rec, ys - Math.min(gx, hzz / 3)], [-B / 2 + rec, ys], [B / 2 - rec, ys], [B / 2 - rec, ys - Math.min(gx, hzz / 3)]], closed: false});
    llamada(prim, 0.06, [B / 2 - rec, ys], [B / 2 + 0.15, ys], `Ø${sup.barra} @${sup.sep.toFixed(2)} SUPERIOR`);
  }
  // Llamadas del acero, niveles y cotas.
  // Llamadas cortas y horizontales: del extremo de la barra a la derecha de la zapata.
  const ht = 0.06;
  llamada(prim, ht, [B / 2 - rec, yParrilla + gx * 0.6], [B / 2 + 0.15, yParrilla + gx * 0.6], `Ø${ax.barra} @${ax.sep.toFixed(2)} ${tipo?.corrida ? "TRANSVERSAL" : "EN B"} (INFERIOR)`);
  llamada(prim, ht, [puntos.at(-1) ?? 0, yParrilla + ax.db], [B / 2 + 0.15, yParrilla + gx * 0.6 + 0.12], `Ø${ay.barra} @${ay.sep.toFixed(2)} ${tipo?.corrida ? "LONGITUDINAL" : "EN L"} (INFERIOR)`);
  const xi = -B / 2 - 0.55;
  nivel(xi, npt, `N.P.T. +${npt.toFixed(2)}`);
  nivel(xi, yb, `N.F.Z. -${df.toFixed(2)}`);
  cotaV(-B / 2 - 0.12, yb, yt, `h=${hzz.toFixed(2)}`);
  cotaV(-B / 2 - 0.85, yb, npt, `Df=${df.toFixed(2)}`);
  cotaH(-B / 2, B / 2, yb - solado - 0.12, `B=${B.toFixed(2)}`);
  const xl = B / 2 + 0.15;
  const leyendas = [[yt + (npt - yt) * 0.5, "RELLENO COMPACTADO", xc + c / 2 + 0.15], [yb - 0.03, `RECUBRIMIENTO ${cm(rec)} cm (E.060 7.7.1)`, xl],
    [yb - solado / 2 - 0.05, `SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)} m`, xl], [yb - solado - 0.3, `ZAPATA f'c=${CRITERIOS.concreto.cimentacion} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm² · GANCHOS DE 90° CON EXTENSIÓN DE 12 db (E.060 7.1)`, -B / 2]];
  for (const [y, t, x] of leyendas) prim.push(text(L.TEXTO, [x, y], t, 0.055, 0, "izq"));
  prim.push(text(L.TEXTO, [0, yb - solado - 0.5], "CORTE A-A", h * 1.6));
  let x1 = xl + 2.9;
  // --- Planta con la malla ---
  // (La zapata corrida no lleva planta: el corte A-A, transversal a la placa, es su detalle.)
  if (tipo && !tipo.corrida) {
    const ox = xl + 3.3 + B / 2, oy = (yb + npt) / 2 - 0.2;
    const X0 = ox - B / 2, X1 = ox + B / 2, Y0 = oy - Lz / 2, Y1 = oy + Lz / 2;
    prim.push(rect(L.ZAPATAS, X0, Y0, X1, Y1));
    const cb = columna?.b ?? 0.3, ch = columna?.h ?? 0.3;
    for (const q of apoyos ?? [{x0: -cb / 2, x1: cb / 2, y0: -ch / 2, y1: ch / 2}]) {
      const [p0, q0, p1, q1] = [ox + q.x0, oy + q.y0, ox + q.x1, oy + q.y1];
      prim.push(rect(L.COLUMNAS, p0, q0, p1, q1), hatch(L.ACHURADO, [[p0, q0], [p1, q0], [p1, q1], [p0, q1]], {patron: "ANSI31", escala: 0.01}));
    }
    // Barras en B (horizontales) a la separación de ax, y en L (verticales) a la de ay.
    // Con más de 15 barras por dirección se dibuja, como el ingeniero, una franja central a la separación
    // real y las barras de borde; la llamada dice la separación de toda la malla.
    const franja = (ps, centro, ancho) => (ps.length <= 15 ? ps : ps.filter((v, i) => i === 0 || i === ps.length - 1 || Math.abs(v - centro) <= ancho));
    for (const y of franja(posiciones(Y0 + rec, Y1 - rec, ax.sep), oy, 3.5 * ax.sep)) prim.push(line(L.ESTRIBOS, [X0 + rec, y], [X1 - rec, y]));
    for (const x of franja(posiciones(X0 + rec, X1 - rec, ay.sep), ox, 3.5 * ay.sep)) prim.push(line(L.ESTRIBOS, [x, Y0 + rec], [x, Y1 - rec]));
    llamada(prim, h * 0.85, [X1 - rec - 0.05, posiciones(Y0 + rec, Y1 - rec, ax.sep).at(-1)], [X1 + 0.2, Y1 + 0.15], `Ø${ax.barra} @${ax.sep.toFixed(2)}`);
    llamada(prim, h * 0.85, [posiciones(X0 + rec, X1 - rec, ay.sep).at(-1), Y0 + rec + 0.05], [X1 + 0.2, Y0 - 0.15], `Ø${ay.barra} @${ay.sep.toFixed(2)}`);
    cotaH(X0, X1, Y0 - 0.35, B.toFixed(2));
    cotaV(X0 - 0.15, Y0, Y1, Lz.toFixed(2));
    // Marca del corte A-A.
    prim.push(line(L.CORTE, [X0 - 0.35, oy], [X0 - 0.1, oy]), line(L.CORTE, [X1 + 0.1, oy], [X1 + 0.35, oy]), text(L.CORTE, [X0 - 0.42, oy + 0.08], "A", h * 1.2), text(L.CORTE, [X1 + 0.42, oy + 0.08], "A", h * 1.2));
    prim.push(text(L.TEXTO, [ox, Y0 - 0.65], `PLANTA ${tipo.tipo}`, h * 1.6));
    x1 = Math.max(x1, X1 + 2.0);
  }
  const titulo = tipo?.corrida ? `DETALLE DE ZAPATA CORRIDA ${tipo.tipo} (B=${B.toFixed(2)}, h=${hzz.toFixed(2)}${tipo.placas?.length ? `, ${tipo.placas.join("+")}` : ""})` : tipo ? `DETALLE DE ZAPATA ${tipo.tipo} (${B.toFixed(2)}x${Lz.toFixed(2)}, h=${hzz.toFixed(2)})` : "DETALLE TÍPICO DE ZAPATA";
  return {titulo, primitivas: prim, marco: {x0: -B / 2 - 1.3, y0: yb - solado - 0.65, x1, y1: npt + 0.5}};
}

// Detalle de la platea de cimentación con la malla de ESTE proyecto (metros, a 1/25): corte de un
// paño con la malla superior e inferior en las dos direcciones, la columna con sus barras ancladas con
// pata en la malla inferior, el solado y los niveles, como el "DETALLE DE LA CIMENTACIÓN" del ingeniero.
export function detallePlatea({hz = 0.7, df = 2, solado = 0.1, malla = null, columna = null, barraColumna = '5/8"'} = {}) {
  const h = 0.045, prim = [], npt = CRITERIOS.terreno.npt, rec = CRITERIOS.cimentacion.recubrimiento;
  const m = malla?.barra ? {barra: malla.barra, db: DB[malla.barra] ?? 0.019, sep: Number(malla.sep) || 0.15} : {barra: '3/4"', db: DB['3/4"'], sep: 0.15};
  const W = 3.0, yb = -df, yt = -df + hz, c = columna?.b ?? 0.3;
  const nivel = nivelCon(prim, h), cotaV = cotaVCon(prim, h);
  // Paño cortado a los lados (líneas de corte en zigzag).
  const zig = (x) => ({type: "pline", layer: L.PLATEA, points: [[x, yb - 0.05], [x, yb + hz * 0.45], [x - 0.06, yb + hz * 0.5], [x + 0.06, yb + hz * 0.55], [x, yb + hz * 0.6], [x, yt + 0.05]], closed: false});
  prim.push(line(L.PLATEA, [-W / 2, yb], [W / 2, yb]), line(L.PLATEA, [-W / 2, yt], [-c / 2, yt]), line(L.PLATEA, [c / 2, yt], [W / 2, yt]), zig(-W / 2), zig(W / 2));
  prim.push(rect(L.ACHURADO, -W / 2, yb - solado, W / 2, yb), hatch(L.ACHURADO, [[-W / 2, yb - solado], [W / 2, yb - solado], [W / 2, yb], [-W / 2, yb]], {patron: "AR-CONC", escala: 0.008}));
  // Mallas: barra corrida (una dirección) y puntos (la otra), arriba y abajo.
  const yi = yb + rec + m.db / 2, ys = yt - rec - m.db / 2;
  for (const y of [yi, ys]) {
    prim.push(line(L.ESTRIBOS, [-W / 2 + 0.05, y], [W / 2 - 0.05, y]));
    const d = y === yi ? m.db : -m.db;
    for (const x of posiciones(-W / 2 + 0.1, W / 2 - 0.1, m.sep)) if (Math.abs(x) > c / 2) prim.push(circle(L.ESTRIBOS, [x, y + d], Math.max(0.007, m.db / 2)));
  }
  // Columna y sus barras con pata de 90° sobre la malla inferior.
  const yc = npt + 0.35, dbc = DB[barraColumna] ?? DB['5/8"'], pata = Math.max(0.25, gancho90(dbc));
  prim.push(line(L.COLUMNAS, [-c / 2, yt], [-c / 2, yc]), line(L.COLUMNAS, [c / 2, yt], [c / 2, yc]), line(L.COLUMNAS, [-c / 2 - 0.05, yc], [c / 2 + 0.05, yc + 0.06]));
  for (const s of [-1, 1]) prim.push({type: "pline", layer: L.ESTRIBOS, points: [[s * (c / 2 - 0.05), yc], [s * (c / 2 - 0.05), yi + 2 * m.db], [s * (c / 2 - 0.05 + pata), yi + 2 * m.db]], closed: false});
  // Llamadas, niveles y cotas.
  llamada(prim, 0.06, [W / 2 - 0.05, ys], [W / 2 + 0.1, ys], `Ø${m.barra} @${m.sep.toFixed(2)} SUPERIOR, EN LAS DOS DIRECCIONES`);
  llamada(prim, 0.06, [W / 2 - 0.05, yi], [W / 2 + 0.1, yi], `Ø${m.barra} @${m.sep.toFixed(2)} INFERIOR, EN LAS DOS DIRECCIONES`);
  const xi = -W / 2 - 0.55;
  nivel(xi, npt, `N.P.T. +${npt.toFixed(2)}`);
  nivel(xi, yb, `N.F.Z. -${df.toFixed(2)}`);
  cotaV(-W / 2 - 0.12, yb, yt, `Hz=${hz.toFixed(2)}`);
  cotaV(-W / 2 - 0.85, yb, npt, `Df=${df.toFixed(2)}`);
  const xl = W / 2 + 0.25;
  const leyendas = [[yt + (npt - yt) * 0.5, "RELLENO COMPACTADO"], [yb + hz * 0.5, `PLATEA f'c=${CRITERIOS.concreto.cimentacion} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm²`],
    [yb - 0.04, `RECUBRIMIENTO ${cm(rec)} cm (E.060 7.7.1)`], [yb - solado / 2 - 0.06, `SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)} m`]];
  for (const [y, t] of leyendas) prim.push(text(L.TEXTO, [xl, y], t, 0.055, 0, "izq"));
  return {titulo: `DETALLE DE LA CIMENTACIÓN: PLATEA Hz=${hz.toFixed(2)} m`, primitivas: prim, marco: {x0: -W / 2 - 1.3, y0: yb - solado - 0.15, x1: xl + 3.0, y1: npt + 0.5}};
}

// Detalle típico del muro de sótano de ESTE proyecto (metros, a 1/50): corte vertical del muro perimetral con
// el terreno afuera, las losas de cada nivel bajo tierra adentro, sus N.P.T. leídos de la arquitectura y el acero
// de muro/diseno/muroSotano.js (mínimo de la E.060, en dos caras si e ≥ 0.25). La cimentación del muro no se
// inventa aquí: el corte termina con línea de corte y remite al plano de cimentación.
// sotanos: [{nombre, cota, porConfirmar?}] del más profundo al más alto; muro: el de muroDeSotano; losa: espesor.
export function detalleMuroSotano({sotanos = [], muro, losa = 0.2, fc = CRITERIOS.concreto.columnas} = {}) {
  const conCota = sotanos.filter((s) => Number.isFinite(s.cota));
  if (!muro || !conCota.length) return null;
  const h = 0.09, prim = [], e = muro.espesor;
  const yFondo = conCota[0].cota, yInf = yFondo - 0.45, yTop = 0.45;
  const cotaH = (x0, x1, y, t) => prim.push(line(L.COTAS_E, [x0, y], [x1, y]), line(L.COTAS_E, [x0, y - 0.06], [x0, y + 0.06]), line(L.COTAS_E, [x1, y - 0.06], [x1, y + 0.06]), text(L.COTAS_E, [(x0 + x1) / 2, y + h * 1.1], t, h * 0.9));
  const cotaV = (x, y0, y1, t) => prim.push(line(L.COTAS_E, [x, y0], [x, y1]), line(L.COTAS_E, [x - 0.06, y0], [x + 0.06, y0]), line(L.COTAS_E, [x - 0.06, y1], [x + 0.06, y1]), text(L.COTAS_E, [x - h * 0.9, (y0 + y1) / 2], t, h * 0.9, 90));
  const nivel = (x, y, t) => prim.push(line(L.NIVELES, [x, y], [x + 0.5, y]), pline(L.NIVELES, [[x + 0.1, y + 0.13], [x + 0.26, y + 0.13], [x + 0.18, y]], true), text(L.NIVELES, [x + 0.32, y + 0.05], t, h, 0, "izq"));
  const zig = (x0, x1, y) => pline(L.LAMINA, [[x0 - 0.1, y], [x0 + (x1 - x0) * 0.4, y], [x0 + (x1 - x0) * 0.47, y + 0.1], [x0 + (x1 - x0) * 0.53, y - 0.1], [x0 + (x1 - x0) * 0.6, y], [x1 + 0.1, y]]);
  // Muro cortado arriba y abajo.
  prim.push(line(L.MUROS_E, [0, yInf], [0, yTop]), line(L.MUROS_E, [e, yInf], [e, yTop]), zig(0, e, yInf), zig(0, e, yTop));
  prim.push(hatch(L.ACHURADO, [[0, yInf], [e, yInf], [e, yTop], [0, yTop]], {patron: "AR-CONC", escala: 0.012}));
  // Losas adentro: la de cada nivel bajo tierra va en el piso del nivel de arriba (la del más alto, en el
  // 1er nivel, a ±0.00 en el dibujo: su cota sale del plano de losas). Falso piso en el nivel más profundo.
  const largoLosa = 1.4, xL = e + largoLosa;
  const losas = [...conCota.slice(1).map((s) => s.cota), 0];
  // Losa sobre cada nivel bajo tierra con su tipo (aligerada por regla; maciza si el ingeniero la pidió ahí).
  conCota.forEach((s, i) => { if (s.losa) prim.push(text(L.TEXTO, [e + 0.15, losas[i] - (s.losa.espesor ?? losa) - 0.16], `LOSA ${String(s.losa.tipo).toUpperCase()} e=${Number(s.losa.espesor ?? losa).toFixed(2)} (TECHO DEL ${s.nombre})`, h * 0.85, 0, "izq")); });
  for (const y of losas) {
    prim.push(pline(L.ALIGERADO, [[e, y], [xL, y], [xL, y - losa], [e, y - losa]], false), line(L.ALIGERADO, [xL, y + 0.05], [xL, y - losa - 0.05]));
    prim.push(hatch(L.ACHURADO, [[e, y - losa], [xL, y - losa], [xL, y], [e, y]], {patron: "AR-CONC", escala: 0.012}));
  }
  prim.push(rect(L.LAMINA, e, yFondo - 0.1, xL, yFondo), hatch(L.ACHURADO, [[e, yFondo - 0.1], [xL, yFondo - 0.1], [xL, yFondo], [e, yFondo]], {patron: "AR-CONC", escala: 0.012}));
  // Niveles: el piso de cada nivel bajo tierra y el terreno.
  for (const s of conCota) nivel(e + 0.15, s.cota, `N.P.T. ${s.cota.toFixed(2)} ${s.nombre}${s.porConfirmar ? " *" : ""}`);
  nivel(-1.7, 0, "N.T.N. ±0.00");
  // Terreno afuera: línea del terreno y marcas junto a la cara del muro; el empuje, con flechas.
  prim.push(line(L.LAMINA, [-1.7, 0], [0, 0]));
  for (let y = -0.2; y > yInf + 0.2; y -= 0.5) prim.push(line(L.LAMINA, [0, y], [-0.15, y - 0.15]), line(L.LAMINA, [-0.12, y], [-0.27, y - 0.15]));
  const yE = [0.3, 0.55, 0.8].map((f) => yFondo * f);
  for (const y of yE) prim.push(line(L.COTAS_E, [-1.0, y], [-0.35, y]), pline(L.COTAS_E, [[-0.47, y + 0.05], [-0.35, y], [-0.47, y - 0.05]], true));
  prim.push(text(L.TEXTO, [-1.7, yE[1] + 0.1], "EMPUJE DEL TERRENO", h * 0.9, 0, "izq"));
  // Acero: vertical en cada cara (corrido) y horizontal en puntos a su separación.
  const v = muro.vertical, hz = muro.horizontal, db = (DB[v?.barra] ?? 0.0095), dbh = DB[hz?.barra] ?? 0.0095;
  const caras = muro.capas === 2 ? [muro.recubrimiento.exterior + dbh + db / 2, e - muro.recubrimiento.interior - dbh - db / 2] : [e / 2];
  for (const x of caras) prim.push(line(L.ESTRIBOS, [x, yInf + 0.05], [x, yTop - 0.05]));
  const caraH = muro.capas === 2 ? [muro.recubrimiento.exterior + dbh / 2, e - muro.recubrimiento.interior - dbh / 2] : [e / 2 + db];
  const sep = hz?.sep ?? 0.25;
  for (const x of caraH) for (const y of posiciones(yInf + 0.1, yTop - 0.1, sep)) prim.push(circle(L.ESTRIBOS, [x, y], Math.max(dbh / 2, 0.014)));
  const dosCaras = muro.capas === 2 ? " EN LAS 2 CARAS" : "";
  const xT = xL + 0.35, yA = (yFondo + (conCota[1]?.cota ?? 0)) / 2;
  const llamar = (desde, y, t) => prim.push(line(L.COTAS_E, desde, [xT, y]), line(L.COTAS_E, [xT, y], [xT + 0.25, y]), text(L.COTAS_E, [xT + 0.3, y - h / 2], t, h, 0, "izq"));
  if (v) llamar([caras.at(-1), yA + 0.35], yA + 0.35, `Ø${v.barra} @${v.sep.toFixed(2)} VERTICAL${dosCaras}`);
  if (hz) llamar([caraH.at(-1), yA - 0.05], yA - 0.15, `Ø${hz.barra} @${hz.sep.toFixed(2)} HORIZONTAL${dosCaras}`);
  // Cotas: espesor arriba; alto de cada nivel bajo tierra a la izquierda.
  cotaH(0, e, yTop + 0.25, `e=${e.toFixed(2)}`);
  const ys = [...conCota.map((s) => s.cota), 0];
  for (let i = 0; i + 1 < ys.length; i++) cotaV(-1.95, ys[i], ys[i + 1], `h=${(ys[i + 1] - ys[i]).toFixed(2)}`);
  prim.push(text(L.TEXTO, [e + 0.15, yInf + 0.12], "CIMENTACIÓN DEL MURO: VER PLANO DE CIMENTACIÓN", h * 0.85, 0, "izq"));
  const notas = [
    `MURO DE SÓTANO e=${e.toFixed(2)} m, f'c=${fc} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm² (E.060 14.5.3.2: e ≥ 0.20 m).`,
    `ACERO MÍNIMO E.060 14.3: horizontal 0.002, vertical 0.0015; separación ≤ 3e y ≤ 0.40 m (14.3.3).`,
    `RECUBRIMIENTO: ${cm(muro.recubrimiento.exterior)} cm cara del terreno, ${cm(muro.recubrimiento.interior)} cm cara interior (E.060 7.7.1).`,
    "EMPUJE (E.060 9.2.5, U = 1.4CM + 1.7CV + 1.7CE) CON γ, c y φ DEL EMS (E.050 art. 33.3): POR VERIFICAR.",
    ...(conCota.some((s) => s.porConfirmar) ? ["* Cota leída de los N.P.T. del plano por orden de profundidad: confírmala."] : []),
  ];
  const yN = yInf - 0.4;
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [-2.1, yN - i * 0.17], t, h * 0.85, 0, "izq")));
  const anchoTexto = (t, hh) => t.length * 0.62 * hh;
  const x1 = Math.max(xT + 0.3 + anchoTexto(`Ø1/2" @0.25 HORIZONTAL${dosCaras}`, h), e + 0.47 + Math.max(...conCota.map((s) => anchoTexto(`N.P.T. -0.00 ${s.nombre} *`, h))), -2.1 + Math.max(...notas.map((t) => anchoTexto(t, h * 0.85))));
  return {titulo: "DETALLE TÍPICO DE MURO DE SÓTANO", primitivas: prim, marco: {x0: -2.25, y0: yN - (notas.length - 1) * 0.17 - 0.12, x1: x1 + 0.05, y1: yTop + 0.5}};
}

// Cuadro de revisiones: cada cambio que pidió el ingeniero o el cliente (cambiar_elemento) con su número,
// fecha y descripción, como el historial de revisiones de un expediente. cambios: [{fecha?, texto}].
// Sin escala; a lo más 8 renglones (el resto se resume en el último).
export function cuadroRevisiones(cambios = []) {
  if (!cambios.length) return null;
  const h = 0.1, fila = 0.22, cols = [0.45, 1.05, 4.2], X = [0, cols[0], cols[0] + cols[1], cols[0] + cols[1] + cols[2]];
  const max = 8, lista = cambios.length > max ? [...cambios.slice(0, max - 1), {fecha: "", texto: `y ${cambios.length - max + 1} cambio(s) más (ver «cambios hechos» en el chat)`}] : cambios;
  const prim = [], n = lista.length + 1, alto = n * fila;
  for (let i = 0; i <= n; i++) prim.push(line(L.TEXTO, [0, -i * fila], [X[3], -i * fila]));
  for (const x of X) prim.push(line(L.TEXTO, [x, 0], [x, -alto]));
  // Centrado: al medio de la celda; a la izquierda: apoyado en su base, centrado en el alto de la fila.
  const celda = (c, i, t, centrado = false) => prim.push(centrado
    ? text(L.TEXTO, [(X[c] + X[c + 1]) / 2, -(i + 0.5) * fila], t, h * 0.85)
    : text(L.TEXTO, [X[c] + 0.06, -(i + 1) * fila + (fila - h * 0.85) / 2], t, h * 0.85, 0, "izq"));
  ["REV.", "FECHA", "DESCRIPCIÓN"].forEach((t, c) => celda(c, 0, t, true));
  lista.forEach((r, i) => {
    celda(0, i + 1, r.fecha ? String(i + 1) : "", true);
    celda(1, i + 1, r.fecha ?? "", true);
    // La descripción se recorta al ancho de su columna (unos 48 caracteres a esta altura).
    celda(2, i + 1, r.texto.length > 48 ? `${r.texto.slice(0, 47)}…` : r.texto);
  });
  return {titulo: "CUADRO DE REVISIONES", sinEscala: true, primitivas: prim, marco: {x0: -0.05, y0: -alto - 0.05, x1: X[3] + 0.05, y1: 0.05}};
}
