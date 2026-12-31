// Ubicar rótulos sin encimar: un rótulo móvil (el de un paño de losa, una llamada) busca el
// lugar libre más cercano al preferido dentro de su zona (el paño), y si no cabe achica la
// letra de a poco (hasta el 70 %). Se mide como lo dibuja el visor (cajasTexto.js), así la
// lámina sale ordenada sin que el ingeniero tenga que pedir "corrige los encimados".

import {anchoTexto} from "./rotulo.js";
import {HOLGURA, seEncima, cajaTexto as cajaDeEntidad, esquinasInclinado, pisaInclinado} from "./cajasTexto.js";
import {indiceDeLista, crearIndice, celdaPara, paresCercanos} from "./indiceEspacial.js";
import {L} from "../cad/primitives.js";

const PASO_RENGLON = 1.667;

const LETRA_IMPRESA = 0.0885; // 1.8 mm en A1, en metros de una planta a 1/50

// Caja de una primitiva de texto (centrada por defecto; "izq" ancla a la izquierda). Se memoriza por
// primitiva mientras no cambien su texto, altura, punto, giro ni anclaje: el aligerado la pedía para
// todos los textos de la lámina en cada paño (millones de mediciones en un plano grande).
const memoCajas = new WeakMap();
export function cajaPrimitivaTexto(p) {
  if (p?.type !== "text" || !(p.h > 0)) return null;
  const firma = `${p.value}|${p.h}|${p.at?.[0]}|${p.at?.[1]}|${p.rot ?? 0}|${p.align ?? ""}`;
  const m = memoCajas.get(p);
  if (m?.firma === firma) return {...m.caja};
  const caja = medirCajaTexto(p);
  memoCajas.set(p, {firma, caja});
  return {...caja};
}
function medirCajaTexto(p) {
  const lineas = String(p.value ?? "").split("\\P");
  const w = Math.max(...lineas.map((t) => anchoTexto(t.replace(/\\[A-Za-z][^;]*;|[{}]/g, ""), p.h))) * HOLGURA;
  const alto = p.h * (1 + (lineas.length - 1) * PASO_RENGLON);
  const vertical = Math.abs(Math.abs(p.rot ?? 0) - 90) < 1;
  const [ancho, altoCaja] = vertical ? [alto, w] : [w, alto];
  const [x, y] = p.at;
  const x0 = p.align === "izq" && !vertical ? x : x - ancho / 2;
  return {x0, y0: y - altoCaja / 2, x1: x0 + ancho, y1: y + altoCaja / 2, h: p.h};
}

export const cajasDeTextos = (primitivas) => primitivas.map(cajaPrimitivaTexto).filter(Boolean);

const dentroPoligono = (p, poli) => {
  let dentro = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const a = poli[i], b = poli[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
};
const cajaDentro = (c, poli) => [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]].every(([x, y]) => dentroPoligono({x, y}, poli));

