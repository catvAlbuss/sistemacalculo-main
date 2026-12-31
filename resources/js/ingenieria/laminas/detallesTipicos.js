// Detalles típicos que dependen solo de datos de ESTE proyecto (espesor de losa leído o
// decidido; f'c, fy y recubrimientos del proyecto o, sin corrección, del despacho: criterios/materiales.js). No copian piezas de otro proyecto. Unidades: metros.

import {L, line, pline, rect, text, hatch, circle, cota} from "../cad/primitives.js";
import {aceroDeSeccion, diametro, estriboDetallado, varilla} from "./aceroDetalle.js";
import {CRITERIOS, mallasDeLosa} from "../criterios/criteriosEstructurales.js";

const cm = (m) => String(Math.round(Number(m) * 1000) / 10);

// Corte típico de losa aligerada en una dirección: losa de 0.05, viguetas de 0.10 a 0.40 entre
// ejes y ladrillo de techo de 0.30 con el alto que falta (h - 0.05), como E.060 y el despacho.
export function detalleTipicoAligerado(espesor = 0.2) {
  const h = 0.026, e = Number(espesor) || 0.2, losa = 0.05, bv = 0.1, paso = 0.4, n = 3;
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
  prim.push(line(L.ESTRIBOS, [0.02, e - 0.025], [largo - 0.02, e - 0.025]));
  // Cotas: vigueta, ladrillo y paso abajo; losa, ladrillo y total a la derecha.
  prim.push(...cota(L.COTAS_E, [0, 0], [bv, 0], -0.06, h, ".10"), ...cota(L.COTAS_E, [bv, 0], [paso, 0], -0.06, h, ".30"), ...cota(L.COTAS_E, [0, 0], [paso, 0], -0.13, h, ".40"));
  const dec = (v) => v.toFixed(2).replace(/^0/, "");
  prim.push(...cota(L.COTAS_E, [largo, 0], [largo, e - losa], -0.06, h, dec(e - losa)), ...cota(L.COTAS_E, [largo, e - losa], [largo, e], -0.06, h * 0.8, ".05"), ...cota(L.COTAS_E, [largo, 0], [largo, e], -0.14, h, dec(e)));
  // Llamadas, una por renglón.
  const xl = largo + 0.34;
  [`LOSA DE 5 cm, f'c=${CRITERIOS.concreto.losa} kg/cm²`, `ACERO DE TEMPERATURA ${CRITERIOS.aligerado.aceroTemperatura}`, `LADRILLO DE TECHO 0.30x0.30x${(e - losa).toFixed(2)}`, `VIGUETA DE 0.10 m @${paso.toFixed(2)}, RECUBRIMIENTO ${cm(CRITERIOS.aligerado.recubrimiento)} cm`, "ACERO DE LA VIGUETA: VER LA PLANTA"]
    .forEach((t, i) => prim.push(text(L.TEXTO, [xl, r4(e - 0.01 - i * 0.05)], t, h, 0, "izq")));
  return {titulo: `DETALLE TÍPICO DE ALIGERADO h=${e.toFixed(2)} m`, primitivas: prim, marco: {x0: -0.05, y0: -0.2, x1: xl + 1.0, y1: e + 0.05}};
}

