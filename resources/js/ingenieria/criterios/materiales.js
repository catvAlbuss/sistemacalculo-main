// Materiales del proyecto: f'c por elemento, fy y recubrimientos. Son DATOS DEL PROYECTO que el
// ingeniero corrige en el chat (corregir_estructura); sin corrección se usan los del despacho, que
// viven solo en criteriosEstructurales.js (CRITERIOS.concreto, .acero y los recubrimientos).
//
// Cada parámetro dice su rango y de dónde sale: los mínimos son de la norma leída en su texto
// (normasVerificadas.js). Los máximos que la norma no fija se dicen como tope de revisión del agente
// (para descartar errores de tipeo), no como norma.
//
// Cómo llega al dibujo: conMateriales() pone los valores del proyecto en CRITERIOS mientras se
// generan las láminas o el metrado y los devuelve al terminar; así el diseño (vigas, losa,
// cimentación), los cuadros y las notas leen el mismo número. Todo es una propuesta que revisa y
// firma el ingeniero colegiado (E.060 1.2.1.2).

import {CRITERIOS} from "./criteriosEstructurales.js";
import {VERIFICADAS} from "./normasVerificadas.js";

const KG = "kg/cm²";
// Rutas en CRITERIOS de cada valor que el proyecto puede cambiar.
const RUTAS = {
  fcColumnas: ["concreto", "columnas"], fcVigas: ["concreto", "vigas"], fcLosa: ["concreto", "losa"],
  fcCimentacion: ["concreto", "cimentacion"], fcColumnetas: ["concreto", "columnetas"], fy: ["acero", "fy"],
  recubrimientoCimentacion: ["cimentacion", "recubrimiento"], recubrimientoColumnas: ["columnas", "recubrimiento"],
  recubrimientoVigas: ["vigas", "recubrimiento"], recubrimientoLosa: ["aligerado", "recubrimiento"],
  recubrimientoColumnetas: ["columnetas", "recubrimiento"],
};
const leer = ([a, b]) => CRITERIOS[a][b];
// Valores del despacho, tomados al cargar el módulo (antes de cualquier proyecto).
export const DESPACHO = Object.freeze(Object.fromEntries(Object.entries(RUTAS).map(([k, r]) => [k, leer(r)])));

// f'c: 55 MPa ≈ 560 kg/cm² (E.060 21.3.2.2); fuera del capítulo 21 la norma no fija máximo (9.4.1).
const FC_MAX = 560;
// Recubrimiento: la norma solo fija mínimos (7.7.1 remite a 7.7.5 para ambientes agresivos).
const REC_MAX = 0.1;
const SIN_MAXIMO_REC = `${REC_MAX * 100} cm es un tope de revisión del agente para descartar errores de tipeo: la E.060 7.7.1 solo fija mínimos (mayores según 7.7.5 o por fuego)`;