// valor/h: el rótulo; preferido {x, y}; zona: polígono [{x, y}] donde debe quedar (o null);
// ocupadas: cajas de lo ya dibujado; variantes: rótulos más cortos para cuando el completo no
// cabe ni achicado (paño chico: "Paño 08\PE=25CM (4 VIG.)"). Devuelve {x, y, h, valor, libre}.
// segmentos: líneas del dibujo [[x0, y0], [x1, y1]] (bastones, bordes de viga, ejes). Primero se busca
// un sitio que no cruce ninguna, aunque sea con el rótulo corto o la letra achicada: un rótulo atravesado
// por líneas no se lee. Si el paño no tiene ese hueco, se coloca como antes (libre solo de otros textos).
export function ubicarSinEncimar({valor, h, preferido, zona = null, ocupadas = [], escalas = [1, 0.9, 0.8, 0.7], variantes = [], segmentos = []}) {
  // Se ubica ya con la letra con que se imprime: con una menor, la lámina la agrandaba después y el rótulo de un paño
  // angosto (un volado) quedaba pegado a su acero en vez de pasar a su versión corta.
  h = Math.max(h, LETRA_IMPRESA);
  escalas = [...new Set(escalas.map((s) => Math.max(s, LETRA_IMPRESA / h)))];
  // El rótulo queda dentro de su zona: lo ocupado que no llega a la caja de la zona (con las holguras de
  // seEncima) no puede tocarlo. Filtrarlo da el mismo resultado y evita indexar la lámina entera por paño.
  if (zona?.length >= 3) {
    const x0 = Math.min(...zona.map((p) => p.x)), x1 = Math.max(...zona.map((p) => p.x)), y0 = Math.min(...zona.map((p) => p.y)), y1 = Math.max(...zona.map((p) => p.y));
    const m = 0.3 * h;
    ocupadas = ocupadas.filter((o) => { const mo = m + 0.3 * (o.h ?? 0); return o.x0 < x1 + mo && o.x1 > x0 - mo && o.y0 < y1 + mo && o.y1 > y0 - mo; });
  }
  // En un paño angosto (el volado), primero con un tercio de letra de aire a lo demás, aunque sea con el rótulo corto.
  const lado = (k) => Math.max(...zona.map((p) => p[k])) - Math.min(...zona.map((p) => p[k])), angosto = zona?.length >= 3 && Math.min(lado("x"), lado("y")) < 2;
  for (const [segs, aire] of segmentos.length ? [...(angosto ? [[segmentos, 0.35]] : []), [segmentos, 0], [[], 0]] : [[[], 0]]) for (const v of [valor, ...variantes]) {
    const r = ubicarUno({valor: v, h, preferido, zona, ocupadas, escalas, segmentos: segs, aire});
    if (r.libre) return {...r, valor: v, ...(segmentos.length ? {sinCruces: segs.length > 0} : {})};
  }
  return {x: preferido.x, y: preferido.y, h, valor, libre: false};
}

// Lo mismo con el rótulo a 90° (un paño más largo que ancho): se gira la planta, se busca y se devuelve girado.
export function ubicarGirado({preferido, zona, ocupadas = [], segmentos = [], ...resto}) {
  const g = (q) => ({x: q.y, y: -q.x});
  const s = ubicarSinEncimar({...resto, preferido: g(preferido), zona: zona?.map(g) ?? null, ocupadas: ocupadas.map((c) => ({...c, x0: c.y0, x1: c.y1, y0: -c.x1, y1: -c.x0})), segmentos: segmentos.map((q) => q.map(([x, y]) => [y, -x]))});
  return {...s, x: -s.y, y: s.x, rot: 90};
}

// ¿El segmento a–b pasa por la caja? (recorte de Liang–Barsky)
export function segmentoCruzaCaja([a, b], c, aire = 0) {
  const x0 = c.x0 - aire, x1 = c.x1 + aire, y0 = c.y0 - aire, y1 = c.y1 + aire, dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}

// Segmentos de las líneas y polilíneas dibujadas que tocan una zona (su caja), para ubicarSinEncimar.
export function segmentosDeLineas(primitivas, zona = null) {
  const caja = zona?.length ? {x0: Math.min(...zona.map((p) => p.x)), y0: Math.min(...zona.map((p) => p.y)), x1: Math.max(...zona.map((p) => p.x)), y1: Math.max(...zona.map((p) => p.y))} : null;
  const out = [];
  const agregar = (a, b) => { if (a && b && (!caja || segmentoCruzaCaja([a, b], caja))) out.push([a, b]); };
  for (const p of primitivas) {
    if (p?.type === "line") agregar(p.a, p.b);
    else if (p?.type === "pline") { for (let i = 1; i < p.points.length; i++) agregar(p.points[i - 1], p.points[i]); if (p.closed && p.points.length > 2) agregar(p.points.at(-1), p.points[0]); }
  }
  return out;
}