// Isométrico de la losa aligerada, dibujado con los datos de la planta (el copiado de la biblioteca llegaba con
// tramos de línea perdidos y restos de otro símbolo): adelante, ladrillos y viguetas a la vista con su acero;
// atrás, la losa de 5 cm ya vaciada sobre el acero de temperatura. Metros.
export function detalleIsometricoAligerado(espesor = CRITERIOS.aligerado.espesor) {
  const e = Number(espesor) || 0.2, losa = 0.05, bv = 0.1, lad = CRITERIOS.aligerado.separacionViguetas - bv, paso = bv + lad, n = 3, t = e - losa, W = n * paso + bv;
  const D = 1.2, d1 = 0.6, prim = [], h = 0.026;
  const P = (x, z, d) => [r4(x + 0.62 * d), r4(z + 0.42 * d)];
  const pol = (capa, pts, cerrada = true) => prim.push(pline(capa, pts.map((p) => P(...p)), cerrada));
  for (let i = 0; i <= n; i++) {
    const x = i * paso, xb = x + bv / 2;
    // Vigueta: cara cortada, su arista superior y las dos barras (arriba y abajo) que salen del corte.
    pol(L.VIGUETAS, [[x, 0, 0], [x + bv, 0, 0], [x + bv, t, 0], [x, t, 0]]);
    prim.push(hatch(L.ACHURADO, [[x, 0, 0], [x + bv, 0, 0], [x + bv, t, 0], [x, t, 0]].map((p) => P(...p)), {patron: "AR-CONC", escala: 0.005}));
    for (const z of [0.03]) prim.push(circle(L.ESTRIBOS, P(xb, z, 0), 0.007), line(L.ESTRIBOS, P(xb, z, 0), P(xb, z, -0.16)));
    if (i === n) continue;
    const a = x + bv, b = x + paso;
    // Ladrillo de techo: cara con sus huecos y las juntas cada 0.30 en la parte descubierta.
    pol(L.MUROS_E, [[a, 0, 0], [b, 0, 0], [b, t, 0], [a, t, 0]]);
    for (let c = 0; c < 4; c++) for (let f = 0; f < 2; f++) {
      const w = lad / 4, k = t / 2, m = 0.012;
      pol(L.MUROS_E, [[a + c * w + m, f * k + m, 0], [a + (c + 1) * w - m, f * k + m, 0], [a + (c + 1) * w - m, (f + 1) * k - m, 0], [a + c * w + m, (f + 1) * k - m, 0]]);
    }
    for (const x0 of [a, b]) prim.push(line(L.MUROS_E, P(x0, t, 0), P(x0, t, d1)));
    prim.push(line(L.MUROS_E, P(a, t, lad), P(b, t, lad)));
  }
  // Bordes de la parte descubierta y costado derecho (la última vigueta).
  prim.push(line(L.ALIGERADO, P(0, t, 0), P(0, t, d1)), line(L.ALIGERADO, P(W, t, 0), P(W, t, d1)), line(L.ALIGERADO, P(W, 0, 0), P(W, 0, D)), line(L.ALIGERADO, P(W, 0, D), P(W, e, D)));
  // Losa vaciada: canto de adelante y cara superior.
  pol(L.ALIGERADO, [[0, t, d1], [W, t, d1], [W, e, d1], [0, e, d1]]);
  pol(L.ALIGERADO, [[0, e, d1], [W, e, d1], [W, e, D], [0, e, D]]);
  // Acero de temperatura, perpendicular a las viguetas, a su separación (visible donde falta la losa).
  const sep = Number(/@\s*([\d.]+)/.exec(CRITERIOS.aligerado.aceroTemperatura)?.[1]) || 0.25;
  const ds = [d1 - 0.1, d1 - 0.1 - sep].filter((d) => d > 0.03);
  for (const d of ds) prim.push(line(L.ESTRIBOS, P(-0.04, t + 0.02, d), P(W + 0.04, t + 0.02, d)));
  // Llamadas a la derecha y adelante.
  const xl = r4(W + 0.62 * D + 0.12), nota = (desde, y, s) => prim.push(line(L.COTAS_E, desde, [r4(xl - 0.04), y]), line(L.COTAS_E, [r4(xl - 0.04), y], [xl, y]), text(L.COTAS_E, [r4(xl + 0.02), y], s, h, 0, "izq"));
  nota(P(W - 0.15, e, D - 0.15), 0.62, `LOSA DE 5 cm, f'c=${CRITERIOS.concreto.losa} kg/cm²`);
  nota(P(W + 0.04, t + 0.02, ds[0]), 0.44, `ACERO DE TEMPERATURA ${CRITERIOS.aligerado.aceroTemperatura}`);
  nota(P(W - bv / 2, t, 0.22), 0.26, `VIGUETA DE 0.10 m @${paso.toFixed(2)}`);
  nota(P(W - bv - 0.03, t - 0.05, 0), 0.08, `LADRILLO DE TECHO 0.30x0.30x${t.toFixed(2)}`);
  nota(P(W - bv / 2, 0.03, -0.1), -0.08, "ACERO DE LA VIGUETA: VER LA PLANTA");
  return {titulo: `DETALLE ISOMÉTRICO DE LOSA ALIGERADA h=${e.toFixed(2)} m`, primitivas: prim, nominal: 5, marco: {x0: -0.15, y0: -0.15, x1: xl + 0.95, y1: r4(e + 0.42 * D + 0.05)}};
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
  // Ganchos estándar, esquemáticos (E.060 7.1): 90° con 12db, 135° de estribo sísmico con 8db ≥ 7.5 cm (21.1, gancho sísmico) y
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
  prim.push(text(L.TEXTO, [x1 + s + 0.62, yG - r - 0.12], "8db ≥ 7.5 cm", h * 0.85), text(L.TEXTO, [x1 + 0.35, yG - 0.62], "GANCHO 135° (ESTRIBO)", h * 0.9));
  // 180°
  const x2 = 4.1;
  prim.push(poli([[x2, yG], [x2 + s, yG], ...arco(x2 + s, yG - r, Math.PI / 2, -Math.PI / 2), [x2 + s - 0.2, yG - 2 * r]]));
  prim.push(text(L.TEXTO, [x2 + s + 0.55, yG - r], "4db ≥ 6.5 cm", h * 0.85), text(L.TEXTO, [x2 + 0.35, yG - 0.62], "GANCHO 180°", h * 0.9));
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

// Especificación del ladrillo y mortero, con un isométrico del ladrillo. Sin escala. Dice lo mismo que las
// especificaciones técnicas (formatoDespacho.js); los cuidados de obra son los que el despacho escribe en su detalle.
export function especificacionLadrillo() {
  const h = 0.1, prim = [], bx = 1.2, by = 0.45, dz = 0.35, c = (x, y) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4];
  prim.push(rect(L.MUROS_E, 0, 0, bx, by));
  prim.push(pline(L.MUROS_E, [[0, by], c(dz, by + dz), c(bx + dz, by + dz), [bx, by]]), pline(L.MUROS_E, [c(bx + dz, by + dz), c(bx + dz, dz), [bx, 0]]));
  // Huecos (30 % de vacíos) en la cara de asiento, en perspectiva.
  for (let k = 0; k < 6; k++) for (let m = 0; m < 3; m++) {
    const u = 0.09 + k * 0.18, v = 0.14 + m * 0.27, q = (a, b) => c(a * 1 + b * dz, by + b * dz);
    prim.push(pline(L.MUROS_E, [q(u, v), q(u + 0.1, v), q(u + 0.1, v + 0.17), q(u, v + 0.17)], true));
  }
  prim.push(...cota(L.COTAS_E, [0, 0], [bx, 0], -0.12, h * 0.9, "24 cm"), ...cota(L.COTAS_E, [0, 0], [0, by], 0.12, h * 0.9, "9 cm"));
  const tx = [
    "Ladrillo King Kong tipo IV, 9x13x24 cm, con 30 % de vacíos como máximo; f'm = 65 kg/cm² (E.070).",
    "Mortero 1:5 (cemento:arena); juntas de 1.5 cm como máximo.",
    "Sin resquebrajaduras, fracturas, hendiduras ni grietas; sin manchas o vetas blanquecinas de salitre.",
    "Antes de la segunda jornada, limpiar y humedecer las unidades según su absorción.",
  ];
  tx.forEach((t, i) => prim.push(text(L.TEXTO, [bx + dz + 0.3, by + dz - 0.1 - i * 0.2], t, h * 0.9, 0, "izq")));
  return {titulo: "ESPECIFICACIÓN LADRILLO - MORTERO", sinEscala: true, primitivas: prim, marco: {x0: -0.3, y0: -0.35, x1: bx + dz + 6.4, y1: by + dz + 0.05}};
}