// clave → definición. elemento: cómo se nombra en los mensajes y las notas.
export const PARAMETROS_MATERIALES = {
  fcColumnas: {tipo: "fc", nombre: "f'c de columnas y del resto del concreto que no se indique aparte (kg/cm²)", corto: "el f'c de columnas", elemento: "columnas y placas", min: 210, max: FC_MAX,
    sustento: `${VERIFICADAS.concretoSismico.norma}: ${VERIFICADAS.concretoSismico.dice} ${VERIFICADAS.concretoSismicoMaximo.norma}: máximo 55 MPa (560 ${KG}).`},
  fcVigas: {tipo: "fc", nombre: "f'c de vigas y de la losa que se vacía con ellas (kg/cm²)", corto: "el f'c de vigas", elemento: "vigas", min: 210, max: FC_MAX,
    sustento: `${VERIFICADAS.concretoSismico.norma}: las vigas de los pórticos resisten el sismo (f'c ≥ 21 MPa); ${VERIFICADAS.concretoSismicoMaximo.norma}: máximo 55 MPa.`},
  fcLosa: {tipo: "fc", nombre: "f'c de losas aligeradas y macizas (kg/cm²)", corto: "el f'c de losas", elemento: "losas", min: 210, max: FC_MAX,
    sustento: `${VERIFICADAS.alcanceCapitulo21.norma}: la losa es el diafragma del edificio y entra en el capítulo 21, que pide f'c ≥ 21 MPa (${VERIFICADAS.concretoSismico.norma}); máximo 55 MPa (${VERIFICADAS.concretoSismicoMaximo.norma}).`},
  fcCimentacion: {tipo: "fc", nombre: "f'c de la cimentación: platea, zapatas y vigas de cimentación (kg/cm²)", corto: "el f'c de la cimentación", elemento: "cimentación", min: 210, max: FC_MAX,
    sustento: `${VERIFICADAS.alcanceCapitulo21.norma}: la cimentación entra en el capítulo 21, que pide f'c ≥ 21 MPa (${VERIFICADAS.concretoSismico.norma}); máximo 55 MPa (${VERIFICADAS.concretoSismicoMaximo.norma}).`},
  fcColumnetas: {tipo: "fc", nombre: "f'c columnetas (kg/cm²)", corto: "el f'c de columnetas", elemento: "columnetas de confinamiento", min: 175, max: FC_MAX,
    sustento: `${VERIFICADAS.concretoConfinamiento.norma}: ${VERIFICADAS.concretoConfinamiento.dice} La E.070 no fija máximo: ${FC_MAX} ${KG} es el tope de ${VERIFICADAS.concretoSismicoMaximo.norma} usado como revisión.`},
  fy: {tipo: "fy", nombre: "fy del acero de refuerzo (kg/cm²)", corto: "el fy del acero", elemento: "acero de refuerzo", valores: [2800, 4200],
    sustento: `${VERIFICADAS.aceroSismico.norma}: en elementos con responsabilidad sísmica, acero ASTM A706M o A615M grados 280 y 420 (fy 2800 o 4200 ${KG}); ${VERIFICADAS.aceroMaximo.norma}: fy de diseño ≤ 550 MPa.`},
  recubrimientoCimentacion: {tipo: "rec", nombre: "Recubrimiento de la cimentación (m)", corto: "el recubrimiento de la cimentación", elemento: "platea, zapatas y vigas de cimentación", min: 0.07, max: REC_MAX,
    sustento: `${VERIFICADAS.recubrimientos.norma} a): concreto colocado contra el suelo, 70 mm mínimo; ${SIN_MAXIMO_REC}.`},
  recubrimientoColumnas: {tipo: "rec", nombre: "Recubrimiento de columnas (m)", corto: "el recubrimiento de columnas", elemento: "columnas", min: 0.04, max: REC_MAX,
    sustento: `${VERIFICADAS.recubrimientos.norma} c): vigas y columnas, 40 mm mínimo; ${SIN_MAXIMO_REC}.`},
  recubrimientoVigas: {tipo: "rec", nombre: "Recubrimiento de vigas peraltadas (m)", corto: "el recubrimiento de vigas", elemento: "vigas peraltadas", min: 0.04, max: REC_MAX,
    sustento: `${VERIFICADAS.recubrimientos.norma} c): vigas y columnas, 40 mm mínimo; ${SIN_MAXIMO_REC}.`},
  recubrimientoLosa: {tipo: "rec", nombre: "Recubrimiento de losas y viguetas (m)", corto: "el recubrimiento de losas", elemento: "losas, viguetas y vigas chatas", min: 0.02, max: REC_MAX,
    sustento: `${VERIFICADAS.recubrimientos.norma} c): losas, muros y viguetas con barras de 1 3/8" y menores, 20 mm mínimo; ${SIN_MAXIMO_REC}.`},
  recubrimientoColumnetas: {tipo: "rec", nombre: "Recubrimiento de columnetas de confinamiento (m)", corto: "el recubrimiento de columnetas", elemento: "columnetas de confinamiento", min: 0.02, max: REC_MAX,
    sustento: `${VERIFICADAS.recubrimientoConfinamiento.norma}: ${VERIFICADAS.recubrimientoConfinamiento.dice} ${SIN_MAXIMO_REC}.`},
};
export const CLAVES_MATERIALES = Object.keys(PARAMETROS_MATERIALES);
export const esMaterial = (clave) => clave in PARAMETROS_MATERIALES;

