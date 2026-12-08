// Detalles estándar del despacho: los que el ingeniero repite iguales en todos sus módulos y que
// llenan la lámina alrededor de las plantas (nudo viga-columna, ubicación y longitud de empalmes,
// estribos, recubrimientos viga-losa, encuentros en planta, isométrico del aligerado, leyenda).
// No dependen del proyecto: se copian de su biblioteca (scripts/agente/extraer-biblioteca.mjs, tipo
// "estandar", publicada sin datos del cliente) y solo se reescribe el espesor del aligerado.
//
// Cada pieza viene en coordenadas locales; × parametros.factor da unidades de lámina
// (1 = 1 m a 1/50), el tamaño con el que el ingeniero la dibujó en su lámina.

import {anchoTexto} from "./rotulo.js";
import {renglonesMtext, enRenglones, cajaTexto, seEncima} from "./cajasTexto.js";

const r4 = (v) => Math.round(v * 10000) / 10000;

// Letra mínima con la que la plantilla pone los textos en la lámina (laminasPlantilla.letraMinima:
// 1.1 mm impresos en el marco del despacho de 41 m de dibujo). Las notas de estos detalles son más
// chicas (0.6 mm impresos en el original) y en la lámina crecen hasta ese alto: se ordenan medidas
// con la letra con que van a quedar, si no se vuelven a encimar al colocarlas.
export const LETRA_FINAL = (1.1 * 41) / 841;

// Caja aproximada de un texto según su punto de inserción (1 arriba-izq … 9 abajo-der), con sus
// renglones (\P) medidos como la revisión de encimados (cajasTexto.js), a la letra final.
function cajaDeTexto(p, letra = 0) {
  const hl = Math.max(p.h, letra);
  const lineas = renglonesMtext(p.value, hl, 0);
  const w = Math.max(...lineas.map((l) => l.w), anchoTexto(" ", hl)), h = hl * (1 + (lineas.length - 1) * 1.667);
  const a = Number.isInteger(p.ancla) ? p.ancla : 5;
  const col = (a - 1) % 3, fila = Math.floor((a - 1) / 3);
  const x0 = p.at[0] - (col * w) / 2, y1 = p.at[1] + (fila * h) / 2;
  // Margen de la revisión (seEncima): acentos arriba y colas abajo, un cuarto de letra.
  return {x0, x1: x0 + w, y0: y1 - h - 0.25 * hl, y1: y1 + 0.25 * hl, h: hl};
}
// Caja de un texto a 90° (los rótulos de columna, a lo largo de ella): obstáculo para las notas.
function cajaGirada(p, letra = 0) {
  const c = cajaDeTexto({...p, rot: 0}, letra), [x, y] = p.at;
  const pts = [[c.x0, c.y0], [c.x1, c.y1]].map(([px, py]) => [x - (py - y), y + (px - x)]);
  return {x0: Math.min(pts[0][0], pts[1][0]), x1: Math.max(pts[0][0], pts[1][0]), y0: Math.min(pts[0][1], pts[1][1]), y1: Math.max(pts[0][1], pts[1][1]), h: c.h};
}
const chocan = (a, b, m = 0) => a.x0 < b.x1 + m && b.x0 < a.x1 + m && a.y0 < b.y1 + m && b.y0 < a.y1 + m;