// Ubicación y longitud de empalmes en columnas (E.060 21.6.3.2: solo en la mitad central de la altura libre, como
// los dibujan los pórticos; 12.15.1, clase B). filas: [{barra, inf}] del proyecto: la misma longitud del despiece.
export function detalleEmpalmesColumnas(filas = null) {
  const h = 0.1, prim = [], bc = 0.8, hv = 0.45, hn = 2.9, vuelo = 0.6;
  const fs = filas?.length ? filas : EMPALMES_DESPACHO.map((e) => ({barra: e.barra, inf: null})).filter((e) => e.inf);
  // Columna entre dos vigas, con sus cortes.
  const zigV = (x, y0, y1) => pline(L.LAMINA, [[x, y0 - 0.08], [x, y0 + (y1 - y0) * 0.4], [x - 0.07, y0 + (y1 - y0) * 0.46], [x + 0.07, y0 + (y1 - y0) * 0.54], [x, y0 + (y1 - y0) * 0.6], [x, y1 + 0.08]]);
  const zigH = (y) => pline(L.LAMINA, [[-0.1, y], [bc * 0.4, y], [bc * 0.46, y + 0.07], [bc * 0.54, y - 0.07], [bc * 0.6, y], [bc + 0.1, y]]);
  for (const y of [-hv, hn]) for (const [xa, xb] of [[-vuelo, 0], [bc, bc + vuelo]]) prim.push(line(L.LAMINA, [xa, y], [xb, y]), line(L.LAMINA, [xa, y + hv], [xb, y + hv]));
  for (const x of [-vuelo, bc + vuelo]) for (const y of [-hv, hn]) prim.push(zigV(x, y, y + hv));
  const y0 = -hv - 0.3, y1 = hn + hv + 0.3;
  for (const x of [0, bc]) prim.push(line(L.LAMINA, [x, y0], [x, -hv]), line(L.LAMINA, [x, 0], [x, hn]), line(L.LAMINA, [x, hn + hv], [x, y1]));
  prim.push(zigH(y0), zigH(y1));
  // Barras: a la izquierda el empalme en la parte baja de la zona central y a la derecha en la alta (alternados).
  const r = 0.13, d = 0.05, e = 0.62, zona = [hn / 4, (3 * hn) / 4];
  const barra = (x, dir, ya) => prim.push(line(L.ESTRIBOS, [x, y0 + 0.05], [x, ya + e]), pline(L.ESTRIBOS, [[x + dir * d, ya], [x + dir * d, y1 - 0.05]]));
  barra(r, 1, zona[0] + 0.05); barra(bc - r, -1, zona[1] - 0.05 - e);
  // Cotas: E de cada empalme, la zona central y la altura libre.
  const cv = (x, a, b, t, lado) => prim.push(line(L.COTAS_E, [x, a], [x, b]), line(L.COTAS_E, [x - 0.05, a], [x + 0.05, a]), line(L.COTAS_E, [x - 0.05, b], [x + 0.05, b]), text(L.COTAS_E, [x + lado * 0.12, (a + b) / 2], t, h * 0.9, 90));
  cv(-0.25, zona[0] + 0.05, zona[0] + 0.05 + e, "E", -1);
  cv(bc + 0.25, zona[1] - 0.05 - e, zona[1] - 0.05, "E", 1);
  cv(-0.7, zona[0], zona[1], "EMPALME: hn/2", -1);
  cv(-0.7, 0, zona[0], "hn/4", -1); cv(-0.7, zona[1], hn, "hn/4", -1);
  cv(-1.15, 0, hn, "hn (LIBRE)", -1);
  // Tabla y notas a la derecha.
  const xT = bc + vuelo + 0.35, T = tablaLamina([["Ø ACERO", 1.0], ["E (m)", 1.0]], fs.map((q) => [q.barra, Number(q.inf).toFixed(2)]));
  for (const p of T.prim) prim.push({...p, ...(p.a ? {a: [p.a[0] + xT, p.a[1] + hn + hv - T.H], b: [p.b[0] + xT, p.b[1] + hn + hv - T.H]} : {}), ...(p.at ? {at: [p.at[0] + xT, p.at[1] + hn + hv - T.H]} : {})});
  prim.push(text(L.TEXTO, [xT + T.W / 2, hn + hv + 0.14], "LONGITUD DE EMPALME", h));
  const notas = ["Solo en la mitad central de la altura libre", "(E.060 21.6.3.2); empalme clase B (12.15.1).", "Empalmar de forma alternada: no más del", "50 % de las barras en una misma sección.", "En el empalme, estribos a la separación de", "la zona de confinamiento."];
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [xT, hn + hv - T.H - 0.28 - i * 0.17], t, h * 0.85, 0, "izq")));
  return {titulo: "EMPALMES TRASLAPADOS EN COLUMNAS", sinEscala: true, primitivas: prim, marco: {x0: -1.4, y0: y0 - 0.1, x1: xT + 2.7, y1: y1 + 0.1}};
}

// Recubrimientos en el encuentro viga-losa: la viga del proyecto con su acero y la losa que recibe, con los
// recubrimientos de criterios (E.060 7.7.1). viga: {b, h, sup, inf, estribo}; losa: espesor (m). Metros, a 1/10.
export function detalleRecubrimientos({viga, losa = 0.2, maciza = false} = {}) {
  const {b, h: hv} = viga, prim = [], h = 0.02, rec = CRITERIOS.vigas.recubrimiento, rl = CRITERIOS.aligerado.recubrimiento, v = 0.45, e = Math.min(Number(losa) || 0.2, hv);
  const S = (p) => [r4(p.x), r4(p.y)];
  // Losa a los dos lados y la viga que baja.
  prim.push(pline(L.ALIGERADO, [[-v, hv - e], [0, hv - e], [0, 0], [b, 0], [b, hv - e], [b + v, hv - e]].map(([x, y]) => S({x, y}))), line(L.ALIGERADO, [-v, hv], [b + v, hv]));
  for (const x of [-v, b + v]) prim.push(pline(L.ALIGERADO, [[x, hv - e - 0.03], [x, hv - e * 0.6], [x - 0.02, hv - e * 0.55], [x + 0.02, hv - e * 0.45], [x, hv - e * 0.4], [x, hv + 0.03]].map(([p, q]) => S({x: p, y: q}))));
  const acero = aceroDeSeccion({b, h: hv, rec, estribo: viga.estribo, sup: viga.sup, inf: viga.inf}, S);
  prim.push(...acero.prim);
  // Acero de la losa: arriba, a su recubrimiento, sobre la viga; en la maciza también abajo.
  const ys = r4(hv - rl - 0.005), yi = r4(hv - e + rl + 0.005);
  prim.push(line(L.ESTRIBOS, [-v + 0.02, ys], [b + v - 0.02, ys]), line(L.ESTRIBOS, [-v + 0.02, yi], [0.1, yi]), line(L.ESTRIBOS, [b - 0.1, yi], [b + v - 0.02, yi]));
  // Medidas: recubrimientos con llamada (son de centímetros: la cota no cabe en su sitio) y la sección.
  const nota = (desde, x, y, t) => prim.push(line(L.COTAS_E, desde, [x, y]), line(L.COTAS_E, [x, y], [x + 0.05, y]), text(L.COTAS_E, [x + 0.06, y], t, h, 0, "izq"));
  // Con la viga que baja poco (0.10 m), la nota del estribo va más abajo: tocaba la de la losa.
  const yEstribo = Math.min(hv * 0.12, hv - e - 0.05 - 2.5 * h);
  nota([r4(b - rec / 2), r4(hv * 0.12)], b + 0.12, r4(yEstribo), `r = ${cm(rec)} cm EN VIGA (AL ESTRIBO)`);
  nota([r4(b + v * 0.6), r4(hv - rl / 2)], b + v + 0.08, hv + 0.05, `r = ${cm(rl)} cm EN LOSA, ARRIBA`);
  nota([r4(b + v * 0.75), r4(hv - e + rl / 2)], b + v + 0.08, hv - e - 0.05, `r = ${cm(rl)} cm EN LOSA, ABAJO`);
  prim.push(...cota(L.COTAS_E, [0, 0], [b, 0], -0.05, h, b.toFixed(2)), ...cota(L.COTAS_E, [0, 0], [0, r4(hv - e)], 0.05, h, (hv - e).toFixed(2)), ...cota(L.COTAS_E, [-v, r4(hv - e)], [-v, hv], 0.05, h, e.toFixed(2)));
  return {titulo: `RECUBRIMIENTOS EN ENCUENTRO VIGA - LOSA ${maciza ? "MACIZA" : "ALIGERADA"}`, primitivas: prim, nominal: 5, marco: {x0: -v - 0.12, y0: -0.12, x1: b + v + 0.6, y1: hv + 0.1}};
}

