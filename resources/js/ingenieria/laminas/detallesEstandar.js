// Detalles estándar del despacho: los que el ingeniero repite iguales en todos sus módulos y que
// llenan la lámina alrededor de las plantas (nudo viga-columna, ubicación y longitud de empalmes,
// estribos, recubrimientos viga-losa, encuentros en planta, isométrico del aligerado, leyenda).
// No dependen del proyecto: se copian de su biblioteca (scripts/agente/extraer-biblioteca.mjs, tipo
// "estandar", publicada sin datos del cliente) y solo se reescribe el espesor del aligerado.
//
// Cada pieza viene en coordenadas locales; × parametros.factor da unidades de lámina
// (1 = 1 m a 1/50), el tamaño con el que el ingeniero la dibujó en su lámina.

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {textoSeparacion} from "../diseno/estribosColumna.js";
import {anchoTexto} from "./rotulo.js";
import {renglonesMtext, enRenglones, cajaTexto, seEncima} from "./cajasTexto.js";
import {detalleEstribos, detalleEmpalmesColumnas, detalleIsometricoAligerado, detalleRecubrimientos, detalleTipicoAligerado, especificacionLadrillo} from "./detallesTipicos.js";
import {achuradoSinTextos} from "../planos/porticoPlano.js";
import {segmentoCruzaCaja, segmentosDeLineas} from "./colocarTextos.js";

const r4 = (v) => Math.round(v * 10000) / 10000;