// En el DWG del ingeniero las notas largas son MTEXT con ancho de párrafo (saltan de línea); la
// biblioteca guarda solo el texto y copiadas quedaban en un renglón que pisaba la nota vecina (el
// detalle de tabiquería repite las notas y los rótulos de muro en cada paño, entre los rótulos de
// columna: 8 pares encimados en una lámina). Cada nota que choca se parte en los renglones que
// menos chocan (hasta 6, como la tenía el ingeniero) y, si aún choca, se corre al lado libre o sube.
function separarNotas(prim, letra = LETRA_FINAL) {
  const textos = prim.filter((p) => p.type === "text");
  const caja = (p) => (Math.abs((p.rot ?? 0) - 90) < 1 || Math.abs((p.rot ?? 0) - 270) < 1 ? cajaGirada(p, letra) : p.rot ? null : cajaDeTexto(p, letra));
  const choques = (t) => { const c = caja(t); return textos.reduce((n, o) => n + (o !== t && caja(o) && chocan(c, caja(o), 0.15 * c.h) ? 1 : 0), 0); };
  const horizontales = textos.filter((p) => !p.rot);
  for (const t of [...horizontales].sort((a, b) => b.value.length - a.value.length)) {
    if (/\\P/.test(t.value) || t.value.split(/\s+/).length < 3 || !choques(t)) continue;
    const original = t.value;
    let mejor = {v: original, k: choques(t)};
    for (let n = 2; n <= 6 && mejor.k; n++) {
      t.value = enRenglones(original, n);
      const k = choques(t);
      if (k < mejor.k) mejor = {v: t.value, k};
    }
    t.value = mejor.v;
  }
  // Lo que sigue chocando: al costado (de a media letra, hasta 3 letras) o hacia arriba (de a 0.6).
  for (const t of [...horizontales].sort((a, b) => a.at[1] - b.at[1])) {
    if (!choques(t)) continue;
    const [x, y] = t.at, hl = Math.max(t.h, letra);
    const pruebas = [];
    for (let i = 1; i <= 12; i++) pruebas.push([-i * 0.5 * hl, 0], [i * 0.5 * hl, 0], [0, i * 0.6 * hl]);
    pruebas.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (const [dx, dy] of pruebas) {
      t.at = [r4(x + dx), r4(y + dy)];
      if (!choques(t)) break;
    }
    if (choques(t)) t.at = [x, y];
  }
  return prim;
}

// Familia de lámina donde va cada detalle (la del ingeniero): los de columna con la cimentación
// (allí va el cuadro de columnas), los de losa con el aligerado.
export const FAMILIA_ESTANDAR = {
  refuerzo: "cimentacion", empalmes: "cimentacion", estribos: "cimentacion", encuentros: "cimentacion",
  leyenda: "cimiento", isometrico: "losa", recubrimientos: "losa", canaleta: "portico",
  aligerado: "losa", ladrillo: "portico",
  // Albañilería: el dintel y el refuerzo de tabiques van con los pórticos (donde se ven los muros);
  // la interacción columneta-losa, con el aligerado (donde nace la columneta).
  dintel: "portico", tabiqueria: "portico", columneta_losa: "losa", ladrillo_unidad: "portico", pandereta: "portico",
};
// Orden de prioridad: lo que más aporta primero (si no cabe todo, quedan los primeros).
const ORDEN = ["aligerado", "ladrillo", "ladrillo_unidad", "dintel", "pandereta", "columneta_losa", "tabiqueria", "refuerzo", "empalmes", "isometrico", "estribos", "recubrimientos", "encuentros", "canaleta", "leyenda"];

const tamano = (p) => {
  const c = p.parametros?.caja, f = p.parametros?.factor;
  return c && f > 0 ? {w: (c.x1 - c.x0) * f, h: (c.y1 - c.y0) * f} : null;
};

// Una pieza por detalle: la versión que más se repite (mismo tamaño en la lámina, al decímetro)
// y, entre ellas, la más completa. Fuera las que no entran en un cuarto de lámina.
// Tamaño máximo por detalle (unidades de lámina): la canaleta es un corte chico; una "canaleta"
// del tamaño de un pórtico es el pórtico donde va anotada.
const MAXIMO = {canaleta: {w: 4, h: 4}, dintel: {w: 5, h: 6}, columneta_losa: {w: 8, h: 6}, tabiqueria: {w: 14, h: 7}, ladrillo_unidad: {w: 14, h: 7}, pandereta: {w: 14, h: 7}};
export function elegirEstandar(piezas, {maxW = 14, maxH = 12} = {}) {
  const porClave = new Map();
  for (const p of piezas ?? []) {
    const clave = p.parametros?.clave, t = tamano(p), m = MAXIMO[clave] ?? {w: maxW, h: maxH};
    if (!clave || !t || t.w > m.w || t.h > m.h || !(p.entidades?.length >= 8)) continue;
    (porClave.get(clave) ?? porClave.set(clave, []).get(clave)).push({p, t, firma: `${Math.round(t.w * 10)}x${Math.round(t.h * 10)}`});
  }
  const elegidas = [];
  for (const clave of ORDEN) {
    const ps = porClave.get(clave);
    if (!ps?.length) continue;
    const veces = new Map();
    for (const x of ps) veces.set(x.firma, (veces.get(x.firma) ?? 0) + 1);
    ps.sort((a, b) => veces.get(b.firma) - veces.get(a.firma) || b.p.entidades.length - a.p.entidades.length);
    elegidas.push({clave, pieza: ps[0].p, candidatas: ps.map((x) => x.p)});
  }
  return elegidas;
}

