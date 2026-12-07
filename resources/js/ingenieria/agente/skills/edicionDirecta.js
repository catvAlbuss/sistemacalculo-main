// Edición DIRECTA de lo ya dibujado: el agente borra, mueve, reescribe o cambia el tamaño de lo que él
// dibujó en las láminas, sin rehacerlas. Elige por el texto que lleva, por el plano donde está o por lo
// que el ingeniero seleccionó en el dibujo. Nunca toca la arquitectura ni lo que dibujó el usuario.
// Cada acción es un solo paso de deshacer (Ctrl+Z).

import {cajaTexto} from "../../laminas/cajasTexto.js";
import {textoLimpio} from "../coherencia.js";

const esTexto = (e) => /^(M?TEXT)$/i.test(String(e.dxfTypeName));
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const textoDe = (e) => textoLimpio(e.textString ?? e.contents ?? "");
const puntoDe = (e) => e.location ?? e.position ?? e.center ?? e.startPoint ?? null;
const escaparRegex = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Colores ACI por nombre, como los dice el ingeniero.
export const COLORES = {rojo: 1, amarillo: 2, verde: 3, cian: 4, celeste: 4, azul: 5, magenta: 6, blanco: 7, negro: 7, gris: 8, "gris claro": 9, naranja: 30, anaranjado: 30, marron: 34, "por capa": 256, bylayer: 256};
export function colorACI(v) {
  if (Number.isInteger(v) && v >= 1 && v <= 256) return v;
  const t = sinTildes(v).trim();
  if (/^\d+$/.test(t) && +t >= 1 && +t <= 256) return +t;
  return COLORES[t] ?? null;
}

// Caja de un conjunto de entidades (textos por su caja real; el resto por su extensión).
export function cajaDeConjunto(lista) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of lista) {
    const c = esTexto(e) ? cajaTexto(e) : null;
    const ext = c ? {min: {x: c.x0, y: c.y0}, max: {x: c.x1, y: c.y1}} : (() => { try { return e.geometricExtents; } catch { return null; } })();
    const p = ext?.min && Number.isFinite(ext.min.x) ? ext : (() => { const q = puntoDe(e); return q ? {min: q, max: q} : null; })();
    if (!p) continue;
    x0 = Math.min(x0, p.min.x); y0 = Math.min(y0, p.min.y); x1 = Math.max(x1, p.max.x); y1 = Math.max(y1, p.max.y);
  }
  return Number.isFinite(x0) ? {x0, y0, x1, y1, centro: {x: (x0 + x1) / 2, y: (y0 + y1) / 2}} : null;
}

// Entidades del agente que cumplen el pedido, o {error} con el motivo para decírselo al ingeniero.
export function elegirEntidades(args, ctx) {
  const propias = ctx.entidadesDelAgente?.() ?? [];
  if (!propias.length) return {error: "No hay láminas del agente en el dibujo: genera primero el plano de estructuras."};
  if (!args.seleccion && !args.plano && !args.texto) return {error: "Dime qué cambiar: el texto que lleva, el plano donde está, o selecciónalo en el dibujo."};
  let lista = propias;
  const avisos = [];
  if (args.seleccion) {
    const ids = new Set(ctx.seleccion?.() ?? []);
    if (!ids.size) return {error: "No hay nada seleccionado en el dibujo: selecciona en la lámina lo que quieres cambiar y vuelve a pedírmelo."};
    lista = lista.filter((e) => ids.has(e.objectId));
    if (!lista.length) return {error: "Lo seleccionado es de la arquitectura (o lo dibujaste tú): yo solo cambio lo que dibujé en las láminas de estructuras."};
    if (lista.length < ids.size) avisos.push(`${ids.size - lista.length} elemento(s) seleccionados no son de mis láminas y no los toqué`);
  }
  if (args.plano) {
    const planos = (ctx.memoria?.ubicacionesPlanos ?? []).filter((u) => u.caja);
    const q = sinTildes(args.plano), elegidos = planos.filter((u) => sinTildes(u.titulo).includes(q));
    if (!elegidos.length) return {error: `No encuentro un plano «${args.plano}» en las láminas. Los que hay: ${planos.map((u) => u.titulo).filter(Boolean).slice(0, 12).join("; ") || "ninguno ubicado (rehaz las láminas)"}.`};
    const dentro = (pt) => pt && elegidos.some((u) => pt.x >= u.caja.x0 && pt.x <= u.caja.x1 && pt.y >= u.caja.y0 && pt.y <= u.caja.y1);
    lista = lista.filter((e) => { const c = cajaTexto(e); return dentro(c ? {x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2} : puntoDe(e)); });
  }
  if (args.texto) {
    const q = sinTildes(args.texto).replace(/\s+/g, " ").trim();
    lista = lista.filter((e) => esTexto(e) && (args.exacto === true ? sinTildes(textoDe(e)) === q : sinTildes(textoDe(e)).includes(q)));
  }
  if (!lista.length) return {error: `No encontré en mis láminas nada ${args.texto ? `con el texto «${args.texto}»` : "que cumpla eso"}${args.plano ? ` en «${args.plano}»` : ""}. No cambié nada.`};
  return {lista, avisos};
}

