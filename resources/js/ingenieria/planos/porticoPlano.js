// Arquitectura → estructuras: pórtico (elevación) de un eje con columnas, con el
// criterio del expediente de referencia (criteriosEstructurales.js, módulo XIV):
//
// - Cimentación con platea: la platea ("zapata corrida Hz") va abajo, de NFZ = -Df a
//   -Df + Hz, sobre la falsa zapata; encima relleno compactado, cimiento corrido
//   ciclópeo (CC) de -0.80 a 0.00 y sobrecimiento (SC) bajo los muros.
//   Con zapatas: zapata bajo cada columna y el mismo CC/SC entre columnas.
// - Techo: si el eje cruza la viga de cumbrera, techo a dos aguas con la pendiente de
//   la arquitectura (PTE=33 %), cobertura TR4 y canaletas en los aleros; si no, plano
//   a la altura del alero (TECHO NFP = N.F.T. de la arquitectura).
// - Columnas, vigas y columnetas con su acero en elevación; muros entre ellas con sus
//   vanos (puertas con DINTEL, ventanas con alféizar y VSa) leídos de la arquitectura.
// - Niveles (BASE NPN, TECHO NFP, CUMBRERA, NFZ), burbujas de los ejes que cruzan,
//   cotas en cadena y la sección de la viga.
// Coordenadas: x a lo largo del eje desde la primera columna; y = cota (0 = NPN).

import {ladosDe} from "../analisis/orientacionColumna.js";
import {L, line, pline, circle, text, cota, hatch, escalonarCadena} from "../cad/primitives.js";
import {CRITERIOS, textoEstribos, posicionesEstribos} from "../criterios/criteriosEstructurales.js";
import {anchoTexto} from "../laminas/rotulo.js";
import {posicionesColumna, posicionesNudo} from "../diseno/estribosColumna.js";
// Armado de la viga: el mismo que se metra (varillas corridas del despacho).
import {criteriosMetrado} from "../metrado/metrado.js";
import {altoCimientoCorrido} from "../criterios/porCimentacion.js";
import {pendientesDeTecho, cotaDelTecho} from "../lectura/techoArquitectura.js";
// Despiece: largos de anclaje, desarrollo y traslape (E.060 cap. 12, con los cuadros del despacho).
import {anclajeConGancho, longitudDesarrollo, longitudTraslape, LARGO_VARILLA, peralteEfectivo} from "../diseno/viga.js";
// Cajas de texto con el ancho de la letra del visor, las mismas con que la lámina separa los rótulos.
import {aceroDeSeccion} from "../laminas/aceroDetalle.js";
import {cajaTexto as cajaTextoSeparar} from "../laminas/separarTextos.js";

const r4 = (v) => Math.round(v * 10000) / 10000;
const pt = (x, y) => [r4(x), r4(y)];
// Achurado de ladrillo de los muros del pórtico: AR-BRSTD (ladrillo en elevación, aparejo de soga).
// El ingeniero usa BRICK, pero el visor de NovaCad lo pinta como relleno sólido; AR-BRSTD se ve
// como hiladas en el visor y en AutoCAD. Escala calibrada en el visor real: hiladas de ~15 cm.
const LADRILLO_PATRON = "AR-BRSTD", LADRILLO_ESCALA = 0.002;
const rect = (layer, x0, y0, x1, y1) => pline(layer, [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], true);

// Niveles escritos en la arquitectura, con cuántas veces aparece cada valor: N.P.T. (piso
// terminado), N.F.T. (fondo de techo) y N.T.T. (techo terminado). "NPT= +3.65", "N.P.T: +3.35",
// "N.F.T: +12.97m", "NTT=+10.65". Solo valores con signo + (los -3.20 de un sótano no son pisos).
const PATRON_NIVEL = {
  npt: /N\.?\s*P\.?\s*T\.?\s*[=:]?\s*\+\s*(\d+(?:[.,]\d+)?)/i,
  nft: /N\.?\s*F\.?\s*T\.?\s*[:=]?\s*\+?\s*(\d+(?:[.,]\d+)?)/i,
  ntt: /N\.?\s*T\.?\s*T\.?\s*[:=]?\s*\+?\s*(\d+(?:[.,]\d+)?)/i,
};
export function textosDeNivel(items) {
  const r = {npt: new Map(), nft: new Map(), ntt: new Map()};
  for (const it of items) {
    if (it.tipo !== "texto") continue;
    for (const [k, re] of Object.entries(PATRON_NIVEL)) {
      const m = re.exec(it.texto ?? "");
      if (!m) continue;
      const v = Math.round(Number(m[1].replace(",", ".")) * 100) / 100;
      if (Number.isFinite(v)) r[k].set(v, (r[k].get(v) ?? 0) + 1);
    }
  }
  return r;
}
// Los valores que la arquitectura repite (los pisos se rotulan en cada vista y en los cortes);
// los que salen una o dos veces son descansos de escalera, graderías o desniveles.
const frecuentes = (mapa) => {
  const max = Math.max(0, ...mapa.values()), serie = pisosEnSerie([...mapa.keys()]);
  return [...mapa].filter(([v, n]) => n >= Math.max(3, max * 0.2) || serie.has(v)).map(([v]) => v).sort((a, b) => a - b);
};
// Pisos típicos: 4 niveles o más a paso constante (2.2 a 4.5 m) son pisos aunque cada uno se rotule pocas veces. En un
// edificio de 9 niveles un solo valor se repite en 500 textos y los demás, en 4: por frecuencia se perdían todos.
function pisosEnSerie(valores) {
  const v = [...valores].sort((a, b) => a - b), salida = new Set(), hay = (x) => v.find((q) => Math.abs(q - x) <= 0.03);
  v.forEach((a, i) => v.slice(i + 1).forEach((b) => {
    const paso = b - a; if (paso < 2.2 || paso > 4.5) return;
    const fila = [a, b]; for (let x; (x = hay(fila.at(-1) + paso)) !== undefined;) fila.push(x);
    if (fila.length >= 4) fila.forEach((x) => salida.add(x));
  }));
  return salida;
}

// Base del módulo: si TODOS los N.P.T. frecuentes son un solo valor alto (el módulo está sobre una
// plataforma: "N.P.T: +3.35" en todo el plano y nada más), los niveles se cuentan desde ahí, como
// el ingeniero (su NPN ±0.00 es ese piso). Con un +0.15 o varios pisos no se desplaza nada.
// Con varios pisos sobre la plataforma (NPT 3.35, 6.55 y 9.75 en un edificio de 3 niveles, y el techo escrito más
// arriba), el primero de esos valores es el piso del 1er nivel: va a +0.15 del terreno, como en el resto del expediente.
const PISO_SOBRE_TERRENO = 0.15;
const sinCercanos = (valores) => valores.reduce((l, v) => (v - (l.at(-1) ?? -Infinity) >= 2.2 ? [...l, v] : l), []);
function baseDelModulo(niveles, pisos = 1) {
  const npt = frecuentes(niveles.npt);
  if (npt.length === 1 && npt[0] >= 1) return npt[0];
  const seguidos = sinCercanos(npt);
  if (pisos < 2 || !(npt[0] >= 1) || seguidos.length !== pisos) return 0;
  const sobreTodos = [...niveles.nft, ...niveles.ntt].some(([v, n]) => n >= 3 && v >= seguidos.at(-1) + 2.2);
  return sobreTodos ? Math.round((npt[0] - PISO_SOBRE_TERRENO) * 100) / 100 : 0;
}

// Torre (tanque elevado) con una sola planta por título: 3 techos o más (N.T.T.), cada uno repetido 3 veces y a 1.8 m o
// más del anterior. La base es el piso (N.P.T.) que está bajo el primero. null si no es el caso.
function torreDeNiveles(n) {
  const techos = [...n.ntt].filter(([, veces]) => veces >= 3).map(([v]) => v).sort((a, b) => a - b).reduce((l, v) => (v - (l.at(-1) ?? -Infinity) >= 1.8 ? [...l, v] : l), []);
  if (techos.length < 3) return null;
  const base = Math.max(0, ...frecuentes(n.npt).filter((v) => techos[0] - v >= 2.2)), r2 = (v) => Math.round((v - base) * 100) / 100;
  return techos[0] - base > 6 ? null : {base, techos: techos.map(r2)};
}

// Base de los niveles del módulo (0, o el N.P.T. de la plataforma): los niveles se cuentan desde ahí.
export function baseDeNiveles(items, niveles = 1) {
  return baseDelModulo(textosDeNivel(items), niveles);
}

// Cumbrera escrita en la arquitectura: el N.T.T. (techo terminado) más alto que queda sobre el
// techo del alero (más de 0.30 m y hasta 4 m arriba). En el módulo 8 la arquitectura anota
// N.T.T. +4.44 y el ingeniero pone CUMBRERA +4.45; con la pendiente sola salía +4.06.
// niveles: pisos del edificio. desde: cota del último piso cuando la arquitectura vuelve a contar desde cero en cada
// planta (no rotula los N.P.T. de arriba): el N.T.T. +4.87 del 2.º nivel de VINCHOS 9 es 3.45 + 4.87 = +8.32.
export function cumbreraDesdeArquitectura(items, techo, {niveles = 1, desde = 0} = {}) {
  const n = textosDeNivel(items);
  const base = baseDelModulo(n, niveles) - desde;
  const altos = [...n.ntt.keys()].map((v) => v - base).filter((v) => v > techo + 0.3 && v <= techo + 4);
  return altos.length ? Math.round(Math.max(...altos) * 100) / 100 : null;
}

// Techo de un nivel (TECHO NFP del pórtico, sobre el piso del módulo): el mayor N.F.T. entre 2.2 y
// 10 m; si no hay, el N.T.T. (techo terminado) en ese rango; si tampoco, 3 m.
export function alturaDesdeArquitectura(items) {
  const n = textosDeNivel(items);
  const base = baseDelModulo(n);
  const enRango = (mapa) => [...mapa.keys()].map((v) => Math.round((v - base) * 100) / 100).filter((v) => v >= 2.2 && v <= 10);
  const nft = enRango(n.nft), ntt = enRango(n.ntt);
  // El N.F.T. más alto dentro de 6 m (el fondo de techo de la planta); más alto, el de una nave.
  const bajos = nft.filter((v) => v <= 6);
  if (bajos.length) return Math.max(...bajos);
  if (nft.length) return Math.min(...nft);
  if (ntt.length) return Math.min(...ntt);
  return 3;
}

// Niveles de un edificio de n pisos: el piso de cada nivel superior (NPT +3.65 del módulo 9)
// y el techo (NPT +7.15). Un nivel superior está al menos 2.2 m sobre el anterior y se rotula
// varias veces (los N.P.T. sueltos son descansos o desniveles).
// ocultos(): textos de capas apagadas o congeladas, solo si los visibles no alcanzan (en el
// módulo 9 los NPT del 2do nivel y del techo están en capas congeladas). Si tampoco están, el
// techo es el N.F.T. sobre el último piso y, si no hay, cada piso repite la altura del primero.
// fuente dice de dónde salió, para avisar.
export function nivelesDesdeArquitectura(items, niveles = 1, ocultos = () => []) {
  const primero = alturaDesdeArquitectura(items), rotulos = textosDeNivel(items), base = baseDelModulo(rotulos, niveles);
  // niveles en la respuesta: los que escribe la arquitectura cuando no son los pedidos (una torre leída como un piso).
  const escrita = torreDeNiveles(rotulos), torre = niveles <= 1 || escrita?.techos.length === niveles ? escrita : null;
  if (torre) return {entrepisos: torre.techos.slice(0, -1), techo: torre.techos.at(-1), fuente: "visible", niveles: torre.techos.length};
  if (niveles <= 1) return {entrepisos: [], techo: primero, fuente: "visible"};
  const pisosDe = (lista) => {
    const n = textosDeNivel(lista);
    const unicos = frecuentes(n.npt).map((v) => Math.round((v - base) * 100) / 100).filter((v) => v >= 2.2 && v <= 4.5 * niveles);
    const pisos = [];
    for (const v of unicos) if (v - (pisos.at(-1) ?? 0) >= 2.2) pisos.push(v);
    return pisos;
  };
  let pisos = pisosDe(items), fuente = "visible";
  if (pisos.length < niveles) {
    const otros = pisosDe(ocultos());
    if (otros.length > pisos.length) { pisos = otros; fuente = "capa oculta"; }
  }
  if (pisos.length < niveles - 1) fuente = "supuesta";
  const entrepisos = [];
  for (let n = 1; n < niveles; n++) entrepisos.push(pisos[n - 1] ?? (entrepisos.at(-1) ?? 0) + primero);
  // Techo sin N.P.T. propio: el N.F.T. (o N.T.T.) entre 2.2 y 6 m sobre el último piso.
  const ultimo = entrepisos.at(-1);
  const n = rotulos;
  const sobre = (mapa) => [...mapa.keys()].map((v) => Math.round((v - base) * 100) / 100).filter((v) => v - ultimo >= 2.2 && v - ultimo <= 6).sort((a, b) => a - b)[0];
  const techo = pisos[niveles - 1] ?? sobre(n.nft) ?? sobre(n.ntt) ?? ultimo + primero;
  return {entrepisos, techo, fuente};
}

// Niveles que la arquitectura rotula cuando sus títulos no los dicen (torre de tanque elevado); 1 si no hay más.
export function nivelesRotulados(textos = []) {
  return torreDeNiveles(textosDeNivel(textos.map((texto) => ({tipo: "texto", texto}))))?.techos.length ?? 1;
}

// Pendiente del techo: la menor de la cubierta escrita en la arquitectura ("PTE=33%", "PENDIENTE:
// 50.95%"); si no hay, el criterio. Las de rampas, pisos y drenaje no cuentan (VILCABAMBA 1: la
// "RAMPA PENDIENTE 10%" salía como pendiente del techo y el techo de 51 % quedaba casi plano).
// ¿La arquitectura escribe una pendiente de techo (≥ 5 %: una de piso como S=0.5 % no cuenta)?
export function pendienteAnotada(items = []) {
  return pendientesDeTecho(items).length > 0;
}

export function pendienteDesdeArquitectura(items) {
  const utiles = pendientesDeTecho(items);
  return utiles.length ? utiles[0] : CRITERIOS.techo.pendiente;
}

// Vanos de la arquitectura: rótulos "P-10" (puertas) y "V-3" (ventanas) y los puntos de
// los bloques de puerta, en metros.
// Medidas del vano en el cuadrito que la arquitectura pone junto a su código: a la derecha el alféizar, debajo el ancho y
// en diagonal el alto («V-4 2.10 / 2.14 0.61»; en las puertas el alféizar va «--»). El renglón puede ir girado.
function medidasDeVano(q, numeros) {
  for (const u of [{x: 1, y: 0}, {x: 0, y: 1}, {x: 0, y: -1}, {x: -1, y: 0}]) {
    const en = (s0, s1, t0, t1) => numeros.find((c) => {
      const v = {x: c.x - q.x, y: c.y - q.y}, s = (v.x * u.x + v.y * u.y) / q.h, t = (-v.x * u.y + v.y * u.x) / q.h;
      return Math.abs(c.h - q.h) < 0.3 * q.h && s > s0 && s < s1 && t > t0 && t < t1;
    })?.t.replace(",", ".");
    const alf = en(2.5, 7.5, -0.7, 0.7), ancho = Number(en(-1.2, 1.5, -2.6, -1)), alto = Number(en(2.5, 7.5, -2.6, -1));
    if (alf === undefined || !(ancho >= 0.3 && ancho <= 8) || !(alto >= 0.2 && alto <= 5)) continue;
    const alfeizar = /^-+$/.test(alf) ? null : Number(alf);
    if (alfeizar !== null && !(alfeizar >= 0 && alfeizar <= 3)) continue;
    return {...(alfeizar === null ? {} : {alfeizar}), ancho, alto};
  }
  return {};
}
// La ventana dibujada en planta: dos o más rayas paralelas y centradas (vidrio, alféizar, caras del muro) del ancho exacto que
// dice su cuadro, a menos de 2.5 m del código. Da su sitio y su dirección; el código puede estar lejos o junto a otro eje.
const CERCA_DEL_CODIGO = 2.5, MISMO_ANCHO = 0.03;
function segmentosDeVentana(items, k) {
  const segs = [];
  for (const it of items) {
    const q = it.puntos;
    if (!q || q.length < 2 || /CUADRO|TEXT|COTA/i.test(it.capa ?? "")) continue;
    for (let i = 0; i < (it.cerrada ? q.length : q.length - 1); i++) {
      const a = q[i], b = q[(i + 1) % q.length], l = Math.hypot(b.x - a.x, b.y - a.y) / k;
      if (l > 0.27 && l < 8.1) segs.push({x: (a.x + b.x) / 2 / k, y: (a.y + b.y) / 2 / k, l, u: {x: (b.x - a.x) / k / l, y: (b.y - a.y) / k / l}});
    }
  }
  return segs;
}
function dibujoDeVentana({p, ancho}, segs) {
  const c = segs.filter((s) => Math.abs(s.l - ancho) <= MISMO_ANCHO && Math.hypot(s.x - p.x, s.y - p.y) < CERCA_DEL_CODIGO);
  let mejor = null;
  for (const s of c) {
    const ns = c.filter((o) => Math.abs(o.u.x * s.u.y - o.u.y * s.u.x) < 0.02 && Math.abs((o.x - s.x) * s.u.x + (o.y - s.y) * s.u.y) < 0.05).map((o) => (o.y - s.y) * s.u.x - (o.x - s.x) * s.u.y).filter((n) => Math.abs(n) < 0.35);
    if (new Set(ns.map((n) => n.toFixed(2))).size < 2) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y), m = (Math.min(...ns) + Math.max(...ns)) / 2;
    if (!mejor || d < mejor.d) mejor = {d, p: {x: s.x - s.u.y * m, y: s.y + s.u.x * m}, u: s.u};
  }
  return mejor ? {p: mejor.p, u: mejor.u} : {};
}
export function vanosDesdeArquitectura(items, k = 1) {
  const vanos = [];
  const numeros = items.filter((it) => it.tipo === "texto" && it.centro && it.alto > 0 && /^(\d{1,2}[.,]\d{1,3}|-+)$/.test(String(it.texto).trim())).map((it) => ({t: String(it.texto).trim(), x: it.centro.x, y: it.centro.y, h: it.alto}));
  for (const it of items) {
    if (it.tipo === "texto") {
      const m = /^([PV])\s*-\s*\d+[A-Z]?$/i.exec(it.texto.trim());
      if (m) vanos.push({tipo: m[1].toUpperCase() === "P" ? "puerta" : "ventana", nombre: it.texto.trim().toUpperCase(), p: {x: it.centro.x / k, y: it.centro.y / k}, alcance: m[1].toUpperCase() === "V" ? 1.2 : 0.9, ...(it.alto > 0 ? medidasDeVano({x: it.centro.x, y: it.centro.y, h: it.alto}, numeros) : {})});
    } else if (/puerta|door/i.test(it.bloque ?? "")) {
      for (const q of it.puntos ?? [it.centro]) if (q) vanos.push({tipo: "puerta", nombre: "", p: {x: q.x / k, y: q.y / k}, alcance: 0.35, hoja: true});
    }
  }
  if (vanos.some((v) => v.tipo === "ventana" && v.ancho)) {
    const segs = segmentosDeVentana(items, k);
    for (const v of vanos) if (v.tipo === "ventana" && v.ancho) Object.assign(v, dibujoDeVentana(v, segs));
  }
  return vanos;
}

