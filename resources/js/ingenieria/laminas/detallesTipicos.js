// Detalles típicos que dependen solo de datos de ESTE proyecto (espesor de losa leído o
// decidido; f'c, fy y recubrimientos del proyecto o, sin corrección, del despacho: criterios/materiales.js). No copian piezas de otro proyecto. Unidades: metros.

import {L, line, rect, text, hatch, circle} from "../cad/primitives.js";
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
  const filas = tipos.map((t) => [t.tipo, t.cantidad, `${t.B.toFixed(2)} x ${t.L.toFixed(2)}`, t.h.toFixed(2), t.x, t.y, ...(conSuperior ? [t.superior ?? "—"] : []), `-${df.toFixed(2)}`]);
  const {prim, W, H} = tablaLamina(cols, filas);
  const notas = [`Concreto f'c=${fc} kg/cm², acero fy=${CRITERIOS.acero.fy} kg/cm², recubrimiento ${cm(CRITERIOS.cimentacion.recubrimiento)} cm (E.060 7.7.1).`, "B: lado horizontal en la planta; L: lado vertical. Acero inferior, barras con gancho en los dos extremos."];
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

// Corte típico de zapata con los niveles de ESTE proyecto (metros, a 1/25).
export function detalleZapata({hz = 0.6, df = 1.5, solado = 0.1} = {}) {
  const h = 0.045, B = 1.4, c = 0.3, prim = [], yb = -df, yt = -df + hz, npt = CRITERIOS.terreno.npt, rec = CRITERIOS.cimentacion.recubrimiento;
  prim.push(rect(L.ZAPATAS, -B / 2, yb, B / 2, yt), rect(L.ACHURADO, -B / 2 - 0.05, yb - solado, B / 2 + 0.05, yb));
  prim.push(hatch(L.ACHURADO, [[-B / 2 - 0.05, yb - solado], [B / 2 + 0.05, yb - solado], [B / 2 + 0.05, yb], [-B / 2 - 0.05, yb]], {patron: "AR-CONC", escala: 0.008}));
  // Columna y su refuerzo, con la pata apoyada en la parrilla.
  prim.push(line(L.COLUMNAS, [-c / 2, yt], [-c / 2, npt + 0.35]), line(L.COLUMNAS, [c / 2, yt], [c / 2, npt + 0.35]));
  for (const s of [-1, 1]) prim.push({type: "pline", layer: L.ESTRIBOS, points: [[s * (c / 2 - 0.05), npt + 0.35], [s * (c / 2 - 0.05), yb + rec + 0.03], [s * (c / 2 + 0.25), yb + rec + 0.03]], closed: false});
  // Parrilla: barra con ganchos en los extremos y las perpendiculares en punta.
  prim.push({type: "pline", layer: L.ESTRIBOS, points: [[-B / 2 + rec, yb + rec + 0.2], [-B / 2 + rec, yb + rec], [B / 2 - rec, yb + rec], [B / 2 - rec, yb + rec + 0.2]], closed: false});
  for (let x = -B / 2 + rec + 0.06; x < B / 2 - rec; x += 0.15) prim.push(circle(L.ESTRIBOS, [x, yb + rec + 0.014], 0.008));
  // Niveles, cotas y leyendas.
  const xi = -B / 2 - 0.55, xd = B / 2 + 0.25;
  const nivel = (x, y, t) => prim.push(line(L.NIVELES, [x - 0.3, y], [x + 0.3, y]), {type: "pline", layer: L.NIVELES, points: [[x - 0.06, y + 0.08], [x + 0.06, y + 0.08], [x, y]], closed: true}, text(L.NIVELES, [x - 0.32, y + 0.13], t, h, 0, "izq"));
  nivel(xi, npt, `N.P.T. +${npt.toFixed(2)}`);
  nivel(xi, yb, `N.F.Z. -${df.toFixed(2)}`);
  const cotaV = (x, y0, y1, t) => prim.push(line(L.COTAS_E, [x, y0], [x, y1]), line(L.COTAS_E, [x - 0.05, y0], [x + 0.05, y0]), line(L.COTAS_E, [x - 0.05, y1], [x + 0.05, y1]), text(L.COTAS_E, [x + h, (y0 + y1) / 2], t, h, 90));
  cotaV(xd, yb, yt, `h=${hz.toFixed(2)}`);
  cotaV(xd + 0.22, yb, 0, `Df=${df.toFixed(2)}`);
  const xl = xd + 0.5;
  const leyendas = [[yt + (0 - yt) * 0.55, CRITERIOS.terreno.relleno.toUpperCase().replace(/Ó/g, "O")], [yb + hz * 0.6, "ZAPATA: VER MEDIDAS Y ACERO EN EL CUADRO DE ZAPATAS"], [yb + 0.04, `RECUBRIMIENTO ${cm(rec)} cm`], [yb - solado / 2, `SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)} m`]];
  for (const [y, t] of leyendas) prim.push(text(L.TEXTO, [xl, y], t, h * 0.85, 0, "izq"));
  return {titulo: "DETALLE TÍPICO DE ZAPATA", primitivas: prim, marco: {x0: xi - 0.4, y0: yb - solado - 0.1, x1: xl + 2.6, y1: npt + 0.45}};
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