// Espiral de candidatos (i, j) del más cercano al más lejano: la misma para cada N, se arma una vez.
const espirales = new Map();
function espiral(N) {
  let e = espirales.get(N);
  if (!e) {
    e = [];
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) e.push([i, j, Math.hypot(i, j * 1.3)]);
    e.sort((p, q) => p[2] - q[2]);
    espirales.set(N, e);
  }
  return e;
}
// Lo ocupado y las líneas, en índices espaciales (indiceEspacial.js): antes cada candidato se comparaba
// con todo lo dibujado y un plano grande tardaba minutos (la pestaña dejaba de responder).
const margenTexto = (c) => 0.3 * (c.h ?? 0); // seEncima amplía cada caja hasta 0.25 h (colas y acentos)
const cajaSegmento = ([a, b]) => ({x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1])});

const comoCaja = (x) => x; // la misma función siempre: el índice de cada lista se reutiliza entre llamadas

function ubicarUno({valor, h, preferido, zona, ocupadas, escalas, segmentos = [], aire = 0}) {
  const idxOcupadas = indiceDeLista(ocupadas, comoCaja, margenTexto);
  // Caja de la zona: descarta rápido los candidatos que caen fuera antes de la prueba del polígono.
  const zx = zona?.length ? {x0: Math.min(...zona.map((p) => p.x)), y0: Math.min(...zona.map((p) => p.y)), x1: Math.max(...zona.map((p) => p.x)), y1: Math.max(...zona.map((p) => p.y))} : null;
  const idxSegmentos = segmentos.length ? indiceDeLista(segmentos, cajaSegmento) : null;
  for (const s of escalas) {
    const hh = h * s;
    const base = cajaPrimitivaTexto({type: "text", value: valor, h: hh, at: [0, 0]});
    const w = base.x1 - base.x0, a = base.y1 - base.y0;
    const paso = Math.max(hh * 0.5, 0.02);
    // Esquivando líneas el hueco puede estar lejos del preferido: se busca en toda la zona.
    const ext = segmentos.length && zona?.length ? Math.max(...zona.map((p) => Math.max(Math.abs(p.x - preferido.x), Math.abs(p.y - preferido.y)))) : 0;
    const N = Math.min(45, Math.max(14, Math.ceil(ext / paso)));
    // Un rótulo más grande que la caja de su zona no cabe en ningún lugar de ella (cajaDentro lo
    // rechazaría en todos): se pasa a la escala o variante siguiente sin probar ~8 000 candidatos.
    // En un plano grande eran 1 610 de 4 560 búsquedas y 25 millones de pruebas.
    if (zx && (w > zx.x1 - zx.x0 || a > zx.y1 - zx.y0)) continue;
    // Rango de desplazamientos (i, j) cuya caja queda dentro de la caja de la zona: los demás se
    // descartan con una comparación de enteros, sin armar la caja.
    const iMin = zx ? Math.ceil((zx.x0 + w / 2 - preferido.x) / paso - 1e-9) : -Infinity, iMax = zx ? Math.floor((zx.x1 - w / 2 - preferido.x) / paso + 1e-9) : Infinity;
    const jMin = zx ? Math.ceil((zx.y0 + a / 2 - preferido.y) / paso - 1e-9) : -Infinity, jMax = zx ? Math.floor((zx.y1 - a / 2 - preferido.y) / paso + 1e-9) : Infinity;
    for (const [i, j] of espiral(N)) {
      if (i < iMin - 1 || i > iMax + 1 || j < jMin - 1 || j > jMax + 1) continue; // ±1 de margen: el chequeo exacto sigue abajo
      const c = {x: preferido.x + i * paso, y: preferido.y + j * paso};
      const caja = {x0: c.x - w / 2, y0: c.y - a / 2, x1: c.x + w / 2, y1: c.y + a / 2, h: hh};
      if (zx && (caja.x0 < zx.x0 || caja.x1 > zx.x1 || caja.y0 < zx.y0 || caja.y1 > zx.y1)) continue;
      if (zona && !cajaDentro(caja, zona)) continue;
      const m = aire * hh, amplia = m ? {...caja, x0: caja.x0 - m, y0: caja.y0 - m, x1: caja.x1 + m, y1: caja.y1 + m} : caja;
      if (idxOcupadas.alguno(amplia, margenTexto(caja), (it) => seEncima(amplia, it.caja, 0))) continue;
      if (idxSegmentos && idxSegmentos.alguno(caja, hh * 0.15 + m, (it) => segmentoCruzaCaja(it.dato, caja, hh * 0.15 + m))) continue;
      return {x: c.x, y: c.y, h: hh, libre: true};
    }
  }
  return {x: preferido.x, y: preferido.y, h, libre: false};
}

