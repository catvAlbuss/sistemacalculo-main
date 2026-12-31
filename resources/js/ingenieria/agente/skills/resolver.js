// «Soluciona las advertencias»: resuelve lo que la norma resuelve de una sola forma, vuelve a dibujar y a evaluar, y
// dice qué quedó resuelto de verdad. Lo que admite dos caminos lo pregunta con botones; lo que depende de un dato del
// proyecto lo pide por su nombre. Si el arreglo empeora algo, lo deshace.
import {agregarCambio, cambiosDe, guardarCambios} from "../cambiosElementos.js";
import {columnetasAgregadasDe, guardarColumnetasAgregadas} from "../columnetasAgregadas.js";
import {compararUso, planDeArreglos} from "../resolverPendientes.js";
import {categoriaPorUso} from "../../criterios/ubicacion.js";
import {columnetasQueFaltan} from "./columnetas.js";
import {rehacerLaminas} from "./estructuraPlano.js";

const VUELTAS = 3; // un arreglo puede dejar otro a la vista (la viga más alta pide revisar su nudo)
const DEL_ANALISIS = ["disenoColumnas", "reaccionesColumnas", "vigasAnalisis", "revisionAnalisis", "resultadosSismicos", "cortantesColumnas"];
const hoy = () => new Date().toISOString().slice(0, 10);
const minus = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const NOMBRE = "resolver_pendientes";

function planActual(ctx) {
  let categoria = null;
  try { const p = ctx.readPlan(); categoria = categoriaPorUso((p.itemsArquitectura ?? p.items).filter((i) => i.tipo === "texto" && i.texto).map((i) => i.texto)); } catch { /* sin plano a la vista */ }
  const m = ctx.memoria.modeloEstructural;
  return planDeArreglos({uso: ctx.memoria.estadoDeUso, modelo: m, categoria, materiales: {fc: m?.materiales?.fcVigas ?? 210, fy: m?.materiales?.fy ?? 4200}});
}
const foto = (ctx) => ({cambios: cambiosDe(ctx), columnetas: columnetasAgregadasDe(ctx), analisis: Object.fromEntries(DEL_ANALISIS.map((k) => [k, ctx.memoria[k]]))});
function volverA(ctx, f) {
  guardarCambios(ctx, f.cambios); guardarColumnetasAgregadas(ctx, f.columnetas);
  for (const [k, v] of Object.entries(f.analisis)) if (v === undefined) delete ctx.memoria[k]; else ctx.memoria[k] = v;
}
function ponerCambios(ctx, cambios) {
  guardarCambios(ctx, cambios.map((c) => ({...c, fecha: hoy()})).reduce(agregarCambio, cambiosDe(ctx)));
  // El análisis era de otra estructura.
  if (cambios.some((c) => ["viga", "columna", "acero_columna"].includes(c.elemento))) for (const k of DEL_ANALISIS) delete ctx.memoria[k];
}

// Lo que queda por hacer, con sus botones.
function loQueFalta(plan, ctx) {
  const lineas = [], opciones = [];
  for (const d of plan.decision) {
    lineas.push(`◆ ${d.elemento}: ${d.detalle}. Elige: ${d.porque}.`);
    for (const o of d.opciones) opciones.push(o.categoria ? {texto: o.texto, herramienta: "datos_proyecto", args: {categoria: o.categoria}, recomendada: o.recomendada}
      : {texto: o.texto, herramienta: NOMBRE, args: {accion: "aplicar", elemento: d.elemento, con: o.con}, recomendada: o.recomendada});
  }
  if (plan.dato.length) lineas.push(`◆ Me falta de ti: ${[...new Set(plan.dato.map((d) => d.pide))].join("; ")}. No lo puedo suponer para construir.`);
  if (plan.analisis.length && (ctx.conAnalisis ?? true)) {
    lineas.push(`◆ Falta el sismo: ${plan.analisis.map((a) => minus(a.elemento)).join(", ")} solo se cierran con el análisis.`);
    opciones.push({texto: "Analizar y diseñar con sismo", herramienta: "ciclo_completo", args: {}});
  }
  if (plan.abierto.length) lineas.push(`◆ No lo puedo resolver solo:\n${plan.abierto.map((a) => `  · ${a.elemento}: ${a.nota ?? a.detalle}`).join("\n")}`);
  return {lineas, opciones: opciones.slice(0, 8)};
}