// Texto del detalle con los datos de este proyecto (espesor del aligerado: "H=0.20").
function reescribir(texto, {espesor} = {}) {
  let t = String(texto ?? "");
  if (espesor > 0) t = t.replace(/\b([Hh]\s*=\s*)0[.,]\d{2}\b/g, (_, a) => `${a}${Number(espesor).toFixed(2)}`);
  return t;
}

// Pieza → contenido de lámina {titulo, primitivas, marco} en unidades de lámina.
export function contenidoEstandar(pieza, datos = {}, {letra = LETRA_FINAL} = {}) {
  const f = pieza.parametros?.factor ?? 1, c = pieza.parametros?.caja;
  if (!c) return null;
  const T = (q) => [r4((q.x - c.x0) * f), r4((q.y - c.y0) * f)];
  // Vértices del dibujo: una letra suelta lejos de todo (> 6 alturas) es un resto de la lámina
  // de origen, no del detalle.
  const vertices = (pieza.entidades ?? []).flatMap((e) => e.puntos ?? (e.tipo === "circulo" && e.centro ? [e.centro] : []));
  const suelto = (e) => String(e.texto).trim().length <= 2 && vertices.length
    && Math.min(...vertices.map((q) => Math.hypot(q.x - e.centro.x, q.y - e.centro.y))) > 6 * (e.alto ?? 0.1);
  const prim = [];
  for (const e of pieza.entidades ?? []) {
    const base = {layer: e.capa ?? "0", ...(Number.isInteger(e.color) ? {color: e.color} : {})};
    if (e.tipo === "texto") {
      const value = reescribir(e.texto, datos);
      if (!value.trim() || !e.centro || suelto(e)) continue;
      prim.push({type: "text", ...base, at: T(e.centro), value, h: r4((e.alto ?? 0.1) * f), rot: e.rot ?? e.rotacion ?? 0, ...(Number.isInteger(e.ancla) ? {ancla: e.ancla} : {})});
    } else if (e.tipo === "achurado" && e.puntos?.length >= 3) {
      // Concreto, relleno, ladrillo… como los dibujó el ingeniero (patrón y escala del suyo).
      prim.push({type: "hatch", ...base, points: e.puntos.map(T), ...(e.solido ? {solido: true} : {patron: e.patron ?? "ANSI31", escala: r4(((e.escalaMil ?? 1000) / 1000) * f), angulo: e.angulo ?? 0})});
    } else if (e.tipo === "circulo" && e.centro) {
      prim.push({type: "circle", ...base, c: T(e.centro), r: r4(e.radio * f)});
    } else if ((e.tipo === "linea" || e.tipo === "poli") && e.puntos?.length >= 2) {
      const pts = e.puntos.map(T);
      if (e.tipo === "linea" && pts.length === 2) prim.push({type: "line", ...base, a: pts[0], b: pts[1]});
      else prim.push({type: "pline", ...base, points: pts, closed: Boolean(e.cerrada)});
    }
  }
  if (!prim.length) return null;
  // La escala más chica (1/50, 1/40, 1/35, 1/30, 1/25) con la que, a la letra final, ningún texto
  // pisa a otro: el ingeniero dibuja estas notas a 0.6 mm y en la lámina van a 1.1 mm. Si a ninguna
  // queda limpio, el detalle no va (regla del despacho: cero textos encimados en lo que se entrega).
  const marco = {x0: 0, y0: 0, x1: r4((c.x1 - c.x0) * f), y1: r4((c.y1 - c.y0) * f)};
  for (const s of ESCALAS_LEGIBLES) {
    const intento = prim.map((p) => (p.type === "text" ? {...p} : p));
    dentroDelDibujo(intento, letra / s);
    separarNotas(intento, letra / s);
    // Los textos salen ya con el alto que tendrán en la lámina: así la caja que reserva la
    // composición es la real (antes crecían al colocarlos, pisaban al detalle vecino y el orden
    // final de rótulos bajaba un título encima de otro dibujo).
    for (const p of intento) if (p.type === "text") p.h = r4(Math.max(p.h, letra / s));
    if (!encimadosDe(intento, letra / s)) return {titulo: pieza.titulo, primitivas: intento, marco, sinEscala: true, estandar: true, nominal: s};
  }
  return null;
}

