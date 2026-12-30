// emitir_construccion: pasa el sello de las láminas de «PROPUESTA» a «PARA CONSTRUCCIÓN». El agente no lo certifica:
// comprueba que no falte nada de lo que puede comprobar, y es el ingeniero colegiado quien lo declara con su CIP
// (E.060 1.2.1.2: los planos los firma un ingeniero civil colegiado). Si algo falta no hay forma de forzarlo por el
// chat. Cualquier cambio posterior del dibujo devuelve el sello a «PROPUESTA».

import {SELLO_PROPUESTA, SELLO_CONSTRUCCION} from "../../laminas/formatoDespacho.js";

const SELLADO = new RegExp(`${SELLO_CONSTRUCCION} – CIP \\d+`);
const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
const contenido = (e) => String(e.contents ?? e.textString ?? "");
const ponerTexto = (e, t) => { if ("contents" in e) e.contents = t; else e.textString = t; };

/** Qué impide emitir (`faltan`) y qué debe declarar el ingeniero porque el agente no lo calcula (`declara`). */
export function requisitosDeEmision({uso = null, datos = {}, modelo = null} = {}) {
  if (!modelo || !uso) return {faltan: ["Generar las láminas de estructuras en esta sesión."], declara: []};
  const faltan = uso.partes.filter((p) => ["no cumple", "falta", "supuesto", "predimensionado"].includes(p.estado))
    .map((p) => `${p.elemento}: ${p.detalle}${p.accion ? ` → ${p.accion}` : ""}`);
  if (vacio(datos.especialista)) faltan.push("Ingeniero responsable → ▤ Datos del proyecto");
  if (!/^\d{4,7}$/.test(String(datos.cip ?? "").replace(/^\s*(CIP)?\s*(N[°ºo.]*)?\s*/i, "").trim())) faltan.push("Número de colegiatura (CIP) del ingeniero responsable → ▤ Datos del proyecto");
  const declara = ["La capacidad portante, Hz y Df salen del estudio de suelos firmado de este terreno (E.050)."];
  if (modelo.parasoles?.length) declara.push("El anclaje de los parasoles de concreto ante sismo y viento.");
  if ((modelo.cimientoCorrido?.tramos ?? []).some((t) => t.concreto) || modelo.sotanos?.length) declara.push("Los muros de contención o de sótano, por el empuje del terreno.");
  if (modelo.escalera) declara.push("La escalera: el detalle es un predimensionamiento.");
  // Columna fuerte – viga débil: se calcula nudo por nudo (diseno/columnaFuerte.js) y sale en el estado de uso. Solo se declara
  // si no hubo con qué calcularla. Con placas rige 21.4 mientras tomen al menos el 60 % del cortante de la base: eso lo da el análisis.
  if (modelo.nudos?.aplica === false && /confirmar/.test(modelo.nudos.sistema ?? "")) declara.push("Que las placas toman al menos el 60 % del cortante de la base (muros o dual tipo I). Si toman menos es dual tipo II: columnas con E.060 21.6.4 y columna fuerte – viga débil (21.6.2).");
  else if (modelo.columnas?.length && modelo.nudos?.aplica !== false && !modelo.nudos?.total) declara.push("Que en cada nudo de pórtico las columnas resisten al menos 1.2 veces lo que las vigas (E.060 21.6.2): el agente no lo calcula.");
  declara.push("La compatibilidad con arquitectura, instalaciones sanitarias y eléctricas.");
  return {faltan, declara};
}

const sellos = (ctx, texto) => (ctx.entidadesDelAgente?.() ?? []).filter((e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName)) && contenido(e).search(texto) >= 0);
function cambiarSello(ctx, de, a) {
  const ids = sellos(ctx, de).map((e) => e.objectId);
  if (ids.length) ctx.modificar("Agente: sello de las láminas", ids, (abiertas) => abiertas.forEach((e) => ponerTexto(e, contenido(e).replace(de, a))));
  return ids.length;
}

