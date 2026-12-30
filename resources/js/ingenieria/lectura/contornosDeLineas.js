// Columnas y placas dibujadas con líneas sueltas (o con una polilínea explotada): se buscan los
// contornos cerrados que forman sus lados, para que el lector las vea igual que una polilínea
// cerrada. Los planos del despacho traen polilíneas; los de otros arquitectos, muchas veces no.
//
// Por capa: los extremos a menos de 4 mm son el mismo vértice, se descartan los cabos sueltos y se
// recorre cada cara del dibujo (siempre el giro más cerrado), así un muro que llega a la esquina de la
// columna no impide ver la columna.

const LUZ = 0.004;      // m: dos extremos más cerca que esto son la misma esquina
const MAX_LADOS = 24;   // una sección en L, T o U tiene 6 u 8; partida por los muros, algunos más

// items → polilíneas cerradas [{tipo: "poli", capa, puntos, cerrada, deLineas}] de hasta largoMax metros.
export function contornosDeLineas(items, k = 1, {largoMax = 3.5, omitir = null} = {}) {
  const porCapa = new Map(), max = largoMax * k, min = LUZ * k;
  for (const it of items) {
    if ((it.tipo !== "linea" && (it.tipo !== "poli" || it.cerrada)) || omitir?.test(it.capa)) continue;
    const p = it.puntos;
    // Una polilínea abierta ya cerrada "a mano" la reconoce el lector: no se repite.
    if (p.length > 3 && Math.hypot(p[0].x - p.at(-1).x, p[0].y - p.at(-1).y) < 0.005 * k) continue;
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      if (l <= min || l > max) continue;
      const lista = porCapa.get(it.capa); if (lista) lista.push([p[i - 1], p[i]]); else porCapa.set(it.capa, [[p[i - 1], p[i]]]);
    }
  }
  const salida = [];
  for (const [capa, tramos] of porCapa) if (tramos.length >= 3) for (const puntos of caras(tramos, min, max)) salida.push({tipo: "poli", capa, puntos, cerrada: true, deLineas: true});
  return salida;
}

function caras(tramos, luz, max) {
  const nodos = [], celdas = new Map(), vecinos = [];
  const nodo = (p) => {
    const cx = Math.round(p.x / luz), cy = Math.round(p.y / luz);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const n = celdas.get(`${cx + i},${cy + j}`);
      if (n !== undefined && Math.hypot(nodos[n].x - p.x, nodos[n].y - p.y) <= luz) return n;
    }
    nodos.push(p); vecinos.push(new Set()); celdas.set(`${cx},${cy}`, nodos.length - 1);
    return nodos.length - 1;
  };
  for (const [p, q] of tramos) { const a = nodo(p), b = nodo(q); if (a !== b) { vecinos[a].add(b); vecinos[b].add(a); } }
  // Cabos sueltos (achurado, líneas que no cierran nada): fuera.
  const pila = vecinos.map((v, i) => i).filter((i) => vecinos[i].size === 1);
  while (pila.length) {
    const i = pila.pop(); if (vecinos[i].size !== 1) continue;
    const [j] = vecinos[i]; vecinos[i].clear(); vecinos[j].delete(i); if (vecinos[j].size === 1) pila.push(j);
  }
  const angulo = (a, b) => Math.atan2(nodos[b].y - nodos[a].y, nodos[b].x - nodos[a].x);
  const orden = vecinos.map((v, i) => [...v].sort((a, b) => angulo(i, a) - angulo(i, b)));
  const vistos = new Set(), salida = [];
  for (let a = 0; a < nodos.length; a++) for (const b of orden[a]) {
    if (vistos.has(`${a}>${b}`)) continue;
    const cara = []; let u = a, v = b, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cierra = false;
    // Cara a la izquierda del recorrido: en cada vértice se sale por el tramo anterior al que se llegó.
    for (let n = 0; n <= MAX_LADOS; n++) {
      vistos.add(`${u}>${v}`); cara.push(nodos[u]);
      x0 = Math.min(x0, nodos[u].x); x1 = Math.max(x1, nodos[u].x); y0 = Math.min(y0, nodos[u].y); y1 = Math.max(y1, nodos[u].y);
      if (x1 - x0 > max || y1 - y0 > max) break;
      const o = orden[v], w = o[(o.indexOf(u) - 1 + o.length) % o.length];
      u = v; v = w;
      if (u === a && v === b) { cierra = true; break; }
    }
    if (!cierra || cara.length < 3) continue;
    const doble = cara.reduce((s, p, i) => { const q = cara[(i + 1) % cara.length]; return s + p.x * q.y - q.x * p.y; }, 0);
    if (doble > 0) salida.push(cara); // sentido antihorario: cara interior
  }
  return salida;
}