// ---- Letra mínima sin encimar -------------------------------------------------------------------
// Un plano grande entra en la lámina a 1/75 o 1/100 y sus textos (cotas de 6 cm, rótulos del acero
// de las viguetas, notas de traslape) quedan por debajo de la letra mínima impresa: la lámina los
// subía a ese alto en el mismo punto, y los que el generador dejó juntos a su escala se montaban
// (68 pares en un edificio de 7 láminas, que la revisión después achicaba por debajo del mínimo).
// Aquí se suben ANTES de colocar el plano y cada texto que quede encimado se corre lo justo, como lo
// haría el dibujante: primero a lo alto de su renglón (alejándose del otro), luego a lo largo, sin
// cruzar más líneas de las que ya cruzaba. Los nombres de eje y los títulos no se mueven; las cotas
// sobre todo a lo alto: a lo largo, a lo más una letra (su número no se aleja de su tramo).

const FIJAS = new Set([L.EJES, L.TITULO]);
// Líneas de fondo que un texto puede cruzar (los ejes y el aspa de un vano, como en el plano del ingeniero).
const FONDO = new Set([L.EJES, L.LAMINA]);
const MOVER_PRIMERO = new Set([L.TEXTO, L.TEXTO_LOSA, L.LETRAS, L.VIGAS, L.CIMIENTO, L.CODIGOS, L.VIGUETAS, L.COLUMNAS_ID, L.ESTRIBOS, L.VIGAS_CIM, L.PLATEA, L.MUROS_E, L.COBERTURA, L.ZAPATAS]);

// Caja de una primitiva de texto medida como la revisión de las láminas: el MTEXT que dibuja
// cadExecutor (ancla 5 al centro, 7 abajo a la izquierda con "izq", o la del ingeniero) con cajasTexto.
const comoEntidad = (p) => {
  if (p?.type !== "text" || !(p.h > 0) || !Array.isArray(p.at) || !String(p.value ?? "").trim()) return null;
  return {dxfTypeName: "MTEXT", contents: p.value, height: p.h, width: 0, location: {x: p.at[0], y: p.at[1]},
    attachmentPoint: Number.isInteger(p.ancla) && p.ancla >= 1 && p.ancla <= 9 ? p.ancla : p.align === "izq" ? 7 : 5,
    rotation: ((p.rot ?? 0) * Math.PI) / 180};
};
export const cajaComoVisor = (p) => { const e = comoEntidad(p); return e && cajaDeEntidad(e); };

