// Rejilla de puntos para el lector: "¿qué elementos tienen un extremo cerca de este punto?".
// Buscar el trazo de cada burbuja de eje recorría todas las líneas del plano: en un edificio de
// 340 000 elementos detectar las vistas tardaba 13 s. Con la rejilla solo se miran las celdas
// vecinas. Devuelve candidatos EN EL ORDEN del arreglo (un find o un desempate elige el mismo que
// antes) y puede traer alguno de más: quien llama conserva su comprobación exacta de distancia.

const LADO = 2000; // celdas por lado: un plano típico deja pocas líneas en cada una
const MAX_CELDAS = 40000; // consulta más grande que esto: sale más barato recorrer el arreglo
const indices = new WeakMap(); // arreglo → Map(puntosDe → índice)

function construir(lista, puntosDe) {
  const xs = [], ys = [], quien = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  lista.forEach((it, i) => {
    for (const p of puntosDe(it)) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      xs.push(p.x); ys.push(p.y); quien.push(i);
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
    }
  });
  const celda = Math.max(x1 - x0, y1 - y0, 1e-9) / LADO, celdas = new Map();
  for (let k = 0; k < quien.length; k++) {
    const clave = Math.floor((xs[k] - x0) / celda) * 4096 + Math.floor((ys[k] - y0) / celda);
    const l = celdas.get(clave);
    if (l) l.push(quien[k]); else celdas.set(clave, [quien[k]]);
  }
  return {n: lista.length, x0, y0, celda, celdas};
}

// puntosDe debe ser una función fija (de módulo): es parte de la clave del índice.
export function cercanos(lista, puntosDe, p, radio) {
  let porFuncion = indices.get(lista);
  if (!porFuncion) indices.set(lista, porFuncion = new Map());
  let g = porFuncion.get(puntosDe);
  if (!g || g.n !== lista.length) porFuncion.set(puntosDe, g = construir(lista, puntosDe));
  if (!g.celdas.size) return [];
  const r = radio * 1.000001; // un punto justo en el borde no se pierde por redondeo
  const i0 = Math.max(0, Math.floor((p.x - r - g.x0) / g.celda)), i1 = Math.min(LADO, Math.floor((p.x + r - g.x0) / g.celda));
  const j0 = Math.max(0, Math.floor((p.y - r - g.y0) / g.celda)), j1 = Math.min(LADO, Math.floor((p.y + r - g.y0) / g.celda));
  if (i1 < i0 || j1 < j0) return [];
  if (!((i1 - i0 + 1) * (j1 - j0 + 1) <= MAX_CELDAS)) return lista;
  const vistos = new Set();
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of g.celdas.get(i * 4096 + j) ?? []) vistos.add(k);
  return [...vistos].sort((a, b) => a - b).map((k) => lista[k]);
}

export const puntosDeTrazo = (it) => [it.puntos[0], it.puntos[1]];
export const puntosDeLinea = (it) => (it.tipo === "linea" ? it.puntos : []);
// Extremos de las líneas y de las polilíneas abiertas (un eje puede ser cualquiera de las dos).
export const puntosDeEje = (it) => (it.tipo === "linea" ? it.puntos : it.tipo === "poli" && !it.cerrada && it.puntos.length >= 2 ? [it.puntos[0], it.puntos.at(-1)] : []);
export const puntosPQ = (it) => [it.p, it.q];
export const centroDe = (it) => [it.centro];