/** Tras cada herramienta: si el dibujo cambió después de emitir, el sello vuelve a «PROPUESTA» y se avisa. */
export function vigilarEmision(ctx) {
  if (!ctx?.memoria) return null;
  // Tras recargar la página no queda memoria de la emisión, pero el sello sigue en el dibujo: también se vigila.
  const e = ctx.memoria.emision, antes = e?.revision ?? ctx.memoria.revisionSellada ?? 0, ahora = ctx.revisionDibujo ?? 0;
  ctx.memoria.revisionSellada = ahora;
  if (ahora === antes) return null;
  delete ctx.memoria.emision;
  const n = cambiarSello(ctx, SELLADO, SELLO_PROPUESTA);
  ctx.memoria.revisionSellada = ctx.revisionDibujo ?? 0;
  if (!n) return null;
  return "El dibujo cambió después de emitirlo: el sello volvió a «PROPUESTA». Pídeme emitirlo otra vez cuando esté listo.";
}

const lineas = (xs) => xs.map((x) => `• ${x}`).join("\n");

export const EMISION_SKILLS = [{
  name: "emitir_construccion",
  description: "Comprueba si las láminas están listas para construcción y lista lo que falta. Si no falta nada, el ingeniero responsable lo declara con el botón y el sello pasa a PARA CONSTRUCCIÓN. Nunca afirmes que un plano es apto para construir sin esta herramienta.",
  parameters: {type: "object", properties: {}},
  async run(args, ctx) {
    const datos = ctx.datosProyecto?.() ?? {}, modelo = ctx.memoria.modeloEstructural, uso = ctx.memoria.estadoDeUso;
    const {faltan, declara} = requisitosDeEmision({uso, datos, modelo});
    if (faltan.length) {
      delete ctx.memoria.emisionOfrecida;
      return {ok: true, sinCambios: true, listo: false, faltan, mensaje: `Todavía no se pueden emitir para construcción. Falta:\n${lineas(faltan)}\nEl sello sigue en «PROPUESTA».`};
    }
    // El permiso vale para este dibujo y solo lo trae el botón: el modelo de IA no puede declararlo por el ingeniero.
    if (!args.declaro || !ctx.memoria.emisionOfrecida || args.declaro !== ctx.memoria.emisionOfrecida || !ctx.memoria.emisionOfrecida.startsWith(`${ctx.revisionDibujo}-`)) {
      const permiso = `${ctx.revisionDibujo}-${Math.random().toString(36).slice(2, 10)}`;
      ctx.memoria.emisionOfrecida = permiso;
      return {ok: true, sinCambios: true, listo: true, declara,
        mensaje: `Lo que puedo comprobar está completo. Como ingeniero responsable (${datos.especialista}, CIP ${datos.cip}), declaras haber verificado:\n${lineas(declara)}`,
        opciones: [{texto: "Lo verifiqué: emitir para construcción", herramienta: "emitir_construccion", args: {declaro: permiso}}, {texto: "Dejarlo como propuesta", herramienta: "estado_proyecto", args: {}, recomendada: true}]};
    }
    delete ctx.memoria.emisionOfrecida;
    const sello = `${SELLO_CONSTRUCCION} – CIP ${String(datos.cip).replace(/\D/g, "")}`, n = cambiarSello(ctx, SELLO_PROPUESTA, sello);
    if (!n) return {ok: false, error: "no encontré el sello de «PROPUESTA» en las láminas: vuelve a generarlas"};
    ctx.memoria.emision = {revision: ctx.revisionDibujo, sello, especialista: datos.especialista, cip: datos.cip, declara};
    return {ok: true, mensaje: `Emití ${n} lámina(s) con el sello «${sello}». Para que valgan en obra y ante la municipalidad, imprímelas y fírmalas. Si cambia el dibujo, el sello vuelve a «PROPUESTA».`};
  },
}];