// Un texto que creció crece también hacia la línea que rotula (la de su cota, la cara de la columna) y la pisaba:
// se aparta de ella hasta dejar el mismo aire de siempre (un tercio de letra), del lado en que estaba. Si ahí pisa
// otra línea, más pegado; y el número de una cota, si tampoco, al otro lado de la suya.
const ES_MEDIDA = /^[-+]?\d*[.,]?\d+$/;
const trasladada = (c, dx, dy) => ({...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: c.y0 + dy, y1: c.y1 + dy});
function apartarDeSuLinea(crecidos, h0, primitivas) {
  const cotas = crecidos.filter((p) => !/\\P/.test(p.value));
  if (!cotas.length) return;
  const cajas = new Map(primitivas.filter((p) => p?.type === "text").map((p) => [p, cajaComoVisor(p)]).filter(([, c]) => c));
  const segs = segmentosDeLineas(primitivas), idx = crearIndice(celdaPara(segs.slice(0, 400).map(cajaSegmento)));
  for (const s of segs) idx.agregar(cajaSegmento(s), s);
  for (const p of cotas) {
    const c = cajaComoVisor(p);
    if (!c) continue;
    const r = ((p.rot ?? 0) * Math.PI) / 180, u = [Math.cos(r), Math.sin(r)], n = [-u[1], u[0]], m = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
    let suya = null;
    for (const {dato: [a, b]} of idx.cerca({x0: m[0] - 1.5 * p.h, x1: m[0] + 1.5 * p.h, y0: m[1] - 1.5 * p.h, y1: m[1] + 1.5 * p.h})) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < p.h || Math.abs((b[0] - a[0]) * n[0] + (b[1] - a[1]) * n[1]) > 0.02 * l) continue;
      const ta = (a[0] - m[0]) * u[0] + (a[1] - m[1]) * u[1], tb = (b[0] - m[0]) * u[0] + (b[1] - m[1]) * u[1];
      if (Math.min(ta, tb) > 0 || Math.max(ta, tb) < 0) continue;
      const d = (m[0] - a[0]) * n[0] + (m[1] - a[1]) * n[1];
      if (!suya || Math.abs(d) < Math.abs(suya)) suya = d;
    }
    const aire = 0.5 * p.h + 0.3 * h0.get(p), lado = Math.sign(suya) || 1;
    if (suya === null || Math.abs(suya) >= aire || Math.abs(suya) > 1.6 * h0.get(p)) continue;
    const largo = (c.girado ? c.y1 - c.y0 : c.x1 - c.x0) / HOLGURA / 2;
    // Líneas que cruzan sus letras con la línea a la distancia d.
    const cruza = (d) => {
      const q = [m[0] + n[0] * (d - suya), m[1] + n[1] * (d - suya)], w = Math.abs(u[0]) * largo + Math.abs(n[0]) * 0.45 * p.h, v = Math.abs(u[1]) * largo + Math.abs(n[1]) * 0.45 * p.h;
      const caja = {x0: q[0] - w, x1: q[0] + w, y0: q[1] - v, y1: q[1] + v};
      return idx.cerca(caja).filter(({dato}) => segmentoCruzaCaja(dato, caja)).length;
    };
    const medida = ES_MEDIDA.test(String(p.value).trim()), sitios = [lado * aire, lado * 0.64 * p.h, ...(medida ? [-lado * aire, -lado * 0.64 * p.h] : [])];
    // Un rótulo que no es cota solo se aparta si queda limpio: sin otra línea ni otro texto en su sitio nuevo.
    const limpio = sitios.find((d) => !cruza(d));
    if (limpio === undefined && !medida) continue;
    const s = (limpio ?? sitios.reduce((x, d) => (cruza(d) < cruza(x) ? d : x))) - suya;
    if (!medida) { const q = trasladada(c, n[0] * s, n[1] * s); if ([...cajas].some(([o, k]) => o !== p && k.x0 < q.x1 && k.x1 > q.x0 && seEncima(q, k))) continue; }
    p.at = [Math.round((p.at[0] + n[0] * s) * 10000) / 10000, Math.round((p.at[1] + n[1] * s) * 10000) / 10000];
    cajas.set(p, trasladada(c, n[0] * s, n[1] * s));
  }
}

