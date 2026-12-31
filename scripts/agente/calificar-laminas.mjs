// ¿Qué tan cerca está la entrega de lo que firmaría un ingeniero? Lista de comprobaciones que él reconoce,
// cada una pasa / no pasa por módulo y con su razón, contra su plano y su planilla firmados. Sin IA.
//
//   node scripts/agente/calificar-laminas.mjs [ilo/modulo-06 vinchos …] [--json=<ruta>] [--instantaneas=<carpeta>] [--reusar] [--detalle]
//
// --instantaneas: guarda lo que generó cada módulo; con --reusar se vuelve a calificar sin generar.
// Un módulo que no termina, un dato que el agente no leyó o una lámina que falta es NO PASA. Solo queda
// «sin verdad» (y no cuenta) lo que el expediente del ingeniero no trae: ahí no hay contra qué comparar.
// La nota no reemplaza la del ingeniero: aprobar todo aquí significa que no hay un defecto de esta lista.
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {PLANOS} from './planos.mjs';
import {leerCache} from './volcar-planos.mjs';
import {paresDelManifiesto, numeroDeModulo} from './pares-entrenamiento.mjs';
import {claveModulo} from './aprender-reglas-metrado.mjs';
import {compararPar, compararColumnasF1} from './evaluar-lectura.mjs';
import ExcelJS from 'exceljs';
import {CATEGORIAS, leerPlanillaMetrado, leerHoja, categoriasDelIngeniero, categoriaPorDescripcion, usaCodigoDelDespacho, moduloDeTitulo} from './planilla-metrado.mjs';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {cajaTexto, seEncima} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {paresCercanos} from '../../resources/js/ingenieria/laminas/indiceEspacial.js';
import {segmentoCruzaCaja} from '../../resources/js/ingenieria/laminas/colocarTextos.js';
import {textoPlano} from '../../resources/js/ingenieria/lectura/lectorPlano.js';

const BASE = join(PLANOS, 'estructuras');
// Datos del estudio de suelos y de sitio que el ingeniero da en cada proyecto (los de evaluar-metrado.mjs).
const DATOS_EMS = {
  vinchos: {todos: {zona: '2', suelo: 'S3', df: '2.00'}, 'modulo-06': {df: '6.00'}, 'modulo-08': {df: '2.50'}, 'modulo-09': {df: '1.50'}, 'modulo-15': {df: '0.12', qadm: '0.75'}},
  ilo: {todos: {zona: '4', suelo: 'S1', df: '1.50'}},
};
// Rótulo inventado: se califica si el agente escribe TODO lo que se le dio, no si lo adivina.
export const ROTULO_PRUEBA = {entidad: 'ENTIDAD DE PRUEBA', proyecto: 'PROYECTO DE PRUEBA PARA CALIFICAR LAS LÁMINAS', cui: '1234567', especialista: 'ESPECIALISTA DE PRUEBA', cip: '765432', revisor: 'REVISOR DE PRUEBA',
  cipRevisor: '654321', dibujante: 'DIBUJANTE DE PRUEBA', revision: 'B', region: 'REGIÓN UNO', provincia: 'PROVINCIA DOS', distrito: 'DISTRITO TRES', localidad: 'LOCALIDAD CUATRO'};

// ---------------------------------------------------------------- utilidades
const pct = (v) => Math.round(100 * v);
const redondo = (v) => Math.round(v * 100) / 100;
export const nombreEje = (n) => String(n).replace(/''|"|″|´´/g, "''").replace(/[´'`’′]/g, "'").replace(/\s+/g, '').toUpperCase();
const sinPrima = (n) => nombreEje(n).replace(/'/g, '');
const limpio = (t) => textoPlano(String(t ?? '')).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const dentro = (c, x, y, m = 0) => c && x >= c.x0 - m && x <= c.x1 + m && y >= c.y0 - m && y <= c.y1 + m;
const muestra = (xs, n = 4) => `${xs.slice(0, n).join('; ')}${xs.length > n ? `; +${xs.length - n}` : ''}`;
// valor: 0..1 (null = sin verdad). pasa: true/false/null.
const nota = (valor, minimo, razon) => ({valor: valor === null ? null : redondo(valor), pasa: valor === null ? null : valor >= minimo - 1e-9, razon});
const sinVerdad = (razon) => ({valor: null, pasa: null, razon});
const siNo = (ok, razon) => ({valor: ok ? 1 : 0, pasa: Boolean(ok), razon});
// Un largo contra el del ingeniero: pasa a ±15 %. El valor baja con la desviación (0 si falta o si se duplica).
const contra = (mio, suyo, que, tol = 0.15) => {
  if (!(suyo > 0)) return sinVerdad(`el ingeniero no trae ${que}`);
  const d = (mio - suyo) / suyo;
  return {valor: redondo(Math.max(0, 1 - Math.abs(d))), pasa: Math.abs(d) <= tol, razon: `${que}: agente ${mio.toFixed(1)} · ingeniero ${suyo.toFixed(1)} (${d >= 0 ? '+' : ''}${pct(d)} %)`};
};

// ---------------------------------------------------------------- textos y líneas de una lámina
// Rejilla de tramos para preguntar rápido qué líneas pasan por una caja.
function rejillaDeTramos(lineas, celda = 1) {
  const g = new Map();
  const poner = (a, b, capa) => {
    // Solo las celdas por donde pasa el tramo (un borde largo en diagonal no llena su rectángulo).
    const t = {a: [a.x, a.y], b: [b.x, b.y], capa}, l = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil((2 * l) / celda));
    if (!(n < 4000)) return;
    let previa = null;
    for (let j = 0; j <= n; j++) {
      const x = Math.floor((a.x + ((b.x - a.x) * j) / n) / celda), y = Math.floor((a.y + ((b.y - a.y) * j) / n) / celda);
      if (previa && previa[0] === x && previa[1] === y) continue;
      // Al pasar en diagonal de una celda a otra también se pisa una de las dos de al lado (sin ella, una línea que
      // corta la esquina de la celda no se veía).
      for (const [i, k] of previa && previa[0] !== x && previa[1] !== y ? [[previa[0], y], [x, previa[1]], [x, y]] : [[x, y]]) { const c = `${i},${k}`; (g.get(c) ?? g.set(c, []).get(c)).push(t); }
      previa = [x, y];
    }
  };
  for (const l of lineas) {
    const q = l.puntos; if (!q) continue;
    for (let i = 1; i < q.length; i++) poner(q[i - 1], q[i], l.capa);
    if (l.cerrada && q.length > 2) poner(q.at(-1), q[0], l.capa);
  }
  return {en: (c) => { const r = new Set(); for (let x = Math.floor(c.x0 / celda); x <= Math.floor(c.x1 / celda); x++) for (let y = Math.floor(c.y0 / celda); y <= Math.floor(c.y1 / celda); y++) for (const t of g.get(`${x},${y}`) ?? []) r.add(t); return r; }};
}
// El cuerpo de las letras: la caja del texto sin su holgura (la Arial impresa ocupa 11 de sus 12 partes) y sin un 15 %
// de letra en cada borde. Una línea que pasa por ahí tacha el texto; la que subraya o roza el borde no cuenta.
// (Hasta el 31/12 se quitaba un cuarto de letra arriba y abajo y un décimo del largo en cada punta: en un rótulo largo,
// una letra y media de cada lado sin mirar.)
const cuerpo = (c) => {
  const m = 0.15 * c.h, largo = (c.girado ? c.y1 - c.y0 : c.x1 - c.x0) / 24 + m, alto = (c.girado ? 0.25 * c.h : 0) + m;
  return c.girado ? {x0: c.x0 + alto, x1: c.x1 - alto, y0: c.y0 + largo, y1: c.y1 - largo} : {x0: c.x0 + largo, x1: c.x1 - largo, y0: c.y0 + alto + (c.pie ?? 0), y1: c.y1 - alto};
};
// Un eje fino que pasa detrás de una cota es normal en el plano del ingeniero: los ejes no cuentan.
const CAPA_EJE = /EJES?\b|AXIS/i;
export function textosTachados(textos, lineas) {
  const g = rejillaDeTramos(lineas.filter((l) => !CAPA_EJE.test(l.capa ?? '') && l.puntos)), fuera = [];
  for (const t of textos) {
    if (!t.caja) continue;
    const c = cuerpo(t.caja);
    for (const s of g.en(c)) if (segmentoCruzaCaja([s.a, s.b], c)) { fuera.push({t: t.t, capa: t.capa, con: s.capa, x: t.caja.x0, y: t.caja.y0}); break; }
  }
  return fuera;
}
// Dos rectángulos (alguno inclinado) se pisan más de un quinto de letra en todas sus direcciones.
const seCruzan = (A, B, aire) => [A, B].every((q) => [0, 1].every((i) => {
  const d = {x: q[i + 1].x - q[i].x, y: q[i + 1].y - q[i].y}, l = Math.hypot(d.x, d.y) || 1, sobre = (r) => r.map((v) => (v.x * d.x + v.y * d.y) / l), a = sobre(A), b = sobre(B);
  return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) > aire;
}));
export function textosEncimados(textos) {
  const T = textos.filter((t) => t.caja), nombre = (t) => `«${limpio(t.t).slice(0, 25)}»`, deCaja = (c) => [{x: c.x0, y: c.y0}, {x: c.x1, y: c.y0}, {x: c.x1, y: c.y1}, {x: c.x0, y: c.y1}];
  const I = textos.filter((t) => t.esquinas), oblicuos = I.flatMap((a, i) => [...I.slice(i + 1).map((b) => [b, b.esquinas]), ...T.map((b) => [b, deCaja(b.caja)])].filter(([b, q]) => Math.abs(q[0].x - a.esquinas[0].x) < 60 * a.h && seCruzan(a.esquinas, q, 0.2 * Math.min(a.h, b.h))).map(([b]) => `${nombre(a)} con ${nombre(b)}`));
  return oblicuos.concat(paresCercanos(T.map((t) => t.caja), (c) => 0.3 * c.h).filter(([a, b]) => seEncima(T[a].caja, T[b].caja)).map(([a, b]) => `«${limpio(T[a].t).slice(0, 25)}» con «${limpio(T[b].t).slice(0, 25)}»`));
}
// Textos con letra impresa menor que la mínima, en una lámina A1 (841 mm de ancho de marco). La mínima la decidió el
// usuario (30/12) y va escrita aquí a propósito: si alguien baja la de la plantilla, esta comprobación lo dice.
export const LETRA_IMPRESA_MM = 1.8;
export function letraChica(textos, anchoMarco, minimo = LETRA_IMPRESA_MM) {
  return textos.filter((t) => t.h > 0 && String(t.t ?? '').trim()).map((t) => ({t: t.t, mm: (t.h * 841) / anchoMarco})).filter((t) => t.mm < minimo - 0.02);
}
// La letra de una caja sin su holgura (un sexto del ancho, que sobra del lado contrario al anclaje del texto).
export function letraReal({caja: c, p}) {
  const largo = c.girado ? c.y1 - c.y0 : c.x1 - c.x0, sobra = largo / 6, [a, b] = c.girado ? ['y0', 'y1'] : ['x0', 'x1'], x = c.girado ? p?.y : p?.x;
  const izq = Math.abs((x ?? Infinity) - c[a]) < 0.02 * largo, der = Math.abs((x ?? Infinity) - c[b]) < 0.02 * largo, r = {...c};
  if (!izq) r[a] += der ? sobra : sobra / 2;
  if (!der) r[b] -= izq ? sobra : sobra / 2;
  return r;
}
// Textos que pisan la burbuja de un eje (burbujas: [{x, y, r}]) y no son su nombre.
export function sobreBurbuja(textos, burbujas = []) {
  return textos.filter((t) => t.caja).flatMap((t) => {
    const c = letraReal(t), h = t.h ?? 0, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
    const b = burbujas.find((q) => Math.hypot(cx - q.x, cy - q.y) > 0.4 * q.r && Math.hypot(Math.max(c.x0 - q.x, 0, q.x - c.x1), Math.max(c.y0 - q.y, 0, q.y - c.y1)) < q.r - 0.1 * h);
    return b ? [t] : [];
  });
}
export function marcosDe(zona, n) {
  const paso = (zona.x1 - zona.x0 + 3) / n;
  return Array.from({length: n}, (_, i) => ({x0: zona.x0 + i * paso, y0: zona.y0, x1: zona.x0 + (i + 1) * paso - 3, y1: zona.y1}));
}

