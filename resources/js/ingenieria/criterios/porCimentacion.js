// Medidas que el despacho cambia según el tipo de cimentación (platea o zapatas), aprendidas de sus
// planillas (metrado/reglasDespacho.js, mínimo 3 módulos que las enseñen). Las usan el dibujo y el
// metrado por igual, para que la lámina y la planilla digan lo mismo.

import {CRITERIOS} from "./criteriosEstructurales.js";
import {reglasPara} from "../metrado/reglasDespacho.js";

// Alto del cimiento corrido: 0.80 en los módulos con platea, 0.70 en los de zapatas.
export const altoCimientoCorrido = (tipo = null) => (tipo && reglasPara(tipo)?.cimiento?.alto) || CRITERIOS.cimientoCorrido.alto;

// Varillas por cara de una columneta: solo las 4 de las esquinas hasta el lado que el despacho arma así
// (0.24 con platea, 0.25 con zapatas); más larga, una cada 0.11 m (cuadro de columnetas).
export const varillasPorCaraColumneta = (largo, tipo = null) => (largo <= ((tipo && reglasPara(tipo)?.columnetas?.cuatroHasta) || 0) + 0.005 ? 2 : CRITERIOS.columnetas.varillasPorCara(largo));

const CM2 = {'1/2"': 1.29, '5/8"': 1.99, '3/4"': 2.84, '1"': 5.1};

// Armado que el despacho repite en una columna rectangular de esa medida (a 2 cm) con ese tipo de
// cimentación, si lo enseñan al menos 3 módulos: 0.40 × 0.40 con zapatas, 8Ø3/4" + 2Ø5/8" (1.67 %).
// Nunca por debajo del 1 % de la E.060 (21.6.3.1): dos módulos arman 0.60 × 0.60 con 0.55 % y no se copia.
export function armadoDelDespacho({b, h, forma, clase} = {}, tipo = null) {
  if (!tipo || forma !== "rectangular" || clase === "placa") return null;
  const [m, M] = [b, h].sort((x, y) => x - y);
  const a = (reglasPara(tipo)?.columnas?.armados ?? []).filter((x) => Math.abs(x.b - m) <= 0.02 && Math.abs(x.h - M) <= 0.02).sort((x, y) => y.n - x.n)[0];
  if (!a) return null;
  const grupos = a.varillas.map(([n, d]) => ({n, barra: `${d}"`})).sort((x, y) => CM2[y.barra] - CM2[x.barra]);
  const As = grupos.reduce((s, g) => s + g.n * (CM2[g.barra] ?? 0), 0);
  if (As < 0.01 * m * M * 1e4) return null;
  return {n: grupos.reduce((s, g) => s + g.n, 0), grupos, As, texto: grupos.map((g) => `${g.n}Ø${g.barra}`).join(" + "), modulos: a.n};
}

// Acero que pidió el ingeniero (o el que pide la carga axial) para una columna: la varilla más delgada con que entra en
// una fila, a 12 cm o más entre ejes, en número par. Nunca menos que `base` (el mínimo de la norma o el del despacho).
export function conAceroPedido(c, base) {
  const As = Number(c?.aceroPedido), areaBase = base?.As ?? (base?.n ?? 0) * CM2['5/8"'];
  if (!(As > 0) || As <= areaBase + 0.01 || c.clase === "placa" || !(c.b > 0 && c.h > 0)) return base;
  const perimetro = 2 * (c.b + c.h - 0.16), caben = Math.max(4, 2 * Math.floor(perimetro / 0.12 / 2)); // 0.16: recubrimiento, estribo y media varilla por lado
  for (const barra of ['5/8"', '3/4"', '1"']) {
    const n = Math.max(4, 2 * Math.ceil(As / CM2[barra] / 2 - 1e-9));
    if (n <= caben) return {n, grupos: [{n, barra}], As: n * CM2[barra], texto: `${n}Ø${barra}`, cuantia: Math.round((n * CM2[barra]) / (c.b * c.h * 100) * 10) / 10, pedido: As};
  }
  return base; // no entra: la columna se agranda; la verificación sigue diciendo que no cumple
}
