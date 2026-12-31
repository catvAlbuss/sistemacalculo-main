// Bucle del Agente NovaCad sobre cualquier API compatible con OpenAI
// (Ollama local por defecto). Ahorro de tokens:
//  - pocas herramientas de alto nivel (skills) con descripciones cortas;
//  - los resultados de herramientas son resúmenes, nunca el plano completo;
//  - solo se reenvían los últimos turnos de la conversación;
//  - "/no_think" desactiva el razonamiento largo de Qwen3;
//  - como máximo 3 rondas de herramientas por pedido.

import {conEfecto, ordenarPorPedido, pedidoSinVerse} from "./efectoDibujo.js";
import {SKILLS, toolDefinitions} from "./skills/index.js";
import {memoriaDelAgente} from "./conocimiento.js";
import {estadoDeSesion} from "./estadoAgente.js";
import {datosDelTexto} from "../criterios/ubicacion.js";
import {reconocerPedido} from "./preferenciasCliente.js";
import {limitacionDelPedido} from './contratoDibujo.js';
import {cambioDelTexto} from './cambiosElementos.js';
import {registrarPedido} from '../aprendizaje/registro.js';
import {aceroDeTexto} from './skills/estructuraPlano.js';
import {REVISION_TRAS_ACCION, controlDeEscrituras} from './cicloEjecucion.js';
import {resultadoParaIA} from './resultadoParaIA.js';
import {capaDelTexto} from "./skills/capas.js";
import {vigilarEmision} from "./skills/emision.js";
import {pedidoPropio, valorDelTexto} from "./intencion.js";

// memoria: "auto" | "completa" | "corta". En "auto", los modelos grandes o en la nube
// (ChatGPT, Claude, gpt-oss, >= 14B) reciben la memoria completa del agente
// (conocimiento.js); los locales chicos (Qwen 4B, 8k de contexto), solo el prompt corto.
// Motor del agente: siempre el del servidor. Proveedor (OpenAI, Gemini, Grok u Ollama local),
// clave y modelo se configuran en el .env y el navegador pasa por el proxy de Laravel
// (AgenteLlmController). La IA es el último recurso: lo que se entiende con reglas o con la red propia
// (intencion.js) se hace en el navegador, sin costo (rutaDirecta); el panel solo recibe si está listo, la memoria y si ve fotos.
export const AGENTE_SERVIDOR = {baseUrl: "/software/etabs/agente/llm", model: "servidor", apiKey: "", memoria: "completa", vision: false, sinRazonar: false, rutaDirecta: true};
export const OLLAMA_LOCAL = {baseUrl: "http://127.0.0.1:11434/v1", model: "qwen3-cad", apiKey: "", memoria: "auto"};
// OLLAMA_LOCAL queda para los scripts de evaluación (scripts/agente), no para el panel.
export const DEFAULT_AGENT_SETTINGS = AGENTE_SERVIDOR;
export const usaServidor = (settings) => String(settings?.baseUrl ?? "").startsWith("/");
const MAX_ROUNDS = 3;
// Con el motor del servidor el agente planifica, ejecuta y verifica: más pasos por pedido.
const MAX_ROUNDS_SERVIDOR = 8;
// Acciones tras las cuales el ejecutor corre la revisión de ingeniería (analizar_proyecto).
const ANALISIS_TRAS = new Set(['leer_estructura', 'proponer_estructura', 'plano_estructuras', 'construir_estructura', 'datos_proyecto', 'corregir_estructura']);
const HISTORY_TURNS = 4;

export const SYSTEM_PROMPT = [
  "Eres el Agente NovaCad, colega de ingenieros civiles en Perú. Español, breve, metros.",
  "Usa herramientas; no inventes datos ni resultados. Lee el 'Estado actual'; si el pedido es vago, sigue su siguiente paso.",
  "Casa o vivienda: casa_primer_nivel (por defecto frente 8, fondo 20, 3 dormitorios, 2 baños, cochera).",
  "Láminas de estructuras: plano_estructuras (sin conservar). Paso a paso: construir_estructura; respuesta a su pregunta pendiente: accion=responder. Ejes y columnas: leer_estructura. Vistas: vistas_plano.",
  "Proponer: proponer_estructura. Metrado: metrar_estructura. Memoria (tras el metrado): memoria_calculo. Avisos: resolver_pendientes. Corrección del ingeniero: corregir_estructura. Hz, Df, zona, suelo, categoría: datos_proyecto. Encimados: revisar_laminas. Borrar: quitar_laminas. ¿En qué vamos?: estado_proyecto.",
  "Decisión de experto no dicha ni decidida: preguntar_ingeniero (2-4 opciones, recomienda una y di por qué).",
  "Revisión de ingeniería (riesgos, luces, secciones): analizar_proyecto. Ver una vista o lámina como imagen: mirar_plano.",
  "Nunca digas que algo se hizo si no devolvió ok. Los hechos de las herramientas ya los ve el ingeniero: no los copies, interprétalos.",
  "/no_think",
].join("\n");

const MODELO_GRANDE = /gpt|claude|\bo\d|oss|cloud|sonnet|opus|haiku|fable|gemini|[:\-](?:1[4-9]|[2-9]\d|\d{3})b\b/i;
export function usaMemoriaCompleta(settings = DEFAULT_AGENT_SETTINGS) {
  if (settings.memoria === "completa") return true;
  if (settings.memoria === "corta") return false;
  const local = /\/\/(127\.0\.0\.1|localhost)[:/]/.test(settings.baseUrl ?? "");
  return !local || MODELO_GRANDE.test(settings.model ?? "");
}

// Prompt del sistema según el motor: corto para Ollama local chico; con la memoria
// del agente para modelos grandes. "/no_think" solo sirve a Qwen3.
export function promptDelSistema(settings = DEFAULT_AGENT_SETTINGS) {
  const base = SYSTEM_PROMPT.replace("\n/no_think", "");
  const qwen = /qwen/i.test(settings.model ?? "") || settings.sinRazonar === true;
  const instrucciones = usaServidor(settings) ? [
    "Eres un agente de DIBUJO: un pedido de cambio se ejecuta en el dibujo, no se contesta. corregir_estructura y datos_proyecto rehacen las láminas solos, no hace falta pedir plano_estructuras después. La medida de un elemento puntual (viga de un eje o tramo, columna, placa, zapata): cambiar_elemento, nunca reescribir su rótulo. Para lo ya dibujado (borrar, mover, copiar, girar, escalar, reescribir, tamaño de texto, capa o color; por texto, por plano o por lo que el ingeniero seleccionó en el dibujo): editar_laminas. Para AGREGAR una cota (entre ejes o de lo seleccionado), una nota, una llamada con flecha o una línea: anotar_lamina. Nunca contestes «no puedo» ni «no es posible» sin intentarlo antes con estas herramientas: un pedido de dibujo casi siempre se resuelve agregando (anotar_lamina) o editando (editar_laminas). Si de verdad ninguna sirve, di qué hiciste en su lugar y ofrece la alternativa más cercana; el pedido queda registrado para enseñártelo. Si una herramienta dice que la lámina quedó igual, dilo así y ofrece lo que sí puedes cambiar.",
    "Analiza el pedido y las capturas con la memoria del despacho. Después de generar o metrar, el ejecutor comprueba el resultado y te devuelve la evidencia: examina los pendientes, corrige los problemas que las herramientas permiten resolver y vuelve a comprobar. Un éxito terminal de generación no omite la revisión. Una cancelación, datos faltantes o una decisión humana sí detienen el pedido.",
    "No tienes acceso a ventanas externas de AutoCAD: solo al documento abierto en NovaCad y a las capturas adjuntas. resumen_plano cuenta entidades; no compara visualmente planos. El generador dibuja en los pórticos el despiece de vigas (bastones con su largo desde la cara, gancho estándar y traslapes del corrido según E.060 12.2, 12.5, 12.10–12.15 y 21.5.2.3); es una propuesta que el ingeniero revisa. f'c, fy y recubrimientos se corrigen con corregir_estructura. No borres antes de regenerar: plano_estructuras reemplaza sus láminas tras validar los datos.",
    "revisar_laminas comprueba encimados, rótulo y datos faltantes; NO es una revisión completa de detalles ni un cálculo estructural. Compara las capturas legibles con los criterios y casos aprendidos. Si faltan medidas o detalles, usa preguntar_ingeniero; no inventes medidas, armados ni verificaciones que las herramientas no hicieron.",
    "PROTOCOLO DE AGENTE (no eres un chatbot ni un menú): 1) ENTIENDE el objetivo y el estado; 2) INVESTIGA antes de responder: analizar_proyecto (revisión de ingeniería con normas), proponer_estructura (lo aprendido del despacho), leer_estructura o mirar_plano (ver la arquitectura o la lámina como imagen); 3) DECIDE como ingeniero senior: lo que la norma o la costumbre validada resuelve, lo resuelves tú y lo dices; lo dudoso lo preguntas con preguntar_ingeniero (2-4 opciones, recomienda una y di por qué); 4) EJECUTA; 5) VERIFICA lo que hiciste (revisar_laminas y mirar_plano sobre la lámina generada: ¿encimados, faltantes, algo fuera de lugar?); 6) CIERRA con criterio: qué hiciste, qué verificaste, riesgos y la siguiente acción que recomiendas. Nunca respondas solo 'listo': aporta lo que un ingeniero vería (luces, secciones, datos supuestos, riesgos sísmicos). Sé proactivo: si ves un problema que nadie pidió revisar, dilo.",
    "Trabaja como agente, no como chat: para un objetivo (estructurar el módulo, terminar o revisar el proyecto) planifica los pasos, ejecuta las herramientas en orden, VERIFICA lo hecho (revisar_laminas después de plano_estructuras; ver_metrado después de metrar_estructura; estado_proyecto para ver lo pendiente), corrige con corregir_estructura o pregunta con preguntar_ingeniero si hace falta una decisión, y cierra con un análisis breve: qué hiciste, qué verificaste, qué riesgos ves y qué recomiendas.",
    "Detente ante una pregunta pendiente o cancelación. Solo afirma cambios que consten en resultados ok de herramientas. Distingue observaciones visuales de verificaciones y cambios ejecutados.",
    "La identidad del documento y vista actuales manda sobre casos aprendidos e historial. No encierres otro proyecto en los módulos XIV/XV. Distingue inventario histórico de láminas realmente generadas, formato observado de papel físico confirmado, y cargas de referencia de datos del proyecto.",
    "Si no conoces un detalle, consulta las referencias con proponer_estructura y lee la vista actual antes de decidir. No inventes un reentrenamiento de OpenAI: consultar patrones aprendidos no cambia sus pesos. No repitas generación con los mismos argumentos sin una corrección real. Los pendientes y el alcance de revisar_laminas son obligatorios: no presentes esos controles como validación estructural ni omitas lo que no se pudo resolver.",
  ] : [];
  return [base, ...instrucciones, ...(usaMemoriaCompleta(settings) ? ["", memoriaDelAgente()] : []), ...(qwen ? ["/no_think"] : [])].join("\n");
}

