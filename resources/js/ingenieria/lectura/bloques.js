// Bloques de un módulo separados por junta sísmica: dos ejes paralelos a unos centímetros, cada uno con
// sus columnas (I/J de ILO 1, 17/18 de ILO 7). Son edificios distintos que el ingeniero dibuja en la
// misma planta: ninguna viga, losa ni viga de cimentación cruza la junta. Puro; trabaja con la lectura
// en metros (leerVista): ejes {nombre, p, q} y columnas {eje: "17/C", nodo}.

const JUNTA = 0.3; // separación máxima entre los dos ejes de una junta (m)

const unitario = (e) => { const x = e.q.x - e.p.x, y = e.q.y - e.p.y, l = Math.hypot(x, y) || 1; return {x: x / l, y: y / l}; };
const ejesDeColumna = (c) => String(c.eje ?? "").split("/");
const enEje = (c, nombre) => ejesDeColumna(c).includes(nombre);

// Pares de ejes que son los bordes de una junta: {a, b, d} (nombres y separación en metros).
export function juntasSismicas({ejes = [], columnas = []} = {}) {
  const juntas = [], validos = ejes.filter((e) => e?.p && e?.q && columnas.some((c) => enEje(c, e.nombre)));
  for (let i = 0; i < validos.length; i++) for (let j = i + 1; j < validos.length; j++) {
    const a = validos[i], b = validos[j], u = unitario(a), v = unitario(b);
    if (Math.abs(u.x * v.y - u.y * v.x) > 0.02) continue;
    const d = Math.abs((b.p.x - a.p.x) * -u.y + (b.p.y - a.p.y) * u.x);
    if (d > 0.01 && d < JUNTA) juntas.push({a: a.nombre, b: b.nombre, d: Math.round(d * 100) / 100});
  }
  return juntas;
}

// Número de bloque de cada columna (0, 1…): se unen las columnas seguidas de un mismo eje, salvo las que
// están una a cada lado de una junta. Sin junta todo es un solo bloque, aunque haya columnas sueltas.
export function bloquesDeColumnas({ejes = [], columnas = []} = {}) {
  const juntas = juntasSismicas({ejes, columnas});
  if (!juntas.length) return columnas.map(() => 0);
  const padre = columnas.map((_, i) => i);
  const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  const separadas = (p, q) => juntas.some(({a, b}) => (enEje(p, a) && enEje(q, b)) || (enEje(p, b) && enEje(q, a)));
  const pos = (c) => c.nodo ?? c;
  for (const e of ejes) {
    if (!e?.p || !e?.q) continue;
    const u = unitario(e), t = (i) => (pos(columnas[i]).x - e.p.x) * u.x + (pos(columnas[i]).y - e.p.y) * u.y;
    const lista = columnas.map((_, i) => i).filter((i) => enEje(columnas[i], e.nombre)).sort((i, j) => t(i) - t(j));
    for (let n = 1; n < lista.length; n++) if (!separadas(columnas[lista[n - 1]], columnas[lista[n]])) padre[raiz(lista[n])] = raiz(lista[n - 1]);
  }
  // El bloque 0 es el de más columnas; a igual cantidad, el primero que se leyó.
  const grupos = new Map();
  columnas.forEach((_, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]));
  const orden = [...grupos.values()].sort((a, b) => b.length - a.length || a[0] - b[0]);
  const bloque = new Array(columnas.length);
  orden.forEach((g, n) => g.forEach((i) => { bloque[i] = n; }));
  return bloque;
}

export const numeroDeBloques = (columnas = []) => columnas.reduce((n, c) => Math.max(n, (c.bloque ?? 0) + 1), columnas.length ? 1 : 0);

// La lectura partida por bloques, cada una con sus columnas y los ejes que las tienen. Con un solo
// bloque devuelve la misma lectura.
export function lecturasPorBloque(lectura) {
  const n = numeroDeBloques(lectura?.columnas);
  if (n < 2) return [lectura];
  return Array.from({length: n}, (_, b) => {
    const columnas = lectura.columnas.filter((c) => (c.bloque ?? 0) === b);
    return {...lectura, columnas, ejes: (lectura.ejes ?? []).filter((e) => columnas.some((c) => enEje(c, e.nombre)))};
  });
}
