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
  // Lo que sigue chocando: al costado (de a media letra, hasta 3 letras), hacia arriba o hacia
  // abajo (de a 0.6), lo más cerca. Bajar es lo que mantiene el orden de un pie de título: el
  // "SIN ESCALA" pegado bajo el título subía por encima de él y empujaba el título sobre el dibujo.
  for (const t of [...horizontales].sort((a, b) => a.at[1] - b.at[1])) {
    if (!choques(t)) continue;
    const [x, y] = t.at, hl = Math.max(t.h, letra);
    const pruebas = [];
    for (let i = 1; i <= 12; i++) pruebas.push([-i * 0.5 * hl, 0], [i * 0.5 * hl, 0], [0, i * 0.6 * hl], [0, -i * 0.6 * hl]);
    pruebas.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
    for (const [dx, dy] of pruebas) {
      t.at = [r4(x + dx), r4(y + dy)];
      if (!choques(t)) break;
    }
    if (choques(t)) t.at = [x, y];
  }
  return prim;
}

// Familia de lámina donde va cada detalle (la del ingeniero), en orden de preferencia: la primera
// lámina de esas familias que tenga hueco. Medido en sus expedientes (todas las láminas de un módulo
// de vivienda y de un edificio de 9 pisos): el detalle de estribos va con las plantas (cimentación,
// losa); la leyenda de muros y los encuentros en planta, con la tabiquería; los de losa con el
// aligerado; los de albañilería y la canaleta con los pórticos.
export const FAMILIA_ESTANDAR = {
  refuerzo: "cimentacion", empalmes: "cimentacion", estribos: ["cimentacion", "losa", "tabiqueria"],
  encuentros: ["tabiqueria", "portico", "cimentacion"], leyenda: ["tabiqueria", "cimiento", "cimentacion"],
  isometrico: "losa", recubrimientos: "losa", canaleta: "portico",
  aligerado: "losa", ladrillo: "portico",
  // Losa maciza (solo si la planta la lleva): con el aligerado, junto a los de la aligerada.
  isometrico_maciza: "losa", recubrimientos_maciza: "losa",
  // Tablas de ganchos: con los pórticos (donde va el despiece de vigas y columnas).
  ganchos: ["portico", "cimentacion"],
  // Albañilería: el dintel y el refuerzo de tabiques van con los pórticos (donde se ven los muros);
  // la interacción columneta-losa, con el aligerado (donde nace la columneta).
  dintel: "portico", tabiqueria: "portico", columneta_losa: "losa", ladrillo_unidad: "portico", pandereta: "portico",
};
// Familia propia (la primera): un detalle de losa no va en un proyecto sin losa.
const familiaPrincipal = (clave) => [].concat(FAMILIA_ESTANDAR[clave] ?? [])[0] ?? null;
// Tablas generales que el ingeniero repite en TODAS sus láminas (cada una se lee sola en obra):
// ubicación de empalmes, ganchos y encuentros en planta, junto a las longitudes de desarrollo, los
// traslapes y el desencofrado (laminasPlantilla). El número es la prioridad de la copia cuando el
// hueco no alcanza para todas (1 primero). componerPaquete las copia solo donde caben.
export const GENERAL_ESTANDAR = {empalmes: 1, ganchos: 4, encuentros: 6};
// Losa maciza: los detalles que solo van cuando la planta lleva paños macizos.
const DE_MACIZA = new Set(["isometrico_maciza", "recubrimientos_maciza"]);
// Y los que sobran cuando toda la losa es maciza (el ingeniero pidió «losa maciza»).
const DE_ALIGERADA = new Set(["aligerado", "isometrico", "recubrimientos"]);
// Orden de prioridad: lo que más aporta primero (si no cabe todo, quedan los primeros).
const ORDEN = ["aligerado", "ladrillo", "ladrillo_unidad", "dintel", "pandereta", "columneta_losa", "tabiqueria", "refuerzo", "empalmes", "ganchos", "isometrico", "isometrico_maciza", "estribos", "recubrimientos", "recubrimientos_maciza", "encuentros", "canaleta", "leyenda"];
// Pie de un detalle que nombra OTRA tabla que la lámina ya trae aparte: en el bloque de ganchos del
// despacho el pie dice "LONGITUDES DE DESARROLLO PARA BARRAS CORRUGADAS A TRACCIÓN" (el de la tabla
// vecina) y en la lámina quedaban dos tablas con el mismo título. Se cambia por el nombre propio
// del detalle (si lo tiene) o se quita.
const PIE_AJENO = /^(LONGITUDES?\s+DE\s+DESARROLLO|PARA\s+BARRAS\s+CORRUGADAS\b)/i;
const TITULO_PROPIO = {ganchos: "DETALLE DE GANCHOS ESTÁNDAR"};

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

