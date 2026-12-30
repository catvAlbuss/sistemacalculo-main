// Parasoles verticales de concreto de una fachada (elemento «C-Z» de los planos firmados de ILO 1, 7 y 8):
// láminas de 1.07x0.17 m, casi siempre inclinadas, repetidas a paso parejo por fuera de los ejes. No son
// columnas ni placas del pórtico (no están en un cruce), pero son concreto armado con su propio cimiento:
// sin leerlos faltaban en la planta, en el cuadro y en el metrado.
//
// Se reconocen por su forma, no por la capa ni por el texto: un rectángulo delgado (el concreto) dentro de
// otro igual 1 a 4 cm mayor (su acabado), con al menos 4 gemelos paralelos y en fila. Los parasoles de
// aluminio (VINCHOS) se dibujan sin ese doble contorno y no entran.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function rectangulo(it, k) {
  if (it.tipo !== "poli") return null;
  let p = it.puntos;
  if (p.length === 5 && dist(p[0], p[4]) < 0.002 * k) p = p.slice(0, 4);
  if (p.length !== 4) return null;
  const l = [0, 1, 2, 3].map((i) => dist(p[i], p[(i + 1) % 4]) / k);
  // El primero y el último de la fila se cortan contra el muro o la losa: sus puntas van en chaflán.
  const recto = Math.abs(l[0] - l[2]) <= 0.01 && Math.abs(l[1] - l[3]) <= 0.01 && Math.abs(dist(p[0], p[2]) - dist(p[1], p[3])) <= 0.01 * k;
  if (!recto && Math.min(Math.abs(l[0] - l[2]), Math.abs(l[1] - l[3])) > 0.3) return null;
  let a2 = 0; for (let i = 0; i < 4; i++) { const u = p[i], w = p[(i + 1) % 4]; a2 += (u.x - p[0].x) * (w.y - p[0].y) - (w.x - p[0].x) * (u.y - p[0].y); }
  const largo = recto ? Math.max(l[0], l[1]) : Math.max(l[0] + l[2], l[1] + l[3]) / 2, espesor = recto ? Math.min(l[0], l[1]) : Math.abs(a2) / 2 / k / k / largo;
  if (largo < 0.6 || largo > 1.8 || espesor < 0.1 || espesor > 0.27 || largo < 3.5 * espesor) return null;
  const i = l[0] + l[2] >= l[1] + l[3] ? 0 : 1, a = p[i], b = p[i + 1];
  let ang = Math.atan2(b.y - a.y, b.x - a.x) % Math.PI; if (ang < 0) ang += Math.PI;
  return {x: (p[0].x + p[2].x) / 2 / k, y: (p[0].y + p[2].y) / 2 / k, largo, espesor, ang, recto, contorno: p.map((q) => ({x: q.x / k, y: q.y / k}))};
}
const paralelos = (a, b) => { const d = Math.abs(a - b); return Math.min(d, Math.PI - d) < 0.03; };

const leidos = new WeakMap();
function nucleos(items, k) {
  const previo = leidos.get(items);
  if (previo?.n === items.length && previo.k === k) return previo.lista;
  const rs = items.map((it) => rectangulo(it, k)).filter(Boolean), celdas = new Map(), clave = (x, y) => `${Math.floor(x)}|${Math.floor(y)}`;
  for (const r of rs) { const c = clave(r.x, r.y); if (!celdas.has(c)) celdas.set(c, []); celdas.get(c).push(r); }
  const cerca = (r) => { const s = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) s.push(...celdas.get(clave(r.x + i, r.y + j)) ?? []); return s; };
  const lista = [];
  for (const r of rs) {
    const acabado = cerca(r).some((o) => o !== r && Math.hypot(o.x - r.x, o.y - r.y) < (r.recto && o.recto ? 0.02 : 0.1) && paralelos(o.ang, r.ang)
      && o.largo - r.largo >= 0.01 && o.largo - r.largo <= 0.081 && o.espesor - r.espesor >= 0.01 && o.espesor - r.espesor <= 0.081);
    if (acabado && !lista.some((o) => Math.hypot(o.x - r.x, o.y - r.y) < 0.05)) lista.push(r);
  }
  leidos.set(items, {n: items.length, k, lista});
  return lista;
}

/** Parasoles de concreto de una planta: [{x, y, b (largo), h (espesor), area, perimetro, contorno}] en metros. */
export function parasolesEnVista(items, vista, k = 1, columnas = []) {
  const m = 3, c = {x0: vista.caja.x0 / k - m, x1: vista.caja.x1 / k + m, y0: vista.caja.y0 / k - m, y1: vista.caja.y1 / k + m};
  const lista = nucleos(items, k).filter((r) => r.x > c.x0 && r.x < c.x1 && r.y > c.y0 && r.y < c.y1
    && !columnas.some((q) => Math.abs(q.x - r.x) < q.b / 2 + 0.02 && Math.abs(q.y - r.y) < q.h / 2 + 0.02));
  // En fila: al menos 4 paralelos de la misma medida (los de las puntas pueden ser más largos) sobre una
  // recta, a no más de 2.5 m uno del otro, y 3 o más enteros.
  const gemelos = (a, b) => Math.abs(a.espesor - b.espesor) < 0.025 && Math.abs(a.largo - b.largo) < (a.recto && b.recto ? 0.03 : 0.2) && paralelos(a.ang, b.ang);
  const enFila = (r) => lista.some((o) => {
    const d = Math.hypot(o.x - r.x, o.y - r.y);
    if (o === r || !gemelos(o, r) || d > 2.5) return false;
    const u = {x: (o.x - r.x) / d, y: (o.y - r.y) / d};
    const fila = lista.filter((q) => gemelos(q, r) && Math.abs((q.x - r.x) * -u.y + (q.y - r.y) * u.x) < 0.15);
    return fila.length >= 4 && fila.filter((q) => q.recto).length >= 3;
  });
  return lista.filter(enFila).map((r) => {
    const b = Math.round(r.largo * 100) / 100, h = Math.round(r.espesor * 100) / 100;
    return {x: r.x, y: r.y, b, h, area: Math.round(b * h * 1000) / 1000, perimetro: Math.round(2 * (b + h) * 100) / 100, contorno: r.contorno};
  });
}
