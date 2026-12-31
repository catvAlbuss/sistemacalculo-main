// Agregar columnetas que la arquitectura no trae: donde el ingeniero marca en el dibujo, en un eje entre
// dos ejes, o confirmando las que el agente propone (encuentros y extremos de muros). Se guardan con el
// proyecto y las láminas se rehacen con ellas (cimiento corrido, tabiquería, cuadro, metrado).
import {L, circle, pline, text} from "../../cad/primitives.js";
import {murosDelEdificio} from "../../planos/cimentacionPlano.js";
import {medidas} from "../cambiosElementos.js";
import {columnetaEn, columnetasAgregadasDe, dondeEsta, guardarColumnetasAgregadas, medidaTipica, ocupado, proponerColumnetas, puntoDePlanta, puntoEntreEjes, ubicarEnMuro} from "../columnetasAgregadas.js";
import {leerEstructura, rehacerLaminas} from "./estructuraPlano.js";
import {alturaDePiso} from "./albanileria.js";
import {murosDeAlbanileria, separacionDeConfinamiento} from "../../diseno/albanileria.js";

const CLAVE_PROPUESTA = "propuesta:columnetas";
const medidaTexto = ([a, b]) => `${a.toFixed(2)}x${b.toFixed(2)} m`;
const lugar = (c, ctx) => dondeEsta(c, ctx.memoria?.estructura?.ejesNombrados ?? []);

// La planta de las láminas (la misma vista) y sus muros, en metros.
function planta(ctx) {
  const e = ctx.memoria?.estructura?.columnas?.length ? ctx.memoria.estructura : leerEstructura(ctx, "", ctx.memoria?.ultimaGeneracion?.args?.vista ?? null);
  const plano = ctx.readPlan();
  const {tramos} = murosDelEdificio({columnas: e.columnas, items: plano.itemsArquitectura ?? plano.items, k: e.escala, cerrarPuertas: false});
  return {e, tramos, k: e.escala || 1};
}

// Medida pedida ("15x25" → [0.15, 0.25]) o la que más se repite en las columnetas del plano; nunca inventada.
function medidaDe(args, columnetas) {
  if (args.seccion) {
    const m = medidas(args.seccion);
    if (!m) return {error: "No entendí la medida: dila como 15x25 (cm) o 0.15x0.25 (m)."};
    const [corto, largo] = [Math.min(...m), Math.max(...m)];
    if (corto < 0.1 || largo > 0.45) return {error: `${medidaTexto([corto, largo])} no es una columneta (de 0.10 a 0.45 m por lado). Para una columna usa cambiar_elemento.`};
    return {medida: [corto, largo], fuente: "la que indicaste"};
  }
  const tipica = medidaTipica(columnetas);
  return tipica ? {medida: tipica, fuente: "la más usada en las columnetas de este plano"} : {error: "Este plano no tiene columnetas de referencia: dime la medida (ej. 15x25)."};
}

async function rehacer(ctx, hecho) {
  try { ctx.borrarGeneracion?.(CLAVE_PROPUESTA); } catch { /* sin marcas */ }
  const r = await rehacerLaminas(ctx);
  if (!r) return {ok: true, mensaje: `${hecho} Aún no hay láminas: saldrán con estas columnetas cuando las generes.`};
  if (!r.ok) return {ok: false, error: `${hecho} Pero no pude rehacer las láminas: ${r.error ?? "error"}.`};
  return {ok: true, rehecho: true, laminas: r.laminas, mensaje: `${hecho} Rehice las láminas${r.laminas?.length ? ` (${r.laminas.join(", ")})` : ""}: van en el cimiento corrido, en la tabiquería de los niveles donde hay muro en ese lugar, en el cuadro de columnetas y en el metrado.`};
}

