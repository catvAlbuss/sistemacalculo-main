// Entiende qué pide una frase del chat sin IA externa: red propia (aprendizaje/redIntencion.js, entrenada
// en Rust) para las formas de hablar, y lectura exacta para lo que trae un valor («losa de 25», «3 pisos»).
// Costo cero. Ante la duda, null: decide la IA.
import {predecirPapel} from "../lectura/capasPorForma.js";
import {RED_INTENCION} from "../aprendizaje/redIntencion.js";
import {VOCABULARIO_INTENCION} from "../aprendizaje/vocabularioIntencion.js";

const normal = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.,/*+()'\s-]/g, " ").replace(/\s+/g, " ").trim();
const VACIAS = new Set("el la los las un una de del al a y o en con por para que me te se lo le su mi tu es".split(" "));
const raiz = (p) => p.slice(0, 5);

// Palabras (por su raíz) y pares seguidos. «que» y «no» cuentan; los artículos, solo dentro de los pares.
export function fichas(texto) {
  const p = normal(texto).replace(/[.,/*+()'-]/g, " ").split(" ").filter(Boolean);
  const utiles = p.filter((x) => !VACIAS.has(x) || x === "que").map(raiz);
  return [...utiles, ...utiles.slice(1).map((x, i) => `${utiles[i]}_${x}`)];
}
export function rasgosDeFrase(texto, vocabulario = VOCABULARIO_INTENCION) {
  const f = new Set(fichas(texto)), sueltas = [...f].filter((x) => !x.includes("_"));
  const nuevas = sueltas.filter((x) => !vocabulario.includes(x)).length;
  return [...vocabulario.map((v) => (f.has(v) ? 1 : 0)), Math.min(12, sueltas.length) / 12, sueltas.length ? nuevas / sueltas.length : 1, /\bno\b/.test(normal(texto)) ? 1 : 0];
}

const SEGURO = {quitar_laminas: 0.9, plano_estructuras: 0.85}; // lo que cambia el dibujo pide más
// Correcciones, datos o explicaciones: necesitan valores o criterio, no una de estas acciones.
const NO_ES_ACCION = /\b(corrig|correg|cambi|debe|deberia|maciz|segun|suelo|zona|categoria|usa |casa|vivienda|explic|esto\b|mal\b|inflad|no me|logo|detalle|arquitectura\b.*\b(quita|borra)|(quita|borra|elimina)\w* .*arquitectura)/;
export function intencionPorRed(texto, red = RED_INTENCION) {
  const t = normal(texto);
  if (!red || !t || t.length > 110 || /\d|\bno\b|\b(pero|excepto|salvo|en vez|solo)\b/.test(t) || (NO_ES_ACCION.test(t) && !/\b(corrig|arregla|separa)\w* .*(textos|letras|rotulos)/.test(t))) return null;
  const r = rasgosDeFrase(t);
  if (r.at(-2) > 0.34 || r.at(-3) < 1.5 / 12) return null; // palabras que nunca vio, o una sola
  const [clase, p] = Object.entries(predecirPapel(r, red)).sort((a, b) => b[1] - a[1])[0];
  return clase !== "ia" && p >= (SEGURO[clase] ?? 0.8) ? {clase, confianza: p} : null;
}

const PREGUNTA = /^\W*(por que|porque|como|que|cual|cuanto|cuando|donde|explica|se puede|puedes|podrias|conviene|y si)\b/;
// Correcciones y datos con un valor claro. Solo frases cortas y de un solo tema.
export function valorDelTexto(texto) {
  const t = normal(texto);
  if (!t || t.length > 80) return null;
  // Cuentas: «cuánto es 1.4*0.45+1.7*0.2», «calcula 3.5x4.2x0.2».
  const cuenta = /^(?:cuanto (?:es|da|sale)|calcula(?:me)?|resuelve)?\s*([\d\s.,()+*/x-]+)$/.exec(t);
  if (cuenta && /\d\s*[-+*/x]\s*[\d(]/.test(cuenta[1])) return {tool: "calcular", args: {tipo: "operacion", expresion: cuenta[1].replace(/x/g, "*").replace(/(\d),(\d)/g, "$1.$2").trim()}};
  if (PREGUNTA.test(t) || /\bno\b|\b(si|aunque|pero|y)\b/.test(t)) return null;
  // «El proyecto está en Huancayo», «queda en el distrito de…»: el lugar lo busca (o pregunta) la herramienta.
  if (/^(?:(?:el|la|mi|este|esta) (?:proyecto|obra|edificio|edificacion|terreno|casa|vivienda|colegio) )?(?:esta|queda|es|se ubica|sera) en (?:el |la )?[a-z][a-z ,]{3,60}$/.test(t)
    && !/\b(lamina|plano|eje|planta|piso|nivel|archivo|dibujo|capa|zona|suelo|ingles|concreto|acero|madera|proceso|curso|corte|esquina|revision)\w*\b/.test(t)) return {tool: "datos_proyecto", args: {ubicacion: String(texto).trim()}};
  // Tipo de cimentación. «X en vez de Y»: manda X.
  const pide = t.replace(/\b(en vez de|en lugar de|y no)\b.*$/, "");
  const cim = [...new Set([...pide.matchAll(/\b(zapatas?|plateas?)\b/g)].map((m) => m[1].replace(/s$/, "")))];
  if (cim.length === 1 && /\b(usa|usar|usemos|cambia\w*|pon\w*|mejor|que sea|sera|debe ser|es con|va con|prefiero|pasa\w* a)\b/.test(pide)
    && !/\d|\b(acero|fierro|varilla|malla|peralte|nota|cota|detalle|texto|corte|debajo|corrida|combinada|eje|lamina|genera|dibuja)\w*\b/.test(pide)) return {tool: "corregir_estructura", args: {decision: "cimentacion", valor: cim[0] === "platea" ? "platea" : "zapatas"}};
  if (/\b(sotano|semisotano|bano|escalera|cisterna|ultimo|techo|azotea|eje|ambiente|cimentacion|paño|pano)\b/.test(t)) return null;
  const dicha = /^(?:la )?losa(?: de este modulo)? (?:es|va|debe ser) (maciza|aligerada),?(?: corrigel[ao]| cambial[ao])?$/.exec(t);
  if (dicha) return {tool: "corregir_estructura", args: {decision: "losa", valor: dicha[1]}};
  const tipo = /^(?:(?:usa|pon|cambia|quiero|mejor)\s+)?(?:la |una )?losas?\s+(?:(?:que )?(?:sea|es|sera|debe ser|va|a)\s+)?(maciza|aligerada)$/.exec(t);
  if (tipo) return {tool: "corregir_estructura", args: {decision: "losa", valor: tipo[1]}};
  const esp = /^(?:(?:usa|pon|cambia|quiero|mejor)\s+)?(?:la |el |una |un )?(?:losa|aligerado|losa aligerada)\s+(?:(?:que )?(?:sea|es|sera|debe ser|a)\s+)?(?:de\s+)?(?:h\s*)?(0?[.,]?\d{2})\s*(?:cm|m)?$/.exec(t);
  if (esp) {
    const v = Number(esp[1].replace(",", ".")), m = v >= 1 ? v / 100 : v;
    if ([0.17, 0.2, 0.25, 0.3].some((x) => Math.abs(x - m) < 0.001)) return {tool: "corregir_estructura", args: {decision: "espesorLosa", valor: m.toFixed(2)}};
  }
  return null;
}