// ---------------------------------------------------------------- el expediente del ingeniero
// Planos por su título: qué planta es y de qué pisos. «LOSA 2° NIVEL» de un módulo de dos pisos es el techo.
const PLANTAS = [['cimiento corrido', /CIMI?ENTO CORRIDO/], ['cimentación', /PLATEA|CIMENTACION|CIMETANCION|ZAPATAS/], ['tabiquería', /TABIQUERIA/], ['cubierta', /CUBIERTA|COBERTURA|TIJERAL/], ['cisterna', /CISTERNA/], ['sótano', /SOTANO/], ['tribuna', /TRIBUNA/], ['losa', /LOSA|ALIGERADO|TECHO/]];
export function planosPorTitulo(titulos, niveles = 1) {
  const plantas = new Set(), porticos = new Set();
  for (const crudo of titulos) {
    const t = limpio(crudo).replace(/[º˚]/g, '°');
    if (!/PLANO/.test(t)) continue;
    if (/PORTICO/.test(t)) {
      for (const parte of (t.split(/PORTICO(?:\s+EJES?)?/)[1] ?? '').replace(/\(.*?\)/g, '').split(/,|\sY\s(?=\S+\s*-)/)) { const e = parte.split('-')[0].trim(); if (e && e.length <= 5) porticos.add(nombreEje(e)); }
      continue;
    }
    const tipo = PLANTAS.find(([, re]) => re.test(t))?.[0];
    if (!tipo) continue;
    if (tipo !== 'losa' && tipo !== 'tabiquería') { plantas.add(tipo); continue; }
    if (/ESCALERA|ASCENSOR/.test(t)) continue;
    let pisos = [...t.matchAll(/(\d+)\s*(?:°|ER|DO|TO|RO)/g)].map((m) => Number(m[1]));
    if (/°\s*(PISO|NIVEL)?\s*(A|-)\s*\d/.test(t) && pisos.length === 2) pisos = Array.from({length: pisos[1] - pisos[0] + 1}, (_, i) => pisos[0] + i);
    if (/TECHO|AZOTEA/.test(t)) pisos.push(tipo === 'losa' ? niveles : niveles + 1);
    if (!pisos.length) pisos.push(tipo === 'losa' ? niveles : 1);
    for (const p of pisos) plantas.add(tipo === 'losa' ? (p >= niveles ? 'losa de techo' : `losa de piso ${p}`) : p > niveles ? 'tabiquería de azotea' : `tabiquería de piso ${p}`);
  }
  return {plantas, porticos};
}
// Pisos del edificio del ingeniero, por cota. La losa a menos de 2.10 m sobre la vereda techa el semisótano: no es un piso
// más, y contarla dejaba su último «LOSA n° NIVEL» como un entrepiso en vez del techo. Solo se descuenta si su techo y el
// nuestro son la misma losa (a 0.30 m: N.F.P. contra N.P.T.); si no, queda la cuenta anterior.
export function pisosDelIngeniero(niv, {niveles = 1, techo = null} = {}) {
  const z = niv?.entrepisos ?? [], altos = z.filter((q) => q >= 2.1), misma = techo !== null && niv?.ultimaLosa != null && Math.abs(niv.ultimaLosa - techo) <= 0.3;
  return Math.max(niveles, (misma ? altos : z).length + 1);
}
// Cuadros y detalles que el ingeniero pone (las palabras de su título).
export const CUADROS = [['cuadro de columnas o placas', /CUADRO DE (COLUMNAS?|PLACAS?)\b/], ['cuadro de columnetas', /CUADRO DE COLUMNETAS?/], ['cuadro de viguetas', /CUADRO DE VIGUETAS?/], ['cuadro o corte de vigas', /CUADRO DE VIGAS?\b(?! DE CIM)|CORTES DE VIGAS/],
  ['cuadro de zapatas', /CUADRO DE (ZAPATAS?|CIMENTACION|CIMETANCION)/], ['cuadro de viga de cimentación', /CUADRO DE (VC|VIGAS? DE CIMENTACION)/], ['cortes de cimiento', /^(.*- )?CORTE [A-Z0-9]{1,3} ?- ?[A-Z0-9]{1,3}/], ['detalle de escalera', /DETALLE (DE )?ESCALERA/],
  ['detalle de aligerado', /ALIGERADO H|ISOMETRICO/], ['recubrimiento viga-losa', /RECUBRIMIENTOS? EN ENCUENTRO/], ['encuentro columneta-losa', /INTERACCION COLUMNETA/], ['especificaciones técnicas', /ESPECIFICACIONES TECNICAS/]];