// Muro de concreto que contiene un desnivel (la arquitectura lo anota): el corte con las dos mallas que mide la
// planilla (criterios muroConcreto: barra, separación, capas y gancho total por varilla) y su planta. Metros.
// muros: [{espesor, largo, ejes}] del cimiento corrido; alto: del fondo donde nace a donde termina (m).
export function detalleMuroConcreto({espesor, alto, base = 0, tope, ejes = [], criterio = CRITERIOS.muroConcreto, fc = CRITERIOS.concreto.columnas, tipoCimentacion = "platea"} = {}) {
  if (!(espesor > 0.1) || !(alto > 0.5)) return null;
  const e = espesor, prim = [], h = 0.07, db = DB[criterio.barra] ?? 0.0127, sep = criterio.separacion, rec = 0.05, recI = 0.04, pata = criterio.gancho / 2, dos = criterio.capas === 2;
  const y0 = base, y1 = base + alto, v = 1.1, hc = 0.45, zig = (x, a, b) => pline(L.LAMINA, [[x, a - 0.05], [x, a + (b - a) * 0.4], [x - 0.06, a + (b - a) * 0.46], [x + 0.06, a + (b - a) * 0.54], [x, a + (b - a) * 0.6], [x, b + 0.05]]);
  // Cimentación donde nace (la de su plano) y muro.
  prim.push(line(L.PLATEA, [-v, y0], [0, y0]), line(L.PLATEA, [e, y0], [e + v, y0]), line(L.PLATEA, [-v, y0 - hc], [e + v, y0 - hc]), zig(-v, y0 - hc, y0), zig(e + v, y0 - hc, y0));
  prim.push(line(L.MUROS_E, [0, y0], [0, y1]), line(L.MUROS_E, [e, y0], [e, y1]), line(L.MUROS_E, [0, y1], [e, y1]));
  prim.push(hatch(L.ACHURADO, [[0, y0], [e, y0], [e, y1], [0, y1]], {patron: "AR-CONC", escala: 0.012}));
  // Mallas: vertical con gancho arriba (hacia adentro) y pata abajo (hacia afuera); horizontal en puntos.
  const xs = dos ? [rec + db * 1.5, e - recI - db * 1.5] : [e / 2];
  xs.forEach((x, k) => {
    const s = k ? 1 : -1, adentro = Math.min(pata, e - rec - recI - 3 * db);
    prim.push(pline(L.ESTRIBOS, [[x + s * pata, y0 - hc + 0.1], [x, y0 - hc + 0.1], [x, y1 - 0.05], [x - s * Math.max(0.05, adentro), y1 - 0.05]].map(([p, q]) => [r4(p), r4(q)])));
    for (const y of posiciones(y0 + 0.05, y1 - 0.1, sep)) prim.push(circle(L.ESTRIBOS, [r4(x + s * db), r4(y)], Math.max(db / 2, 0.012)));
  });
  const xT = e + v + 0.15, ym = y0 + alto * 0.62, lado = dos ? " EN LAS DOS CARAS" : "";
  const llamar = (desde, y, t) => prim.push(line(L.COTAS_E, desde, [xT - 0.2, y]), line(L.COTAS_E, [xT - 0.2, y], [xT, y]), text(L.COTAS_E, [xT + 0.05, y], t, h, 0, "izq"));
  llamar([r4(xs.at(-1)), r4(ym + 0.25)], r4(ym + 0.35), `Ø${criterio.barra} @${sep.toFixed(2)} VERTICAL${lado}`);
  llamar([r4(xs.at(-1) + db), posiciones(y0 + 0.05, y1 - 0.1, sep).reduce((m, y) => (Math.abs(y - ym + 0.1) < Math.abs(m - ym + 0.1) ? y : m))], r4(ym - 0.15), `Ø${criterio.barra} @${sep.toFixed(2)} HORIZONTAL${lado}`);
  prim.push(text(L.TEXTO, [xT + 0.05, r4(y0 - hc / 2)], `${tipoCimentacion === "platea" ? "PLATEA" : "ZAPATA"} DE CIMENTACIÓN: VER SU DETALLE`, h * 0.9, 0, "izq"));
  prim.push(...cota(L.COTAS_E, [-0.02, y0], [-0.02, y1], 0.45, h, alto.toFixed(2)), ...cota(L.COTAS_E, [0, y1], [e, y1], 0.15, h, e.toFixed(2)));
  prim.push(text(L.NIVELES, [xT + 0.05, r4(y1 - 0.08)], `${tope ?? "NIVEL SUPERIOR DEL MURO"}`, h * 0.9, 0, "izq"));
  const notas = [
    `Muro${ejes.length ? ` en ${ejes.length > 1 ? "los ejes" : "el eje"} ${ejes.join(", ")}` : ""}: f'c=${fc} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm², e=${e.toFixed(2)} m.`,
    `Acero del despacho: ${dos ? "dos mallas" : "una malla"} Ø${criterio.barra} @${sep.toFixed(2)}, con ganchos de ${pata.toFixed(2)} m en cada extremo.`,
    `Recubrimiento: ${cm(rec)} cm contra el terreno y ${cm(recI)} cm en la otra cara (E.060 7.7.1).`,
    "Empuje del terreno con los datos del EMS (E.050): POR VERIFICAR antes de construir.",
  ];
  notas.forEach((t, i) => prim.push(text(L.TEXTO, [-v, r4(y0 - hc - 0.22 - i * 0.14)], t, h * 0.85, 0, "izq")));
  return {titulo: "DETALLE DE MURO DE CONCRETO", primitivas: prim, marco: {x0: -v - 0.1, y0: y0 - hc - 0.8, x1: xT + 2.9, y1: y1 + 0.35}};
}

