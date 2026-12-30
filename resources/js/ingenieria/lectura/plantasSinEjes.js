// Plantas del mismo edificio dibujadas sin ejes en otra parte de la hoja: se ponen sobre la planta usada por lo que
// tienen en común, sus columnas y placas. Sirve cuando la planta con ejes (de tabiquería, de losa) no dibuja algo que la
// de arquitectura sí, como la escalera.
//
// Regla: el corrimiento que hace coincidir más columnas en medida (±5 cm) y posición (±5 cm). Vale si coinciden al menos
// 5 y el 60 % de las columnas, y si ningún otro corrimiento llega a la mitad de esas: con una grilla repetida, correrse
// un eje también calza varias, y entonces no se sabe cuál es. Metros en la entrada y la salida.

const CASILLA = 0.05, MEDIDA = 0.05, MINIMAS = 5, PARTE = 0.6, SEGUNDO = 0.55, ALCANCE = 1.2;

// Contornos cerrados del tamaño de una columna o placa: [{x, y, b, h}].
export function contornosDeColumna(items, k = 1) {
  const r = [];
  for (const it of items) {
    if (it.tipo !== "poli" || it.puntos.length < 4) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of it.puntos) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    const b = (x1 - x0) / k, h = (y1 - y0) / k;
    if (Math.min(b, h) >= 0.15 && Math.max(b, h) <= 8) r.push({x: (x0 + x1) / 2 / k, y: (y0 + y1) / 2 / k, b, h});
  }
  return r;
}

// Corrimiento {dx, dy, coinciden, de} que lleva la planta usada a la que rodea al punto p, o null si no es seguro.
export function corrimientoAlrededor(p, columnas, contornos) {
  if (columnas.length < MINIMAS) return null;
  const xs = columnas.map((c) => c.x), ys = columnas.map((c) => c.y), w = (Math.max(...xs) - Math.min(...xs)) * ALCANCE + 2, h = (Math.max(...ys) - Math.min(...ys)) * ALCANCE + 2;
  const votos = new Map();
  for (const q of contornos) {
    if (Math.abs(q.x - p.x) > w || Math.abs(q.y - p.y) > h) continue;
    columnas.forEach((c, i) => {
      if (Math.abs(q.b - c.b) > MEDIDA || Math.abs(q.h - c.h) > MEDIDA) return;
      const dx = q.x - c.x, dy = q.y - c.y, clave = `${Math.round(dx / CASILLA)},${Math.round(dy / CASILLA)}`;
      (votos.get(clave) ?? votos.set(clave, new Map()).get(clave)).set(i, [dx, dy]);
    });
  }
  // La casilla y sus ocho vecinas: un corrimiento justo en el borde no se parte en dos.
  const suma = [...votos.keys()].map((clave) => {
    const [a, b] = clave.split(",").map(Number), m = new Map();
    for (const i of [0, -1, 1]) for (const j of [0, -1, 1]) for (const [c, d] of votos.get(`${a + i},${b + j}`) ?? []) if (!m.has(c)) m.set(c, d);
    return {a, b, m};
  }).sort((x, y) => y.m.size - x.m.size);
  const mejor = suma[0];
  if (!mejor || mejor.m.size < Math.max(MINIMAS, PARTE * columnas.length)) return null;
  const otro = suma.find((s) => Math.abs(s.a - mejor.a) > 2 || Math.abs(s.b - mejor.b) > 2);
  if (otro && otro.m.size > SEGUNDO * mejor.m.size) return null;
  const medio = (i) => { const l = [...mejor.m.values()].map((d) => d[i]).sort((x, y) => x - y); return l[l.length >> 1]; };
  return {dx: medio(0), dy: medio(1), coinciden: mejor.m.size, de: columnas.length};
}

// Escalera de las plantas hermanas. filas: las de numerosDePeldano en todo el dibujo; dentro(p): ¿cae en la planta usada?
// Entre varias plantas manda la que más se repite (el piso típico) y, a igual cuenta, la de más tramos.
// Devuelve {dx, dy, coinciden, de, filas (en su sitio de la planta usada), veces} o null.
export function escaleraDePlantaHermana({filas, columnas, contornos, dentro}) {
  const plantas = [];
  for (const f of filas) {
    const c = corrimientoAlrededor(f.puntos[0], columnas, contornos);
    if (!c) continue;
    const puntos = f.puntos.map((p) => ({...p, x: p.x - c.dx, y: p.y - c.dy}));
    if (!puntos.every(dentro)) continue;
    let planta = plantas.find((p) => Math.hypot(p.dx - c.dx, p.dy - c.dy) < 0.3);
    if (!planta) plantas.push(planta = {...c, filas: []});
    planta.filas.push({...f, puntos});
  }
  if (!plantas.length) return null;
  const firma = (p) => p.filas.map((f) => `${f.desde}-${f.hasta}`).sort().join();
  const veces = (p) => plantas.filter((o) => firma(o) === firma(p)).length;
  const mejor = [...plantas].sort((a, b) => veces(b) - veces(a) || b.filas.length - a.filas.length || b.coinciden - a.coinciden)[0];
  return {...mejor, veces: veces(mejor)};
}