export const RESPUESTA_CHARLA = "¡Hola! Con el plano de arquitectura abierto puedo:\n• **«genera las láminas»**: cimentación, losas, pórticos y cuadros.\n• **«saca el metrado en excel»**.\n• **Corregir**: «usa zapatas», «la losa es de 25», «la viga del eje B es de 30x60».\n• **Revisar**: «revisa las láminas», «¿por qué platea?».\n• **Planos de otro despacho**: «qué hay en las capas» y «la capa X son muebles».\n\nTodo eso lo hago sin gastar IA. Para lo demás, pregúntame con tus palabras.";

// Pedido entendido sin IA, después de las reglas exactas de agentRunner: {tool, args} o {respuesta}, o null.
export function pedidoPropio(texto) {
  const t = normal(texto);
  // Los pisos van en el panel de datos (deciden cargas y cimentación): se dice dónde, sin gastar.
  if (/^(son|tiene|tendra|sera|hay|el (edificio|proyecto|modulo) (es|tiene|tendra|sera))\b[a-z ]{0,12}\b\d{1,2} (pisos|niveles)$/.test(t)) return {respuesta: "El número de pisos se pone en **▤ Datos del proyecto** (cambia cargas, sismo y cimentación). Guárdalo ahí y rehago las láminas con ese dato."};
  const i = /^(hola|gracias|ayuda|ayudame|(muchas|mil) gracias|buen(os|as) (dias?|tardes|noches))$/.test(t) ? {clase: "charla", confianza: 1} : intencionPorRed(texto);
  // «quisiera las láminas», «constrúyeme los planos»: pedir láminas en general nunca es otra cosa.
  const laminas = /^(por favor )?(puedes |podrias |quiero que )?(quiero|quisiera|necesito|dame|haz\w*|hacer|gener\w*|constru\w*|saca\w*|dibuj\w*|crea\w*|prepara\w*|rehaz\w*|dale con) (todas |todos )?(las |los |mis )?(laminas|planos)( (de estructuras?|del? (este |el )?(modulo|proyecto)|por favor|porfa|ya|ahora))*$/.test(t);
  if (laminas) return {tool: "plano_estructuras", args: {}};
  if (!i) return null;
  if (i.clase === "charla") return {respuesta: /\b(gracias|perfecto|excelente|genial|muy bien|bien hecho|buen trabajo|te pasaste)\b/.test(t) ? "¡A ti! Cuando quieras seguimos: láminas, metrado o correcciones." : RESPUESTA_CHARLA};
  const args = {};
  if (i.clase === "metrar_estructura" && /\b(excel|descarga|exporta|baja)/.test(t)) args.excel = true;
  if (i.clase === "revisar_laminas" && /\b(corrig|arregla|separa)/.test(t)) args.corregir = true;
  if (i.clase === "plano_estructuras") { const c = /\bzapatas?\b/.test(t) ? "zapatas" : /\bplatea\b/.test(t) ? "platea" : null; if (c) args.cimentacion = c; }
  return {tool: i.clase, args, confianza: i.confianza};
}