// Correas y cobertura del techo inclinado: el tubo y la separación con que las mide la planilla. Metros, a 1/10.
// criterio: criteriosMetrado().correas; separacion: la que resulta en el faldón; apoyo: sobre qué van.
export function detalleCorreas({criterio, separacion, pendiente = 0, cobertura = CRITERIOS.techo.cobertura, apoyo = "LOSA O VIGA INCLINADA DEL TECHO"} = {}) {
  const m = /(\d+)"\s*X\s*(\d+)"\s*X\s*([\d.]+)\s*mm/i.exec(criterio?.descripcion ?? "");
  if (!m || !(separacion > 0)) return null;
  const prim = [], h = 0.02, bt = Number(m[1]) * 0.0254, ht = Number(m[2]) * 0.0254, t = Number(m[3]) / 1000, D = 0.62, e = 0.12;
  // Tramo cortado entre dos correas (la separación va en la cota), girado a la pendiente del techo.
  const ang = Math.atan(Math.min(0.6, Math.max(0, pendiente))), g = (x, y) => [r4(x * Math.cos(ang) - y * Math.sin(ang)), r4(x * Math.sin(ang) + y * Math.cos(ang))];
  const pl = (capa, pts, c = false) => prim.push(pline(capa, pts.map(([x, y]) => g(x, y)), c));
  pl(L.VIGAS, [[-0.15, 0], [D + 0.15, 0]]); pl(L.VIGAS, [[-0.15, -e], [D + 0.15, -e]]);
  for (const x of [-0.15, D + 0.15]) pl(L.VIGAS, [[x, -e - 0.02], [x, -e * 0.6], [x - 0.015, -e * 0.55], [x + 0.015, -e * 0.45], [x, -e * 0.4], [x, 0.02]]);
  for (const x of [0, D]) { pl(L.ESTRIBOS, [[x - bt / 2, 0], [x + bt / 2, 0], [x + bt / 2, ht], [x - bt / 2, ht]], true); pl(L.ESTRIBOS, [[x - bt / 2 + t, t], [x + bt / 2 - t, t], [x + bt / 2 - t, ht - t], [x - bt / 2 + t, ht - t]], true); }
  // Plancha trapezoidal sobre las correas.
  const onda = []; // nervaduras trapezoidales
  for (let x = -0.15; x < D + 0.1; x += 0.2) onda.push([x, ht + 0.004], [x + 0.12, ht + 0.004], [x + 0.14, ht + 0.03], [x + 0.18, ht + 0.03]);
  pl(L.COBERTURA, onda);
  const A = g(0, ht + 0.09), B = g(D, ht + 0.09), a = g(0, ht + 0.035), b = g(D, ht + 0.035), M = g(D / 2, ht + 0.115);
  prim.push(line(L.COTAS_E, A, B), line(L.COTAS_E, a, A), line(L.COTAS_E, b, B), text(L.COTAS_E, M, `@${separacion.toFixed(2)} m COMO MÁXIMO`, h, Math.round((ang * 1800) / Math.PI) / 10));
  const xT = g(D + 0.15, 0)[0] + 0.12, nota = (desde, y, tx) => prim.push(line(L.COTAS_E, desde, [xT - 0.03, y]), text(L.COTAS_E, [xT, y], tx, h, 0, "izq"));
  const [, yc] = g(D, ht);
  nota(g(D + 0.1, ht + 0.02), r4(yc + 0.07), String(cobertura).toUpperCase());
  nota(g(D + bt / 2, ht / 2), r4(yc), "CORREA: TUBO CUADRADO DE ACERO ASTM A500");
  prim.push(text(L.COTAS_E, [xT, r4(yc - 0.035)], `DE ${m[1]}"x${m[2]}"x${m[3]} mm, GALVANIZADO`, h, 0, "izq"));
  nota(g(D + 0.1, -e / 2), r4(yc - 0.12), apoyo);
  prim.push(text(L.TEXTO, [-0.15, r4(-e - 0.13)], "FIJACIÓN DE LA CORREA Y DE LA PLANCHA (PERNO, SOLDADURA Y SEPARACIÓN): POR DEFINIR CON EL VIENTO (E.020)", h * 0.9, 0, "izq"));
  return {titulo: "DETALLE DE CORREAS Y COBERTURA", primitivas: prim, marco: {x0: -0.2, y0: -e - 0.17, x1: xT + 0.85, y1: g(D, ht + 0.2)[1]}};
}

const r4 = (v) => Math.round(v * 10000) / 10000;

// Cuadro de viguetas: la vigueta de amarre VSa de los tabiques como la dibuja el despacho (0.13x0.20,
// 4Ø3/8", □ 1/4"), con su sección armada y el despiece del estribo. vsa: los datos con que la mide la
// planilla (criteriosMetrado().vsa y la distribución de estribos), para que lámina y metrado coincidan.
export function cuadroViguetas(vsa, {fc = null, esc = 5, dintel = false} = {}) {
  const {b, h, barras, barra, estribo, recubrimiento: rec, ganchoEstribo, distribucion} = vsa, prim = [], t = 0.085;
  const n = Math.max(2, Math.ceil(barras / 2)), fila = {n, barra}, fcv = fc ?? CRITERIOS.concreto.columnetas ?? 175;
  const W = 3.9, c = 0.8, y1 = -0.2, y2 = -0.4, y3 = y2 - h * esc - 0.42, y4 = y3 - 0.4; // columna de rótulos y renglones
  prim.push(rect(L.LAMINA, 0, y4, W, 0), line(L.LAMINA, [c, 0], [c, y4]));
  for (const y of [y1, y2, y3]) prim.push(line(L.LAMINA, [0, y], [W, y]));
  const centrado = (y, v, x0 = 0, x1 = c) => prim.push(text(L.TEXTO, [(x0 + x1) / 2, y], v, t));
  centrado(y1 / 2, "NIVEL"); centrado(y1 / 2, "TODOS LOS PISOS", c, W);
  centrado((y1 + y2) / 2, "CONCRETO"); centrado((y1 + y2) / 2, `f'c = ${fcv} kg/cm²`, c, W);
  if (dintel) { centrado((y2 + y3) / 2 + 0.08, "VSa Y"); centrado((y2 + y3) / 2 - 0.08, "DINTEL"); } else centrado((y2 + y3) / 2, "VSa");
  centrado(y3 - 0.13, "Refuerzo y"); centrado(y3 - 0.27, "estribaje");
  centrado(y3 - 0.13, `${2 * n}Ø${barra}`, c, W); centrado(y3 - 0.27, `□ ${estribo}Ø: ${distribucion}`, c, W);
  // Sección con su acero, cotas y llamada.
  const x0 = c + 0.7, y0 = y3 + 0.2, S = (p) => [r4(x0 + p.x * esc), r4(y0 + p.y * esc)];
  prim.push(rect(L.VIGUETAS, x0, y0, x0 + b * esc, y0 + h * esc));
  const acero = aceroDeSeccion({b, h, rec, estribo, sup: fila, inf: fila}, S, esc);
  prim.push(...acero.prim);
  prim.push(...cota(L.COTAS_E, S({x: 0, y: h}), S({x: b, y: h}), 0.08, t * 0.9, b.toFixed(2)), ...cota(L.COTAS_E, S({x: b, y: h}), S({x: b, y: 0}), 0.08, t * 0.9, h.toFixed(2)));
  for (const [k, p] of [acero.sup[0], acero.inf[0]].entries()) {
    const [px, py] = S(p), yt = py + (k ? -0.04 : 0.04);
    prim.push(line(L.COTAS_E, [r4(px - (p.db / 2) * esc), py], [x0 - 0.1, yt]), line(L.COTAS_E, [x0 - 0.1, yt], [c + 0.08, yt]), text(L.COTAS_E, [c + 0.1, yt + 0.02 + t / 2], `${n}Ø${barra}`, t, 0, "izq"));
  }
  // Despiece del estribo: lados por fuera y largo total, el mismo que mide la planilla.
  const ex = b - 2 * rec, ey = h - 2 * rec, xe = x0 + b * esc + 0.72, ye = y0 + rec * esc, de = diametro(estribo), R = (p) => [r4(xe + p.x * esc), r4(ye + p.y * esc)];
  prim.push(...estriboDetallado([{x: ex - de / 2, y: ey - de / 2}, {x: de / 2, y: ey - de / 2}, {x: de / 2, y: de / 2}, {x: ex - de / 2, y: de / 2}], R, {de, db: diametro(barra)}));
  prim.push(text(L.COTAS_E, R({x: ex / 2, y: -0.025}), ex.toFixed(2), t * 0.9), text(L.COTAS_E, R({x: -0.025, y: ey / 2}), ey.toFixed(2), t * 0.9, 90));
  prim.push(text(L.TEXTO, R({x: ex / 2, y: ey + 0.045}), `L=${(2 * (ex + ey) + ganchoEstribo).toFixed(2)}`, t * 0.9));
  return {titulo: "CUADRO DE VIGUETAS", sinEscala: false, escalaPropia: esc, primitivas: prim, marco: {x0: 0, y0: y4, x1: W, y1: 0}};
}