// Las que faltan en los muros largos que detectó el pórtico (E.070 20.1b: ningún paño de más de 5 m), listas para
// guardar (skills/resolver.js): {nuevas, medida, fuente, limite, donde} o {error}. Las de esquinas y encuentros son
// costumbre y las decide el ingeniero con «propón columnetas».
export function columnetasQueFaltan(ctx, args = {}) {
  const p = planta(ctx), existentes = [...(p.e.listaColumnetas ?? []), ...columnetasAgregadasDe(ctx)], m = medidaDe(args, existentes), LIMITE = 5;
  if (m.error) return m;
  const nuevas = [];
  for (const t of (ctx.memoria?.modeloEstructural?.murosSinColumneta ?? []).flatMap((x) => x.tramos ?? [])) {
    if (!t.desde || !(t.largo > LIMITE + 0.005)) continue;
    const n = Math.ceil(t.largo / LIMITE - 1e-3), d = {x: (t.hasta.x - t.desde.x) / t.largo, y: (t.hasta.y - t.desde.y) / t.largo};
    for (let i = 1; i < n; i++) {
      const q = {x: t.desde.x + (t.hasta.x - t.desde.x) * (i / n), y: t.desde.y + (t.hasta.y - t.desde.y) * (i / n)}, muro = ubicarEnMuro(q, p.tramos);
      const c = columnetaEn(muro.error ? q : muro.centro, m.medida, muro.error ? d : muro.d ?? d);
      // El mismo muro en el piso de arriba pide la misma columneta: una sola.
      if (!ocupado(c, {columnas: p.e.columnas, columnetas: [...existentes, ...nuevas]}, 0.2)) nuevas.push(c);
    }
  }
  return {nuevas, medida: medidaTexto(m.medida), fuente: m.fuente, limite: LIMITE, donde: nuevas.map((c) => lugar(c, ctx))};
}

