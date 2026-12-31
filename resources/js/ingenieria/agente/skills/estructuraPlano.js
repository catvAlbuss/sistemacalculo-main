// Skills que leen la estructura de un plano abierto (columnas y ejes) y
// predimensionan sus zapatas aisladas para Cimentación 2.0.

import {identificarPlano, mensajeTipoDePlano} from '../../lectura/tipoDePlano.js';
import {L, line, circle, text, rect} from "../../cad/primitives.js";
import {detectarColumnas, areasTributarias, deducirEjes, predimensionarZapatas, CARGAS_POR_DEFECTO} from "../../diseno/estructura.js";
import {ejesDesdeColumnas} from "../../lectura/ejesDeducidos.js";
import {ejesSinLeer, leerVista, textoPlano, columnasDesdePostes} from "../../lectura/lectorPlano.js";
import {continuarColumnas} from "../../lectura/continuidadColumnas.js";
import {firmaDeLectura, marcasDeLectura, modeloDeLectura, textoDeLectura} from "../../lectura/modeloLectura.js";
import {textoDeCapas} from "./capas.js";
import {nivelesBajoTierra, perimetroBajoTierra} from "../../lectura/nivelesBajoTierra.js";
import {nivelesRotulados} from "../../planos/porticoPlano.js";
import {cisternasEnPlanta, murosDelEdificio} from "../../planos/cimentacionPlano.js";
import {laminaEstructuras} from "../../laminas/laminaEstructuras.js";
import {completarPlanta, corregirColumnasConPisos, laminasConPlantillaPorTramos, parasolesDelEdificio} from "../../laminas/laminasPlantilla.js";
import {CAMPOS_TECNICOS, datosTecnicos, parametrosSismicos} from "../../criterios/datosProyecto.js";
import {cajaTexto, seEncima, desencimarTextos, planearSeparacion, destacharTextos} from "../../laminas/cajasTexto.js";
import {paresCercanos} from "../../laminas/indiceEspacial.js";
import {rasgosDeArquitectura, geometriaDeLecturas, integrarGeometriaAprendida, proponer, textoPropuesta, casosDeUso, DECISIONES, nivelDeTitulo, rangoDeNivelesDeTitulo, nombreVisible} from "../../aprendizaje/casos.js";
import {CASOS, EVENTOS_USO} from "../../aprendizaje/casosAprendidos.js";
import {registrarEvento, eventosDeUso, rasgosParaGuardar} from "../../aprendizaje/registro.js";
import {firmaModelo} from "../../memoria/memoriaCalculo.js";
import {metradoEstructuras, aplicarCorrecciones, criteriosMetrado} from "../../metrado/metrado.js";
import {terminosAprendidos} from "../../metrado/terminologia.js";
import {descargarPlanilla} from "../../metrado/planillaExcel.js";
import {ambientesDeLosa, voladosDesdePlanta} from "../../planos/aligeradoPlano.js";
import {verificarCoherencia, textoHz} from "../coherencia.js";
import {consultasDelPlano, aplicarRespuestas, textoConsultas, cimentacionRecomendada, esCubiertaLiviana} from "../consultas.js";
import {buscarUbicacion, textoUbicacion, categoriaPorUso} from "../../criterios/ubicacion.js";
import {moduloUnico, numeroModulo, vistasDelModulo, formatoDeReferencia, memoriaParaModulo} from "../referenciasProyecto.js";
import {datosTecnicosFaltantes, firmaDeGeneracion} from '../contratoDibujo.js';
import {cargarModeloCliente, decidirMuroDeContexto} from './aprendizajeDibujo.js';
import {cargarEstiloDespacho} from './estiloDespacho.js';
import {preferenciasDe, registroDe} from './justificacion.js';
import {resumenRegistro} from '../../criterios/justificacion.js';
import {revisarContraNorma, textoRevisorNorma} from '../../laminas/revisorNorma.js';
import {efectoEntre, fotoDelDibujo} from "../efectoDibujo.js";
import {PARAMETROS_MATERIALES, CLAVES_MATERIALES, esMaterial, valorMaterial, validarMaterial, materialesDelProyecto, conMateriales, textoMateriales, textoValorMaterial, avisosDeIntegracion, valoresDeMateriales} from '../../criterios/materiales.js';
import {estadoDeUso, textoEstadoDeUso} from '../estadoDeUso.js';
import {auditarMetrado, filasDeMetrado, textoAuditoria} from '../../metrado/auditoria.js';
import {dudasDeLectura} from '../../analisis/fidelidad.js';
import {cambiosDe, columnasConCambios, lecturaConCambios, mismoCruce} from '../cambiosElementos.js';
import {columnetasAgregadasDe, proponerColumnetas} from '../columnetasAgregadas.js';
import {anotacionesDe, reaplicarAnotaciones} from './anotaciones.js';
import {avisoRotulo, identidadDe, revisarIdentidad} from '../identidadPlano.js';

const r2 = (value) => Math.round(value * 100) / 100;
const listaCapas = (value) => String(value ?? "").split(/[,;]/).map((capa) => capa.trim()).filter(Boolean);

// Unidades del dibujo por metro según el radio de las burbujas de eje
// (0.2-0.6 m en la práctica): más confiable que INSUNITS, que a veces miente.
const escalaPorBurbuja = (radio) => (radio >= 80 ? 1000 : radio >= 4 ? 100 : 1);

// El plano sin lo que dibujó el agente: de ahí salen todas las decisiones. Con sus propias láminas en el
// texto, al rehacerlas se leía a sí mismo (su «PTE» convertía un techo plano en uno a dos aguas).
const planoArq = (ctx) => { const p = ctx.readPlan(); return {...p, items: p.itemsArquitectura ?? p.items, todo: p.items}; };

// Rasgos de la arquitectura abierta (todas sus vistas) y la propuesta de estructura según los
// casos aprendidos (proyectos estudiados + correcciones del ingeniero). Queda en la memoria de
// la conversación para aprender de las correcciones.
async function propuestaDelPlano(ctx) {
  const plano = planoArq(ctx);
  const vistas = vistasDelModulo(plano.vistas, ctx.memoria?.estructura?.titulo || ctx.nombreDocumento?.());
  const items = vistas.length < plano.vistas.length ? plano.items.filter((it) => vistas.some((v) => {
    const m = v.caja, g = Math.max(m.x1 - m.x0, m.y1 - m.y0) * 0.15;
    return (it.puntos ?? [it.centro]).some((p) => p && p.x >= m.x0 - g && p.x <= m.x1 + g && p.y >= m.y0 - g && p.y <= m.y1 + g);
  })) : plano.items;
  const lecturas = vistas.map((vista) => ({titulo: vista.titulo, lectura: leerVista(items, vista, escalaPorBurbuja(vista.radio))}));
  const textos = items.filter((it) => it.tipo === "texto" && it.texto).map((it) => it.texto);
  const rasgos = rasgosDeArquitectura(lecturas, textos);
  // Torre con una sola planta (tanque elevado): sus títulos no dicen los niveles, pero los N.P.T. y N.T.T. sí los rotulan.
  // Solo si las plantas dan un nivel: con dos plantas o más mandan ellas (ILO 3 rotula también el techo de la escalera).
  if (!(Number(rasgos.niveles) > 1)) rasgos.niveles = nivelesRotulados(textos);
  const uso = casosDeUso([...EVENTOS_USO, ...await (ctx.eventosDeUso ?? eventosDeUso)()]);
  const propuesta = proponer(rasgos, [...CASOS, ...uso]);
  const lecturaActual = geometriaDeLecturas(lecturas);
  const casosConGeometria = CASOS.filter((caso) => caso.geometria).map((caso) => ({...caso, fuente: "pareado-validado"}));
  const geometriaAprendida = integrarGeometriaAprendida({rasgos, propuesta, casos: casosConGeometria, lecturaActual});
  propuesta.geometriaAprendida = geometriaAprendida;
  if (ctx.memoria) ctx.memoria.propuesta = {rasgos, propuesta};
  return {rasgos, propuesta};
}

// Varios niveles: el último lleva losa (así en los 9 edificios de varios niveles estudiados).
// Un nivel: lo aprendido si está confirmado; si no, losa y aviso (se le pregunta al ingeniero).
export function losaTechoParaGeneracion(niveles, decision, usarDecision) {
  if (niveles >= 2) return {losaTecho: true, aviso: null};
  const confirmada = usarDecision && !decision?.ingeniero && typeof decision?.valor === "boolean";
  return {
    losaTecho: confirmada ? decision.valor : true,
    aviso: confirmada ? null : "No se confirmó si el techo lleva losa o solo cobertura liviana; revisar el criterio con el ingeniero antes de usar estas láminas.",
  };
}

// En un solo nivel, losa o cubierta liviana cambia vigas, columnas y cimentación: mientras el ingeniero no lo
// responda ni lo corrija, sale escrito en la lámina y no solo en el chat (VINCHOS 13).
export function techoPorConfirmar(niveles, decision, decisionesSesion = []) {
  return Number(niveles) <= 1 && decision?.aviso !== null && correccionesDeSesion(decisionesSesion).losaDeTecho === undefined;
}

// Última corrección del ingeniero por decisión, en los términos del generador.
export function correccionesDeSesion(decisiones = []) {
  const ultimo = {};
  for (const d of decisiones ?? []) ultimo[d.clave] = d.valor;
  const o = {};
  if (["zapatas", "platea"].includes(ultimo.cimentacion)) o.cimentacion = ultimo.cimentacion;
  if (["entera", "bordes"].includes(ultimo.bordePlaca)) o.bordePlaca = ultimo.bordePlaca;
  if (Number(ultimo.espesorLosa) > 0) o.espesorLosa = Number(ultimo.espesorLosa);
  for (const k of ["losaDeTecho", "techoDosAguas", "mallaCimentacion", "cimientoCorrido", "parasoles"]) if (typeof ultimo[k] === "boolean") o[k] = ultimo[k];
  // «Maciza en el semisótano» es solo la losa de ese nivel; lo demás sigue la regla (aligerado salvo pedido).
  if (typeof ultimo.losa === "string" && /s[oó]tano/.test(ultimo.losa)) o.losaSotanos = {[/semi/.test(ultimo.losa) ? "semisotano" : "sotano"]: /maciz/.test(ultimo.losa) ? "maciza" : "aligerada"};
  else if (typeof ultimo.losa === "string") {
    o.losaMaciza = /maciz/.test(ultimo.losa);
    // «maciza» a secas es toda la losa; «aligerada y maciza», solo los baños.
    o.todaMaciza = o.losaMaciza && !/aligerad/.test(ultimo.losa);
  }
  if (aceroComoOpcion(ultimo.aceroCimentacion)) o.aceroCimentacion = aceroComoOpcion(ultimo.aceroCimentacion);
  if (Number(ultimo.espesorMuro) > 0) o.espesorMuro = Number(ultimo.espesorMuro);
  // f'c, fy y recubrimientos que fijó el ingeniero (criterios/materiales.js).
  for (const k of CLAVES_MATERIALES) if (Number(ultimo[k]) > 0) o[k] = Number(ultimo[k]);
  return o;
}

// Materiales del proyecto: lo que el ingeniero corrigió en esta sesión y, tras recargar, lo que corrigió en
// este mismo plano (la propuesta lo trae como «lo corregiste en este mismo plano»). Lo demás, del despacho.
export function materialesDeSesion(ctx) {
  const dec = ctx?.memoria?.propuesta?.propuesta?.decisiones ?? {};
  const delPlano = Object.fromEntries(CLAVES_MATERIALES.filter((k) => /^lo corregiste/.test(dec[k]?.regla ?? "") && Number(dec[k].valor) > 0).map((k) => [k, Number(dec[k].valor)]));
  const soloMateriales = (lista) => Object.fromEntries(Object.entries(correccionesDeSesion(lista)).filter(([k]) => esMaterial(k)));
  // Tras recargar la página, la sesión está vacía y la propuesta aún no existe: lo guardado con el proyecto
  // al generar (decisionesAgente.sesion) mantiene el f'c, fy y recubrimiento que el ingeniero corrigió.
  let guardadas = {};
  try { guardadas = soloMateriales(ctx?.datosProyecto?.()?.decisionesAgente?.sesion ?? []); } catch { /* sin datos del proyecto */ }
  const sesion = soloMateriales(ctx?.memoria?.decisionesSesion);
  const m = materialesDelProyecto({...delPlano, ...guardadas, ...sesion});
  let lista = [];
  try { lista = ctx?.datosProyecto?.()?.decisionesAgente?.sesion ?? []; } catch { /* sin datos del proyecto */ }
  const estribos = estribosDeTexto([...lista, ...(ctx?.memoria?.decisionesSesion ?? [])].findLast((d) => d.clave === "estribos")?.valor);
  return estribos ? {...m, estribos} : m;
}