export const EDICION_DIRECTA_SKILLS = [
  {
    name: "editar_laminas",
    description: "Cambia DIRECTAMENTE lo ya dibujado en las láminas del agente, sin rehacerlas: borrar, mover, copiar (también en serie), girar, escalar, reescribir un texto, cambiar su tamaño, su capa o su color. Elige los elementos por el texto que llevan ('V(0.30x0.60)', 'Z3', 'CORTE 2-2'), por el plano donde están ('cimentación', 'pórtico eje B', 'cuadro de columnas') y/o por lo que el ingeniero seleccionó en el dibujo (seleccion: true para 'esto', 'lo seleccionado', 'lo que marqué'). Úsalo para 'borra ese rótulo', 'mueve el cuadro 2 m a la derecha', 'copia esto 3 veces cada 0.50 m hacia arriba', 'gira el texto 90°', 'agranda el detalle al doble', 'cambia el texto X por Y', 'agranda las letras', 'ponlo en rojo', 'pásalo a la capa E-TEXTO'. Para AGREGAR cotas, notas, llamadas o líneas usa anotar_lamina. Para cambiar la estructura (cimentación, losa, espesores, Hz, Df) usa corregir_estructura o datos_proyecto, que redibujan.",
    parameters: {type: "object", properties: {
      accion: {type: "string", enum: ["borrar", "mover", "copiar", "girar", "escalar", "reescribir", "tamano_texto", "capa", "color"], description: "Qué hacer"},
      seleccion: {type: "boolean", description: "true: actuar sobre lo que el ingeniero tiene seleccionado en el dibujo"},
      texto: {type: "string", description: "Texto (o parte) que llevan los rótulos a cambiar"},
      exacto: {type: "boolean", description: "true: el texto debe coincidir completo"},
      plano: {type: "string", description: "Parte del título del plano o detalle donde está (ej. 'cimentación', 'losa aligerada techo', 'pórtico eje B')"},
      dx: {type: "number", description: "mover o copiar: metros a la derecha (+) o a la izquierda (−)"},
      dy: {type: "number", description: "mover o copiar: metros hacia arriba (+) o hacia abajo (−)"},
      veces: {type: "integer", description: "copiar: cuántas copias en serie (cada una dx, dy más allá); por defecto 1"},
      grados: {type: "number", description: "girar: grados, antihorario (+) u horario (−), alrededor del centro de lo elegido"},
      capa: {type: "string", description: "capa: nombre de la capa destino (se crea si no existe)"},
      color: {type: "string", description: "color: rojo, amarillo, verde, cian, azul, magenta, blanco, gris, naranja, 'por capa' o un número ACI 1–255"},
      nuevo_texto: {type: "string", description: "reescribir: el texto nuevo"},
      factor: {type: "number", description: "tamano_texto o escalar: 1.25 agranda 25 %, 0.8 achica 20 %, 2 al doble"},
    }, required: ["accion"]},
    async run(args, ctx) {
      const r = elegirEntidades(args, ctx);
      if (r.error) return {ok: false, error: r.error};
      const {lista, avisos} = r, ids = lista.map((e) => e.objectId), n = lista.length;
      // Un texto corto puede estar en muchos sitios: sin plano ni selección se confirma antes de borrar o reescribir todos.
      if (n > 12 && !args.seleccion && !args.plano && ["borrar", "reescribir"].includes(args.accion) && !args.confirmado) {
        const planos = (ctx.memoria?.ubicacionesPlanos ?? []).filter((u) => u.caja && /PLANO/.test(u.titulo ?? "")).slice(0, 3);
        return {ok: true, sinCambios: true, mensaje: `Hay ${n} rótulos con «${args.texto}» en las láminas. ¿Todos, o solo los de un plano?`,
          opciones: [{texto: `Sí, los ${n}`, herramienta: "editar_laminas", args: {...args, confirmado: true}}, ...planos.map((u) => ({texto: `Solo en ${u.titulo}`, herramienta: "editar_laminas", args: {...args, plano: u.titulo}}))]};
      }
      const nota = `${avisos.length ? ` (${avisos.join("; ")})` : ""} Se deshace con Ctrl+Z. Si rehaces las láminas, vuelven como las genero.`;
      if (args.accion === "borrar") {
        if (!ctx.borrarEntidades) return {ok: false, error: "Este visor no me deja borrar entidades."};
        const k = ctx.borrarEntidades("Agente: borrar de la lámina", ids);
        return k ? {ok: true, mensaje: `Borré ${k} elemento(s) de la lámina.${nota}`, borrados: k} : {ok: false, error: "No pude borrar esos elementos; el dibujo sigue igual."};
      }
      if (args.accion === "mover") {
        const dx = Number(args.dx) || 0, dy = Number(args.dy) || 0;
        if (!dx && !dy) return {ok: false, error: "Dime cuánto mover: metros a la derecha o izquierda (dx) y arriba o abajo (dy)."};
        const k = ctx.moverEntidades("Agente: mover en la lámina", ids.map((id) => ({id, dx, dy})));
        const cuanto = [dx ? `${Math.abs(dx)} m a la ${dx > 0 ? "derecha" : "izquierda"}` : "", dy ? `${Math.abs(dy)} m hacia ${dy > 0 ? "arriba" : "abajo"}` : ""].filter(Boolean).join(" y ");
        return k ? {ok: true, mensaje: `Moví ${k} elemento(s) ${cuanto}.${nota}`, movidos: k} : {ok: false, error: "No pude mover esos elementos; el dibujo sigue igual."};
      }
      if (args.accion === "copiar") {
        const dx = Number(args.dx) || 0, dy = Number(args.dy) || 0, veces = Math.max(1, Math.min(50, Math.round(Number(args.veces) || 1)));
        if (!dx && !dy) return {ok: false, error: "Dime dónde va la copia: metros a la derecha o izquierda (dx) y arriba o abajo (dy)."};
        if (!ctx.copiarEntidades) return {ok: false, error: "Este visor no me deja copiar entidades."};
        const nuevos = ctx.copiarEntidades("Agente: copiar en la lámina", ids, dx, dy, veces);
        return nuevos.length ? {ok: true, mensaje: `Copié ${n} elemento(s) ${veces > 1 ? `${veces} veces en serie ` : ""}(${nuevos.length} nuevo(s)).${nota}`, copiados: nuevos.length}
          : {ok: false, error: "No pude copiar esos elementos; el dibujo sigue igual."};
      }
      if (args.accion === "girar" || args.accion === "escalar") {
        const caja = cajaDeConjunto(lista);
        if (!caja) return {ok: false, error: "No ubiqué dónde está lo elegido para girarlo o escalarlo."};
        const grados = args.accion === "girar" ? Number(args.grados) : 0, factor = args.accion === "escalar" ? Number(args.factor) : 1;
        if (args.accion === "girar" && !(Number.isFinite(grados) && grados % 360 !== 0)) return {ok: false, error: "Dime cuántos grados girar (90, −90, 45…)."};
        if (args.accion === "escalar" && !(factor >= 0.1 && factor <= 10 && factor !== 1)) return {ok: false, error: "El factor de escala va entre 0.1 y 10 (2 al doble, 0.5 a la mitad)."};
        const k = ctx.transformarEntidades(`Agente: ${args.accion} en la lámina`, ids, {centro: caja.centro, grados, factor});
        return k ? {ok: true, mensaje: `${args.accion === "girar" ? `Giré ${k} elemento(s) ${Math.abs(grados)}° ${grados > 0 ? "antihorario" : "horario"}` : `Escalé ${k} elemento(s) ×${factor}`} alrededor de su centro.${nota}`, cambiados: k}
          : {ok: false, error: "No pude transformar esos elementos; el dibujo sigue igual."};
      }
      if (args.accion === "capa" || args.accion === "color") {
        const capa = args.accion === "capa" ? String(args.capa ?? "").trim() : null;
        const color = args.accion === "color" ? colorACI(args.color) : null;
        if (args.accion === "capa" && !capa) return {ok: false, error: "Dime el nombre de la capa."};
        if (args.accion === "color" && color === null) return {ok: false, error: `No reconozco el color «${args.color ?? ""}»: dime rojo, amarillo, verde, cian, azul, magenta, blanco, gris, naranja, 'por capa' o un número ACI.`};
        const k = ctx.estiloEntidades(`Agente: ${args.accion} en la lámina`, ids, {capa, color});
        return k ? {ok: true, mensaje: `${capa ? `Pasé ${k} elemento(s) a la capa ${capa}` : `Puse ${k} elemento(s) en color ${args.color}`}.${nota}`, cambiados: k}
          : {ok: false, error: "No pude cambiar esos elementos; el dibujo sigue igual."};
      }
      const textos = lista.filter(esTexto);
      if (!textos.length) return {ok: false, error: "Lo elegido no tiene textos: eso lo puedo mover, copiar, girar, escalar, borrar o cambiarle capa o color."};
      if (args.accion === "reescribir") {
        const nuevo = String(args.nuevo_texto ?? "").trim();
        if (!nuevo) return {ok: false, error: "Dime el texto nuevo."};
        const viejo = args.texto ? new RegExp(escaparRegex(args.texto), "i") : null;
        const k = ctx.modificar("Agente: reescribir texto", textos.map((e) => e.objectId), (abiertas) => {
          let c = 0;
          for (const e of abiertas) {
            const campo = e.contents !== undefined ? "contents" : "textString", antes = String(e[campo] ?? "");
            // Solo la parte pedida si está tal cual; si el rótulo lleva formato en medio, todo el rótulo.
            const despues = viejo && viejo.test(antes) ? antes.replace(viejo, nuevo) : nuevo;
            if (despues !== antes) { e[campo] = despues; c++; }
          }
          return c;
        });
        return k ? {ok: true, mensaje: `Reescribí ${k} texto(s): «${nuevo}».${nota}`, reescritos: k} : {ok: true, sinCambios: true, mensaje: "Esos textos ya dicen eso: no cambié nada."};
      }
      if (args.accion === "tamano_texto") {
        const f = Number(args.factor);
        if (!(f >= 0.4 && f <= 3) || f === 1) return {ok: false, error: "El factor de tamaño va entre 0.4 y 3 (1.25 agranda 25 %)."};
        const k = ctx.modificar("Agente: tamaño de texto", textos.map((e) => e.objectId), (abiertas) => { let c = 0; for (const e of abiertas) if (e.height > 0) { e.height *= f; c++; } return c; });
        return k ? {ok: true, mensaje: `${f > 1 ? "Agrandé" : "Achiqué"} ${k} texto(s) (×${f}).${nota}`, cambiados: k} : {ok: false, error: "No pude cambiar el tamaño; el dibujo sigue igual."};
      }
      return {ok: false, error: `No conozco la acción «${args.accion}».`};
    },
  },
];