// Un texto (el título "DETALLE TÍPICO … ESCALA: 1/25") que, medido como la revisión de la lámina,
// se sale del ancho del dibujo se parte en renglones hasta caber: si no, la revisión lo ve tocando al
// detalle vecino y lo corre encima de otro dibujo (módulo 8: el título de tabiquería sobre el de
// recubrimientos). La caja de la composición cuenta los renglones, así que reserva su alto.
function dentroDelDibujo(prim, letra) {
  const geo = prim.filter((p) => p.type !== "text").flatMap((p) => p.points ?? (p.a ? [p.a, p.b] : p.c ? [[p.c[0] - p.r, p.c[1]], [p.c[0] + p.r, p.c[1]]] : []));
  if (!geo.length) return;
  const gx0 = Math.min(...geo.map((q) => q[0])), gx1 = Math.max(...geo.map((q) => q[0])), tol = 0.02 * (gx1 - gx0);
  const sale = (t) => { const c = cajaRevision(t, letra); return c ? Math.max(0, gx0 - tol - c.x0) + Math.max(0, c.x1 - gx1 - tol) : 0; };
  for (const t of prim.filter((p) => p.type === "text" && !p.rot && !/\\P/.test(p.value) && p.value.split(/\s+/).length >= 3)) {
    if (!sale(t)) continue;
    const original = t.value;
    let mejor = {v: original, d: sale(t)};
    for (let n = 2; n <= 4 && mejor.d > 0; n++) { t.value = enRenglones(original, n); const d = sale(t); if (d < mejor.d) mejor = {v: t.value, d}; }
    t.value = mejor.v;
  }
}

const ESCALAS_LEGIBLES = [1, 50 / 40, 50 / 35, 50 / 30, 50 / 25];
// Pares de textos encimados del detalle con la letra final, medidos como la revisión de la lámina
// (cajasTexto.js; los textos sin ancla van centrados, como los dibuja cadExecutor).
const cajaRevision = (p, letra) => cajaTexto({dxfTypeName: "MTEXT", contents: p.value, height: Math.max(p.h, letra),
  location: {x: p.at[0], y: p.at[1]}, attachmentPoint: Number.isInteger(p.ancla) ? p.ancla : 5, rotation: ((p.rot ?? 0) * Math.PI) / 180});
function encimadosDe(prim, letra) {
  const cajas = prim.filter((p) => p.type === "text").map((p) => cajaRevision(p, letra)).filter(Boolean);
  let n = 0;
  for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) if (seEncima(cajas[i], cajas[j])) n++;
  return n;
}

// Lista para la composición: {id, tipo: 'estandar', familia, contenido}; van al hueco libre
// de su lámina (o de otra) y nunca abren una lámina solos.
// conCanaleta: el techo la lleva (dos aguas o "CANALETA" anotada en la arquitectura).
// letra: alto mínimo de letra de la lámina (laminasPlantilla.letraMinima del marco que se usa).
// Si la versión preferida de un detalle no queda legible, se prueba la siguiente.
export function detallesEstandar(piezas, datos = {}, {conLosa = true, conCanaleta = false, letra = LETRA_FINAL} = {}) {
  return elegirEstandar(piezas)
    .filter(({clave}) => (conLosa || FAMILIA_ESTANDAR[clave] !== "losa") && (conCanaleta || clave !== "canaleta"))
    .map(({clave, pieza, candidatas}) => {
      let contenido = null;
      for (const p of candidatas ?? [pieza]) if ((contenido = contenidoEstandar(p, datos, {letra}))) break;
      return {id: `estandar-${clave}`, clave, tipo: "estandar", familia: FAMILIA_ESTANDAR[clave] ?? null, contenido};
    })
    .filter((d) => d.contenido);
}