export const RESOLVER_SKILLS = [{
  name: NOMBRE,
  description: "Soluciona las advertencias y errores del estado de uso de las láminas («soluciona las advertencias», «arregla lo que no cumple», «resuelve los pendientes»): aplica lo que la norma resuelve de una sola forma (peralte de vigas, columnetas en muros largos, textos encimados), redibuja, vuelve a verificar y dice qué quedó resuelto; pregunta lo que tiene dos soluciones y pide los datos que faltan. No digas que algo está resuelto si esta herramienta no lo dice.",
  parameters: {type: "object", properties: {
    accion: {type: "string", enum: ["resolver", "ver", "aplicar", "deshacer"], description: "resolver (por defecto); ver: solo lista qué haría; aplicar: el camino que eligió el ingeniero; deshacer: vuelve a antes"},
    elemento: {type: "string", description: "aplicar: la advertencia, tal como sale en el estado de uso"},
    con: {type: "string", enum: ["acero", "seccion"], description: "aplicar: más acero o más sección en las columnas"},
  }},
  async run(args = {}, ctx) {
    const accion = args.accion ?? "resolver", inicial = ctx.memoria?.estadoDeUso;
    if (!ctx.memoria?.modeloEstructural || !inicial) return {ok: false, error: "Aún no hay láminas que revisar: pide «genera las láminas» y luego resuelvo sus advertencias"};
    if (accion === "deshacer") {
      const f = ctx.memoria.antesDeResolver;
      if (!f) return {ok: true, sinCambios: true, mensaje: "No hay arreglos míos que deshacer."};
      volverA(ctx, f); delete ctx.memoria.antesDeResolver;
      const r = await rehacerLaminas(ctx);
      return r?.ok ? {ok: true, rehecho: true, laminas: r.laminas, mensaje: `Deshice los arreglos. Estado de uso: ${ctx.memoria.estadoDeUso.titulo}.`} : {ok: false, error: `No pude redibujar: ${r?.error ?? "error"}`};
    }
    const antes = foto(ctx), hechos = [];
    let plan = planActual(ctx);
    if (accion === "ver") {
      const q = loQueFalta(plan, ctx);
      return {ok: true, sinCambios: true, mensaje: [plan.auto.length ? `Puedo resolver ahora: ${plan.auto.map((a) => `${a.elemento} (${a.norma ?? a.texto})`).join("; ")}.` : "No hay advertencias que se resuelvan solas.", ...q.lineas].join("\n"),
        opciones: [...(plan.auto.length ? [{texto: "Resolver ahora", herramienta: NOMBRE, args: {}, recomendada: true}] : []), ...q.opciones]};
    }
    if (accion === "aplicar") {
      const o = plan.decision.find((d) => d.elemento === args.elemento)?.opciones.find((x) => x.con === args.con);
      if (!o?.cambios) return {ok: false, error: `«${args.elemento ?? ""}» ya no tiene esa solución pendiente: pide «soluciona las advertencias» para ver qué queda`};
      ponerCambios(ctx, o.cambios); hechos.push({elemento: args.elemento, texto: o.texto});
    }
    let r = null;
    for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
      let toco = vuelta === 0 && accion === "aplicar", ordenar = false;
      for (const a of accion === "aplicar" ? [] : plan.auto) {
        if (a.cambios) { ponerCambios(ctx, a.cambios); hechos.push({elemento: a.elemento, texto: a.texto, norma: a.norma}); toco = true; }
        if (a.ordenar) ordenar = true;
        if (a.columnetas && !hechos.some((h) => h.columnetas)) {
          let q; try { q = columnetasQueFaltan(ctx); } catch (e) { q = {error: String(e?.message ?? e)}; }
          if (q.nuevas?.length) { guardarColumnetasAgregadas(ctx, [...columnetasAgregadasDe(ctx), ...q.nuevas]); toco = true; }
          hechos.push({elemento: a.elemento, columnetas: true, norma: a.norma, nada: !q.nuevas?.length,
            texto: q.nuevas?.length ? `${q.nuevas.length} columneta(s) de ${q.medida} (${q.fuente}), a no más de ${q.limite.toFixed(2)} m: ${[...new Set(q.donde)].slice(0, 6).join("; ")}` : q.error ?? "no ubiqué en la planta el muro que le falta"});
        }
      }
      if (toco) {
        const s = await rehacerLaminas(ctx);
        if (!s?.ok) { volverA(ctx, antes); await rehacerLaminas(ctx); return {ok: false, error: `No pude redibujar con los arreglos (${s?.error ?? "error"}). Lo dejé como estaba`}; }
        r = s;
      }
      if (ordenar) { const {SKILLS} = await import("./index.js"); await SKILLS.find((s) => s.name === "revisar_laminas").run({corregir: true}, ctx); hechos.push({elemento: "Presentación", texto: "separé los textos encimados", ordenar: true}); }
      if (!toco) break;
      plan = planActual(ctx);
      if (accion === "aplicar" || !plan.auto.some((a) => a.cambios)) break;
    }
    const c = compararUso(inicial, ctx.memoria.estadoDeUso);
    // Un arreglo que deja más fallas que antes no es un arreglo.
    if (r && c.nuevas.length && c.nuevas.length >= c.resueltas.length && accion !== "aplicar") {
      volverA(ctx, antes); await rehacerLaminas(ctx);
      const q = loQueFalta(planActual(ctx), ctx);
      return {ok: true, sinCambios: true, mensaje: [`Probé ${hechos.filter((h) => !h.nada).map((h) => h.texto).join("; ")}, pero dejaba sin cumplir ${c.nuevas.map((p) => minus(p.elemento)).join(", ")}: lo deshice y quedó como estaba.`, ...q.lineas].join("\n"), opciones: q.opciones};
    }
    if (r) ctx.memoria.antesDeResolver = antes;
    const q = loQueFalta(planActual(ctx), ctx), listo = (h) => c.resueltas.includes(h.elemento) || h.ordenar;
    const unicos = [...new Map(hechos.map((h) => [`${h.elemento}|${h.texto}`, h])).values()];
    const m = [
      ...unicos.filter((h) => !h.nada).map((h) => `${listo(h) ? "✓" : "◐"} ${h.elemento}${h.norma ? ` (${h.norma})` : ""}: ${h.texto}.${listo(h) ? "" : " Mejora, pero todavía no queda resuelto."}`),
      ...unicos.filter((h) => h.nada).map((h) => `✗ ${h.elemento}: ${h.texto}.`),
      ...(c.nuevas.length ? [`Ojo, ahora no cumple: ${c.nuevas.map((p) => `${p.elemento} (${p.detalle.slice(0, 140)})`).join("; ")}.`] : []),
      ...(unicos.length ? [] : ["Ninguna advertencia se resuelve sin una decisión o un dato tuyo."]),
      ...q.lineas,
      `Estado de uso: ${ctx.memoria.estadoDeUso.titulo}.`,
    ];
    return {ok: true, ...(r ? {rehecho: true, laminas: r.laminas, deshacer: {herramienta: NOMBRE, texto: "Deshacer los arreglos", args: {accion: "deshacer"}}} : {sinCambios: !hechos.some((h) => h.ordenar)}),
      resueltas: c.resueltas, mensaje: m.join("\n"), opciones: q.opciones};
  },
}];