// Detalle de estribos (lo trae cada juego de láminas del despacho): el estribo completo, su esquina de
// cierre ampliada y la tabla de extensión recta L y radio de doblez R por diámetro.
// L: gancho sísmico, 135° más 8db y no menos de 7.5 cm (E.060-2009, 21.1; 7.1.4 manda ahí). R: diámetro interior de
// doblado ≥ 4db en estribos hasta 5/8" (7.2.2), R ≥ 2db. Las tres primeras filas son las del despacho y lo cumplen
// (8db: 5.1, 6.4 y 7.6 cm). La de 1/2" no estaba: 8db = 10.2 → 10.5 cm; R = 4 cm, 3db como las otras.
const ESTRIBOS_DESPACHO = [['1/4"', 7.5, 2.0], ["8mm", 7.5, 2.5], ['3/8"', 10, 3.0], ['1/2"', 10.5, 4.0]];
export function detalleEstribos() {
  const prim = [], t = 0.09, de = diametro('3/8"'), db = diametro('5/8"');
  const dibujar = (b, h, esc, X, Y, largoGancho) => {
    const S = (p) => [r4(X + p.x * esc), r4(Y + p.y * esc)], e = de / 2, v = de + db / 2;
    prim.push(...estriboDetallado([{x: b - e, y: h - e}, {x: e, y: h - e}, {x: e, y: e}, {x: b - e, y: e}], S, {de, db, largoGancho}));
    for (const x of [v, b - v]) for (const y of [v, h - v]) prim.push(varilla({x, y}, db, S, esc));
    return S;
  };
  // Estribo completo, a la izquierda.
  dibujar(0.2, 0.3, 4, 0.15, 0.75, 0.1);
  prim.push(text(L.TEXTO, [0.55, 0.62], "ESTRIBO CERRADO", t));
  // Esquina de cierre ampliada: solo la esquina superior derecha, con sus lados cortados.
  const esc = 9, X = 2.9, Y = 1.95, R = (db + de) / 2, S = (p) => [r4(X + p.x * esc), r4(Y + p.y * esc)];
  // Eje del doblez en el origen; lados hacia la izquierda y hacia abajo.
  const L1 = 0.13, punto = (a, r) => ({x: r * Math.cos(a), y: r * Math.sin(a)});
  for (const s of [-1, 1]) {
    const r = R + (s * de) / 2, curva = (a0, a1) => Array.from({length: 13}, (_, i) => punto(a0 + ((a1 - a0) * i) / 12, r));
    // Rama que llega por arriba y dobla 135° hacia el núcleo; y la que sube por la derecha y dobla igual.
    const u = {x: -Math.SQRT1_2, y: -Math.SQRT1_2}, g = 0.1;
    const c1 = curva(Math.PI / 2, -Math.PI / 4), f1 = c1.at(-1), c2 = curva(0, (3 * Math.PI) / 4), f2 = c2.at(-1);
    prim.push(pline(L.ESTRIBOS, [{x: -L1, y: r}, ...c1, {x: f1.x + u.x * g, y: f1.y + u.y * g}].map(S)), pline(L.ESTRIBOS, [{x: r, y: -L1}, ...c2, {x: f2.x + u.x * g, y: f2.y + u.y * g}].map(S)));
  }
  for (const a of [-Math.PI / 4, (3 * Math.PI) / 4]) { const p = [-1, 1].map((s) => { const q = punto(a, R + (s * de) / 2); return S({x: q.x - 0.1 * Math.SQRT1_2, y: q.y - 0.1 * Math.SQRT1_2}); }); prim.push(line(L.ESTRIBOS, p[0], p[1])); }
  prim.push(varilla({x: 0, y: 0}, db, S, esc));
  // Cotas: L sobre el gancho y R en el doblez.
  const f = punto(-Math.PI / 4, R + de * 1.1), a = S(f), b = S({x: f.x - 0.1 * Math.SQRT1_2, y: f.y - 0.1 * Math.SQRT1_2});
  prim.push(...cota(L.COTAS_E, b, a, -0.1, t, "L"));
  const c = S(punto(Math.PI / 4, R + de / 2)), q = [r4(c[0] + 0.2), r4(c[1] + 0.2)];
  prim.push(line(L.COTAS_E, c, q), line(L.COTAS_E, q, [q[0] + 0.12, q[1]]), text(L.COTAS_E, [q[0] + 0.15, q[1]], "R", t, 0, "izq"));
  prim.push(text(L.TEXTO, [2.4, 0.62], "GANCHO A 135°", t));
  // Tabla.
  const xs = [0.15, 1.15, 2.15, 3.15], y0 = 0.4, dy = 0.17;
  const filas = [["Ø", "L (cm)", "R (cm)"], ...ESTRIBOS_DESPACHO.map(([d, l, r]) => [d, l.toFixed(1), r.toFixed(1)])];
  prim.push(rect(L.LAMINA, xs[0], y0 - filas.length * dy, xs[3], y0));
  for (const x of xs.slice(1, 3)) prim.push(line(L.LAMINA, [x, y0], [x, r4(y0 - filas.length * dy)]));
  filas.forEach((fl, i) => { if (i) prim.push(line(L.LAMINA, [xs[0], r4(y0 - i * dy)], [xs[3], r4(y0 - i * dy)])); fl.forEach((v, j) => prim.push(text(L.TEXTO, [(xs[j] + xs[j + 1]) / 2, r4(y0 - (i + 0.5) * dy)], v, t))); });
  return {titulo: "DETALLE DE ESTRIBOS", sinEscala: true, primitivas: prim, marco: {x0: 0, y0: y0 - filas.length * dy, x1: 3.5, y1: 2.3}};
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
  const h = 0.05, r = v.recubrimiento ?? 0.075, prim = [rect(L.VIGAS_CIM, 0, 0, v.b, v.h)];
  prim.push(...aceroDeSeccion({b: v.b, h: v.h, rec: r, estribo: v.estribo, sup: v.sup, inf: v.inf}, (p) => [r4(p.x), r4(p.y)]).prim);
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
  // Zapata mucho más larga que ancha (una corrida por línea de columnas, 3.00x32.06): el corte A-A va a lo
  // ancho, sea cual sea el lado horizontal de la planta, y la planta se dibuja cortada con su medida real.
  const largoDe = (t) => Math.max(t.B, t.L), anchoDe = (t) => Math.min(t.B, t.L);
  const alargada = tipo && !tipo.corrida && tipo.B > 0 && tipo.L > 0 && largoDe(tipo) > Math.max(6, 2.2 * anchoDe(tipo));
  let ladoB = "B", ladoL = "L", nombreTipo = tipo ? `${Number(tipo.B).toFixed(2)}x${Number(tipo.L).toFixed(2)}` : "";
  if (alargada && tipo.B > tipo.L) {
    tipo = {...tipo, B: tipo.L, L: tipo.B, x: tipo.y, y: tipo.x, superior: tipo.superior?.replace(/en ([xy])/g, (_, c) => `en ${c === "x" ? "y" : "x"}`), apoyos: tipo.apoyos?.map((q) => ({x0: q.y0, x1: q.y1, y0: q.x0, y1: q.x1}))};
    if (columna) columna = {...columna, b: columna.h ?? columna.b, h: columna.b};
    [ladoB, ladoL] = ["L", "B"];
  }
  const prim = [], npt = CRITERIOS.terreno.npt, rec = CRITERIOS.cimentacion.recubrimiento;
  const B = tipo?.B ?? 1.4, Lz = tipo?.L ?? B, ancha = Math.min(B, Lz) > 2.5, h = ancha ? 0.06 : 0.045, hzz = tipo?.h ?? hz, yb = -df, yt = -df + hzz;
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
  const gx = Math.min(hzz - 2 * rec, Math.max(CRITERIOS.cimentacion.ganchoZapata, gancho90(ax.db)));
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
  const ht = 0.06, hp = ancha ? 0.06 : h * 0.85; // a 1/40 la letra de la planta es la del corte
  llamada(prim, ht, [B / 2 - rec, yParrilla + gx * 0.6], [B / 2 + 0.15, yParrilla + gx * 0.6], `Ø${ax.barra} @${ax.sep.toFixed(2)} ${tipo?.corrida ? "TRANSVERSAL" : `EN ${ladoB}`} (INFERIOR)`);
  llamada(prim, ht, [puntos.at(-1) ?? 0, yParrilla + ax.db], [B / 2 + 0.15, yParrilla + gx * 0.6 + 0.12], `Ø${ay.barra} @${ay.sep.toFixed(2)} ${tipo?.corrida ? "LONGITUDINAL" : `EN ${ladoL}`} (INFERIOR)`);
  const xi = -B / 2 - 0.6;
  nivel(xi, npt, `N.P.T. +${npt.toFixed(2)}`);
  nivel(xi, yb, `N.F.Z. -${df.toFixed(2)}`);
  cotaV(-B / 2 - 0.12, yb, yt, `h=${hzz.toFixed(2)}`);
  cotaV(-B / 2 - 1.08, yb, npt, `Df=${df.toFixed(2)}`);
  cotaH(-B / 2, B / 2, yb - solado - 0.12, `${ladoB}=${B.toFixed(2)}`);
  const xl = B / 2 + 0.15;
  const leyendas = [[yt + (npt - yt) * 0.5, "RELLENO COMPACTADO", xc + c / 2 + 0.15], [yb - 0.02, `RECUBRIMIENTO ${cm(rec)} cm (E.060 7.7.1)`, xl],
    [yb - 0.12, `SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)} m`, xl], [yb - solado - (ancha ? 0.4 : 0.3), `ZAPATA f'c=${CRITERIOS.concreto.cimentacion} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm² · GANCHOS DE 90° CON EXTENSIÓN DE 12 db (E.060 7.1)`, -B / 2]];
  for (const [y, t, x] of leyendas) prim.push(text(L.TEXTO, [x, y], t, 0.055, 0, "izq"));
  prim.push(text(L.TEXTO, [0, yb - solado - (ancha ? 0.62 : 0.5)], "CORTE A-A", h * 1.6));
  let x1 = xl + 2.9;
  // --- Planta con la malla ---
  // (La zapata corrida no lleva planta: el corte A-A, transversal a la placa, es su detalle.)
  if (tipo && !tipo.corrida) {
    const Lreal = Lz, Lv = alargada ? Math.min(Lz, Math.max(2.4, 1.1 * B)) : Lz; // la parte que se ve
    const ox = xl + 3.5 + B / 2, oy = (yb + npt) / 2 - 0.2;
    const X0 = ox - B / 2, X1 = ox + B / 2, Y0 = oy - Lv / 2, Y1 = oy + Lv / 2;
    if (alargada) {
      // Extremo de la zapata y línea de corte abajo; las columnas, a su distancia real del extremo.
      prim.push(pline(L.ZAPATAS, [[X0, Y0], [X0, Y1], [X1, Y1], [X1, Y0]]), pline(L.ZAPATAS, [[X0 - 0.12, Y0], [ox - 0.12, Y0], [ox - 0.05, Y0 + 0.1], [ox + 0.05, Y0 - 0.1], [ox + 0.12, Y0], [X1 + 0.12, Y0]]));
    } else prim.push(rect(L.ZAPATAS, X0, Y0, X1, Y1));
    const cb = columna?.b ?? 0.3, ch = columna?.h ?? 0.3;
    for (const q of apoyos ?? [{x0: -cb / 2, x1: cb / 2, y0: -ch / 2, y1: ch / 2}]) {
      const dy = alargada ? Y1 - (oy + Lreal / 2) : 0, [p0, q0, p1, q1] = [ox + q.x0, oy + q.y0 + dy, ox + q.x1, oy + q.y1 + dy];
      if (q0 < Y0 + 0.05) continue; // más allá del corte
      prim.push(rect(L.COLUMNAS, p0, q0, p1, q1), hatch(L.ACHURADO, [[p0, q0], [p1, q0], [p1, q1], [p0, q1]], {patron: "ANSI31", escala: 0.01}));
    }
    // Barras en B (horizontales) a la separación de ax, y en L (verticales) a la de ay.
    // Con más de 15 barras por dirección se dibuja, como el ingeniero, una franja central a la separación
    // real y las barras de borde; la llamada dice la separación de toda la malla.
    const franja = (ps, centro, ancho) => (ps.length <= 15 ? ps : ps.filter((v, i) => i === 0 || i === ps.length - 1 || Math.abs(v - centro) <= ancho));
    for (const y of franja(posiciones(Y0 + rec, Y1 - rec, ax.sep), oy, 3.5 * ax.sep)) prim.push(line(L.ESTRIBOS, [X0 + rec, y], [X1 - rec, y]));
    for (const x of franja(posiciones(X0 + rec, X1 - rec, ay.sep), ox, 3.5 * ay.sep)) prim.push(line(L.ESTRIBOS, [x, Y0 + rec], [x, Y1 - rec]));
    llamada(prim, hp, [X1 - rec - 0.05, posiciones(Y0 + rec, Y1 - rec, ax.sep).at(-1)], [X1 + 0.2, Y1 + 0.15], `Ø${ax.barra} @${ax.sep.toFixed(2)}`);
    llamada(prim, hp, [posiciones(X0 + rec, X1 - rec, ay.sep).at(-1), Y0 + rec + 0.05], [X1 + 0.2, Y0 - 0.15], `Ø${ay.barra} @${ay.sep.toFixed(2)}`);
    cotaH(X0, X1, Y0 - 0.35, B.toFixed(2));
    cotaV(X0 - 0.62, Y0, Y1, `${alargada ? `${ladoL}=` : ""}${Lreal.toFixed(2)}`);
    // Marca del corte A-A.
    prim.push(line(L.CORTE, [X0 - 0.35, oy], [X0 - 0.1, oy]), line(L.CORTE, [X1 + 0.1, oy], [X1 + 0.35, oy]), text(L.CORTE, [X0 - 0.42, oy + 0.08], "A", h * 1.2), text(L.CORTE, [X1 + 0.42, oy + 0.08], "A", h * 1.2));
    prim.push(text(L.TEXTO, [ox, Y0 - 0.65], `PLANTA ${tipo.tipo}`, h * 1.6));
    x1 = Math.max(x1, X1 + 2.0);
  }
  const titulo = tipo?.corrida ? `DETALLE DE ZAPATA CORRIDA ${tipo.tipo} (B=${B.toFixed(2)}, h=${hzz.toFixed(2)}${tipo.placas?.length ? `, ${tipo.placas.join("+")}` : ""})` : tipo ? `DETALLE DE ZAPATA ${tipo.tipo} (${nombreTipo}, h=${hzz.toFixed(2)})` : "DETALLE TÍPICO DE ZAPATA";
  return {titulo, primitivas: prim, marco: {x0: -B / 2 - 1.3, y0: yb - solado - (ancha ? 0.77 : 0.65), x1, y1: npt + 0.5}};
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
  // Hasta 15 cm de espesor, una sola malla (criterio del ingeniero): abajo, a su recubrimiento contra el solado.
  const una = mallasDeLosa(hz).mallas === 1;
  for (const y of una ? [yi] : [yi, ys]) {
    prim.push(line(L.ESTRIBOS, [-W / 2 + 0.05, y], [W / 2 - 0.05, y]));
    const d = y === yi ? m.db : -m.db;
    for (const x of posiciones(-W / 2 + 0.1, W / 2 - 0.1, m.sep)) if (Math.abs(x) > c / 2) prim.push(circle(L.ESTRIBOS, [x, y + d], Math.max(0.007, m.db / 2)));
  }
  // Columna y sus barras con pata de 90° sobre la malla inferior.
  const yc = npt + 0.35, dbc = DB[barraColumna] ?? DB['5/8"'], pata = Math.max(0.25, gancho90(dbc));
  prim.push(line(L.COLUMNAS, [-c / 2, yt], [-c / 2, yc]), line(L.COLUMNAS, [c / 2, yt], [c / 2, yc]), line(L.COLUMNAS, [-c / 2 - 0.05, yc], [c / 2 + 0.05, yc + 0.06]));
  for (const s of [-1, 1]) prim.push({type: "pline", layer: L.ESTRIBOS, points: [[s * (c / 2 - 0.05), yc], [s * (c / 2 - 0.05), yi + 2 * m.db], [s * (c / 2 - 0.05 + pata), yi + 2 * m.db]], closed: false});
  // Llamadas, niveles y cotas.
  if (!una) llamada(prim, 0.06, [W / 2 - 0.05, ys], [W / 2 + 0.1, ys], `Ø${m.barra} @${m.sep.toFixed(2)} SUPERIOR, EN LAS DOS DIRECCIONES`);
  llamada(prim, 0.06, [W / 2 - 0.05, yi], [W / 2 + 0.1, yi], `Ø${m.barra} @${m.sep.toFixed(2)} ${una ? "UNA MALLA" : "INFERIOR"}, EN LAS DOS DIRECCIONES`);
  const xi = -W / 2 - 0.6;
  nivel(xi, npt, `N.P.T. +${npt.toFixed(2)}`);
  nivel(xi, yb, `N.F.Z. -${df.toFixed(2)}`);
  cotaV(-W / 2 - 0.12, yb, yt, `Hz=${hz.toFixed(2)}`);
  cotaV(-W / 2 - 1.08, yb, npt, `Df=${df.toFixed(2)}`);
  const xl = W / 2 + 0.25;
  const leyendas = [[yt + (npt - yt) * 0.5, "RELLENO COMPACTADO"], [yb + hz * 0.5, `PLATEA f'c=${CRITERIOS.concreto.cimentacion} kg/cm², fy=${CRITERIOS.acero.fy} kg/cm²`],
    [yb - 0.045, `RECUBRIMIENTO ${cm(rec)} cm (E.060 7.7.1)`], [yb - 0.14, `SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)} m`]];
  for (const [y, t] of leyendas) prim.push(text(L.TEXTO, [xl, y], t, 0.055, 0, "izq"));
  return {titulo: `DETALLE DE LA CIMENTACIÓN: PLATEA Hz=${hz.toFixed(2)} m`, primitivas: prim, marco: {x0: -W / 2 - 1.4, y0: yb - solado - 0.15, x1: xl + 3.0, y1: npt + 0.5}};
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
  const yFondo = conCota[0].cota, yInf = yFondo - 0.45, tope = muro.tope ?? 0, yTop = tope + 0.45;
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
  const losas = [...conCota.slice(1).map((s) => s.cota), tope];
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
  if (tope > 0) nivel(e + 0.15, tope, `N.P.T. +${tope.toFixed(2)} 1° PISO`);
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
  const ys = [...conCota.map((s) => s.cota), tope];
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
