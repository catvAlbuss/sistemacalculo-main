// memoria_calculo: último paso de la secuencia planos → metrado → memoria. Sale del mismo modelo que las láminas y
// el metrado; si algo no coincide no se descarga. Por ahora solo para el usuario root: el servidor lo autoriza y da
// el folio; a los demás se les dice que estará disponible pronto. Sin IA.

import {ESTRUCTURA_SKILLS} from "./estructuraPlano.js";
import {memoriaCalculo, firmaModelo} from "../../memoria/memoriaCalculo.js";

export const PRONTO = "La memoria de cálculo estará disponible pronto. Mientras tanto puedes usar las láminas y el metrado.";
const token = () => (typeof document !== "undefined" ? document.querySelector('meta[name="csrf-token"]')?.content ?? "" : "");
const RUTA = "/software/etabs/agente/memoria-calculo";

/** ¿La puede usar este usuario? Lo decide el servidor; sin respuesta, no. */
async function permitido(ctx) {
  if (typeof ctx.permisos?.memoriaCalculo === "boolean") return ctx.permisos.memoriaCalculo;
  try {
    const r = await fetch("/software/etabs/agente/llm/estado", {headers: {Accept: "application/json"}, credentials: "same-origin"});
    return r.ok && Boolean((await r.json()).memoria_calculo);
  } catch { return false; }
}
async function autorizar(datos) {
  const r = await fetch(RUTA, {method: "POST", credentials: "same-origin", body: JSON.stringify(datos),
    headers: {"Content-Type": "application/json", Accept: "application/json", "X-CSRF-TOKEN": token(), "X-Requested-With": "XMLHttpRequest"}});
  if (r.status === 401 || r.status === 403) return {permitido: false};
  if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
  return {permitido: true, ...(await r.json())};
}
const pronto = () => ({ok: true, sinCambios: true, proximamente: true, mensaje: PRONTO});
const lineas = (xs, n = 6) => xs.slice(0, n).map((x) => `• ${x}`).join("\n") + (xs.length > n ? `\n• y ${xs.length - n} más` : "");

export const MEMORIA_SKILLS = [{
  name: "memoria_calculo",
  description: "Genera la memoria de cálculo de estructuras en Word después del metrado, con las mismas secciones y acero de las láminas. Si el usuario todavía no la tiene habilitada, dile que estará disponible pronto. No afirmes que la generaste sin el resultado de esta herramienta.",
  parameters: {type: "object", properties: {}},
  async run(args, ctx) {
    if (!await permitido(ctx)) return pronto();
    const usar = (n) => ESTRUCTURA_SKILLS.find((s) => s.name === n);
    const hechos = [];
    if (!ctx.memoria.modeloEstructural) {
      const r = await usar("plano_estructuras").run({}, ctx);
      if (!ctx.memoria.modeloEstructural) return {ok: false, error: r.error ?? "Primero necesito generar las láminas de estructuras."};
      hechos.push("generé las láminas");
    }
    const firma = firmaModelo(ctx.memoria.modeloEstructural);
    // Sin metrado, o con uno de otra versión de las láminas: se saca de nuevo.
    if (ctx.memoria.metrado?.firma !== firma) {
      const r = await usar("metrar_estructura").run({}, ctx);
      if (r.ok === false) return r;
      hechos.push("saqué el metrado");
    }
    const textos = (ctx.entidadesDelAgente?.() ?? []).filter((e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName))).map((e) => String(e.contents ?? e.textString ?? ""));
    const datos = ctx.datosProyecto?.() ?? {}, figuras = ctx.memoria.figurasMemoria ?? {};
    const m = memoriaCalculo({modelo: ctx.memoria.modeloEstructural, metrado: ctx.memoria.metrado, datos, figuras, textos,
      analisis: ctx.memoria.revisionAnalisis ? {revision: ctx.memoria.revisionAnalisis} : null, uso: ctx.memoria.estadoDeUso ?? null});
    const {diferencias} = m.concordancia;
    if (diferencias.length) {
      return {ok: true, sinCambios: true, coincide: false, diferencias,
        mensaje: `No descargué la memoria de cálculo: los planos y el metrado no coinciden en ${diferencias.length} punto(s).\n${lineas(diferencias)}\nSi cambiaste algo a mano en la lámina, dímelo por el chat para rediseñarlo; si no, vuelvo a generar las láminas.`,
        opciones: [{texto: "Volver a generar las láminas", herramienta: "plano_estructuras", args: {}, recomendada: true}, {texto: "Volver a sacar el metrado", herramienta: "metrar_estructura", args: {}}]};
    }
    let folio;
    try {
      const a = await (ctx.autorizarMemoria ?? autorizar)({firma, proyecto: String(m.proyecto).slice(0, 150), no_cumple: m.resumen.noCumple.length, pendientes: m.resumen.pendientes.length});
      if (!a.permitido) return pronto();
      folio = a.folio;
    } catch (e) { return {ok: false, error: `No pude registrar la memoria de cálculo: ${e?.message ?? e}. Inténtalo otra vez.`}; }
    const nombre = `MEMORIA_CALCULO_${String(m.proyecto).replace(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]+/g, "_").slice(0, 40)}.docx`;
    const descargar = ctx.descargarMemoria ?? (await import("../../memoria/memoriaWord.js")).descargarMemoria;
    await descargar(m, nombre, {figuras, folio});
    ctx.memoria.memoriaCalculo = {firma, folio, nombre, resumen: m.resumen};
    const {noCumple, supuestos, pendientes} = m.resumen;
    return {ok: true, sinCambios: true, coincide: true, folio, mensaje: `${hechos.length ? `Antes ${hechos.join(" y ")}. ` : ""}Descargué ${nombre} (folio ${folio}). Las secciones y el acero son los de las láminas y el metrado.` +
      (noCumple.length ? `\nNo cumple:\n${lineas(noCumple)}` : "\nTodo lo que verifiqué cumple.") +
      (supuestos.length ? `\nSupuestos por confirmar:\n${lineas(supuestos)}` : "") + (pendientes.length ? `\nFalta calcular:\n${lineas(pendientes)}` : "") + "\nLa revisa y firma el ingeniero responsable."};
  },
}];