export const COLUMNETAS_SKILLS = [
  {
    name: "columnetas",
    description: "Agrega columnetas (elementos de confinamiento de los muros) que la arquitectura no trae, y las dibuja en las láminas. accion=agregar: donde el ingeniero marcó en el dibujo (seleccion: true para 'aquí', 'lo seleccionado') o en un eje entre dos ejes ('en el eje 2 entre A y B', con distancia opcional desde el primero). accion=proponer: el agente marca en rojo, numeradas, las que faltarían en encuentros y extremos de muros; accion=confirmar las agrega (todas o las de 'numeros'). accion=quitar quita agregadas (por numero, o todas) y accion=listar las muestra. Medida: la que diga el ingeniero ('15x25'); si no, la más usada en el plano.",
    parameters: {type: "object", properties: {
      accion: {type: "string", enum: ["agregar", "proponer", "confirmar", "quitar", "listar"]},
      seleccion: {type: "boolean", description: "agregar: en lo que el ingeniero seleccionó en el dibujo"},
      eje: {type: "string", description: "agregar: eje donde va (ej. '2')"},
      entre: {type: "array", items: {type: "string"}, description: "agregar: los dos ejes que limitan el tramo (ej. ['A','B'])"},
      distancia: {type: "number", description: "agregar: metros desde el primer eje de 'entre' (por defecto, al medio)"},
      seccion: {type: "string", description: "Medida, ej. '15x25' (cm) o '0.15x0.25' (m)"},
      numeros: {type: "array", items: {type: "integer"}, description: "confirmar o quitar: números de la lista"},
    }, required: ["accion"]},
    async run(args, ctx) {
      const lista = columnetasAgregadasDe(ctx);
      if (args.accion === "listar") {
        return {ok: true, sinCambios: true, mensaje: lista.length ? `Columnetas que agregaste: ${lista.map((c, i) => `${i + 1}) ${medidaTexto([Math.min(c.b, c.h), Math.max(c.b, c.h)])} ${lugar(c, ctx)}`).join("; ")}.` : "No has agregado columnetas: las del plano son las que trae la arquitectura."};
      }
      if (args.accion === "quitar") {
        if (!lista.length) return {ok: true, sinCambios: true, mensaje: "No hay columnetas agregadas que quitar."};
        const quitar = args.numeros?.length ? new Set(args.numeros) : null;
        const quedan = quitar ? lista.filter((_, i) => !quitar.has(i + 1)) : [];
        if (quedan.length === lista.length) return {ok: false, error: `No hay columnetas con esos números: van del 1 al ${lista.length}.`};
        guardarColumnetasAgregadas(ctx, quedan);
        return rehacer(ctx, `Quité ${lista.length - quedan.length} columneta(s) agregada(s).`);
      }
      let p;
      try { p = planta(ctx); } catch (error) { return {ok: false, error: `No pude leer la planta: ${error?.message ?? error}`}; }
      const existentes = [...(p.e.listaColumnetas ?? []), ...lista];
      if (args.accion === "confirmar") {
        const propuestas = ctx.memoria.columnetasPropuestas ?? [];
        if (!propuestas.length) return {ok: false, error: "No hay columnetas propuestas: pide «propón las columnetas que faltan» o dime dónde agregar una."};
        const elegidas = args.numeros?.length ? propuestas.filter((c) => args.numeros.includes(c.numero)) : propuestas;
        if (!elegidas.length) return {ok: false, error: `No hay propuestas con esos números: van del 1 al ${propuestas.length}.`};
        const nuevas = elegidas.filter((c) => !ocupado(c, {columnas: p.e.columnas, columnetas: existentes}, 0.05)).map(({numero, tipo, ...c}) => c);
        delete ctx.memoria.columnetasPropuestas;
        guardarColumnetasAgregadas(ctx, [...lista, ...nuevas]);
        return rehacer(ctx, `Agregué ${nuevas.length} columneta(s) de ${medidaTexto([Math.min(nuevas[0].b, nuevas[0].h), Math.max(nuevas[0].b, nuevas[0].h)])} que confirmaste.`);
      }
      const m = medidaDe(args, existentes);
      if (m.error) return {ok: false, error: m.error};
      if (args.accion === "proponer") {
        const habituales = proponerColumnetas({tramos: p.tramos, columnas: p.e.columnas, columnetas: existentes}, {medida: m.medida});
        // E.070 20.1b (exigido): columnas de confinamiento a lo sumo cada 2 × la altura entre soleras y 5 m.
        // Se cuentan las habituales ya propuestas, para no duplicar donde una de ellas ya corta el paño.
        const niveles = ctx.memoria?.modeloEstructural?.niveles || 1;
        const alt = alturaDePiso(ctx, niveles);
        const murosA = murosDeAlbanileria(p.tramos, {confinantes: [...p.e.columnas, ...existentes]});
        const sep = separacionDeConfinamiento(murosA, [...p.e.columnas, ...existentes, ...habituales], {alturaEntreSoleras: alt.h});
        const porSeparacion = sep.fuera.flatMap((s) => s.nuevas).filter((q) => !ocupado(q, {columnas: p.e.columnas, columnetas: [...existentes, ...habituales]}, 0.2))
          .map((q) => ({tipo: `separación mayor de ${sep.limite.toFixed(2)} m (E.070 20.1b)`, ...columnetaEn(q, m.medida, q.d)}));
        const propuestas = [...habituales, ...porSeparacion].map((c, i) => ({...c, numero: i + 1}));
        try { ctx.borrarGeneracion?.(CLAVE_PROPUESTA); } catch { /* sin marcas previas */ }
        if (!propuestas.length) { delete ctx.memoria.columnetasPropuestas; return {ok: true, sinCambios: true, mensaje: "No encontré encuentros ni extremos de muros sin columna o columneta: no propongo ninguna."}; }
        ctx.memoria.columnetasPropuestas = propuestas;
        // Marcas en rojo sobre la arquitectura, numeradas; se borran al confirmar o al rehacer.
        // Color explícito: sin él la entidad queda «por bloque» y el visor la pinta blanca.
        const prim = propuestas.flatMap((c) => [pline(L.PROPUESTA, c.contorno.map((q) => [q.x, q.y]), true), circle(L.PROPUESTA, [c.x, c.y], 0.35), text(L.PROPUESTA, [c.x + 0.45, c.y + 0.45], String(c.numero), 0.25)].map((q) => ({...q, color: 1})));
        const xs = propuestas.map((c) => c.x), ys = propuestas.map((c) => c.y), k = p.k;
        try {
          ctx.iniciarGeneracion?.(CLAVE_PROPUESTA);
          ctx.draw(prim, "Agente: columnetas propuestas", {unitsPerMeter: k, zoom: {x0: (Math.min(...xs) - 2) * k, y0: (Math.min(...ys) - 2) * k, x1: (Math.max(...xs) + 2) * k, y1: (Math.max(...ys) + 2) * k}});
          ctx.cerrarGeneracion?.(CLAVE_PROPUESTA);
        } catch { /* sin dibujo: la lista basta */ }
        const porTipo = (t) => propuestas.filter((c) => c.tipo === t).map((c) => c.numero);
        return {ok: true, mensaje: [`Propongo ${propuestas.length} columneta(s) de ${medidaTexto(m.medida)} (${m.fuente}), marcadas en rojo y numeradas en la planta:`,
          ...[...new Set(propuestas.map((c) => c.tipo))].map((t) => `- ${t}: ${porTipo(t).join(", ")}`),
          `Las de separación las exige la E.070 (20.1b, con altura entre soleras ${alt.h.toFixed(2)} m: ${alt.fuente}); esquinas, encuentros y extremos son los lugares habituales del confinamiento. Decide tú: «confirma» (todas), «confirma 1, 3, 5» o pídeme otra medida.`].join("\n")};
      }
      // agregar
      let punto = null, d = null, donde = "";
      if (args.seleccion) {
        const ids = new Set(ctx.seleccion?.() ?? []);
        if (!ids.size) return {ok: false, error: "No hay nada seleccionado: marca en el dibujo el muro (o el punto) donde va la columneta y vuelve a pedírmelo."};
        const ents = [...(ctx.entidadesDelAgente?.() ?? []), ...(ctx.entidadesDelUsuario?.() ?? [])].filter((e) => ids.has(e.objectId));
        const cajas = ents.map((e) => e.geometricExtents).filter((x) => x?.min && Number.isFinite(x.min.x));
        if (!cajas.length) return {ok: false, error: "No pude ubicar lo seleccionado: selecciona una línea del muro."};
        const c = {x: (Math.min(...cajas.map((x) => x.min.x)) + Math.max(...cajas.map((x) => x.max.x))) / 2, y: (Math.min(...cajas.map((x) => x.min.y)) + Math.max(...cajas.map((x) => x.max.y))) / 2};
        const r = puntoDePlanta(c, {k: p.k, ubicaciones: ctx.memoria.ubicacionesPlanos ?? []});
        if (r.error) return {ok: false, error: r.error};
        punto = r.punto; donde = r.donde === "arquitectura" ? "donde marcaste en la arquitectura" : `donde marcaste en «${r.donde}»`;
      } else if (args.eje) {
        const r = puntoEntreEjes(p.e.ejesNombrados ?? [], args.eje, args.entre ?? [], Number.isFinite(args.distancia) ? args.distancia : null);
        if (r.error) return {ok: false, error: r.error};
        punto = r.punto; d = r.d; donde = `en el eje ${args.eje} entre ${args.entre.join(" y ")}${Number.isFinite(args.distancia) ? ` a ${args.distancia.toFixed(2)} m de ${args.entre[0]}` : " (al medio)"}`;
      } else {
        return {ok: false, error: "Dime dónde: selecciona el muro en el dibujo, o «en el eje 2 entre A y B». También puedo proponer las que faltan."};
      }
      const muro = ubicarEnMuro(punto, p.tramos);
      if (muro.error) return {ok: false, error: `Ahí ${muro.error}: una columneta confina un muro. Marca sobre el muro.`};
      const nueva = columnetaEn(muro.centro, m.medida, muro.d ?? d);
      if (ocupado(nueva, {columnas: p.e.columnas, columnetas: existentes}, 0.05)) return {ok: false, error: "Ahí ya hay una columna o columneta."};
      guardarColumnetasAgregadas(ctx, [...lista, nueva]);
      return rehacer(ctx, `Agregué una columneta de ${medidaTexto(m.medida)} (${m.fuente}) ${donde}, centrada en el muro.`);
    },
  },
];