// Letra mínima con la que la plantilla pone los textos en la lámina (laminasPlantilla.letraMinima:
// 1.8 mm impresos en el marco del despacho de 41 m de dibujo). Las notas de estos detalles son más
// chicas (0.6 mm impresos en el original) y en la lámina crecen hasta ese alto: se ordenan medidas
// con la letra con que van a quedar, si no se vuelven a encimar al colocarlas.
export const LETRA_FINAL = (1.8 * 41) / 841;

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
// losa); los encuentros en planta, con la tabiquería; los de losa (y su leyenda «losa aligerada armada en una
// dirección») con el aligerado; los de albañilería y la canaleta con los pórticos.
export const FAMILIA_ESTANDAR = {
  refuerzo: "cimentacion", empalmes: "cimentacion", estribos: ["cimentacion", "losa", "tabiqueria"],
  encuentros: ["tabiqueria", "portico", "cimentacion"], leyenda: "losa",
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
const DE_ALIGERADA = new Set(["aligerado", "isometrico", "recubrimientos", "leyenda"]);
// Orden de prioridad: lo que más aporta primero (si no cabe todo, quedan los primeros).
const ORDEN = ["aligerado", "ladrillo", "ladrillo_unidad", "dintel", "pandereta", "columneta_losa", "tabiqueria", "refuerzo", "empalmes", "ganchos", "isometrico", "isometrico_maciza", "estribos", "recubrimientos", "recubrimientos_maciza", "encuentros", "canaleta", "leyenda"];
// Pie de un detalle que nombra OTRA tabla que la lámina ya trae aparte: en el bloque de ganchos del
// despacho el pie dice "LONGITUDES DE DESARROLLO PARA BARRAS CORRUGADAS A TRACCIÓN" (el de la tabla
// vecina) y en la lámina quedaban dos tablas con el mismo título. Se cambia por el nombre propio
// del detalle (si lo tiene) o se quita.
const PIE_AJENO = /^(LONGITUDES?\s+DE\s+DESARROLLO|PARA\s+BARRAS\s+CORRUGADAS\b)/i;
const TITULO_PROPIO = {ganchos: "DETALLE DE GANCHOS ESTÁNDAR"};
// Restos de la lámina de origen que quedaron dentro de la caja de una pieza.
//  - Letras sueltas («J», «V», «pa», las marcas «2» de un corte vecino): solo se leen en la tabla de ganchos.
//  - En la tabla de ganchos, la palabra «Acero» fuera de su celda y las unidades «(cm)» sobre las rayas: la
//    unidad va en el título.
const RESTO = {ganchos: /^(acero|\(cm\))$/i};
const esResto = (clave, t) => (RESTO[clave] ? RESTO[clave].test(t) : t.length <= 2 && t !== "Ø");
// Un corte de cimiento guardado con el nombre de otro detalle («LADRILLO 18 HUECOS» traía un corte con N.F.C.
// -0.70 cuando el proyecto usa otro fondo) dice otra cosa que la lámina: no va.
const NIVEL_AJENO = /\bN\.?\s*F\.?\s*[CZ]\b|\bN\.?\s*P\.?\s*T\b/i;
const soloTitulo = (pieza) => {
  if (pieza.parametros?.clave !== "dintel") return false;
  const ts = (pieza.entidades ?? []).filter((e) => e.tipo === "texto").map((e) => String(e.texto ?? "").trim()).filter((t) => t.length > 2);
  return ts.length > 0 && ts.every((t) => /^(DETALLE|ESC|SIN ESCALA)/i.test(t)) ;
};
// Dibujo suelto y chico, lejos del detalle y sin ningún texto (rayas de la lámina de origen): se quita.
function quitarRestos(prim, letras = []) {
  const caja = (p) => {
    const q = p.points ?? (p.a ? [p.a, p.b] : p.c ? [[p.c[0] - p.r, p.c[1] - p.r], [p.c[0] + p.r, p.c[1] + p.r]] : null);
    if (!q) return cajaDeTexto(p);
    const c = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity};
    for (const [x, y] of q) { c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); }
    return c;
  };
  const cajas = prim.map(caja), n = prim.length;
  if (!n || n > 2500) return prim;
  const T = cajas.reduce((s, c) => ({x0: Math.min(s.x0, c.x0), y0: Math.min(s.y0, c.y0), x1: Math.max(s.x1, c.x1), y1: Math.max(s.y1, c.y1)}));
  const diag = Math.hypot(T.x1 - T.x0, T.y1 - T.y0), g = 0.02 * diag;
  const padre = prim.map((_, i) => i), raiz = (i) => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (chocan(cajas[i], cajas[j], g)) padre[raiz(i)] = raiz(j);
  const grupos = new Map();
  prim.forEach((p, i) => {
    const r = raiz(i), c = cajas[i], q = grupos.get(r) ?? {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, texto: false};
    grupos.set(r, {x0: Math.min(q.x0, c.x0), y0: Math.min(q.y0, c.y0), x1: Math.max(q.x1, c.x1), y1: Math.max(q.y1, c.y1), texto: q.texto || p.type === "text", n: (q.n ?? 0) + 1, dice: [...(q.dice ?? []), ...(p.type === "text" ? [p.value] : [])]});
  });
  // Un pedazo del paño vecino que cortó el recorte: chico, a un lado del detalle y con un rótulo que este ya dice.
  const mayor = [...grupos.values()].reduce((m, q) => (q.n > (m?.n ?? 0) ? q : m), null), raso = (v) => String(v).replace(/\\P|\s+/g, " ").trim().toUpperCase();
  for (const q of grupos.values()) {
    const dichos = new Set([...grupos.values()].filter((o) => o !== q).flatMap((o) => o.dice.map(raso)));
    q.pedazo = q !== mayor && q.dice.length > 0 && q.n < 0.05 * n && (q.x0 > mayor.x1 || q.x1 < mayor.x0) && q.dice.every((v) => dichos.has(raso(v)));
  }
  // El mismo pedazo cuando una nota larga lo une al detalle (tabiquería de VINCHOS 14): se separa por el dibujo, sin
  // los textos. La última franja en x, con casi nada y con rótulos repetidos al lado, es del paño vecino.
  const vecino = new Set(), orden = prim.map((_, i) => i).filter((i) => prim[i].type !== "text").sort((i, j) => cajas[i].x0 - cajas[j].x0), franjas = [];
  for (const i of orden) {
    const f = franjas.at(-1);
    if (f && cajas[i].x0 <= f.x1 + g / 2) { f.x1 = Math.max(f.x1, cajas[i].x1); f.is.push(i); } else franjas.push({x0: cajas[i].x0, x1: cajas[i].x1, is: [i]});
  }
  // Cuenta dónde nace el rótulo: el título y la nota larga nacen en el detalle aunque su caja pase del corte.
  if (franjas.length > 1) for (const [f, corte, lado] of [[franjas.at(-1), franjas.at(-2).x1, 1], [franjas[0], franjas[1].x0, -1]]) {
    if (f.is.length >= 0.05 * n) continue;
    const fuera = prim.map((_, i) => i).filter((i) => prim[i].type === "text" && (lado > 0 ? prim[i].at[0] > corte : prim[i].at[0] < corte));
    const dentro = new Set(prim.filter((p, i) => p.type === "text" && !fuera.includes(i)).map((p) => raso(p.value)));
    if (fuera.length && fuera.every((i) => dentro.has(raso(prim[i].value)))) for (const i of [...f.is, ...fuera]) vecino.add(i);
  }
  return prim.filter((p, i) => {
    const q = grupos.get(raiz(i)), c = cajas[i];
    if (vecino.has(i)) return false;
    if (q.pedazo) return false;
    if (!q.texto && Math.hypot(q.x1 - q.x0, q.y1 - q.y0) < 0.12 * diag) return false;
    // La flecha o el triángulo de la letra que se quitó.
    return p.type === "text" || !letras.some((l) => p.layer === l.capa && c.x0 > l.x - 5 * l.h && c.x1 < l.x + 5 * l.h && c.y0 > l.y - 5 * l.h && c.y1 < l.y + 5 * l.h);
  });
}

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