// Texto del detalle con los datos de este proyecto (espesor del aligerado: "H=0.20"; en los de
// losa maciza, el de la maciza si se conoce).
function reescribir(texto, {espesor} = {}) {
  let t = String(texto ?? "");
  // "h=0.20m" también (con la unidad pegada: antes el \b final lo dejaba con el espesor de la biblioteca).
  if (espesor > 0) t = t.replace(/\b([Hh]\s*=\s*)0[.,]\d{2}(?!\d)/g, (_, a) => `${a}${Number(espesor).toFixed(2)}`);
  return t;
}

// Entidades de las burbujas de eje de una pieza: el texto corto, su círculo y las marcas cortas
// que lo cruzan (todo dentro de 1.7 radios del centro).
function burbujasDeEje(entidades) {
  const fuera = new Set();
  const circulos = entidades.filter((e) => e.tipo === "circulo" && e.centro && e.radio > 0);
  for (const t of entidades) {
    if (t.tipo !== "texto" || !t.centro || !/^\s*[A-Z0-9]{1,2}'?\s*$/i.test(String(t.texto ?? ""))) continue;
    const h = t.alto ?? 0;
    const c = circulos.find((o) => Math.hypot(o.centro.x - t.centro.x, o.centro.y - t.centro.y) < o.radio && h >= 0.4 * o.radio && h <= 2 * o.radio);
    if (!c) continue;
    fuera.add(t);
    for (const e of entidades) {
      const pts = e.puntos ?? (e.tipo === "circulo" && e.centro ? [e.centro] : null);
      if (e === t || !pts?.length || e.tipo === "texto" || e.tipo === "achurado") continue;
      if (e.tipo === "circulo" ? Math.hypot(e.centro.x - c.centro.x, e.centro.y - c.centro.y) < 0.05 * c.radio : pts.every((q) => Math.hypot(q.x - c.centro.x, q.y - c.centro.y) < 1.7 * c.radio)) fuera.add(e);
    }
  }
  return fuera;
}

// Título en dos o más textos sueltos, uno por renglón ("DETALLE DE LA UBICACION Y LONGITUD" /
// "DE EMPALMES TRASLAPADOS PARA COLUMNAS", a 1.3 letras uno del otro): la revisión de encimados
// los ve tocarse (mide acentos y colas) y la separación partía y subía el segundo sobre el dibujo.
// Se unen en un solo texto de varios renglones, centrados como los tenía el ingeniero.
function unirRenglones(prim) {
  const horizontales = prim.filter((p) => p.type === "text" && !p.rot && !/\\P/.test(p.value) && p.value.trim().split(/\s+/).length >= 2);
  const centro = (p) => { const w = anchoTexto(p.value, p.h), a = Number.isInteger(p.ancla) ? p.ancla : 5; return p.at[0] + ((1 - ((a - 1) % 3)) * w) / 2; };
  const izquierda = (p) => centro(p) - anchoTexto(p.value, p.h) / 2;
  const base = (p) => { const a = Number.isInteger(p.ancla) ? p.ancla : 5, fila = Math.floor((a - 1) / 3); return p.at[1] - ((2 - fila) * p.h) / 2; };
  const usados = new Set();
  for (const t of [...horizontales].sort((a, b) => base(a) - base(b))) {
    if (usados.has(t)) continue;
    const grupo = [t];
    for (;;) {
      const ultimo = grupo.at(-1);
      const siguiente = horizontales.find((o) => !usados.has(o) && !grupo.includes(o) && Math.abs(o.h - ultimo.h) < 0.05 * ultimo.h
        && base(o) - base(ultimo) > 1.1 * ultimo.h && base(o) - base(ultimo) < 1.9 * ultimo.h
        && (Math.abs(centro(o) - centro(ultimo)) < 0.25 * Math.min(anchoTexto(o.value, o.h), anchoTexto(ultimo.value, ultimo.h)) || Math.abs(izquierda(o) - izquierda(ultimo)) < 0.3 * ultimo.h));
      if (!siguiente) break;
      grupo.push(siguiente);
    }
    if (grupo.length < 2) continue;
    // De arriba abajo; el bloque queda con su renglón de abajo donde estaba: alineado a la izquierda
    // si los renglones lo estaban (ancla abajo-izquierda), si no centrados (abajo-centro).
    const abajo = grupo[0], aIzquierda = grupo.every((g) => Math.abs(izquierda(g) - izquierda(abajo)) < 0.3 * abajo.h);
    const unido = {...abajo, value: [...grupo].reverse().map((g) => g.value.trim()).join("\\P"), at: [r4(aIzquierda ? izquierda(abajo) : centro(abajo)), r4(base(abajo))], ancla: aIzquierda ? 7 : 8};
    for (const g of grupo) usados.add(g);
    const i = prim.indexOf(abajo);
    prim.splice(i, 1, unido);
    for (const g of grupo.slice(1)) prim.splice(prim.indexOf(g), 1);
  }
  return prim;
}

// Pieza → contenido de lámina {titulo, primitivas, marco} en unidades de lámina.
export function contenidoEstandar(pieza, datos = {}, {letra = LETRA_FINAL} = {}) {
  const f = pieza.parametros?.factor ?? 1, c = pieza.parametros?.caja;
  if (!c) return null;
  const clave = pieza.parametros?.clave;
  if (DE_MACIZA.has(clave) && datos.espesorMaciza > 0) datos = {...datos, espesor: datos.espesorMaciza};
  const propio = PIE_AJENO.test(String(pieza.titulo ?? ""));
  let renombrado = false;
  const T = (q) => [r4((q.x - c.x0) * f), r4((q.y - c.y0) * f)];
  // Vértices del dibujo: una letra suelta lejos de todo (> 6 alturas) es un resto de la lámina
  // de origen, no del detalle.
  const vertices = (pieza.entidades ?? []).flatMap((e) => e.puntos ?? (e.tipo === "circulo" && e.centro ? [e.centro] : []));
  const suelto = (e) => String(e.texto).trim().length <= 2 && vertices.length
    && Math.min(...vertices.map((q) => Math.hypot(q.x - e.centro.x, q.y - e.centro.y))) > 6 * (e.alto ?? 0.1);
  // Burbuja de eje que quedó dentro del detalle (círculo con una o dos letras y sus marcas): es de
  // la planta vecina en la lámina de origen; un detalle genérico no lleva ejes ("V" en el de
  // encuentros en planta, junto al título del detalle de al lado).
  const fuera = burbujasDeEje(pieza.entidades ?? []);
  const prim = [];
  for (const e of pieza.entidades ?? []) {
    if (fuera.has(e)) continue;
    const base = {layer: e.capa ?? "0", ...(Number.isInteger(e.color) ? {color: e.color} : {})};
    if (e.tipo === "texto") {
      let value = reescribir(e.texto, datos);
      if (!value.trim() || !e.centro || suelto(e)) continue;
      if (!propio && PIE_AJENO.test(value.trim())) {
        if (renombrado || !TITULO_PROPIO[clave]) continue;
        value = TITULO_PROPIO[clave];
        renombrado = true;
      }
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
  unirRenglones(prim);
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
    librarDeLineas(intento, letra / s, marco);
    if (!encimadosDe(intento, letra / s)) return {titulo: reescribir(pieza.titulo, datos), primitivas: intento, marco, sinEscala: true, estandar: true, nominal: s};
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
  // Tramos horizontales del dibujo [x0, x1, y] (líneas de escala, bordes).
  const horizontales = prim.filter((p) => p.type === "line" || p.type === "pline").flatMap((p) => {
    const pts = p.points ?? [p.a, p.b];
    return pts.slice(1).map((b, i) => [pts[i], b]).filter(([a, b]) => Math.abs(a[1] - b[1]) < 1e-3 && Math.abs(a[0] - b[0]) > 0).map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1]]);
  });
  for (const t of prim.filter((p) => p.type === "text" && !p.rot && !/\\P/.test(p.value) && p.value.split(/\s+/).length >= 3)) {
    if (!sale(t)) continue;
    const original = t.value, c0 = cajaRevision(t, letra);
    // Los renglones de más no pueden cruzar una línea del dibujo que el texto de un renglón no
    // cruzaba: el título de losa maciza partido en tres bajaba sobre la línea de su escala.
    const cruza = (c) => horizontales.some(([xa, xb, y]) => xb > c.x0 && xa < c.x1 && y > c.y0 && y < c.y1 && !(c0 && y > c0.y0 && y < c0.y1));
    let mejor = {v: original, d: sale(t)};
    for (let n = 2; n <= 4 && mejor.d > 0; n++) { t.value = enRenglones(original, n); const d = sale(t), c = cajaRevision(t, letra); if (d < mejor.d && !(c && cruza(c))) mejor = {v: t.value, d}; }
    t.value = mejor.v;
  }
}