// primitivas: las de un plano o detalle en sus unidades; hMin: letra mínima en esas unidades (la de la
// lámina dividida por la escala a la que entra). No toca las primitivas dadas: devuelve una copia.
// Devuelve {primitivas, agrandados, movidos, quedan}.
export function letraMinimaSinEncimar(primitivas, hMin = 0, {fijas = FIJAS} = {}) {
  const out = primitivas.map((p) => (p?.type === "text" ? {...p} : p));
  const textos = out.filter((p) => p?.type === "text" && p.h > 0 && Array.isArray(p.at));
  let agrandados = 0;
  const h0 = new Map(textos.map((p) => [p, p.h]));
  if (hMin > 0) for (const p of textos) if (p.h < hMin * 0.999) { p.h = hMin; agrandados++; }
  if (agrandados) apartarDeSuLinea(textos.filter((p) => p.h !== h0.get(p)), h0, out);
  const cajas = new Map();
  for (const p of textos) { const c = cajaComoVisor(p); if (c) cajas.set(p, c); }
  const conCaja = [...cajas.keys()];
  const margen = (c) => 0.3 * (c.h ?? 0);
  const choques = paresCercanos(conCaja.map((p) => cajas.get(p)), margen)
    .map(([i, j]) => [conCaja[i], conCaja[j]]).filter(([a, b]) => seEncima(cajas.get(a), cajas.get(b)));
  const inclinados = textos.map((p) => ({p, q: esquinasInclinado(comoEntidad(p))})).filter((t) => t.q);
  const pisados = inclinados.flatMap((t) => conCaja.filter((p) => pisaInclinado(t.q, cajas.get(p))).map((p) => [p, t]));
  // La burbuja de un eje también ocupa su sitio: una nota («PTE=33%») no puede quedar encima.
  const burbujas = out.filter((p) => p?.type === "circle" && p.layer === L.EJES && p.r >= 0.2).map((p) => [p, p.r + 0.04]).map(([p, r]) => ({p, c: {x0: p.c[0] - r, x1: p.c[0] + r, y0: p.c[1] - r, y1: p.c[1] + r, h: 0.1}}));
  const enBurbuja = burbujas.flatMap((b) => conCaja.filter((p) => { const c = cajas.get(p); return !fijas.has(p.layer) && Math.hypot((c.x0 + c.x1) / 2 - b.p.c[0], (c.y0 + c.y1) / 2 - b.p.c[1]) > 0.4 * b.p.r && seEncima(c, b.c); }).map((p) => [p, b]));
  if (!choques.length && !pisados.length && !enBurbuja.length) return {primitivas: out, agrandados, movidos: 0, quedan: 0};

  // Textos en un índice (las entradas de un texto que se movió quedan viejas: se descartan al consultar).
  const indice = crearIndice(celdaPara([...cajas.values()]));
  for (const b of burbujas) cajas.set(b.p, b.c);
  for (const [p, c] of cajas) indice.agregar(c, p, margen(c));
  const libre = (p, c) => !indice.alguno(c, margen(c), (it) => it.dato !== p && cajas.get(it.dato) === it.caja && seEncima(c, it.caja)) && !inclinados.some((t) => pisaInclinado(t.q, c));
  // Líneas del dibujo: un texto corrido no puede quedar atravesado por más líneas que antes.
  const segs = segmentosDeLineas(out.filter((p) => !FONDO.has(p?.layer)));
  const idxSegs = crearIndice(celdaPara(segs.slice(0, 400).map(cajaSegmento)));
  for (const s of segs) idxSegs.agregar(cajaSegmento(s), s);
  const cruces = (c) => idxSegs.cerca(c).filter((it) => segmentoCruzaCaja(it.dato, c)).length;

  const prioridad = (p) => (MOVER_PRIMERO.has(p.layer) ? 0 : p.layer === L.COTAS_E ? 2 : 1);
  const intentar = (p, otro, tope = 1.2) => { // tope: letras que una cota puede correrse a lo largo de su línea
    if (fijas.has(p.layer)) return false;
    const c = cajas.get(p), co = cajas.get(otro), h = p.h;
    const a = ((p.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]];
    const d = [(c.x0 + c.x1 - co.x0 - co.x1) / 2, (c.y0 + c.y1 - co.y0 - co.y1) / 2];
    const sn = Math.sign(d[0] * n[0] + d[1] * n[1]) || 1, su = Math.sign(d[0] * u[0] + d[1] * u[1]) || 1;
    // Un rótulo de elemento (paño, acero, viga) puede ir más lejos que un texto atado a su dibujo.
    // Cota: el número de una medida (las notas en la capa de cotas, «TRASLAPE 0.75 / Estr. @0.125», son llamadas).
    const esCota = p.layer === L.COTAS_E && /^[-+]?\d*[.,]?\d+$/.test(String(p.value).trim()), rotulo = MOVER_PRIMERO.has(p.layer), paso = (rotulo ? 0.25 : 0.2) * h, justa = (q) => (tope > 1.2 && q.girado ? {...q, x0: q.x0 + 0.24 * h, x1: q.x1 - 0.24 * h} : q), base = cruces(justa(c)); // sin el margen de los acentos: con él ya tocaba su propia línea y se le montaba
    const opciones = [];
    for (let k = 1; k <= (rotulo ? 30 : Math.max(15, tope / 0.2)); k++) {
      const s = k * paso;
      const alto = esCota && tope > 1.2 ? 4 : 1; // junto a la burbuja, antes por su línea que al otro lado de ella
      opciones.push([n[0] * sn * s, n[1] * sn * s, alto * k], [-n[0] * sn * s, -n[1] * sn * s, 1.5 * alto * k]);
      if (!esCota || s <= tope * h) opciones.push([u[0] * su * s, u[1] * su * s, 1.2 * k], [-u[0] * su * s, -u[1] * su * s, 1.6 * k]);
      if (!esCota) opciones.push([(n[0] * sn + u[0] * su) * s, (n[1] * sn + u[1] * su) * s, 1.4 * k]);
    }
    opciones.sort((x, y) => x[2] - y[2]);
    for (const [dx, dy] of opciones) {
      const nueva = {...c, x0: c.x0 + dx, x1: c.x1 + dx, y0: c.y0 + dy, y1: c.y1 + dy};
      if (!libre(p, nueva) || cruces(justa(nueva)) > base) continue;
      p.at = [Math.round((p.at[0] + dx) * 10000) / 10000, Math.round((p.at[1] + dy) * 10000) / 10000];
      cajas.set(p, nueva);
      indice.agregar(nueva, p, margen(nueva));
      return true;
    }
    return false;
  };
  let movidos = 0, quedan = 0;
  for (const [a, b] of choques) {
    if (!seEncima(cajas.get(a), cajas.get(b))) continue;
    // Primero el rótulo de un elemento, luego otros textos y al final las cotas; a igual clase, el que
    // más creció (era la letra más chica del par).
    const orden = [a, b].sort((x, y) => prioridad(x) - prioridad(y) || h0.get(x) - h0.get(y));
    if (orden.some((p) => intentar(p, p === a ? b : a)) || separarAmbos(a, b)) movidos++; else quedan++;
  }
  // El derecho no tiene sitio: se corre el inclinado, a lo largo de su viga o apartándose de ella, a lo más dos letras.
  function correrInclinado(t) {
    const h = t.p.h, r = ((t.p.rot ?? 0) * Math.PI) / 180, u = [Math.cos(r), Math.sin(r)], n = [-u[1], u[0]];
    const mover = (dx, dy) => t.q.map(([x, y]) => [x + dx, y + dy]);
    const lineas = (q) => { const c = {x0: Math.min(...q.map((v) => v[0])), x1: Math.max(...q.map((v) => v[0])), y0: Math.min(...q.map((v) => v[1])), y1: Math.max(...q.map((v) => v[1]))};
      const enEjes = ([x, y]) => [(x - q[0][0]) * u[0] + (y - q[0][1]) * u[1], (x - q[0][0]) * n[0] + (y - q[0][1]) * n[1]], [w, a] = enEjes(q[2]);
      return idxSegs.cerca(c).filter((it) => segmentoCruzaCaja(it.dato.map(enEjes), {x0: 0, y0: 0, x1: w, y1: a})).length; };
    const antes = lineas(t.q);
    for (let k = 1; k <= 10; k++) for (const [d, g] of [[u, 1], [u, -1], [n, 1], [n, -1]]) {
      const dx = d[0] * g * k * 0.2 * h, dy = d[1] * g * k * 0.2 * h, q = mover(dx, dy);
      if (conCaja.some((o) => pisaInclinado(q, cajas.get(o))) || lineas(q) > antes) continue;
      t.p.at = [Math.round((t.p.at[0] + dx) * 10000) / 10000, Math.round((t.p.at[1] + dy) * 10000) / 10000];
      t.q = q;
      return true;
    }
    return false;
  }
  for (const [p, b] of enBurbuja) if (seEncima(cajas.get(p), b.c)) { if (intentar(p, b.p, 5)) movidos++; else quedan++; } // la cota total es larga: su número puede ir algo a un lado
  for (const [p, t] of pisados) {
    if (!pisaInclinado(t.q, cajas.get(p))) continue;
    const xs = t.q.map((v) => v[0]), ys = t.q.map((v) => v[1]);
    cajas.set(t.p, {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), h: t.p.h}); // solo para saber hacia dónde alejarse
    if (intentar(p, t.p) || correrInclinado(t)) movidos++; else quedan++;
    cajas.delete(t.p);
  }
  // Último recurso: dos textos en el mismo renglón (dos notas de traslape en vanos vecinos) que ninguno
  // puede dejar solo: cada uno se corre la mitad, a lo largo y en sentidos opuestos.
  function separarAmbos(a, b) {
    if (fijas.has(a.layer) || fijas.has(b.layer) || (a.rot ?? 0) !== (b.rot ?? 0)) return false;
    const ca = cajas.get(a), cb = cajas.get(b), r = ((a.rot ?? 0) * Math.PI) / 180, u = [Math.cos(r), Math.sin(r)];
    const sa = (ca.x0 + ca.x1) * u[0] + (ca.y0 + ca.y1) * u[1], sb = (cb.x0 + cb.x1) * u[0] + (cb.y0 + cb.y1) * u[1];
    const signo = sa <= sb ? -1 : 1, h = Math.max(a.h, b.h);
    for (let k = 1; k <= 6; k++) {
      const s = 0.1 * h * k, d = [u[0] * s * signo, u[1] * s * signo];
      const na = {...ca, x0: ca.x0 + d[0], x1: ca.x1 + d[0], y0: ca.y0 + d[1], y1: ca.y1 + d[1]};
      const nb = {...cb, x0: cb.x0 - d[0], x1: cb.x1 - d[0], y0: cb.y0 - d[1], y1: cb.y1 - d[1]};
      if (seEncima(na, nb) || cruces(na) > cruces(ca) || cruces(nb) > cruces(cb)) continue;
      const otros = (p, c) => !indice.alguno(c, margen(c), (it) => it.dato !== a && it.dato !== b && cajas.get(it.dato) === it.caja && seEncima(c, it.caja));
      if (!otros(a, na) || !otros(b, nb)) continue;
      for (const [p, c, dd] of [[a, na, d], [b, nb, [-d[0], -d[1]]]]) {
        p.at = [Math.round((p.at[0] + dd[0]) * 10000) / 10000, Math.round((p.at[1] + dd[1]) * 10000) / 10000];
        cajas.set(p, c);
        indice.agregar(c, p, margen(c));
      }
      return true;
    }
    return false;
  }
  return {primitivas: out, agrandados, movidos, quedan};
}