// Estribos del nudo que piden las filas del cuadro de columnas (E.060 21.6.4 y 21.7.3): su medida si es una sola; si hay
// varias, el detalle manda al cuadro. null: el cuadro no fija el nudo y queda el estribo adicional del despacho.
export function estribosDeNudo(filas = []) {
  const con = filas.filter((f) => f.estribado?.nudo > 0);
  if (!con.length) return null;
  const vistos = new Set(filas.map((f) => (f.estribado?.nudo > 0 ? `${f.estribo}|${textoSeparacion(f.estribado.nudo)}` : "")));
  if (vistos.size > 1) return {};
  const [barra, sep] = [...vistos][0].split("|");
  return {barra, sep};
}

// Texto del detalle con los datos de este proyecto (espesor del aligerado: "H=0.20"; en los de
// losa maciza, el de la maciza si se conoce) y sus estribos: los de la biblioteca son del proyecto de origen y una
// lámina no puede dar dos separaciones. nudo: estribosDeNudo; columnetas: las del cuadro de columnetas.
function reescribir(texto, {espesor, nudo, columnetas = CRITERIOS.columnetas} = {}) {
  let t = String(texto ?? "");
  // "h=0.20m" también (con la unidad pegada: antes el \b final lo dejaba con el espesor de la biblioteca).
  if (espesor > 0) t = t.replace(/\b([Hh]\s*=\s*)0[.,]\d{2}(?!\d)/g, (_, a) => `${a}${Number(espesor).toFixed(2)}`);
  if (nudo) t = t.replace(/ESTRIBOS DE\s*Ø\s*[\d/]+"\s*@\s*[\d.]+\s*m?/i, nudo.sep ? `ESTRIBOS DE Ø${nudo.barra}@${nudo.sep}m` : "ESTRIBOS SEGÚN CUADRO DE COLUMNAS");
  // El muro de la lámina es de ladrillo King Kong (pórticos y especificación del ladrillo): el detalle no puede decir otro.
  t = t.replace(/\bPANDERETA\b/g, "KING KONG");
  const [inicio, resto] = String(columnetas.distribucion).split(/,\s*Rto\.?\s*@\s*/);
  t = t.replace(/^(\s*Estribos Ø\s*)[\d/]+"\s*,\s*1@[\d.]+\s*,\s*\d+@[\d.]+/i, (_, a) => `${a}${columnetas.estribo}, ${inicio}`);
  if (resto) t = t.replace(/^(\s*Rto\.?\s*@\s*)[\d.]+/i, (_, a) => `${a}${parseFloat(resto).toFixed(2)}`);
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

// La escala escrita dentro del título («… TABIQUERÍA ESCALA: 1/25», con letra de 8 mm) va en su renglón, bajo el
// título, y el título con la letra de los demás. El rótulo a 90° del estribo de la columneta (1 mm, sobre el
// dibujo) pasa a una nota horizontal al costado.
const LETRA_TITULO = 0.13;
function ordenarTextos(prim, clave, letra, ancho) {
  // Centro del dibujo (sin sus textos): la caja de la pieza puede llevar aire de un lado y corría el título.
  const xs = prim.flatMap((p) => (p.type === "text" ? [] : p.points ?? (p.a ? [p.a, p.b] : []))).map((q) => q[0]);
  const centro = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : ancho / 2;
  for (const p of prim) if (p.type === "text") p.value = p.value.replace(/\bSECCION\b/g, "SECCIÓN").replace(/\(\s*\.(\d+)\s*X\s*\.?0?\.(\d+)\s*\)/gi, "(0.$1x0.$2)");
  for (const t of prim.filter((p) => p.type === "text" && /^DETALLE/i.test(p.value))) {
    const m = /^(.*?)[\s.]*(?:\\P)?\s*((?:ESC(?:ALA)?\s*[:.]?\s*1\s*\/\s*[\d.]+)|SIN\s+ESCALA)\s*$/i.exec(t.value);
    if (!m) continue;
    t.value = m[1].trim();
    t.h = Math.min(t.h, LETRA_TITULO);
    const a = Number.isInteger(t.ancla) ? t.ancla : 5, bajo = t.at[1] - (a <= 3 ? t.h : a <= 6 ? t.h / 2 : 0);
    // Centrado bajo el dibujo: arrancando a media lámina se salía por la derecha y se partía en renglones.
    t.at = [r4(centro), r4(bajo + t.h)];
    t.ancla = 2;
    prim.push({...t, bajoTitulo: t, value: m[2].trim(), h: r4(t.h * 0.6), at: [t.at[0], r4(bajo - 0.9 * t.h)], ancla: 2});
  }
  // «Fo. Ø DEFINIDO» en cada barra del isométrico de losa maciza no dice nada: una sola nota que manda a la planta.
  const sinDato = prim.filter((p) => p.type === "text" && /Ø\s*(?:\\P)?\s*DEFINIDO/i.test(p.value)).sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  sinDato.forEach((p, i) => { if (i) prim.splice(prim.indexOf(p), 1); else p.value = "ACERO: VER LA PLANTA"; });
  if (clave !== "columneta_losa") return;
  const giradas = prim.filter((p) => p.type === "text" && Math.abs((p.rot ?? 0) - 90) < 1).sort((a, b) => a.at[0] - b.at[0]);
  if (!giradas.length) return;
  const x = Math.max(...giradas.map((p) => p.at[0])), y = Math.max(...giradas.map((p) => p.at[1]));
  const value = giradas.flatMap((p) => p.value.replace(/C\\EXT\.?/i, "C/E").split(/,\s*(?=1@)/)).join("\\P");
  prim[prim.indexOf(giradas[0])] = {...giradas[0], value, rot: 0, h: Math.max(giradas[0].h, 1.6 * letra), at: [r4(x + 0.35), r4(y + 0.2)], ancla: 7};
  for (const p of giradas.slice(1)) prim.splice(prim.indexOf(p), 1);
}

// Pieza → contenido de lámina {titulo, primitivas, marco} en unidades de lámina.
export function contenidoEstandar(pieza, datos = {}, {letra = LETRA_FINAL} = {}) {
  const f = pieza.parametros?.factor ?? 1, c = pieza.parametros?.caja;
  if (!c) return null;
  const clave = pieza.parametros?.clave;
  // El dintel guardado sin un solo rótulo no dice nada (su sección y acero van en el cuadro VSa Y DINTEL); con niveles de cimiento, es otro.
  if (soloTitulo(pieza) || (pieza.entidades ?? []).some((e) => e.tipo === "texto" && NIVEL_AJENO.test(e.texto ?? ""))) return null;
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
  let prim = [];
  const letras = [];
  for (const e of pieza.entidades ?? []) {
    if (fuera.has(e)) continue;
    const base = {layer: e.capa ?? "0", ...(Number.isInteger(e.color) ? {color: e.color} : {})};
    if (e.tipo === "texto") {
      let value = reescribir(e.texto, datos);
      if (!value.trim() || !e.centro) continue;
      if (clave === "ganchos" && /^\s*SIN\s+ESCALA\s*$/i.test(value)) value = "SIN ESCALA - MEDIDAS EN cm"; // las unidades de la tabla
      if (suelto(e) || esResto(clave, value.trim())) { if (clave !== "ganchos") { const [x, y] = T(e.centro); letras.push({x, y, h: (e.alto ?? 0.1) * f, capa: base.layer}); } continue; }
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
  prim = quitarRestos(prim, letras);
  if (!prim.length) return null;
  ordenarTextos(prim, clave, letra, (c.x1 - c.x0) * f);
  unirRenglones(prim);
  // La escala más chica (1/50, 1/40, 1/35, 1/30, 1/25) con la que, a la letra final, ningún texto
  // pisa a otro: el ingeniero dibuja estas notas a 0.6 mm y en la lámina van a 1.8 mm. Si a ninguna
  // queda limpio, el detalle no va (regla del despacho: cero textos encimados en lo que se entrega).
  const marco = {x0: 0, y0: 0, x1: r4((c.x1 - c.x0) * f), y1: r4((c.y1 - c.y0) * f)};
  // Entre las que quedan limpias se prefiere la primera en que la letra tampoco pisa las líneas que en el original
  // dejaba libres (las celdas de una tabla): la tabla de ganchos se agranda entera, no solo su letra.
  const previos = pisados(prim, 0);
  let mejor = null;
  for (const s of clave === "canaleta" ? [2.5] : ESCALAS_LEGIBLES) { // la canaleta mide 1.4: a 1 salía de 2 cm con letra de 1 mm
    const intento = prim.map((p) => (p.type === "text" ? {...p} : p));
    dentroDelDibujo(intento, letra / s);
    // La escala va bajo el último renglón del título, aunque se haya partido.
    prim.forEach((p, i) => { if (p.bajoTitulo) { const T0 = intento[prim.indexOf(p.bajoTitulo)] ?? p.bajoTitulo, n = T0.value.split("\\P").length; delete intento[i].bajoTitulo; intento[i].at = [T0.at[0], r4(p.at[1] - (n - 1) * 1.67 * T0.h)]; } });
    separarNotas(intento, letra / s);
    // Los textos salen ya con el alto que tendrán en la lámina: así la caja que reserva la
    // composición es la real (antes crecían al colocarlos, pisaban al detalle vecino y el orden
    // final de rótulos bajaba un título encima de otro dibujo).
    for (const p of intento) if (p.type === "text") p.h = r4(Math.max(p.h, letra / s));
    librarDeLineas(intento, letra / s, marco);
    if (encimadosDe(intento, letra / s)) continue;
    const n = pisados(intento, letra / s);
    if (!mejor || n < mejor.n) mejor = {n, v: {titulo: reescribir(pieza.titulo, datos), primitivas: achuradoSinTextos(intento, (p) => cajaRevision(p, p.h)), marco, sinEscala: true, estandar: true, nominal: s}};
    if (n <= previos) break;
  }
  return mejor?.v ?? null;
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

// Una nota larga en un solo renglón (el MTEXT del ingeniero llevaba ancho de párrafo) cruza el corte de su
// paño e invade el vecino: se prueba también partida en renglones.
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
    if (t.rot || t.value.trim().split(/\s+|\\P/).length < 3 && !/^[A-ZÁÉÍÓÚÑ]{4,}$/.test(t.value.trim())) continue;
    const c = cajaRevision(t, letra);
    if (!c) continue;
    const roce = {...c, y0: c.y0 - 0.12 * t.h, y1: c.y1 + 0.12 * t.h}; // rozar una línea también se ve tachado
    const alcance = (/\s|\\P/.test(t.value.trim()) ? 8 : 1.5) * t.h, cerca = segmentos.filter(([A, B]) => Math.min(A[0], B[0]) < c.x1 + alcance && Math.max(A[0], B[0]) > c.x0 - alcance && Math.min(A[1], B[1]) < c.y1 + alcance && Math.max(A[1], B[1]) > c.y0 - alcance);
    // Una palabra suelta (LOSA, SOBRECIMIENTO) rotula lo que tiene debajo: solo la mueve una línea larga, no el
    // achurado de su propio elemento, y no se aleja más de letra y media.
    const suelta = !/\s|\\P/.test(t.value.trim()), largaDe = ([A, B]) => Math.hypot(B[0] - A[0], B[1] - A[1]) >= c.x1 - c.x0;
    if (!cerca.some((g) => (!suelta || largaDe(g)) && cruza(g, roce))) continue;
    const otros = textos.filter((o) => o !== t && !o.sobra).map((o) => cajaRevision(o, letra)).filter(Boolean);
    // Impreso, el renglón mide algo más que en la revisión: un bloque anclado arriba cuelga más abajo.
    const cuelga = Number.isInteger(t.ancla) && t.ancla <= 3 ? 0.12 * t.h : 0;
    const g = 0.3 * t.h, original = t.value;
    // Hasta 6 renglones; cada renglón de más cuesta como correrla una letra y media.
    const seguido = original.replace(/\\P/g, " "), n0 = original.split("\\P").length;
    const formas = [original, ...Array.from({length: 7}, (_, k) => enRenglones(seguido, k + 1))].map((v) => { return {v, c: cajaRevision({...t, value: v}, letra), n: v.split("\\P").length}; }).filter((f, k, l) => f.c && l.findIndex((o) => o.v === f.v) === k);
    let mejor = null;
    for (const {v, c, n} of formas) for (let i = -27; i <= 27; i++) for (let j = -27; j <= 27; j++) {
      const dx = i * 0.3 * t.h, dy = j * 0.3 * t.h, d = Math.hypot(dx, dy) + Math.abs(n - n0) * 1.5 * t.h;
      if (Math.hypot(dx, dy) > alcance || (mejor && d >= mejor.d)) continue;
      const m = {...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: c.y0 + dy, y1: c.y1 + dy};
      if (m.x0 < Math.min(c.x0, marco.x0 - aire) || m.x1 > Math.max(c.x1, marco.x1 + aire) || m.y0 < Math.min(c.y0, marco.y0 - aire) || m.y1 > Math.max(c.y1, marco.y1 + aire)) continue;
      if (cerca.some((s) => cruza(s, {x0: m.x0 - 0.5 * g, x1: m.x1 + 0.5 * g, y0: m.y0 - 0.5 * g - cuelga * (n - 1), y1: m.y1 + 0.5 * g})) || otros.some((o) => m.x0 < o.x1 + g && m.x1 + 0.12 * (m.x1 - m.x0) > o.x0 - g && m.y0 < o.y1 + g && m.y1 > o.y0 - g)) continue; // con aire: aquí se elige el sitio
      mejor = {d, dx, dy, v};
    }
    // La misma nota se repite en cada paño: la que no tiene sitio (el muñón de muro del borde) sobra.
    // Igual el rótulo corto que solo cabe lejos de su pieza: «VIGA DE AMARRE» quedaba sobre el muro.
    const lejos = mejor && Math.hypot(mejor.dx, mejor.dy) > 5 * t.h && seguido.split(/\s+/).length <= 6;
    if ((!mejor || lejos) && textos.some((o) => o !== t && !o.sobra && o.value.replace(/\\P/g, " ") === seguido)) { t.sobra = true; continue; }
    if (mejor) t.value = mejor.v;
    if (mejor) t.at = [r4(t.at[0] + mejor.dx), r4(t.at[1] + mejor.dy)];
  }
  for (let i = prim.length - 1; i >= 0; i--) if (prim[i].sobra) prim.splice(i, 1);
}

const ESCALAS_LEGIBLES = [1, 50 / 40, 50 / 35, 50 / 30, 50 / 25];
// Textos del detalle atravesados por una línea, con la letra dada.
function pisados(prim, letra) {
  const segmentos = segmentosDeLineas(prim);
  return prim.filter((p) => p.type === "text").map((p) => cajaRevision(p, letra)).filter((c) => c && segmentos.some((g) => segmentoCruzaCaja(g, c))).length;
}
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
  // El detalle de estribos se dibuja aquí (detallesTipicos.js): copiado de la biblioteca salía sin las
  // esquinas dobladas cuando el plano de origen las trae como arcos.
  const lista = elegirEstandar(piezas);
  // Igual los empalmes de columnas (la tabla copiada decía E1/E2 sin explicarlos y menos traslape que el que
  // dibujan los pórticos), los recubrimientos (sin una sola medida) y el ladrillo (traía restos de otros cortes):
  // van con los datos del proyecto.
  const propio = (clave, contenido) => ({id: `estandar-${clave}`, clave, tipo: "estandar", familia: FAMILIA_ESTANDAR[clave] ?? null, titulado: true, ...(GENERAL_ESTANDAR[clave] ? {general: GENERAL_ESTANDAR[clave]} : {}), contenido: {...contenido, estandar: true, nominal: contenido.nominal ?? 1}});
  const tiene = (...cs) => lista.some((x) => cs.includes(x.clave));
  const propios = [
    ...(tiene("estribos") ? [propio("estribos", detalleEstribos())] : []),
    ...(tiene("empalmes") ? [propio("empalmes", detalleEmpalmesColumnas(datos.empalmes))] : []),
    ...(conLosa && datos.viga && tiene("recubrimientos", "recubrimientos_maciza") ? [propio("recubrimientos", detalleRecubrimientos({viga: datos.viga, losa: conAligerada ? datos.espesor : datos.espesorMaciza ?? datos.espesor, maciza: !conAligerada}))] : []),
    // El corte típico y el isométrico del aligerado: con el espesor y el acero de temperatura de la planta.
    ...(conLosa && conAligerada && tiene("aligerado") ? [propio("aligerado", {...detalleTipicoAligerado(datos.espesor), nominal: 5})] : []),
    ...(conLosa && conAligerada && tiene("isometrico") ? [propio("isometrico", detalleIsometricoAligerado(datos.espesor))] : []),
    ...(tiene("ladrillo", "ladrillo_unidad", "pandereta") ? [propio("ladrillo", especificacionLadrillo())] : []),
  ];
  const generados = new Set(["aligerado", "isometrico", "estribos", "empalmes", "recubrimientos", "recubrimientos_maciza", "ladrillo", "ladrillo_unidad", "pandereta"]);
  const orden = (d) => ORDEN.indexOf(d.clave);
  return lista
    .filter(({clave}) => !generados.has(clave) && (conLosa || familiaPrincipal(clave) !== "losa") && (conCanaleta || clave !== "canaleta") && (conMaciza || !DE_MACIZA.has(clave)) && (conAligerada || !DE_ALIGERADA.has(clave)))
    .map(({clave, pieza, candidatas}) => {
      let contenido = null;
      for (const p of candidatas ?? [pieza]) if ((contenido = contenidoEstandar(p, datos, {letra}))) break;
      return {id: `estandar-${clave}`, clave, tipo: "estandar", familia: FAMILIA_ESTANDAR[clave] ?? null, ...(GENERAL_ESTANDAR[clave] ? {general: GENERAL_ESTANDAR[clave]} : {}), contenido};
    })
    .filter((d) => d.contenido).concat(propios).sort((a, b) => orden(a) - orden(b));
}