// Notas y niveles atravesados por el dibujo: el ingeniero los escribe a 0.6 mm y, a la letra de la lámina, la
// nota crecía sobre el ladrillo y la línea del nivel tachaba «N.P.T.». Se corren al sitio libre más cercano
// (sin líneas ni otros textos); si no hay, quedan donde estaban.
function librarDeLineas(prim, letra, marco) {
  const segmentos = prim.flatMap((p) => (p.type === "line" ? [[p.a, p.b]] : p.type === "pline" ? p.points.slice(1).map((q, i) => [p.points[i], q]).concat(p.closed ? [[p.points.at(-1), p.points[0]]] : []) : []));
  const cruza = ([A, B], c) => {
    const d = [B[0] - A[0], B[1] - A[1]];
    let t0 = 0, t1 = 1;
    for (const [pk, qk] of [[-d[0], A[0] - c.x0], [d[0], c.x1 - A[0]], [-d[1], A[1] - c.y0], [d[1], c.y1 - A[1]]]) {
      if (Math.abs(pk) < 1e-12) { if (qk <= 0) return false; continue; }
      if (pk < 0) t0 = Math.max(t0, qk / pk); else t1 = Math.min(t1, qk / pk);
      if (t0 >= t1) return false;
    }
    return true;
  };
  const textos = prim.filter((p) => p.type === "text"), aire = 0.1 * Math.max(marco.x1 - marco.x0, marco.y1 - marco.y0);
  for (const t of textos) {
    if (t.rot || t.value.trim().split(/\s+|\\P/).length < 3) continue;
    const c = cajaRevision(t, letra);
    if (!c) continue;
    const alcance = 6 * t.h, cerca = segmentos.filter(([A, B]) => Math.min(A[0], B[0]) < c.x1 + alcance && Math.max(A[0], B[0]) > c.x0 - alcance && Math.min(A[1], B[1]) < c.y1 + alcance && Math.max(A[1], B[1]) > c.y0 - alcance);
    if (!cerca.some((g) => cruza(g, c))) continue;
    const otros = textos.filter((o) => o !== t).map((o) => cajaRevision(o, letra)).filter(Boolean);
    const g = 0.3 * t.h;
    let mejor = null;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
      const dx = i * 0.3 * t.h, dy = j * 0.3 * t.h, d = Math.hypot(dx, dy);
      if (d > alcance || (mejor && d >= mejor.d)) continue;
      const m = {...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: c.y0 + dy, y1: c.y1 + dy};
      if (m.x0 < Math.min(c.x0, marco.x0 - aire) || m.x1 > Math.max(c.x1, marco.x1 + aire) || m.y0 < Math.min(c.y0, marco.y0 - aire) || m.y1 > Math.max(c.y1, marco.y1 + aire)) continue;
      if (cerca.some((g) => cruza(g, m)) || otros.some((o) => m.x0 < o.x1 + g && m.x1 + 0.12 * (m.x1 - m.x0) > o.x0 - g && m.y0 < o.y1 + g && m.y1 > o.y0 - g)) continue; // con aire: aquí se elige el sitio
      mejor = {d, dx, dy};
    }
    if (mejor) t.at = [r4(t.at[0] + mejor.dx), r4(t.at[1] + mejor.dy)];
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
// conMaciza: la planta lleva paños de losa maciza (datos.espesorMaciza, su espesor).
export function detallesEstandar(piezas, datos = {}, {conLosa = true, conCanaleta = false, conMaciza = false, conAligerada = true, letra = LETRA_FINAL} = {}) {
  return elegirEstandar(piezas)
    .filter(({clave}) => (conLosa || familiaPrincipal(clave) !== "losa") && (conCanaleta || clave !== "canaleta") && (conMaciza || !DE_MACIZA.has(clave)) && (conAligerada || !DE_ALIGERADA.has(clave)))
    .map(({clave, pieza, candidatas}) => {
      let contenido = null;
      for (const p of candidatas ?? [pieza]) if ((contenido = contenidoEstandar(p, datos, {letra}))) break;
      return {id: `estandar-${clave}`, clave, tipo: "estandar", familia: FAMILIA_ESTANDAR[clave] ?? null, ...(GENERAL_ESTANDAR[clave] ? {general: GENERAL_ESTANDAR[clave]} : {}), contenido};
    })
    .filter((d) => d.contenido);
}
