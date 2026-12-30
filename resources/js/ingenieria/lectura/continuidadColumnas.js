// Las columnas y placas de los pisos de arriba siguen a las de la planta base: mismo nombre si es la
// misma sección y, donde el lector tomó un pedazo de muro por columna, la columna de abajo.
//
// Edificio de 9 niveles: en el 2° a 8° piso el cruce 1/A se leía 0.57x0.13 (el tabique dibujado sobre la
// columna) y salía como «PL3» en unas láminas y «PL2» en otras, fuera del cuadro de placas.

// Más delgado que esto no es columna ni placa del edificio: es un muro de albañilería (ladrillo de
// 0.13 m en soga). Criterio de lectura; solo se usa si la planta base tiene una columna en ese cruce.
const ESPESOR_DE_MURO = 0.15;

const lados = (c) => [Math.min(c.b, c.h), Math.max(c.b, c.h)];
const mismaSeccion = (p, q) => {
  const [a0, a1] = lados(p), [b0, b1] = lados(q);
  return (p.forma ?? "") === (q.forma ?? "") && Math.abs(a0 - b0) <= 0.05 && Math.abs(a1 - b1) <= 0.05 && Math.abs((p.area ?? 0) - (q.area ?? 0)) <= 0.03;
};

// base: columnas de la planta que arma el cuadro; piso: las de un nivel de arriba. Devuelve
// {columnas, corregidas: [ejes]}; no cambia las listas que recibe.
export function continuarColumnas(base = [], piso = []) {
  piso = conNudoDeAbajo(base, piso);
  const libres = new Set(base), corregidas = [];
  // Posición respecto del cruce de ejes: cada planta está en otro lugar de la hoja.
  const lejos = (p, q) => (p.nodo && q.nodo ? Math.hypot(p.x - p.nodo.x - (q.x - q.nodo.x), p.y - p.nodo.y - (q.y - q.nodo.y)) : 0);
  const pareja = (c, sirve) => {
    const b = [...libres].filter((x) => x.eje === c.eje && sirve(x)).sort((p, q) => lejos(p, c) - lejos(q, c))[0] ?? null;
    if (b) libres.delete(b);
    return b;
  };
  const de = new Map();
  for (const c of piso) { const b = pareja(c, (x) => mismaSeccion(x, c)); if (b) de.set(c, b); }
  const columnas = piso.map((c) => {
    if (de.has(c)) return {...c, tipo: de.get(c).tipo};
    if (lados(c)[0] >= ESPESOR_DE_MURO || !c.nodo) return c;
    const b = pareja(c, (x) => x.nodo && lados(x)[0] >= ESPESOR_DE_MURO && x.contorno?.length);
    if (!b) return c;
    corregidas.push(c.eje);
    de.set(c, b);
    const dx = c.nodo.x - b.nodo.x, dy = c.nodo.y - b.nodo.y;
    return {...b, ...(c.id ? {id: c.id} : {}), nodo: c.nodo, x: b.x + dx, y: b.y + dy, contorno: b.contorno.map((p) => ({x: p.x + dx, y: p.y + dy}))};
  });
  // Lo que es propio de este piso conserva su sección, con un nombre que la planta base no use.
  const usados = new Set(base.map((x) => x.tipo)), nombres = new Map();
  for (const [i, c] of piso.entries()) {
    if (de.has(c) || !c.tipo) continue;
    const igual = base.find((x) => mismaSeccion(x, c));
    if (!nombres.has(c.tipo)) {
      let n = igual?.tipo ?? c.tipo;
      if (!igual && usados.has(n)) { const pre = c.tipo.replace(/\d+$/, ""); let k = 1; while (usados.has(`${pre}${k}`)) k++; n = `${pre}${k}`; }
      usados.add(n);
      nombres.set(c.tipo, n);
    }
    columnas[i] = {...c, tipo: nombres.get(c.tipo)};
  }
  return {columnas, corregidas};
}

// Columna fuera de cruce en alguna de las dos plantas (la de arriba no dibuja el eje 14A, o la prima salió distinta):
// se reconoce por su sitio y toma el nudo y el nombre de la de abajo. El corrimiento entre plantas sale de los cruces
// que comparten; sin al menos dos que coincidan no se toca nada.
function conNudoDeAbajo(base, piso) {
  if (![...base, ...piso].some((c) => c.fueraDeCruce)) return piso;
  const pares = piso.filter((c) => c.nodo && !c.fueraDeCruce).flatMap((c) => base.filter((b) => b.nodo && !b.fueraDeCruce && b.eje === c.eje).slice(0, 1).map((b) => ({x: c.nodo.x - b.nodo.x, y: c.nodo.y - b.nodo.y})));
  if (pares.length < 2) return piso;
  const medio = (k) => pares.map((p) => p[k]).sort((a, b) => a - b)[pares.length >> 1], d = {x: medio("x"), y: medio("y")};
  if (pares.filter((p) => Math.hypot(p.x - d.x, p.y - d.y) < 0.1).length < 2) return piso;
  return piso.map((c) => {
    const b = base.filter((b) => b.nodo && (b.fueraDeCruce || c.fueraDeCruce)).map((b) => ({b, l: Math.hypot(c.x - b.x - d.x, c.y - b.y - d.y)})).sort((p, q) => p.l - q.l)[0];
    if (!b || b.l > 0.3 || b.b.eje === c.eje) return c;
    const {fueraDeCruce, ...resto} = c;
    return {...resto, eje: b.b.eje, nodo: {x: b.b.nodo.x + d.x, y: b.b.nodo.y + d.y}, ...(b.b.fueraDeCruce ? {fueraDeCruce: true} : {})};
  });
}