const cuadrosDe = (titulos) => new Set(CUADROS.filter(([, re]) => titulos.some((t) => re.test(limpio(t)))).map(([n]) => n));

// Niveles del ingeniero desde sus pórticos: «BASE NPN=+3.20m», «PISO 1 NFP=+6.49m». Alturas sobre su base.
export function nivelesDelIngeniero(textos) {
  const num = (s) => Number(String(s).replace(/[^\d.-]/g, '').replace(/^-?(?=\.)/, (m) => `${m}0`));
  const bases = [], pisos = [];
  for (const crudo of textos) {
    const t = limpio(crudo).replace(/\+\/-/g, '+');
    let m = /\bNPN\s*=\s*([+-]?\s*\d+(?:\.\d+)?)/.exec(t);
    if (m) { bases.push(num(m[1])); continue; }
    m = /\bNFP\s*=\s*([+-]?\s*\d+(?:\.\d+)?)/.exec(t);
    if (m) { const n = /(?:PISO|NIVEL)\s*(\d+|I{1,3}\b)|(\d+)\s*(?:°|ER|DO|RO|RE|TO)?\s*(?:PISO|NIVEL)/.exec(t), v = n?.[1] ?? n?.[2]; pisos.push({z: num(m[1]), n: v ? Number(v) || v.length : null, techo: /TECHO/.test(t)}); }
  }
  if (!pisos.length) return null;
  const moda = (xs) => { const c = new Map(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  // Un nivel vale si sale en al menos 4 de cada 10 pórticos; el techo, siempre: con pendiente cada pórtico lo corta a otra altura.
  const base = moda(bases) ?? 0, grupos = [];
  for (const p of pisos) { const z = p.z - base; if (z < 1) continue; const g = grupos.find((q) => Math.abs(q.z - z) < 0.03); if (g) { g.veces++; g.ns.push(p.n); g.techo ||= p.techo; } else grupos.push({z, ns: [p.n], veces: 1, techo: p.techo}); }
  for (const g of grupos) g.n = moda(g.ns.filter(Boolean)) ?? null;
  const porticos = Math.max(bases.length, ...grupos.map((g) => g.veces)), usuales = grupos.filter((g) => g.veces >= 0.4 * porticos || g.techo), lista = usuales.length ? usuales : grupos;
  if (!lista.length) return null;
  const alto = (xs) => (xs.length ? redondo(Math.max(...xs.map((g) => g.z))) : null), techo = alto(lista), ultimo = Math.max(0, ...lista.map((g) => g.n ?? 0));
  // El último nivel rotulado es la losa de techo, salvo que sobre él quede otro piso entero (de alto como el primero).
  const piso = Math.min(...lista.map((g) => g.z));
  // ultimaLosa: lo más alto que no es cubierta (el agente puede llamar techo a una o a otra).
  return {techo, ultimaLosa: alto(lista.filter((g) => !g.techo)) ?? techo, entrepisos: lista.filter((g) => !g.techo && g.z < techo - 2.3 && (!(ultimo && g.n === ultimo) || techo - g.z >= piso)).map((g) => redondo(g.z)).sort((a, b) => a - b)};
}
// Metros que el ingeniero acotó en una partida de concreto: m³ / (ancho x alto), que ya trae «simil» y «veces».
export function largoDePlanilla(filas) {
  let total = 0;
  for (const f of filas ?? []) {
    const c = (Array.isArray(f) ? f : String(f).split('|')).map((q) => String(q ?? '').trim()), n = c.slice(1).filter((q) => /^-?\d+(\.\d+)?$/.test(q)).map(Number);
    if (n.length < 5 || /C ?- ?Z|\bP\.?S\b|parasol/i.test(c[0])) continue;
    const largo = n.at(-1) / (n[2] * n[3]);
    if (Number.isFinite(largo) && largo > 0) total += largo;
  }
  return total;
}

// ---------------------------------------------------------------- tipo de construcción (solo con datos del plano)
export function tipoDeConstruccion(g, lectura = null) {
  const m = g?.modelo;
  if (!m) return 'no terminó';
  const area = m.losa?.areaBruta ?? 0, techada = area * Math.max(1, m.niveles);
  if (m.niveles >= 4) return 'edificio (4 pisos o más)';
  if (techada < 60) return 'caseta u obra menor (menos de 60 m² techados)';
  if (!m.losaTecho) return 'nave o cubierta metálica (sin losa de techo)';
  return `${m.niveles >= 2 ? 'colegio de 2-3 pisos' : 'un piso con losa'}, ${m.cimentacion?.tipo === 'platea' ? 'platea' : 'zapatas'}`;
}

// ---------------------------------------------------------------- comprobaciones
export const COMPROBACIONES = [
  ['termina', 'Entrega', 'El módulo termina y entrega láminas'],
  ['abreAutocad', 'Entrega', 'El DXF abre en AutoCAD'],
  ['ejes', 'Lectura', 'Ejes del ingeniero leídos, con su separación'],
  ['columnasLugar', 'Lectura', 'Columnas y placas en su sitio'],
  ['columnasMedida', 'Lectura', 'Columnas y placas con su medida'],
  ['muros', 'Lectura', 'Muros: largo de cimiento a ±15 %'],
  ['puertas', 'Lectura', 'Vanos de puerta: largo de sobrecimiento a ±15 %'],
  ['soleras', 'Lectura', 'Vanos y muros altos: largo de viga solera a ±15 %'],
  ['entrepisos', 'Lectura', 'Entrepisos: los mismos y a ±10 cm'],
  ['techo', 'Lectura', 'Altura del techo a ±30 cm'],
  ['escalera', 'Lectura', 'Escalera leída, con sus tramos'],
  ['cimentacion', 'Diseño', 'Mismo sistema de cimentación'],
  ['losaEspesor', 'Diseño', 'Mismo espesor de losa aligerada'],
  ['vigaPeralte', 'Diseño', 'Peraltes principales de viga: los mismos a ±5 cm'],
  ['encimados', 'Lámina', 'Ningún texto encima de otro'],
  ['tachados', 'Lámina', 'Ningún texto tachado por una línea'],
  ['letraMinima', 'Lámina', 'Ninguna letra impresa de menos de 1.8 mm (A1)'],
  ['fuera', 'Lámina', 'Ningún texto fuera del marco ni sobre la burbuja de un eje'],
  ['sueltos', 'Lámina', 'Nada dibujado fuera de la planta'],
  ['rotulo', 'Lámina', 'Rótulo con todos los datos dados'],
  ['columnasDibujo', 'Modelo y dibujo', 'Cada columna dibujada y rotulada en cimentación y cimiento'],
  ['zapatasDibujo', 'Modelo y dibujo', 'Zapatas o platea: planta = modelo'],
  ['cuadroColumnas', 'Modelo y dibujo', 'Cada tipo de columna con su acero en el cuadro'],
  ['vigasDibujo', 'Modelo y dibujo', 'Vigas: pórtico, planta, cuadro y cortes dicen lo mismo'],
  ['porticosModelo', 'Modelo y dibujo', 'Cada eje con dos columnas o más tiene su pórtico'],
  ['plantasFaltan', 'Láminas que faltan', 'Todas las plantas del ingeniero'],
  ['porticosFaltan', 'Láminas que faltan', 'Todos los pórticos del ingeniero'],
  ['cuadrosFaltan', 'Láminas que faltan', 'Todos sus cuadros y detalles'],
];
// Vigas de piso y techo rotuladas «V-101(.30X.60)»: ni viga de cimentación (VC), ni chata (VCH), ni solera o de borde (VB, VSa).
export const seccionesCm = (textos) => { const n = new Map(); for (const t of textos) for (const m of limpio(t).matchAll(/\bV[A-Z]*\S*\s*\(\s*0?\.?(\d{2})\s*X\s*(\d?\.?\d{2})\s*(?:M|CM)?\s*\)/g)) { if (!/^V(IGA\b|[^A-Z])/.test(m[0])) continue; const h = Number(m[2].replace('.', '')); n.set(h, (n.get(h) ?? 0) + 1); } return n; };

// Peraltes que mandan: los que llevan al menos 1 de cada 5 rótulos de viga.
export const peraltesPrincipales = (textos) => { const n = [...seccionesCm(textos)], total = n.reduce((s, [, c]) => s + c, 0); return n.filter(([, c]) => c >= 0.2 * total).map(([h]) => h).sort((a, b) => a - b); };
// g: lo generado (generar); i: lo del ingeniero (delIngeniero). Devuelve {clave: {valor, pasa, razon}}.
export function calificar(g, i) {
  const r = {}, m = g.modelo;
  if (!m) {
    for (const [k] of COMPROBACIONES) r[k] = siNo(false, 'el módulo no terminó: no hay lámina');
    r.termina.razon = `no terminó: ${String(g.error ?? '').slice(0, 160)}`;
    return r;
  }
  const T = g.textos, codigos = g.laminas ?? [], marcos = marcosDe(g.zona, codigos.length), titulosAgente = [...new Set([...(g.secciones ?? []).map((s) => s.titulo), ...T.filter((t) => t.h >= 0.12).map((t) => t.t)])];
  r.termina = siNo(true, `${codigos.length} láminas`);
  r.abreAutocad = g.imagenRota ? siNo(false, 'la arquitectura trae una imagen y el DXF la escribe incompleta (IMAGEDEF sin su tamaño): AutoCAD descarta el dibujo entero') : siNo(true, '');

  // Lectura contra el plano firmado.
  const est = i.lectura;
  if (est) {
    const mios = new Map((g.estructura?.ejes ?? []).map((e) => [sinPrima(e.nombre), e])), suyos = est.ejes.filter((e) => est.columnas.some((c) => c.eje.split('/').some((n) => nombreEje(n) === nombreEje(e.nombre))));
    const faltan = suyos.filter((e) => !mios.has(sinPrima(e.nombre))).map((e) => e.nombre);
    r.ejes = suyos.length ? nota(1 - faltan.length / suyos.length, 0.95, faltan.length ? `faltan los ejes ${muestra(faltan)}` : `${suyos.length} ejes`) : sinVerdad('su planta no trae ejes con columnas');
    const c = compararColumnasF1(g.estructura, est);
    r.columnasLugar = nota(c.f1, 0.95, `${c.tp} de ${c.est} en su sitio${c.faltan.length ? `; faltan ${muestra(c.faltan)}` : ''}${c.sobran.length ? `; sobran ${muestra(c.sobran)}` : ''}`);
    r.columnasMedida = nota(c.est ? c.misma / c.est : 0, 0.95, `${c.misma} de ${c.est}${c.distintas.length ? `; ${muestra(c.distintas, 3)}` : ''}`);
  } else for (const k of ['ejes', 'columnasLugar', 'columnasMedida']) r[k] = sinVerdad('su expediente no trae la planta de este módulo');
  const met = metradoEstructuras(m).partidas.filter((p) => !p.titulo), largoAgente = (re) => met.filter((p) => re.test(p.descripcion)).flatMap((p) => p.filas ?? []).reduce((s, f) => s + (f.simil ?? 1) * (f.largo ?? 0) * (f.veces ?? 1), 0);
  const P = i.largos ?? {};
  r.muros = contra((m.cimientoCorrido?.tramos ?? []).reduce((s, t) => s + (t.cimiento ?? t.largo), 0), P.cimiento, 'm de cimiento');
  r.puertas = contra(largoAgente(/^CONCRETO EN SOBRECIMIENTO/i), P.sobrecimiento, 'm de sobrecimiento');
  r.soleras = contra(largoAgente(/^CONCRETO (PARA|EN) VIGUETAS? DE AMARRE/i), P.solera, 'm de viga solera');
  const niv = i.niveles, mis = m.entrepisos ?? [], misTecho = Math.max(m.techo ?? 0, m.cubierta?.nivelCumbrera ?? 0);
  if (niv) {
    const faltan = niv.entrepisos.filter((z) => !mis.some((q) => Math.abs(q - z) <= 0.1)), sobran = mis.filter((q) => !niv.entrepisos.some((z) => Math.abs(q - z) <= 0.1)), total = Math.max(1, niv.entrepisos.length, mis.length);
    r.entrepisos = nota(Math.max(0, 1 - Math.max(faltan.length, sobran.length) / total), 1, `agente [${mis.join(', ')}] · ingeniero [${niv.entrepisos.join(', ')}]`);
    const cerca = Math.abs(misTecho - niv.techo) <= 0.3 || Math.abs((m.techo ?? 0) - niv.ultimaLosa) <= 0.3;
    r.techo = siNo(cerca, `agente ${redondo(m.techo ?? 0)}${misTecho > (m.techo ?? 0) ? ` y cumbrera ${redondo(misTecho)}` : ''} · ingeniero ${niv.ultimaLosa}${niv.techo > niv.ultimaLosa ? ` y cubierta ${niv.techo}` : ''}`);
  } else { r.entrepisos = sinVerdad('sus pórticos no rotulan niveles'); r.techo = sinVerdad('sus pórticos no rotulan niveles'); }
  const suya = i.escalera;
  r.escalera = !suya.hay && !m.escalera ? sinVerdad('ninguno tiene escalera') : siNo(suya.hay === Boolean(m.escalera) && !(suya.tramos && m.escalera && suya.tramos !== m.escalera.nTramos), `agente ${m.escalera ? `${m.escalera.nTramos} tramos` : 'sin escalera'} · ingeniero ${suya.hay ? `${suya.tramos ?? '?'} tramos` : 'sin escalera'}`);
  // Sigue siendo fallo: solo se anota lo que la arquitectura numera, para saber de qué lado está la diferencia.
  if (r.escalera.pasa === false && g.pasosArquitectura?.length) r.escalera.razon += ` · la arquitectura numera ${g.pasosArquitectura.length} tramos (${g.pasosArquitectura.join(', ')})`;

  // Diseño: solo lo que se lee sin duda en su plano.
  r.cimentacion = i.cimentacion ? siNo(i.cimentacion === m.cimentacion?.tipo, `agente ${m.cimentacion?.tipo} · ingeniero ${i.cimentacion}`) : sinVerdad('su título no dice platea ni zapatas');
  r.losaEspesor = i.espesores.length ? siNo(m.losa && i.espesores.includes(Math.round(m.losa.espesor * 100)), `agente ${m.losa ? Math.round(m.losa.espesor * 100) : '—'} cm · ingeniero ${i.espesores.join(' y ')} cm`) : sinVerdad('no rotula el espesor de losa');
  const mias = peraltesPrincipales(T.map((t) => t.t)), otras = i.vigas ?? [], sinPar = (A, B) => A.filter((h) => !B.some((q) => Math.abs(q - h) <= 5));
  r.vigaPeralte = otras.length ? siNo(mias.length && !sinPar(otras, mias).length && !sinPar(mias, otras).length, `agente ${mias.join(' y ') || '—'} cm · ingeniero ${otras.join(' y ')} cm`) : sinVerdad('no rotula sus vigas');

  // Lámina.
  const enc = textosEncimados(T); r.encimados = siNo(!enc.length, enc.length ? `${enc.length} pares: ${muestra(enc, 3)}` : '');
  const tach = textosTachados(T, g.lineas), tasa = tach.length / (T.length || 1), porQue = {};
  for (const t of tach) { const k = `${t.capa} con ${t.con}`; porQue[k] = (porQue[k] ?? 0) + 1; }
  const peores = Object.entries(porQue).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${n} de ${k}`);
  // En la lámina firmada del módulo XIV no hay un rótulo tachado por una línea: se pide lo mismo.
  r.tachados = {valor: redondo(1 - tasa), pasa: !tach.length, razon: tach.length ? `${tach.length} de ${T.length} textos (${(tach.length / marcos.length).toFixed(0)} por lámina): ${peores.join(', ')}` : '', porQue, cuantos: tach.length, porLamina: redondo(tach.length / marcos.length)};
  // La caja lleva un 20 % de holgura: fuera del marco se mide el texto sin ella.
  const salen = T.filter((t) => { const q = t.esquinas; if (q) return !marcos.some((k) => q.every((v) => dentro(k, v.x, v.y))); if (!t.caja) return false; const c = letraReal(t); return !marcos.some((k) => dentro(k, c.x0, c.y0) && dentro(k, c.x1, c.y1)); });
  const encima = sobreBurbuja(T, g.burbujas), citar = (l) => muestra(l.map((t) => `«${limpio(t.t).slice(0, 40)}»`), 3);
  r.fuera = siNo(!salen.length && !encima.length, [salen.length ? `fuera: ${citar(salen)}` : '', encima.length ? `sobre una burbuja: ${citar(encima)}` : ''].filter(Boolean).join('; '));
  const cols = g.estructura?.columnas ?? [], plantas = (g.ubicaciones ?? []).filter((u) => u.caja && ['cimentacion', 'cimiento', 'tabiqueria'].some((e) => String(u.espacio ?? '').startsWith(e)));
  const llevar = (u, p) => ({x: p.x * u.escala + u.origen.x, y: p.y * u.escala + u.origen.y}), k = g.estructura?.escala ?? 1;
  const chicas = marcos.length ? letraChica(T, marcos[0].x1 - marcos[0].x0) : [];
  r.letraMinima = {...siNo(!chicas.length, chicas.length ? `${chicas.length} de ${T.length} textos, el menor de ${Math.min(...chicas.map((t) => t.mm)).toFixed(2)} mm: ${muestra([...new Set(chicas.map((t) => limpio(t.t).slice(0, 28)))], 3)}` : ''), cuantos: chicas.length};
  const sueltos = [];
  for (const u of plantas) {
    const q = cols.map((c) => llevar(u, c)); if (!q.length) continue;
    const e = 2.5 * u.escala * k, caja = {x0: Math.min(...q.map((p) => p.x)) - e, x1: Math.max(...q.map((p) => p.x)) + e, y0: Math.min(...q.map((p) => p.y)) - e, y1: Math.max(...q.map((p) => p.y)) + e};
    for (const t of T) if (/^p[a-z]$/i.test(limpio(t.t)) && t.p && dentro(u.caja, t.p.x, t.p.y) && !dentro(caja, t.p.x, t.p.y)) sueltos.push(`${limpio(t.t).toLowerCase()} en ${u.titulo}`);
  }
  r.sueltos = siNo(!sueltos.length, sueltos.length ? `${sueltos.length} columnetas a más de 2.5 m de las columnas: ${muestra([...new Set(sueltos)], 3)}` : '');
  const faltaRotulo = [];
  marcos.forEach((k2, j) => { const todo = T.filter((t) => t.p && dentro(k2, t.p.x, t.p.y)).map((t) => limpio(t.t)).join(' ').replace(/\s+/g, ' '); for (const [campo, v] of Object.entries(g.rotulo ?? ROTULO_PRUEBA)) if (campo !== 'revision' && !limpio(v).split(' ').every((w) => todo.includes(w))) faltaRotulo.push(`${campo} (${codigos[j]})`); if (!todo.includes(codigos[j])) faltaRotulo.push(`código ${codigos[j]}`); });
  const campos = marcos.length * Object.keys(g.rotulo ?? ROTULO_PRUEBA).length;
  r.rotulo = nota(1 - faltaRotulo.length / campos, 1, faltaRotulo.length ? `falta ${muestra([...new Set(faltaRotulo.map((f) => f.replace(/ \(.*/, '')))], 6)}` : '');

  // Modelo contra lo dibujado.
  const tipoEn = new Map((m.columnas ?? []).map((c) => [c.eje, c.tipo])), malas = []; let revisadas = 0;
  for (const u of plantas.filter((q) => !String(q.espacio).startsWith('tabiqueria'))) for (const c of cols) {
    const p = llevar(u, c), tipo = tipoEn.get(c.eje) ?? c.tipo; revisadas++;
    if (!T.some((t) => t.p && limpio(t.t) === tipo && Math.hypot(t.p.x - p.x, t.p.y - p.y) < (0.9 + Math.max(c.b, c.h)) * u.escala * k + 0.3)) malas.push(`${tipo} ${c.eje} (${/CORRIDO/.test(u.titulo) ? 'cimiento' : 'cimentación'})`);
  }
  r.columnasDibujo = revisadas ? nota(1 - malas.length / revisadas, 1, malas.length ? `sin rótulo propio: ${muestra(malas)}` : `${revisadas}`) : siNo(false, 'no hay planta de cimentación');
  const uc = plantas.find((u) => u.espacio === 'cimentacion') ?? plantas.find((u) => /CIMENTACI/.test(u.titulo));
  if (!uc) r.zapatasDibujo = siNo(false, 'no hay planta de cimentación');
  else if (m.cimentacion?.zapatas?.length) {
    const debe = {}, hay = {}; for (const z of m.cimentacion.zapatas) debe[z.tipo] = (debe[z.tipo] ?? 0) + 1;
    for (const t of T) if (t.p && dentro(uc.caja, t.p.x, t.p.y)) { const q = /^(Z[A-Z]?\d+)\b/.exec(limpio(t.t))?.[1]; if (q) hay[q] = (hay[q] ?? 0) + 1; }
    const dif = [...new Set([...Object.keys(debe), ...Object.keys(hay)])].filter((z) => (debe[z] ?? 0) !== (hay[z] ?? 0)).map((z) => `${z}: modelo ${debe[z] ?? 0}, planta ${hay[z] ?? 0}`);
    r.zapatasDibujo = nota(1 - dif.length / Math.max(1, Object.keys(debe).length), 1, dif.length ? muestra(dif) : `${m.cimentacion.zapatas.length} zapatas`);
  } else { const hz = Number(m.cimentacion?.hz).toFixed(2), ok = T.some((t) => t.p && dentro(uc.caja, t.p.x, t.p.y) && new RegExp(`HZ ?= ?${hz}`).test(limpio(t.t))); r.zapatasDibujo = siNo(ok, `Hz=${hz}`); }
  const enCuadro = T.map((t) => limpio(t.t).replace(/\s+/g, '')), sinCuadro = (m.refuerzoColumnas ?? []).filter((c) => !enCuadro.includes(limpio(c.tipo)) || !enCuadro.some((t) => t.includes(limpio(c.refuerzo).replace(/\s+/g, '')))).map((c) => `${c.tipo} ${c.refuerzo}`);
  r.cuadroColumnas = m.refuerzoColumnas?.length ? nota(1 - sinCuadro.length / m.refuerzoColumnas.length, 1, sinCuadro.length ? `sin su acero: ${muestra(sinCuadro)}` : '') : siNo(false, 'el modelo no trae acero de columnas');
  const co = m.coherenciaVigas; r.vigasDibujo = co?.tramos ? nota(Math.max(0, 1 - co.diferencias.length / co.tramos), 1, co.diferencias.length ? muestra(co.diferencias.map((d) => d.texto), 2) : `${co.tramos} tramos`) : siNo(false, 'ningún tramo de viga que comparar');
  const mios = planosPorTitulo((g.secciones ?? []).map((s) => s.titulo), m.niveles), porEje = {};
  for (const c of cols) for (const e of c.eje.split('/')) porEje[nombreEje(e)] = (porEje[nombreEje(e)] ?? 0) + 1;
  const debenPortico = Object.keys(porEje).filter((e) => porEje[e] >= 2), sin = debenPortico.filter((e) => !mios.porticos.has(e));
  r.porticosModelo = nota(debenPortico.length ? 1 - sin.length / debenPortico.length : 1, 1, sin.length ? `sin pórtico: ${muestra(sin, 8)}` : `${debenPortico.length} ejes`);

  // Láminas que faltan frente al expediente.
  const suyos = planosPorTitulo(i.titulos, pisosDelIngeniero(niv, m));
  const compara = (S, M, que) => { const f = [...S].filter((x) => !M.has(x)); return S.size ? nota(1 - f.length / S.size, 1, f.length ? `falta ${muestra(f, 8)}` : `${S.size}`) : sinVerdad(`el ingeniero no titula ${que}`); };
  r.plantasFaltan = compara(suyos.plantas, mios.plantas, 'plantas');
  const misSin = new Set([...mios.porticos].flatMap((e) => [e, sinPrima(e)])), fp = [...suyos.porticos].filter((e) => !mios.porticos.has(e) && !misSin.has(sinPrima(e)));
  r.porticosFaltan = suyos.porticos.size ? nota(1 - fp.length / suyos.porticos.size, 1, fp.length ? `faltan los ejes ${muestra(fp, 8)}` : `${suyos.porticos.size}`) : sinVerdad('el ingeniero no titula pórticos');
  r.cuadrosFaltan = compara(cuadrosDe(i.titulos), cuadrosDe(titulosAgente), 'cuadros');
  return r;
}
// Metrado por partida contra la planilla firmada: pasa a ±15 %. Lo que él mide y el agente no, no pasa.
export function calificarMetrado(modelo, totales) {
  const met = modelo ? metradoEstructuras(modelo).partidas.filter((p) => !p.titulo) : [], r = {};
  for (const [nombre, re] of CATEGORIAS) if (totales?.[nombre] > 0) r[nombre] = contra(met.filter((p) => re.test(p.item)).reduce((s, p) => s + p.total, 0), totales[nombre], nombre);
  return r;
}

// ---------------------------------------------------------------- generar (un proceso por módulo)
export async function motorDwg() {
  const dm = await import('@mlightcad/data-model'), {AcDbLibreDwgMainThreadConverter} = await import('@mlightcad/libredwg-converter/node'), {instalarRecorteXclip} = await import('../../resources/js/etabs/visor/recorteXclip.js');
  dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
  instalarRecorteXclip({AcDbLibreDwgConverter: (await import('@mlightcad/libredwg-converter')).AcDbLibreDwgConverter, AcDbBlockReference: dm.AcDbBlockReference});
  const abrir = async (ruta) => { const db = new dm.AcDbDatabase(), b = readFileSync(ruta); await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, dm.AcDbFileType.DWG); return db; };
  return {dm, abrir};
}
export const textosDe = (ents) => ents.filter((e) => /^M?TEXT$/i.test(String(e.dxfTypeName))).map((e) => ({capa: e.layer, t: e.textString ?? e.contents, caja: cajaTexto(e), h: e.height, p: e.position ?? e.location, ...inclinado(e)}));
// Texto inclinado (rótulos del pórtico a dos aguas): su caja va girada, con sus cuatro esquinas.
function inclinado(e) {
  const r = e.rotation ?? 0;
  if (cajaTexto(e) || Math.abs(Math.sin(2 * r)) < 0.05) return {};
  const c = cajaTexto({dxfTypeName: e.dxfTypeName, textString: e.textString, contents: e.contents, height: e.height, width: e.width, widthFactor: e.widthFactor, attachmentPoint: e.attachmentPoint, horizontalMode: e.horizontalMode, verticalMode: e.verticalMode, alignmentPoint: e.alignmentPoint, position: e.position, location: e.location, rotation: 0});
  if (!c) return {};
  const p = (/^MTEXT$/i.test(String(e.dxfTypeName)) ? e.location : e.horizontalMode || e.verticalMode ? e.alignmentPoint : null) ?? e.position ?? e.location;
  return {esquinas: [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]].map(([x, y]) => ({x: p.x + (x - p.x) * Math.cos(r) - (y - p.y) * Math.sin(r), y: p.y + (x - p.x) * Math.sin(r) + (y - p.y) * Math.cos(r)}))};
}
// Burbujas de eje: círculos con un nombre corto en su centro.
export function burbujasDe(ents) {
  const nombres = ents.filter((e) => /^M?TEXT$/i.test(String(e.dxfTypeName)) && limpio(e.textString ?? e.contents).length <= 5).map((e) => e.alignmentPoint && (e.horizontalMode || e.verticalMode) ? e.alignmentPoint : e.location ?? e.position);
  return ents.filter((e) => /^CIRCLE$/i.test(String(e.dxfTypeName)) && e.radius >= 0.2).map((e) => ({x: e.center.x, y: e.center.y, r: e.radius})).filter((b) => nombres.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < 0.3 * b.r));
}
export async function generar(par, {dm, abrir}) {
  const {createDrawingContext} = await import('../../resources/js/ingenieria/cad/drawingContext.js'), {SKILLS} = await import('../../resources/js/ingenieria/agente/skills/index.js'), {CASOS} = await import('../../resources/js/ingenieria/aprendizaje/casosAprendidos.js');
  const {aplanarModelo} = await import('../../resources/js/ingenieria/lectura/lectorPlano.js'), {cargarPlantillaAdaptativa, cargarDetallesEstandar, cargarCortesDespacho} = await import('./plantilla.mjs');
  CASOS.splice(0, CASOS.length, ...CASOS.filter((c) => c.nombre !== `${par.grupo}:${par.id}`)); // el módulo no copia su propia respuesta
  const db = await abrir(par.rutaArquitectura), datos = {...ROTULO_PRUEBA, ...DATOS_EMS[par.grupo]?.todos, ...DATOS_EMS[par.grupo]?.[par.id], normaE030: '2018'};
  let zona = null;
  const ctx = createDrawingContext({getDatabase: () => db, dm, loadTemplate: cargarPlantillaAdaptativa, getProjectData: () => datos, setProjectData: () => {}, afterDraw: (z) => { if (z) zona = z; }});
  ctx.memoria ??= {}; ctx.detallesEstandar = cargarDetallesEstandar(); ctx.bibliotecaDetalles = cargarCortesDespacho(); ctx.eventosDeUso = async () => []; ctx.registrarAprendizaje = async () => {};
  const r = await SKILLS.find((s) => s.name === 'plano_estructuras').run({}, ctx), m = ctx.memoria;
  if (!r.ok || !m.modeloEstructural) return {error: r.error ?? r.mensaje ?? 'sin modelo'};
  const ents = ctx.entidadesDelAgente(), curvas = [], {items} = aplanarModelo(ents, {curvas});
  // Con una imagen en el archivo se arma el DXF de verdad y se mira si su definición quedó entera.
  let imagenRota = false;
  if (db.objects?.imageDefinition?.newIterator().toArray().length) try { imagenRota = await dxfConImagenRota(db, dm); } catch { /* sin exportador en node: no se juzga */ }
  const {columnas, ejesNombrados, escala} = m.estructura ?? {};
  let pasosArquitectura = [];
  try {
    const {escalerasEnPlanta} = await import('../../resources/js/ingenieria/planos/cimentacionPlano.js'), {direccionPrincipal} = await import('../../resources/js/ingenieria/planos/aligeradoPlano.js');
    pasosArquitectura = (escalerasEnPlanta({columnas, items: ctx.readPlan().items, k: escala, hermana: false}, direccionPrincipal(ejesNombrados))[0]?.tramos ?? []).filter((t) => t.desde).map((t) => `${t.desde}–${t.hasta}`);
  } catch { /* solo es una anotación */ }
  return {zona, laminas: r.laminas, modelo: m.modeloEstructural, estructura: {escala, ejes: ejesNombrados, columnas}, imagenRota, pasosArquitectura, rotulo: ROTULO_PRUEBA, avisos: r.avisos,
    secciones: (m.seccionesDibujo ?? []).map(({titulo, lamina, caja}) => ({titulo, lamina, caja})), ubicaciones: m.ubicacionesPlanos, textos: textosDe(ents), burbujas: burbujasDe(ents),
    lineas: [...items, ...curvas].filter((q) => q.puntos).map(({capa, puntos, cerrada}) => ({capa, puntos: puntos.map((p) => ({x: p.x, y: p.y})), cerrada}))};
}
// IMAGEDEF completo: el código 11 (tamaño del píxel) va con su 21. Sin él AutoCAD responde «Invalid or
// incomplete DXF input -- drawing discarded» (comprobado con accoreconsole).
export function imagenIncompleta(dxf) {
  for (const parte of dxf.split(/\r?\n\s*0\r?\nIMAGEDEF\r?\n/).slice(1)) { const pares = parte.split(/\r?\n/); for (let j = 0; j + 2 < pares.length && pares[j].trim() !== '0'; j += 2) if (pares[j].trim() === '11' && pares[j + 2].trim() !== '21') return true; }
  return false;
}
async function dxfConImagenRota(db, dm) {
  const {exportarDxfAutocad} = await import('../../resources/js/etabs/visor/dxfAutocad.js');
  return imagenIncompleta(exportarDxfAutocad(db, {AcDbHatch: dm.AcDbHatch}));
}
// Lo que se compara del ingeniero. Su expediente no cambia: queda en la caché de los planos.
const VERSION_INGENIERO = 7; // súbela al cambiar cómo se lee una planta: la guardada con el lector anterior se quedaba para siempre
// Platea o zapatas, según el título de su plano, su cuadro o, a falta de los dos, el rótulo de la propia platea.
export function cimentacionDelIngeniero(titulos, textos = []) {
  const t = titulos.map(limpio);
  if (t.some((q) => /PLANO/.test(q) && /PLATEA/.test(q))) return 'platea';
  if (t.some((q) => /CUADRO DE ZAPATAS|^ZAPATA COMBINADA/.test(q)) || textos.some((q) => /^Z-?\d+$/.test(limpio(q)))) return 'zapatas';
  if (t.some((q) => /^(DETALLE (TIPICO )?(DE )?(LA )?)?(PLATEA|LOSA) DE CIMENTACION/.test(q))) return 'platea';
  return t.some((q) => /CUADRO DE CIM?E/.test(q)) ? 'zapatas' : null;
}
export async function delIngeniero(par) {
  const carpeta = join(PLANOS, 'cache', 'calificacion-ingeniero'), archivo = join(carpeta, `${par.grupo}-${par.id}.json`);
  if (existsSync(archivo)) { const g = JSON.parse(readFileSync(archivo, 'utf8')); if (g.version === VERSION_INGENIERO) return g; }
  const ce = leerCache(par.rutaEstructura), ca = leerCache(par.rutaArquitectura), textos = (ce?.items ?? []).filter((q) => q.tipo === 'texto'), titulos = textos.filter((t) => t.alto >= 0.12 && t.texto.length < 110).map((t) => t.texto.trim());
  const i = {version: VERSION_INGENIERO, titulos: [...new Set(titulos)], niveles: nivelesDelIngeniero(textos.map((t) => t.texto)), espesores: [], vigas: []};
  i.lectura = ca && ce ? compararPar(ca.items, ce.items)?.pe.lectura ?? null : null;
  const L = textos.map((t) => limpio(t.texto)), esc = i.titulos.map(limpio).filter((t) => /DETALLE (DE )?ESCALERA/.test(t)), tr = esc.map((t) => /TRAMO (\d+|I+V?)/.exec(t)?.[1]).filter(Boolean);
  i.escalera = {hay: esc.length > 0, tramos: tr.length ? new Set(tr.map((t) => (/^\d/.test(t) ? Number(t) : t.length))).size : null};
  i.cimentacion = cimentacionDelIngeniero(i.titulos, L);
  i.espesores = [...new Set(L.map((t) => /LOSA (?:ALIGERADA|NERVADA) E ?= ?(\d{2}) ?CM/.exec(t)?.[1]).filter(Boolean).map(Number))];
  i.vigas = peraltesPrincipales(L);
  // Un nivel sin plano de losa es la cabeza de las columnas de una nave, no un entrepiso.
  if (i.niveles && !i.titulos.some((t) => /PLANO.*(ALIGERAD|\bLOSA|\bTECHO \d)/.test(limpio(t)))) i.niveles.entrepisos = [];
  if (par.rutaMetrado) Object.assign(i, await planillaDelIngeniero(par));
  mkdirSync(carpeta, {recursive: true}); writeFileSync(archivo, JSON.stringify(i));
  return i;
}

// Totales por partida y metros acotados de los muros, de su planilla (las filas se recorren como en metrado-rapido.mjs).
async function planillaDelIngeniero(par) {
  const libro = new ExcelJS.Workbook(), n = numeroDeModulo(par.id); await libro.xlsx.readFile(par.rutaMetrado);
  const l = leerPlanillaMetrado(libro, {modulo: n});
  if (l.error) return {sinPlanilla: l.error};
  const txt = (c) => { const v = c?.value; return v && typeof v === 'object' ? String(v.result ?? v.text ?? v.richText?.map((r) => r.text).join('') ?? '') : String(v ?? ''); };
  const porCodigo = usaCodigoDelDespacho(l.partidas), filas = {}, ws = libro.getWorksheet(l.hoja), h = leerHoja(ws), c = h.columnas;
  let cat = null, mio = true;
  ws.eachRow((r, j) => {
    if (j <= c.filaEncabezado) return;
    const item = txt(r.getCell(c.item)).replace(/,/g, '.').trim(), d = txt(r.getCell(c.descripcion)).trim();
    if (/^\d\d(\.\d\d)+$/.test(item)) { cat = porCodigo ? CATEGORIAS.find(([, re]) => re.test(item))?.[0] : categoriaPorDescripcion(d, txt(r.getCell(c.unidad ?? 3))); mio = !h.varios; return; }
    const m = h.varios && moduloDeTitulo(d); if (m) mio = m.numero === n;
    if (cat && mio && d) (filas[cat] ??= []).push([d, ...Array.from({length: Math.min(14, ws.columnCount) - 2}, (_, k) => txt(r.getCell(k + 3)))]);
  });
  return {totales: Object.fromEntries(categoriasDelIngeniero(l).totales), largos: {cimiento: largoDePlanilla(filas['Cimiento corrido: concreto']), sobrecimiento: largoDePlanilla(filas['Sobrecimiento: concreto']), solera: largoDePlanilla(filas['VSa: concreto'])}};
}

// ---------------------------------------------------------------- programa
const args = process.argv.slice(2), op = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
export const listaDePares = () => paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync).filter((p) => p.rutaArquitectura && p.rutaEstructura);
const esPrograma = process.argv[1]?.endsWith('calificar-laminas.mjs');
if (esPrograma && op('hijo')) {
  const par = JSON.parse(op('hijo')), foto = op('foto'), motor = await motorDwg();
  let g; if (args.includes('--reusar') && existsSync(foto)) g = JSON.parse(readFileSync(foto, 'utf8'));
  else {
    try { g = await generar(par, motor); } catch (e) {
      // Un archivo a medio guardar no es un fallo del módulo: el padre lo repite con el código ya completo.
      if (e instanceof SyntaxError) { console.error(`CÓDIGO A MEDIAS ${e.message}`); process.exit(3); }
      g = {error: e.message};
    }
    if (foto) writeFileSync(foto, JSON.stringify(g));
  }
  const i = await delIngeniero(par);
  writeFileSync(op('salida'), JSON.stringify({id: `${par.grupo}/${par.id}`, noVisto: Boolean(par.holdout), tipo: tipoDeConstruccion(g), notas: calificar(g, i), metrado: calificarMetrado(g.modelo, i.totales), error: g.error ?? null}));
  process.exit(0);
}

// Dónde nace cada comprobación que falla (por dónde empezar a mirar; la causa se confirma en el módulo).
export const ARCHIVO = {
  termina: ['lectura', 'agente/skills/estructuraPlano.js (leerEstructura)'], abreAutocad: ['dibujo', 'etabs/visor/dxfAutocad.js'],
  ejes: ['lectura', 'lectura/lectorPlano.js (detectarEjesNombrados)'], columnasLugar: ['lectura', 'lectura/lectorPlano.js (columnasEnVista)'], columnasMedida: ['lectura', 'lectura/lectorPlano.js (columnasEnVista)'],
  muros: ['lectura', 'planos/cimientoCorridoPlano.js'], puertas: ['lectura', 'planos/porticoPlano.js (vanosDesdeArquitectura) y metrado/metrado.js'], soleras: ['lectura', 'metrado/metrado.js (VSa) y laminas/laminasPlantilla.js (muros por piso)'],
  entrepisos: ['lectura', 'planos/porticoPlano.js (nivelesDesdeArquitectura)'], techo: ['lectura', 'planos/porticoPlano.js (cumbreraDesdeArquitectura)'], escalera: ['lectura', 'laminas/laminasPlantilla.js (escalera)'],
  cimentacion: ['diseño', 'criterios/porCimentacion.js'], losaEspesor: ['diseño', 'criterios/criteriosEstructurales.js (losa)'], vigaPeralte: ['diseño', 'criterios/criteriosEstructurales.js (vigas)'],
  encimados: ['dibujo', 'laminas/colocarTextos.js'], tachados: ['dibujo', 'laminas/cajasTexto.js (planearSeparacion no ve líneas)'], fuera: ['dibujo', 'laminas/componerPaquete.js'],
  letraMinima: ['dibujo', 'laminas/laminasPlantilla.js (LETRA_MINIMA_MM) y laminas/componerPaquete.js'],
  sueltos: ['lectura', 'lectura/lectorPlano.js (columnetasEnVista)'], rotulo: ['dibujo', 'laminas/formatoDespacho.js (rotuloDespacho)'], columnasDibujo: ['dibujo', 'planos/cimentacionPlano.js'], zapatasDibujo: ['dibujo', 'planos/cimentacionPlano.js'],
  cuadroColumnas: ['dibujo', 'laminas/cuadroColumnas.js'], vigasDibujo: ['dibujo', 'planos/porticoPlano.js'], porticosModelo: ['dibujo', 'laminas/laminasPlantilla.js (pórticos)'], plantasFaltan: ['dibujo', 'laminas/laminasPlantilla.js'], porticosFaltan: ['dibujo', 'laminas/laminasPlantilla.js (pórticos)'],
  cuadrosFaltan: ['dibujo', 'laminas/laminasPlantilla.js'],
};
// Resumen: por módulo, por comprobación, por tipo de construcción y las causas que más módulos hacen fallar.
const tasa = (notas) => { const n = notas.filter((q) => q.pasa !== null); return n.length ? {pasan: n.filter((q) => q.pasa).length, de: n.length, pct: pct(n.filter((q) => q.pasa).length / n.length)} : {pasan: 0, de: 0, pct: null}; };
export function resumir(filas) {
  const vistos = filas.filter((f) => !f.noVisto), grupos = [...new Set(COMPROBACIONES.map(([, g]) => g))], de = (f, g) => COMPROBACIONES.filter(([, q]) => q === g).map(([k]) => f.notas[k]);
  const porModulo = filas.map((f) => ({id: f.id, tipo: f.tipo, noVisto: f.noVisto, ...Object.fromEntries(grupos.map((g) => [g, tasa(de(f, g))])), total: tasa(Object.values(f.notas)), metrado: tasa(Object.values(f.metrado))}));
  const conjunto = (fs) => ({modulos: fs.length, lectura: tasa(fs.flatMap((f) => de(f, 'Lectura'))), diseno: tasa(fs.flatMap((f) => de(f, 'Diseño'))), lamina: tasa(fs.flatMap((f) => ['Entrega', 'Lámina', 'Modelo y dibujo', 'Láminas que faltan'].flatMap((g) => de(f, g)))), metrado: tasa(fs.flatMap((f) => Object.values(f.metrado)))});
  const porComprobacion = COMPROBACIONES.map(([k, g, titulo]) => ({k, grupo: g, titulo, ...tasa(vistos.map((f) => f.notas[k])), fallan: vistos.filter((f) => f.notas[k].pasa === false).map((f) => f.id), etapa: ARCHIVO[k][0], archivo: ARCHIVO[k][1]}));
  const porPartida = CATEGORIAS.map(([n]) => ({titulo: n, ...tasa(vistos.map((f) => f.metrado[n]).filter(Boolean)), fallan: vistos.filter((f) => f.metrado[n]?.pasa === false).map((f) => f.id)})).filter((p) => p.de);
  const porTipo = Object.fromEntries([...new Set(vistos.map((f) => f.tipo))].sort().map((t) => [t, {ids: vistos.filter((f) => f.tipo === t).map((f) => f.id), ...conjunto(vistos.filter((f) => f.tipo === t))}]));
  // Todo lo que está por debajo de la mitad, de menor a mayor: por ahí se empieza.
  const bajo = (que, n, t, donde = '') => ({que, nombre: n, pct: t.pct, pasan: t.pasan, de: t.de, donde});
  const menores50 = [...porComprobacion.map((c) => bajo('comprobación', c.titulo, c, `${c.etapa} · ${c.archivo}`)), ...porPartida.map((p) => bajo('partida', p.titulo, p)), ...porModulo.flatMap((m) => [bajo('módulo (láminas)', m.id, m.total), bajo('módulo (metrado)', m.id, m.metrado)])]
    .filter((q) => q.pct !== null && q.pct < 50).sort((a, b) => a.pct - b.pct);
  return {menores50, total: conjunto(vistos), noVistos: conjunto(filas.filter((f) => f.noVisto)), porTipo, porModulo, porComprobacion, porPartida, causas: [...porComprobacion].filter((c) => c.fallan.length).sort((a, b) => b.fallan.length - a.fallan.length).slice(0, 10)};
}
if (esPrograma && !op('hijo')) {
  const filtro = args.filter((a) => !a.startsWith('--')), pares = listaDePares().filter((p) => !filtro.length || filtro.some((f) => `${p.grupo}/${p.id}`.startsWith(f)));
  const carpeta = op('instantaneas') ?? join(tmpdir(), `calificar-${process.pid}`); mkdirSync(carpeta, {recursive: true});
  // Los más pesados primero: así los 4 procesos terminan casi a la vez.
  const peso = (p) => (/edificio/.test(p.grupo) ? 9 : p.grupo === 'ilo' ? 5 : 3), cola = [...pares].sort((a, b) => peso(b) - peso(a)), filas = [];
  await Promise.all(Array.from({length: 4}, async () => { for (let p; (p = cola.shift());) {
    const nombre = `${p.grupo}-${p.id}`, salida = join(carpeta, `${nombre}.nota.json`);
    rmSync(salida, {force: true});
    for (let intento = 1, repetir = true; repetir; intento++) await new Promise((ok) => execFile(process.execPath, ['--max-old-space-size=6000', process.argv[1], `--hijo=${JSON.stringify(p)}`, `--salida=${salida}`, ...(op('instantaneas') ? [`--foto=${join(carpeta, `${nombre}.json`)}`] : []), ...args.filter((a) => a === '--reusar')],
      {maxBuffer: 1 << 28, env: {...process.env, AGENTE_REGLAS_SIN: claveModulo(p.grupo, numeroDeModulo(p.id))}}, (e, so, se) => {
        repetir = /SyntaxError|CÓDIGO A MEDIAS/.test(String(se)) && !existsSync(salida) && intento < 4;
        if (repetir) { setTimeout(ok, 8000); return; }
        if (existsSync(salida)) filas.push(JSON.parse(readFileSync(salida, 'utf8')));
        else { const g = {error: `el proceso cayó: ${String(se || e?.message).trim().split('\n').slice(-3).join(' ').slice(0, 200)}`}; filas.push({id: `${p.grupo}/${p.id}`, noVisto: Boolean(p.holdout), tipo: tipoDeConstruccion(g), notas: calificar(g, {}), metrado: {}, error: g.error}); }
        ok();
      }));
  } }));
  if (!op('instantaneas')) rmSync(carpeta, {recursive: true, force: true});
  filas.sort((a, b) => Number(a.noVisto) - Number(b.noVisto) || b.id.split('/')[0].localeCompare(a.id.split('/')[0]) || a.id.localeCompare(b.id));
  const r = resumir(filas), v = (t) => (t.pct === null ? '  —' : `${String(t.pct).padStart(3)} %`), marca = (n) => (n.pasa === null ? '·' : n.pasa ? 'sí' : 'NO');
  console.log('POR COMPROBACIÓN (módulos que pasan; · = el expediente no trae con qué comparar)');
  for (const c of r.porComprobacion) console.log(`  ${v(c)} ${`${c.pasan}/${c.de}`.padStart(6)}  ${c.grupo.padEnd(19)} ${c.titulo.padEnd(62)} ${c.fallan.length && c.fallan.length <= 8 ? c.fallan.map((q) => q.replace('modulo-', '')).join(' ') : ''}`);
  console.log(`\nPOR MÓDULO\n${''.padEnd(20)} ${COMPROBACIONES.map((_, j) => String(j + 1).padStart(2)).join(' ')}   total  metrado`);
  for (const f of filas) { const m = r.porModulo.find((q) => q.id === f.id); console.log(`${f.id.padEnd(20)} ${COMPROBACIONES.map(([k]) => marca(f.notas[k]).padStart(2)).join(' ')}  ${v(m.total)}  ${v(m.metrado)}  ${f.noVisto ? '[no visto] ' : ''}${f.tipo}`); }
  if (args.includes('--detalle')) for (const f of filas) { console.log(`\n${f.id}`); for (const [k, , t] of COMPROBACIONES) if (f.notas[k].pasa === false) console.log(`  NO  ${t}: ${f.notas[k].razon}`); }
  console.log('\nPOR TIPO DE CONSTRUCCIÓN       lectura  diseño  lámina  metrado a ±15 %');
  for (const [t, q] of [...Object.entries(r.porTipo), ['TODOS (vistos)', r.total], ['PLANOS NO VISTOS', r.noVistos]]) console.log(`  ${t.padEnd(52)} ${String(q.modulos).padStart(2)} mód.  ${v(q.lectura)}  ${v(q.diseno)}  ${v(q.lamina)}  ${v(q.metrado)}`);
  console.log('\nLAS 10 CAUSAS QUE MÁS MÓDULOS HACEN FALLAR');
  r.causas.forEach((c, j) => console.log(`  ${String(j + 1).padStart(2)}. ${c.titulo}: ${c.fallan.length} de ${c.de} · ${c.etapa} · resources/js/${/^etabs/.test(c.archivo) ? '' : 'ingenieria/'}${c.archivo}`));
  console.log('\nPOR DEBAJO DEL 50 % (de menor a mayor)');
  for (const q of r.menores50) console.log(`  ${v(q)} ${`${q.pasan}/${q.de}`.padStart(6)}  ${q.que.padEnd(17)} ${q.nombre}${q.donde ? `  [${q.donde}]` : ''}`);
  if (op('json')) writeFileSync(op('json'), JSON.stringify({fecha: new Date().toISOString(), resumen: r, filas}, null, 1));
}