// eje: {nombre, p, q}; columnas del eje (con contorno, nodo, eje "A/B", tipo).
// cimentacion: {tipo: "platea"|"zapatas", peralte, df}.
// cumbrera: {a, d} recta de la viga de cumbrera en planta (o null); pendiente: 0.33.
// entrepisos: pisos de los niveles superiores (NPT, m) en edificios de varios niveles: en cada
// uno van su viga y su losa, y muros, columnetas y estribos se dibujan por nivel.
// losaTecho: false cuando el último nivel lleva solo cobertura (sin losa de techo).
// Media luz del techo a dos aguas: la mayor distancia de la cumbrera a la cara interior de las columnas
// extremas entre todos los pórticos que la cruzan. Con ella el techo es UN plano: la misma cumbrera y la
// misma pendiente en todos (antes el eje con placas anchas daba +10.57 y el de al lado +10.90).
export function medioTechoComun(porticos = [], cumbrera = null) {
  if (!cumbrera) return null;
  let m = null;
  for (const {eje, columnas} of porticos) {
    const l = Math.hypot(eje.q.x - eje.p.x, eje.q.y - eje.p.y) || 1, u = {x: (eje.q.x - eje.p.x) / l, y: (eje.q.y - eje.p.y) / l};
    const den = u.x * cumbrera.d.y - u.y * cumbrera.d.x;
    if (Math.abs(den) <= 0.5) continue;
    const s = ((cumbrera.a.x - eje.p.x) * cumbrera.d.y - (cumbrera.a.y - eje.p.y) * cumbrera.d.x) / den;
    const caras = columnas.map((c) => c.contorno.map((p) => (p.x - eje.p.x) * u.x + (p.y - eje.p.y) * u.y)).map((v) => [Math.min(...v), Math.max(...v)]).sort((a, b) => a[0] - b[0]);
    const iL = caras[0][1], iR = caras.at(-1)[0];
    if (s > iL + 0.3 && s < iR - 0.3) m = Math.max(m ?? 0, (iR - iL) / 2);
  }
  return m;
}