// Qwen3 y otros modelos pueden devolver su razonamiento entre <think>...</think>.
export const stripThinking = (value) => String(value ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^[\s\S]*<\/think>/, "").trim();

function parseArguments(raw) {
  if (raw && typeof raw === "object") return raw;
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

// El modelo escribió mal la llamada a la herramienta (Ollama: "XML syntax error…" con 500).
const LLAMADA_MAL_ESCRITA = /XML syntax error|tool call|function call|unexpected (end|token)|failed to parse/i;

async function chat({settings, messages, tools, fetchImpl, signal, temperature = 0.2, obligar = false, sinHerramientas = false}) {
  const response = await fetchImpl(`${settings.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    signal,
    // Por el servidor: sesión y token CSRF de Laravel, nunca una clave desde el navegador.
    headers: usaServidor(settings)
      ? {"Content-Type": "application/json", Accept: "application/json", "X-Requested-With": "XMLHttpRequest", "X-CSRF-TOKEN": (typeof document !== "undefined" ? document.querySelector('meta[name="csrf-token"]')?.content : "") ?? ""}
      : {"Content-Type": "application/json", ...(settings.apiKey ? {Authorization: `Bearer ${settings.apiKey}`} : {})},
    ...(usaServidor(settings) ? {credentials: "same-origin"} : {}),
    body: JSON.stringify({model: settings.model, messages, tools, tool_choice: sinHerramientas ? "none" : obligar && tools ? "required" : "auto", temperature, stream: false}),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (usaServidor(settings)) {
      // El proxy ya devuelve un mensaje claro (sin clave, límite de pedidos, proveedor caído).
      let mensaje = "";
      try { mensaje = JSON.parse(detail).error?.message ?? ""; } catch { /* no es JSON */ }
      throw new Error(mensaje || `El servidor del agente respondió ${response.status}.`);
    }
    if (response.status === 402) throw new Error("El modelo elegido es de pago (nube). Usa un modelo local, por ejemplo qwen3-cad.");
    if (response.status === 404) throw new Error(`El modelo "${settings.model}" no existe en el servidor. Revisa la configuración.`);
    const error = new Error(`El servidor del modelo respondió ${response.status}. ${detail.slice(0, 160)}`);
    if (response.status >= 500 && LLAMADA_MAL_ESCRITA.test(detail)) error.llamadaMalEscrita = true;
    throw error;
  }
  const data = await response.json();
  return {message: data.choices?.[0]?.message ?? {role: "assistant", content: ""}, usage: data.usage};
}

// Un reintento (más determinista) si el modelo escribió mal la llamada; si vuelve a pasar,
// un mensaje que se entienda en lugar del error crudo de Ollama.
async function chatConReintento(opciones) {
  try { return await chat(opciones); } catch (error) {
    if (!error.llamadaMalEscrita) throw error;
  }
  try { return await chat({...opciones, temperature: 0}); } catch (error) {
    if (!error.llamadaMalEscrita) throw error;
    throw new Error(`El modelo "${opciones.settings.model}" no escribió bien la llamada a la herramienta (dos veces). No se hizo ningún cambio en el plano. Prueba de nuevo o usa qwen3-cad, que es el evaluado para el agente.`);
  }
}

const NOMBRES = {plano_estructuras: "las láminas de estructuras", datos_proyecto: "los datos del proyecto", quitar_laminas: "quitar las láminas", editar_laminas: "el cambio en la lámina", anotar_lamina: "lo que pediste agregar a la lámina", cambiar_elemento: "el cambio del elemento", columnetas: "las columnetas", aplicar_rigidez: "el cambio de la propuesta", aplicar_diseno: "el diseño en las láminas", corregir_estructura: "la corrección", vistas_plano: "las vistas del plano", leer_estructura: "las columnas y ejes"};

// La respuesta final sale de lo que realmente pasó, no de lo que el modelo diga: un modelo
// chico puede decir "Se generaron las láminas" aunque la herramienta haya fallado.
// - Herramienta que falló (sin un intento posterior que funcionara): se dice que no se hizo.
// - Herramientas que funcionaron con 'mensaje': ese mensaje y sus avisos, tal cual.
// - Ninguna herramienta: el texto del modelo, pero sin afirmar cambios que no ocurrieron.
export function respuestaHonesta(textoModelo, steps) {
  const ultimo = new Map();
  for (const s of steps) ultimo.set(s.tool, s);
  const fallidos = [...ultimo.values()].filter((s) => s.result?.ok === false);
  const hechos = [...ultimo.values()].filter((s) => s.result?.ok !== false && s.result?.mensaje);
  const partes = [];
  const hayResultadosPrevios = steps.some((s) => s.result?.ok === true && !s.result.sinCambios && !s.result.omitida);
  for (const s of fallidos) partes.push(`No pude hacer ${NOMBRES[s.tool] ?? s.tool}: ${s.result.error ?? "error desconocido"}. ${hayResultadosPrevios ? 'Los resultados de las acciones completadas se muestran a continuación.' : 'No se cambió el plano.'}`);
  for (const s of hechos) {
    const avisos = (s.result.avisos ?? []).filter(Boolean);
    // Con resumen corto (plano_estructuras): lo esencial, lo que debe confirmar y a lo más 3 avisos.
    const corto = Boolean(s.result.resumen);
    const vistos = corto ? avisos.slice(0, 3) : avisos;
    partes.push([s.result.resumen ?? s.result.mensaje,
      ...(s.result.decidido?.length ? ["Decidiste:", ...s.result.decidido.map((d) => `• ${d}`)] : []),
      ...(s.result.paraElIngeniero ? [s.result.paraElIngeniero] : []),
      ...vistos.map((a) => `Aviso: ${a}`),
      ...(corto && avisos.length > vistos.length ? [`(${avisos.length - vistos.length} aviso(s) más en el detalle)`] : [])].join("\n"));
  }
  if (partes.length) return partes.join("\n\n");
  const texto = stripThinking(textoModelo);
  if (!steps.length && /\b(gener[ée]|he generado|se (han )?generado|correg[íi]|mejor[ée]|modifiqu[ée]|actualic[ée]|listo)\b/i.test(texto || "listo")) {
    return 'No hice cambios en el plano: no se ejecutó ninguna herramienta.';
  }
  return texto || "No hice cambios en el plano.";
}

// ---- Ruta directa: pedidos inequívocos sin pasar por el modelo (costo 0, siempre la misma) ----
// Solo cuando no hay duda: si el pedido trae números, correcciones o datos del proyecto, decide
// el modelo (tiene que extraer valores). Medido con casos-evaluacion: nunca elige mal; lo que
// no reconoce lo deja al modelo.
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Números, correcciones o datos: hay que extraer valores → decide el modelo.
const DATOS_O_CORRECCION = /\d|\b(corrig|correg|debe ser|deberia|es maciza|maciz|segun|estudio de suelos|zona|suelo|categoria|hz|df|cambia|en vez|no es|usa |conserva|casa|vivienda|dormitorio)/;
export function rutaDirecta(texto, memoria = null) {
  const t = sinTildes(texto).trim();
  // «con IA: …», «analízalo a fondo»: el ingeniero pide el razonamiento, no la acción directa.
  if (/^(con|usa|usando) (la )?ia\b|\ba fondo\b/.test(t)) return null;
  // Con una pregunta abierta, la respuesta es para esa pregunta.
  const p = memoria?.construccion?.pendiente;
  if (p) {
    const dicho = t.replace(/[.!¡]+/g, "").trim(), si = /^(si|ok|dale|lo recomendado|la recomendada|el recomendado|recomendad[oa])$/.test(dicho);
    const hits = (p.opciones ?? []).filter((o) => dicho === sinTildes(o.valor) || dicho === sinTildes(o.texto) || (dicho.length > 3 && sinTildes(o.texto).startsWith(dicho)));
    const o = hits.length === 1 ? hits[0] : si ? (p.opciones ?? []).find((x) => x.recomendada) : null;
    return o ? {tool: "construir_estructura", args: {accion: "responder", clave: p.clave, valor: String(o.valor)}} : null;
  }
  if (memoria?.preguntaAbierta && (t.split(/\s+/).length <= 3 || memoria.preguntaAbierta.opciones?.some((o) => sinTildes(o) === t))) return null;
  return valorDelTexto(texto) ?? rutaExacta(texto, memoria) ?? pedidoPropio(texto);
}
// «genera las láminas y saca el metrado»: cada parte con su herramienta, en orden. Si una sola parte no
// se entiende, null: el pedido entero va a la IA (nunca se hace la mitad en silencio).
const OTRA_ACCION = /\s*(?:,|\by\b|\bluego\b|\bdespu[eé]s\b)+\s+(?=(?:luego |despu[eé]s |tambi[eé]n )?(?:gener|saca|s[aá]came|revis|comprueb|verific|metr|dibuj|borr|quit|cambi|corrig|dime|expl[ií]c|agreg|pon|mu[eé]v|haz|hazme|calcul|descarg|export|el metrado|los metrados|las l[aá]minas)[a-záéíóú]*)/i;
export function rutasDirectas(texto, memoria = null) {
  const partes = String(texto ?? "").split(OTRA_ACCION).map((p) => p.trim()).filter(Boolean);
  if (partes.length < 2 || memoria?.construccion?.pendiente) { const r = rutaDirecta(texto, memoria); return r ? [r] : null; }
  const rutas = partes.map((p) => rutaDirecta(p, memoria));
  if (rutas.every((r) => r?.tool)) return rutas.filter((r, i) => rutas.findIndex((q) => q.tool === r.tool && JSON.stringify(q.args) === JSON.stringify(r.args)) === i);
  return null;
}
const ADVERTENCIAS = "(advertencias?|errores|error|alertas?|avisos?|pendientes?|observaciones|problemas?|supuestos?|fallas?|incumplimientos?)";
export function pideResolver(t) {
  if (t.length > 110 || /\b(textos?|letras?|cotas?|rotulos?|encimad\w*|metrado|planilla|excel|logo|guardar|abrir|archivo|clientes?|de cliente)\b/.test(t)) return false;
  if (/^\W*(por que|como|cuando|donde|explica)\b/.test(t)) return false;
  return new RegExp(`\\b(soluciona\\w*|solucion\\w*|resuelv\\w*|resolver\\w*|arregl\\w*|corri\\w*|correg\\w*|subsan\\w*|levant\\w*|deshaz|deshacer|cuales son|muestra\\w*|lista\\w*|que)\\b.*\\b(${ADVERTENCIAS}|(lo|los|las) que (no cumplen?|estan? mal|falla\\w*)|arreglos)\\b`).test(t)
    && !/\b(vigas?|columnas? de|zapatas?|losa|escalera)\b.*\d/.test(t);
}
function rutaExacta(texto, memoria) {
  const t = sinTildes(texto).trim();
  // Datos del proyecto dichos en el chat (Hz, Df, zona, suelo, categoría, ubicación): se leen del
  // texto sin IA y van a Datos del proyecto; la IA ya no puede confundirlos con una corrección.
  // Qué hay en cada capa de un plano ajeno («la capa X son muebles», «qué hay en las capas»).
  const capa = capaDelTexto(texto);
  if (capa) return {tool: "capas_plano", args: capa};
  if (/\b(que|cuales|lista\w*|muestra\w*|dime)\b.*\bcapas\b/.test(t) && t.length < 80) return {tool: "capas_plano", args: {}};
  const datos = datosDelTexto(texto);
  if (Object.keys(datos).length && !/\b(genera|dibuja|haz|rehaz|estructura)\b/.test(t)) return {tool: "datos_proyecto", args: datos};
  if (!t || t.length > 160) return null;
  // Acero de la platea o las zapatas («del plano de cimentación cambia el acero a 5/8», «avero»,
  // «fierro de 1/2 @0.20»): directo, sin IA. El modelo lo mandaba a la malla y la apagaba.
  // (Vigas, columnas y losas tienen su propio armado: no entran aquí.)
  if (/\b(ac?ero|avero|fierros?|varillas?|barras?)\b|ø/.test(t) && /\b(cimenta\w*|plateas?|zapatas?)\b/.test(t)
    && !/\b(vigas?|columnas?|placas?|aligerad\w*|escaleras?|estribos?)\b|\blosas?\b(?! de cimenta)/.test(t)) {
    const valor = aceroDeTexto(texto);
    if (valor) return {tool: "corregir_estructura", args: {decision: "aceroCimentacion", valor}};
  }
  // Columnetas que la arquitectura no trae (skills/columnetas.js): proponer las que faltan, o agregar en
  // lo seleccionado o en un eje entre dos ejes. Antes no había cómo y el modelo improvisaba.
  // Tras proponerlas: «confirma», «confirma 1, 3 y 5», «sí, todas».
  if (memoria?.columnetasPropuestas?.length && !memoria.preguntaAbierta && /^(confirm\w*|si\b|ok\b|dale\b|agregalas|ponlas|todas)/.test(t) && !/\b(no|ninguna)\b/.test(t)) {
    const numeros = [...t.matchAll(/\b\d{1,3}\b/g)].map((m) => Number(m[0]));
    return {tool: "columnetas", args: {accion: "confirmar", ...(numeros.length ? {numeros} : {})}};
  }
  // «Emite los planos para construcción», «¿están aptos para construir?», «¿qué falta para construir?».
  // «Soluciona las advertencias», «arregla lo que no cumple»: con un elemento o una medida es otra corrección.
  if (pideResolver(t)) return {tool: "resolver_pendientes", args: /\b(deshaz|deshacer|revierte)/.test(t) ? {accion: "deshacer"} : /\b(cuales|que (advertencias|errores|pendientes)|lista\w*|muestra\w*)\b/.test(t) ? {accion: "ver"} : {}};
  if (/\b(emit\w*|apt[oa]s?|list[oa]s?|falta\w*|sello)\b.*\bconstru(ir|ccion)\b/.test(t) && !/\b(memoria|detalle)\b/.test(t)) return {tool: "emitir_construccion", args: {}};
  if (/\bcolumnetas?\b/.test(t)) {
    const med = /(\d+(?:[.,]\d+)?)\s*(?:cm|m)?\s*(?:x|×|por)\s*(\d+(?:[.,]\d+)?)/.exec(t);
    const seccion = med ? {seccion: med[0]} : {};
    if (/\b(propon\w*|sugier\w*|recomiend\w*)\b|\b(donde|que|las que) (falt|hagan falta)\w*/.test(t)) return {tool: "columnetas", args: {accion: "proponer", ...seccion}};
    if (/\b(agreg|anad|pon|coloc|insert|dibuj)\w*/.test(t)) {
      const ej = "([a-z]{1,2}|\\d{1,3})";
      const eje = new RegExp(`\\beje\\s+${ej}\\b.*?\\bentre\\s+(?:los\\s+)?(?:ejes?\\s+)?${ej}\\s+y\\s+(?:el\\s+)?(?:eje\\s+)?${ej}\\b`).exec(t);
      if (eje) return {tool: "columnetas", args: {accion: "agregar", eje: eje[1].toUpperCase(), entre: [eje[2].toUpperCase(), eje[3].toUpperCase()], ...seccion}};
      if (/\b(seleccion\w*|marque|marcado|aqui|esto|este muro|lo que)\b/.test(t)) return {tool: "columnetas", args: {accion: "agregar", seleccion: true, ...seccion}};
    }
    if (/^(confirm\w*|si,? (agrega|ponlas|confirma))/.test(t)) {
      const numeros = [...t.matchAll(/\b\d{1,3}\b/g)].map((m) => Number(m[0]));
      return {tool: "columnetas", args: {accion: "confirmar", ...(numeros.length ? {numeros} : {})}};
    }
  }
  // Llevar (o quitar) el diseño E.070 de columnetas y soleras a las láminas y al metrado.
  if (/\b(aplica\w*|usa|lleva\w*|pon\w*)\b.*\bdiseno\b.*\b(muros?|albanileria|columnetas?|confinamientos?|e\.? ?070)\b/.test(t)) return {tool: "verificar_albanileria", args: {aplicar: true}};
  if (/\b(quita\w*|saca\w*|retira\w*)\b.*\bdiseno\b.*\b(muros?|albanileria|columnetas?|confinamientos?|e\.? ?070)\b/.test(t)) return {tool: "verificar_albanileria", args: {aplicar: false}};
  // Verificación de albañilería confinada (E.070): «verifica los muros», «densidad de muros», «cumple la E.070».
  if (/\be\.? ?070\b|\balbanileria confinada\b|\bdensidad de muros\b|\b(verifica|revisa|chequea)\w* (la |los )?(muros|albanileria)\b/.test(t)) {
    const unidad = /\bartesanal/.test(t) ? "artesanal" : /\brejilla/.test(t) ? "rejilla" : /\bindustrial/.test(t) ? "industrial" : null;
    const pisos = /\b(\d{1,2})\s*(pisos|niveles)\b/.exec(t);
    return {tool: "verificar_albanileria", args: {...(unidad ? {unidad} : {}), ...(pisos ? {niveles: Number(pisos[1])} : {})}};
  }
  // Espesor de los muros de albañilería («los muros de tabiquería que sean de 13 cm», «de soga»).
  // Muros de contención, de corte (placas) y cercos no son esto.
  if (/\b(muros?|tabiques?|tabiqueria|albanileria)\b/.test(t) && !/\b(contencion|cerco|corte|placas?|columnetas?)\b/.test(t)) {
    const m = /\b(\d{1,2}(?:[.,]\d)?)\s*(?:cm|centimetros)\b|\b0[.,]\d{2}\s*m?\b|\b(soga|cabeza)\b/.exec(t);
    if (m && /\b(espesor|grosor|ancho|sea|sean|de|a)\b/.test(t)) return {tool: "corregir_estructura", args: {decision: "espesorMuro", valor: m[0]}};
  }
  // Editar lo ya dibujado (sin rehacer ni volver a pedir datos): cotas y orden de la lámina van
  // antes que "encimados" genérico, para que "las cotas se ven encimadas" sea un arreglo de cotas.
  if (/\b(mejora|mejorar|acomoda|acomodar|ordena|ordenar|arregla|arreglar)\b.*\bcotas?\b|\bcotas?\b.*\b(encimad|desordenad|tapad|no se leen|ilegibles?)/.test(t)) return {tool: "mejorar_cotas", args: {}};
  if (/\b(ordena|ordenar|acomoda|acomodar|alinea|alinear)\b.*\b(lamina|laminas|textos|rotulos|dibujo|plano)\b|\bdesordenad/.test(t)) return {tool: "ordenar_lamina", args: {}};
  if (/\bencimad/.test(t)) return {tool: "revisar_laminas", args: /\b(corrige|corregir|separa|arregla|quita)/.test(t) ? {corregir: true} : {}};
  // "¿Por qué platea?", "¿por qué losa maciza?": la explicación de la propuesta, sin costo.
  // Informe de lectura de la arquitectura antes de dibujar (qué identificó, norma, datos, recomendación).
  if (/\b(informe|diagnostico|que identificaste|que encontraste|que (requisitos|requerimientos))\b|\b(analiza|revisa|lee)\w*\b.*\barquitectura\b/.test(t) && !/\blaminas?\b.*\b(norma|ingeniero)\b/.test(t)) {
    return {tool: "informe_arquitectura", args: /\b(descarga|html|pdf|cliente|imprim)/.test(t) ? {descargar: true} : {}};
  }
  // Pedidos del cliente sobre las láminas ("sin columnas", "quita las cotas"): se aconseja y se ejecuta.
  if (reconocerPedido(texto)) return {tool: "preferencia_laminas", args: {texto}};
  // Norma por elemento en E.060, ACI 318 y Eurocódigo 2, con los artículos leídos en el texto.
  if (/\b(aci|eurocodigos?|ec ?2|en 1992)\b|\bque (dice|pide|exige|manda)\b.*\b(norma|e\.? ?060|reglamento)\b|\b(normas?|normativa|reglamentos?)\b.*\b(para|de|en) (las? |los? |el |un |una )?(columnas?|vigas?|losas?|zapatas?|plateas?|muros?|placas?|viguetas?|aligerad\w*)\b|\bcompara\w*\b.*\b(normas?|reglamentos?)\b/.test(t)) return {tool: "norma_elemento", args: {texto}};
  // "¿Por qué platea?", "justifica la viga", "¿en qué norma…?": la decisión con su norma y su fuente.
  if (/^[¿]?\s*(por que|porque)\b|\b(justific\w*|fundament\w*|en que norma|que norma|segun que norma|de donde (sale|salio|sacaste))\b/.test(t)) {
    return {tool: "justificar", args: {tema: t.replace(/^[¿]?\s*(por que|porque)\s+|\b(justifica\w*|fundamenta\w*)\s+/g, "").replace(/[?¿]/g, "").trim()}};
  }
  if (/\b(paso a paso|guiame|guia(me)? la|construye|construir|construyamos)\b/.test(t) && !/\bcasa|vivienda\b|^\W*(cuanto|cuando|como|por que|se puede)\b/.test(t)) return {tool: "construir_estructura", args: {accion: "iniciar"}};
  if (/^[¿]?\s*(en que vamos|que falta|que (llevas|tenemos|decidiste|hiciste)|estado del proyecto|resumen del proyecto)\b/.test(t)) return {tool: "estado_proyecto", args: {}};
  // Revisión de las láminas contra la norma (revisorNorma.js).
  if (/\brevisa\w*\b.*\b(como ingeniero|contra la norma|con la norma)\b|\bque (le )?falta\w*\b.*\blaminas?\b|\bchecklist\b/.test(t)) return {tool: "revisar_norma", args: {}};
  // Estructura liviana (postes en los cruces): «columnas de 0.25x0.25 en los cruces» → láminas con ellas.
  const enCruces = /\bcolumnas?\b.*?\b(\d+(?:[.,]\d+)?)\s*(?:x|por)\s*(\d+(?:[.,]\d+)?)\b.*\b(cruces?|postes?|ejes)\b/.exec(t);
  if (enCruces) return {tool: "plano_estructuras", args: {columnas_en_cruces: `${enCruces[1].replace(",", ".")}x${enCruces[2].replace(",", ".")}`}};
  // Estilo del despacho aprendido de sus planos terminados (skills/estiloDespacho.js).
  if (/\b(olvida|borra)\w*\b.*\bestilo\b/.test(t)) return {tool: "olvidar_estilo", args: {}};
  if (/\bque estilo\b|\b(aprendiste|has aprendido)\b.*\bestilo\b/.test(t)) return {tool: "estado_estilo", args: {}};
  if (/\baprend\w*\b.*\b(estilo|de (este|mis|estos) planos?)\b|\basi dibujo yo\b/.test(t)) return {tool: "aprender_estilo", args: {}};
  // Aprender a dibujar con el cliente (aprendizajeDibujo.js).
  if (/\b(olvida|borra)\w*\b.*\b(aprendi\w*|correcciones|criterio)\b/.test(t)) return {tool: "olvidar_aprendizaje", args: {}};
  if (/\baprend\w*\b.*\b(correcci\w*|como dibujo|mi criterio|de mi)\b|\bya corregi\b/.test(t) && !/\bque aprendiste\b/.test(t)) return {tool: "aprender_correcciones", args: {}};
  if (/\bque (aprendiste|has aprendido)\b|\bcomo vas aprendiendo\b/.test(t)) return {tool: "estado_aprendizaje", args: {}};
  // Ciclo fusionado NovaCad + Análisis Estructural.
  if (/\b(estructura y analiza|haz todo el ciclo|ciclo completo|proceso completo|disena y dibuja|analiza y disena)\b/.test(t)) return {tool: "ciclo_completo", args: {}};
  // Diseño verificado en Análisis Estructural de vuelta a las láminas.
  if (/\b(aplica\w*|trae\w*|usa|actualiza\w*)\b.*\bdiseno\b|\bdiseno (del|de) analisis\b/.test(t)) return {tool: "aplicar_diseno", args: {}};
  // Modelo de análisis (.e2k) desde la arquitectura: antes del filtro de datos (".e2k" lleva un número).
  if (/\b(envia\w*|manda\w*|pasa\w*|lleva\w*|abre|abrir)\b.*\banalisis\b|\bmodelo (de|para) (analisis|etabs)\b|\be2k\b|\bexporta\w*\b.*\betabs\b/.test(t)) {
    return {tool: /\babr(e|ir)\b/.test(t) && !/\bmodelo\b/.test(t) ? "abrir_analisis" : "modelo_analisis", args: {}};
  }
  if (DATOS_O_CORRECCION.test(t)) return null;
  if (/\b(borra|quita|elimina|limpia)\b.*\blaminas?\b/.test(t)) return {tool: "quitar_laminas", args: {}};
  // Memoria de cálculo: pedirla, no preguntar qué es ni hablar de la memoria descriptiva.
  if (/\bmemorias? de calculos?\b/.test(t) && !/\b(que es|por que|explica\w*|descriptiva)\b/.test(t)) return {tool: "memoria_calculo", args: {}};
  if (/\b(metrado|metrados|metrar|metra|metramos|metremos|metrame|metralo|cantidades)\b/.test(t) && !/\b(inflad|equivocad|exagerad|no (cuadra|coincide)|esta(n)? mal|muy (alto|bajo)|por que|explica)/.test(t)) return {tool: "metrar_estructura", args: /\b(excel|xlsx|descarga)/.test(t) ? {excel: true} : {}};
  if (/\brevis(a|ar|ame)\b.*\blaminas?\b/.test(t)) return {tool: "revisar_laminas", args: {}};
  if (/\bvistas\b/.test(t)) return {tool: "vistas_plano", args: {}};
  if (/\b(analiza|analizar|propon|propone|proponer)\b|\bque (estructura|cimentacion|losa)\b|\ble corresponde\b/.test(t)) return {tool: "proponer_estructura", args: {}};
  if (/\b(lee|leer|detecta|detectas)\b.*\b(ejes|columnas)\b|\bque columnas\b/.test(t)) return {tool: "leer_estructura", args: {}};
  // Generar láminas: solo si se pide hacerlas, no en una pregunta ("explícame la estructura…").
  const pregunta = /^[¿]?\s*(por que|porque|como|explica|explicame|cuanto|cual|que es)\b/.test(t);
  if (!pregunta && /\b(plano|planos|laminas?) de estructuras?\b|^(estructura|estructurar|estructurale)\b|\b(genera\w*|hazme|haz|dibuja\w*|crea\w*|saca\w*|prepara\w*) (todas )?(las |mis )?laminas?( completas?)?( por favor)?[.!]*$|\b(genera|hazme|haz|dibuja|arma|necesito|quiero)\b.*\b(estructura|cimentacion)\b/.test(t)) {
    const cimentacion = /\bzapatas?\b/.test(t) ? "zapatas" : /\bplatea\b/.test(t) ? "platea" : null;
    return {tool: "plano_estructuras", args: cimentacion ? {cimentacion} : {}};
  }
  return null;
}

function contenidoDelUsuario(text, imagenes, settings) {
  if (!imagenes.length) return text;
  return settings.vision
    ? [{type: "text", text}, ...imagenes.map((url) => ({type: "image_url", image_url: {url, detail: "high"}}))]
    : `${text}\n(El ingeniero adjuntó ${imagenes.length} foto(s), pero este motor no dispone de visión.)`;
}

function respuestaConAnalisis(textoModelo, steps, analizar = false) {
  // Una narración del modelo no es evidencia de cambios ni de confirmación humana: los hechos
  // salen de las herramientas. Con el motor del servidor, lo que el modelo razonó se muestra
  // aparte, como análisis (antes se descartaba y el agente parecía un menú de comandos).
  // Las imágenes de mirar_plano y la revisión de ingeniería automática son insumo del modelo,
  // no hechos que se repitan al ingeniero (su contenido lo explica el análisis).
  const visibles = analizar ? steps.filter((s) => !(s.automatica && s.tool === 'analizar_proyecto') && s.tool !== 'mirar_plano') : steps;
  const hechos = respuestaHonesta(visibles.length ? '' : textoModelo, visibles);
  // El agente razona a la vista: con el motor del servidor su análisis (riesgos, criterio y
  // recomendación) va siempre, también después de crear láminas; solo se quitan las frases que
  // afirman acciones que no constan en las herramientas.
  const analisis = analizar && steps.length ? soloAnalisis(textoModelo) : "";
  if (!analisis) return hechos;
  return visibles.length ? `${hechos}\n\nAnálisis: ${analisis}` : analisis;
}

// Del texto del modelo se quitan las frases que afirman acciones o confirmaciones que no constan
// en las herramientas ("He agregado…", "corregí…", "confirmado por el ingeniero"): el análisis
// observa, advierte y recomienda; los hechos solo salen de las herramientas.
const AFIRMA_ACCION = /\b(he|hemos|ya)\s+(agregado|añadido|incluido|generado|corregido|modificado|dibujado|actualizado|eliminado|borrado|cambiado|aplicado|verificado|completado)\b|\b(agregu[ée]|añad[íi]|inclu[íi]|gener[ée]|correg[íi]|modifiqu[ée]|dibuj[ée]|actualic[ée]|elimin[ée]|borr[ée]|cambi[ée]|apliqu[ée]|verifiqu[ée]|complet[ée])\b|confirmad[oa]s?\s+por\s+el\s+ingeniero|aprobad[oa]s?\s+por\s+el\s+ingeniero|aprobad[oa]s?\s+para\s+obra|despiece\s+complet|list[oa]s?\s+para\s+(obra|construir|construcci|entrega)|cumpl(e|en)\s+(con\s+)?(toda\s+)?la\s+norma|verificad[oa]s?\s+estructuralmente/i;
export function soloAnalisis(texto) {
  const frases = stripThinking(texto).split(/(?<=[.!?])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
  return frases.filter((f) => !AFIRMA_ACCION.test(f)).join(" ").trim();
}

// ---- Análisis del resultado con IA (motor del servidor) ----
// Después de una acción, el modelo lee los hechos y responde como ingeniero: qué observa, qué
// riesgo o supuesto ve y qué conviene hacer ahora. Una llamada corta, sin herramientas.
const ANALIZABLES = new Set(["plano_estructuras", "metrar_estructura", "proponer_estructura", "revisar_laminas", "leer_estructura", "vistas_plano", "estado_proyecto", "ver_metrado", "construir_estructura"]);
const PROMPT_ANALISIS = [
  "Analiza estos resultados como ingeniero estructural del despacho, en 3 a 6 líneas cortas:",
  "1) qué observas o verificas en los hechos (no repitas el mensaje de la herramienta);",
  "2) riesgos o supuestos: datos por defecto, avisos, valores fuera de rango, lo que el ingeniero debe confirmar;",
  "3) la siguiente acción concreta que recomiendas (una herramienta o una pregunta al ingeniero).",
  "No afirmes cambios que no estén en los resultados. No inventes medidas, armados ni verificaciones. Español, directo.",
].join("\n");
function resumirResultado(r = {}) {
  const corto = (v, n) => (typeof v === "string" ? v.slice(0, n) : v);
  const {mensaje, resumen, avisos, paraElIngeniero, decidido, error, ok, partidas, contraste, encimados} = r;
  return {ok, error, mensaje: corto(mensaje, 1500), resumen: corto(resumen, 800), avisos: (avisos ?? []).slice(0, 8),
    paraElIngeniero: corto(paraElIngeniero, 800), decidido, encimados, partidas: corto(partidas, 1500),
    contraste: Array.isArray(contraste) ? contraste.filter((c) => c && c.dentro === false).slice(0, 8) : undefined};
}
export async function analizarResultado({text, steps, settings, context, fetchImpl = globalThis.fetch?.bind(globalThis), signal}) {
  if (!usaServidor(settings) || !settings.analizarResultados) return null;
  const hechos = steps.filter((s) => ANALIZABLES.has(s.tool) && s.result?.ok !== false && !s.result?.opciones?.length);
  if (!hechos.length) return null;
  const estado = context ? estadoDeSesion(context) : "";
  const messages = [
    {role: "system", content: promptDelSistema(settings)},
    ...(estado ? [{role: "system", content: estado}] : []),
    {role: "system", content: PROMPT_ANALISIS},
    {role: "user", content: `Pedido del ingeniero: ${String(text ?? "").slice(0, 400)}\nResultados de las herramientas (hechos):\n${JSON.stringify(hechos.map((s) => ({herramienta: s.tool, resultado: resumirResultado(s.result)}))).slice(0, 6000)}`},
  ];
  try {
    const {message} = await chat({settings, messages, tools: undefined, fetchImpl, signal, temperature: 0.2});
    return soloAnalisis(message?.content) || null;
  } catch { return null; }
}

// ¿El mensaje responde la pregunta pendiente de la construcción guiada? Si no (otro pedido), se pausa:
// se guarda en memoria.construccionPausada y deja de bloquear; «sigue el paso a paso» la retoma.
export function pausarConstruccionSiCambiaDeTema(texto, accionSolicitada, memoria) {
  const p = memoria?.construccion?.pendiente;
  if (!p || accionSolicitada?.herramienta === "construir_estructura") return null;
  const t = sinTildes(texto).trim();
  const opciones = (p.opciones ?? []).flatMap((o) => [sinTildes(o.valor), sinTildes(o.texto).split(/[\s(—-]+/).slice(0, 2).join(" ")]).filter((x) => x && x.length >= 2);
  const responde = !t || t.split(/\s+/).length <= 3 || opciones.some((o) => t.includes(o))
    || /^(si|no|ok|dale|la (primera|segunda|recomendada)|el recomendado|lo recomendado|recomendad\w*|sigue|continua|siguiente)\b/.test(t)
    || /\b(paso a paso|construccion|construye)\b/.test(t);
  if (responde) return null;
  memoria.construccionPausada = memoria.construccion;
  delete memoria.construccion;
  return `Dejé en pausa el paso a paso (pregunta: «${p.pregunta}») para atender tu pedido; di «sigue el paso a paso» para retomarlo.`;
}

function esperaRespuesta(resultado, context, revisionDisponible = false) {
  return Boolean((resultado?.terminal && !(resultado.ok && revisionDisponible)) || resultado?.cancelado || resultado?.opciones?.length
    || context?.memoria?.construccion?.pendiente
    || (context?.memoria?.consultas?.consultas?.length && !context.memoria.consultas.respondidas));
}

// history: [{role: "user"|"assistant", content, imagenes?}] de turnos anteriores.
// imagenes: fotos del ingeniero como data URL (observaciones). Si el motor ve imágenes van al
// modelo; si no, solo se avisa que las adjuntó (quedan guardadas como observación).
// ¿El ingeniero pide CAMBIAR el dibujo? (no una pregunta ni un pedido de explicación).
const VERBO_DE_CAMBIO = /\b(acot\w+|copi\w+|duplic\w+|escal(ar|alo|ala|alos|alas)\b|anot\w+|senal\w+|rotul\w+|cambi\w+|corrig\w+|correg\w+|muev\w+|mover|quit\w+|borr\w+|elimin\w+|agreg\w+|anad\w+|pon|ponle|ponlo|pone\w*|coloc\w+|reemplaz\w+|modific\w+|ajust\w+|arregl\w+|rehaz\w*|rehac\w+|actualiz\w+|sub[ei]\w*|baj[ae]\w*|aument\w+|reduc\w+|agrand\w+|achic\w+|gir[ae]\w*|alarg\w+|acort\w+|dibuj\w+|redibuj\w+)\b|\besta (mal|equivocad\w+|errad\w+)\b|\bse (confundio|equivoco)\b|\bno es asi\b|\b(debe|deberia|tiene que) (ser|ir|estar|llevar)\b|\b(va|van) con\b|\ben vez de\b/;
export function pideCambio(texto) {
  const t = sinTildes(texto).trim();
  if (!t || /^[¿]?\s*(por que|porque|como|que|cual|cuanto|cuando|donde|explica\w*|puedes|podrias|sabes)\b/.test(t) && !/\b(cambia|corrige|quita|borra|mueve|agrega|pon)\b/.test(t)) return false;
  return VERBO_DE_CAMBIO.test(t);
}
// El plano no quedó distinto: la primera línea de la respuesta, antes que cualquier otra cosa.
const PLANO_IGUAL = "⚠ El plano sigue IGUAL: comparé el dibujo antes y después y no cambió nada.";
const CORRIGEN = new Set(["cambiar_elemento", "corregir_estructura", "aplicar_rigidez", "aplicar_diseno", "columnetas"]);
const SIN_CAMBIO = "⚠ La lámina NO cambió con este pedido: todavía no sé dibujarlo así. Lo dejé registrado para que me lo enseñen (no se pierde). Mientras tanto puedo: agregar cotas, notas o llamadas («acota entre A y C en cimentación», «pon la nota VER DETALLE 1 junto a B/2»); mover, copiar, girar, escalar, borrar o reescribir lo dibujado (selecciónalo y dime qué hacer); o cambiar medidas y decisiones («la viga del eje B es de 30x60», «la losa es maciza», «Hz 0.80»).";

// El agente actúa sobre el dibujo: si el pedido era un cambio y la lámina quedó igual, se dice sin
// rodeos (nunca una respuesta de chat que parezca un cambio hecho).
export async function runAgent(opciones) {
  const {text, context} = opciones, medible = typeof context?.revisionDibujo === "number", antes = context?.revisionDibujo;
  // Con una pregunta pendiente del paso a paso, el agente solo volvía a esa pregunta: el cliente pedía
  // otra cosa («para los planos de losas aligeradas») y le contestaba «¿malla o bastones?». Si el
  // mensaje no responde la pregunta, la construcción guiada queda en pausa y se atiende el pedido.
  const pausada = pausarConstruccionSiCambiaDeTema(text, opciones.accionSolicitada, context?.memoria);
  const {resultado: r, efecto} = await conEfecto(context, (medir) => ejecutarPedido({...opciones, medir}));
  if (pausada) r.reply = `${r.reply ?? ""}\n\n${pausada}`.trim();
  // Redibujar lo mismo no es un cambio: manda la comparación del dibujo (efectoDibujo.js); el contador solo
  // queda para contextos que no se pueden comparar.
  const corrigio = r.steps.some((s) => CORRIGEN.has(s.tool) && s.result?.ok !== false);
  const cambio = medible && (efecto ? efecto.cambio && !(efecto.soloRotulo && corrigio) : context.revisionDibujo !== antes);
  const pendiente = r.steps.some((s) => s.result?.cancelado || s.result?.opciones?.length) || Boolean(context?.memoria?.construccion?.pendiente);
  // Si la herramienta ya dijo por qué no se hizo, el consejo general confunde.
  const explicado = r.directa && r.steps.some((s) => s.result?.ok === false && s.result.error);
  const igual = medible && !cambio && !pendiente && (corrigio || (explicado && pideCambio(text)));
  if (medible && pideCambio(text) && !cambio && !pendiente && !explicado && !r.steps.some((s) => s.result?.yaEra) && !r.reply.includes(SIN_CAMBIO)) {
    if (!igual) r.reply = `${r.reply}\n\n${SIN_CAMBIO}`.trim();
    // Lo que el agente no supo dibujar queda registrado: es la lista real de lo que le falta aprender.
    const pedido = {texto: String(text ?? "").slice(0, 500), herramientas: [...new Set(r.steps.map((s) => s.tool))].slice(0, 10),
      errores: r.steps.map((s) => s.result?.error).filter(Boolean).slice(0, 3).map((e) => String(e).slice(0, 200))};
    try { void Promise.resolve((context.registrarPedido ?? registrarPedido)(pedido)).catch(() => {}); } catch { /* sin servidor */ }
  }
  // Una acción que debía cambiar el dibujo y no lo cambió se dice primero, no al final ni entre líneas.
  if (igual && !r.reply.startsWith("⚠")) {
    r.reply = `${efecto?.soloRotulo ? "⚠ Solo cambió el rótulo (fecha o cuadro de revisiones): la estructura dibujada sigue igual." : PLANO_IGUAL}\n${r.reply}`.trim();
  }
  // Cambió, pero la medida que pidió no se lee en lo nuevo: que lo revise.
  const sinVerse = cambio && corrigio ? pedidoSinVerse(text, efecto) : [];
  if (sinVerse.length) r.reply = `${r.reply}\n⚠ Ojo: pediste ${sinVerse.join(" y ")} y no lo encuentro escrito en lo que cambió. Revísalo en el plano.`;
  return medible ? {...r, dibujoCambiado: cambio, efecto: efecto?.cambio ? ordenarPorPedido(efecto, text) : null} : r;
}

// Herramientas que calculan y dibujan (pueden tardar en planos grandes): el panel muestra el aviso
// «Creando…» y, antes de empezar, se ceden dos cuadros al navegador para que el aviso se pinte (si el
// cálculo arranca en seguida, la pestaña no alcanza a mostrarlo y parece colgada).
export const DIBUJAN = {
  plano_estructuras: "Creando las láminas de estructuras", construir_estructura: "Construyendo la estructura",
  corregir_estructura: "Aplicando tu corrección y redibujando las láminas", datos_proyecto: "Guardando los datos y redibujando las láminas",
  cambiar_elemento: "Rediseñando el elemento y redibujando", aplicar_rigidez: "Aplicando la propuesta y redibujando", aplicar_diseno: "Aplicando el diseño a las láminas",
  columnetas: "Ubicando las columnetas y redibujando", verificar_albanileria: "Verificando los muros (E.070)", resolver_pendientes: "Resolviendo las advertencias y redibujando", metrar_estructura: "Sacando el metrado", memoria_calculo: "Preparando la memoria de cálculo",
  editar_laminas: "Editando la lámina", anotar_lamina: "Agregando a la lámina", quitar_laminas: "Quitando las láminas", revisar_laminas: "Revisando las láminas", modelo_analisis: "Armando el modelo de análisis",
};
export const cederAlNavegador = () => new Promise((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0)));
export async function correrHerramienta(skill, args, context, onProgress = () => {}) {
  const r = await conAvisoDeCarga(skill, args, context, onProgress);
  const aviso = vigilarEmision(context); // un dibujo emitido que cambió ya no es el que se firmó
  return aviso && r && typeof r === "object" ? {...r, avisos: [...(r.avisos ?? []), aviso], ...(r.mensaje ? {mensaje: `${r.mensaje}\n${aviso}`} : {})} : r;
}
async function conAvisoDeCarga(skill, args, context, onProgress) {
  const titulo = DIBUJAN[skill?.name];
  if (!titulo) return skill.run(args, context);
  onProgress({fase: "dibujando", herramienta: skill.name, mensaje: `${titulo}…`, carga: titulo});
  await cederAlNavegador(); await cederAlNavegador();
  try { return await skill.run(args, context); } finally { onProgress({fase: "dibujado", herramienta: skill.name}); }
}

// Lo dibujado sin IA se revisa igual que con ella (textos encimados, metrado): es local y no cuesta.
async function comprobarDirecto(step, {settings, context, skills, onStep, onProgress}) {
  const r = step.result;
  if (!usaServidor(settings) || !r?.ok || r.omitida || r.cancelado || r.opciones?.length || esperaRespuesta(r, context, true)) return [step];
  const revisor = skills.find((s) => s.name === (REVISION_TRAS_ACCION[step.tool] ?? (r.rehecho ? "revisar_laminas" : null)));
  if (!revisor || revisor.name === step.tool) return [step];
  onProgress({fase: "verificando", mensaje: "Comprobando tu proyecto…"});
  const args = revisor.name === "revisar_laminas" ? {corregir: true} : {};
  let result;
  try { result = await revisor.run(args, context); } catch (error) { result = {ok: false, error: error?.message ?? String(error)}; }
  const comprobacion = {tool: revisor.name, args, result, automatica: true};
  onStep(comprobacion);
  return [step, comprobacion];
}

const CAMBIOS_DIRECTOS = new Set(["cambiar_elemento", "editar_laminas", "anotar_lamina", "aplicar_rigidez"]);
async function ejecutarPedido({medir = () => null, text, imagenes = [], history = [], accionSolicitada, settings = DEFAULT_AGENT_SETTINGS, context, skills = SKILLS, fetchImpl = globalThis.fetch?.bind(globalThis), onStep = () => {}, onProgress = () => {}, signal}) {
  const limitacion = limitacionDelPedido(text, history, context?.memoria ?? {});
  if (limitacion && !usaServidor(settings)) return {reply: limitacion, steps: [], usage: {prompt: 0, completion: 0}};
  if (limitacion) {
    const consultas = new Set(['resumen_plano', 'buscar_textos', 'leer_estructura', 'vistas_plano', 'proponer_estructura', 'estado_proyecto', 'analizar_proyecto', 'mirar_plano']);
    skills = skills.filter((s) => consultas.has(s.name));
  }
  const tools = toolDefinitions(skills);
  // Lo que el usuario escribió: las herramientas solo aceptan datos del proyecto que estén ahí
  // (un modelo chico inventaba "suelo S2, zona 3, Df 2.50" en "genera el plano con platea").
  if (context?.memoria) context.memoria.ultimoPedido = String(text ?? "");
  // Pedido inequívoco y sin fotos: la herramienta corre directo, sin gastar tokens.
  // «la viga del eje B es de 30x60»: inequívoco. Se ejecuta directo (sin IA que pueda contestar con texto).
  // Lo mismo el botón que confirma un cambio: se hace con sus argumentos, no con los que elija el modelo.
  const boton = (CAMBIOS_DIRECTOS.has(accionSolicitada?.herramienta) || accionSolicitada?.directa) && !limitacion ? accionSolicitada : null;
  const puntual = boton ? boton.args ?? {} : !imagenes.length && !accionSolicitada && !limitacion ? cambioDelTexto(text) : null;
  const skillPuntual = puntual && skills.find((s) => s.name === (boton?.herramienta ?? "cambiar_elemento"));
  if (skillPuntual) {
    onProgress({fase: 'creando', mensaje: 'Rediseñando y redibujando el elemento…'});
    const args = boton ? {...(boton.args ?? {})} : {accion: "cambiar", ...puntual}; // con accion "quitar" si pidió deshacer su último cambio
    let result;
    try { result = await correrHerramienta(skillPuntual, args, context, onProgress); } catch (error) { result = {ok: false, error: error?.message ?? String(error)}; }
    const step = {tool: skillPuntual.name, args, result};
    onStep(step);
    const pasos = await comprobarDirecto(step, {settings, context, skills, onStep, onProgress});
    return {reply: respuestaHonesta("", pasos), steps: pasos, usage: {prompt: 0, completion: 0}, directa: true};
  }
  const recientes = history.slice(-HISTORY_TURNS);
  const ultimaCaptura = imagenes.length ? null : history.findLast((m) => m.role === "user" && m.imagenes?.length);
  const directa = !imagenes.length && !ultimaCaptura && settings.rutaDirecta !== false ? rutasDirectas(text, context?.memoria) : null;
  if (directa?.[0].respuesta) return {reply: directa[0].respuesta, steps: [], usage: {prompt: 0, completion: 0}, directa: true};
  if (directa && !limitacion && directa.every((d) => skills.some((s) => s.name === d.tool))) {
    const pasos = [];
    for (const {tool, args} of directa) {
      let result;
      try { result = await correrHerramienta(skills.find((s) => s.name === tool), args, context, onProgress); } catch (error) { result = {ok: false, error: error?.message ?? String(error)}; }
      const step = {tool, args, result};
      onStep(step);
      pasos.push(...await comprobarDirecto(step, {settings, context, skills, onStep, onProgress}));
      if (!result?.ok || esperaRespuesta(result, context, directa.length > 1)) break; // lo que sigue depende de esto
    }
    const ultimo = pasos.at(-1), pendiente = ultimo.automatica && ultimo.result?.ok === false;
    const hechos = respuestaHonesta("", pasos) + (pendiente ? "\nLa comprobación quedó pendiente; no doy el proyecto por terminado." : "");
    const analisis = esperaRespuesta(ultimo.result, context) ? null : await analizarResultado({text, steps: pasos, settings, context, fetchImpl, signal});
    return {reply: analisis ? `${hechos}\n\nAnálisis: ${analisis}` : hechos, steps: pasos, usage: {prompt: 0, completion: 0}, directa: true};
  }
  const contenido = contenidoDelUsuario(text, imagenes, settings);
  // Solo la captura más reciente: permite seguir revisándola sin inflar cada pedido
  // con todas las fotos antiguas ni perderla tras un error temporal del proveedor.
  const historial = recientes.map((m) => ({role: m.role, content: m === ultimaCaptura ? contenidoDelUsuario(m.content, m.imagenes, settings) : m.content}));
  if (ultimaCaptura && !recientes.includes(ultimaCaptura)) historial.unshift({role: "user", content: contenidoDelUsuario(ultimaCaptura.content, ultimaCaptura.imagenes, settings)});
  const analizar = usaServidor(settings);
  // El estado de la sesión va en cada pedido (pocos tokens): el modelo no se pierde entre turnos.
  // Va después del historial: cambia en cada turno y, delante, impedía reutilizar lo que el proveedor
  // ya tiene en caché (instrucciones + historial), que se cobra más barato.
  const estado = context ? estadoDeSesion(context) : "";
  const messages = [{role: "system", content: promptDelSistema(settings)}, ...historial, ...(estado ? [{role: "system", content: estado}] : []), {role: "user", content: contenido}];
  if (limitacion) messages.splice(1, 0, {role: 'system', content: `Capacidad pendiente de implementación: ${limitacion} Investiga las referencias disponibles para precisar qué falta. Este pedido solo permite consultas; no está permitido modificar el CAD ni afirmar que el detalle se generó.`});
  if (accionSolicitada && !limitacion) {
    if (!skills.some((s) => s.name === accionSolicitada.herramienta)) throw new Error('La acción solicitada no está disponible.');
    messages.splice(1, 0, {role: 'system', content: `El usuario seleccionó una acción del panel: ${JSON.stringify(accionSolicitada)}. Ejecuta esa acción con esos argumentos y continúa comprobando el resultado. No sustituyas sus valores por otros.`});
  }
  const steps = [];
  const usage = {prompt: 0, completion: 0};
  const escrituras = controlDeEscrituras();
  let accionAplicada = false;
  let analisisPendiente = false, analisisHecho = false;
  // Pedido de cambio contestado con texto y sin tocar el dibujo: una vez se le exige actuar.
  const revisionInicial = typeof context?.revisionDibujo === "number" ? context.revisionDibujo : null;
  // ¿Sigue igual el dibujo? Aunque se haya redibujado (compara; no cuenta).
  const sigueIgual = () => context.revisionDibujo === revisionInicial || medir()?.cambio === false;
  let insistido = false, obligar = false;
  const imagenesDelLote = [];
  const maxRondas = analizar ? MAX_ROUNDS_SERVIDOR : MAX_ROUNDS;
  for (let round = 0; round <= maxRondas; round++) {
    let respuesta;
    try {
      onProgress({fase: 'pensando', mensaje: 'Preparando tu proyecto…'});
      // Última ronda: solo texto. En el servidor las herramientas siguen declaradas (Claude las exige si el
      // historial las usó, y así se conserva la caché).
      respuesta = await chatConReintento({settings, messages, tools: round < maxRondas || analizar ? tools : undefined, sinHerramientas: analizar && round >= maxRondas, fetchImpl, signal, obligar});
      obligar = false;
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      // La IA no respondió antes de hacer nada: la acción del botón (o el pedido inequívoco) igual se
      // ejecuta en el navegador, sin IA — un botón nunca debe depender del servidor del modelo.
      const plan = !steps.length ? (accionSolicitada ? {tool: accionSolicitada.herramienta, args: accionSolicitada.args ?? {}} : rutaDirecta(text, context?.memoria)) : null;
      const skillPlan = plan?.tool && skills.find((s) => s.name === plan.tool);
      if (skillPlan) {
        let result;
        try { result = await correrHerramienta(skillPlan, {...(plan.args ?? {})}, context, onProgress); } catch (e) { result = {ok: false, error: e?.message ?? String(e)}; }
        const step = {tool: plan.tool, args: plan.args ?? {}, result};
        steps.push(step);
        onStep(step);
        return {reply: `${respuestaHonesta("", steps)}\n\n(La IA no respondió —${error.message}—: hice la acción directamente, sin ella.)`, steps, usage, directa: true};
      }
      if (!steps.length) throw error;
      return {reply: `${respuestaHonesta("", steps)}\n\nNo pude completar el análisis con IA: ${error.message}`, steps, usage};
    }
    const {message, usage: used} = respuesta;
    usage.prompt += used?.prompt_tokens ?? 0;
    usage.completion += used?.completion_tokens ?? 0;
    const calls = message.tool_calls ?? [];
    if (!calls.length && analizar && !insistido && !limitacion && round < maxRondas && revisionInicial !== null && pideCambio(text) && sigueIgual()
        && !steps.some((s) => s.result?.cancelado || s.result?.opciones?.length)) {
      insistido = true; obligar = true;
      messages.push({role: "assistant", content: message.content ?? ""},
        {role: "system", content: "El ingeniero pidió un CAMBIO en su lámina y el dibujo sigue igual. No respondas con texto: ejecuta AHORA la herramienta que lo cambia. cambiar_elemento (medida de una viga, columna, placa, zapata o viga de cimentación: rediseña y redibuja), corregir_estructura (cimentación, acero de la platea o zapatas, losa, espesores: rehace las láminas sola), datos_proyecto (Hz, Df, zona, suelo, categoría, niveles: rehace las láminas), editar_laminas (borrar, mover, copiar, girar, escalar, reescribir, cambiar el tamaño, la capa o el color de lo ya dibujado, por texto o por lo seleccionado), anotar_lamina (agregar una cota entre ejes o de lo seleccionado, una nota, una llamada o una línea), preferencia_laminas (quitar u ocultar partes) u ordenar_lamina. Si de verdad ninguna herramienta puede hacerlo, usa preguntar_ingeniero con opciones concretas de lo que SÍ puedes cambiar."});
      continue;
    }
    if (!calls.length) return {reply: limitacion ? `${steps.length ? `${respuestaHonesta('', steps)}\n\n` : ''}${limitacion}` : respuestaConAnalisis(message.content, steps, analizar), steps, usage};

    messages.push({role: "assistant", content: message.content ?? "", tool_calls: calls, ...(message.bloques_claude ? {bloques_claude: message.bloques_claude} : {})});
    const revisiones = new Map();
    let repeticion = false;
    for (const call of calls) {
      const skill = skills.find((item) => item.name === call.function?.name);
      const args = parseArguments(call.function?.arguments);
      if (!accionAplicada && skill?.name === accionSolicitada?.herramienta) {
        Object.assign(args, accionSolicitada.args ?? {});
        call.function.arguments = JSON.stringify(args);
        accionAplicada = true;
      }
      if (!escrituras.permitir(skill?.name, args)) {
        const result = {ok: true, sinCambios: true, mensaje: 'No repetí la misma escritura: no hubo una corrección de datos o decisiones que justificara otro dibujo. Queda pendiente resolver la diferencia detectada.'};
        const step = {tool: skill?.name, args, result};
        steps.push(step);
        onStep(step);
        repeticion = true;
        break;
      }
      let result;
      try {
        onProgress({fase: skill?.name === 'corregir_estructura' ? 'corrigiendo' : 'creando', mensaje: 'Creando tu proyecto…'});
        // Rehacer usa el reemplazo del generador, después de validar las entradas.
        // Una llamada de borrado inventada por el modelo no debe adelantarse a esa validación.
        result = skill?.name === 'quitar_laminas' && !/\b(borra|borrar|elimina|eliminar|quita|quitar|limpia)\b/i.test(text)
          ? {ok: true, omitida: true, sinCambios: true, mensaje: 'No ejecuté un borrado separado: el generador valida los datos antes de reemplazar sus láminas.'}
          : skill ? await correrHerramienta(skill, args, context, onProgress) : {ok: false, terminal: Boolean(limitacion), error: limitacion || `Herramienta desconocida: ${call.function?.name}`};
      } catch (error) {
        result = {ok: false, error: error?.message ?? String(error)};
      }
      // Una imagen (mirar_plano) no va en el mensaje de herramienta ni en el historial: se envía
      // al modelo con visión como mensaje aparte, después de responder todo el lote.
      if (result?.imagen) {
        if (settings.vision) imagenesDelLote.push({titulo: result.mensaje, url: result.imagen});
        result = {...result, imagen: undefined, conImagen: Boolean(settings.vision), ...(settings.vision ? {} : {aviso: "Este motor no tiene visión: no puedo mirar la imagen."})};
      }
      const step = {tool: call.function?.name, args, result};
      steps.push(step);
      onStep(step);
      messages.push({role: "tool", tool_call_id: call.id, content: JSON.stringify(resultadoParaIA(result))});
      if (analizar && result?.ok && ANALISIS_TRAS.has(skill?.name)) analisisPendiente = true;
      if (skill?.name === 'analizar_proyecto') analisisHecho = true;
      escrituras.registrar(skill?.name, result);
      const revisor = analizar && result?.ok && !result.omitida ? skills.find((s) => s.name === (REVISION_TRAS_ACCION[skill?.name] ?? (result.rehecho ? 'revisar_laminas' : null))) : null;
      // No ejecutar otras llamadas del mismo lote si una necesita respuesta humana.
      if (esperaRespuesta(result, context, Boolean(revisor))) return {reply: respuestaHonesta("", steps), steps, usage};
      // Una revisión pedida por el modelo satisface la comprobación pendiente del lote.
      if (result?.ok && !result.omitida) revisiones.delete(skill?.name);
      if (revisor) revisiones.set(revisor.name, revisor);
    }
    // Responder primero todas las llamadas del lote antes de añadir otro mensaje assistant.
    for (const revisor of revisiones.values()) {
        // Esta comprobación es una obligación del ejecutor, incluso si el modelo olvida pedirla.
        onProgress({fase: 'verificando', mensaje: 'Comprobando tu proyecto…'});
        const revisionArgs = revisor.name === 'revisar_laminas' ? {corregir: true} : {};
        let revision;
        try { revision = await revisor.run(revisionArgs, context); }
        catch (error) { revision = {ok: false, error: error?.message ?? String(error)}; }
        const comprobacion = {tool: revisor.name, args: revisionArgs, result: revision, automatica: true};
        steps.push(comprobacion);
        onStep(comprobacion);
        const id = `revision-${steps.length}`;
        // Mensajes completos de herramientas: el proveedor recibe evidencia, no una promesa.
        messages.push({role: 'assistant', content: '', tool_calls: [{id, type: 'function', function: {name: revisor.name, arguments: JSON.stringify(revisionArgs)}}]},
          {role: 'tool', tool_call_id: id, content: JSON.stringify(resultadoParaIA(revision))});
        if (revision?.ok === false || esperaRespuesta(revision, context)) return {reply: `${respuestaHonesta('', steps)}\nLa comprobación quedó pendiente; no doy el proyecto por terminado.`, steps, usage};
    }
    // Revisión de ingeniería obligatoria (una por pedido) después de leer, proponer o dibujar:
    // el modelo siempre tiene con qué razonar como ingeniero, aunque olvide pedirla.
    const analista = analisisPendiente && !analisisHecho ? skills.find((s) => s.name === 'analizar_proyecto') : null;
    if (analista) {
      analisisHecho = true;
      let analisis;
      try { analisis = await analista.run({}, context); } catch (error) { analisis = {ok: false, error: error?.message ?? String(error)}; }
      const paso = {tool: analista.name, args: {}, result: analisis, automatica: true};
      steps.push(paso);
      onStep(paso);
      const id = `analisis-${steps.length}`;
      messages.push({role: 'assistant', content: '', tool_calls: [{id, type: 'function', function: {name: analista.name, arguments: '{}'}}]},
        {role: 'tool', tool_call_id: id, content: JSON.stringify(resultadoParaIA(analisis))});
    }
    for (const img of imagenesDelLote.splice(0)) {
      messages.push({role: 'user', content: [{type: 'text', text: `Imagen pedida con mirar_plano — ${img.titulo} Analízala con criterio de ingeniero.`}, {type: 'image_url', image_url: {url: img.url, detail: 'high'}}]});
    }
    if (repeticion) return {reply: respuestaHonesta('', steps), steps, usage};
    const ronda = steps.slice(-calls.length);
    // El motor del servidor continúa analizando. Las decisiones pendientes pertenecen
    // al ingeniero: no se envía otra ronda que pueda contestarlas por él.
    if (!analizar && ronda.every((s) => s.result?.ok !== false && s.result?.mensaje)) return {reply: respuestaHonesta("", steps), steps, usage};
  }
  return {reply: steps.length ? respuestaHonesta("", steps) : "Se alcanzó el límite de pasos para este pedido.", steps, usage};
}