// Estribos de columna dichos en el chat → {barra, distribucion} («3/8": 1@.05, 8@.10, resto @.20», «8 a 10 cm,
// resto a 20»). Sin el resto, el del despacho (0.20 m). null si no hay una distribución.
export function estribosDeTexto(texto) {
  const t = String(texto ?? "").toLowerCase().replace(/(\d),(\d)/g, "$1.$2").replace(/(^|[^\d])\.(\d)/g, "$10.$2");
  const barra = /(1\/4|3\/8|1\/2)/.exec(t)?.[1] ?? (/\b8\s*mm/.test(t) ? "8mm" : null);
  const q = t.replace(/\d\/\d\s*("|''|pulg\w*)?/g, " ").replace(/\b8\s*mm/g, " ");
  const metros = (n) => (Number(n) > 1 ? Number(n) / 100 : Number(n));
  const grupos = [...q.matchAll(/(\d+)\s*(?:estribos?\s*)?(?:@|\ba\b|\bcada\b)\s*(\d+(?:\.\d+)?)/g)].map((m) => ({n: Number(m[1]), s: metros(m[2])}));
  const resto = /r(?:es)?to\.?\s*(?:@|a|cada)?\s*(\d+(?:\.\d+)?)/.exec(q);
  const conf = grupos.findLast((g) => g.n > 1);
  if (!conf || !(conf.s >= 0.03 && conf.s <= 0.3)) return null;
  const primero = grupos.find((g) => g.n === 1)?.s ?? 0.05, r = resto ? metros(resto[1]) : 0.2, f = (v) => v.toFixed(3).replace(/0$/, "");
  return {barra: barra && barra !== "8mm" ? `${barra}"` : null, distribucion: `1@${f(primero)}, ${conf.n}@${f(conf.s)}, Rto.@${f(r)} C/E`};
}


const NOMBRE_CUADRO = {cuadroColumnas: "CUADRO DE COLUMNAS Y PLACAS", cuadroVigas: "CUADRO DE VIGAS", cuadroColumnetas: "CUADRO DE COLUMNETAS", notas: "ESPECIFICACIONES TÉCNICAS"};
// Un cambio pedido por el ingeniero se DIBUJA: si ya hay láminas del agente, se rehacen en su lugar con
// el cambio (mismo pedido de la última vez). Devuelve null si no hay láminas que rehacer.
export async function rehacerLaminas(ctx) {
  let hay = Boolean(ctx.memoria?.ultimaGeneracion);
  try { hay ||= Object.keys(ctx.generaciones?.() ?? {}).some((k) => k.startsWith("laminas:")); } catch { /* sin dibujo abierto */ }
  if (!hay) return null;
  revisarIdentidad(ctx);
  const plano = ESTRUCTURA_SKILLS.find((x) => x.name === "plano_estructuras");
  const antes = fotoDelDibujo(ctx);
  // Tras recargar la página la sesión está vacía: se retoma lo que se decidió al generar estas láminas.
  const guardadas = ctx.datosProyecto?.().decisionesAgente;
  if (!ctx.memoria.ultimaGeneracion && guardadas) {
    ctx.memoria.respuestasFormulario ??= guardadas.respuestas ?? undefined;
    ctx.memoria.decisionesSesion = [...(guardadas.sesion ?? []), ...(ctx.memoria.decisionesSesion ?? [])];
    ctx.memoria.ultimaGeneracion = {args: guardadas.args ?? {}};
  }
  // Un cambio puntual no vuelve a preguntar los datos del proyecto: usa los que ya hay.
  const pedir = ctx.pedirDatos;
  // La corrección manda sobre la cimentación pedida la vez anterior («con platea»).
  const args = {...(ctx.memoria.ultimaGeneracion?.args ?? {})}, c = correccionesDeSesion(ctx.memoria.decisionesSesion).cimentacion;
  if (c) args.cimentacion = c;
  try {
    ctx.pedirDatos = null;
    const r = await plano.run(args, ctx);
    // Se redibujó, pero quedó idéntico: el generador no dibuja ese cambio. Se dice, no se da por hecho.
    return r.ok && !r.sinCambios && efectoEntre(antes, fotoDelDibujo(ctx))?.cambio === false ? {...r, igual: true} : r;
  } catch (error) { console.error("rehacerLaminas:", error); return {ok: false, error: error?.message ?? String(error)}; } finally { ctx.pedirDatos = pedir; }
}
// El mensaje dice lo que pasó con el dibujo: rehecho, igual o sin poder rehacerse.
function conLaminasRehechas(hecho, r, {yaEra = false} = {}) {
  if (!r) return {ok: true, mensaje: `${hecho} Aún no hay láminas: pide «genera el plano de estructuras» y saldrán con este cambio.`};
  if (r.ok && r.sinCambios) return {ok: true, sinCambios: true, mensaje: `${hecho} Las láminas no cambian con esto: el dibujo ya lo tenía así.`};
  if (r.ok && r.igual) return {ok: true, sinCambios: true, yaEra, mensaje: `⚠ El plano NO cambió. ${hecho} Rehice las láminas y salieron iguales: ${yaEra ? "ya estaban así" : "ese dato no cambia nada de lo que se dibuja en este plano"}.`};
  if (r.ok) {
    const m = `${hecho} Rehice las láminas con el cambio${r.laminas?.length ? ` (${r.laminas.join(", ")})` : ""}.`;
    return {...r, rehecho: true, mensaje: `${m}\n${r.mensaje ?? ""}`, ...(r.resumen ? {resumen: `${m}\n${r.resumen}`} : {})};
  }
  return {...r, ok: false, error: `${hecho} Pero NO pude rehacer las láminas: ${r.error ?? "error"}. El dibujo sigue como estaba.`};
}

// Una corrección del ingeniero a una decisión del agente: se aprende (servidor + sesión).
async function aprender(ctx, {clave, valor, motivo, tipo = "correccion"}) {
  const p = ctx.memoria?.propuesta ?? await propuestaDelPlano(ctx);
  const propuesto = p.propuesta.decisiones[clave]?.valor ?? null;
  // Solo la geometría del plano (nunca el título de la vista: lleva el nombre del proyecto).
  const evento = {tipo, clave, valor, propuesto, motivo: motivo || null, rasgos: rasgosParaGuardar(p.rasgos)};
  await (ctx.registrarAprendizaje ?? registrarEvento)(evento);
  return {propuesto};
}

// Acero dicho en el chat → '5/8"' o '5/8" @0.20' (null si no hay un diámetro comercial).
// Acepta «5/8», «Ø5/8"», «de 5/8 pulg», «fierro de media», «cinco octavos @ 20 cm», «1/2 cada 0.15».
const BARRAS_EN_PALABRAS = [[/tres\s+octavos/, '3/8'], [/cinco\s+octavos/, '5/8'], [/tres\s+cuartos/, '3/4'], [/media(\s+pulgada)?\b/, '1/2'], [/una\s+pulgada/, '1']];
export function aceroDeTexto(texto) {
  let t = String(texto ?? "").toLowerCase().replace(/[”″“]|''/g, '"').replace(/,/g, ".");
  for (const [re, b] of BARRAS_EN_PALABRAS) t = t.replace(re, ` ${b}" `);
  // Separación: «@0.20», «@ 20cm», «cada 15 cm», «a 0.20 m» (no «a 5/8»: un número seguido de / es barra).
  const sepM = /(?:@|\bcada\b|\ba\b)\s*(\d+(?:\.\d+)?)(?![\d/])\s*(cm|m)?\b/.exec(t);
  let sep = sepM ? Number(sepM[1]) : null;
  if (sep !== null && (sepM[2] === "cm" || sep >= 1)) sep /= 100;
  const sinSep = sepM ? t.replace(sepM[0], " ") : t;
  // Las fracciones primero; 1" solo con su símbolo o «pulgada» («módulo 1» no es una barra).
  const b = /(?:^|[^\d/.])(3\/8|1\/2|5\/8|3\/4)(?![\d/.])/.exec(sinSep) ?? /(?:^|[^\d/.])(1)\s*(?:"|pulg)/.exec(sinSep);
  if (!b) return null;
  const separacion = sep !== null && sep >= 0.05 && sep <= 0.45 ? ` @${sep.toFixed(2)}` : "";
  return `${b[1]}"${separacion}`;
}
const aceroComoOpcion = (v) => { const m = /^(3\/8|1\/2|5\/8|3\/4|1)"(?:\s*@(\d*\.\d+))?$/.exec(String(v ?? "")); return m ? {barra: `${m[1]}"`, ...(m[2] ? {sep: Number(m[2])} : {})} : null; };

// El motivo solo se aprende si salió del ingeniero (un modelo chico copiaba el ejemplo).
function motivoDelIngeniero(motivo, ctx) {
  const pedido = String(ctx.memoria?.ultimoPedido ?? "").toLowerCase();
  const palabras = String(motivo ?? "").toLowerCase().split(/[^a-z0-9áéíóúñ]+/i).filter((w) => w.length > 3);
  return palabras.length && (ctx.memoria?.ultimoPedido === undefined || palabras.filter((w) => pedido.includes(w)).length >= palabras.length / 2) ? motivo : null;
}

// f'c, fy o recubrimiento que fija el ingeniero: se valida contra la norma (rango y artículo), se guarda
// en la sesión (y en el servidor, para retomarlo en este plano) y se rehacen las láminas con él.
async function corregirMaterial(ctx, clave, valor, motivo) {
  const def = PARAMETROS_MATERIALES[clave];
  const v = validarMaterial(clave, valor, ctx.datosProyecto?.() ?? {});
  if (!v.ok) return {ok: false, error: v.error};
  const antes = valoresDeMateriales(materialesDeSesion(ctx))[clave];
  await aprender(ctx, {clave, valor: v.valor, motivo});
  delete ctx.memoria.propuesta;
  delete ctx.memoria.preguntaAbierta;
  (ctx.memoria.decisionesSesion ??= []).push({clave, valor: v.valor, porque: motivo});
  const m = materialesDeSesion(ctx);
  const cambio = antes === v.valor ? `${def.corto} ya era ${textoValorMaterial(clave, v.valor)}` : `Cambié ${def.corto} a ${textoValorMaterial(clave, v.valor)} (antes ${textoValorMaterial(clave, antes)})`;
  const pendientes = avisosDeIntegracion(m);
  const hecho = `${cambio}. Sustento: ${v.sustento} Materiales del proyecto: ${textoMateriales(m)}.${pendientes.length ? ` ${pendientes.join(" ")}` : ""}`;
  const r = {...conLaminasRehechas(hecho, await rehacerLaminas(ctx), {yaEra: antes === v.valor}), materiales: m};
  if (r.ok && !r.sinCambios && antes !== v.valor) r.deshacer = {herramienta: "corregir_estructura", texto: `Deshacer: ${def.corto} vuelve a ${textoValorMaterial(clave, antes)}`, args: {decision: clave, valor: textoValorMaterial(clave, antes)}};
  return r;
}

// De qué habla el ingeniero cuando corrige cada decisión (sin tildes, en minúsculas).
const TEMAS = {
  cimentacion: /cimenta|platea|zapata|corrid/, cimientoCorrido: /cimiento|corrid/,
  hz: /\bhz\b|peralte|altura|espesor de (la )?(platea|zapata)/, df: /\bdf\b|desplante|profundidad|nfz/,
  losa: /losa|maciz|aligerad/, espesorLosa: /losa|aligerad|maciz/, losaDeTecho: /techo|losa|cobertura|ultimo (nivel|piso)|azotea|cubierta/,
  techoDosAguas: /aguas|techo|inclinad|cobertura|pendiente|cubierta/, mallaCimentacion: /malla|baston/,
  fcColumnas: /f'?c\b|resistencia|concreto|\b(175|210|245|280|350)\b/, fcColumnetas: /columnet|f'?c\b|concreto/,
  estribos: /estribo/, parasoles: /parasol|fachada|c-?z\b/, bordePlaca: /placa|borde|alma|c-?z\b|confin/, columnasComoArquitectura: /\bcolumnas?\b|\bplacas?\b/,
  aceroCimentacion: /acero|avero|fierro|varilla|barra|ø|\d\/\d/, espesorMuro: /muro|tabique|tabiquer|ladrillo|albanil|soga|cabeza/,
  fcVigas: /viga|f'?c\b|concreto|resistencia/, fcLosa: /losa|aligerad|maciz|viguet|f'?c\b|concreto/, fcCimentacion: /cimenta|platea|zapata|f'?c\b|concreto/,
  fy: /\bf'?y\b|fluencia|grado|acero|a615|a706/,
  recubrimientoCimentacion: /recubr/, recubrimientoColumnas: /recubr/, recubrimientoVigas: /recubr/, recubrimientoLosa: /recubr/, recubrimientoColumnetas: /recubr/,
};
const AFIRMACION = /^(si|ok|okey|dale|hazlo|aplicalo|aplica|de acuerdo|correcto|confirmo|confirma|esta bien|no|exacto|asi es)\b/;
// null si el pedido es de esta decisión (o una respuesta corta a lo que el agente propuso); si no, el motivo.
function fueraDeTema(clave, ctx) {
  const tema = TEMAS[clave];
  const pedido = ctx.memoria?.ultimoPedido;
  if (!tema || pedido === undefined) return null; // llamada directa (pruebas, construcción guiada)
  const t = String(pedido).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const pregunta = String(ctx.memoria?.preguntaAbierta?.pregunta ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (tema.test(t) || (pregunta && tema.test(pregunta)) || AFIRMACION.test(t) || t.split(/\s+/).length <= 2) return null;
  const otro = Object.entries(TEMAS).find(([k, re]) => k !== clave && re.test(t))?.[0];
  return `El pedido («${String(pedido).slice(0, 80)}») no es sobre ${DECISIONES[clave].nombre}: no lo apliqué ni lo aprendí.${otro ? ` Parece ser ${DECISIONES[otro].nombre} (decision=${otro}).` : " Si es algo que todavía no sé hacer, díselo así al ingeniero."}`;
}

// Valor dicho en el chat → el tipo de la decisión ("sí" → true, "0.20" → 0.2). null si no se entiende:
// antes cualquier cosa que no fuera «sí» contaba como «no» («5/8» apagaba la malla sin avisar).
function valorDeDecision(clave, valor) {
  const t = String(valor ?? "").trim().toLowerCase();
  if (["cimientoCorrido", "losaDeTecho", "columnasComoArquitectura", "techoDosAguas", "mallaCimentacion", "parasoles"].includes(clave)) {
    if (/^(s[ií]\b|s[ií]$|true$|1$|lleva|con\b|malla|complet)/.test(t)) return true;
    if (/^(no\b|no$|false$|0$|sin\b|solo|s[oó]lo|bast)/.test(t)) return false;
    return null;
  }
  if (clave === "aceroCimentacion") return aceroDeTexto(t);
  if (clave === "bordePlaca") return /borde|separad|alma|confin/.test(t) ? "bordes" : /enter|complet|toda|junt/.test(t) ? "entera" : null;
  // Muro: «13 cm», «0.13», «de soga» o «de cabeza» (ancho de ladrillo de las planillas del despacho).
  if (clave === "espesorMuro") {
    if (/\bsoga\b/.test(t)) return criteriosMetrado().ladrillo(0.15);
    if (/\bcabeza\b/.test(t)) return criteriosMetrado().ladrillo(0.25);
    const m = /(\d+(?:[.,]\d+)?)/.exec(t);
    if (!m) return null;
    const n = Number(m[1].replace(",", ".")), e = n >= 1 ? n / 100 : n;
    return e >= 0.09 && e <= 0.3 ? Math.round(e * 100) / 100 : null;
  }
  // f'c, fy y recubrimientos: con sus unidades («28 MPa», «7.5 cm», «grado 60»).
  if (esMaterial(clave)) return valorMaterial(clave, t);
  if (["hz", "df", "espesorLosa"].includes(clave)) {
    const n = Number(t.replace(",", ".").replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(n) || n <= 0) return null;
    return clave === "espesorLosa" && n > 1 ? n / 100 : n; // "25 cm" → 0.25
  }
  if (clave === "estribos") { const e = estribosDeTexto(t); return e ? `${e.barra ? `${e.barra} ` : ""}${e.distribucion}` : null; }
  if (clave === "cimentacion") return /zapat/.test(t) ? "zapatas" : /platea/.test(t) ? "platea" : /corrid/.test(t) ? "cimiento corrido" : null;
  if (clave === "losa") {
    // «Solo aligerado», «sin losa maciza», «no quiero maciza», «todo aligerado»: aligerada, aunque
    // la frase nombre la maciza (antes «solo aligerado, sin maciza» se leía «aligerada y maciza»).
    const sinMaciza = /\b(?:(?:sin|ni|nada\s+de|ninguna)\s+|no\s+(?:\w+\s+){0,3})(?:losas?\s+)?maciz/.test(t) || /(?:^|[^\p{L}])(s[oó]lo|solamente|[uú]nicamente|todo|toda|siempre)\s+(?:\w+\s+){0,2}aligerad/u.test(t);
    // «Maciza en el semisótano» (o «el sótano lleva losa maciza»): solo esa losa, no los baños ni el resto. Va
    // antes que «solo aligerado»: «solo aligerado salvo maciza en el semisótano» pide la maciza ahí.
    const sotano = /maciz\S*\s+(?:\S+\s+){0,3}?(semi\s*-?\s*)?s[oó]tano/.exec(t) ?? /(semi\s*-?\s*)?s[oó]tano\S*\s+(?:\S+\s+){0,3}?maciz/.exec(t);
    const sinMacizaSotano = /\b(sin|ni|no)\s+(?:\S+\s+){0,3}maciz\S*\s+(?:\S+\s+){0,3}(semi\s*-?\s*)?s[oó]tano/.test(t);
    if (sotano && !sinMacizaSotano) return `maciza en ${sotano[1] ? "semisótano" : "sótano"}`;
    if (sinMaciza && /aligerad|maciz/.test(t)) return "aligerada";
    return /maciz/.test(t) && /aligerad/.test(t) ? "aligerada y maciza" : /maciz/.test(t) ? "maciza" : /aligerad/.test(t) ? "aligerada" : null;
  }
  return t || null;
}

// Vista pedida: número (#2) o parte del título ("primer nivel"). Por defecto, la
// planta con más columnas en sus cruces de ejes.
function elegirVista(ctx, pedido) {
  if (!ctx.readPlan) return null;
  const {items, vistas: todas} = planoArq(ctx);
  const vistas = vistasDelModulo(todas, numeroModulo(pedido) ? pedido : ctx.nombreDocumento?.());
  if (todas.length && !vistas.length) throw new Error('No encontré vistas del módulo solicitado en el documento actual. Consulta vistas_plano y elige una vista existente.');
  if (!vistas.length) return null;
  const leidas = vistas.map((vista) => ({vista, k: escalaPorBurbuja(vista.radio)})).map((v) => ({...v, lectura: leerVista(items, v.vista, v.k)}));
  const texto = String(pedido ?? "").trim().toLowerCase();
  if (texto) {
    const numero = Number(texto.replace(/^#/, ""));
    const elegida = Number.isInteger(numero) && numero > 0 ? leidas[numero - 1] : leidas.find((v) => v.vista.titulo.toLowerCase().includes(texto))
      ?? (numeroModulo(texto) ? leidas.find((v) => numeroModulo(v.vista.titulo) === numeroModulo(texto)) : null);
    if (elegida) return elegida;
    // El modelo a veces inventa la vista ("eje Z-Z" es un pórtico, no una planta): se usa la
    // planta principal y se avisa, en vez de fallar sin hacer nada.
    const principal = elegirVista(ctx, "");
    ctx.memoria.avisoVista = `No hay una vista "${pedido}" en el plano; usé "${principal.vista.titulo || `#${principal.vista.indice}`}".`;
    return principal;
  }
  // En empate gana una planta de piso sobre techo, cimentación o aligerado.
  const secundaria = (v) => (/techo|cubierta|azotea|cimenta|cimiento|aligerad|losa|platea/i.test(v.vista.titulo) ? 1 : 0);
  // Entre las plantas de piso con columnas suficientes gana la del nivel MÁS BAJO: la cimentación
  // nace del 1er nivel. Antes ganaba la de más columnas y en vinchos 02 (3er nivel) o ilo 01/02/04/06
  // (2° nivel) la cimentación salía de un piso de arriba. Sin número en el título: tras el 1° nivel.
  const cols = (v) => v.lectura.columnas.length;
  const maximo = Math.max(0, ...leidas.filter((v) => !secundaria(v)).map(cols));
  const insuficiente = (v) => (cols(v) >= Math.max(4, 0.7 * maximo) ? 0 : 1);
  const nivel = (v) => nivelDeTitulo(v.vista.titulo) ?? 1.5;
  return [...leidas].sort((a, b) => secundaria(a) - secundaria(b) || insuficiente(a) - insuficiente(b) || nivel(a) - nivel(b) || cols(b) - cols(a))[0];
}

// Sin ejes ni capas estructurales: primero, ¿qué plano es? Un cuadro de vigas o unas instalaciones
// no se estructuran, y decir "no encontré ejes" no le sirve al cliente.
function mensajeSinEstructura(ctx) {
  let id = null;
  try { id = identificarPlano(planoArq(ctx).items ?? []); } catch { /* sin lectura: el mensaje de siempre */ }
  if (id && !["arquitectura", "mixto", "desconocido"].includes(id.tipo)) return mensajeTipoDePlano(id);
  return "Es una planta, pero no encontré ejes con su burbuja ni columnas dibujadas (ni capas COL, PLACA o ESTRUC). Si sabes en qué capa están, dímelo así: «los ejes están en la capa X». Si los ejes existen, revisa que estén en una capa de ejes con su círculo y su letra o número; si no, dibuja las columnas como polilíneas cerradas y propongo los ejes desde ellas.";
}

// Lo que se entrega con una estructura liviana supuesta, y lo que hace falta para salir del supuesto.
export function textoLiviana(s, modelo) {
  const ps = modelo?.estructuraLiviana?.postes ?? [];
  return `Estructura liviana (SUPUESTO: ${ps.length} postes${ps[0] ? ` de ${ps[0].b.toFixed(2)}x${ps[0].h.toFixed(2)} m` : ""} y ninguna columna de concreto en la arquitectura): cimiento corrido ${s.anchoCimiento.toFixed(2)} m en ${s.cimientoCorrido} tramos y cubierta liviana con sus correas. El diseño de los postes, su anclaje a la cimentación y el levantamiento por viento quedan pendientes de dato.`;
}
export const PREGUNTA_LIVIANA = "Así no se puede sellar para construcción. ¿De qué material y sección son los postes? Si son columnas de concreto, dime su sección (por ejemplo «columnas de 0.25x0.25 en los cruces») y genero el expediente completo con ella.";

/**
 * Sección de los postes cuando son, sin duda, de una estructura liviana; null si puede ser una mala lectura.
 * Umbrales: ninguna columna leída; lado mayor < 0.25 m, el mínimo de una columna de pórtico (E.060 21.6.1.2);
 * misma sección en todos (±2 cm, tolerancia del dibujo) y en al menos 4 cruces, que son un paño cerrado (criterio del despacho).
 */
export function postesLivianos({columnas = [], postes = []} = {}) {
  if (columnas.length || postes.length < 4) return null;
  const {b, h} = postes[0];
  const iguales = postes.every((p) => Math.max(p.b, p.h) < 0.25 - 1e-9 && Math.abs(p.b - b) <= 0.02 && Math.abs(p.h - h) <= 0.02);
  return iguales ? {b, h, supuesta: true} : null;
}

export function leerEstructura(ctx, capasTexto, vistaPedida) {
  revisarIdentidad(ctx);
  const capas = listaCapas(capasTexto);
  // 1) Ejes con nombre y columnas en sus cruces (funciona con bloques y capa "0").
  const elegida = capas.length ? null : elegirVista(ctx, vistaPedida);
  let avisoPostes = null;
  if (elegida && elegida.lectura.columnas.length < 2) {
    // Postes chicos en los cruces (ILO 11: 0.15x0.15): estructura liviana, no pórticos de concreto.
    const postes = elegida.lectura.postes ?? [];
    // El ingeniero ya dijo qué columnas van en los cruces («columnas de 0.25x0.25 en los cruces»).
    // Sin su respuesta y con postes de estructura liviana sin duda (postesLivianos), se sigue con ellos: supuesto visible.
    const pedida = ctx.memoria.columnasEnCruces ?? postesLivianos(elegida.lectura);
    if (postes.length && pedida) {
      Object.assign(elegida.lectura, columnasDesdePostes(postes, pedida));
      if (pedida.supuesta) for (const c of elegida.lectura.columnas) c.posteLiviano = true; // con la sección del ingeniero son columnas
      avisoPostes = pedida.supuesta
        ? `SUPUESTO: en ${postes.length} cruces la arquitectura dibuja postes de ${pedida.b.toFixed(2)}x${pedida.h.toFixed(2)} m y ninguna columna de concreto; los tomé como estructura liviana (metálica o de madera) y entrego cimiento corrido y cubierta, sin pórticos ni platea. Su material, sección, anclaje y el levantamiento por viento quedan pendientes de dato. Si lleva columnas de concreto, dime su sección (por ejemplo «columnas de 0.25x0.25 en los cruces») y genero todo.`
        : `Columnas de ${pedida.b.toFixed(2)}x${pedida.h.toFixed(2)} m en los ${postes.length} cruces donde la arquitectura tiene postes, como indicaste.`;
    }
  }
  if (elegida && elegida.lectura.columnas.length < 2) {
    const postes = elegida.lectura.postes ?? [];
    if (postes.length) throw new Error(`En "${elegida.vista.titulo}" no hay columnas de concreto: en ${postes.length} cruce(s) de ejes hay postes de ${postes[0].b.toFixed(2)}x${postes[0].h.toFixed(2)} m, que parecen una estructura liviana (metálica o de madera). Dime qué estructura es: si lleva columnas de concreto, indícame sus medidas (por ejemplo «columnas de 0.25x0.25 en todos los cruces») o dibújalas en los cruces y genero las láminas.`);
    throw new Error(`La vista "${elegida.vista.titulo}" no tiene suficientes columnas verificables. Confirma la estructura del área abierta; no usaré columnas de otro módulo.`);
  }
  if (elegida && elegida.lectura.columnas.length >= 2) {
    const {lectura, vista, k} = elegida;
    ctx.memoria = memoriaParaModulo(ctx.memoria, numeroModulo(vista.titulo) ? vista.titulo : ctx.nombreDocumento?.());
    if (avisoPostes) ctx.memoria.avisoVista = [ctx.memoria.avisoVista, avisoPostes].filter(Boolean).join(" ");
    // Con las columnas que el ingeniero cambió (cambiar_elemento): de aquí salen láminas, metrado y modelo.
    const columnas = areasTributarias(columnasConCambios(lectura.columnas, cambiosDe(ctx)).map((c) => ({...c, id: `${c.tipo} ${c.eje}`})));
    const estructura = {
      columnas, escala: k, vista: `#${vista.indice} ${vista.titulo || "sin título"}`,
      ...(vista.ejesRepetidos ? {ejesRepetidos: vista.ejesRepetidos} : {}),
      ...(lectura.columnasDescartadas ? {columnasDescartadas: lectura.columnasDescartadas} : {}), // sale como duda de lectura
      ejesNombrados: lectura.ejes, tipos: lectura.tipos, columnetas: lectura.columnetas, listaColumnetas: lectura.listaColumnetas,
      caja: vista.caja, titulo: vista.titulo, ejesSinLeer: ejesSinLeer(planoArq(ctx).items, vista),
      ejes: {x: [], y: []}, ignorados: {bloques: 0, sombreados: 0}, capas: [...new Set(columnas.flatMap((c) => c.capas))],
    };
    ctx.memoria.estructura = estructura;
    return estructura;
  }
  // 2) Plano sin burbujas de eje: contornos en capas estructurales.
  const {segmentos, ignorados} = ctx.structuralSegments(capas);
  if (!segmentos.length) {
    throw new Error(capas.length
      ? `No hay líneas ni polilíneas en las capas: ${capas.join(", ")}.`
      : mensajeSinEstructura(ctx));
  }
  const deteccion = detectarColumnas(segmentos);
  if (!deteccion.columnas.length) throw new Error("Las capas estructurales no tienen contornos con tamaño de columna (0.10 a 4 m).");
  const columnas = areasTributarias(deteccion.columnas);
  const ejes = deducirEjes(columnas);
  // Sin burbujas de eje (muchas casas y colegios): se proponen ejes desde las columnas, nombrados
  // con letras y números, y el plano sigue el mismo camino que uno con ejes. Se avisa al ingeniero.
  const grilla = capas.length ? null : ejesDesdeColumnas(columnas);
  if (grilla) {
    const k = deteccion.escala;
    const xs = grilla.columnas.map((c) => c.x), ys = grilla.columnas.map((c) => c.y), m = 3;
    ctx.memoria.avisoVista = `El plano no tiene ejes rotulados: propuse ${grilla.nombres.x.length + grilla.nombres.y.length} ejes desde ${grilla.columnas.length} columnas (${grilla.nombres.x[0]}–${grilla.nombres.x.at(-1)} y ${grilla.nombres.y[0]}–${grilla.nombres.y.at(-1)}). Confírmalos o renómbralos.`;
    const estructura = {
      columnas: areasTributarias(grilla.columnas.map((c) => ({...c, id: `${c.tipo} ${c.eje}`}))), escala: k,
      vista: "planta (ejes propuestos desde las columnas)", titulo: "PLANTA", ejesDeducidos: true,
      ejesNombrados: grilla.ejes, tipos: grilla.tipos, columnetas: 0, listaColumnetas: [],
      caja: {x0: (Math.min(...xs) - m) * k, y0: (Math.min(...ys) - m) * k, x1: (Math.max(...xs) + m) * k, y1: (Math.max(...ys) + m) * k},
      ejes: {x: [], y: []}, descartados: deteccion.descartados, ignorados, capas: [...new Set(columnas.flatMap((c) => c.capas))],
    };
    ctx.memoria.estructura = estructura;
    return estructura;
  }
  const estructura = {columnas, ejes, escala: deteccion.escala, descartados: deteccion.descartados, ignorados, capas: [...new Set(columnas.flatMap((c) => c.capas))]};
  ctx.memoria.estructura = estructura;
  return estructura;
}

// Ejes deducidos y etiquetas C1, C2... sobre el plano, en coordenadas reales.
function primitivasEstructura({columnas, ejes, ejesNombrados}) {
  // Los ejes ya existen en el plano: solo se rotula cada columna con su tipo.
  if (ejesNombrados) return columnas.map((c) => text(L.COLUMNAS_ID, [c.x + c.b / 2 + 0.12, c.y + c.h / 2 + 0.08], c.tipo, 0.1));
  const xs = columnas.map((c) => c.x), ys = columnas.map((c) => c.y);
  const x0 = Math.min(...xs) - 1.5, x1 = Math.max(...xs) + 1.5, y0 = Math.min(...ys) - 1.5, y1 = Math.max(...ys) + 1.5;
  const rb = 0.3;
  return [
    ...ejes.x.flatMap((e) => [line(L.EJES, [e.x, y0], [e.x, y1]), circle(L.EJES, [e.x, y0 - rb], rb), text(L.EJES, [e.x, y0 - rb], e.nombre, 0.25)]),
    ...ejes.y.flatMap((e) => [line(L.EJES, [x0, e.y], [x1, e.y]), circle(L.EJES, [x0 - rb, e.y], rb), text(L.EJES, [x0 - rb, e.y], e.nombre, 0.25)]),
    ...columnas.map((c) => text(L.COLUMNAS_ID, [c.x + c.b / 2 + 0.2, c.y + c.h / 2 + 0.12], c.id, 0.15)),
  ];
}

const resumenTipos = (tipos) => tipos.map((t) => `${t.tipo} ${t.forma === "rectangular" ? "" : t.forma + " "}${t.b.toFixed(2)}x${t.h.toFixed(2)} (${t.cantidad})`).join(", ");
const textoEjes = (e) => (e.ejesNombrados
  ? e.ejesNombrados.map((x) => x.nombre + (x.inclinado ? " (inclinado)" : "")).join(", ")
  : [...e.ejes.x.map((x) => `${x.nombre}=${r2(x.x)}`), ...e.ejes.y.map((y) => `${y.nombre}=${r2(y.y)}`)].join(" ") || "no se pudieron deducir");

function resumenColumnas(columnas) {
  const tipos = new Map();
  for (const c of columnas) {
    const key = `${c.b}x${c.h}${c.forma === "irregular" ? " (irregular)" : ""}`;
    tipos.set(key, (tipos.get(key) ?? 0) + 1);
  }
  return [...tipos].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${n} de ${k}`).join(", ");
}

// Parámetros de datos del proyecto que el modelo puede pasar desde el chat.
const PARAMETROS_DATOS = {
  hz: {type: "number", description: "Hz: peralte de platea o zapata en m (estudio de suelos), ej. 0.60"},
  df: {type: "number", description: "Df: profundidad de desplante en m, ej. 2.50"},
  zona: {type: "integer", description: "Zona sísmica E.030: 1 a 4"},
  suelo: {type: "string", enum: ["S0", "S1", "S2", "S3"], description: "Perfil de suelo"},
  categoria: {type: "string", enum: ["A2", "B", "C"], description: "Categoría: A2 esencial (colegio, hospital), B importante, C común (vivienda)"},
};
// Los niveles (pisos) no se piden ni se toman en el chat: van solo en el panel ▤.
const CAMPOS_CHAT = CAMPOS_TECNICOS.filter((c) => c.campo in PARAMETROS_DATOS);

// ¿El valor está en lo que escribió el usuario? Números como número ("2.5" = "2.50"); el resto
// como palabra ("S2", "A2", zona "3"). Sin pedido conocido (pruebas, panel) se acepta.
function dichoPorElUsuario(valor, ctx) {
  const pedido = ctx?.memoria?.ultimoPedido;
  if (pedido === undefined) return true;
  const n = Number(String(valor).replace(",", "."));
  if (Number.isFinite(n)) return [...pedido.matchAll(/\d+(?:[.,]\d+)?/g)].some((m) => Math.abs(Number(m[0].replace(",", ".")) - n) < 1e-9);
  const palabras = new Set(pedido.toLowerCase().split(/[^a-z0-9áéíóúñ]+/i).filter(Boolean));
  return palabras.has(String(valor).toLowerCase());
}

// Guarda en el panel los datos que vinieron en el pedido; devuelve qué se guardó y qué no sirvió.
function guardarDatos(args, ctx) {
  const todos = Object.fromEntries(CAMPOS_CHAT.map((c) => [c.campo, args?.[c.campo]]).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== ""));
  // Datos que el modelo agregó sin que el usuario los dijera: no se guardan (se avisa).
  const inventados = Object.keys(todos).filter((k) => !dichoPorElUsuario(todos[k], ctx));
  const dados = Object.fromEntries(Object.entries(todos).filter(([k]) => !inventados.includes(k)));
  // Solo se avisa si el motor propuso un valor DISTINTO al guardado en Datos del proyecto (si es el
  // mismo, no cambia nada y el aviso confundía: "no usé Hz…" cuando la lámina sí usa el Hz guardado).
  const guardadosAntes = ctx?.datosProyecto?.() ?? {};
  const igual = (a, b) => { const x = Number(String(a).replace(",", ".")), y = Number(String(b ?? "").replace(",", ".")); return String(b ?? "").trim() !== "" && Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) < 1e-9 : String(a).trim().toLowerCase() === String(b ?? "").trim().toLowerCase(); };
  const distintos = inventados.filter((k) => !igual(todos[k], guardadosAntes[k]));
  if (ctx?.memoria) ctx.memoria.avisoInventados = distintos.length
    ? `El motor propuso ${distintos.map((k) => `${ETIQUETA[k] ?? k} = ${todos[k]}`).join(", ")} sin que lo dijeras; no lo apliqué y usé lo de Datos del proyecto. Si es correcto, dímelo y lo guardo.`
    : null;
  if (!Object.keys(dados).length) return {guardados: [], invalidos: []};
  const t = datosTecnicos(dados);
  const validos = Object.fromEntries(Object.keys(dados).filter((k) => t[k] !== null).map((k) => [k, String(t[k])]));
  if (Object.keys(validos).length) ctx.guardarDatosProyecto?.(validos);
  return {guardados: Object.keys(validos), invalidos: t.invalidos};
}

const ETIQUETA = {hz: "Hz", df: "Df", qadm: "qadm (kg/cm²)", zona: "zona", suelo: "suelo", categoria: "categoría", niveles: "niveles", normaE030: "E.030"};
function textoDatos(datos) {
  const t = datosTecnicos(datos), p = parametrosSismicos(t);
  const tiene = CAMPOS_TECNICOS.filter((c) => t[c.campo] !== null).map((c) => `${ETIQUETA[c.campo]} ${c.campo === "hz" || c.campo === "df" ? `${t[c.campo].toFixed(2)} m` : t[c.campo]}`);
  const faltan = CAMPOS_CHAT.filter((c) => t[c.campo] === null).map((c) => ETIQUETA[c.campo]);
  const sismo = [p.Z !== undefined && `Z=${p.Z}`, p.U !== undefined && `U=${p.U}`, p.S !== undefined && `S=${p.S}`, p.Tp !== undefined && `Tp=${p.Tp}`, p.TL !== undefined && `TL=${p.TL}`].filter(Boolean);
  return {tiene, faltan, sismo};
}

// Lo que el agente todavía no dibuja (para que el ingeniero sepa qué pedir o completar).
const AUN_NO_DIBUJA = [
  "secciones VB, canaleta y correas en los pórticos",
  "cuadro de vigas y metrados",
];
const RÓTULO_CLAVE = [["proyecto", "proyecto"], ["entidad", "entidad"], ["especialista", "especialista"], ["cip", "CIP"]];

// Pares de textos encimados entre los textos dados (medidos como los dibuja el visor).
// Con índice espacial: comparar todos contra todos tardaba ~60 s en un plano grande (página colgada).
function textosEncimados(textos) {
  const cajas = textos.map((e) => cajaTexto(e)).filter(Boolean);
  return paresCercanos(cajas, (c) => 0.3 * (c.h ?? 0)).filter(([i, j]) => seEncima(cajas[i], cajas[j])).length;
}

export const ESTRUCTURA_SKILLS = [
  {
    name: "revisar_laminas",
    description: "Revisa las láminas de estructuras que dibujó el agente y da un informe corto para el ingeniero: textos encimados (con corregir=true los separa), datos del proyecto que faltan y lo que el agente aún no dibuja. Úsalo si piden revisar las láminas, corregir textos encimados o saber qué falta.",
    parameters: {type: "object", properties: {
      corregir: {type: "boolean", description: "true para separar los textos encimados (achica la letra lo necesario)"},
    }},
    async run(args, ctx) {
      const propias = ctx.entidadesDelAgente?.() ?? [];
      if (!propias.length) return {ok: true, mensaje: "No hay láminas del agente en este plano. Pide \"genera el plano de estructuras\" y luego las reviso."};
      const vistas = Object.keys(ctx.generaciones?.() ?? {}).map((k) => k.replace(/^laminas:/, ""));
      const textos = propias.filter((e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName)));
      const antes = textosEncimados(textos);
      let corregidos = 0, despues = antes;
      if (args.corregir && antes) {
        corregidos = ctx.modificar("Agente: separar textos encimados", textos.map((e) => e.objectId), (abiertas) => desencimarTextos(abiertas).achicados);
        despues = textosEncimados(ctx.entidadesDelAgente().filter((e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName))));
      }
      const datos = ctx.datosProyecto?.() ?? {};
      const t = datosTecnicos(datos);
      const faltanDatos = [["hz", "Hz"], ["df", "Df"], ["zona", "zona sísmica"], ["suelo", "perfil de suelo"], ["categoria", "categoría"]].filter(([k]) => t[k] === null).map(([, n]) => n);
      const faltanRotulo = RÓTULO_CLAVE.filter(([k]) => !String(datos[k] ?? "").trim()).map(([, n]) => n);
      const lineas = [
        `Revisé las láminas del agente${vistas.length ? ` (${vistas.join(", ")})` : ""}:`,
        `- Textos encimados: ${antes ? (args.corregir ? `${antes} pares; separé ${corregidos} textos${despues ? `, quedan ${despues} pares` : ""}` : `${antes} pares (pídeme "corrige los encimados")`) : "ninguno"}.`,
        `- Datos del proyecto que faltan: ${faltanDatos.length ? `${faltanDatos.join(", ")} (uso el criterio del despacho y lo aviso en las láminas)` : "ninguno"}.`,
        `- Rótulo sin: ${faltanRotulo.length ? `${faltanRotulo.join(", ")} (complétalo en ▤ o dímelo)` : "nada pendiente"}.`,
        ctx.memoria.paqueteLaminas?.origen === 'composición desde el plano actual'
          ? `- Pendientes del paquete actual: ${ctx.memoria.paqueteLaminas.pendientes?.join('; ') || 'sin pendientes registrados; esta revisión no valida el cálculo estructural'}.`
          : `- Aún no dibujo: ${AUN_NO_DIBUJA.join("; ")}.`,
      ];
      return {ok: true, mensaje: lineas.join("\n"), encimados: despues, corregidos,
        pendientes: [...faltanDatos.map((n) => `Dato técnico: ${n}`), ...faltanRotulo.map((n) => `Rótulo: ${n}`),
          ...(despues ? [`Textos encimados: ${despues} pares`] : []), ...(ctx.memoria.paqueteLaminas?.pendientes ?? [])],
        alcance: ['encimados de texto', 'datos técnicos', 'rótulo', 'pendientes registrados del paquete'],
        validacionEstructural: false};
    },
  },
  {
    name: "quitar_laminas",
    description: "Quita del dibujo las láminas de estructuras que dibujó el agente (solo las suyas; la arquitectura y lo que dibujó el usuario no se tocan). Úsalo si el usuario pide borrar o limpiar las láminas.",
    parameters: {type: "object", properties: {}},
    async run(args, ctx) {
      const antes = ctx.generaciones?.() ?? {};
      const n = ctx.borrarGeneracion?.(null) ?? 0;
      for (const k of ['ultimaGeneracion', 'modeloEstructural', 'paqueteLaminas', 'metrado', 'ubicacionesPlanos']) delete ctx.memoria[k];
      const vistas = Object.keys(antes).map((k) => k.replace(/^laminas:/, ""));
      return {
        ok: true,
        mensaje: n ? `Quité las láminas del agente${vistas.length ? ` (${vistas.join(", ")})` : ""}: ${n} objetos. La arquitectura quedó igual.`
          : "No encontré láminas dibujadas por el agente en este plano. Si hay láminas de antes de esta versión, no tienen la marca del agente: bórralas a mano.",
      };
    },
  },
  {
    name: "datos_proyecto",
    description: "Guarda o consulta los datos del proyecto que usan las láminas de estructuras: Hz y Df del estudio de suelos, zona sísmica, perfil de suelo, categoría y ubicación (distrito → zona sísmica E.030). Úsalo cuando el usuario dé o pregunte esos datos (también Hz y Df: NO uses corregir_estructura para ellos).",
    parameters: {type: "object", properties: {...PARAMETROS_DATOS,
      ubicacion: {type: "string", description: "Ubicación tal como la dijo el usuario (distrito, provincia, departamento, localidad)"},
      distrito: {type: "string", description: "Solo al elegir una opción de ubicación: 'DEPARTAMENTO/PROVINCIA/DISTRITO'"},
    }},
    async run(args, ctx) {
      const regian = {...(ctx.datosProyecto?.() ?? {})}; // para «Deshacer»
      const {guardados, invalidos} = guardarDatos(args, ctx);
      // Ubicación → zona sísmica por la tabla de la E.030 (sin IA). Si el texto es ambiguo o se
      // contradice (distrito que no está en el departamento nombrado), se pregunta con botones.
      const ubic = [];
      let opcionesUbicacion = null;
      if (args.distrito || args.ubicacion) {
        const r = args.distrito ? await buscarUbicacion(String(args.distrito).split("/").reverse().join(" "), null) : await buscarUbicacion(args.ubicacion);
        const elegido = args.distrito ? r.candidatos.find((c) => `${c.departamento}/${c.provincia}/${c.distrito}` === args.distrito) ?? r.unico : r.unico;
        if (elegido) {
          const zonaDicha = guardados.includes("zona") ? Number(ctx.datosProyecto?.().zona) : null;
          ctx.guardarDatosProyecto?.({region: elegido.departamento, provincia: elegido.provincia, distrito: elegido.distrito, ...(zonaDicha && zonaDicha !== elegido.zona ? {} : {zona: String(elegido.zona)})});
          ubic.push(zonaDicha && zonaDicha !== elegido.zona
            ? `Ojo: dijiste zona ${zonaDicha}, pero ${textoUbicacion(elegido)} según la E.030. Dejé la zona ${zonaDicha}; confírmala.`
            : `Ubicación: ${textoUbicacion(elegido)} (E.030); la guardé con su zona.`);
        } else if (r.candidatos.length) {
          ubic.push(r.contradice
            ? `La ubicación no cuadra: ${r.candidatos.map(textoUbicacion).join(" o ")}. ¿Cuál es?`
            : `Hay más de un lugar con ese nombre: ¿cuál es?`);
          opcionesUbicacion = r.candidatos.map((c) => ({texto: textoUbicacion(c), herramienta: "datos_proyecto", args: {distrito: `${c.departamento}/${c.provincia}/${c.distrito}`}}));
        } else {
          ubic.push("No encontré ese distrito en la tabla de la E.030: elígelo en ▤ Datos del proyecto.");
        }
      }
      // Categoría sugerida por el uso de la arquitectura (si no la dio): se propone, no se impone.
      let sugerencia = null;
      if (!String(ctx.datosProyecto?.().categoria ?? "").trim()) {
        try {
          const textos = planoArq(ctx).items.filter((it) => it.tipo === "texto" && it.texto).map((it) => it.texto);
          sugerencia = categoriaPorUso(textos);
        } catch { /* sin plano abierto */ }
      }
      // Hz y Df del estudio de suelos distintos a lo que propuso el agente: también se aprenden.
      const propuesta = ctx.memoria?.propuesta?.propuesta;
      for (const clave of guardados.filter((k) => k === "hz" || k === "df")) {
        const v = Number(String(args[clave]).replace(",", "."));
        if (propuesta && Number.isFinite(v) && Math.abs((propuesta.decisiones[clave]?.valor ?? -1) - v) > 0.005) await aprender(ctx, {clave, valor: v, motivo: "estudio de suelos"});
      }
      const {tiene, faltan, sismo} = textoDatos(ctx.datosProyecto?.() ?? {});
      // Datos nuevos con láminas ya dibujadas: se rehacen con ellos (sin pregunta de ubicación pendiente).
      const rehechas = guardados.length && !opcionesUbicacion ? await rehacerLaminas(ctx) : null;
      const redibujado = rehechas?.ok && !rehechas.sinCambios && !rehechas.igual;
      // Solo si cada dato tenía valor antes: lo que estaba vacío no se puede volver a dejar vacío desde aquí.
      const volver = redibujado && !args.ubicacion && !args.distrito && guardados.every((k) => String(regian[k] ?? "").trim())
        ? {deshacer: {herramienta: "datos_proyecto", texto: `Deshacer: ${guardados.map((k) => `${ETIQUETA[k]} vuelve a ${regian[k]}`).join(", ")}`, args: Object.fromEntries(guardados.map((k) => [k, regian[k]]))}} : {};
      return {
        ok: true, ...(redibujado ? {rehecho: true, laminas: rehechas.laminas} : {}), ...volver,
        mensaje: `${guardados.length ? `Guardé ${guardados.map((k) => ETIQUETA[k]).join(", ")} en Datos del proyecto. ` : ""}` +
          `${ubic.length ? `${ubic.join(" ")} ` : ""}` +
          `${sugerencia ? `Categoría sugerida: ${sugerencia.categoria} (${sugerencia.porque}); confírmala. ` : ""}` +
          `${tiene.length ? `Datos del proyecto: ${tiene.join(", ")}${sismo.length ? ` (${sismo.join(", ")})` : ""}.` : "Aún no hay datos del proyecto."}` +
          `${faltan.length ? ` Faltan: ${faltan.join(", ")}; sin ellos uso el criterio del despacho y lo aviso.` : ""}` +
          `${!guardados.length ? "" : !rehechas ? " Aún no hay láminas: saldrán con estos datos al generarlas." : rehechas.ok && (rehechas.sinCambios || rehechas.igual) ? " Las láminas no cambian con estos datos." : rehechas.ok ? ` Rehice las láminas con estos datos${rehechas.laminas?.length ? ` (${rehechas.laminas.join(", ")})` : ""}.` : ` NO pude rehacer las láminas: ${rehechas.error ?? "error"}; el dibujo sigue como estaba.`}`,
        avisos: [...(invalidos.length ? [`No guardé (fuera de rango o mal escrito): ${invalidos.join("; ")}.`] : []), ...(ctx.memoria?.avisoInventados ? [ctx.memoria.avisoInventados] : [])],
        ...(opcionesUbicacion ? {opciones: opcionesUbicacion}
          : sugerencia ? {opciones: [{texto: `Sí, categoría ${sugerencia.categoria}`, recomendada: true, herramienta: "datos_proyecto", args: {categoria: sugerencia.categoria}}, ...["A2", "B", "C"].filter((c) => c !== sugerencia.categoria).map((c) => ({texto: `Categoría ${c}`, herramienta: "datos_proyecto", args: {categoria: c}}))]}
          : {}),
      };
    },
  },
  {
    name: "proponer_estructura",
    description: "Analiza la arquitectura abierta (niveles, ejes, luces, columnas, techo) y propone la estructura como lo haría el despacho: cimentación, losa y su espesor, losas de entrepiso, concreto, columnas. Dice qué decide el agente y qué queda para el ingeniero. Úsalo cuando pidan analizar, proponer o decidir la estructura de un plano.",
    parameters: {type: "object", properties: {}},
    async run(args, ctx) {
      if (!ctx.readPlan().vistas.length) return {ok: false, error: "No encontré plantas con ejes con nombre en el plano abierto."};
      const {rasgos, propuesta} = await propuestaDelPlano(ctx);
      return {ok: true, mensaje: textoPropuesta(rasgos, propuesta)};
    },
  },
  {
    name: "informe_arquitectura",
    description: "Informe de lectura de la arquitectura ANTES de dibujar: qué identificó el agente en el plano (niveles, ejes y luces contrastadas con las cotas del arquitecto, columnas, placas, columnetas, ambientes, techo), qué valida contra la norma (sección de columnas, espesor de losa y peralte de vigas por la Tabla 9.1 de la E.060, EMS, versión de la E.030), qué datos faltan y qué recomienda con su fundamento. Con descargar=true entrega el informe en HTML para el cliente. Úsalo para 'analiza la arquitectura', 'qué identificaste', 'informe', 'diagnóstico', 'qué requisitos tiene'.",
    parameters: {type: "object", properties: {
      descargar: {type: "boolean", description: "true para descargar el informe en HTML (para el cliente)"},
    }},
    async run(args = {}, ctx) {
      if (!ctx.readPlan().vistas.length) return {ok: false, error: "No encontré plantas con ejes con nombre en el plano abierto: abre la arquitectura."};
      const {rasgos, propuesta} = await propuestaDelPlano(ctx);
      let e = null;
      try { e = leerEstructura(ctx, ""); } catch { e = ctx.memoria?.estructura ?? null; }
      const plano = planoArq(ctx);
      const items = plano.itemsArquitectura ?? plano.items;
      let techo = null;
      try {
        const {techoDesdeArquitectura, nivelCumbreraEscrito} = await import("../../lectura/techoArquitectura.js");
        const {direccionPrincipal} = await import("../../planos/aligeradoPlano.js");
        if (e?.columnas?.length && e?.ejesNombrados?.length) {
          const t = techoDesdeArquitectura(items, {lectura: {columnas: e.columnas, ejes: e.ejesNombrados}, k: e.escala ?? 1, u: direccionPrincipal(e.ejesNombrados)});
          if (t) techo = {...t, H: nivelCumbreraEscrito(items)};
        }
      } catch { /* sin techo inclinado en los cortes */ }
      const {informeArquitectura} = await import("../informeArquitectura.js");
      const inf = informeArquitectura({rasgos, propuesta, estructura: e, cotas: plano.cotas ?? [], datos: ctx.datosProyecto?.() ?? {}, techo, titulo: e?.titulo || rasgos.vista || ctx.nombreDocumento?.() || ""});
      ctx.memoria.informeArquitectura = {fecha: new Date().toISOString(), pendientes: inf.pendientes.length, faltan: inf.faltan};
      if (args.descargar) { try { ctx.descargarTexto?.("informe-arquitectura.html", inf.html); } catch { /* sin panel: queda el texto */ } }
      return {ok: true, mensaje: inf.texto,
        resumen: `Leí la arquitectura: ${inf.secciones[0].filas.length} datos identificados, ${inf.pendientes.length} para revisar y ${inf.faltan} datos que faltan.`,
        opciones: [
          ...(inf.faltan ? [{texto: "Completar los datos del proyecto", herramienta: "datos_proyecto", args: {}, recomendada: true}] : []),
          {texto: "Generar las láminas con estos criterios", herramienta: "plano_estructuras", args: {}, recomendada: !inf.faltan},
          ...(args.descargar ? [] : [{texto: "Descargar el informe para el cliente", herramienta: "informe_arquitectura", args: {descargar: true}}]),
        ]};
    },
  },
  {
    name: "metrar_estructura",
    description: "Saca el metrado de estructuras (movimiento de tierras, concreto simple, concreto armado: concreto, encofrado, acero, curado, ladrillo de techo) de la estructura que dibujó el agente, con el formato de la planilla del despacho. Con excel=true descarga la planilla .xlsx. Úsalo cuando pidan metrado, metrar, cantidades o planilla de metrados.",
    parameters: {type: "object", properties: {
      excel: {type: "boolean", description: "true para descargar la planilla de metrados en Excel"},
    }},
    async run(args, ctx) {
      // Flujo: arquitectura → estructura → metrado. Sin estructura dibujada, se genera primero.
      let generado = "";
      if (!ctx.memoria.modeloEstructural) {
        const r = await ESTRUCTURA_SKILLS.find((s) => s.name === "plano_estructuras").run({}, ctx);
        if (!ctx.memoria.modeloEstructural) return {ok: false, error: r.error ?? "Primero necesito generar el plano de estructuras desde la arquitectura."};
        generado = `Generé primero las láminas ${(r.laminas ?? []).join(", ")}. `;
      }
      // No parte de cero: la terminología del despacho y las correcciones que hizo al metrado de
      // un plano parecido.
      const eventos = [...EVENTOS_USO, ...await (ctx.eventosDeUso ?? eventosDeUso)()];
      // Con los materiales con que se dibujó (modelo.materiales: f'c y fy de las partidas, recubrimientos).
      const met = metradoEstructuras(ctx.memoria.modeloEstructural, {terminos: terminosAprendidos(eventos)});
      const rasgos = ctx.memoria.propuesta?.rasgos ?? (await propuestaDelPlano(ctx).catch(() => ({}))).rasgos ?? null;
      const corregidas = aplicarCorrecciones(met, eventos, rasgos);
      met.rasgos = rasgosParaGuardar(rasgos ?? {});
      met.firma = firmaModelo(ctx.memoria.modeloEstructural); // de qué versión de las láminas sale
      ctx.memoria.metrado = met;
      const auditoria = auditarMetrado(filasDeMetrado(met.partidas));
      const tot = (re) => met.partidas.filter((p) => !p.titulo && re.test(p.item)).reduce((s, p) => s + p.total, 0);
      const r2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
      let excel = "";
      if (args.excel) {
        const nombre = `METRADOS_ESTRUCTURAS_${String(met.proyecto ?? "PROYECTO").replace(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]+/g, "_").slice(0, 40)}.xlsx`;
        await (ctx.descargarPlanilla ?? descargarPlanilla)(met, nombre, {datos: ctx.datosProyecto?.() ?? {}});
        excel = ` Descargué la planilla ${nombre}.`;
      }
      return {
        ok: true,
        mensaje: `${generado}Metrado de estructuras de ${met.proyecto ?? "el proyecto"} (${met.partidas.filter((p) => !p.titulo).length} partidas): ` +
          `excavación ${r2(met.resumen.excavacion)} m³; concreto ${r2(met.resumen.concreto)} m³ (cimentación ${r2(tot(/^02\.03\.0[12]\.01$/))}, columnas ${r2(tot(/^02\.03\.06\.01\.01$/))}, vigas ${r2(tot(/^02\.03\.07\.01\.01$/))}, losa ${r2(tot(/^02\.03\.1(?:1|2)\.01$/))}); ` +
          `acero ${r2(met.resumen.acero)} kg; encofrado ${r2(met.resumen.encofrado)} m².${corregidas ? ` Apliqué ${corregidas} corrección(es) que el despacho hizo en un plano parecido.` : ""}${excel}`,
        avisos: [...met.notas, ...(auditoria.length ? [textoAuditoria(auditoria, 5)] : [])],
      };
    },
  },
  {
    name: "corregir_estructura",
    description: "Anota una corrección del ingeniero a una decisión de la estructura propuesta (cimentación, tipo o espesor de losa, losa en el último nivel, f'c, estribos, Hz, Df, acero de la cimentación, espesor de los muros de tabiquería…) y rehace las láminas. El agente la aprende para este plano y los parecidos. Úsalo cuando el ingeniero diga que algo de la propuesta o de las láminas es distinto (ej. 'la losa es maciza', 'usa zapatas', 'el aligerado es de 20'). Losa maciza solo en el sótano o el semisótano ('maciza en el semisótano'): decision=losa con el valor tal cual (el resto sigue aligerado). Diámetro o separación del acero (fierro, varilla) de la platea o las zapatas ('cambia el acero a 5/8', 'Ø1/2 @0.20'): decision=aceroCimentacion con el valor tal cual (no para vigas de cimentación, columnas ni losas: su armado sale del diseño). mallaCimentacion es SOLO si se dibuja la malla completa o solo bastones (sí/no), nunca un diámetro. Espesor de los muros de tabiquería o albañilería ('muros de 13 cm', 'de soga', 'de cabeza'): decision=espesorMuro. Materiales del proyecto (el valor tal cual, con su unidad): f'c de columnas o general ('f'c 280', 'el concreto es 280') → fcColumnas; de vigas, o de vigas y losa juntas ('vigas y losa f'c=280') → fcVigas; solo de la losa → fcLosa; de platea o zapatas → fcCimentacion; de columnetas → fcColumnetas; fluencia del acero ('fy 4200', 'grado 60') → fy; recubrimiento ('recubrimiento de zapatas 7.5 cm') → recubrimientoCimentacion, recubrimientoColumnas, recubrimientoVigas, recubrimientoLosa o recubrimientoColumnetas. Se validan contra la E.060/E.070 y, si están fuera de rango, se rechazan con el motivo. Agregar columnetas NO es una corrección: usa la herramienta columnetas.",
    parameters: {type: "object", properties: {
      decision: {type: "string", enum: Object.keys(DECISIONES), description: "Qué decisión corrige"},
      valor: {type: "string", description: "El valor correcto, como lo dijo el ingeniero (ej. 'maciza', '0.20', 'zapatas', 'no', '280', '7.5 cm')"},
      motivo: {type: "string", description: "Opcional: el motivo, solo si el ingeniero lo dijo"},
    }, required: ["decision", "valor"]},
    async run(args, ctx) {
      let clave = args.decision;
      if (!(clave in DECISIONES)) return {ok: false, error: `No conozco la decisión "${clave}".`};
      let valor = valorDeDecision(clave, args.valor);
      // Un diámetro mandado a otra decisión (el modelo confundía «acero» con la malla) es el acero.
      if (valor === null && clave !== "aceroCimentacion" && !esMaterial(clave) && aceroDeTexto(args.valor)) { clave = "aceroCimentacion"; valor = aceroDeTexto(args.valor); }
      if (valor === null) {
        return {ok: false, error: clave === "aceroCimentacion"
          ? `No entendí el acero "${args.valor}": dime el diámetro (3/8", 1/2", 5/8", 3/4" o 1") y, si quieres, la separación (ej. 5/8" @0.20).`
          : `No entendí el valor "${args.valor}" para ${DECISIONES[clave].nombre}.`};
      }
      // Lo que pidió el ingeniero tiene que ser de esta decisión: «los muros de 13 cm» se aplicaba como
      // «columnas como la arquitectura = no», salía IGUAL y encima se aprendía. Otro tema → no se toca.
      const fuera = fueraDeTema(clave, ctx);
      if (fuera) return {ok: false, error: fuera};
      // f'c, fy y recubrimientos: datos del proyecto con su rango de norma (criterios/materiales.js).
      if (esMaterial(clave)) return corregirMaterial(ctx, clave, valor, motivoDelIngeniero(args.motivo, ctx));
      // Hz y Df son datos del estudio de suelos: van a Datos del proyecto (no se "corrigen").
      if (clave === "hz" || clave === "df") {
        guardarDatos({[clave]: String(valor)}, ctx);
        return conLaminasRehechas(`Guardé ${ETIQUETA[clave]} = ${valor} en Datos del proyecto (estudio de suelos).`, await rehacerLaminas(ctx));
      }
      const motivo = motivoDelIngeniero(args.motivo, ctx);
      // Lo que regía antes de esta corrección (para el «ya estaba así» y para deshacer).
      const previo = ctx.memoria.decisionesSesion?.findLast((d) => d.clave === clave)?.valor;
      const dibujada = clave === "cimentacion" ? ctx.memoria.modeloEstructural?.cimentacion?.tipo ?? null : null;
      const {propuesto} = await aprender(ctx, {clave, valor, motivo});
      // En la cimentación manda lo que la lámina tenía dibujado: la propuesta guardada puede ser otra.
      const regia = previo ?? dibujada ?? propuesto;
      delete ctx.memoria.propuesta; // la próxima propuesta ya la incluye
      delete ctx.memoria.preguntaAbierta; // si respondía a una pregunta del agente, ya está
      (ctx.memoria.decisionesSesion ??= []).push({clave, valor, porque: motivo});
      const v = typeof valor === "boolean" ? (valor ? "sí" : "no") : valor;
      const rehechas = await rehacerLaminas(ctx);
      const r = conLaminasRehechas(`${regia === valor ? `${DECISIONES[clave].nombre} ya era ${v}` : `Cambié ${DECISIONES[clave].nombre} a ${v}`}${regia !== null && regia !== undefined && regia !== valor ? ` (antes: ${typeof regia === "boolean" ? (regia ? "sí" : "no") : regia})` : ""}; lo tendré en cuenta en los planos parecidos.`, rehechas, {yaEra: regia === valor});
      if (r.ok && !r.sinCambios && regia !== null && regia !== undefined && regia !== valor) r.deshacer = {herramienta: "corregir_estructura", texto: `Deshacer: ${DECISIONES[clave].nombre} vuelve a ${typeof regia === "boolean" ? (regia ? "sí" : "no") : regia}`, args: {decision: clave, valor: typeof regia === "boolean" ? (regia ? "sí" : "no") : String(regia)}};
      // Qué acero quedó dibujado (la separación la pone el agente si el ingeniero solo dio el diámetro).
      const cim = rehechas?.ok ? ctx.memoria.modeloEstructural?.cimentacion : null;
      let acero = "";
      // Cada número dice de dónde sale: la malla del despacho, E.060 9.7.3 y la verificación de la platea.
      if (clave === "aceroCimentacion" && cim?.platea?.acero) {
        const {barra, sep} = cim.platea.acero, hz = Number(cim.hz) || 0;
        const tope = hz > 0 ? Math.min(3 * hz, 0.4) : 0.4;
        acero = [`En la platea quedó Ø${barra} @${sep.toFixed(2)} superior e inferior${/@/.test(valor) ? "" : " (la separación la puse yo: al menos la misma área por metro que el Ø3/4\" @0.15 del despacho)"}.`,
          sep > tope + 1e-9 ? `OJO: pasa la separación máxima de E.060 9.7.3 (${tope.toFixed(2)} m = menor de 3h y 400 mm).` : sep < 0.1 - 1e-9 ? "OJO: es menor que la separación mínima constructiva del despacho (0.10 m)." : `Separación dentro del máximo de E.060 9.7.3 (${tope.toFixed(2)} m).`,
          cim.platea.cumple === true ? "Verifiqué la platea con este acero: cumple presión en el suelo, flexión, cortante y punzonamiento (E.060)."
            : cim.platea.cumple === false ? `La platea NO cumple con este acero: ${(cim.platea.avisos ?? []).join("; ")}.` : "No pude verificar la platea: revísala en el plano.",
          "El metrado ya lo usa."].join(" ");
      } else if (clave === "espesorMuro" && rehechas?.ok) {
        const ladrillo = `${valor > 0.2 ? "de cabeza" : "de soga"} (${criteriosMetrado().ladrillo(valor).toFixed(2)} m, ancho de las planillas del despacho)`;
        const e = Number(valor).toFixed(2);
        // Si el dibujo no cambió es porque los cortes ya tenían ese muro (lo leído de la arquitectura): se dice así.
        acero = `${rehechas.igual || rehechas.sinCambios ? `Los cortes del cimiento corrido ya mostraban muros de ${e} m (lo que trae la arquitectura): ahora quedan fijados en ${e} m.` : `Los cortes del cimiento corrido muestran ahora muros de ${e} m.`} El metrado toma ladrillo ${ladrillo} y el sobrecimiento con ese ancho. Los muros de la planta siguen dibujados como en la arquitectura.`;
      } else if (clave === "aceroCimentacion" && cim?.zapatas?.length) {
        const barras = [...new Set(cim.zapatas.flatMap((z) => [z.acero?.x?.barra, z.acero?.y?.barra]).filter(Boolean))];
        const noCumplen = cim.zapatas.filter((z) => z.avisos?.length).length;
        acero = `Cuadro de zapatas con ${barras.map((b) => `Ø${b}`).join(" y ")}: la separación de cada una sale de su diseño por flexión con el mínimo 0.0018 b·h (E.060 9.7.2), entre 0.10 y 0.25 m (dentro del máximo de 3h y 400 mm de E.060 9.7.3).${noCumplen ? `${noCumplen} zapata(s) NO cumplen: revisa el aviso del plano.` : "Todas cumplen flexión, cortante y punzonamiento."} El metrado ya lo usa.`;
      }
      // Justo después de la primera línea: el panel muestra el resumen y el resto del texto es largo.
      const conAcero = (t) => (typeof t === "string" ? (t.includes("\n") ? t.replace("\n", ` ${acero}\n`) : `${t} ${acero}`) : t);
      return acero ? {...r, mensaje: conAcero(r.mensaje), ...(r.resumen ? {resumen: conAcero(r.resumen)} : {})} : r;
    },
  },
  {
    name: "vistas_plano",
    description: "Lista las vistas del plano abierto (plantas con su grilla de ejes: primer nivel, techo, cimentación…) con sus ejes y columnas. Úsalo cuando el archivo tiene varias láminas o vistas.",
    parameters: {type: "object", properties: {}},
    async run(args, ctx) {
      const {items, vistas} = planoArq(ctx);
      if (!vistas.length) return {ok: true, mensaje: "No encontré grillas de ejes con nombre (burbujas con rótulo). Usa leer_estructura indicando las capas de columnas."};
      const filas = vistas.slice(0, 8).map((vista) => {
        const k = escalaPorBurbuja(vista.radio);
        const lectura = leerVista(items, vista, k);
        return `#${vista.indice} ${vista.titulo || "sin título"}: ejes ${lectura.ejes.map((e) => e.nombre).join(",")}; ${lectura.columnas.length} columnas${lectura.tipos.length ? ` (${resumenTipos(lectura.tipos)})` : ""}`;
      });
      return {ok: true, mensaje: `El plano tiene ${vistas.length} vista(s) con ejes:\n${filas.join("\n")}`};
    },
  },
  {
    name: "leer_estructura",
    description: "Lee la planta de arquitectura abierta: ejes con su nombre (también inclinados), columnas en los cruces de ejes (aunque estén dentro de bloques) y sus tipos C1, C2…; las rotula en el plano.",
    parameters: {type: "object", properties: {
      vista: {type: "string", description: "Opcional: número o parte del título de la vista, ej. 'primer nivel'"},
      capas: {type: "string", description: "Opcional: capas de columnas separadas por coma (solo si el plano no tiene ejes con nombre)"},
    }},
    async run(args, ctx) {
      const e = leerEstructura(ctx, args.capas, args.vista);
      ctx.draw(primitivasEstructura(e), "Agente: ejes y columnas del plano", {unitsPerMeter: e.escala});
      if (e.ejesNombrados) {
        return {
          ok: true,
          mensaje: `En la vista ${e.vista} leí los ejes ${textoEjes(e)} y ${e.columnas.length} columnas en sus cruces: ${resumenTipos(e.tipos)}${e.columnetas ? `; además ${e.columnetas} columnetas o elementos de confinamiento` : ""}. Las rotulé por tipo en la capa E-COLUMNAS-ID.`,
          columnas: e.columnas.map((c) => `${c.tipo} en ${c.eje}`).join("; "),
        };
      }
      const ejes = `${e.ejes.x.length} ejes en X y ${e.ejes.y.length} en Y`;
      return {
        ok: true,
        mensaje: `Encontré ${e.columnas.length} columnas en el plano (${resumenColumnas(e.columnas)}) y deduje ${ejes}; quedaron marcados como C1…C${e.columnas.length} y ejes en la capa E-EJES.`,
        columnas: `${e.columnas.length}: ${resumenColumnas(e.columnas)} (m)`,
        ejes: textoEjes(e),
        capas: e.capas.join(", "),
        noAnalizados: `${e.ignorados.bloques} bloques y ${e.ignorados.sombreados} sombreados en capas estructurales`,
      };
    },
  },
  {
    name: "zapatas_desde_plano",
    description: "Predimensiona zapatas aisladas para las columnas del plano abierto (área tributaria x pisos x cargas), las dibuja y las envía a Cimentación 2.0.",
    parameters: {type: "object", properties: {
      pisos: {type: "integer", description: "Número de pisos sobre la zapata"},
      qadm: {type: "number", description: "Capacidad admisible del suelo en t/m² (1.5 kg/cm² = 15)"},
      carga_muerta: {type: "number", description: "t/m² por piso, por defecto 0.75"},
      carga_viva: {type: "number", description: "t/m² por piso, por defecto 0.25"},
      vista: {type: "string", description: "Opcional: número o parte del título de la vista"},
      capas: {type: "string", description: "Opcional: capas estructurales separadas por coma"},
    }},
    async run(args, ctx) {
      // Si la estructura no se leyó antes, se lee y se marcan ejes y columnas aquí mismo.
      const nueva = !ctx.memoria.estructura || Boolean(args.capas) || Boolean(args.vista);
      const e = nueva ? leerEstructura(ctx, args.capas, args.vista) : ctx.memoria.estructura;
      if (nueva) ctx.draw(primitivasEstructura(e), "Agente: ejes y columnas del plano", {unitsPerMeter: e.escala});
      const avisos = [];
      if (!Number(args.pisos)) avisos.push(`Asumí ${CARGAS_POR_DEFECTO.pisos} piso; indica los pisos reales.`);
      const {zapatas, traslapes, opciones} = predimensionarZapatas(e.columnas, {
        pisos: args.pisos, qadm: args.qadm, cargaMuerta: args.carga_muerta, cargaViva: args.carga_viva,
      });
      ctx.draw(zapatas.flatMap((z) => [
        rect(L.ZAPATAS, z.x0, z.y0, z.x1, z.y1),
        text(L.ZAPATAS, [z.x, z.y0 - 0.15], `Z-${z.id} ${z.B.toFixed(2)}x${z.L.toFixed(2)}`, 0.12),
      ]), "Agente: zapatas predimensionadas", {unitsPerMeter: e.escala});

      // Cimentación 2.0 trabaja con coordenadas locales positivas.
      const ox = Math.min(...zapatas.map((z) => z.x0)), oy = Math.min(...zapatas.map((z) => z.y0));
      const local = (v, o) => Math.round((v - o) * 1000) / 1000;
      const enviado = ctx.sendToFoundation({
        origen: {x: ox, y: oy},
        columnas: zapatas.map((z, i) => ({
          id: `plano-${i + 1}`, column: z.id, x: local(z.x, ox), y: local(z.y, oy),
          pd1: z.pd, pd2: 0, pd3: 0, pl1: z.pl, pl2: 0, pl3: 0, sismo1: 0, sismo2: 0, sismo3: 0,
        })),
        zapatas: zapatas.map((z) => ({
          closed: true, source: "plano", label: `Z-${z.id}`,
          nodes: [[z.x0, z.y0], [z.x1, z.y0], [z.x1, z.y1], [z.x0, z.y1]].map(([x, y], i) => ({id: i + 1, x: local(x, ox), y: local(y, oy)})),
        })),
      });
      if (traslapes.length) avisos.push(`Zapatas que se traslapan (evaluar combinada o conectada): ${traslapes.slice(0, 8).join(", ")}${traslapes.length > 8 ? "…" : ""}.`);
      const lados = zapatas.map((z) => Math.max(z.B, z.L));
      const rango = `${Math.min(...lados).toFixed(2)} a ${Math.max(...lados).toFixed(2)} m`;
      return {
        ok: true,
        mensaje: `Predimensioné ${zapatas.length} zapatas aisladas de ${rango} para ${opciones.pisos} piso(s) y ${r2(zapatas.reduce((s, z) => s + z.pd + z.pl, 0))} t en servicio; están en la capa E-ZAPATAS${enviado ? " y en Cimentación 2.0 para calcular presiones" : ""}.`,
        zapatas: `${zapatas.length}, de ${rango}`,
        cargaTotal: `${r2(zapatas.reduce((s, z) => s + z.pd + z.pl, 0))} t en servicio`,
        criterios: `${opciones.pisos} piso(s), CM ${opciones.cargaMuerta} t/m², CV ${opciones.cargaViva} t/m², qadm ${opciones.qadm} t/m²; sin sismo`,
        cimentacion: enviado ? "Enviadas a Cimentación 2.0 para calcular presiones" : "Cimentación 2.0 no está disponible",
        avisos,
      };
    },
  },
  {
    name: "plano_estructuras",
    description: "Pasa de arquitectura a estructuras: con la planta de arquitectura abierta, dibuja debajo la lámina de estructuras (plano de cimentación, plano de aligerado, cuadro de columnas, notas y rótulo) sobre los mismos ejes y columnas. Úsalo para cualquier pedido de plano de estructuras o de estructurar el plano.",
    parameters: {type: "object", properties: {
      vista: {type: "string", description: "Opcional: número o parte del título de la vista de arquitectura, ej. 'primer nivel'"},
      cimentacion: {type: "string", enum: ["auto", "zapatas", "platea"], description: "Opcional: tipo de cimentación; por defecto auto"},
      columnas_en_cruces: {type: "string", description: "Opcional: sección 'bxh' en m (ej. '0.25x0.25') de las columnas de concreto que van en los cruces de ejes donde la arquitectura solo tiene postes (estructura liviana). Solo si el ingeniero la indicó."},
      conservar: {type: "boolean", description: "Solo si el usuario pide expresamente conservar las láminas anteriores y agregar otra copia. Para arreglar, corregir o rehacer, NO lo uses: las láminas se rehacen en su lugar."},
      ...PARAMETROS_DATOS,
    }},
    async run(args, ctx) {
      revisarIdentidad(ctx); // los datos guardados de otro plano no se usan
      // Datos dictados en el mismo pedido ("con Hz 0.60 y zona 3"): se guardan y se usan.
      const {guardados, invalidos} = guardarDatos(args, ctx);
      // Primero la vista de arquitectura (las láminas del agente no cuentan como vistas).
      delete ctx.memoria.avisoVista;
      // «Columnas de 0.25x0.25 en los cruces»: vale para este y los siguientes pedidos del plano.
      const enCruces = /^\s*(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(String(args.columnas_en_cruces ?? ""));
      if (enCruces) {
        const [b, h] = [enCruces[1], enCruces[2]].map((v) => Number(v.replace(",", ".")));
        if (b >= 0.15 && b <= 1.5 && h >= 0.15 && h <= 1.5) ctx.memoria.columnasEnCruces = {b, h};
      }
      // Las ediciones manuales del CAD también pueden haber cambiado las entradas.
      delete ctx.memoria.lectura;
      const e = leerEstructura(ctx, "", args.vista);
      // El criterio de dibujo aprendido de las correcciones de este usuario (aprendizajeDibujo.js).
      await cargarModeloCliente(ctx);
      await cargarEstiloDespacho(ctx);
      // Antes de dibujar, el panel muestra los datos del proyecto en un formulario, ya llenos con
      // lo guardado y con lo que propone el agente (Hz, Df y niveles de proyectos parecidos); el
      // personal los revisa o corrige y recién ahí se arma el plano. Cancelar no dibuja nada.
      // Lo que el agente no tiene seguro se le pregunta al ingeniero en el mismo formulario
      // (consultas.js); sin panel se dibuja con la recomendación y se le explica en el mensaje.
      ctx.memoria.consultas = null;
      if (e.ejesNombrados) {
        const {rasgos, propuesta} = await propuestaDelPlano(ctx).catch(() => ({}));
        const {items} = planoArq(ctx);
        const ambientes = (() => { try { return ambientesDeLosa({lectura: {columnas: e.columnas, ejes: e.ejesNombrados}, items, k: e.escala}); } catch { return []; } })();
        const datosAntes = ctx.datosProyecto?.() ?? {};
        const niveles = Number(datosAntes.niveles) > 0 ? Number(datosAntes.niveles) : rasgos?.niveles ?? 1;
        // Lo que ya decidió el ingeniero en el pedido (cimentacion) no se vuelve a preguntar.
        const c = consultasDelPlano({rasgos, propuesta, ambientes, niveles, suelo: datosAntes.suelo, pendienteAnotada: pendienteAnotadaEn(items), fachada: fachadaYPlacas(ctx, e, items, niveles)});
        c.consultas = c.consultas.filter((x) => !(x.clave === "cimentacion" && ["platea", "zapatas"].includes(args.cimentacion)));
        let respuestas = {};
        const guiada = ctx.memoria.construccion?.respuestas;
        const t = datosTecnicos(datosAntes);
        const faltanTecnicos = ["hz", "df", "zona", "suelo", "categoria"].filter((k) => t[k] === null);
        // Decisiones ya respondidas en este plano (en el formulario o en el chat, paso a paso):
        // no se vuelven a preguntar. Antes las del chat no contaban y el modal repetía las mismas.
        // También lo que corrigió en el chat («usa zapatas», «la losa es maciza»): es lo último que dijo.
        const previas = {...(ctx.memoria.respuestasFormulario ?? {}), ...(guiada ?? {}), ...correccionesDeSesion(ctx.memoria.decisionesSesion)};
        const nuevas = c.consultas.filter((q) => !(q.clave in previas));
        // Haber abierto el formulario antes no confirma los campos que siguen vacíos.
        // Lo dudoso de la lectura se confirma en el mismo formulario (una vez por lectura).
        const lectura = ctx.pedirDatos ? preguntaDeLectura(ctx, niveles, {vista: args.vista, soloDudas: true}) : null;
        const abrir = Boolean(ctx.pedirDatos) && (faltanTecnicos.length > 0 || nuevas.length > 0 || Boolean(lectura));
        if (!abrir) respuestas = Object.fromEntries(Object.entries(previas).filter(([k]) => c.consultas.some((q) => q.clave === k)));
        else {
          const faltan = [...faltanTecnicos, ...["proyecto", "entidad", "especialista", "cip"].filter((k) => !String(datosAntes[k] ?? "").trim())];
          const d = propuesta?.decisiones ?? {};
          const sugeridos = {hz: d.hz?.valor, df: d.df?.valor, niveles: rasgos?.niveles};
          // En el formulario solo lo que aún no se respondió.
          const nuevos = await ctx.pedirDatos({faltan, sugeridos, vista: e.titulo || e.vista, consultas: [...(lectura ? [lectura] : []), ...nuevas], informes: nuevas.length ? c.informes : []});
          if (!nuevos && lectura) borrarMarcasLectura(ctx);
          if (!nuevos) return {ok: false, cancelado: true, error: "cancelaste los datos del proyecto, así que no dibujé nada"};
          const {decisiones: todas, ...datos} = nuevos, {lectura: leido, ...decisiones} = todas ?? {};
          respuestas = {...previas, ...decisiones};
          ctx.memoria.respuestasFormulario = {...previas, ...respuestas};
          const llenos = Object.fromEntries(Object.entries(datos).filter(([, v]) => String(v ?? "").trim() !== ""));
          if (Object.keys(llenos).length) ctx.guardarDatosProyecto?.(llenos);
          if (lectura && leido === "no") return {ok: false, terminal: true, error: "me dijiste que la lectura del plano tiene algo por corregir, así que no dibujé nada. Dejé marcado lo leído en verde y lo dudoso en rojo: dime qué corrijo (por ejemplo «la columna 2/B es de 0.30x0.50») y vuelve a pedirme el plano"};
          if (lectura) confirmarLectura(ctx, lectura.firma);
        }
        const faltantes = datosTecnicosFaltantes(ctx.datosProyecto?.() ?? {});
        ctx.memoria.formularioConfirmado = faltantes.length === 0;
        if (ctx.pedirDatos && faltantes.length) return {
          ok: false, terminal: true,
          error: `faltan datos técnicos válidos: ${faltantes.join(', ')}. Completa los datos del proyecto antes de generar; conservé las láminas existentes`,
        };
        const {elegido, eventos: respondidos} = aplicarRespuestas(c.consultas, respuestas);
        const eventos = respondidos.filter((ev) => ctx.memoria.decisionesSesion?.findLast((d) => d.clave === ev.clave)?.valor !== ev.valor);
        // Lo que eligió el ingeniero se aprende (queda pendiente de aprobación en el servidor).
        for (const ev of eventos) {
          try { await (ctx.registrarAprendizaje ?? registrarEvento)({...ev, motivo: null, rasgos: rasgosParaGuardar(rasgos ?? {})}); } catch { /* sin servidor: igual se dibuja */ }
        }
        if (eventos.length) delete ctx.memoria.propuesta;
        for (const ev of eventos) (ctx.memoria.decisionesSesion ??= []).push({clave: ev.clave, valor: ev.valor, porque: null});
        ctx.memoria.consultas = {...c, elegido, respondidas: Object.keys(respuestas).length > 0, dadas: Object.keys(respuestas).filter((q) => (respuestas[q] ?? "") !== "")};
      }
      // Rehacer en su lugar: se quitan las láminas que el agente dibujó antes para esta
      // vista (marcadas en el dibujo), en vez de apilar otras debajo.
      const clave = `laminas:${e.titulo || e.vista}`;
      const lectura = ctx.readPlan();
      // La geometría generada queda fuera de las entradas: dibujar no cambia la arquitectura.
      const firma = firmaDeGeneracion({arquitectura: lectura.itemsArquitectura ?? lectura.items, titulo: e.titulo || e.vista,
        datos: {...(ctx.datosProyecto?.() ?? {}), decisionesAgente: undefined, cambiosElementos: undefined, identidadPlano: undefined}, cimentacion: args.cimentacion ?? 'auto',
        decisiones: ctx.memoria.consultas?.elegido ?? {}, decisionesSesion: ctx.memoria.decisionesSesion ?? [],
        disenoColumnas: ctx.memoria.disenoColumnas ?? null, reaccionesColumnas: ctx.memoria.reaccionesColumnas ?? null, vigasAnalisis: ctx.memoria.vigasAnalisis ?? null,
        resultadosSismicos: ctx.memoria.resultadosSismicos ?? null, cortantesColumnas: ctx.memoria.cortantesColumnas ?? null,
        // Irregularidades de la revisión E.030 del análisis aplicado (CUADRO DE IRREGULARIDAD de las láminas).
        irregularidades: ctx.memoria.revisionAnalisis?.irregularidades?.length ? {lista: ctx.memoria.revisionAnalisis.irregularidades, Ia: ctx.memoria.revisionAnalisis.Ia, Ip: ctx.memoria.revisionAnalisis.Ip} : null,
        // Un pedido del cliente ("sin columnas en el aligerado") cambia el dibujo: entra en la firma.
        preferencias: preferenciasDe(ctx).map((p) => `${p.pedido}:${p.opcion}`),
        columnasEnCruces: ctx.memoria.columnasEnCruces ?? null,
        cambiosElementos: cambiosDe(ctx),
        disenoE070: ctx.memoria.aplicarDisenoAlbanileria ? (ctx.memoria.disenoAlbanileria ?? []).map((d) => [d.id, d.piso1.extrema.As, d.piso1.extrema.d, d.piso1.solera.As]) : null,
        modeloCliente: ctx.memoria.modeloCliente?.activo ? {muestras: ctx.memoria.modeloCliente.muestrasCliente, fecha: ctx.memoria.modeloCliente.fecha} : null,
        // El estilo aprendido de los planos del despacho también cambia el dibujo.
        estiloDespacho: ctx.memoria.estiloDespacho ? {ocultar: ctx.memoria.estiloDespacho.ocultar, renombrar: ctx.memoria.estiloDespacho.renombrar, opciones: ctx.memoria.estiloDespacho.opciones} : null});
      if (!args.conservar && ctx.memoria.ultimaGeneracion?.clave === clave && ctx.memoria.ultimaGeneracion.firma === firma
          && (ctx.generaciones?.()[clave] ?? 0) > 0) return {
        ok: true, sinCambios: true, terminal: true,
        mensaje: 'No regeneré las láminas: la arquitectura, los datos y las decisiones siguen iguales. Repetir este pedido produce el mismo dibujo. Indica qué medida o decisión debe cambiar; los detalles que el generador no implementa requieren ampliar el generador.',
      };
      const quitadas = args.conservar ? 0 : (ctx.borrarGeneracion?.(clave) ?? 0);
      ctx.iniciarGeneracion?.(clave);
      let resultado;
      try {
        // f'c, fy y recubrimientos del proyecto: rigen el diseño, los cuadros y las notas mientras se dibuja.
        const materiales = materialesDeSesion(ctx);
        resultado = await conMateriales(materiales, () => generarLaminas(args, ctx, {e, guardados, invalidos, quitadas, materiales}));
        if (resultado.ok) {
          ctx.memoria.ultimaGeneracion = {clave, firma, args: {...(args.vista ? {vista: args.vista} : {}), ...(args.cimentacion ? {cimentacion: args.cimentacion} : {})}};
          delete ctx.memoria.metrado;
          delete ctx.memoria.memoriaCalculo;
          const faltan = columnetasPorProponer(ctx, e);
          if (faltan) resultado = {...resultado, columnetasFaltan: faltan,
            avisos: [...(resultado.avisos ?? []), `Hay ${faltan} encuentros o extremos de muro sin columna ni columneta: la arquitectura no las trae. Pídeme «propón las columnetas» y las marco para que elijas; sin ellas faltan en los planos y en el metrado.`]};
          // Con el proyecto: lo decidido para estas láminas (para rehacerlas igual otro día).
          try { ctx.guardarDatosProyecto?.({decisionesAgente: {args: ctx.memoria.ultimaGeneracion.args, respuestas: ctx.memoria.respuestasFormulario ?? null, sesion: ctx.memoria.decisionesSesion ?? []}}); } catch { /* vale para esta sesión */ }
        }
      }
      finally { ctx.cerrarGeneracion?.(clave); }
      // Las cotas y notas que agregó el ingeniero (anotar_lamina) vuelven a su sitio, cada una con su marca.
      if (resultado.ok && anotacionesDe(ctx).length) {
        const avisos = reaplicarAnotaciones(ctx, clave);
        if (avisos.length) resultado = {...resultado, avisos: [...(resultado.avisos ?? []), ...avisos]};
      }
      return {...resultado, terminal: true};
    },
  },
  {
    name: "construir_estructura",
    description: "Construcción guiada paso a paso (lectura → suelo → cimentación → losas → dibujo): en cada etapa informa lo que leyó y decidió con su respaldo y pregunta SOLO lo dudoso, una pregunta a la vez, antes de dibujar. Úsalo para 'construye la estructura', 'paso a paso', 'guíame', o para responder la pregunta pendiente de la construcción (accion 'responder' con clave y valor).",
    parameters: {type: "object", properties: {
      accion: {type: "string", enum: ["iniciar", "responder", "dibujar"], description: "iniciar (por defecto), responder la pregunta pendiente, o dibujar ya con lo recomendado"},
      clave: {type: "string", description: "Al responder: la clave de la pregunta pendiente (está en el estado)"},
      valor: {type: "string", description: "Al responder: el valor elegido por el ingeniero"},
      vista: {type: "string", description: "Opcional al iniciar: vista de arquitectura"},
    }},
    async run(args, ctx) {
      const accion = args.accion ?? "iniciar";
      // Pausada porque el ingeniero pidió otra cosa (agentRunner): «sigue el paso a paso» vuelve donde quedó.
      const desdeCero = /de nuevo|desde cero|reinici|otra vez/.test(String(ctx.memoria.ultimoPedido ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
      if (!ctx.memoria.construccion && ctx.memoria.construccionPausada && !desdeCero) {
        ctx.memoria.construccion = ctx.memoria.construccionPausada;
        delete ctx.memoria.construccionPausada;
        if (accion === "iniciar") return avanzarConstruccion(ctx);
      }
      if (accion === "iniciar" || !ctx.memoria.construccion) return iniciarConstruccion(args, ctx);
      const k = ctx.memoria.construccion;
      if (accion === "responder") {
        const p = k.pendiente;
        if (!p) return {ok: false, error: "No hay ninguna pregunta pendiente en la construcción."};
        if (args.clave && args.clave !== p.clave) return {ok: false, error: `La pregunta pendiente es "${p.pregunta}" (${p.clave}).`};
        const op = p.opciones.find((o) => String(o.valor).toLowerCase() === String(args.valor ?? "").trim().toLowerCase())
          ?? p.opciones.find((o) => o.texto.toLowerCase().startsWith(String(args.valor ?? "").trim().toLowerCase()));
        if (!op) return {ok: false, error: `"${args.valor}" no es una opción: ${p.opciones.map((o) => o.valor).join(", ")}.`};
        if (p.clave === "lectura" && op.valor === "no") {
          return {ok: true, mensaje: "Dime qué está mal, por ejemplo: «la columna B/3 es de 40x60» o «agrega una columneta en el eje 2 entre A y B». Después escribe «sigue el paso a paso» y te muestro la lectura corregida."};
        }
        registrarRespuesta(ctx, p, op.valor);
        k.hechas.push(`${p.corta ?? p.pregunta} → ${op.texto}`);
      } else if (accion === "dibujar") {
        k.saltar = true;
      }
      return avanzarConstruccion(ctx);
    },
  },
];

// ¿La arquitectura escribe la pendiente del techo (PTE=33 %, PENDIENTE 25 %)? Una pendiente de piso
// (S=0.5 %) no cuenta: menos de 5 % no es un techo inclinado.
function pendienteAnotadaEn(items = []) {
  return items.some((it) => {
    if (it.tipo !== "texto") return false;
    const m = /(?:PTE|PEND(?:IENTE)?)\.?\s*[=:]?\s*(\d+(?:[.,]\d+)?)\s*%/i.exec(it.texto ?? "");
    return Boolean(m) && Number(m[1].replace(",", ".")) >= 5;
  });
}

// ---- Construcción guiada ----
// Etapas en orden; cada una informa lo decidido y pregunta lo dudoso (una pregunta por vez: menos
// fatiga, y cada respuesta puede cambiar la siguiente pregunta). Al final dibuja con todo lo decidido.
const ETAPAS_CONSTRUCCION = [
  {id: "lectura", titulo: "Lectura de la arquitectura"},
  {id: "suelo", titulo: "Suelo y cimentación"},
  {id: "losas", titulo: "Losas, techo y placas"},
  {id: "dibujo", titulo: "Dibujo de las láminas"},
];
const CLAVES_ETAPA = {suelo: ["cimentacion", "mallaCimentacion"], losas: ["losaMaciza", "espesorLosa", "losaDeTecho", "techoDosAguas", "parasoles", "bordePlaca"]};
const CORTAS = {parasoles: "Parasoles de concreto", bordePlaca: "Placas: enteras o por bordes", qadm: "Presión admisible", techoDosAguas: "Techo a dos aguas", niveles: "Niveles", categoria: "Categoría", suelo: "Perfil de suelo", cimentacion: "Cimentación", mallaCimentacion: "Malla completa o bastones en la cimentación", aceroCimentacion: "Acero de cimentación", espesorMuro: "Espesor de muros", losaMaciza: "Losa maciza en baños", espesorLosa: "Espesor de aligerado", losaDeTecho: "Losa en el techo"};

// Lo que hace falta preguntar por «C-Z» (consultas.js): parasoles leídos en la fachada y placas de la planta.
function fachadaYPlacas(ctx, e, items, niveles) {
  const lectura = {columnas: e.columnas, ejes: e.ejesNombrados}, placas = (e.columnas ?? []).filter((c) => c.clase === "placa").length;
  try { return {placas, parasoles: parasolesDelEdificio(items, lectura, e.escala, plantasDeArriba(ctx, items, lectura, niveles).plantasNiveles).length}; } catch { return {placas, parasoles: 0}; }
}

// Muros que la arquitectura dejó sin confinar: cuántas columnetas propondría la herramienta. Solo si son
// muchas frente a las dibujadas (unas pocas sueltas son decisión del arquitecto); 0 si no hay que avisar.
function columnetasPorProponer(ctx, e) {
  try {
    const {items} = planoArq(ctx), hay = [...(e.listaColumnetas ?? []), ...columnetasAgregadasDe(ctx)];
    const {tramos} = murosDelEdificio({columnas: e.columnas, items, k: e.escala, cerrarPuertas: false});
    const n = proponerColumnetas({tramos, columnas: e.columnas, columnetas: hay}).length;
    return n >= 4 && n > hay.length / 2 ? n : 0;
  } catch { return 0; }
}

// Antes de diseñar, el ingeniero confirma lo leído sobre su propio plano. Se pregunta una vez por
// lectura: si cambia (una corrección, otro plano), se vuelve a mostrar.
const CLAVE_LECTURA = "propuesta:lectura";
// soloDudas: en un pedido directo se pregunta solo si hay algo dudoso; una lectura limpia no interrumpe.
export function preguntaDeLectura(ctx, niveles, {vista = ctx.memoria?.construccion?.vista ?? null, soloDudas = false} = {}) {
  const e = leerEstructura(ctx, "", vista); // de nuevo: trae las correcciones
  let modelo;
  try {
    const {items} = planoArq(ctx);
    const {tramos} = murosDelEdificio({columnas: e.columnas, items, k: e.escala, cerrarPuertas: false});
    modelo = modeloDeLectura({estructura: e, muros: tramos, niveles, plantas: plantasDeArriba(ctx, items, e, niveles).plantasNiveles});
  } catch { return null; } // sin muros legibles la construcción sigue como antes
  const firma = firmaDeLectura(modelo);
  if (ctx.datosProyecto?.()?.lecturaConfirmada === firma || ctx.memoria.lecturaConfirmada === firma) return null;
  // Plano con capas de otro despacho: lo leído por su forma se confirma siempre.
  const capas = textoDeCapas(ctx.readPlan?.().papelesDeCapas);
  if (soloDudas && !modelo.dudas.length && !capas) return null;
  ctx.memoria.modeloLectura = modelo;
  try {
    ctx.borrarGeneracion?.(CLAVE_LECTURA);
    ctx.iniciarGeneracion?.(CLAVE_LECTURA);
    ctx.draw(marcasDeLectura(modelo), "Agente: lectura por confirmar", {unitsPerMeter: e.escala});
  } catch { /* sin visor: queda el texto */ } finally { ctx.cerrarGeneracion?.(CLAVE_LECTURA); }
  return {clave: "lectura", firma, pregunta: `${capas ? `Este plano no usa nombres de capa conocidos: leí ${capas}.\n` : ""}${textoDeLectura(modelo)}\n¿Está bien leído tu plano?`, corta: "Lectura",
    porque: "Lo marqué en verde sobre tu plano; un error aquí pasa a todas las láminas.", recomendado: "si",
    opciones: [{valor: "si", texto: "Sí, está bien leído"}, {valor: "no", texto: "No, hay algo por corregir"}]};
}

const borrarMarcasLectura = (ctx) => { try { ctx.borrarGeneracion?.(CLAVE_LECTURA); } catch { /* sin marcas */ } };
function confirmarLectura(ctx, firma) {
  ctx.memoria.lecturaConfirmada = firma;
  ctx.guardarDatosProyecto?.({lecturaConfirmada: firma});
  borrarMarcasLectura(ctx);
}

function registrarRespuesta(ctx, p, valor) {
  const k = ctx.memoria.construccion;
  if (p.clave === "lectura") {
    confirmarLectura(ctx, p.firma);
    k.pendiente = null;
    return;
  }
  if (p.dato) {
    // Niveles y suelo son datos del proyecto (los eligió el ingeniero con un botón).
    ctx.guardarDatosProyecto?.({[p.clave]: String(valor)});
    k.datos[p.clave] = valor;
  } else {
    k.respuestas[p.clave] = valor;
  }
  (ctx.memoria.decisionesSesion ??= []).push({clave: p.clave, valor, porque: null});
  k.pendiente = null;
}

async function iniciarConstruccion(args, ctx) {
  const e = leerEstructura(ctx, "", args.vista);
  if (!e.ejesNombrados) return {ok: false, error: "Para construir paso a paso necesito una planta con ejes con nombre (burbujas con rótulo)."};
  const {rasgos, propuesta} = await propuestaDelPlano(ctx);
  ctx.memoria.construccion = {etapa: 0, vista: args.vista ?? null, respuestas: {}, datos: {}, hechas: [], pendiente: null, consultas: null, rasgos, propuesta};
  return avanzarConstruccion(ctx);
}

// Decisiones que el agente toma solo (con respaldo) en una etapa: se informan, no se preguntan.
function decididoEnEtapa(propuesta, claves) {
  const d = propuesta?.decisiones ?? {};
  return claves.filter((c) => d[c] && !d[c].ingeniero && d[c].valor !== null && d[c].valor !== undefined).map((c) => {
    const v = typeof d[c].valor === "boolean" ? (d[c].valor ? "sí" : "no") : d[c].valor;
    return `${CORTAS[c] ?? c}: ${v} (${Math.round((d[c].confianza ?? 0) * 100)} % de confianza)`;
  });
}

async function avanzarConstruccion(ctx) {
  const k = ctx.memoria.construccion;
  const datos = ctx.datosProyecto?.() ?? {};
  const e = ctx.memoria.estructura;
  const informe = [];
  while (k.etapa < ETAPAS_CONSTRUCCION.length) {
    const etapa = ETAPAS_CONSTRUCCION[k.etapa];
    let pregunta = null;
    if (k.saltar && etapa.id !== "dibujo") { k.etapa++; continue; }
    if (etapa.id === "lectura") {
      if (!k.leida) {
        const tipos = new Set((e.columnas ?? []).map((c) => c.tipo)).size;
        const ejes = e.ejesNombrados ? Object.values(e.ejesNombrados).flat?.().length ?? 0 : 0;
        informe.push(`Leí "${e.titulo || e.vista}": ${e.columnas?.length ?? 0} columnas (${tipos} tipo(s))${e.columnetas?.length ? `, ${e.columnetas.length} columnetas` : ""}${ejes ? `, ${ejes} ejes` : ""}.`);
        k.leida = true;
      }
      const n = Number(datos.niveles) > 0 ? Number(datos.niveles) : null;
      if (!n && !("niveles" in k.datos)) {
        const leidos = Math.max(1, k.rasgos?.niveles ?? 1);
        pregunta = {clave: "niveles", dato: true, pregunta: `Leí ${leidos} nivel(es) en la arquitectura. ¿Cuántos niveles tiene el edificio?`,
          porque: "Define losas de entrepiso, techo y cargas.", recomendado: leidos,
          opciones: [...new Set([leidos, leidos + 1, Math.max(1, leidos - 1)])].map((v) => ({valor: v, texto: `${v} nivel(es)`}))};
      }
      if (!pregunta) pregunta = preguntaDeLectura(ctx, Number(k.datos.niveles ?? datos.niveles) || k.rasgos?.niveles || 1);
    } else if (etapa.id === "suelo") {
      // Categoría: la propone el uso de la arquitectura (aulas → colegio → A2); la confirma él.
      if (!String(datos.categoria ?? "").trim() && !("categoria" in k.datos)) {
        const textos = (() => { try { return planoArq(ctx).items.filter((it) => it.tipo === "texto" && it.texto).map((it) => it.texto); } catch { return []; } })();
        const sug = categoriaPorUso(textos);
        pregunta = {clave: "categoria", dato: true, pregunta: "¿Qué categoría tiene la edificación (E.030)?",
          porque: sug ? `Propongo ${sug.categoria}: ${sug.porque}.` : "Define el factor de uso U.", recomendado: sug?.categoria ?? null,
          opciones: [{valor: "A2", texto: "A2 esencial (colegio, salud)"}, {valor: "B", texto: "B importante"}, {valor: "C", texto: "C común (vivienda, oficina)"}]};
      }
      if (!pregunta && !String(datos.zona ?? "").trim() && !k.avisoZona) {
        informe.push("Falta la zona sísmica: escríbeme el distrito (por ejemplo \"distrito de Vinchos, Ayacucho\") y la saco de la E.030.");
        k.avisoZona = true;
      }
      if (!pregunta && !String(datos.suelo ?? "").trim() && !("suelo" in k.datos)) {
        pregunta = {clave: "suelo", dato: true, pregunta: "¿Qué perfil de suelo da el estudio de suelos (E.030)?",
          porque: "Con suelo blando (S3) el despacho prefiere platea; con suelo firme, zapatas en módulos grandes.", recomendado: null,
          opciones: [{valor: "S1", texto: "S1 roca o suelo rígido"}, {valor: "S2", texto: "S2 suelo intermedio"}, {valor: "S3", texto: "S3 suelo blando"}, {valor: "", texto: "Aún no hay EMS (uso el criterio del despacho)"}]};
      }
      // La presión admisible manda el tamaño de las zapatas: se pide ANTES de dibujar la cimentación (E.050
      // art. 17: la da el estudio de mecánica de suelos; el agente no la inventa). Sin EMS, 1.50 asumido y avisado.
      if (!pregunta && !(Number(datos.qadm) > 0) && !("qadm" in k.datos)) {
        const n = Number(k.datos.niveles ?? datos.niveles) || k.rasgos?.niveles || 1;
        pregunta = {clave: "qadm", dato: true, pregunta: "¿Qué presión admisible del suelo (q adm) da el estudio de suelos?",
          porque: `Define el tamaño de las zapatas${n >= 4 ? ` y, con ${n} niveles, si conviene platea` : ""}; la fija el EMS (E.050 art. 17).`, recomendado: null,
          opciones: [{valor: "1", texto: "1.00 kg/cm²"}, {valor: "1.5", texto: "1.50 kg/cm²"}, {valor: "2", texto: "2.00 kg/cm²"}, {valor: "3", texto: "3.00 kg/cm²"}, {valor: "", texto: "Aún no hay EMS (asumo 1.50 y lo aviso)"}]};
      }
    }
    // Consultas de la etapa (las calcula consultas.js con lo ya respondido: niveles y suelo).
    if (!pregunta && CLAVES_ETAPA[etapa.id]) {
      if (!k.consultas) {
        const {items} = planoArq(ctx);
        const ambientes = (() => { try { return ambientesDeLosa({lectura: {columnas: e.columnas, ejes: e.ejesNombrados}, items, k: e.escala}); } catch { return []; } })();
        const niveles = Number(k.datos.niveles ?? datos.niveles) || k.rasgos?.niveles || 1;
        k.consultas = consultasDelPlano({rasgos: {...k.rasgos, niveles}, propuesta: k.propuesta, ambientes, niveles, suelo: k.datos.suelo ?? datos.suelo, pendienteAnotada: pendienteAnotadaEn(items), fachada: fachadaYPlacas(ctx, e, items, niveles)});
        k.informesLosa = k.consultas.informes;
      }
      if (!k[`informado_${etapa.id}`]) {
        const dec = decididoEnEtapa(k.propuesta, CLAVES_ETAPA[etapa.id].filter((c) => !k.consultas.consultas.some((q) => q.clave === c)));
        if (dec.length) informe.push(`${etapa.titulo} — decidí con proyectos parecidos: ${dec.join("; ")}.`);
        if (etapa.id === "losas") informe.push(...(k.informesLosa ?? []));
        k[`informado_${etapa.id}`] = true;
      }
      const q = k.consultas.consultas.find((x) => CLAVES_ETAPA[etapa.id].includes(x.clave) && !(x.clave in k.respuestas));
      if (q) pregunta = {...q, opciones: q.opciones.map((o) => ({...o}))};
    }
    if (pregunta) {
      k.pendiente = {...pregunta, corta: CORTAS[pregunta.clave]};
      const rec = pregunta.opciones.find((o) => String(o.valor) === String(pregunta.recomendado));
      return {
        ok: true,
        mensaje: [`Paso ${k.etapa + 1}/${ETAPAS_CONSTRUCCION.length} · ${etapa.titulo}`, ...informe, pregunta.pregunta,
          rec ? `Recomiendo: ${rec.texto} — ${String(pregunta.porque ?? "").split(/(?<=\.)\s/)[0]}` : pregunta.porque].filter(Boolean).join("\n"),
        opciones: pregunta.opciones.map((o) => ({texto: o.texto, recomendada: rec === o, herramienta: "construir_estructura", args: {accion: "responder", clave: pregunta.clave, valor: String(o.valor)}})),
        etapa: etapa.id,
      };
    }
    if (etapa.id === "dibujo") {
      // Todo decidido: se dibuja con las respuestas (plano_estructuras no vuelve a preguntar).
      const plano = ESTRUCTURA_SKILLS.find((x) => x.name === "plano_estructuras");
      const r = await plano.run(k.vista ? {vista: k.vista} : {}, ctx);
      k.etapa = ETAPAS_CONSTRUCCION.length;
      const decidido = k.hechas.length ? [`Con tus decisiones: ${k.hechas.join("; ")}.`] : [];
      // Lo que se decidió sin preguntar (etapas sin dudas: con «siempre aligerado» la de losas
      // puede no tener pregunta) va ANTES del paso de dibujo: se decidió antes de dibujar.
      return r.ok === false ? r : {...r, mensaje: [...informe, `Paso ${ETAPAS_CONSTRUCCION.length}/${ETAPAS_CONSTRUCCION.length} · Dibujo`, ...decidido, r.resumen ?? r.mensaje].filter(Boolean).join("\n"), resumen: undefined,
        opciones: [...(r.columnetasFaltan ? [{texto: `Proponer columnetas (${r.columnetasFaltan})`, herramienta: "columnetas", args: {accion: "proponer"}}] : []), {texto: "Sacar el metrado", herramienta: "metrar_estructura", args: {}}, {texto: "Revisar las láminas", herramienta: "revisar_laminas", args: {}}]};
    }
    k.etapa++;
  }
  return {ok: true, mensaje: "La construcción ya terminó. Pide \"construye la estructura\" para empezar otra vez."};
}

// Paños macizos dibujados, por motivo, como los nombra el plano.
function textoMacizas(losas = []) {
  const t = {};
  for (const l of losas) for (const [m, n] of Object.entries(l.macizas ?? {})) t[m] = (t[m] ?? 0) + n;
  const partes = [t.baños && "maciza en baños", t.cisterna && "maciza en la cisterna o tanque", t.descanso && "descanso de escalera macizo", t.otro && "paños macizos"].filter(Boolean);
  return partes.length ? `, ${partes.join(", ")}` : "";
}

// Cede el control al navegador entre etapas largas: la pestaña responde, el aviso «Creando…» se pinta y
// Chrome no la da por colgada. (No entre las ediciones del dibujo: la vista se regeneraría dos veces.)
const respirar = () => new Promise((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0)));

// Plantas de los pisos de arriba (tabiquería y modelo de lectura): la vista de cada nivel con más columnas.
function plantasDeArriba(ctx, items, lectura, niveles) {
  const plantasNiveles = [], columnasSeguidas = new Set();
  if (niveles <= 1) return {plantasNiveles, columnasSeguidas, renombradas: []};
  const {rangos, renombradas} = nivelesDeVistas(ctx.readPlan().vistas, niveles);
  for (const vista of ctx.readPlan().vistas) {
    const r = rangos.get(vista);
    if (!r || r.hasta < 2 || r.desde > niveles) continue;
    try {
      const lv = lecturaConCambios(leerVista(items, vista, escalaPorBurbuja(vista.radio)), cambiosDe(ctx));
      // La misma columna, el mismo nombre en todos los pisos; un muro leído como columna, la de abajo.
      const seguidas = continuarColumnas(lectura.columnas, lv.columnas);
      seguidas.corregidas.forEach((eje) => columnasSeguidas.add(eje));
      const l = completarPlanta({columnas: seguidas.columnas, ejes: lv.ejes, titulo: vista.titulo, columnetas: lv.listaColumnetas}, lectura);
      for (let nivel = Math.max(2, r.desde); nivel <= Math.min(niveles, r.hasta); nivel++) {
        const previa = plantasNiveles.find((x) => x.nivel === nivel);
        if (!previa) plantasNiveles.push({nivel, titulo: vista.titulo, lectura: l, caja: vista.caja, k: escalaPorBurbuja(vista.radio)});
        else if (l.columnas.length > previa.lectura.columnas.length) Object.assign(previa, {titulo: vista.titulo, lectura: l, caja: vista.caja, k: escalaPorBurbuja(vista.radio)});
      }
    } catch { /* una vista ilegible no impide las láminas */ }
  }
  const tocadas = cambiosDe(ctx).filter((c) => c.elemento === "columna");
  const columnasCorregidas = corregirColumnasConPisos(lectura, plantasNiveles.map((p) => p.lectura), (eje) => tocadas.some((c) => (c.cruces ?? []).some((x) => mismoCruce(x, eje)) || !(c.cruces?.length)));
  return {plantasNiveles, columnasSeguidas, renombradas, columnasCorregidas};
}

// Piso que cubre cada planta. Una planta típica ("2° A 8° NIVEL") vale para cada piso que cubre. Si
// falta un piso y el de encima está repetido (módulo 5: «Primer», «Tercer» y «Tercer nivel»), la copia
// dibujada junto a la planta de abajo es la del piso que falta; se avisa.
export function nivelesDeVistas(vistas, niveles) {
  const rangos = new Map(), renombradas = [];
  for (const v of vistas) {
    const n = nivelDeTitulo(v.titulo), r = rangoDeNivelesDeTitulo(v.titulo) ?? (n ? {desde: n, hasta: n} : null);
    if (r) rangos.set(v, r);
  }
  const de = (n) => [...rangos].filter(([, r]) => r.desde === n && r.hasta === n).map(([v]) => v);
  const cubierto = (n) => [...rangos.values()].some((r) => r.desde <= n && r.hasta >= n);
  const dist = (a, b) => Math.hypot(a.caja.x0 - b.caja.x0, a.caja.y0 - b.caja.y0);
  for (let n = 2; n < niveles; n++) {
    const abajo = de(n - 1), repetidas = de(n + 1);
    if (cubierto(n) || !abajo.length || repetidas.length !== 2) continue;
    const [copia] = [...repetidas].sort((a, b) => Math.min(...abajo.map((x) => dist(a, x))) - Math.min(...abajo.map((x) => dist(b, x))));
    rangos.set(copia, {desde: n, hasta: n});
    renombradas.push({titulo: copia.titulo, nivel: n});
  }
  return {rangos, renombradas};
}

async function generarLaminas(args, ctx, {e, guardados, invalidos, quitadas, materiales = null}) {
  await respirar();
  const previo = [
    guardados.length ? `Guardé ${guardados.map((k) => ETIQUETA[k]).join(", ")} en Datos del proyecto.` : "",
    quitadas ? "Reemplacé las láminas anteriores." : "",
  ].filter(Boolean).join(" ");
  const rotuloAjeno = avisoRotulo(ctx.datosProyecto?.(), identidadDe(ctx));
  const extra = [...(rotuloAjeno ? [rotuloAjeno] : []), ...(ctx.memoria.avisoIdentidad ? [ctx.memoria.avisoIdentidad] : []), ...(ctx.avisoDetalles ? [ctx.avisoDetalles] : []), ...(ctx.memoria.avisoVista ? [ctx.memoria.avisoVista] : []), ...(ctx.memoria.avisoInventados ? [ctx.memoria.avisoInventados] : []), ...(invalidos.length ? [`No guardé (fuera de rango o mal escrito): ${invalidos.join("; ")}.`] : [])];
  {
    {
      if (!e.ejesNombrados) throw new Error("Para estructurar el plano necesito la planta de arquitectura con ejes con nombre (burbujas con rótulo, ej. 8, 10, Y´).");
      const {items} = planoArq(ctx);
      const moduloActual = numeroModulo(e.titulo) ?? numeroModulo(ctx.nombreDocumento?.()) ?? moduloUnico(items);
      const tituloActual = numeroModulo(e.titulo) || !moduloActual ? e.titulo : `MÓDULO ${moduloActual} - ${e.titulo || 'PLANTA'}`;
      const lectura = {columnas: e.columnas, ejes: e.ejesNombrados, titulo: tituloActual, columnetas: e.listaColumnetas ?? []};
      // Con la plantilla del despacho: láminas iguales al expediente de referencia.
      const plantilla = await ctx.loadTemplate?.().catch(() => null);
      if (plantilla) {
        const k = e.escala;
        // La propuesta del agente (niveles, losa de techo) aprendida de los proyectos estudiados;
        // los niveles que el ingeniero dio en Datos del proyecto mandan.
        const datos = ctx.datosProyecto?.() ?? {};
        const {rasgos, propuesta} = await propuestaDelPlano(ctx);
        const niveles = Number(datos.niveles) > 0 ? Number(datos.niveles) : rasgos.niveles;
        const cimDecision = propuesta.decisiones.cimentacion;
        const consultas = ctx.memoria.consultas;
        // Lo que el ingeniero corrigió en el chat (corregir_estructura) manda sobre el formulario y sobre lo
        // aprendido: antes solo se anotaba y las láminas volvían a salir igual.
        const elegido = {...(consultas?.elegido ?? {}), ...correccionesDeSesion(ctx.memoria.decisionesSesion)};
        // Lo consultado se dibuja con lo elegido o, sin respuesta, con la recomendación que se le
        // informa al ingeniero ("Usé: …"): el dibujo y el mensaje dicen lo mismo.
        const respondido = (clave) => clave in elegido;
        const decisionTecho = respondido("losaDeTecho") ? {losaTecho: elegido.losaDeTecho, aviso: consultas.respondidas ? null : undefined}
          : losaTechoParaGeneracion(niveles, propuesta.decisiones.losaDeTecho, niveles === rasgos.niveles);

        // Espesor de losa: el que eligió el ingeniero; si no, el cálculo por la luz, salvo corrección previa.
        const espLosa = respondido("espesorLosa") ? elegido.espesorLosa
          : /^lo corregiste/.test(propuesta.decisiones.espesorLosa?.regla ?? "") ? propuesta.decisiones.espesorLosa.valor : null;
        const losaTecho = decisionTecho.losaTecho;
        const geometriaAprendida = propuesta.geometriaAprendida ?? {};
        // Lo aprendido se dibuja si los casos coinciden (confianza ≥ 60 %), aunque quede para que el
        // ingeniero lo confirme; lo que él corrigió en otro plano parecido ya viene en la propuesta.
        // Zapatas recomendadas (no corregidas por el ingeniero): en automático, para que planoCimentacion
        // pase a platea si las zapatas se traslapan o cubren media planta.
        const recomendada = (cimDecision?.confianza ?? 0) >= 0.6 || datos.suelo ? cimentacionRecomendada(cimDecision, datos.suelo, {techoLiviano: esCubiertaLiviana(rasgos, niveles, losaTecho)}).valor : undefined;
        const cimentacionAprendida = recomendada === "zapatas" && !/^lo corregiste/.test(cimDecision?.regla ?? "") ? undefined : recomendada;
        // Zapatas sin que el ingeniero las pidiera: si no caben, platea (lo que promete la consulta).
        const pedida = Boolean(correccionesDeSesion(ctx.memoria.decisionesSesion).cimentacion || consultas?.dadas?.includes("cimentacion"));
        const cimentacionElegida = !respondido("cimentacion") ? undefined
          : elegido.cimentacion === "zapatas" && !pedida ? "zapatas_si_caben" : elegido.cimentacion;
        // Plantas de los niveles de arriba (tabiquería por nivel): la vista de cada nivel con más columnas.
        const {plantasNiveles, columnasSeguidas, renombradas, columnasCorregidas = []} = plantasDeArriba(ctx, items, lectura, niveles);
        for (const x of renombradas) extra.push(`Hay dos plantas tituladas «${x.titulo}» y ninguna del ${x.nivel}° nivel: tomé como ${x.nivel}° nivel la que está junto a la planta de abajo. Confírmalo.`);
        if (columnasCorregidas.length) extra.push(`Columnas mal leídas en la planta base y corregidas con la planta de arriba, donde miden igual que otras del edificio: ${columnasCorregidas.map((c) => `${c.eje} (${c.antes} → ${c.ahora})`).join(", ")}. Confírmalo.`);
        if (columnasSeguidas.size) extra.push(`En ${[...columnasSeguidas].join(", ")} los pisos de arriba muestran un muro de menos de 0.15 m sobre la columna: seguí con la columna de la planta base. Confírmalo.`);
        // Azotea (ilo 01–04, 08): parapetos y caseta sobre el último piso, como el "3° nivel" del ingeniero.
        let plantaAzotea = null;
        if (niveles > 1) {
          for (const vista of ctx.readPlan().vistas) {
            const rotulo = textoPlano(String(vista.titulo ?? "")), c = vista.caja, dentro = (p) => p && p.x > c.x0 && p.x < c.x1 && p.y > c.y0 && p.y < c.y1;
            const azotea = /AZOTEA/i.test(rotulo) || /TECHO/i.test(rotulo) && items.some((t) => t.tipo === "texto" && /^\W*AZOTEA\b/i.test(textoPlano(String(t.texto ?? ""))) && dentro(t.centro)); // «TECHO» que rotula AZOTEA dentro (ILO 5)
            if (!azotea && !/TECHO/i.test(rotulo)) continue; // «PLANO DE TECHO» solo si dibuja columnetas de parapeto (ILO 2)
            try {
              const lv = leerVista(items, vista, escalaPorBurbuja(vista.radio));
              const l = {columnas: lv.columnas, ejes: lv.ejes, titulo: vista.titulo, columnetas: lv.listaColumnetas};
              if (!azotea && lv.listaColumnetas.length < 12) continue;
              const peso = (x) => x.columnas.length * 10 + (x.columnetas?.length ?? 0);
              if (!plantaAzotea || peso(l) > peso(plantaAzotea.lectura)) plantaAzotea = {titulo: vista.titulo, lectura: l, caja: vista.caja, k: escalaPorBurbuja(vista.radio)};
            } catch { /* una vista ilegible no impide las láminas */ }
          }
        }
        // Sótano y semisótano (lectura/nivelesBajoTierra.js): sus plantas, cota y perímetro, para el muro de
        // sótano, su detalle y su metrado. Sin plantas bajo tierra la lista queda vacía y nada cambia.
        const sotanos = nivelesBajoTierra({items, vistas: ctx.readPlan().vistas, leer: (v) => lecturaConCambios(leerVista(items, v, escalaPorBurbuja(v.radio)), cambiosDe(ctx)), k: (v) => escalaPorBurbuja(v.radio)})
          // La cisterna rotulada en la planta del sótano (con su contorno, en metros de esa planta): su losa de fondo.
          .map(({lectura: l, k: kS, caja, ...s}) => ({...s, lectura: l, k: kS, caja, perimetro: perimetroBajoTierra(l),
            cisternas: cisternasEnPlanta(items, caja, kS).filter((c) => c.contorno).map((c) => ({rotulo: c.rotulo, contorno: c.contorno}))}));
        // Pasillo en volado: las barandas del 2° nivel pasan más allá de las columnas.
        const planta2 = plantasNiveles.find((x) => x.nivel === 2);
        const volados = planta2 ? voladosDesdePlanta({lectura: planta2.lectura, items, k: planta2.k, caja: planta2.caja}) : [];
        await respirar();
        const r = await laminasConPlantillaPorTramos({lectura, items, todo: planoArq(ctx).todo, caja: e.caja, k, config: plantilla.config, cimentacion: args.cimentacion ?? cimentacionElegida ?? cimentacionAprendida, datos, estructura: {
          formatoReferencia: formatoDeReferencia(ctx.referenciaActual?.()?.referencia),
          // Pedidos del cliente aceptados ("sin columnas en el aligerado"…): se aplican y se anotan.
          preferencias: preferenciasDe(ctx),
          cambios: cambiosDe(ctx),
          ...(techoPorConfirmar(niveles, decisionTecho, ctx.memoria.decisionesSesion) ? {supuestos: [`Techo con ${losaTecho ? "losa" : "cubierta liviana"}: confirmar si lleva losa o cubierta liviana.`]} : {}),
          niveles, losaTecho, espesorLosa: espLosa, textosOcultos: ctx.readPlan().textosOcultos, plantasNiveles, plantaAzotea, volados,
          ...(sotanos.length ? {sotanos, ...(elegido.losaSotanos ? {losaSotanos: elegido.losaSotanos} : {})} : {}),
          ...(elegido.parasoles === false ? {parasoles: false} : {}), ...(elegido.bordePlaca === "bordes" ? {bordePlaca: "bordes"} : {}),
          ...(respondido("techoDosAguas") ? {techoDosAguas: elegido.techoDosAguas} : {}),
          // Biblioteca de pórticos del despacho (opcional): si el contexto la trae, los pórticos se
          // adaptan del más parecido que dibujó el ingeniero (planos/porticoBiblioteca.js).
          ...(ctx.bibliotecaPorticos ? {bibliotecaPorticos: ctx.bibliotecaPorticos} : {}),
          // Biblioteca de detalles (cortes de cimiento, escalera, cuadros), también opcional.
          ...(ctx.bibliotecaDetalles ? {bibliotecaDetalles: ctx.bibliotecaDetalles} : {}),
          // Detalles estándar del despacho (estribos, empalmes, nudo, isométrico…): llenan la lámina.
          ...(ctx.detallesEstandar?.length ? {detallesEstandar: ctx.detallesEstandar} : {}),
          // Armado de columnas verificado en Análisis Estructural (aplicar_diseno).
          ...(ctx.memoria.disenoColumnas ? {disenoColumnas: ctx.memoria.disenoColumnas} : {}),
          // Reacciones de servicio por apoyo (CM, CV, sismo) del análisis: dimensionan las zapatas.
          ...(ctx.memoria.reaccionesColumnas?.length ? {reaccionesColumnas: ctx.memoria.reaccionesColumnas} : {}),
          ...(ctx.memoria.vigasAnalisis?.length ? {vigasAnalisis: ctx.memoria.vigasAnalisis} : {}),
          // T, cortante basal y deriva del análisis (E.030-2026 art. 9.2), para las notas técnicas.
          ...(ctx.memoria.resultadosSismicos ? {resultadosSismicos: ctx.memoria.resultadosSismicos} : {}),
          // Cortante de columnas por piso: el resto de estribos se abre solo donde el análisis lo permite.
          ...(ctx.memoria.cortantesColumnas ? {cortantesColumnas: ctx.memoria.cortantesColumnas} : {}),
          ...(ctx.memoria.revisionAnalisis?.irregularidades?.length ? {irregularidades: {lista: ctx.memoria.revisionAnalisis.irregularidades, Ia: ctx.memoria.revisionAnalisis.Ia, Ip: ctx.memoria.revisionAnalisis.Ip}} : {}),
          // Muros de la cimentación con el criterio aprendido del cliente, si ya le gana a la regla.
          ...(decidirMuroDeContexto(ctx) ? {decidirMuro: decidirMuroDeContexto(ctx)} : {}),
          // Estilo aprendido de los planos terminados del cliente (qué dibuja en cada planta y en qué capa).
          ...(ctx.memoria.estiloDespacho ? {estiloDespacho: ctx.memoria.estiloDespacho} : {}),
          losaMaciza: "losaMaciza" in elegido ? elegido.losaMaciza : undefined, todaMaciza: elegido.todaMaciza === true,
          cimientoCorrido: elegido.cimientoCorrido,
          // Los paños que nombró la pregunta: si el ingeniero dijo que sí, esos van macizos.
          panosMacizos: elegido.losaMaciza === true ? consultas?.consultas?.find((c) => c.clave === "losaMaciza")?.ejes ?? null : null,
          mallaCimentacion: "mallaCimentacion" in elegido ? elegido.mallaCimentacion
            : typeof propuesta.decisiones.mallaCimentacion?.valor === "boolean" ? propuesta.decisiones.mallaCimentacion.valor : false,
          // Acero de la cimentación: el corregido en el chat; si no, el aprendido de este mismo plano o
          // de una regla (sin confirmación pendiente); si no, el del despacho.
          aceroCimentacion: elegido.aceroCimentacion
            ?? (propuesta.decisiones.aceroCimentacion?.ingeniero ? null : aceroComoOpcion(propuesta.decisiones.aceroCimentacion?.valor)) ?? undefined,
          // Espesor de los muros que fijó el ingeniero (cortes del cimiento corrido, metrado y nota).
          espesorMuro: Number(elegido.espesorMuro) > 0 ? Number(elegido.espesorMuro)
            : !propuesta.decisiones.espesorMuro?.ingeniero && Number(propuesta.decisiones.espesorMuro?.valor) > 0 ? Number(propuesta.decisiones.espesorMuro.valor) : undefined,
          // Columnetas que agregó el ingeniero (skills/columnetas.js).
          columnetasAgregadas: columnetasAgregadasDe(ctx),
          // Diseño E.070 de columnetas y soleras, si el ingeniero pidió aplicarlo (verificar_albanileria).
          ...(ctx.memoria.aplicarDisenoAlbanileria && ctx.memoria.disenoAlbanileria?.length ? {disenoConfinamientos: ctx.memoria.disenoAlbanileria} : {}),
          casoSeleccionado: geometriaAprendida.casoSeleccionado ?? null,
          casoAprendido: geometriaAprendida.casoAprendido ?? null,
          geometriaAdaptada: false,
          patronGeometrico: null,
          motivoLimite: geometriaAprendida.motivoLimite ?? null,
          confianzaGeometria: geometriaAprendida.confianzaGeometria ?? 0,
          geometriaActual: geometriaAprendida.geometriaActual ?? null,
          gruposVerificados: geometriaAprendida.gruposVerificados ?? [],
          gruposNoVerificados: geometriaAprendida.gruposNoVerificados ?? ["ejes", "columnas", "murosVanos", "losas"],
          avisosRevision: [...(geometriaAprendida.avisosRevision ?? []), ...(decisionTecho.aviso ? [decisionTecho.aviso] : [])],
          sugeridos: {hz: propuesta.decisiones.hz?.valor, df: propuesta.decisiones.df?.valor, fuentes: [...new Set([...(propuesta.decisiones.hz?.fuentes ?? []), ...(propuesta.decisiones.df?.fuentes ?? [])].map(nombreVisible))]}
        }}, respirar);
        // El modelo de lo dibujado queda para el metrado (metrar_estructura), con los materiales que rigieron.
        if (materiales && r.modelo) r.modelo.materiales = materiales;
        ctx.memoria.modeloEstructural = r.modelo;
        ctx.memoria.figurasMemoria = r.figuras ?? {};
        // Lo que el diseño todavía no toma de los materiales del proyecto se avisa (no se da por hecho).
        if (materiales) extra.push(...avisosDeIntegracion(materiales));
        ctx.memoria.paqueteLaminas = {cantidad: r.laminas.length, codigos: r.laminas.map((l) => l.codigo), formato: r.formato, pendientes: r.avisos.filter((a) => /pendiente|provisional/.test(a)), origen: r.usarPlantilla === false ? 'composición desde el plano actual' : 'plantilla de referencia explícita'};
        ctx.memoria.paqueteLaminas.secciones = (r.secciones ?? []).map(({titulo, tipo, lamina, entidades}) => ({titulo, tipo, lamina, entidades}));
        ctx.memoria.seccionesDibujo = (r.secciones ?? []).filter((x) => x.caja).map((x) => ({titulo: x.titulo ?? NOMBRE_CUADRO[x.tipo] ?? x.tipo, lamina: x.lamina, escala: (x.escala ?? 1) * k,
          origen: {x: x.origen.x * k, y: x.origen.y * k}, caja: {x0: x.caja.x0 * k, y0: x.caja.y0 * k, x1: x.caja.x1 * k, y1: x.caja.y1 * k}}));
        ctx.memoria.porticosLocales = r.porticosLocales ?? [];
        ctx.memoria.detallesLocales = r.detallesLocales ?? [];
        // Para aprender de las correcciones del ingeniero en la cimentación (aprendizajeCliente.js).
        ctx.memoria.candidatosMuro = r.candidatosMuro ?? [];
        // Ubicación de cada planta dibujada, en unidades del dibujo (metros × k).
        ctx.memoria.ubicacionesPlanos = (r.ubicaciones ?? []).map((u) => ({...u, k, caja: u.caja && {x0: u.caja.x0 * k, y0: u.caja.y0 * k, x1: u.caja.x1 * k, y1: u.caja.y1 * k}}));
        await respirar();
        if (r.usarPlantilla !== false) ctx.insertTemplate(plantilla.db, {x: r.desplazamiento.x * k, y: r.desplazamiento.y * k}, k, null, r.textosPlantilla, r.excluirPlantilla);
        // Hojas extra de pórticos: copia de la lámina de pórticos de la plantilla.
        if (r.usarPlantilla !== false) for (const c of r.copias ?? []) ctx.insertTemplate(plantilla.db, {x: c.desplazamiento.x * k, y: c.desplazamiento.y * k}, k, c.marco, r.textosPlantilla, c.excluir);
        const z = r.zona;
        const lista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}` : xs[0] ?? "");
        // Un mismo texto dos veces en el mismo punto (p. ej. la burbuja de un eje que comparten dos
        // bloques) se ve como un encimado: se dibuja una sola vez.
        const vistos = new Set();
        r.primitivas = r.primitivas.filter((p) => {
          if (p.type !== "text") return true;
          const [x, y] = Array.isArray(p.at) ? p.at : [p.at?.x, p.at?.y];
          if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
          const clave = `${p.layer}|${p.value}|${Math.round(x * 100)}|${Math.round(y * 100)}|${Math.round(p.h * 1000)}`;
          if (vistos.has(clave)) return false;
          vistos.add(clave);
          return true;
        });
        // Ningún texto tachado por una línea: se corre a un sitio libre o se interrumpe la línea bajo él.
        r.primitivas = destacharTextos(r.primitivas).primitivas;
        ctx.draw(r.primitivas, `Agente: láminas ${lista(r.laminas.map((l) => l.codigo))} de estructuras`, {unitsPerMeter: k, zoom: {x0: z.x0 * k, y0: z.y0 * k, x1: z.x1 * k, y1: z.y1 * k}});
        // Control de calidad antes de entregar: ningún texto encima de otro. Primero se REUBICAN
        // los rótulos de elementos al hueco libre más cercano (lámina ordenada, no solo con la letra
        // achicada); lo que no se pueda mover, recién ahí, se achica.
        // Las láminas recién dibujadas todavía no tienen la marca (se pone al cerrar la generación).
        const textosAgente = () => [...(ctx.entidadesDelAgente?.() ?? []), ...(ctx.entidadesNuevas?.() ?? [])].filter((x) => /^(M?TEXT)$/i.test(String(x.dxfTypeName)));
        if (textosEncimados(textosAgente()) && ctx.moverEntidades) {
          const {moves} = planearSeparacion([...(ctx.entidadesDelAgente?.() ?? []), ...(ctx.entidadesNuevas?.() ?? [])]);
          if (moves.length) ctx.moverEntidades("Agente: ordenar los rótulos de la lámina", moves.map((m) => ({id: m.entidad.objectId, dx: m.dx, dy: m.dy})));
        }
        if (textosEncimados(textosAgente()) && ctx.modificar) {
          ctx.modificar("Agente: separar textos encimados", textosAgente().map((x) => x.objectId), (abiertas) => desencimarTextos(abiertas).achicados);
          const quedan = textosEncimados(textosAgente());
          if (quedan) extra.push(`Quedan ${quedan} pares de textos muy juntos; revísalos o pídeme "ordena la lámina".`);
        }
        for (const x of ctx.memoria.estructura?.ejesRepetidos ?? []) extra.push(`La arquitectura repite el nombre del eje ${x.nombre} en ejes distintos: ${x.nuevos.length > 1 ? "a los otros" : "al otro"} lo llamé ${x.nuevos.join(", ")}. Corrige el nombre en la arquitectura o dímelo.`);
        const s = r.resumen;
        // Lo que dice el agente lo dice el plano: cada dato del mensaje se busca en los textos
        // dibujados; lo que no aparece se informa como diferencia, no se afirma.
        const coherencia = verificarCoherencia(s, textosAgente().map((x) => x.contents ?? x.textString ?? ""),
          {losaMaciza: typeof elegido.losaMaciza === "boolean" ? elegido.losaMaciza : undefined});
        // Estructura liviana: no se dibuja ni se afirma cimentación de columnas ni alturas de pórtico, así que no faltan.
        if (s.estructuraLiviana) coherencia.faltan = coherencia.faltan.filter((t) => !/^(cimentación con|Hz =|Df =|cumbrera|alero|techo \+)/i.test(t));
        if (coherencia.faltan.length) extra.push(`Revisé las láminas contra este mensaje y NO encontré dibujado: ${coherencia.faltan.join("; ")}. Tómalo como pendiente de corregir.`);
        // Revisión como la haría el ingeniero: los 15 puntos de la norma sobre lo dibujado (revisorNorma.js).
        const revisionNorma = revisarContraNorma(textosAgente().map((x) => x.contents ?? x.textString ?? ""),
          {encimados: textosEncimados(textosAgente()), datos: ctx.datosProyecto?.() ?? {},
            dibujado: {bastones: (r.modelo?.plantas ?? []).flatMap((x) => x.losa?.panos ?? []).filter((q) => q.armado?.superior?.some((b) => b.largo > 0)).length}});
        ctx.memoria.revisionNorma = revisionNorma;
        // Hasta dónde se puede usar: qué está calculado, qué es supuesto y qué no cumple.
        const auditoria = (() => { try { return auditarMetrado(filasDeMetrado(metradoEstructuras(r.modelo).partidas)); } catch { return null; } })();
        const uso = estadoDeUso({auditoria, modelo: r.modelo, datos: ctx.datosProyecto?.() ?? {}, coherencia, encimados: textosEncimados(textosAgente()), fueraDeLamina: r.fueraDeLamina ?? [], revision: ctx.memoria.revisionAnalisis ?? null, dudas: dudasDeLectura(ctx.memoria.estructura, {conAnalisis: ctx.conAnalisis ?? true}), conAnalisis: ctx.conAnalisis ?? true});
        ctx.memoria.estadoDeUso = uso;
        // Resumen para el ingeniero (lo que lee en el chat): lo esencial en pocas líneas. El
        // mensaje largo sigue para el modelo de IA y el detalle técnico.
        const m = r.modelo;
        const losaTxt = !m.losa || !s.aligerado || (m.niveles <= 1 && m.losaTecho === false) ? "techo de cobertura liviana (sin losa)"
          : `losa aligerada e=${s.aligerado.espesor.toFixed(2)} m${textoMacizas(s.losas)}${m.vigas.some((v) => v.tipo === "V VARIABLE") ? ", pasillo en volado" : ""}`;
        const notasColocadas = (r.secciones ?? []).filter((s) => s.tipo === 'notas');
        const cuadrosColocados = (r.secciones ?? []).filter((s) => s.tipo === 'cuadroColumnas');
        const justificado = resumenRegistro(registroDe(ctx));
        const resumenCorto = [
          textoEstadoDeUso(uso),
          `Listo: láminas ${lista(r.laminas.map((l) => l.codigo))} de ${r.proyecto}${s.niveles > 1 ? ` (${s.niveles} niveles)` : ""}.`,
          ...(s.estructuraLiviana ? [`• ${textoLiviana(s, r.modelo)}`] : [
          `• Cimentación: ${s.cimentacion} (Hz ${textoHz(s)} m, Df ${s.df.toFixed(2)} m) · ${losaTxt}${m.escalera ? ` · escalera de ${m.escalera.contrapasos} contrapasos` : ""}.`,
          `• ${s.columnas.length} tipos de columna, ${s.porticos.length} pórticos${Object.values(s.porticosSimilares ?? {}).some((x) => x.length) ? " (los iguales, una vez)" : ""}${(m.planos ?? []).some((t) => /TABIQUER/.test(t)) ? ", tabiquería por nivel" : ""}.`]),
          ...(notasColocadas.length ? [`• Especificaciones y resumen de parámetros sísmicos: ${[...new Set(notasColocadas.map((s) => s.lamina))].join(', ')}. Estos parámetros no constituyen un análisis sísmico.`] : []),
          ...(cuadrosColocados.length ? [`• Cuadro de columnas: ${[...new Set(cuadrosColocados.map((s) => s.lamina))].join(', ')}.`] : []),
          ...(materiales?.corregidos?.length ? [`• Materiales que fijaste: ${textoMateriales(materiales)}.`] : []),
          `• Contra la norma (15 puntos de revisión): ${revisionNorma.puntaje} %${revisionNorma.faltan.length ? `; falta: ${revisionNorma.faltan.map((x) => x.falta || x.titulo).join("; ")}` : ""}.`,
          // Cada decisión con su norma y su fuente (criterios/justificacion.js): pregúntame "¿por qué…?".
          `• Fundamento: ${justificado.texto} Pregúntame "¿por qué…?" por cualquiera.`,
          ...(preferenciasDe(ctx).length ? [`• A pedido tuyo: ${preferenciasDe(ctx).map((x) => x.opcionTexto.toLowerCase()).join("; ")} (anotado en las notas).`] : []),
          ...(s.estructuraLiviana ? [PREGUNTA_LIVIANA] : []),
        ].join("\n");
        return {
          ok: true,
          mensaje: `${previo ? `${previo} ` : ""}Generé las láminas ${lista(r.laminas.map((l) => `${l.codigo} (${l.plano.toLowerCase()})`))} de ${r.proyecto} debajo de la arquitectura, ${r.usarPlantilla === false ? 'con composición adaptada al contenido del plano actual' : 'con la plantilla de referencia indicada'}: ` +
            (s.estructuraLiviana ? textoLiviana(s, r.modelo).replace(/\.$/, "") : `cimentación con ${s.cimentacion} (Hz = ${textoHz(s)} m, Df = ${s.df.toFixed(2)} m), cimiento corrido ${s.anchoCimiento.toFixed(2)} m en ${s.cimientoCorrido} tramos, ${(s.losas ?? []).length ? s.losas.map((l) => `${l.titulo.replace(/^PLANO DE /, "").toLowerCase()} e=${l.espesor.toFixed(2)} m (${l.viguetas} viguetas)`).join(", ") : "techo de cobertura liviana (sin losa)"}, ` +
            `${s.niveles > 1 ? `${s.niveles} niveles (entrepiso${s.entrepisos.length > 1 ? "s" : ""} NPT +${s.entrepisos.map((z) => z.toFixed(2)).join(", +")}${s.losaTecho ? "" : "; el último nivel solo con cobertura"}), ` : ""}` +
            `pórticos de los ejes ${s.porticos.join(", ")} (${s.techo ? `techo a dos aguas PTE ${Math.round(s.techo.pendiente * 100)}%, alero +${s.altura.toFixed(2)}, cumbrera +${s.techo.cumbrera.toFixed(2)}` : `techo +${s.altura.toFixed(2)}`}) y cuadro de columnas ${s.columnas.map((c) => `${c.tipo} ${c.refuerzo}`).join(", ")}`) +
            `${s.sismo?.Z !== undefined || s.sismo?.U !== undefined ? `; parámetros sísmicos ${[s.sismo.Z !== undefined && `Z=${s.sismo.Z}`, s.sismo.U !== undefined && `U=${s.sismo.U}`, s.sismo.S !== undefined && `S=${s.sismo.S}`, s.sismo.Tp !== undefined && `Tp=${s.sismo.Tp}`].filter(Boolean).join(", ")}` : ""}.${s.estructuraLiviana ? ` ${PREGUNTA_LIVIANA}` : ""}`,
          resumen: resumenCorto,
          laminas: r.laminas.map((l) => l.codigo),
          coherencia,
          revisionNorma,
          estadoDeUso: uso,
          fueraDeLamina: r.fueraDeLamina ?? [],
          avisos: [...extra, ...r.avisos],
          // Sin panel que preguntara: lo que el ingeniero debe confirmar, con la recomendación usada.
          ...(consultas && !consultas.respondidas && (consultas.consultas.length || consultas.informes.length)
            ? {paraElIngeniero: textoConsultas(consultas)} : {}),
          ...(consultas?.respondidas ? {decidido: consultas.consultas.map((c) => `${c.pregunta} → ${c.opciones.find((o) => o.valor === elegido[c.clave])?.texto ?? elegido[c.clave]}`)} : {}),
        };
      }
      const r = laminaEstructuras({lectura: {columnas: e.columnas, ejes: e.ejesNombrados}, items, todo: planoArq(ctx).todo, caja: e.caja, k: e.escala, titulo: e.titulo}, {cimentacion: args.cimentacion});
      const {x0, y0, x1, y1} = r.lamina, k = e.escala;
      r.primitivas = destacharTextos(r.primitivas).primitivas;
      ctx.draw(r.primitivas, `Agente: lámina ${r.lamina.nombre} de estructuras`, {unitsPerMeter: k, zoom: {x0: x0 * k, y0: y0 * k, x1: x1 * k, y1: y1 * k}});
      const c = r.cimentacion, a = r.aligerado;
      const cim = [
        c.tipo === "platea" ? "platea" : `${c.zapatas.length} zapatas`,
        c.cimientos ? `${c.cimientos} ${c.cimientos === 1 ? "tramo" : "tramos"} de cimiento corrido bajo muros` : "",
        c.vigas ? `${c.vigas} ${c.vigas === 1 ? "viga" : "vigas"} de cimentación` : "",
      ].filter(Boolean).join(", ");
      return {
        ok: true,
        mensaje: `${previo ? `${previo} ` : ""}Generé la lámina ${r.lamina.nombre} de estructuras debajo de la arquitectura (${e.vista}${r.lamina.escala ? `, esc. ${r.lamina.escala}` : ""}): ` +
          `cimentación con ${cim}; aligerado e=${a.espesor.toFixed(2)} m con ${a.viguetas} viguetas y ${a.vigas} vigas (${a.tiposViga.map((t) => `${t.tipo} ${t.medida}`).join(", ")}); ` +
          `cuadro de columnas ${r.cuadroColumnas.map((col) => `${col.tipo} ${col.refuerzo}`).join(", ")}.`,
        lamina: r.lamina.nombre,
        avisos: [...extra, ...r.avisos],
      };
    }
  }
}