const cm = (m) => String(Math.round(Number(m) * 1000) / 10);
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Valor dicho en el chat → número en las unidades del parámetro (null si no se entiende).
//   f'c: «280», «f'c=280 kg/cm2», «28 MPa» (21 MPa ≈ 210 kg/cm², como lo escribe el despacho).
//   fy: «4200», «420 MPa», «grado 60» → 4200; «grado 40» → 2800.
//   recubrimiento: «7.5 cm», «0.075», «75 mm»; un número suelto ≥ 20 se lee en mm (la E.060 7.7.1
//   escribe los recubrimientos en mm), entre 1 y 20 en cm y menor que 1 en m.
export function valorMaterial(clave, texto) {
  const def = PARAMETROS_MATERIALES[clave];
  if (!def) return null;
  const t = sinTildes(texto).replace(/,/g, ".");
  if (def.tipo === "fy") {
    const g = /grado\s*(40|60|280|420)\b/.exec(t);
    if (g) return {40: 2800, 280: 2800, 60: 4200, 420: 4200}[g[1]];
  }
  // El primer número con su unidad, sin el «f'c» ni el «fy» del pedido.
  const m = /(\d+(?:\.\d+)?)\s*(mpa|kg|mm|cm|m)?(?![a-z])/.exec(t.replace(/f'?\s*[cy]\b/g, " "));
  if (!m) return null;
  const n = Number(m[1]), u = m[2] ?? "";
  if (!Number.isFinite(n) || n <= 0) return null;
  if (def.tipo === "fc") return Math.round(u === "mpa" || (!u && n < 100) ? n * 10 : n);
  if (def.tipo === "fy") return Math.round(u === "mpa" || (!u && n < 1000) ? n * 10 : n);
  const metros = u === "mm" ? n / 1000 : u === "cm" ? n / 100 : u === "m" ? n : n >= 20 ? n / 1000 : n >= 1 ? n / 100 : n;
  return Math.round(metros * 10000) / 10000;
}

const texto = (clave, v) => (PARAMETROS_MATERIALES[clave].tipo === "rec" ? `${cm(v)} cm` : `${v} ${KG}`);
export const textoValorMaterial = texto;

// ¿El valor está en el rango? {ok, valor, sustento} o {ok: false, error} con el motivo y su norma.
// datos: Datos del proyecto (zona y categoría: en zona 1 con categoría C o D el capítulo 21 no es
// obligatorio, E.060 21.2.11, y el mínimo de f'c baja al de 9.4.1).
export function validarMaterial(clave, valor, datos = {}) {
  const def = PARAMETROS_MATERIALES[clave];
  if (!def) return {ok: false, error: `No conozco el parámetro "${clave}".`};
  const v = Number(valor);
  if (!Number.isFinite(v) || v <= 0) return {ok: false, error: `No entendí el valor de ${def.nombre}.`};
  if (def.tipo === "fy") {
    return def.valores.includes(v) ? {ok: true, valor: v, sustento: def.sustento}
      : {ok: false, error: `fy = ${v} ${KG} no se acepta: ${def.sustento} Dime 4200 (grado 60) o 2800 (grado 40).`};
  }
  const sinCap21 = def.tipo === "fc" && def.min === 210 && Number(datos.zona) === 1 && ["C", "D"].includes(String(datos.categoria ?? "").toUpperCase());
  const min = sinCap21 ? 175 : def.min;
  const sustento = sinCap21 ? `${VERIFICADAS.capitulo21NoObligatorio.norma}: en zona 1 con categoría ${String(datos.categoria).toUpperCase()} el capítulo 21 no es obligatorio; rige ${VERIFICADAS.concretoMinimo.norma} (f'c ≥ 17 MPa ≈ 175 ${KG}).` : def.sustento;
  const quien = def.corto[0].toUpperCase() + def.corto.slice(1);
  if (v < min - 1e-9) return {ok: false, error: `${quien} = ${texto(clave, v)} es menor que el mínimo de ${texto(clave, min)}. Sustento: ${sustento} No lo apliqué: las láminas siguen como estaban.`};
  if (v > def.max + 1e-9) return {ok: false, error: `${quien} = ${texto(clave, v)} pasa el tope de ${texto(clave, def.max)}. Sustento: ${sustento} No lo apliqué: revisa el dato (las láminas siguen como estaban).`};
  return {ok: true, valor: v, sustento};
}

// Materiales del proyecto desde las correcciones del ingeniero ({fcVigas: 280, recubrimientoCimentacion: 0.08…}).
// Lo que no corrigió sale del despacho; el f'c de columnas es el general (el despacho escribe un solo
// f'c «en el resto»: platea, columnas, vigas y losas), las vigas lo heredan y la losa, que se vacía
// con las vigas, hereda el de vigas. origen dice de dónde salió cada valor.
export function materialesDelProyecto(c = {}) {
  const dado = (k) => (Number(c?.[k]) > 0 ? Number(c[k]) : null);
  const origen = {}, v = {};
  const tomar = (k, ...cadena) => {
    const hallado = [k, ...cadena].find((x) => dado(x) !== null);
    origen[k] = hallado === undefined ? "despacho" : hallado === k ? "ingeniero" : hallado;
    v[k] = hallado === undefined ? DESPACHO[k] : dado(hallado);
  };
  tomar("fcColumnas"); tomar("fcVigas", "fcColumnas"); tomar("fcLosa", "fcVigas", "fcColumnas"); tomar("fcCimentacion", "fcColumnas"); tomar("fcColumnetas");
  for (const k of ["fy", "recubrimientoCimentacion", "recubrimientoColumnas", "recubrimientoVigas", "recubrimientoLosa", "recubrimientoColumnetas"]) tomar(k);
  return deValores(v, origen);
}

// {fcColumnas: 210, …} → {fc: {columnas…}, fy, recubrimiento: {cimentacion…}, origen, corregidos}.
function deValores(v, origen) {
  return {
    fc: {columnas: v.fcColumnas, vigas: v.fcVigas, losa: v.fcLosa, cimentacion: v.fcCimentacion, columnetas: v.fcColumnetas},
    fy: v.fy,
    recubrimiento: {cimentacion: v.recubrimientoCimentacion, columnas: v.recubrimientoColumnas, vigas: v.recubrimientoVigas, losa: v.recubrimientoLosa, columnetas: v.recubrimientoColumnetas},
    origen, corregidos: CLAVES_MATERIALES.filter((k) => origen[k] === "ingeniero" || origen[k] === "proyecto"),
  };
}

// Los materiales que están rigiendo ahora (los del proyecto dentro de conMateriales; si no, los del despacho).
export function materialesActivos() {
  const v = Object.fromEntries(Object.entries(RUTAS).map(([k, r]) => [k, leer(r)]));
  return deValores(v, Object.fromEntries(CLAVES_MATERIALES.map((k) => [k, v[k] === DESPACHO[k] ? "despacho" : "proyecto"])));
}

// El valor que rige ahora si el proyecto lo cambió (dentro de conMateriales); null si es el del despacho.
export function materialCorregido(clave) {
  const r = RUTAS[clave];
  return r && leer(r) !== DESPACHO[clave] ? leer(r) : null;
}

const aPlano = (m) => ({
  fcColumnas: m.fc.columnas, fcVigas: m.fc.vigas, fcLosa: m.fc.losa, fcCimentacion: m.fc.cimentacion, fcColumnetas: m.fc.columnetas, fy: m.fy,
  recubrimientoCimentacion: m.recubrimiento.cimentacion, recubrimientoColumnas: m.recubrimiento.columnas, recubrimientoVigas: m.recubrimiento.vigas,
  recubrimientoLosa: m.recubrimiento.losa, recubrimientoColumnetas: m.recubrimiento.columnetas,
});
// Los valores planos ({fcVigas: 280, …}) de unos materiales: para guardarlos con el modelo.
export const valoresDeMateriales = aPlano;

// Corre fn con los materiales del proyecto puestos en CRITERIOS y los devuelve al terminar (también
// si fn falla o es asíncrona). Sin materiales (null) corre fn tal cual.
// Si dos generaciones se solapan (una espera mientras corre otra), los valores del despacho se guardan al
// entrar la primera y se restauran al salir la última: CRITERIOS nunca queda con los de un proyecto.
let anidadas = 0, delDespacho = null;
const estribosAhora = () => ({estribo: CRITERIOS.columnas.estribo, distribucionPorSeccion: CRITERIOS.columnas.distribucionPorSeccion, estribosFijados: CRITERIOS.columnas.estribosFijados});
export function conMateriales(materiales, fn) {
  if (!materiales?.fc) return fn();
  const nuevos = aPlano(materiales);
  const antes = {...Object.fromEntries(Object.entries(RUTAS).map(([k, r]) => [k, leer(r)])), estribos: estribosAhora()};
  if (anidadas++ === 0) delDespacho = antes;
  // Estribos de columna que fijó el ingeniero: rigen el cuadro, los pórticos y el metrado.
  if (materiales.estribos) Object.assign(CRITERIOS.columnas, {...(materiales.estribos.barra ? {estribo: materiales.estribos.barra} : {}), estribosFijados: materiales.estribos, ...(materiales.estribos.distribucion ? {distribucionPorSeccion: () => materiales.estribos.distribucion} : {})});
  for (const [k, [a, b]] of Object.entries(RUTAS)) if (Number(nuevos[k]) > 0) CRITERIOS[a][b] = nuevos[k];
  // Anidadas: cada una devuelve lo que había al entrar; la última en salir, siempre los del despacho.
  const restaurar = () => {
    const vuelta = --anidadas > 0 ? antes : delDespacho;
    for (const [k, [a, b]] of Object.entries(RUTAS)) CRITERIOS[a][b] = vuelta[k];
    Object.assign(CRITERIOS.columnas, vuelta.estribos);
    if (anidadas === 0) delDespacho = null;
  };
  let r;
  try { r = fn(); } catch (e) { restaurar(); throw e; }
  if (r && typeof r.then === "function") return r.finally(restaurar);
  restaurar();
  return r;
}

// Partes del generador que todavía no leen el valor del proyecto (archivos de otros dueños): mientras estén
// en false, si el proyecto se aparta del despacho en ese punto se AVISA en vez de darlo por hecho.
// Quien integre el cambio pone la bandera en true (ver el informe de integración en la prueba
// tests/agente/parametros-diseno.test.mjs).
export const INTEGRACION = {
  fcCimentacionEnDiseno: true,      // integrado: cimentacionPlano.js usa CRITERIOS.concreto.cimentacion
  fcLosaEnDiseno: true,             // integrado: aligeradoPlano.js usa CRITERIOS.concreto.losa
  fyEnVigas: true,                  // integrado: diseno/viga.js toma CRITERIOS.acero.fy (vigas, secundarias, anclajes y traslapes)
  recubrimientoEnVigas: true,       // integrado: diseno/viga.js lee CRITERIOS.vigas.recubrimiento en cada llamada
  recubrimientoEnVigaCimentacion: true, // integrado: disenarVigaCimentacion usa CRITERIOS.cimentacion.recubrimiento y lo devuelve
  albanileriaConMateriales: true,   // integrado: albanileria.js corre la verificación dentro de conMateriales
};

// Avisos para el ingeniero cuando el proyecto cambia algo que el diseño todavía no toma.
export function avisosDeIntegracion(m, I = INTEGRACION) {
  if (!m?.fc) return [];
  const D = DESPACHO, a = [];
  if (!I.fcCimentacionEnDiseno && m.fc.cimentacion !== m.fc.vigas) a.push(`OJO: la verificación de la platea o las zapatas todavía usa el f'c de las vigas (${m.fc.vigas} ${KG}), no el de la cimentación (${m.fc.cimentacion} ${KG}); las notas y el metrado ya dicen ${m.fc.cimentacion}. Revisa la cimentación antes de usarla.`);
  if (!I.fcLosaEnDiseno && m.fc.losa !== m.fc.vigas) a.push(`OJO: el diseño de viguetas y losa maciza todavía usa el f'c de las vigas (${m.fc.vigas} ${KG}), no el de la losa (${m.fc.losa} ${KG}); las notas y el metrado ya dicen ${m.fc.losa}.`);
  if (!I.fyEnVigas && m.fy !== D.fy) a.push(`OJO: el diseño de vigas todavía usa fy = ${D.fy} ${KG}; la cimentación, la losa y las notas ya usan fy = ${m.fy}.`);
  if (!I.recubrimientoEnVigas && m.recubrimiento.vigas !== D.recubrimientoVigas) a.push(`OJO: el peralte efectivo del diseño de vigas todavía usa ${cm(D.recubrimientoVigas)} cm de recubrimiento; las notas, los pórticos y el metrado ya usan ${cm(m.recubrimiento.vigas)} cm.`);
  if (!I.recubrimientoEnVigaCimentacion && m.recubrimiento.cimentacion !== D.recubrimientoCimentacion) a.push(`OJO: el diseño de las vigas de cimentación todavía usa 7 cm de recubrimiento; la platea, las zapatas, las notas y el metrado ya usan ${cm(m.recubrimiento.cimentacion)} cm.`);
  if (!I.albanileriaConMateriales && (m.fc.columnetas !== D.fcColumnetas || m.recubrimiento.columnetas !== D.recubrimientoColumnetas || m.fy !== D.fy)) a.push("La verificación E.070 (verificar_albanileria) todavía corre con los materiales del despacho: el cuadro de columnetas, las notas y el metrado sí usan los del proyecto.");
  return a;
}

// Cuantía mínima de losas, zapatas y plateas (E.060 9.7.2, que 10.5.4 aplica a losas y zapatas): 0.0018
// con barras corrugadas de fy ≥ 420 MPa (4200 kg/cm²) y 0.0020 con fy menor.
export const cuantiaMinimaLosa = (fy = CRITERIOS.acero.fy) => (Number(fy) >= 4200 ? 0.0018 : 0.002);

// Resumen para el ingeniero: «f'c (kg/cm²): columnas 210, vigas 280, losas 280 (como las vigas)…».
export function textoMateriales(m = materialesActivos()) {
  const como = {fcColumnas: "las columnas", fcVigas: "las vigas"};
  const de = (k) => (como[m.origen?.[k]] ? ` (como ${como[m.origen[k]]})` : "");
  return [
    `f'c (${KG}): columnas ${m.fc.columnas}, vigas ${m.fc.vigas}${de("fcVigas")}, losas ${m.fc.losa}${de("fcLosa")}, cimentación ${m.fc.cimentacion}${de("fcCimentacion")}, columnetas ${m.fc.columnetas}`,
    `fy ${m.fy} ${KG}`,
    `recubrimientos: cimentación ${cm(m.recubrimiento.cimentacion)} cm, columnas ${cm(m.recubrimiento.columnas)} cm, vigas ${cm(m.recubrimiento.vigas)} cm, losas ${cm(m.recubrimiento.losa)} cm, columnetas ${cm(m.recubrimiento.columnetas)} cm`,
  ].join("; ");
}

const lista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}` : xs[0] ?? "");
export const normaAcero = (fy) => (Number(fy) === 2800 ? "ASTM A615 - G40" : CRITERIOS.acero.norma ?? "ASTM A615 - G60");

// Renglón de las especificaciones técnicas con los materiales del proyecto. Recibe el renglón que
// escribe la plantilla (formatoDespacho.notasTecnicas) y devuelve el mismo con los valores del
// proyecto; lo que no es de materiales vuelve igual.
export function especificacionConMateriales(linea, m = materialesActivos()) {
  const t = String(linea ?? "");
  const general = /^Concreto f'c=\d+ kg\/cm² en (platea de cimentación|zapatas y vigas de cimentación), columnas, vigas y losas\.$/.exec(t);
  if (general) {
    // Un renglón por valor de f'c, en el orden de la nota del despacho.
    const grupos = new Map();
    for (const [el, v] of [[general[1], m.fc.cimentacion], ["columnas", m.fc.columnas], ["vigas", m.fc.vigas], ["losas", m.fc.losa]]) grupos.set(v, [...(grupos.get(v) ?? []), el]);
    return `${[...grupos].map(([v, els], i) => `${i ? "" : "Concreto "}f'c=${v} kg/cm² en ${lista(els)}`).join("; ")}.`;
  }
  if (/^Concreto f'c=\d+ kg\/cm² en columnetas de confinamiento\.$/.test(t)) return `Concreto f'c=${m.fc.columnetas} kg/cm² en columnetas de confinamiento.`;
  if (/^Acero ASTM A615 - G\d+, fy=\d+ kg\/cm²\.$/.test(t)) return `Acero ${normaAcero(m.fy)}, fy=${m.fy} kg/cm².`;
  if (/^Platea, zapatas y vigas de cimentación: [\d.]+ cm\.$/.test(t)) return `Platea, zapatas y vigas de cimentación: ${cm(m.recubrimiento.cimentacion)} cm.`;
  if (/^Columnas y vigas peraltadas: [\d.]+ cm\.$/.test(t)) {
    return m.recubrimiento.columnas === m.recubrimiento.vigas ? `Columnas y vigas peraltadas: ${cm(m.recubrimiento.columnas)} cm.`
      : `Columnas: ${cm(m.recubrimiento.columnas)} cm; vigas peraltadas: ${cm(m.recubrimiento.vigas)} cm.`;
  }
  if (/^Vigas chatas, losas aligeradas y macizas: [\d.]+ cm\.$/.test(t)) return `Vigas chatas, losas aligeradas y macizas: ${cm(m.recubrimiento.losa)} cm.`;
  return t;
}