// Quita de un achurado el sitio de los textos: lo parte en piezas alrededor de cada rótulo (girado o no),
// para que las hiladas del ladrillo y el punteado del concreto no crucen las letras.
const recortar = (P, lado) => P.flatMap((a, i) => {
  const b = P[(i + 1) % P.length], da = lado(a), db = lado(b);
  return [...(da >= 0 ? [a] : []), ...((da >= 0) !== (db >= 0) ? [[a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]] : [])];
});
// Tramo de un entrepiso sin viga ni losa (doble altura): fuera lo dibujado entre las caras x0 y x1 de sus
// columnas en la franja del nivel. Lo que pasa de largo (viga, losa, acero corrido) se corta en las caras.
export function quitarTramo(prim, {x0, x1, y0, y1, capas}) {
  const dentro = ([x, y]) => x > x0 - 1e-6 && x < x1 + 1e-6 && y > y0 && y < y1;
  return prim.flatMap((p) => {
    if (!capas.has(p.layer)) return [p];
    if (p.type === "text") return dentro(p.at) ? [] : [p];
    const pts = p.type === "line" ? [p.a, p.b] : p.points;
    if (!pts?.length || !pts.every(([, y]) => y > y0 && y < y1)) return [p];
    if (Math.max(...pts.map((q) => q[0])) <= x0 + 1e-6 || Math.min(...pts.map((q) => q[0])) >= x1 - 1e-6) return [p];
    const lados = [(q) => x0 - q[0], (q) => q[0] - x1];
    if (p.closed || p.type === "hatch") return lados.map((f) => recortar(pts, f)).filter((P) => P.length > 2 && areaPts(P) > 1e-4).map((points) => ({...p, points}));
    // Línea abierta: sus pedazos a cada lado.
    return lados.flatMap((f) => pts.slice(1).flatMap((b, i) => {
      const a = pts[i], da = f(a), db = f(b);
      if (da <= 1e-6 && db <= 1e-6) return [];
      const c = [a[0] + ((b[0] - a[0]) * da) / (da - db || 1), a[1] + ((b[1] - a[1]) * da) / (da - db || 1)];
      return [line(p.layer, da >= 0 ? a : c, db >= 0 ? b : c)];
    }));
  });
}
const areaPts = (P) => Math.abs(P.reduce((t, a, i) => { const b = P[(i + 1) % P.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
// caja: cómo medir cada texto (la de los detalles copiados respeta su punto de anclaje).
export function achuradoSinTextos(prim, caja = cajaTextoSeparar) {
  const cajas = prim.filter((p) => p.type === "text" && String(p.value ?? "").trim()).map((p) => {
    const c = caja({...p, at: [0, 0], rot: 0}), g = 0.12 * p.h, a = ((p.rot ?? 0) * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
    const X = (q) => (q[0] - p.at[0]) * co + (q[1] - p.at[1]) * si, Y = (q) => -(q[0] - p.at[0]) * si + (q[1] - p.at[1]) * co;
    return [(q) => X(q) - (c.x0 - g), (q) => c.x1 + g - X(q), (q) => Y(q) - (c.y0 - g), (q) => c.y1 + g - Y(q)];
  });
  return prim.flatMap((p) => {
    if (p.type !== "hatch" || p.solido) return [p];
    let piezas = [p.points];
    for (const lados of cajas) piezas = piezas.flatMap((P) => {
      if (areaPts(lados.reduce((Q, f) => (Q.length ? recortar(Q, f) : Q), P)) < 1e-4) return [P];
      const fuera = [];
      let dentro = P;
      for (const f of [lados[2], lados[3], lados[0], lados[1]]) { fuera.push(recortar(dentro, (q) => -f(q))); dentro = recortar(dentro, f); }
      return fuera.filter((P) => P.length > 2 && areaPts(P) > 2e-3);
    });
    return piezas.map((points) => ({...p, points}));
  });
}

// Un rótulo que no entra en su paño a buena letra se parte en dos o tres renglones, en vez de achicarse
// hasta no leerse (y que después, al agrandarlo, tape al del paño vecino).
export function enRenglones(texto, ancho, alto) {
  const palabras = texto.split(" "), util = (l) => Math.min(alto, (ancho * 0.92) / (Math.max(...l.map((t) => t.length)) * 0.64));
  let mejor = null;
  for (let n = 1; n <= 3; n++) {
    const meta = texto.length / n, l = [""];
    for (const p of palabras) { if (l.at(-1) && l.length < n && l.at(-1).length + p.length / 2 > meta) l.push(p); else l[l.length - 1] += (l.at(-1) ? " " : "") + p; }
    const h = util(l);
    if (!mejor || h > mejor.h * 1.05) mejor = {valor: l.join("\\P"), h, renglones: l.length};
    if (h >= alto * 0.85) break;
  }
  return mejor;
}

const LARGO_VOLADO = 0.75; // m: más que un alero (0.60) es un volado con vigas

// Cuánto sale la losa a cada lado del pórtico, medido sobre el contorno de la planta de losa: la recta que
// une las columnas extremas se corta con el borde. null si esa recta no pasa por ninguna losa.
export function salidaDeLosa(bordes = [], a, u, x0, x1) {
  let mejor = null;
  for (const P of bordes) {
    const cortes = [];
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length];
      const dp = (p.x - a.x) * -u.y + (p.y - a.y) * u.x, dq = (q.x - a.x) * -u.y + (q.y - a.y) * u.x;
      if ((dp < 0) === (dq < 0)) return;
      const t = dp / (dp - dq);
      cortes.push((p.x + (q.x - p.x) * t - a.x) * u.x + (p.y + (q.y - p.y) * t - a.y) * u.y);
    });
    if (cortes.length < 2) continue;
    const s0 = Math.min(...cortes), s1 = Math.max(...cortes), cubre = Math.min(s1, x1) - Math.max(s0, x0);
    if (cubre > 0.5 * (x1 - x0) && (!mejor || cubre > mejor.cubre)) mejor = {s0, s1, cubre};
  }
  const limpio = (v) => (v > 0.08 ? Math.round(v * 1000) / 1000 : 0);
  return mejor ? {izq: limpio(x0 - mejor.s0), der: limpio(mejor.s1 - x1)} : null;
}

export function planoPortico({notaBase = null, nombreViga = () => "V", seccionDe = null, eje, columnas, altura = 3, espesorLosa = 0.2, viga = {b: 0.25, h: 0.4}, cimentacion = {tipo: "zapatas"}, columnetas = [], cumbrera = null, pendiente = CRITERIOS.techo.pendiente, vanos = [], vanosNiveles = {}, entrepisos = [], losaTecho = true, losaEnNivel = null, medioTecho = null, nivelCumbrera = null, techo = null, armados = null, cortes = null, refuerzoColumna = null, estribosColumna = null, estribadoColumna = null, sinCimiento = false, sinViga = null, muros = null, bajoTierra = null}) {
  // bajoTierra: {fondo, nombres}: el pórtico nace en el piso más profundo. Todo llega medido desde ahí (altura, entrepisos, df)
  // y los niveles también se cuentan desde ahí; solo los rótulos vuelven a la cota de la arquitectura.
  const nBajo = bajoTierra?.nombres.length ?? 0, real = (z) => z + (bajoTierra?.fondo ?? 0);
  const cotaReal = (z) => { const v = Math.round(real(z) * 100) / 100; return `${v < 0 ? "-" : "+"}${Math.abs(v).toFixed(2)}m`; };
  const ux = eje.q.x - eje.p.x, uy = eje.q.y - eje.p.y, l = Math.hypot(ux, uy) || 1;
  const u = {x: ux / l, y: uy / l};
  const proy = (p) => (p.x - eje.p.x) * u.x + (p.y - eje.p.y) * u.y;
  const lista = columnas.map((c) => {
    const s = c.contorno.map(proy);
    return {c, s0: Math.min(...s), s1: Math.max(...s), sn: proy(c.nodo), cruce: c.eje.split("/").find((n) => n !== eje.nombre) ?? ""};
  }).sort((a, b) => (Math.abs(a.sn - b.sn) > 0.01 ? a.sn - b.sn : a.s0 - b.s0)); // dos columnas con el mismo nudo: por su lugar, no por el orden de lectura
  // Línea del muro del pórtico: la que une los centros de las columnas extremas (las
  // columnas suelen ir a un lado del eje; en ejes inclinados el eje se aleja del muro).
  const m0 = lista[0].c, m1 = lista.at(-1).c;
  const lm = Math.hypot(m1.x - m0.x, m1.y - m0.y) || 1;
  const distEje = (p) => Math.abs((p.x - m0.x) * -(m1.y - m0.y) / lm + (p.y - m0.y) * (m1.x - m0.x) / lm);
  const origen = lista[0].sn;
  lista.forEach((x) => { x.s0 -= origen; x.s1 -= origen; x.sn -= origen; });
  const largo = lista.at(-1).sn;
  const h = Math.max(0.2, Math.min(0.3, (largo + 2) / 40)); // en pórticos cortos bajaba a 0.12: letra de 0.7 mm impresa
  const rb = h * 1.6;
  const xa = lista[0].s0, xb = lista.at(-1).s1;
  // La losa sale del pórtico lo mismo que en su planta (alero o pasillo en volado); sin planta, el alero típico.
  const recta = {x: m0.x - u.x * (proy(m0) - origen), y: m0.y - u.y * (proy(m0) - origen)};
  const salidaEn = (nivel) => {
    if (nivel < nBajo) return {izq: 0, der: 0}; // la losa de un sótano muere en el muro de contención
    const planta = losaEnNivel?.(nivel);
    if (!planta?.bordes?.length) return {izq: CRITERIOS.aligerado.alero, der: CRITERIOS.aligerado.alero};
    return salidaDeLosa(planta.bordes, recta, u, xa, xb) ?? {izq: 0, der: 0};
  };
  const C = CRITERIOS.columnas, V = CRITERIOS.vigas, CC = CRITERIOS.columnetas, VN = CRITERIOS.vanos;
  const rec = C.recubrimiento, vh = viga.h;
  const prim = [];
  const notas = [];

  // ---- Perfil del techo: y(x) = nivel superior de la losa. ----
  let T = altura; // TECHO NFP en el alero (N.F.T. de la arquitectura), como el expediente (+3.57 / +3.58)
  let xr = null, H = T, sL = 0, sR = 0;
  // Techo leído de la arquitectura (lectura/techoArquitectura.js): cumbrera en su eje, nivel escrito y
  // la pendiente de cada faldón. Manda sobre la cumbrera supuesta y la pendiente única.
  const enPlanta = (x) => ({x: eje.p.x + u.x * (x + origen), y: eje.p.y + u.y * (x + origen)});
  if (techo?.linea && techo.H > 0 && lista.length >= 2) {
    const c = techo.linea, den = u.x * c.d.y - u.y * c.d.x;
    const s = Math.abs(den) > 0.5 ? ((c.a.x - eje.p.x) * c.d.y - (c.a.y - eje.p.y) * c.d.x) / den - origen : null;
    if (s !== null && s > lista[0].s1 + 0.3 && s < lista.at(-1).s0 - 0.3) {
      xr = s; H = techo.H;
      const pend = (x) => (techo.H - cotaDelTecho(techo, enPlanta(x), techo.H)) / Math.max(1e-6, Math.abs(x - xr));
      sL = pend(xr - 1); sR = pend(xr + 1);
    } else {
      // Pórtico paralelo a la cumbrera: plano, a la cota del techo sobre su eje.
      T = H = cotaDelTecho(techo, enPlanta((lista[0].sn + lista.at(-1).sn) / 2), techo.H);
    }
  } else if (cumbrera && lista.length >= 2) {
    const den = u.x * cumbrera.d.y - u.y * cumbrera.d.x;
    if (Math.abs(den) > 0.5) { // el eje cruza la cumbrera (casi perpendicular)
      const s = ((cumbrera.a.x - eje.p.x) * cumbrera.d.y - (cumbrera.a.y - eje.p.y) * cumbrera.d.x) / den - origen;
      const iL = lista[0].s1, iR = lista.at(-1).s0;
      if (s > iL + 0.3 && s < iR - 0.3) {
        xr = s;
        const medio = Math.max(medioTecho ?? 0, (iR - iL) / 2);
        H = T + pendiente * medio; // la pendiente se mide desde la cara interior de la columna
        if (nivelCumbrera > T + 0.3) H = nivelCumbrera; // la cota de la arquitectura manda sobre la pendiente
        if (medioTecho) sL = sR = (H - T) / medio;
        else { sL = (H - T) / (xr - iL); sR = (H - T) / (iR - xr); }
      }
    }
  }
  const dosAguas = xr !== null;
  const y = (x) => (!dosAguas ? T : x <= xr ? H - sL * (xr - x) : H - sR * (x - xr));
  // Con el techo de la arquitectura el alero sale de la cumbrera y las pendientes: TECHO NFP en la cara
  // interior de la columna más baja (el otro alero puede quedar más alto: techo asimétrico).
  if (dosAguas && techo?.linea) T = Math.min(y(lista[0].s1), y(lista.at(-1).s0));
  // Puntos del perfil entre a y b (con la cumbrera si cae dentro), desplazados dy.
  const perfil = (a, b, dy = 0) => [a, ...(dosAguas && xr > a && xr < b ? [xr] : []), b].map((x) => pt(x, y(x) + dy));

  // ---- Cimentación ----
  const platea = cimentacion.tipo === "platea";
  const df = cimentacion.df ?? (platea ? CRITERIOS.platea.df : 1.5);
  const hz = cimentacion.peralte ?? (platea ? CRITERIOS.platea.espesor : 0.6);
  const nfc = -altoCimientoCorrido(cimentacion.tipo); // fondo del cimiento corrido
  const baseCol = -df + hz;                    // las columnas nacen sobre la platea o zapata
  const fz = 0.5;                              // alto de la falsa zapata dibujada
  if (platea) {
    prim.push(rect(L.PLATEA, xa - 0.3, -df, xb + 0.3, -df + hz));
    prim.push(hatch(L.PLATEA, [pt(xa - 0.3, -df), pt(xb + 0.3, -df), pt(xb + 0.3, -df + hz), pt(xa - 0.3, -df + hz)], {patron: "AR-CONC", escala: 0.008}));
    // En el vano más ancho: al centro del pórtico caía sobre las barras de la columna y salía de la platea.
    const vanoP = lista.slice(1).map((c, i) => ({a: lista[i].s1, b: c.s0})).sort((p, q) => (q.b - q.a) - (p.b - p.a))[0] ?? {a: xa, b: xb};
    // Una letra legible que cabe en el vano; si no entra en un renglón, en dos.
    const partesP = [`PLATEA DE CIMENTACIÓN Hz = ${hz.toFixed(2)} m`, `${cimentacion.acero?.barra ? `Ø${cimentacion.acero.barra} @${cimentacion.acero.sep.toFixed(2)}` : CRITERIOS.platea.acero} sup. e inf.`];
    const altoP = (lineas) => Math.min(h * 0.42, ((vanoP.b - vanoP.a) * 0.92) / Math.max(...lineas.map((s) => anchoTexto(s, 1) * 1.15)));
    const enUno = altoP([partesP.join(" · ")]) >= 0.09, renglonesP = enUno ? [partesP.join(" · ")] : partesP, hP = altoP(renglonesP);
    renglonesP.forEach((s, i) => prim.push(text(L.PLATEA, pt((vanoP.a + vanoP.b) / 2, -df + hz / 2 + (enUno ? 0 : (0.5 - i) * 1.7 * Math.max(hP, 0.09))), s, hP)));
    // Malla inferior y superior de la platea.
    prim.push(line(L.ACERO_LONG, pt(xa - 0.3 + rec, -df + rec + 0.03), pt(xb + 0.3 - rec, -df + rec + 0.03)), line(L.ACERO_LONG, pt(xa - 0.3 + rec, -df + hz - rec - 0.03), pt(xb + 0.3 - rec, -df + hz - rec - 0.03)));
  } else {
    // Cada zapata con su tamaño en la dirección del pórtico, su Hz y su acero (los del cuadro de zapatas):
    // parrilla inferior con ganchos, las barras de la otra dirección en punto, y su llamada.
    const zapataDe = (c) => (cimentacion.zapatas ?? []).find((z) => !z.corrida && c.x >= z.x0 - 0.05 && c.x <= z.x1 + 0.05 && c.y >= z.y0 - 0.05 && c.y <= z.y1 + 0.05);
    const enX = Math.abs(u.x) >= Math.abs(u.y), dibujadas = new Set();
    for (const x of lista) {
      const z = zapataDe(x.c);
      // Una zapata que recibe varias columnas del eje se dibuja y se rotula una sola vez.
      if (z && dibujadas.has(z)) continue;
      if (z) dibujadas.add(z);
      if (!z) { prim.push(rect(L.ZAPATAS, x.s0 - 0.4, -df, x.s1 + 0.4, -df + hz)); continue; }
      const s = [[z.x0, z.y0], [z.x1, z.y0], [z.x1, z.y1], [z.x0, z.y1]].map(([px, py]) => proy({x: px, y: py}) - origen);
      const z0 = Math.min(...s), z1 = Math.max(...s), hzz = z.hz ?? hz, rz = CRITERIOS.cimentacion?.recubrimiento ?? 0.075;
      prim.push(rect(L.ZAPATAS, z0, -df, z1, -df + hzz));
      const aqui = enX ? z.x : z.y, otra = enX ? z.y : z.x;
      if (!aqui?.barra) continue;
      const yb = -df + rz, gancho = Math.min(0.15, hzz - 2 * rz);
      prim.push(pline(L.ACERO_LONG, [pt(z0 + rz, yb + gancho), pt(z0 + rz, yb), pt(z1 - rz, yb), pt(z1 - rz, yb + gancho)], false));
      if (otra?.sep > 0) for (let p = z0 + rz + 0.05; p <= z1 - rz - 0.05 + 1e-9; p += otra.sep) prim.push(circle(L.ACERO_LONG, pt(p, yb + 0.02), 0.01));
      // Llamada en el volado más ancho de la zapata (no cruza la columna).
      const suyas = lista.filter((q) => zapataDe(q.c) === z), cortes = [z0, ...suyas.flatMap((q) => [q.s0, q.s1]), z1];
      const [va, vb] = cortes.flatMap((v, i) => (i % 2 ? [] : [[v, cortes[i + 1]]])).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
      const valor = `${z.tipo ? `${z.tipo}\\P` : ""}Ø${aqui.barra} @${aqui.sep.toFixed(2)}`;
      const ht = Math.min(h * 0.3, ((vb - va) * 0.85) / (`Ø${aqui.barra} @${aqui.sep.toFixed(2)}`.length * 0.62));
      if (ht > 0.02) prim.push(text(L.ZAPATAS, pt((va + vb) / 2, -df + hzz * 0.58), valor, ht));
    }
  }
  prim.push(rect(L.CIMIENTO, xa - 0.3, -df - fz, xb + 0.3, -df));
  prim.push(text(L.CIMIENTO, pt((xa + xb) / 2, -df - fz / 2), CRITERIOS.concreto.falsaZapata.toUpperCase(), h * 0.42));
  // Relleno compactado entre la platea y el cimiento corrido.
  prim.push(line(L.NIVELES, pt(xa, nfc), pt(xb, nfc)));
  // En el paño más ancho entre columnas, sin cruzar ninguna (visto en el visor: cruzaba columnas).
  if (platea && baseCol < nfc - 0.15) {
    const panos = lista.slice(0, -1).map((x, i) => ({a: x.s1, b: lista[i + 1].s0})).sort((p, q) => (q.b - q.a) - (p.b - p.a));
    const pano = panos[0] ?? {a: xa, b: xb};
    const t = enRenglones(CRITERIOS.terreno.relleno, pano.b - pano.a, h * 0.3);
    if (t.h * 1.5 * t.renglones < nfc - baseCol) prim.push(text(L.NIVELES, pt((pano.a + pano.b) / 2, (baseCol + nfc) / 2), t.valor, t.h));
  }
  // Terreno natural (NTN).
  prim.push(line(L.NIVELES, pt(xa - 1.2, 0), pt(xb + 1.2, 0)));

  // Niveles: pisos sobre el terreno (0 y los entrepisos) y el alto libre de cada uno.
  const pisos = [0, ...entrepisos.filter((z) => z > 1 && z < T - 1)];
  const salidas = pisos.map((_, n) => salidaEn(n)), salTecho = salidas.at(-1);
  if (!losaEnNivel) salidas.forEach((_, n) => { if (n < pisos.length - 1) salidas[n] = {izq: 0, der: 0}; });
  const alI = salTecho.izq, alD = salTecho.der;                 // lo que sale el techo
  const salI = Math.max(...salidas.map((x) => x.izq)), salD = Math.max(...salidas.map((x) => x.der)); // lo que más sale
  const alto1 = pisos[1] ?? T; // piso del 2do nivel o techo: el primer nivel va hasta ahí

  // Vano i del nivel: su sección (la de ese tramo en la planta, si no es la general del pórtico). Todo lo que
  // llega a la viga (muros, columnetas, columnas, cotas, ganchos) usa el peralte de SU vano: observación de
  // ingenieros revisores (29/12): vigas dibujadas con un peralte y acotadas o metradas con otro.
  const ultimoNivel = Math.max(0, pisos.length - 1);
  let cumbreraDibujada = null;
  const fijaEn = (nivel, i) => (seccionDe && lista[i] && lista[i + 1] ? seccionDe(nivel, lista[i].c, lista[i + 1].c) : null);
  const altoEn = (nivel, i) => fijaEn(nivel, i)?.h ?? vh;
  const vanoDe = (x) => { const i = lista.slice(1).findIndex((c) => x <= (c.s0 + c.s1) / 2); return i < 0 ? Math.max(0, lista.length - 2) : i; }; // pasada la última columna, el último vano
  const vhX = (nivel, x) => altoEn(nivel, vanoDe(x));
  const vhMenor = Math.min(vh, ...pisos.flatMap((_, n) => lista.slice(1).map((_x, i) => altoEn(n, i))));

  // ---- Columnas con su acero ----
  for (const x of lista) {
    prim.push(pline(L.COLUMNAS, [pt(x.s0, baseCol), pt(x.s1, baseCol), pt(x.s1, y(x.s1)), pt(x.s0, y(x.s0))], true));
    prim.push(text(L.COLUMNAS_ID, pt((x.s0 + x.s1) / 2, alto1 * 0.55), x.c.tipo, h * 0.7, 90));
    const tope = Math.min(y(x.s0), y(x.s1));
    prim.push(line(L.ACERO_LONG, pt(x.s0 + rec, -df + rec), pt(x.s0 + rec, y(x.s0) - rec)), line(L.ACERO_LONG, pt(x.s1 - rec, -df + rec), pt(x.s1 - rec, y(x.s1) - rec)));
    // Estribos por nivel: cada tramo de columna entre losas lleva su confinamiento.
    const tramos = pisos.map((z, i) => [i === 0 ? baseCol : z, (pisos[i + 1] ?? tope) - Math.max(vhX(i, x.s0 - 0.01), vhX(i, x.s1 + 0.01))]);
    // Acero longitudinal como el cuadro de columnas (mismo texto: «8Ø5/8"»), anclado en la cimentación con
    // gancho de 90° (E.060 7.1 / 12.5) y empalmado por traslape SOLO en la mitad central de cada tramo
    // (E.060 21.6.3.2), con la longitud de empalme de la barra (12.15, clase B).
    const ref = refuerzoColumna?.(x.c.tipo) ?? null;
    const barraCol = /Ø\s*([\d/]+")/.exec(ref ?? "")?.[1] ?? C.barra;
    const matCol = {fc: CRITERIOS.concreto.columnas ?? 210, fy: CRITERIOS.acero?.fy ?? 4200};
    const gCol = Math.min(anclajeConGancho(barraCol, matCol).gancho, (x.s1 - x.s0) / 2 + 0.3);
    prim.push(line(L.ACERO_LONG, pt(x.s0 + rec, -df + rec), pt(x.s0 + rec - gCol, -df + rec)), line(L.ACERO_LONG, pt(x.s1 - rec, -df + rec), pt(x.s1 - rec + gCol, -df + rec)));
    const Ls = longitudTraslape(barraCol, matCol).largo;
    for (const [z0, z1] of tramos.slice(0, -1)) {
      const m = (z0 + z1) / 2;
      if (Ls > (z1 - z0) / 2) continue; // no entra en la mitad central: se avisa en el cuadro de empalmes
      for (const xb of [x.s0 + rec + 0.035, x.s1 - rec - 0.035]) prim.push(line(L.ACERO_LONG, pt(xb, m - Ls / 2), pt(xb, m + Ls / 2)));
    }
    if (ref) prim.push(text(L.ACERO_LONG, pt(x.s1 + h * 0.3, (tramos[0][0] + tramos[0][1]) * 0.5), ref, h * 0.3, 90));
    x.estribos = estribosColumna?.(x.c.tipo) ?? C.distribucionPorSeccion?.({...x.c, ...ladosDe(x.c), alturaLibre: Math.max(...tramos.map(([p, q]) => q - p))}) ?? C.distribucion;
    // Estribado de E.060 21.6.4: el empalme va con la separación de confinamiento (21.6.3.2) y el nudo también (21.7.3.1).
    const est = estribadoColumna?.(x.c.tipo) ?? null, estriboEn = (z) => prim.push(line(L.ESTRIBOS, pt(x.s0 + rec * 0.6, z), pt(x.s1 - rec * 0.6, z)));
    x.barraEstribo = est?.estribo ?? C.estribo;
    tramos.forEach(([z0, z1], i) => {
      const conEmpalme = i < tramos.length - 1 && Ls <= (z1 - z0) / 2;
      for (const yy of posicionesColumna(posicionesEstribos(x.estribos, z1 - z0), z1 - z0, {traslape: conEmpalme ? Ls : 0, s: est?.empalme})) estriboEn(z0 + yy);
      const alNudo = tramos[i + 1]?.[0] ?? tope;
      if (est && alNudo > z1) for (const yy of posicionesNudo(alNudo - z1, est.nudo)) estriboEn(z1 + yy);
    });
  }
  // El rótulo de estribos es el del cuadro para ESA columna; otra columna con otra distribución lleva el suyo.
  lista.forEach((x, i) => {
    if (i && lista.slice(0, i).some((q) => q.estribos === x.estribos && q.barraEstribo === x.barraEstribo)) return;
    prim.push(text(L.ESTRIBOS, pt(x.s0 - h * (i ? 0.35 : 0.6), alto1 * 0.3), textoEstribos(x.barraEstribo, x.estribos, x.c.forma === "rectangular" ? 1 : 2), h * (i ? 0.3 : 0.34), 90));
  });

  // ---- Columnetas sobre el eje (pa, pb…) ----
  const postes = lista.map((x) => ({a: x.s0, b: x.s1, columna: true}));
  // Lo dibujado que se metra: alto real de cada columneta (bajo el techo inclinado) y los
  // largos de VSa y dinteles sobre los vanos.
  const modelo = {eje: eje.nombre, columnetas: [], vsa: [], dinteles: []};
  // El muro no siempre va por el centro del eje: puede ir por la cara de la placa (VINCHOS 11, a 0.43 m) o el eje
  // ir algo girado respecto de la planta (ILO 2), o por la línea del eje con las columnas a un lado (junta, ILO 7). Es de este pórtico la columneta que cae dentro del ancho de las
  // dos columnas que cierran su paño, medido en su sitio entre una y otra.
  const traves = (p) => (p.x - eje.p.x) * -u.y + (p.y - eje.p.y) * u.x;
  const anchos = lista.filter((x) => x.c?.contorno?.length >= 3).map((x) => { const t = x.c.contorno.map(traves); return {a: x.s0, b: x.s1, t0: Math.min(...t), t1: Math.max(...t)}; });
  const enElPano = (c, s) => {
    const izq = anchos.filter((q) => q.b <= s).sort((p, q) => q.b - p.b)[0], der = anchos.filter((q) => q.a >= s).sort((p, q) => p.a - q.a)[0];
    if (!izq || !der) return false;
    const f = (s - izq.b) / (der.a - izq.b || 1), en = (k) => izq[k] + (der[k] - izq[k]) * f, t = traves(c);
    return t > en("t0") && t < en("t1");
  };
  for (const c of columnetas) {
    const sc = proy(c) - origen;
    if (sc < xa || sc > xb || (Math.min(distEje(c), Math.abs(traves(c))) > 0.3 && !enElPano(c, sc))) continue;
    const s = c.contorno.map(proy).map((v) => v - origen);
    const c0 = Math.min(...s), c1 = Math.max(...s);
    if (c1 - c0 < 0.05 || postes.some((p) => c0 < p.b && c1 > p.a)) continue;
    const poste = {a: c0, b: c1, columneta: c, pisos: []};
    postes.push(poste);
    const cm = (c0 + c1) / 2, tope = Math.min(y(c0), y(c1)) - vhX(ultimoNivel, cm);
    modelo.columnetas.push({columneta: c, alto: r4(pisos.reduce((t, z, i) => t + (i < nBajo ? 0 : 1) * ((i + 1 < pisos.length ? pisos[i + 1] - vhX(i, cm) : tope) - z), 0))});
    // Una columneta por nivel: nace en cada losa y llega al fondo de la viga siguiente.
    pisos.forEach((z, i) => {
      if (i < nBajo) { poste.pisos[i] = []; return; } // en el sótano no hay tabique que confinar: el muro es de concreto
      const fin = i + 1 < pisos.length ? pisos[i + 1] - vhX(i, cm) : tope, desde = prim.length;
      prim.push(rect(L.COLUMNAS, c0, z, c1, fin));
      for (const yy of posicionesEstribos(CC.distribucion, fin - z)) prim.push(line(L.ESTRIBOS, pt(c0 + 0.02, z + yy), pt(c1 - 0.02, z + yy)));
      poste.pisos[i] = prim.slice(desde);
    });
    // Su código, al lado que no ocupe una columna (dentro de ella nombraría a la que no es); entre dos, sobre la columneta.
    const ocupa = (p, q) => lista.some((x) => x.s0 < q && x.s1 > p);
    const xCod = !ocupa(c1, c1 + h * 0.75) ? c1 + h * 0.45 : !ocupa(c0 - h * 0.75, c0) ? c0 - h * 0.45 : cm;
    poste.yCodigo = (n) => (n || nBajo ? pisos[n] + ((pisos[n + 1] ?? T) - pisos[n]) * 0.42 : alto1 * 0.42);
    if (c.codigo) prim.push(poste.rotulo = text(L.COLUMNAS_ID, pt(xCod, poste.yCodigo(nBajo)), c.codigo.toUpperCase(), h * 0.45, 90));
  }
  postes.sort((p, q) => p.a - q.a);

  // ---- Muros entre postes, con sus vanos, sobrecimiento y cimiento corrido ----
  const sc = CRITERIOS.cimientoCorrido.sobrecimientoAlto;
  const rotulosMuro = [], tramosDeSC = [];
  const vanosDibujados = [], SOBRE_EL_EJE = 0.6;
  // Puerta o ventana de una planta que cae en el paño de muro a–b.
  const vanoDelPano = (lista, a, b) => {
    // Con su dibujo leído (v.u) la ventana es de este eje si va a lo largo de él y sobre su muro; si no, por la cercanía del código.
    const enEje = (v) => (v.u ? Math.abs(v.u.x * u.y - v.u.y * u.x) < 0.1 && Math.min(distEje(v.p), Math.abs((v.p.x - eje.p.x) * -u.y + (v.p.y - eje.p.y) * u.x)) <= SOBRE_EL_EJE : distEje(v.p) <= v.alcance);
    const aqui = lista.filter((v) => enEje(v) && proy(v.p) - origen > a && proy(v.p) - origen < b);
    // Puerta: la hoja dibujada sobre el muro (un rótulo "P-5" solo le da nombre).
    const puerta = aqui.find((v) => v.hoja), ventana = !puerta && (aqui.find((v) => v.tipo === "ventana" && v.alfeizar != null) ?? aqui.find((v) => v.tipo === "ventana"));
    const nombre = (aqui.find((v) => v.nombre && v.tipo === (puerta ? "puerta" : "ventana")) ?? {}).nombre ?? "";
    let o0 = a, o1 = b;
    if (puerta) {
      const hojas = aqui.filter((v) => v.hoja).map((v) => proy(v.p) - origen);
      if (Math.max(...hojas) - Math.min(...hojas) >= 0.6) { o0 = Math.max(a, Math.min(...hojas)); o1 = Math.min(b, Math.max(...hojas)); }
      else { const c = (Math.max(...hojas) + Math.min(...hojas)) / 2; o0 = Math.max(a, c - 0.45); o1 = Math.min(b, c + 0.45); }
    }
    const altoPuerta = puerta ? aqui.find((v) => v.tipo === "puerta" && v.alto >= 1.8)?.alto ?? VN.alturaPuerta : null;
    // Ventanas más angostas que el paño, con su ancho del cuadro: cada una donde está su código y muro entre ellas.
    const huecos = [];
    if (ventana) {
      const conAncho = aqui.filter((v) => v.tipo === "ventana" && v.ancho && v.alfeizar != null).map((v) => ({v, x: proy(v.p) - origen})).sort((p, q) => p.x - q.x);
      if (conAncho.length && b - a - conAncho.reduce((t, q) => t + q.v.ancho, 0) > 0.4) {
        let desde = a, resta = conAncho.reduce((t, q) => t + q.v.ancho, 0);
        for (const {v, x} of conAncho) {
          let p = Math.max(desde, Math.min(x - v.ancho / 2, b - resta));
          if (p - desde < 0.15) p = desde; // un machón de menos de 15 cm no se construye: va a la columna
          if (b - (p + v.ancho) < 0.15) p = b - v.ancho;
          huecos.push({v, p: Math.max(desde, p), q: Math.max(desde, p) + v.ancho}); desde = huecos.at(-1).q; resta -= v.ancho;
        }
      }
    }
    return {puerta, ventana, nombre, o0, o1, altoPuerta, huecos};
  };
  // ---- Viga solera (VSa): como la dibuja y la mide el ingeniero en VINCHOS 1, 11 y 14 e ILO 2, 5 y 8 ----
  // Muro sin ventana: corona el muro, separada de la viga por la junta. Hastial alto: otra, corrida, a la altura del alero.
  // Ventana: corona el alféizar y el vano sube libre hasta la viga.
  const SOL = VN.dintel, JUNTA = 0.025, HASTIAL = 1, LIBRE_SOBRE_VANO = 0.6;
  const ventanasSinAltura = new Set();
  // Muro seguido más largo que lo que E.070 20.1b permite entre elementos verticales (5 m), sin columneta en medio.
  const MURO_SIN_COLUMNETA = 5, murosLargos = [];
  // Dónde está ese tramo en la planta (sobre el eje): para poner ahí la columneta que le falta (skills/resolver.js).
  const tramoEnPlanta = (a, b) => { const o = proy(eje.p), en = (s) => ({x: r4(eje.p.x + u.x * (s + origen - o)), y: r4(eje.p.y + u.y * (s + origen - o))}); return {desde: en(a), hasta: en(b)}; };
  // Lo que baja la solera pegada a la viga: los nombres, cotas y marcas que van bajo la viga pasan debajo de ella.
  const coronas = [], bajaCorona = (n, x) => (coronas.some((q) => q.n === n && x > q.a - 0.02 && x < q.b + 0.02) ? JUNTA + SOL : 0);
  const banda = (destino, arriba, nivel, nombre, extra = {}) => {
    const [p, q] = [arriba[0], arriba.at(-1)], largo = arriba.slice(1).reduce((t, c, i) => t + Math.hypot(c[0] - arriba[i][0], c[1] - arriba[i][1]), 0);
    destino.push(pline(L.VIGAS, [...arriba, ...arriba.map(([x, z]) => [x, z - SOL]).reverse()], true));
    const alto = (x) => { const i = Math.max(0, arriba.findIndex((c, j) => j && x <= c[0] + 1e-9) - 1), [c, d] = [arriba[i], arriba[i + 1]]; return c[1] + ((d[1] - c[1]) * (x - c[0])) / Math.max(1e-9, d[0] - c[0]); };
    for (const s of posicionesEstribos(CC.distribucion, q[0] - p[0])) { const x = p[0] + s; destino.push(line(L.ESTRIBOS, [x, alto(x) - 0.02], [x, alto(x) - SOL + 0.02])); }
    // El rótulo, a media altura del primer faldón; siempre uno por solera (porticoBiblioteca.js los cuenta).
    const f = arriba[1], xm = (p[0] + f[0]) / 2;
    destino.push(text(L.VIGAS, [xm, alto(xm) - SOL / 2], "VSa", Math.min(h * 0.4, SOL * 0.7, (f[0] - p[0]) / 2), (Math.atan2(f[1] - p[1], f[0] - p[0]) * 180) / Math.PI));
    modelo.vsa.push({nombre, nivel, largo: r4(largo), ...extra});
  };
  // Fondo de la viga sobre a–b, bajado dy: recto en un entrepiso, con la pendiente en el techo.
  const bajoViga = (n, a, b, dy) => (n + 1 < pisos.length ? [a, b].map((x) => pt(x, pisos[n + 1] - vhX(n, (a + b) / 2) - dy)) : perfil(a, b, -vhX(ultimoNivel, (a + b) / 2) - dy));
  // Altura de la solera intermedia del hastial (o null): la del alero, igual en todos los paños entre dos columnas.
  const alturaIntermedia = (n, a, b) => {
    if (n !== ultimoNivel || !dosAguas) return null;
    const i = vanoDe((a + b) / 2), A = lista[i]?.s1, B = lista[i + 1]?.s0;
    if (A === undefined || B === undefined) return null;
    const zs = perfil(A, B, -vhX(ultimoNivel, (A + B) / 2)).map((q) => q[1]), bajo = Math.min(...zs), z = bajo - JUNTA - SOL - 0.05;
    return Math.max(...zs) - bajo >= HASTIAL && z - SOL - pisos[n] >= 1.8 ? z : null;
  };
  // Ventana del paño en el piso n: {al, tope (null: hasta la viga), solera} o null si bajo ese techo no cabe.
  const medidasVentana = (v, n, a, b) => {
    const z = pisos[n], libre = Math.min(...bajoViga(n, a, b, 0).map((q) => q[1])) - z;
    if (v.ventana.alfeizar == null) ventanasSinAltura.add(v.nombre || "sin código");
    const al = Math.min(v.ventana.alfeizar ?? VN.alfeizar, libre - 0.3);
    if (al < Math.min(0.6, v.ventana.alfeizar ?? 0.6)) return null;
    const arriba = v.ventana.alto > 0 && v.ventana.alfeizar != null ? al + v.ventana.alto : null;
    return {al, tope: arriba !== null && libre - arriba > LIBRE_SOBRE_VANO ? z + arriba : null, solera: al >= (n ? 0 : sc) + 0.3};
  };
  const coronar = (n, a, b, destino) => { if (b - a > MURO_SIN_COLUMNETA) murosLargos.push({nivel: n + 1, largo: r4(b - a), ...tramoEnPlanta(a, b)}); banda(destino, bajoViga(n, a, b, JUNTA), n + 1, "muro"); coronas.push({n, a, b}); };
  // El paño entero en el piso n: con ventanas más angostas, sus tramos de muro y de ventana por separado.
  const panoEnPiso = (n, a, b, v, ladrillo, altos) => {
    if (!v.huecos?.length) { const r = pisoDePano(n, a, b, v, ladrillo, altos); if (r.corona) coronar(n, a, b, altos); return {izq: r, der: r, ...r, a, b}; }
    const tramos = [];
    let desde = a;
    for (const {v: w, p, q} of v.huecos) { if (p - desde > 0.05) tramos.push([desde, p, {}]); tramos.push([p, q, {ventana: w, nombre: w.nombre}]); desde = q; }
    if (b - desde > 0.05) tramos.push([desde, b, {}]);
    const rs = tramos.map(([p, q, w]) => ({...pisoDePano(n, p, q, w, ladrillo, altos), a: p, b: q}));
    // La solera pasa corrida sobre los dinteles: una sola por tramo seguido que la lleva.
    rs.forEach((r, i) => { if (!r.corona || rs[i - 1]?.corona) return; let k = i; while (rs[k + 1]?.corona) k++; coronar(n, r.a, rs[k].b, altos); });
    return {...rs.reduce((m, r) => ((r.b - r.a) * Math.min(1, r.f1 - r.f0) > (m.b - m.a) * Math.min(1, m.f1 - m.f0) ? r : m)), izq: rs[0], der: rs.at(-1)};
  };
  // Un piso de un paño: ladrillo, vano, dintel y solera. Devuelve qué hay a ese lado de la columneta y la franja libre del rótulo.
  const pisoDePano = (n, a, b, v, ladrillo, altos) => {
    const z = pisos[n], base = n ? z : v.puerta ? 0 : sc, nivel = n + 1, medio = bajoViga(n, a, b, 0), fondoMin = Math.min(...medio.map((q) => q[1]));
    const fin = (dy) => (n + 1 < pisos.length ? medio[0][1] - dy : null), CORONA = JUNTA + SOL;
    const w = v.ventana ? medidasVentana(v, n, a, b) : null;
    if (v.puerta) {
      const hd = z + Math.min(v.altoPuerta, fondoMin - z), d0 = Math.max(a, v.o0 - 0.15), d1 = Math.min(b, v.o1 + 0.15);
      const conDintel = fondoMin - hd > 0.08, ht = Math.min(hd + VN.dintel, fondoMin), corona = fondoMin - ht > LIBRE_SOBRE_VANO || (fondoMin - ht > CORONA + 0.03 && Math.max(d0 - a, b - d1) >= 1), dy = corona ? CORONA : 0, bajo = n ? z : sc;
      if (hd - z >= 1.8) {
        ladrillo(a, d0, bajo, fin(dy), dy); ladrillo(d1, b, bajo, fin(dy), dy);
        ladrillo(d0, v.o0, bajo, hd); ladrillo(v.o1, d1, bajo, hd);
        if (fondoMin - ht > 0.05 || n === ultimoNivel) ladrillo(d0, d1, ht, fin(dy), dy);
        altos.push(rect(L.LAMINA, v.o0, n ? z : CRITERIOS.terreno.npt, v.o1, hd));
        if (conDintel) {
          altos.push(rect(L.VIGAS, d0, hd, d1, ht), text(L.VIGAS, pt((d0 + d1) / 2, (hd + ht) / 2), "DINTEL", Math.min(h * 0.4, (ht - hd) * 0.7, (d1 - d0) / 5.5)));
          modelo.dinteles.push({nombre: v.nombre || "puerta", ...(n ? {nivel} : {}), largo: r4(d1 - d0), pano: r4(b - a)});
        }
        if (v.nombre) altos.push(text(L.LAMINA, pt((v.o0 + v.o1) / 2, z + (hd - z) * 0.55), v.nombre, h * 0.45));
        vanosDibujados.push(v.nombre || "puerta");
        return {lado: "muro", corona, f0: ht, f1: fondoMin - dy, hd};
      }
    } else if (w) {
      const y0 = z + w.al, arriba = w.tope === null ? bajoViga(n, a, b, 0) : [pt(a, w.tope), pt(b, w.tope)];
      if (w.al > 0.05) ladrillo(a, b, base, y0 - (w.solera ? SOL : 0));
      altos.push(pline(L.LAMINA, [pt(a, y0), pt(b, y0), ...[...arriba].reverse()], true), line(L.LAMINA, pt(a, y0), arriba.at(-1)), line(L.LAMINA, arriba[0], pt(b, y0)));
      if (w.solera) banda(altos, [pt(a, y0), pt(b, y0)], nivel, v.nombre || "ventana");
      const corona = w.tope !== null && fondoMin - w.tope - VN.dintel > LIBRE_SOBRE_VANO;
      if (w.tope !== null) {
        ladrillo(a, b, w.tope + VN.dintel, fin(corona ? CORONA : 0), corona ? CORONA : 0);
        altos.push(rect(L.VIGAS, a, w.tope, b, w.tope + VN.dintel), text(L.VIGAS, pt((a + b) / 2, w.tope + VN.dintel / 2), "DINTEL", Math.min(h * 0.4, VN.dintel * 0.7, (b - a) / 5.5)));
        modelo.dinteles.push({nombre: v.nombre || "ventana", ...(n ? {nivel} : {}), largo: r4(b - a), pano: r4(b - a)});
      }
      const yT = Math.min(arriba[0][1], arriba.at(-1)[1]);
      if (v.nombre) altos.push(text(L.LAMINA, pt((a + b) / 2, (y0 + yT) / 2 - Math.min(h * 0.6, (yT - y0) / 4)), v.nombre, Math.min(h * 0.45, (yT - y0) * 0.45)));
      vanosDibujados.push(v.nombre || "ventana");
      return {lado: w.tope === null ? "ventana" : "muro", corona, al: w.al, f0: base, f1: y0 - (w.solera ? SOL : 0)};
    }
    const zi = alturaIntermedia(n, a, b);
    if (zi !== null) { ladrillo(a, b, base, zi - SOL); ladrillo(a, b, zi, fin(CORONA), CORONA); banda(altos, [pt(a, zi), pt(b, zi)], nivel, "muro", {hastial: true}); } else ladrillo(a, b, base, fin(CORONA), CORONA);
    return {lado: "muro", corona: true, f0: base, f1: zi !== null ? zi - SOL : fondoMin - CORONA};
  };
  // muros: tramos de muro leídos en cada planta ({1: [...], 2: [...]}, en metros de la planta base). Un paño
  // sin muro ni vano en su planta es abierto (un salón): no lleva ladrillo, sobrecimiento ni cimiento. Sin la
  // lectura de esa planta se dibuja lleno, como antes.
  const abierto = (nivel, a, b) => {
    const lista = muros?.[nivel];
    // Una torre de la que se leyó alguna planta y ninguna tiene muros tampoco los lleva en los pisos sin planta propia.
    if (!lista) return Boolean(muros) && Object.values(muros).length > 0 && Object.values(muros).every((l) => l?.length === 0);
    // Planta leída y sin ningún muro (torre de tanque, cobertizo): no se dibuja ladrillo que la arquitectura no trae.
    const v = vanoDelPano(nivel === 1 ? vanos : vanosNiveles[nivel] ?? [], a, b);
    if (v.puerta || v.ventana) return false;
    // Contra el eje y contra la línea de los centros: con una placa en L en la esquina esa línea sale torcida.
    const alEje = (q) => Math.abs((q.x - eje.p.x) * -u.y + (q.y - eje.p.y) * u.x);
    const cubre = lista.reduce((s, t) => {
      if (![alEje, distEje].some((f) => Math.max(f(t.a), f(t.b)) <= 0.45)) return s;
      const p = proy(t.a) - origen, q = proy(t.b) - origen;
      return s + Math.max(0, Math.min(b, Math.max(p, q)) - Math.max(a, Math.min(p, q)));
    }, 0);
    return cubre < 0.15 * (b - a);
  };
  // Paso libre: hueco junto a una columneta que al otro lado confina muro de este mismo eje.
  const PASO_MAX = 3, conMuro = (i, n) => i >= 0 && i < postes.length - 1 && postes[i + 1].a - postes[i].b >= 0.3 && !abierto(n + 1, postes[i].b, postes[i + 1].a);
  const pasoEnMuro = (i, n) => Boolean((postes[i].columneta && conMuro(i - 1, n)) || (postes[i + 1].columneta && conMuro(i + 1, n)));
  const lados = []; // por paño y piso: "ventana", "nada" (pegada a la columna o abierto) o "muro"
  for (let i = 0; i < postes.length - 1; i++) {
    const a = postes[i].b, b = postes[i + 1].a;
    if (b - a < 0.3) { lados[i] = pisos.map(() => ({lado: "nada"})); continue; } // pegada a la columna: a ese lado no hay muro que confinar
    const libre1 = abierto(1, a, b);
    const vano1 = vanoDelPano(vanos, a, b), {puerta, o0, o1} = vano1;
    // Cimiento corrido ciclópeo (bajo todo el paño) y sobrecimiento (no bajo la puerta).
    if (!sinCimiento && !libre1) {
      prim.push(rect(L.CIMIENTO, a, nfc, b, 0));
      prim.push(hatch(L.CIMIENTO, [pt(a, nfc), pt(b, nfc), pt(b, 0), pt(a, 0)], {patron: "AR-CONC", escala: 0.008}));
    }
    const tramosSC = libre1 ? [] : puerta ? [[a, o0], [o1, b]].filter(([p, q]) => q - p > 0.05)
      // Bajo una ventana de piso a techo (alféizar 0) no hay sobrecimiento.
      : (vano1.huecos.length ? vano1.huecos : vano1.ventana ? [{v: vano1.ventana, p: a, q: b}] : []).filter((q) => q.v.alfeizar != null && q.v.alfeizar <= 0.05)
        .reduce((l, w) => l.flatMap(([p, q]) => [[p, Math.min(q, w.p)], [Math.max(p, w.q), q]]).filter(([p, q]) => q - p > 0.05), [[a, b]]);
    tramosDeSC.push(...tramosSC);
    for (const [p, q] of tramosSC) {
      prim.push(rect(L.CIMIENTO, p, 0, q, sc));
      // Sobrecimiento achurado como el concreto (así lo dibuja el ingeniero en sus pórticos).
      prim.push(hatch(L.CIMIENTO, [pt(p, 0), pt(q, 0), pt(q, sc), pt(p, sc)], {patron: "AR-CONC", escala: 0.008}));
    }
    // Muro de ladrillo achurado (aparejo de soga), sin los vanos: observación del ingeniero 08/12/2026
    // «detalles de ladrillos en paredes»; en sus pórticos cada paño va achurado y rotulado.
    const ladrillo = (x0, x1, y0, techo, corona = 0) => {
      if (x1 - x0 < 0.05) return;
      const arriba = typeof techo === "number" ? [pt(x1, techo), pt(x0, techo)] : perfil(x0, x1, -vhX(ultimoNivel, (x0 + x1) / 2) - corona).reverse();
      // Gris (color 8): las hiladas no tapan los rótulos que van sobre el muro.
      prim.push({...hatch(L.MUROS_E, [pt(x0, y0), pt(x1, y0), ...arriba], {patron: LADRILLO_PATRON, escala: LADRILLO_ESCALA}), color: 8});
    };
    // Pisos altos: el vano de SU planta (la del 1er piso no vale arriba). Sin planta leída, muro lleno.
    const altos = [], porPiso = pisos.map((_, n) => {
      if (n ? abierto(n + 1, a, b) : libre1) {
        // Paso sin puerta en un muro de hastial: abajo queda libre, pero el muro sigue sobre él hasta el techo. La
        // solera intermedia hace de dintel y las dos pasan corridas (planilla y pórtico del ingeniero, VINCHOS 11).
        const zi = b - a <= PASO_MAX && pasoEnMuro(i, n) ? alturaIntermedia(n, a, b) : null;
        if (zi !== null) { ladrillo(a, b, zi, null, JUNTA + SOL); banda(altos, [pt(a, zi), pt(b, zi)], n + 1, "muro", {hastial: true}); coronar(n, a, b, altos); }
        return {lado: "nada", abierto: true};
      }
      return panoEnPiso(n, a, b, n ? vanoDelPano(vanosNiveles[n + 1] ?? [], a, b) : vano1, ladrillo, altos);
    });
    // Muro: del sobrecimiento al fondo de la viga, siguiendo la pendiente; con entrepisos, un
    // muro por nivel (de cada losa al fondo de la viga siguiente).
    if (pisos.length > 1) {
      if (!libre1) prim.push(pline(L.MUROS_E, [pt(a, puerta ? 0 : sc), pt(b, puerta ? 0 : sc), pt(b, pisos[1] - vhX(0, (a + b) / 2)), pt(a, pisos[1] - vhX(0, (a + b) / 2))], true));
      for (let n = 1; n < pisos.length; n++) {
        const z = pisos[n];
        if (!abierto(n + 1, a, b)) prim.push(pline(L.MUROS_E, n + 1 < pisos.length ? [pt(a, z), pt(b, z), pt(b, pisos[n + 1] - vhX(n, (a + b) / 2)), pt(a, pisos[n + 1] - vhX(n, (a + b) / 2))] : [pt(a, z), pt(b, z), ...perfil(a, b, -vhX(ultimoNivel, (a + b) / 2)).reverse()], true));
      }
    } else if (!libre1) {
      prim.push(pline(L.MUROS_E, [pt(a, puerta ? 0 : sc), pt(b, puerta ? 0 : sc), ...perfil(a, b, -vhX(ultimoNivel, (a + b) / 2)).reverse()], true));
    }
    prim.push(...altos);
    lados[i] = porPiso;
    if (libre1) continue;
    // Rótulo del muro: se elige al final (ver abajo).
    const {f0, f1, hd = VN.alturaPuerta, a: m0 = a, b: m1 = b} = porPiso[0];
    // Con puerta, en el muro que queda a su lado si es ancho; sobre ella chocaba con el nombre de la viga.
    const [l0, l1] = puerta ? (o0 - a >= b - o1 ? [a, o0] : [o1, b]) : [m0, m1];
    if (puerta && l1 - l0 > 1.2) rotulosMuro.push({a: l0, b: l1, f0: sc, f1: hd, puerta: false});
    else if (m1 - m0 > 0.8) rotulosMuro.push({a: m0, b: m1, f0, f1, puerta: !!puerta});
  }
  // Con ventana a un lado y ventana o la columna al otro, la columneta solo confina el parapeto: hasta el alféizar
  // (VINCHOS 14, ejes 8 y 10). Con muro en un lado sube entera: es la que lo confina en toda su altura (E.070).
  postes.forEach((poste, i) => {
    if (!poste.columneta) return;
    const m = modelo.columnetas.find((x) => x.columneta === poste.columneta);
    pisos.forEach((z, n) => {
      const l = [lados[i - 1]?.[n], lados[i]?.[n]].map((x, k) => x && ((k ? x.izq : x.der) ?? x)).filter(Boolean), v = l.filter((x) => x.lado === "ventana");
      // Piso alto sin muro a ninguno de los lados: ahí no hay columneta que dibujar.
      if (n && !v.length && l.some((x) => x.abierto) && l.every((x) => x.lado === "nada")) {
        const fuera = new Set(poste.pisos[n] ?? []);
        if (fuera.size) prim.splice(0, prim.length, ...prim.filter((p) => !fuera.has(p)));
        poste.pisos[n] = [];
        return;
      }
      if (!v.length || l.some((x) => x.lado === "muro")) return;
      const al = Math.max(...v.map((x) => x.al));
      if (m && !n) { m.juntoVentana = true; m.alfeizar = r4(al); }
      // Se dibuja como se metra (en el 1er piso el metrado le suma lo que entra en el sobrecimiento). Sin alféizar no hay columneta que dibujar.
      const quitar = new Set(poste.pisos[n] ?? []);
      if (quitar.size) prim.splice(0, prim.length, ...prim.filter((p) => !quitar.has(p)), ...(al > 0.05 || !n ? [rect(L.COLUMNAS, poste.a, z, poste.b, z + Math.max(al, 0.1)),
        ...posicionesEstribos(CC.distribucion, al).map((yy) => line(L.ESTRIBOS, pt(poste.a + 0.02, z + yy), pt(poste.b - 0.02, z + yy)))] : []));
    });
    // Su código, en el primer piso donde quedó dibujada; si no quedó en ninguno, no se rotula lo que no está.
    const enPiso = poste.pisos.findIndex((p) => p?.length);
    if (!poste.rotulo) return;
    if (enPiso < 0) prim.splice(prim.indexOf(poste.rotulo), 1);
    else if (enPiso !== nBajo) poste.rotulo.at = pt(poste.rotulo.at[0], poste.yCodigo(enPiso));
  });
  // El ingeniero rotula los muros del pórtico: cada paño ancho sin puerta con franja libre de 0.60 m o
  // más (sobre una puerta la franja bajo la viga es angosta y choca con los textos de la viga). Si no
  // hay ninguno, el primer paño ancho, como antes: al menos un rótulo por pórtico.
  const buenos = rotulosMuro.filter((r) => !r.puerta && r.f1 - r.f0 >= 0.6);
  for (const r of buenos.length ? buenos : rotulosMuro.filter((r) => r.f1 - r.f0 >= 0.9).slice(0, 1)) {
    // A la izquierda del paño va la llamada del acero de la columna (0.7 h): el rótulo del muro la deja libre.
    const a = r.a + h * 0.7, w = r.b - a;
    const t = enRenglones(CRITERIOS.muro, w, h * 0.32);
    if (t.h < h * 0.2 || t.h * 1.5 * t.renglones > r.f1 - r.f0) continue; // paño angosto: ya lo dice el de al lado
    // Sobre una puerta va pegado al dintel: arriba de la franja está el nombre de la viga (inclinado, en un techo a dos aguas).
    const alto = (r.f0 + r.f1) / 2, yM = r.puerta ? Math.min(alto, r.f0 + 0.05 + t.h * 1.45 * t.renglones / 2) : alto;
    prim.push(text(L.MUROS_E, pt((a + r.b) / 2, yM), t.valor, t.h));
  }
  // Rótulos de CC y SC en el primer paño ancho.
  const ancho = postes.slice(0, -1).map((p, i) => ({a: p.b, b: postes[i + 1].a})).sort((p, q) => (q.b - q.a) - (p.b - p.a))[0];
  const anchoCC = postes.slice(0, -1).map((p, i) => ({a: p.b, b: postes[i + 1].a})).filter((q) => q.b - q.a >= 0.3 && !abierto(1, q.a, q.b)).sort((p, q) => (q.b - q.a) - (p.b - p.a))[0];
  if (anchoCC && anchoCC.b - anchoCC.a > 0.6) {
    const w = anchoCC.b - anchoCC.a, cx = (anchoCC.a + anchoCC.b) / 2;
    const hc = (t) => Math.min(h * 0.32, (w * 0.95) / (t.length * 0.6));
    if (!sinCimiento) prim.push(text(L.CIMIENTO, pt(cx, nfc / 2), `CC\\P${CRITERIOS.concreto.cimientoCorrido}`, hc(CRITERIOS.concreto.cimientoCorrido)));
    // El del sobrecimiento, donde lo hay: bajo una puerta no.
    const conSC = tramosDeSC.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    if (conSC && conSC[1] - conSC[0] > 0.6) prim.push(text(L.CIMIENTO, pt((conSC[0] + conSC[1]) / 2, sc / 2), `SC ${CRITERIOS.concreto.sobrecimiento}`, Math.min(h * 0.32, ((conSC[1] - conSC[0]) * 0.95) / (`SC ${CRITERIOS.concreto.sobrecimiento}`.length * 0.6))));
  }

  // ---- Despiece de cada viga (E.060): acero corrido con ganchos de 90° en los apoyos extremos
  // (12 db, 7.1), zona de confinamiento 2h acotada en el primer apoyo (21.5.3.1) y su llamada con la
  // regla de empalmes (sin empalmes a menos de 2h de la cara de los apoyos, 21.5.2.3).
  // armados(nivel, columna, columna): acero diseñado del tramo (diseno/viga.js); nivel 0 = primer entrepiso,
  // el último = techo. Sin él, las corridas del despacho.
  // Si el eje no lleva vigas en el techo (último piso retirado, edificio9), la leyenda es la del último nivel que las tiene.
  const enNivelDe = (n) => lista.slice(1).map((x, i) => armados(n, lista[i].c, x.c));
  let delTecho = armados ? enNivelDe(Math.max(0, pisos.length - 1)) : [];
  for (let n = pisos.length - 2; armados && n >= 0 && !delTecho.some(Boolean); n--) delTecho = enNivelDe(n);
  // Un tramo corto (ℓn < 4h, diseno/viga.js) va confinado entero: el rótulo del pórtico es el de una viga normal.
  // La leyenda es la de la viga del vano mayor: si el peralte cambia por tramo, la del tramo corto no representa al eje.
  const primero = delTecho.map((a, i) => ({a, l: lista[i + 1].s0 - lista[i].s1})).filter((q) => q.a && !q.a.corto).sort((p, q) => Math.round((q.l - p.l) * 100))[0]?.a ?? delTecho.find(Boolean) ?? null;
  const armadoViga = primero ? {barras: 2 * primero.corridas.n, barra: primero.corridas.barra} : criteriosMetrado(cimentacion?.tipo).vigas;
  const distribucionViga = primero?.distribucion ?? V.distribucion;
  const hayFijas = (nivel) => lista.slice(1).some((_, i) => Math.abs(altoEn(nivel, i) - vh) > 0.001 || Math.abs((fijaEn(nivel, i)?.b ?? viga.b) - viga.b) > 0.001);
  // Fondo de la viga de izquierda a derecha, con un escalón en el eje de la columna donde cambia el peralte.
  const fondo = (nivel, linea, dy = 0, x0 = xa, x1 = xb) => lista.slice(1).flatMap((x, i) => {
    const a = i === 0 ? x0 : (lista[i].s0 + lista[i].s1) / 2, b = i === lista.length - 2 ? x1 : (x.s0 + x.s1) / 2, d = -altoEn(nivel, i) + dy;
    return linea(a, b, d);
  });
  // Acero corrido de abajo cuando el peralte cambia en una columna: no puede seguir recto. El del tramo más peraltado
  // termina en la cara lejana del núcleo con gancho de 90° (E.060 12.5 y 21.7.2) y el del tramo menor entra recto en el
  // otro su longitud de desarrollo (12.2). El de arriba pasa corrido: la cara superior es la misma.
  const inferiorPorPeralte = (nivel, linea) => {
    const nV = lista.length - 1, grupos = [];
    for (let i = 0; i < nV; i++) { const a = altoEn(nivel, i), g = grupos.at(-1); if (g && Math.abs(g.alto - a) < 0.001) g.hasta = i; else grupos.push({alto: a, desde: i, hasta: i}); }
    const ld = longitudDesarrollo(materiales?.barra ?? '5/8"', {fc: materiales?.fc, fy: materiales?.fy});
    return grupos.map((g, k) => {
      const d = -g.alto + rec, izq = grupos[k - 1], der = grupos[k + 1], cI = lista[g.desde], cD = lista[g.hasta + 1];
      const x0 = !izq ? xa + rec : g.alto > izq.alto ? cI.s0 + rec : cI.s0 - ld, x1 = !der ? xb - rec : g.alto > der.alto ? cD.s1 - rec : cD.s1 + ld;
      const sube = (x, otro) => (otro && g.alto > otro.alto ? [linea(x, x, d + gancho)[0]] : []);
      return pline(L.ACERO_LONG, [...sube(x0, izq), ...linea(x0, x1, d), ...sube(x1, der)]);
    });
  };
  // Vano donde cae x: su sección la lleva el rótulo principal y no se repite. Los nombres (V-101, V-102…)
  // son los de la planta de losa de ese nivel, por sección (nombreViga), para que pórtico y planta digan lo mismo.
  // Estribos del vano: los de su propia sección (la general del pórtico es la del techo).
  const distribucionEn = (nivel, i) => (armados && lista[i + 1] ? armados(nivel, lista[i].c, lista[i + 1].c)?.distribucion : null) ?? distribucionViga;
  const rotularFijas = (nivel, f, menos) => lista.slice(1).forEach((x, i) => {
    // Los tramos de la sección general se rotulan solo si el rótulo principal cayó en uno con otra sección: uno basta.
    const general = (q) => !fijaEn(nivel, q) && !(sinViga && sinViga(nivel, lista[q].c, lista[q + 1].c)), mayor = lista.slice(1).map((_, q) => q).filter(general).sort((p, q) => (lista[q + 1].s0 - lista[q].s1) - (lista[p + 1].s0 - lista[p].s1))[0];
    const s = fijaEn(nivel, i) ?? (i === mayor && fijaEn(nivel, menos) ? {b: viga.b, h: vh} : null);
    if (!s || i === menos) return;
    const a = lista[i].s1, b = x.s0, t = `${nombreViga(nivel, s.b, s.h)} (${s.b.toFixed(2)}x${s.h.toFixed(2)})`;
    let xm = a + (b - a) * 0.3;
    const hx = Math.min(h * 0.4, ((b - a) * 0.5) / (t.length * 0.62)), medio = (t.length * hx * 0.62) / 2;
    // En el primer vano, después de la cota de 2h del confinamiento, que cruzaba el nombre.
    if (i === 0) xm = Math.max(xm, Math.min(a + 2 * s.h + medio + 0.15, b - medio - 0.15));
    // Con su texto y su tramo, como el rótulo general: así también se aparta de los traslapes y de sus cotas.
    const yDe = (v) => f(v) - s.h - bajaCorona(nivel, v) - h * 0.55, tFija = text(L.VIGAS, pt(xm, yDe(xm)), t, hx);
    prim.push(tFija);
    rotulosFijas.push({x: xm, medio, textos: [[tFija, yDe]], a, b});
  });
  let rotulosFijas = [], estribosDelTecho = null;
  const porCaraViga = Math.max(2, Math.ceil(armadoViga.barras / 2));
  // Materiales del diseño (f'c, fy y recubrimiento del proyecto) o, sin diseño, los del despacho.
  const materiales = primero?.materiales ?? {fc: CRITERIOS.concreto.vigas ?? 210, fy: CRITERIOS.acero?.fy ?? 4200, recubrimiento: rec};
  // Pata del gancho de 90° en los apoyos extremos: 12 db (E.060 7.1) o la del cuadro del despacho, dentro de la viga.
  const anclaje = anclajeConGancho(armadoViga.barra, materiales);
  const gancho = Math.min(anclaje.gancho, vhMenor - 2 * rec - 0.04); // el mismo tope que las barras del despiece (ganchoDe)
  // Marcas de los CORTES DE VIGAS (ver despieceViga): se ponen después del despiece para que sus números no
  // pisen las llamadas ni los traslapes.
  const marcasPendientes = [];
  let textosYa = [];
  const ponerMarcas = ({yTop, nivel, rotulos, cara}) => {
      const libre = (x) => postes.every((p) => x < p.a - 0.15 || x > p.b + 0.15);
      for (let i = 0; i < lista.length - 1; i++) {
        const a = lista[i].s1, b = lista[i + 1].s0, luz = b - a;
        const sec = {b: viga.b, h: vh, ...(fijaEn(nivel, i) ?? {})}, num = cortes(sec.b, sec.h, Boolean(sec.canal));
        if (!num || luz < 1.2) continue;
        const hT = altoEn(nivel, i), d = Math.min(Math.max(hT, 0.3), luz * 0.2);
        // Bajo la cota de 2h del primer apoyo, el número de abajo baja de la cota y de su texto.
        const enCota2h = (x) => i === 0 && x > cara - 0.05 && x < cara + 2 * altoEn(nivel, 0) + 0.05;
        const prims = (xm, n, soloArriba = false) => {
          const yt = yTop(xm), ext = 0.12, abajo = soloArriba ? 0 : bajaCorona(nivel, xm) + (enCota2h(xm) ? 0.12 + h * 0.75 : 0.12);
          return [line(L.COTAS_E, pt(xm, yt + ext), pt(xm, yt - hT - abajo)), text(L.COTAS_E, pt(xm, yt + ext + h * 0.2), n, h * 0.32),
            ...(soloArriba ? [] : [text(L.COTAS_E, pt(xm, yt - hT - abajo - h * 0.2), n, h * 0.32)])];
        };
        // Sin pisar ningún texto ya dibujado (despiece, traslapes, cotas): la primera posición libre de la lista.
        const sinTexto = (ps) => ps.filter((q) => q.type === "text").every((q) => { const c = cajaTextoSeparar(q); return !textosYa.some((o) => pisa(c, o, q.h * 0.2)); });
        const poner = (xs, n, soloArriba = false) => {
          const x = xs.find((xx) => sinTexto(prims(xx, n, soloArriba))) ?? xs[0];
          if (x === undefined) return false;
          const ps = prims(x, n, soloArriba);
          prim.push(...ps);
          for (const q of ps) if (q.type === "text") textosYa.push(cajaTextoSeparar(q));
          return true;
        };
        // Ni sobre el rótulo de la viga ni sobre el texto de la cota de 2h (va al medio de esa cota, a h de la cara).
        const fueraDeRotulo = (x) => !rotulos.some((r) => Math.abs(x - r.x) < r.medio + 0.15) && !(i === 0 && Math.abs(x - (cara + altoEn(nivel, 0))) < 0.3);
        const xi = [a + d, a + 0.75 * d, a + 0.5 * d, a + 1.25 * d, a + 1.5 * d].filter((x) => libre(x) && fueraDeRotulo(x));
        const xd = [b - d, b - 0.75 * d, b - 0.5 * d, b - 1.25 * d, b - 1.5 * d].filter((x) => libre(x) && fueraDeRotulo(x));
        // Centro: fuera del rótulo de la viga, que va al medio del vano donde se rotula.
        // El empalme del acero corrido va al centro del tramo (con su cota): la marca del centro va un poco
        // corrida, todavía en la zona central (bastones inferiores).
        const xc = [0.4, 0.6, 0.35, 0.65, 0.45, 0.55, 0.3, 0.7].map((f) => a + luz * f).filter((x) => libre(x) && !rotulos.some((r) => Math.abs(x - r.x) < r.medio + 0.15));
        poner(xi, num.apoyo);
        // Si el rótulo de la viga ocupa el centro, la marca va igual (el ingeniero siempre la pone), con su
        // número solo arriba para no cruzar el rótulo de abajo.
        if (!xc.some((x) => sinTexto(prims(x, num.centro))) || !xc.length) poner([0.4, 0.6, 0.45, 0.55].map((f) => a + luz * f).filter(libre), num.centro, true);
        else poner(xc, num.centro);
        poner(xd, num.apoyo);
      }
    
  };
  let rotulos = []; // rótulo de la viga del nivel que se está despiezando: las marcas de corte no lo cruzan
  const rotulosDeNivel = new Map(); // el del nivel, para el despiece que se dibuja después
  // El traslape de abajo va donde manda la norma (fuera de 2h, E.060 21.5.2.3): si su cota cae bajo el rótulo
  // de la viga, el rótulo se corre a un lado del traslape dentro de su tramo (las marcas de corte lo siguen).
  const bajarRotulo = (lista, p0, p1, textosCota) => {
    const piso = Math.min(...textosCota.map((t) => t.at[1] - t.h * (String(t.value).split("\\P").length + 0.4)));
    if (!Number.isFinite(piso)) return;
    for (const r of lista) {
      if (!r.textos || ![p0, p1].some((x) => Math.abs(x - r.x) < r.medio + 0.1)) continue;
      const tope = Math.max(...r.textos.map(([t]) => t.at[1] + t.h / 2));
      if (tope <= piso) continue;
      for (const [t] of r.textos) t.at = pt(t.at[0], t.at[1] - (tope - piso));
    }
  };
  const correrRotulo = (lista, p0, p1, nivel = ultimoNivel) => {
    for (const r of lista) {
      if (!r.textos || ![p0, p1].some((x) => Math.abs(x - r.x) < r.medio + 0.1)) continue;
      const lo = r.a + 2 * vhX(nivel, r.x) + 0.1 + r.medio, hi = r.b - 0.15 - r.medio;
      const x = [p1 + r.medio + 0.15, p0 - r.medio - 0.15].find((v) => v >= lo && v <= hi);
      if (x === undefined) continue;
      for (const [t, yDe] of r.textos) t.at = pt(x, yDe(x));
      r.x = x;
    }
  };
  // La cota de la zona de confinamiento (2h desde la cara del primer apoyo) va bajo la viga, donde va su
  // rótulo: el rótulo se corre a su derecha; si no cabe, baja un renglón.
  const librarConfinamiento = (lista0, nivel) => {
    const h0 = altoEn(nivel, 0), c0 = lista[0].s1, c1 = c0 + 2 * h0;
    if ((lista[1]?.s0 ?? xb) - c0 <= 2 * h0 + 0.3) return;
    for (const r of lista0) {
      if (!r.textos || r.x - r.medio > c1 + 0.08 || r.x + r.medio < c0 - 0.08) continue;
      const x = c1 + 0.12 + r.medio;
      if (x + r.medio <= r.b - 0.1) { r.x = x; for (const [t, f] of r.textos) t.at = pt(x, f(x)); }
      else for (const par of r.textos) { const f = par[1]; par[1] = (v) => f(v) - h * 1.05; par[0].at = pt(r.x, par[1](r.x)); }
    }
  };
  const despieceViga = (yTop, nivel = ultimoNivel) => {
    rotulosDeNivel.set(yTop, [...rotulos]);
    for (const xe of [xa + rec + 0.03, xb - rec - 0.03]) {
      const yt = yTop(xe), hv = vhX(nivel, xe);
      prim.push(line(L.ACERO_LONG, pt(xe, yt - rec), pt(xe, yt - rec - gancho)), line(L.ACERO_LONG, pt(xe, yt - hv + rec), pt(xe, yt - hv + rec + gancho)));
    }
    const cara = lista[0].s1, h0 = altoEn(nivel, 0);
    if ((lista[1]?.s0 ?? xb) - cara > 2 * h0 + 0.3) { const q = Math.max(bajaCorona(nivel, cara + 0.3), bajaCorona(nivel, cara + h0), bajaCorona(nivel, cara + 2 * h0)); prim.push(...cota(L.COTAS_E, pt(cara, yTop(cara) - h0 - q), pt(cara + 2 * h0, yTop(cara + 2 * h0) - h0 - q), -0.12, h * 0.3)); }
    // Marcas de los CORTES DE VIGAS en cada tramo, como el ingeniero: tres por tramo, con el número del corte
    // que se ve ahí (cuadroColumnas.js → numeracionCortes): apoyo · centro · apoyo = «1 · 2 · 1»; si el acero
    // no cambia, «1 · 1 · 1». La de apoyo a ~h de la cara (zona de bastones); la del centro, fuera del rótulo
    // de la viga; ninguna a menos de 0.15 m de una columneta.
    // Las marcas de corte se ponen al final, con el despiece ya dibujado (ponerMarcas).
    if (cortes) marcasPendientes.push({yTop, nivel, rotulos: [...rotulos], cara});
    // La llamada del acero (corrido, ganchos, empalmes) va en el detalle de la sección: bajo la viga
    // chocaba con el texto de estribos y el del muro (visto en el visor real).
  };

  // ---- Despiece del acero de cada viga, como lo dibuja el ingeniero en la elevación ----
  //  - Bastones superiores en cada apoyo y del tramo abajo (diseno/viga.js: largo desde la cara con la regla de
  //    la E.060 12.10–12.12), con su largo desde la cara acotado y la llamada «n Ø barra L=corte» (el largo de
  //    corte, con la pata del gancho si la lleva). En un apoyo interior la barra cruza la columna: una sola.
  //  - Anclaje en los apoyos extremos: hasta la cara más distante del núcleo de la columna con gancho de 90°
  //    (E.060 21.7.2.3 y 12.12.1; ℓdg de 12.5.2): si la columna no da ℓdg, queda un aviso.
  //  - Empalmes por traslape del acero corrido (12.15, clase B, el valor del cuadro de empalmes de la lámina)
  //    solo donde la varilla de 9 m no alcanza: arriba en el tercio central y abajo junto a los apoyos, siempre
  //    fuera de los nudos y de 2h desde la cara (21.5.2.3).
  // Se dibuja al final, con todos los textos del pórtico ya puestos: cada grupo (cota y llamada) toma el primer
  // renglón libre hacia afuera de la viga, para no encimarse con lo que ya está (cajas de separarTextos.js).
  const despieces = [], avisosDespiece = [], barrasDespiece = [];
  // Separación de estribos en un traslape: min(d/4, 0.15 m) (E.060 21.5.2.3), redondeada hacia abajo a 2.5 cm.
  const estriboTraslape = (alto, recubrimiento) => {
    const d = peralteEfectivo(alto, 1, recubrimiento), s = Math.floor(Math.min(d / 4, 0.15) * 40 + 1e-9) / 40;
    const t = Math.abs(s * 100 - Math.round(s * 100)) < 1e-6 ? s.toFixed(2) : s.toFixed(3);
    return {d, s, texto: `Estr. @${t}`, nota: `Estr. @${t} en traslapes (d/4 y 0.15)`};
  };
  let ocupadas = null, lineas = null;
  const ESTRIBO_DB = 0.0095;
  // Choques del despiece. Los ejes se cruzan siempre (la llamada de un apoyo interior va sobre su eje);
  // una línea del despiece solo choca con las de la estructura y las cotas, no con la cobertura ni el muro.
  const SIN_CHOQUE = new Set([L.EJES]);
  // Las líneas de una cota pueden cruzar otra cota (como en el plano del ingeniero), no la estructura: columnas,
  // sus estribos, vigas y cimiento. Las marcas a 45° de los extremos tocan la cara de la columna por definición.
  const LINEAS_QUE_CHOCAN = new Set([L.COLUMNAS, L.ESTRIBOS, L.VIGAS, L.CIMIENTO, L.ZAPATAS, L.PLATEA]);
  const marcas = new WeakSet();
  const segmentosDe = (p) => {
    if (p.type === "line") return [{a: p.a, b: p.b, layer: p.layer}];
    if (p.type !== "pline" || !p.points?.length) return [];
    const q = p.closed ? [...p.points, p.points[0]] : p.points;
    return q.slice(1).map((b, k) => ({a: q[k], b, layer: p.layer}));
  };
  // Rectángulo del texto en sus ejes locales (girado con él): la caja alineada de un texto inclinado es mucho
  // más grande que la letra y lo cruzaría su propia cota.
  const cajaLocal = (p) => ({...cajaTextoSeparar({...p, at: [0, 0], rot: 0}), at: p.at, ang: ((p.rot ?? 0) * Math.PI) / 180});
  const cruzaTexto = ({a, b}, t) => {
    const c = Math.cos(t.ang), s = Math.sin(t.ang);
    const loc = ([x, y]) => { const dx = x - t.at[0], dy = y - t.at[1]; return [dx * c + dy * s, -dx * s + dy * c]; };
    const [p, q] = [loc(a), loc(b)], d = [q[0] - p[0], q[1] - p[1]];
    let t0 = 0, t1 = 1; // Liang–Barsky: tramo de la línea dentro del rectángulo
    for (const [pk, qk] of [[-d[0], p[0] - t.x0], [d[0], t.x1 - p[0]], [-d[1], p[1] - t.y0], [d[1], t.y1 - p[1]]]) {
      if (Math.abs(pk) < 1e-12) { if (qk <= 1e-9) return false; continue; }
      const r = qk / pk;
      if (pk < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 >= t1) return false;
    }
    return (t1 - t0) * Math.hypot(d[0], d[1]) > 1e-4;
  };
  const cruzaLinea = (u, v) => {
    const r = [u.b[0] - u.a[0], u.b[1] - u.a[1]], s = [v.b[0] - v.a[0], v.b[1] - v.a[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return false;
    const w = [v.a[0] - u.a[0], v.a[1] - u.a[1]], t = (w[0] * s[1] - w[1] * s[0]) / den, k = (w[0] * r[1] - w[1] * r[0]) / den;
    return t > 1e-4 && t < 1 - 1e-4 && k > 1e-4 && k < 1 - 1e-4;
  };
  const cajaDe = (sg) => ({x0: Math.min(sg.a[0], sg.b[0]), x1: Math.max(sg.a[0], sg.b[0]), y0: Math.min(sg.a[1], sg.b[1]), y1: Math.max(sg.a[1], sg.b[1])});
  const pisa = (a, b, g) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.y0 < b.y1 + g && a.y1 > b.y0 - g;
  const choques = (prims) => {
    const textos = prims.filter((p) => p.type === "text").map((p) => ({caja: cajaTextoSeparar(p), local: cajaLocal(p), h: p.h}));
    const propias = prims.flatMap(segmentosDe), largas = prims.filter((p) => !marcas.has(p)).flatMap(segmentosDe);
    // Un texto encimado o cruzado no se lee: pesa 10. Una línea de cota que pasa por una columneta pegada a la
    // columna (bajo la viga no hay otro sitio) pesa 1: entre renglones así gana el más cercano a la viga.
    let n = 0;
    // Entre los textos del mismo grupo también: separarTextos.js movería después la llamada (capa movible) que
    // quede pegada al número de su cota, y en una viga inclinada la metía dentro de la viga.
    textos.forEach((t, i) => { n += 10 * textos.slice(i + 1).filter((o) => pisa(t.caja, o.caja, Math.max(t.h, o.h) * 0.2)).length; });
    for (const t of textos) {
      n += 10 * ocupadas.filter((o) => pisa(t.caja, o.caja, t.h * 0.2)).length;
      n += 10 * [...lineas.filter((sg) => pisa(cajaDe(sg), t.caja, 0)), ...propias].filter((sg) => cruzaTexto(sg, t.local)).length;
    }
    for (const sg of largas) {
      const c = cajaDe(sg);
      n += 10 * ocupadas.filter((o) => pisa(c, o.caja, 0) && cruzaTexto(sg, o.local)).length;
      n += lineas.filter((o) => LINEAS_QUE_CHOCAN.has(o.layer) && pisa(c, cajaDe(o), 0) && cruzaLinea(sg, o)).length;
    }
    return n;
  };
  const dibujarDespiece = (nivel, yTop) => {
    const nT = lista.length - 1, quiebre = yTop === y && dosAguas;
    const A = lista.slice(1).map((x, i) => (armados && x.s0 - lista[i].s1 > 0.3 ? armados(nivel, lista[i].c, x.c) : null));
    const util = (q, a) => (a && !a.corto && q?.n > 0 && q.largo > 0 ? q : null);
    const mat = A.find(Boolean)?.materiales ?? materiales;
    const alto = (x) => altoEn(nivel, vanoDe(x));
    const ySup = (x) => yTop(x) - rec, yInf = (x) => yTop(x) - alto(x) + rec;
    // En un pórtico alto (1/75), ya con la letra mínima impresa: al crecer después, las llamadas se encimaban.
    const hc = Math.max(0.09, h * 0.3, T + df > 16 ? 0.1325 : 0), paso = 2.7 * hc;
    // Puntos de una barra entre x0 y x1 (con el quiebre de la cumbrera) y su largo a lo largo de la viga.
    const pasos = (x0, x1) => [x0, ...(quiebre && xr > x0 + 1e-6 && xr < x1 - 1e-6 ? [xr] : []), x1];
    const largoDe = (x0, x1, f) => { const p = pasos(x0, x1); return p.slice(1).reduce((s, x, k) => s + Math.hypot(x - p[k], f(x) - f(p[k])), 0); };
    const barraEn = (x0, x1, f, dy) => pline(L.ACERO_LONG, pasos(x0, x1).map((x) => pt(x, f(x) + dy)));
    const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
    if (!ocupadas) {
      ocupadas = prim.filter((p) => p.type === "text" && String(p.value ?? "").trim()).map((p) => ({caja: cajaTextoSeparar(p), local: cajaLocal(p), valor: p.value}));
      lineas = prim.filter((p) => !SIN_CHOQUE.has(p.layer)).flatMap(segmentosDe);
    }
    // grupo(off): primitivas del grupo con su cota a `off` de la viga (+ arriba, − abajo). Se queda con el primer
    // renglón sin choques: ningún texto del grupo pisa otro texto ni lo cruza una línea (las de su propia cota
    // incluidas) y ninguna línea del grupo cruza un texto, una columna, sus estribos, una viga u otra cota
    // (en un pórtico a dos aguas las cotas de abajo bajaban varios renglones y cruzaban la columna).
    // grupo: una función o varias (la misma llamada en otro sitio de la barra); por renglón se prueban todas.
    // Lo que cuelga de esta viga no baja a la franja sobre el piso de abajo: ahí van las llamadas de la viga de
    // ese piso, que se dibuja después y quedaba encimada (ILO 5, pórtico G).
    const FRANJA_PISO = 0.8, invadeAbajo = (p) => nivel > 0 && p.type === "text" && p.at[1] - p.h * String(p.value).split("\\P").length < pisos[nivel] + FRANJA_PISO;
    const elegir = (grupo, arriba, base = 0.14) => {
      let mejor = null;
      const variantes = [grupo].flat();
      for (let r = 0; r <= 8 && mejor?.n !== 0; r++) for (const g of variantes) {
        const prims = g((base + r * paso) * (arriba ? 1 : -1)), n = choques(prims) + (arriba ? 0 : 10 * prims.filter(invadeAbajo).length);
        if (!mejor || n < mejor.n) mejor = {prims, n};
        if (!n) break;
      }
      return mejor;
    };
    const colocar = (grupo, arriba, base = 0.14, mejor = elegir(grupo, arriba, base)) => {
      prim.push(...mejor.prims);
      for (const p of mejor.prims) {
        if (p.type === "text") ocupadas.push({caja: cajaTextoSeparar(p), local: cajaLocal(p), valor: p.value});
        else lineas.push(...segmentosDe(p));
      }
      return mejor.n === 0;
    };
    // Normal hacia arriba de la viga en x (perpendicular a su pendiente), como la usa cota().
    const normal = (f, x) => { const a = Math.atan2(f(x + 0.05) - f(x - 0.05), 0.1); return [-Math.sin(a), Math.cos(a), (a * 180) / Math.PI]; };
    // Texto a `dist` de la viga (perpendicular, el mismo sentido que la cota) y girado con ella.
    const textoAfuera = (f, x, dist, valor) => { const [nx, ny, ang] = normal(f, x); return text(L.ESTRIBOS, pt(x + nx * dist, f(x) + ny * dist), valor, hc, Math.round(ang * 10) / 10); };
    // Cotas desde la cara (sobre la línea f de la viga) y la llamada centrada en xLl, un renglón más afuera.
    // afuera: el número de la cota va fuera de ella, del lado opuesto a la cara del apoyo (como en una cota corta),
    // cuando en su centro lo cruza una columneta pegada a la columna.
    const caras = lista.flatMap((x) => [x.s0, x.s1]);
    const lejosDeCara = (p, q) => (Math.min(...caras.map((c) => Math.abs(c - q))) >= Math.min(...caras.map((c) => Math.abs(c - p))) ? 1 : -1);
    const grupoBarra = (cotas, f, xLl, llamada, afuera = false, oblicua = true) => (off) => {
      const s = Math.sign(off), out = [];
      for (const [p, q] of cotas) if (q - p > 0.04) out.push(...cotaDespiece(pt(p, f(p)), pt(q, f(q)), off, f2(q - p), afuera ? lejosDeCara(p, q) : 0, oblicua));
      if (llamada) out.push(textoAfuera(f, xLl, off + s * 2.0 * hc, llamada));
      return out;
    };
    const variantesBarra = (cotas, f, xs, llamada) => [true, false].flatMap((oblicua) => [false, true].flatMap((afuera) => xs.map((xx) => grupoBarra(cotas, f, xx, llamada, afuera, oblicua))));
    // Coloca la barra: sus cotas y su llamada en un renglón. Si en ninguno caben juntas sin cruces (viga inclinada con
    // bastones de apoyo y de tramo que se traslapan), cada cota y la llamada buscan su propio renglón.
    const colocarBarra = (cotas, f, xs, llamada, arriba) => {
      const junto = elegir(variantesBarra(cotas, f, xs, llamada), arriba);
      if (junto.n < 10) return colocar(null, arriba, 0.14, junto);
      const antes = [prim.length, ocupadas.length, lineas.length];
      let n = 0;
      for (const cota of [...cotas.filter(([p, q]) => q - p > 0.04), null]) {
        const m = elegir(cota ? variantesBarra([cota], f, xs.slice(0, 1), null) : xs.map((xx) => (off) => [textoAfuera(f, xx, off + Math.sign(off) * 0.5 * hc, llamada)]), arriba);
        n += m.n;
        colocar(null, arriba, 0.14, m);
      }
      if (n < junto.n) return n === 0;
      [prim, ocupadas, lineas].forEach((xs2, i) => { xs2.length = antes[i]; });
      return colocar(null, arriba, 0.14, junto);
    };
    // Cota del despiece: la de la lámina con su número 0.2 alturas más afuera (en el visor la letra tocaba la línea).
    // lado: 0 centrado; +1 / −1 el número pasa más allá de q / de p, a lo largo de la cota.
    // En una viga inclinada las líneas de extensión van verticales (cota oblicua): perpendiculares a la viga se
    // metían en la columneta pegada a la columna y cruzaban sus estribos. La línea de cota sigue paralela a la
    // viga, a la misma distancia `off`: solo se corre a lo largo de sí misma (t = off·uy/ux).
    // oblicua = false deja la cota alineada (extensión perpendicular): los grupos prueban las dos.
    const cotaDespiece = (p, q, off, etiqueta, lado = 0, oblicua = true) => cota(L.COTAS_E, p, q, off, hc, etiqueta).map((e, k) => {
      const lc = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, vx = (q[0] - p[0]) / lc, vy = (q[1] - p[1]) / lc;
      const t = oblicua && Math.abs(vy) > 1e-6 && vx > 1e-6 ? (off * vy) / vx : 0, mover = ([x, yy]) => pt(x + vx * t, yy + vy * t);
      if (k === 0 || k === 1) {
        const o = k === 0 ? p : q, alto = off / (vx || 1) + Math.sign(off) * 0.4 * hc;
        return t ? line(e.layer, o, pt(o[0], o[1] + alto)) : e;
      }
      if (e.type === "line") e = {...e, a: mover(e.a), b: mover(e.b)};
      if (k === 3 || k === 4) marcas.add(e); // las dos marcas (cota(): extensión, extensión, línea, marca, marca, texto)
      if (e.type !== "text") return e;
      e = {...e, at: mover(e.at)};
      // Hacia afuera y perpendicular a la cota: en una viga inclinada, correrlo en vertical lo acercaba a sus
      // líneas de extensión y un texto más ancho que la cota quedaba cruzado por ellas.
      // Con dos renglones el centro se corre afuera lo que crece el texto (cajaTexto: 1.45 h por renglón).
      const renglones = String(e.value).split("\\P").length;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, sep = Math.sign(off) * (0.25 + (renglones > 1 ? 0.5 : 0) + 0.725 * (renglones - 1)) * hc;
      const c0 = cajaTextoSeparar({...e, at: [0, 0], rot: 0}), corre = lado ? lado * (l / 2 + (c0.x1 - c0.x0) / 2 + 0.3 * hc) : 0;
      return {...e, at: pt(e.at[0] - uy * sep + ux * corre, e.at[1] + ux * sep + uy * corre)};
    });
    const anclajeDe = (barra) => anclajeConGancho(barra, mat);
    const ganchoDe = (barra) => Math.min(anclajeDe(barra).gancho, vhMenor - 2 * rec - 0.04);
    // Columna extrema: ¿da ℓdg hasta la cara más distante de su núcleo? (E.060 21.7.2.3 y 12.5.2)
    const revisarAnclaje = (j, barra) => {
      const disponible = lista[j].s1 - lista[j].s0 - rec - ESTRIBO_DB, ldg = anclajeDe(barra).ldg;
      if (disponible < ldg - 0.005) avisosDespiece.push(`Pórtico ${eje.nombre}, apoyo ${lista[j].cruce || lista[j].c.eje}: la columna da ${f2(disponible)} m para anclar el Ø${barra} con gancho y ℓdg = ${f2(ldg)} m (E.060 12.5.2 y 21.7.2.3): ensanchar la columna o revisar el anclaje.`);
    };
    // Barras de apoyo (arriba o abajo): una por apoyo; un bastón que llega a la mitad de la luz se une con el
    // del apoyo siguiente (cruza el tramo).
    const deApoyos = (cual) => {
      const barras = [];
      for (let j = 0; j <= nT; j++) {
        const L_ = j > 0 ? util(A[j - 1]?.[cual].der, A[j - 1]) : null, R_ = j < nT ? util(A[j]?.[cual].izq, A[j]) : null;
        if (!L_ && !R_) continue;
        const q = [L_, R_].filter(Boolean).sort((m, k) => k.As - m.As)[0];
        const ld = (b) => longitudDesarrollo(b, {...mat, superior: cual === "sup"});
        const fL = lista[j].s0, fR = lista[j].s1;
        const x0 = j === 0 ? xa + rec + 0.06 : L_ ? fL - L_.largo : Math.min(fL, fR - ld(R_.barra));
        const x1 = j === nT ? xb - rec - 0.06 : R_ ? fR + R_.largo : Math.max(fR, fL + ld(L_.barra));
        const cotas = [...(L_ ? [[x0, fL]] : []), ...(R_ ? [[fR, x1]] : [])];
        const prev = barras.at(-1);
        if (prev && prev.x1 >= x0 - 0.02 && prev.barra === q.barra) Object.assign(prev, {x1, n: Math.max(prev.n, q.n), cotas: [...prev.cotas, ...cotas], ganchoDer: j === nT, apoyos: [...prev.apoyos, j]});
        else barras.push({x0, x1, n: q.n, barra: q.barra, cotas, ganchoIzq: j === 0, ganchoDer: j === nT, apoyos: [j]});
      }
      return barras;
    };
    // Tramos con bastón en cada cara: el empalme del corrido se busca fuera de ellos (se lee mejor).
    const conBaston = {sup: [], inf: []};
    const dibujarApoyos = (cual) => {
      const arriba = cual === "sup", f = arriba ? ySup : yInf, dy = arriba ? -0.05 : 0.09, borde = arriba ? yTop : (x) => yTop(x) - alto(x) - bajaCorona(nivel, x);
      for (const b of deApoyos(cual)) {
        const g = ganchoDe(b.barra), yb = (x) => f(x) + dy;
        prim.push(barraEn(b.x0, b.x1, f, dy));
        conBaston[cual].push([b.x0, b.x1]);
        for (const [usa, x] of [[b.ganchoIzq, b.x0], [b.ganchoDer, b.x1]]) if (usa) prim.push(line(L.ACERO_LONG, pt(x, yb(x)), pt(x, yb(x) + (arriba ? -g : g))));
        if (b.ganchoIzq) revisarAnclaje(0, b.barra);
        if (b.ganchoDer) revisarAnclaje(nT, b.barra);
        const corte = largoDe(b.x0, b.x1, f) + (b.ganchoIzq ? g : 0) + (b.ganchoDer ? g : 0);
        const interior = b.apoyos.find((j) => j > 0 && j < nT);
        const xLl = interior !== undefined ? lista[interior].sn : (Math.max(b.x0, lista[0].s1) + Math.min(b.x1, lista[nT].s0)) / 2;
        const llamada = `${b.n}Ø${b.barra} L=${f2(corte)}`;
        // Sobre el eje del apoyo interior la llamada puede caer sobre la columna de arriba: si choca, va sobre
        // la parte de la barra que entra en cada tramo.
        const otros = b.cotas.filter(([p, q]) => q - p > 0.3).map(([p, q]) => (p + q) / 2);
        colocarBarra(b.cotas, borde, [xLl, ...otros], llamada, arriba);
        barrasDespiece.push({nivel, cara: arriba ? "superior" : "inferior", tipo: "bastón de apoyo", n: b.n, barra: b.barra, desde: r4(b.x0), hasta: r4(b.x1), largoCorte: r4(corte),
          desdeCara: b.cotas.map(([p, q]) => Number(f2(q - p))), gancho: b.ganchoIzq || b.ganchoDer ? r4(g) : 0, llamada});
      }
    };
    dibujarApoyos("sup");
    // Bastón inferior del tramo, centrado, con la distancia de cada cara al corte acotada.
    A.forEach((a, i) => {
      const q = util(a?.inf.med, a);
      if (!q) return;
      const fa = lista[i].s1, fb = lista[i + 1].s0, Lq = Math.min(q.largo, fb - fa), x0 = (fa + fb - Lq) / 2, x1 = (fa + fb + Lq) / 2;
      prim.push(barraEn(x0, x1, yInf, 0.05));
      conBaston.inf.push([x0, x1]);
      const corte = largoDe(x0, x1, yInf), llamada = `${q.n}Ø${q.barra} L=${f2(corte)}`;
      colocarBarra([[fa, x0], [x1, fb]], (x) => yTop(x) - alto(x) - bajaCorona(nivel, x), [(fa + fb) / 2], llamada, false);
      barrasDespiece.push({nivel, cara: "inferior", tipo: "bastón del tramo", n: q.n, barra: q.barra, desde: r4(x0), hasta: r4(x1), largoCorte: r4(corte), desdeCara: [Number(f2(x0 - fa)), Number(f2(fb - x1))], gancho: 0, llamada});
      // Un bastón del tramo no se empalma en el centro de la luz (máxima tracción positiva, E.060 12.15.1):
      // si pasa de la varilla comercial, lo decide el ingeniero.
      if (corte > LARGO_VARILLA + 1e-6) avisosDespiece.push(`Pórtico ${eje.nombre}: el bastón inferior ${llamada} pasa de una varilla de ${LARGO_VARILLA} m; no conviene empalmarlo en el centro de la luz (E.060 12.15.1): pásalo como corrido o decide el empalme.`);
    });
    dibujarApoyos("inf");
    // Empalmes del acero corrido donde la varilla comercial no alcanza (de izquierda a derecha).
    const corr = A.find((a) => a && !a.corto)?.corridas ?? {n: porCaraViga, barra: armadoViga.barra};
    const xs = xa + rec + 0.03, xe = xb - rec - 0.03;
    const quitar = (intervalos, huecos) => huecos.reduce((partes, [b0, b1]) => partes.flatMap(([p, q]) => [[p, Math.min(q, b0)], [Math.max(p, b1), q]]).filter(([p, q]) => q > p), intervalos);
    const nudosEnViga = prim.filter((p) => p.layer === L.COLUMNAS && (p.type === "pline" || p.type === "line")).map((p) => {
      const q = p.points ?? [p.a, p.b], X = q.map((v) => v[0]), Y = q.map((v) => v[1]);
      return {x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y)};
    }).filter((b) => {
      const xc = (b.x0 + b.x1) / 2;
      return xc > xs && xc < xe && b.x1 - b.x0 < 1.5 && b.y0 <= yTop(xc) + 0.05 && b.y1 >= yTop(xc) - alto(xc) - 0.05;
    }).map((b) => [b.x0 - 0.3, b.x1 + 0.3]); // 0.30: tampoco el texto del traslape (más ancho que él) la cruza
    for (const arriba of [true, false]) {
      const f = arriba ? ySup : yInf, Ls = longitudTraslape(corr.barra, {...mat, superior: arriba}).largo;
      if (largoDe(xs, xe, f) + 2 * gancho <= LARGO_VARILLA + 1e-6) continue;
      const zonas = [], amplias = []; // amplias: todo lo que está fuera de 2h de cada cara
      A.forEach((a, i) => {
        const fa = lista[i].s1, fb = lista[i + 1].s0, ln = fb - fa, h2 = 2 * altoEn(nivel, i);
        if (!a || a.corto || ln < 2 * h2 + Ls) return;
        amplias.push([fa + h2, fb - h2]);
        if (arriba) { zonas.push([fa + Math.max(ln / 3, h2), fb - Math.max(ln / 3, h2)]); return; }
        const junto = [[fa + h2, fa + ln / 4], [fb - ln / 4, fb - h2]].filter(([p, q]) => q - p >= Ls - 1e-6);
        zonas.push(...(junto.length ? junto : [[fa + h2, fb - h2]]));
      });
      // Ni sobre una columna o columneta que llega a la viga entre los apoyos (la del muro del nivel de arriba):
      // ahí también hay un nudo (E.060 21.5.2.3) y el texto del traslape la cruzaría.
      const zonasLibres = quitar(zonas, nudosEnViga);
      zonas.length = 0; zonas.push(...zonasLibres.filter(([p, q]) => q - p >= Ls - 1e-6));
      const reservas = quitar(amplias, nudosEnViga).filter(([p, q]) => q - p >= Ls - 1e-6);
      // Hasta dónde llega una varilla que empieza en s con largo útil `cap` (bisección sobre el largo real).
      const alcance = (s, cap) => { let lo = s, hi = xe; if (largoDe(s, xe, f) <= cap) return xe; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (largoDe(s, m, f) <= cap) lo = m; else hi = m; } return lo; };
      let s = xs, cap = LARGO_VARILLA - gancho;
      for (let vuelta = 0; vuelta < 20 && largoDe(s, xe, f) + gancho > cap + 1e-6; vuelta++) {
        const hasta = alcance(s, cap);
        // Zonas sin bastón primero; si ninguna alcanza, cualquiera de las permitidas.
        // Ni bajo el rótulo de la viga (abajo): su cota lo cruzaba al ir solo con corridas (sin bastones).
        const evitar = [...conBaston[arriba ? "sup" : "inf"], ...(arriba ? [] : (rotulosDeNivel.get(yTop) ?? []).map((r) => [r.x - r.medio, r.x + r.medio]))];
        const libres = zonas.flatMap(([z0, z1]) => evitar.reduce((partes, [b0, b1]) => partes.flatMap(([p, q]) => [[p, Math.min(q, b0 - 0.25)], [Math.max(p, b1 + 0.25), q]]).filter(([p, q]) => q - p >= Ls - 1e-6), [[z0, z1]]));
        // Cada zona da su traslape más lejano (la varilla rinde más) y otros corridos hacia atrás de 0.25 en 0.25.
        const en = (lista) => lista.flatMap(([z0, z1]) => {
          const p1 = Math.min(z1, hasta), out = [];
          for (let k = 0; k < 12 && p1 - k * 0.25 - Ls >= z0 - 1e-6; k++) out.push([p1 - k * 0.25 - Ls, p1 - k * 0.25, k]);
          return out;
        }).filter(([p0]) => p0 > s + 0.5);
        // Antes en zonas sin bastón (se lee mejor), pero sin perder alcance: el más lejano manda, y a igual
        // alcance el que no tiene bastón.
        const clave = (o) => o.slice(0, 2).map(r4).join();
        const sinBaston = new Set(en(libres).map(clave));
        // El tercio central es lo habitual, no lo exigido: si ahí no entra el traslape, vale cualquier sitio
        // fuera de 2h de la cara (E.060 21.5.2.3), que es el límite de la norma.
        const habituales = [...en(libres), ...en(zonas)];
        const opciones = [...new Map((habituales.length ? habituales : en(reservas)).map((o) => [clave(o), o])).values()]
          .sort((m, q) => q[1] - m[1] || sinBaston.has(clave(q)) - sinBaston.has(clave(m)));
        if (!opciones.length) { avisosDespiece.push(`Pórtico ${eje.nombre}: el acero corrido ${arriba ? "superior" : "inferior"} pasa de una varilla de ${LARGO_VARILLA} m y no hay tramo donde empalmarlo fuera de 2h (E.060 21.5.2.3): decide el empalme.`); break; }
        // Sobre una viga canal la cota parte del borde del labio, no de la cara del núcleo.
        const borde = arriba ? (x) => { const q = fijaEn(nivel, vanoDe(x))?.canal; return yTop(x) + (q ? q.alto - q.nucleo.h : 0); } : (x) => yTop(x) - alto(x) - bajaCorona(nivel, x);
        // En todo el traslape los estribos van a no más de d/4 ni de 0.15 m (E.060 21.5.2.3): se anota bajo la cota,
        // porque ahí la distribución de la viga suele ir a «Rto.@0.25».
        const grupoTraslape = (p0, p1) => {
          const xm = (p0 + p1) / 2, est = estriboTraslape(alto(xm), mat.recubrimiento ?? rec);
          // Un solo texto de dos renglones (la cota no se mueve después): «TRASLAPE 0.95» y «Estr. @0.15».
          return {est, g: [true, false].map((oblicua) => (off) => cotaDespiece(pt(p0, borde(p0)), pt(p1, borde(p1)), off, `TRASLAPE ${f2(Ls)}\\P${est.texto}`, 0, oblicua))};
        };
        // El más lejano (la varilla rinde: menos empalmes) cuyo texto nadie cruza ni pisa (choques < 10: a lo más
        // su cota pasa por una columneta); si todos chocan, el de menos choques.
        // Abajo, las líneas de la cota no bajan por el rótulo de la viga: esas opciones quedan de reserva.
        const rotulosAqui = arriba ? [] : rotulosDeNivel.get(yTop) ?? [];
        const cruzaRotulo = (p0, p1) => rotulosAqui.some((r) => [p0, p1].some((x) => Math.abs(x - r.x) < r.medio + 0.1));
        let elegido = null, reserva = null;
        for (const [p0, p1] of opciones) {
          const t = grupoTraslape(p0, p1), m = elegir(t.g, arriba, 0.14);
          if (cruzaRotulo(p0, p1)) { if (!reserva || m.n < reserva.m.n) reserva = {p0, p1, t, m}; continue; }
          if (!elegido || m.n < elegido.m.n) elegido = {p0, p1, t, m};
          if (m.n < 10) { elegido = {p0, p1, t, m}; break; }
        }
        elegido ??= reserva;
        if (elegido && cruzaRotulo(elegido.p0, elegido.p1)) correrRotulo(rotulosAqui, elegido.p0, elegido.p1, nivel);
        const {p0, p1, t: {est}} = elegido;
        prim.push(barraEn(p0, p1, f, arriba ? -0.03 : 0.03));
        const antes = prim.length;
        colocar(null, arriba, 0.14, elegido.m);
        // Sin lugar a los lados del traslape dentro del tramo: el rótulo baja bajo el texto del traslape.
        if (cruzaRotulo(p0, p1)) bajarRotulo(rotulosAqui, p0, p1, prim.slice(antes).filter((q) => q.type === "text"));
        barrasDespiece.push({nivel, cara: arriba ? "superior" : "inferior", tipo: "empalme", n: corr.n, barra: corr.barra, desde: r4(p0), hasta: r4(p1), largo: Ls, llamada: `TRASLAPE ${f2(Ls)}`,
          estribos: {s: est.s, d: r4(est.d), texto: est.texto, regla: "E.060 21.5.2.3"}});
        s = p0; cap = LARGO_VARILLA;
      }
    }
    // El acero corrido también se ancla con gancho en los apoyos extremos.
    revisarAnclaje(0, corr.barra); revisarAnclaje(nT, corr.barra);
  };

  // ---- Viga (sigue el perfil del techo) con su acero ----
  const porVano = hayFijas(ultimoNivel);
  prim.push(pline(L.VIGAS, [...perfil(xa, xb, 0), ...(porVano ? fondo(ultimoNivel, perfil) : perfil(xa, xb, -vh)).reverse()], true));
  prim.push(pline(L.ACERO_LONG, perfil(xa + rec, xb - rec, -rec)), ...(porVano ? inferiorPorPeralte(ultimoNivel, perfil) : [pline(L.ACERO_LONG, perfil(xa + rec, xb - rec, -vh + rec))]));
  for (let i = 0; i < lista.length - 1; i++) {
    const a = lista[i].s1, b = lista[i + 1].s0;
    if (b - a < 0.2) continue;
    for (const xx of posicionesEstribos(distribucionEn(ultimoNivel, i), b - a)) prim.push(line(L.ESTRIBOS, pt(a + xx, y(a + xx) - (porVano ? altoEn(ultimoNivel, i) : vh) + rec * 0.6), pt(a + xx, y(a + xx) - rec * 0.6)));
  }
  const tramo0 = {a: lista[0].s1, b: lista[1]?.s0 ?? xb};
  const xl = dosAguas ? (tramo0.a + xr) / 2 : (tramo0.a + tramo0.b) / 2;
  const enXl = {b: viga.b, h: vh, ...(fijaEn(ultimoNivel, vanoDe(xl)) ?? {})};
  rotularFijas(ultimoNivel, y, vanoDe(xl));
  const tNombre = text(L.VIGAS, pt(xl, y(xl) - enXl.h - bajaCorona(ultimoNivel, xl) - h * 0.55), `${nombreViga(ultimoNivel, enXl.b, enXl.h)} (${enXl.b.toFixed(2)}x${enXl.h.toFixed(2)})`, h * 0.45);
  const tEstribos = text(L.ESTRIBOS, pt(xl, y(xl) - enXl.h - bajaCorona(ultimoNivel, xl) - h * 1.15), textoEstribos(V.estribo, distribucionEn(ultimoNivel, vanoDe(xl))), h * 0.3);
  // Vano corto (caseta de 1.50 m entre caras): en un renglón la llamada de estribos pisaba las dos columnas.
  if (!dosAguas && tramo0.b - tramo0.a < 2.2) {
    tEstribos.value = tEstribos.value.replace(", Rto.", ",\\PRto.");
    if (/\\P/.test(tEstribos.value)) tEstribos.at = [tEstribos.at[0], r4(tEstribos.at[1] - h * 0.25)];
  }
  prim.push(tNombre, tEstribos);
  estribosDelTecho = tEstribos;
  // Con sus textos y su tramo: si el traslape de abajo cae bajo el rótulo, el rótulo se corre (correrRotulo).
  rotulos = [...rotulosFijas.splice(0), {x: xl, medio: Math.max(tNombre.value.length * h * 0.45, tEstribos.value.length * h * 0.3) * 0.62 / 2,
    textos: [[tNombre, (x) => y(x) - enXl.h - bajaCorona(ultimoNivel, x) - h * 0.55], [tEstribos, (x) => y(x) - enXl.h - bajaCorona(ultimoNivel, x) - h * 1.15]], a: tramo0.a, b: dosAguas ? Math.min(tramo0.b, xr) : tramo0.b}];
  // En el techo inclinado el rótulo sigue la pendiente: horizontal cruzaba la viga.
  if (dosAguas) for (const t of [tNombre, tEstribos]) t.rot = (Math.atan(sL) * 180) / Math.PI;
  librarConfinamiento(rotulos, ultimoNivel);
  // Viga canal: sobre el núcleo se ven el labio y el ala; en la elevación, su borde de arriba y el fondo de la canal.
  const canalesTecho = lista.slice(1).map((c, i) => ({a: i === 0 ? xa : lista[i].s0, b: i === lista.length - 2 ? xb : c.s1, s: fijaEn(ultimoNivel, i)})).filter((q) => q.s?.canal);
  for (const {a, b, s} of canalesTecho) {
    const labio = s.canal.alto - s.canal.nucleo.h;
    prim.push(pline(L.VIGAS, [pt(a, y(a)), pt(a, y(a) + labio), pt(b, y(b) + labio), pt(b, y(b))], false));
    prim.push(line(L.VIGAS, pt(a, y(a) + labio - s.canal.ala.e), pt(b, y(b) + labio - s.canal.ala.e)));
  }
  if (canalesTecho.length) {
    const q = canalesTecho.reduce((m, c) => (c.b - c.a > m.b - m.a ? c : m)), rotulo = `CANAL (VER CORTE)${q.s.pendiente ? " - PENDIENTE" : ""}`;
    // Al comienzo del vano: el centro es del traslape superior y su cota.
    const hx = Math.min(h * 0.3, ((q.b - q.a) * 0.32) / (rotulo.length * 0.62)), x0 = q.a + 0.1;
    prim.push(text(L.VIGAS, pt(x0, y(x0) + q.s.canal.alto - q.s.canal.nucleo.h + hx * 0.7), rotulo, hx, 0, "izq"));
  }
  despieceViga(y, ultimoNivel);
  despieces.push([pisos.length - 1, y]);

  // ---- Vigas en volado ----
  // Donde la planta lleva la losa en voladizo (pasillo), la viga del pórtico sigue con peralte variable
  // hasta la viga chata de borde, con su acero superior anclado en el pórtico (E.060 12.12 y 12.5).
  const dibujarVolados = (nivel, f) => {
    const planta = losaEnNivel?.(nivel);
    for (const [lado, xc, largoV] of [[-1, xa, salidas[nivel].izq], [1, xb, salidas[nivel].der]]) {
      if (!(largoV > LARGO_VOLADO)) continue;
      const base = enPlanta(xc);
      const v = (planta?.voladizos ?? []).filter((q) => (q.dir.x * u.x + q.dir.y * u.y) * lado > 0.9)
        .map((q) => ({q, d: Math.abs((q.punto.x - base.x) * -u.y + (q.punto.y - base.y) * u.x)})).filter((o) => o.d < 0.6).sort((m, n) => m.d - n.d)[0]?.q;
      if (!v) continue;
      const X = (s) => xc + lado * s, hPunta = 0.2, hv = v.h, Y = (s, dy = 0) => pt(X(s), f(X(s)) + dy);
      prim.push(pline(L.VIGAS, [Y(0), Y(largoV), Y(largoV, -hPunta), Y(0, -hv)], true));
      prim.push(pline(L.VIGAS, [Y(largoV - 0.2), Y(largoV), Y(largoV, -hPunta), Y(largoV - 0.2, -hPunta)], true)); // viga chata de borde
      prim.push(pline(L.ACERO_LONG, [Y(-0.3, -rec), Y(largoV - rec, -rec), Y(largoV - rec, -hPunta + rec)], false));
      prim.push(line(L.ACERO_LONG, Y(0, -hv + rec), Y(largoV - rec, -hPunta + rec)));
      const altoAqui = (s) => hv - ((hv - hPunta) * s) / largoV;
      for (const s of posicionesEstribos(distribucionViga, 2 * largoV).filter((s) => s < largoV - 0.22)) prim.push(line(L.ESTRIBOS, Y(s, -altoAqui(s) + rec * 0.6), Y(s, -rec * 0.6)));
      const acero = v.armado?.superior ?? v.armado?.sup ?? null;
      const filas = ["V VARIABLE", `${v.b.toFixed(2)}x${hv.toFixed(2)} a ${hPunta.toFixed(2)}`, ...(typeof acero === "string" ? [acero] : acero?.n ? [`${acero.n}Ø${acero.barra} sup.`] : [])];
      const ht = Math.min(h * 0.36, (largoV * 0.95) / (Math.max(...filas.map((t) => t.length)) * 0.62));
      prim.push(text(L.VIGAS, Y(largoV / 2, -hv - ht * (0.8 + 0.8335 * (filas.length - 1))), filas.join("\\P"), ht)); // un solo texto: sueltos, al separarlos el nombre acababa bajo su medida
    }
  };

  // ---- Entrepisos: viga y losa en el piso de cada nivel superior ----
  const e = espesorLosa;
  // Vanos sin viga en ese nivel: la doble altura (aligeradoPlano → modelo.sinViga).
  const sinVano = (n, i) => Boolean(sinViga && lista[i + 1] && sinViga(n, lista[i].c, lista[i + 1].c));
  pisos.slice(1).forEach((z, n) => {
    if (sinViga && lista.length > 1 && lista.slice(1).every((_, i) => sinVano(n, i))) return;
    const nombreDe = (s) => nombreViga(n, s.b, s.h);
    const escalonado = hayFijas(n), plana = (x0, x1, d) => [pt(x0, z + d), pt(x1, z + d)];
    prim.push(escalonado ? pline(L.VIGAS, [pt(xa, z), pt(xb, z), ...fondo(n, plana).reverse()], true) : rect(L.VIGAS, xa, z - vh, xb, z));
    prim.push(rect(L.ALIGERADO, xa - salidas[n].izq, z - e, xb + salidas[n].der, z));
    dibujarVolados(n, () => z);
    prim.push(line(L.ACERO_LONG, pt(xa + rec, z - rec), pt(xb - rec, z - rec)), ...(escalonado ? inferiorPorPeralte(n, plana) : [line(L.ACERO_LONG, pt(xa + rec, z - vh + rec), pt(xb - rec, z - vh + rec))]));
    for (let i = 0; i < lista.length - 1; i++) {
      const a = lista[i].s1, b = lista[i + 1].s0;
      if (b - a < 0.2) continue;
      for (const xx of posicionesEstribos(distribucionEn(n, i), b - a)) prim.push(line(L.ESTRIBOS, pt(a + xx, z - altoEn(n, i) + rec * 0.6), pt(a + xx, z - rec * 0.6)));
    }
    // En el paño más ancho entre columnas y columnetas: el rótulo no cruza ninguna.
    const xm0 = ancho ? (ancho.a + ancho.b) / 2 : (lista[0].s1 + (lista[1]?.s0 ?? xb)) / 2;
    const otro = sinVano(n, vanoDe(xm0)) ? lista.slice(1).map((x, i) => ({a: lista[i].s1, b: x.s0, i})).filter((q) => !sinVano(n, q.i)).sort((p, q) => q.b - q.a - p.b + p.a)[0] : null;
    const xm = otro ? (otro.a + otro.b) / 2 : xm0;
    const enXm = {b: viga.b, h: vh, ...(fijaEn(n, vanoDe(xm)) ?? {})};
    rotularFijas(n, () => z, vanoDe(xm));
    const rotuloXm = `${nombreDe(enXm)} (${enXm.b.toFixed(2)}x${enXm.h.toFixed(2)}) · LOSA E=${Math.round(e * 100)}CM`;
    // Dentro de su paño: con una columneta en medio, el nombre a tamaño completo la pisaba.
    const hNombre = Math.max(h * 0.3, Math.min(h * 0.4, ancho && !otro ? ((ancho.b - ancho.a) * 0.92) / (rotuloXm.length * 0.66) : h));
    const tNombre = text(L.VIGAS, pt(xm, z - enXm.h - bajaCorona(n, xm) - h * 0.55), rotuloXm, hNombre);
    prim.push(tNombre);
    const tramoXm = otro ?? ancho ?? {a: lista[0].s1, b: lista[1]?.s0 ?? xb};
    rotulos = [...rotulosFijas.splice(0), {x: xm, medio: (rotuloXm.length * h * 0.4 * 0.62) / 2, textos: [[tNombre, (x) => z - enXm.h - bajaCorona(n, x) - h * 0.55]], a: tramoXm.a, b: tramoXm.b}];
    librarConfinamiento(rotulos, n);
    const yz = () => z;
    despieceViga(yz, n);
    despieces.push([n, yz]);
  });

  // ---- Losa aligerada (inclinada si hay cumbrera), cobertura TR4 y canaletas ----
  // Sin losa de techo (último nivel solo con cobertura) queda la viga con la cobertura.
  if (losaTecho) {
    prim.push(pline(L.ALIGERADO, [...perfil(xa - alI, xb + alD, 0), ...perfil(xa - alI, xb + alD, -e).reverse()], true));
    dibujarVolados(ultimoNivel, y);
  }
  prim.push(pline(L.COBERTURA, perfil(xa - alI - 0.05, xb + alD + 0.05, 0.06)));
  if (dosAguas) {
    // Viga de cumbrera en corte, con la sección calculada que llevan la planta y el metrado; si la cumbrera cae en un
    // eje, la viga de ese eje. Por arriba sigue los dos faldones y su peralte se mide en el vértice.
    const bajoCumbrera = lista.find((x) => xr > x.s0 - 0.05 && xr < x.s1 + 0.05)?.c, delTecho = losaEnNivel?.(ultimoNivel)?.modelo?.vigas ?? [];
    const vc = delTecho.find((v) => /CUMBRERA/i.test(v.tipo ?? "")) ?? (bajoCumbrera && delTecho.filter((v) => v.eje && v.eje !== eje.nombre && bajoCumbrera.eje.split("/").includes(v.eje)).sort((p, q) => q.h - p.h)[0]) ?? viga;
    const [ci, cd] = [xr - vc.b / 2, xr + vc.b / 2], fondoC = H - vc.h;
    prim.push(pline(L.VIGAS, [pt(ci, fondoC), pt(cd, fondoC), ...perfil(ci, cd).reverse()], true));
    prim.push(line(L.VIGAS, pt(ci, fondoC), pt(cd, y(cd))), line(L.VIGAS, pt(ci, y(ci)), pt(cd, fondoC)));
    // Sobre el vértice, donde no hay otro texto: debajo caía sobre el nombre y los estribos de la viga (VINCHOS 14).
    prim.push(text(L.VIGAS, pt(xr, H + 0.06 + h * 0.75), "VCUMBRERA", h * 0.36));
    cumbreraDibujada = {b: vc.b, h: vc.h, eje: vc.eje ?? ""};
    // Canaletas en los extremos del alero.
    const {ancho: wc, alto: hcn} = CRITERIOS.techo.canaleta;
    for (const [xe, s] of [[xa - alI, -1], [xb + alD, 1]]) {
      const ye = y(xe);
      prim.push(pline(L.COBERTURA, [pt(xe, ye + 0.04), pt(xe, ye - hcn), pt(xe + s * wc, ye - hcn), pt(xe + s * wc, ye + 0.04)]));
    }
    prim.push(text(L.COBERTURA, pt(xa - alI - 0.08 - h * 0.3 * 8 * 0.33, y(xa - alI) - CRITERIOS.techo.canaleta.alto - h * 0.5), "CANALETA", h * 0.3));
    // Rótulo de la cobertura con su pendiente, sobre el faldón izquierdo.
    const xc = (xa + xr) / 2;
    prim.push(line(L.COBERTURA, pt(xc, y(xc) + 0.06), pt(xc - 0.45, y(xc) + 0.95)));
    const pct = (v) => `${Math.round(v * 10000) / 100}`; // como lo escribe el plano: 50.95 %
    {
      // Techo de la arquitectura: la pendiente de cada faldón junto a él (corta, no choca con la
      // cumbrera) y el nombre de la cobertura sobre la cumbrera, a la izquierda de su eje.
      prim.push(text(L.COBERTURA, pt(xc - 0.45, y(xc) + 1.02), `PTE=${pct(sL)}%`, h * 0.32, 0, "izq"));
      const xd = (xr + xb) / 2;
      prim.push(line(L.COBERTURA, pt(xd, y(xd) + 0.06), pt(xd + 0.45, y(xd) + 0.95)));
      prim.push(text(L.COBERTURA, pt(xd + 0.45, y(xd) + 1.02), `PTE=${pct(sR)}%`, h * 0.32, 0, "izq"));
      const nombre = CRITERIOS.techo.cobertura, ancho = nombre.length * h * 0.32 * 0.75;
      // En un techo corto el nombre caía sobre la pendiente del faldón: van juntos, un renglón sobre otro.
      const pte = prim.find((p) => p.layer === L.COBERTURA && p.type === "text" && /^PTE=/.test(p.value) && p.at[0] < pt(xr, 0)[0]);
      if (pte && xr - 0.3 - ancho < xc - 0.45 + h * 2.5 && Math.abs(y(xc) + 1.02 - (H + 0.4)) < 0.3) pte.value = `${nombre}\\P${pte.value}`;
      else prim.push(text(L.COBERTURA, pt(xr - 0.3 - ancho, H + 0.4), nombre, h * 0.32, 0, "izq"));
    }
  }

  // ---- Ejes que cruzan: línea vertical y burbuja arriba con el nombre ----
  const yB = Math.max(T, H) + 0.75 + rb;
  // Dos ejes más juntos que una burbuja (junta sísmica, columna doble): las burbujas se montaban una
  // sobre otra con sus nombres. Como en el plano del ingeniero, la siguiente sube un escalón con su eje
  // hasta ella (el escalón más bajo libre).
  const ocupadosNivel = [];
  // Columna y placa en el mismo cruce (C2 y PL1 en 2/B): es un solo eje, con una sola burbuja.
  const repetida = (i) => lista.findIndex((o) => o.cruce === lista[i].cruce && Math.abs(o.sn - lista[i].sn) < 0.02) < i;
  const nivelDe = lista.map((x, i) => {
    if (repetida(i)) return 0;
    let k = 0;
    while (ocupadosNivel.some((o) => o.k === k && Math.abs(o.sn - x.sn) < 2.1 * rb)) k++;
    ocupadosNivel.push({k, sn: x.sn});
    return k;
  });
  const yBurbuja = (i) => yB + nivelDe[i] * 2.3 * rb;
  lista.forEach((x, i) => {
    if (repetida(i)) return;
    prim.push(line(L.EJES, pt(x.sn, -df - fz - 0.2), pt(x.sn, yBurbuja(i) - rb)));
    prim.push(circle(L.EJES, pt(x.sn, yBurbuja(i)), rb), text(L.EJES, pt(x.sn, yBurbuja(i)), x.cruce, h));
  });
  const yBMax = Math.max(...lista.map((_, i) => yBurbuja(i)));
  // Cotas horizontales bajo la falsa zapata: cadena de caras y total entre ejes.
  const yc = -df - fz;
  const caras = lista.flatMap((x) => [x.s0, x.s1]);
  // El volado también se acota: del paño de la columna a su borde.
  if (salI > LARGO_VOLADO) caras.unshift(xa - salI);
  if (salD > LARGO_VOLADO) caras.push(xb + salD);
  // Cadenas con tramos cortos (ancho de columna junto a su luz): el número que choca sube un escalón.
  const cadenaCaras = [];
  for (let i = 0; i < caras.length - 1; i++) if (caras[i + 1] - caras[i] > 0.02) cadenaCaras.push(cota(L.COTAS_E, pt(caras[i], yc), pt(caras[i + 1], yc), -0.25, h * 0.4));
  prim.push(...escalonarCadena(cadenaCaras));
  prim.push(...escalonarCadena(lista.slice(0, -1).map((c, i) => cota(L.COTAS_E, pt(c.sn, yc), pt(lista[i + 1].sn, yc), -0.55, h * 0.4))));
  // Cotas verticales a la derecha.
  const xv = xb + salD + 0.35;
  const cadenaV = [-df, -df + hz, ...(platea && nfc > -df + hz + 0.1 ? [nfc] : []), ...pisos, T, ...(dosAguas ? [H] : [])];
  prim.push(...escalonarCadena(cadenaV.slice(0, -1).map((v, i) => cota(L.COTAS_E, pt(xv, cadenaV[i + 1]), pt(xv, v), 0, h * 0.42))));

  // Niveles a la izquierda, como los rotula el expediente.
  const niveles = [[0, nBajo ? `${bajoTierra.nombres[0]} NPT=${cotaReal(0)}` : "BASE NPN=+0.00m"], ...pisos.slice(1).map((z, n) => [z, `${n + 1 < nBajo ? bajoTierra.nombres[n + 1] : `${n + 2 - nBajo}° NIVEL`} NPT=${cotaReal(z)}`]), [T, `TECHO NFP=${cotaReal(T)}`], ...(dosAguas && techo?.linea && Math.abs(y(lista[0].s1) - y(lista.at(-1).s0)) > 0.05 ? [[Math.max(y(lista[0].s1), y(lista.at(-1).s0)), `ALERO NFP=+${Math.max(y(lista[0].s1), y(lista.at(-1).s0)).toFixed(2)}m`]] : []), ...(dosAguas ? [[H, `CUMBRERA NFP=+${H.toFixed(2)}m`]] : []), [-df, `NFZ=${cotaReal(-df)}`]];
  for (const [yy, rotulo] of niveles) {
    prim.push(line(L.NIVELES, pt(xa - salI - 1.2, yy), pt(xa - salI - 0.15, yy)));
    prim.push(text(L.NIVELES, pt(xa - salI - 1.2, yy + h * 0.22), rotulo, Math.min(h * 0.4, 1.05 / (rotulo.length * 0.75)), 0, "izq"));
  }

  // Sección de la viga (como VB1/VB2 del expediente), arriba a la izquierda.
  // La nota del despiece va a la derecha de la sección y no debe llegar a la burbuja del primer eje
  // (en techo plano el alero es corto y la nota la cruzaba).
  // Gancho y traslapes con los valores del despiece (E.060 12.5 y 12.15; cuadro de empalmes de la lámina).
  // Es la del vano de donde sale su acero: con la sección general del eje, la leyenda decía 0.30x0.60 junto al
  // acero de una viga de 0.30x0.40 (el otro bloque del mismo eje).
  const ley = {b: viga.b, h: vh, ...(fijaEn(ultimoNivel, Math.max(0, delTecho.indexOf(primero))) ?? {})};
  const traslapeDe = (superior) => longitudTraslape(armadoViga.barra, {...materiales, superior}).largo.toFixed(2);
  const notaViga = [`${armadoViga.barras}Ø${armadoViga.barra}: ${porCaraViga} sup. + ${porCaraViga} inf. corridos`, textoEstribos(V.estribo, distribucionViga), `Gancho 90° ${gancho.toFixed(2)} (ldg=${anclaje.ldg.toFixed(2)}), extremos`, `Traslape ${traslapeDe(true)} sup, ${traslapeDe(false)} inf (a > 2h)`, estriboTraslape(ley.h, materiales.recubrimiento ?? rec).nota];
  // Un pórtico alto se imprime a 1/75: la leyenda se dibuja ya con la letra mínima impresa (1.8 mm en A1).
  const hNota = Math.max(h * 0.3, T + df > 16 ? 0.1325 : 0.0885);
  // Su ancho, con la caja que mide el visor: con uno estimado llegaba al nombre del primer eje y separarTextos.js la
  // subía fuera del marco (VINCHOS 15).
  const anchoDe = (t) => { const c = cajaTextoSeparar({type: "text", at: [0, 0], h: hNota, value: t, align: "izq"}); return c.x1 - c.x0; };
  // Un renglón más ancho que el sitio de la leyenda se parte en dos: ensanchaba el pórtico y el módulo pasaba a una
  // lámina más (ILO 5).
  const cabeNota = 26.7 * hNota, CORTES_NOTA = [", Rto.", " ("];
  const renglonesNota = notaViga.flatMap((t) => { const c = anchoDe(t) > cabeNota ? CORTES_NOTA.map((q) => t.indexOf(q)).find((i) => i > 0) : undefined; return c ? [t.slice(0, c + (/[,;]/.test(t[c]) ? 1 : 0)), `  ${t.slice(c + 1).trim()}`] : [t]; });
  const anchoNota = Math.max(...renglonesNota.map(anchoDe));
  const sx = Math.min(xa - salI - 1.15, lista[0].sn - rb - 0.15 - anchoNota - 0.12 - ley.b), sy = Math.max(T, H) + 0.35, st = sy + ley.h;
  prim.push(rect(L.VIGAS, sx, sy, sx + ley.b, st));
  // Estribo doblado con sus ganchos y varillas corridas a su diámetro: la mitad arriba y la mitad abajo.
  const corridas = {n: porCaraViga, barra: armadoViga.barra};
  prim.push(...aceroDeSeccion({b: ley.b, h: ley.h, rec, estribo: V.estribo, sup: corridas, inf: corridas}, (p) => pt(sx + p.x, sy + p.y)).prim);
  // El nombre va encima de la sección y el acero a su derecha: en una viga poco peraltada
  // (0.40 m) los dos textos a la derecha se pisaban.
  // La nota (sus renglones, apoyada en su base) crece hacia arriba: el título va sobre ella.
  const topeNota = sy + h * 0.2 + renglonesNota.length * hNota * 1.7;
  prim.push(text(L.VIGAS, pt(sx, Math.max(st + h * 0.3, topeNota + h * 0.15)), `${nombreViga(ultimoNivel, ley.b, ley.h)} ${ley.b.toFixed(2)}x${ley.h.toFixed(2)}`, h * 0.4, 0, "izq"));
  prim.push(text(L.ESTRIBOS, pt(sx + ley.b + 0.12, sy + h * 0.2), renglonesNota.join("\\P"), hNota, 0, "izq"));

  notas.push(`Recubrimiento: ${Math.round(V.recubrimiento * 100)} cm`);
  prim.push(text(L.LAMINA, pt(xa - salI - 1.2, yc - 0.95), `Recubrimiento: ${Math.round(V.recubrimiento * 100)} cm · f'c = ${CRITERIOS.concreto.columnas} kg/cm²`, h * 0.38, 0, "izq"));
  if (notaBase) prim.push(text(L.LAMINA, pt(xa - salI - 1.2, yc - 0.95 - h * 0.9), notaBase, h * 0.45, 0, "izq"));
  // Despiece de las vigas al final: sus cotas y llamadas buscan lugar entre todos los textos ya puestos.
  for (const [nivel, f] of despieces) dibujarDespiece(nivel, f);
  // El nombre de la viga que quedó sobre una puerta, un dintel u otro texto pasa al sitio libre más cercano de un
  // vano con la misma sección (en la elevación el nombre vale para todos ellos).
  for (const {nivel, rotulos: rs} of marcasPendientes) for (const r of rs) {
    if (!r.textos || (dosAguas && nivel === ultimoNivel)) continue;
    const suyos = new Set(r.textos.map(([t]) => t)), otros = prim.filter((p) => !suyos.has(p) && !SIN_CHOQUE.has(p.layer));
    ocupadas = otros.filter((p) => p.type === "text" && String(p.value ?? "").trim()).map((p) => ({caja: cajaTextoSeparar(p), local: cajaLocal(p), valor: p.value}));
    lineas = otros.flatMap(segmentosDe);
    const i0 = vanoDe(r.x), sec = (i) => { const q = fijaEn(nivel, i); return `${q?.b ?? viga.b}x${q?.h ?? vh}`; };
    const ahora = choques(r.textos.map(([t]) => t));
    if (!ahora) continue;
    let mejor = {n: ahora, d: 0};
    for (let i = 0; i < lista.length - 1; i++) {
      if (sec(i) !== sec(i0) || sinVano(nivel, i)) continue;
      const a = lista[i].s1 + r.medio + 0.1, b = lista[i + 1].s0 - r.medio - 0.1;
      for (let x = a; x <= b + 1e-9; x += 0.2) for (const baja of [0, 0.4, 2, 2.6, 3.2]) {
        const ats = r.textos.map(([t, f]) => ({...t, at: pt(x, f(x) - h * baja)})), zona = altoEn(nivel, i) + 0.15, n = choques(ats) + (x - r.medio < lista[i].s1 + zona || x + r.medio > lista[i + 1].s0 - zona ? 3 : 0), d = Math.abs(x - r.x) + baja; // 3: junto al apoyo va la marca de corte
        if (n < mejor.n || (n === mejor.n && mejor.ats && d < mejor.d)) mejor = {n, d, x, ats};
      }
    }
    if (mejor.ats) { r.x = mejor.x; const v = vanoDe(r.x); r.a = lista[v].s1; r.b = lista[v + 1].s0; r.textos.forEach(([t], k) => { t.at = mejor.ats[k].at; }); }
  }
  // El rótulo del techo inclinado, corrido a lo largo de su viga si ahí lo cruza una columneta, sus estribos u otro
  // texto (la columneta partía «V-101» en dos): el sitio con menos cruces de su agua, el más cercano al suyo.
  if (dosAguas && estribosDelTecho && prim.includes(estribosDelTecho)) {
    const suyos = [tNombre, estribosDelTecho], otros = prim.filter((p) => !suyos.includes(p));
    ocupadas = otros.filter((p) => p.type === "text" && p.layer !== L.EJES && String(p.value ?? "").trim()).map((p) => ({caja: cajaTextoSeparar(p), local: cajaLocal(p)}));
    lineas = otros.filter((p) => LINEAS_QUE_CHOCAN.has(p.layer) || p.layer === L.COTAS_E || p.layer === L.COLUMNETAS).flatMap(segmentosDe);
    const en = (dx) => suyos.map((t) => ({...t, at: pt(t.at[0] + dx, t.at[1] + sL * dx)}));
    const medio = Math.max(...suyos.map((t) => { const c = cajaTextoSeparar({...t, rot: 0}); return c.x1 - c.x0; })) / 2 * Math.cos(Math.atan(sL)), x0 = tNombre.at[0];
    // Con más aire a los demás textos que entre renglones: si no, separarTextos.js mueve después las llamadas vecinas.
    const pegados = (ts) => ts.reduce((n, t) => { const c = cajaTextoSeparar(t); return n + 100 * ocupadas.filter((o) => pisa(c, o.caja, 0.1)).length; }, 0);
    let mejor = {n: choques(suyos) + pegados(suyos), dx: 0};
    for (let dx = tramo0.a + medio - x0; dx <= xr - medio * 0.9 - x0; dx += 0.05) {
      const n = choques(en(dx)) + pegados(en(dx));
      if (n < mejor.n || (n === mejor.n && Math.abs(dx) < Math.abs(mejor.dx))) mejor = {n, dx};
    }
    if (mejor.dx) en(mejor.dx).forEach((t, k) => { suyos[k].at = t.at; });
    // Si ni así quedan limpios los estribos y la nota de la sección dice lo mismo, no se repiten.
    if (notaViga.includes(estribosDelTecho.value) && choques([estribosDelTecho])) prim.splice(prim.indexOf(estribosDelTecho), 1);
  }
  // En un techo inclinado corto los estribos de la viga no tienen sitio bajo su nombre (acababan sobre la viga): si ahí
  // pisan otro texto y la nota de la sección, arriba, dice lo mismo, no se repiten.
  if (dosAguas && estribosDelTecho && notaViga.includes(estribosDelTecho.value)) {
    const c = cajaTextoSeparar(estribosDelTecho), pisa = (q) => c.x0 < q.x1 && c.x1 > q.x0 && c.y0 < q.y1 && c.y1 > q.y0;
    if (prim.some((p) => p.type === "text" && p !== estribosDelTecho && Math.abs((p.rot ?? 0) - (estribosDelTecho.rot ?? 0)) > 1 && String(p.value ?? "").trim() && pisa(cajaTextoSeparar(p)))) prim.splice(prim.indexOf(estribosDelTecho), 1);
  }
  if (marcasPendientes.length) {
    textosYa = prim.filter((p) => p.type === "text" && String(p.value ?? "").trim()).map((p) => cajaTextoSeparar(p));
    for (const m of marcasPendientes) ponerMarcas(m);
  }
  if (sinViga) pisos.slice(1).forEach((z, n) => lista.slice(1).forEach((x, i) => {
    if (!sinVano(n, i) || lista.slice(1).every((_, j) => sinVano(n, j))) return;
    const quedan = quitarTramo(prim, {x0: lista[i].s1, x1: x.s0, y0: z - vh - 0.9, y1: z + 0.9, capas: new Set([L.VIGAS, L.ALIGERADO, L.ACERO_LONG, L.ESTRIBOS, L.COTAS_E])});
    prim.splice(0, prim.length, ...quedan);
    // Columna sin viga a ningún lado en ese piso: tampoco lleva el recuadro del nudo.
    for (const [c, sola] of [[lista[i], i === 0 || sinVano(n, i - 1)], [x, i + 2 >= lista.length || sinVano(n, i + 1)]]) if (sola) {
      prim.splice(0, prim.length, ...quitarTramo(prim, {x0: c.s0 - 0.01, x1: c.s1 + 0.01, y0: z - vh - 0.9, y1: z + 0.05, capas: new Set([L.VIGAS])}));
    }
    // El acero corrido termina ahí: gancho de 90° en la cara lejana del núcleo (E.060 12.12.1).
    for (const [xe, sigue, hv] of [[lista[i].s1 - rec - 0.03, i > 0 && !sinVano(n, i - 1), altoEn(n, i - 1)], [x.s0 + rec + 0.03, i + 2 < lista.length && !sinVano(n, i + 1), altoEn(n, i + 1)]]) {
      if (sigue) prim.push(line(L.ACERO_LONG, pt(xe, z - rec), pt(xe, z - rec - gancho)), line(L.ACERO_LONG, pt(xe, z - hv + rec), pt(xe, z - hv + rec + gancho)));
    }
  }));
  return {
    columnas: lista.length, apoyos: lista.map((x) => x.c), dosAguas, cumbrera: dosAguas ? r4(H) : null, vanos: vanosDibujados, ventanasSinAltura: [...ventanasSinAltura], murosLargos, niveles: pisos.length, modelo,
    // Barras del despiece (largos de corte, desde la cara, empalmes) y avisos de anclaje o empalme.
    despiece: {barras: barrasDespiece, avisos: [...new Set(avisosDespiece)]},
    // Geometría del pórtico en su marco local (x desde la primera columna, y desde ±0.00): es el
    // "destino" al que se adapta un pórtico de la biblioteca del despacho (porticoBiblioteca.js).
    geometria: {
      eje: eje.nombre,
      ejes: lista.map((x) => ({nombre: x.cruce, x: r4(x.sn), s0: r4(x.s0), s1: r4(x.s1), tipo: x.c.tipo})),
      pisos: pisos.map(r4), techo: r4(T), cumbrera: dosAguas ? r4(H) : null, xCumbrera: dosAguas ? r4(xr) : null, pendiente, ...(dosAguas && techo?.linea ? {pendientes: [r4(sL), r4(sR)]} : {}),
      cimentacion: {tipo: platea ? "platea" : "zapatas", df: r4(df), hz: r4(hz)},
      viga: {b: viga.b, h: vh}, ...(cumbreraDibujada ? {vigaCumbrera: cumbreraDibujada} : {}), losaTecho, h,
    },
    contenido: {
      titulo: `PLANO DE PÓRTICO EJE ${eje.nombre}-${eje.nombre}`,
      primitivas: achuradoSinTextos(prim),
      // Caja de las burbujas de ejes: la lámina ubica el pórtico donde el ingeniero puso el suyo.
      ejes: {x0: lista[0].sn - rb, y0: yB - rb, x1: lista.at(-1).sn + rb, y1: yB + rb},
      marco: {x0: xa - salI - 1.3, y0: yc - 1.1, x1: xv + 0.45, y1: yBMax + rb + 0.1},
      h, notas,
    },
  };
}
