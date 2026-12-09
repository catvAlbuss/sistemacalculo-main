// Puente agente → Análisis Estructural: de la arquitectura leída (y las láminas ya generadas) al
// modelo de análisis (.e2k de ETABS) que abre el módulo de análisis — y ETABS, para contrastar.
import {modeloE2k} from "../../analisis/modeloE2k.js";
import {verificarContraPlano, textoConformidad} from "../../analisis/conformidadPlano.js";
import {aumentosDe, holguras} from "../../analisis/holguraPlacas.js";
import {cambiosDe} from "../cambiosElementos.js";
import {identidadDe, mismoPlano, nombreDelPlano} from "../identidadPlano.js";
import {vanosDesdeArquitectura} from "../../planos/porticoPlano.js";

export const MODELO_DEL_AGENTE = "novacad:modelo-analisis";
const RUTA_CICLO = "/software/etabs?desde=agente&auto=1";
// Lo escribe Análisis Estructural («Enviar diseño al agente», cad/engine/disenoAgente.js).
export const DISENO_DEL_AGENTE = "novacad:diseno-analisis";

// Una línea por tipo: lo que el cuadro va a dibujar y con qué respaldo.
export function textoDiseno(columnas) {
  return Object.values(columnas || {}).sort((a, b) => a.tipo.localeCompare(b.tipo, "es", {numeric: true})).map((t) => {
    if (!t.n) return `${t.tipo}: sin diseño (${t.sinDiseno} columna(s) sin armado o con forma no soportada).`;
    if (t.sinSolucion?.length) return `${t.tipo}: NO cumple ni con 4 % de cuantía (D/C ${t.ratio}) en ${t.sinSolucion.join(", ")}: hay que agrandar la sección.`;
    if (t.aumentado) return `${t.tipo}: subo a ${t.n}Ø${t.barra} (D/C ${t.ratioOriginal} con el mínimo → ${t.ratio}).`;
    return `${t.tipo}: el refuerzo del cuadro cumple (D/C máx. ${t.ratio}).`;
  });
}
const RUTA_ANALISIS = "/software/etabs?desde=agente";

const nombreArchivo = (ctx) => {
  const base = String(ctx.nombreDocumento?.() || ctx.memoria?.modeloEstructural?.proyecto || "modelo")
    .replace(/\.(dwg|dxf)$/i, "").replace(/\s*\(recuperado\)$/i, "").replace(/\s*-?\s*ARQUITECTURA\s*$/i, "");
  return `${base.replace(/[^\w\-]+/g, "_").replace(/^_+|_+$/g, "") || "modelo"}_analisis.e2k`;
};

import {revisarContraNorma, textoRevisorNorma} from "../../laminas/revisorNorma.js";
import {aplanarModelo} from "../../lectura/lectorPlano.js";

// Lo que cada placa puede alargarse sin tapar los vanos de la planta que se estructuró.
export function holgurasDelPlano(ctx) {
  const e = ctx.memoria?.estructura;
  if (!e?.columnas?.length) return [];
  let vanos = [];
  try {
    const p = ctx.readPlan(), k = e.escala ?? 1, c = e.caja, m = k;
    vanos = vanosDesdeArquitectura(p.itemsArquitectura ?? p.items, k).filter((v) => !c || (v.p.x * k > c.x0 - m && v.p.x * k < c.x1 + m && v.p.y * k > c.y0 - m && v.p.y * k < c.y1 + m));
  } catch { return []; } // sin la arquitectura no se sabe qué se taparía: no se propone
  return holguras({columnas: e.columnas, vanos});
}
const placasParaAnalisis = (ctx, lineas) => holgurasDelPlano(ctx).map((h) => ({linea: lineas.find((l) => l.eje === h.eje)?.linea, eje: h.eje, maxX: h.maxX, maxY: h.maxY})).filter((p) => p.linea && (p.maxX > 0 || p.maxY > 0));

// La propuesta vale solo para la estructura que se analizó: aceptarla dos veces no alarga dos veces.
export const firmaRigidez = (ctx) => JSON.stringify([(ctx.memoria?.estructura?.columnas ?? []).map((c) => [c.eje, Math.round(c.b * 100), Math.round(c.h * 100)]), cambiosDe(ctx)]).split("").reduce((h, x) => (Math.imul(h, 31) + x.charCodeAt(0)) | 0, 7).toString(36);

// La propuesta en palabras del ingeniero y los botones para aceptarla.
export function propuestaParaElIngeniero(p, ctx) {
  if (!p?.variante) return null;
  const d = (v) => Number(v).toFixed(4), derivas = `deriva X ${d(p.base.x)} → ${d(p.final.x)}, Y ${d(p.base.y)} → ${d(p.final.y)} (límite ${p.limite})`;
  const lista = holgurasDelPlano(ctx), aumentos = aumentosDe(lista, p.variante), v = p.variante;
  const placas = aumentos.map((a) => `${a.tipo} de ${a.eje}: ${a.b.toFixed(2)}x${a.h.toFixed(2)} → ${(a.b + a.dx).toFixed(2)}x${(a.h + a.dy).toFixed(2)}`);
  const otros = [v.vigas > 0 && `vigas ${Math.round(v.vigas * 100)} cm más peraltadas`, ...(v.columnas > 0 ? [...new Map((ctx.memoria.estructura?.columnas ?? []).filter((c) => c.forma === "rectangular" && c.clase !== "placa").map((c) => [`${c.tipo} ${c.b.toFixed(2)}x${c.h.toFixed(2)}`, c]))].map(([n, c]) => `columnas ${n} → ${(c.b + v.columnas).toFixed(2)}x${(c.h + v.columnas).toFixed(2)}`) : [])].filter(Boolean);
  const limitadas = lista.filter((x) => (v.ex > x.maxX + 1e-6 && x.limitaX && x.limitaX !== "es su espesor") || (v.ey > x.maxY + 1e-6 && x.limitaY && x.limitaY !== "es su espesor"));
  if (!p.cumple) return {texto: `No cumple la deriva y no encontré cómo con lo que hay: alargando las placas sin tapar vanos, peraltando vigas y agrandando columnas queda en ${derivas}. Hace falta agregar placas nuevas o cambiar el sistema; decídelo con el arquitecto.`, opciones: []};
  if (!placas.length && !otros.length) return null;
  return {
    texto: [`PROPUESTA para cumplir la deriva, probada con ${p.pruebas} análisis: ${derivas}.`, ...placas.map((x) => `· ${x}`), ...otros.map((x) => `· ${x}`),
      limitadas.length ? `Estas crecen menos o nada para no tapar un vano ni chocar: ${limitadas.slice(0, 5).map((x) => `${x.eje} (${[v.ex > x.maxX + 1e-6 && x.limitaX, v.ey > x.maxY + 1e-6 && x.limitaY].filter((t) => t && t !== "es su espesor").join(", ")})`).join("; ")}.` : "",
      "Cambia la arquitectura: confírmalo con el arquitecto antes de aceptar. Nada se cambia hasta que lo aceptes."].filter(Boolean).join("\n"),
    opciones: [{texto: "Acepto: aplicar y redibujar", herramienta: "aplicar_rigidez", args: {variante: v, para: firmaRigidez(ctx)}, recomendada: true}, {texto: "Dejar la estructura como está", herramienta: "estado_proyecto", args: {}}],
  };
}

export const ANALISIS_SKILLS = [
  {
    name: "revisar_norma",
    description: "Revisa las láminas del agente como lo haría el ingeniero revisor: 15 puntos de la norma (GE.020, E.060, E.030-2026 art. 9.2, E.050) con lo que cumple y lo que falta. Úsalo para 'revisa como ingeniero', 'revisa contra la norma', 'qué le falta a las láminas', 'checklist'.",
    parameters: {type: "object", properties: {}},
    async run(_args, ctx) {
      const entidades = ctx.entidadesDelAgente?.() ?? [];
      if (!entidades.length) return {ok: false, error: "No hay láminas del agente en el dibujo: genéralas primero.", opciones: [{texto: "Generar las láminas", herramienta: "plano_estructuras", args: {}}]};
      const textos = aplanarModelo(entidades).items.filter((i) => i.tipo === "texto").map((i) => i.texto);
      const r = revisarContraNorma(textos, {datos: ctx.datosProyecto?.() ?? {}});
      ctx.memoria.revisionNorma = r;
      return {ok: true, mensaje: textoRevisorNorma(r), puntaje: r.puntaje};
    },
  },
  {
    name: "modelo_analisis",
    description: "Arma el modelo de análisis estructural (.e2k de ETABS) desde la arquitectura leída: columnas, vigas y losas en sus ejes, pisos con sus alturas, cargas E.020, masa y espectro E.030, y combinaciones E.060. Lo descarga para ETABS y lo deja listo para abrir en Análisis Estructural. Úsalo para 'enviar a análisis', 'modelo para ETABS', 'exporta el .e2k', 'quiero analizar la estructura'.",
    parameters: {type: "object", properties: {
      R0: {type: "number", description: "Coeficiente básico de reducción sísmica (E.030 Tabla 7): 8 pórticos, 7 dual, 6 muros, 3 albañilería. Solo si el ingeniero lo indica."},
    }},
    async run(args = {}, ctx) {
      const modelo = ctx.memoria?.modeloEstructural, estructura = ctx.memoria?.estructura;
      if (!modelo || !estructura) {
        return {ok: false, error: "Primero necesito leer la arquitectura y armar la estructura (las láminas).",
          opciones: [{texto: "Generar las láminas", herramienta: "plano_estructuras", args: {}, recomendada: true}]};
      }
      const R0 = [3, 6, 7, 8].includes(Number(args.R0)) ? Number(args.R0) : 8;
      const nombre = nombreArchivo(ctx);
      const g = modeloE2k({estructura, modelo, datos: ctx.datosProyecto?.() ?? {}, nombre: nombre.replace(/\.e2k$/, ""), R0});
      // Lo que se calcula debe tener las medidas del plano: luces entre ejes contra las cotas del
      // arquitecto, niveles, forma y pendientes del techo, columnas. Si algo no coincide, no se envía.
      let plano = null;
      try { plano = ctx.readPlan?.() ?? null; } catch { /* sin dibujo abierto: sin verificación */ }
      const conformidad = plano ? verificarContraPlano({estructura, modelo, resumen: g.resumen, items: plano.itemsArquitectura ?? plano.items ?? [], cotas: plano.cotas ?? []}) : null;
      ctx.memoria.modeloAnalisis = {nombre, resumen: g.resumen, supuestos: g.supuestos, avisos: g.avisos, conformidad};
      if (conformidad?.noCumple.length) {
        // Con el porqué del modelo (ejes inclinados sin modelar, cumbrera sin nudos…), para corregirlo.
        return {ok: false, error: [textoConformidad(conformidad), g.avisos.length ? `Por qué: ${g.avisos.join(" ")}` : ""].filter(Boolean).join("\n"), conformidad: conformidad.verificaciones,
          resumen: `Modelo detenido: ${conformidad.noCumple.length} medida(s) no coinciden con el plano.`,
          opciones: [{texto: "Revisar las láminas", herramienta: "revisar_laminas", args: {}, recomendada: true}]};
      }
      // Queda para que Análisis Estructural lo abra (mismo sitio) y se descarga para ETABS.
      let listo = false;
      try { globalThis.localStorage?.setItem(MODELO_DEL_AGENTE, JSON.stringify({nombre, texto: g.texto, fecha: new Date().toISOString(), placas: placasParaAnalisis(ctx, g.lineas), plan: identidadDe(ctx)})); listo = true; } catch { /* sin almacenamiento: queda la descarga */ }
      try { ctx.descargarTexto?.(nombre, g.texto); } catch { /* sin panel */ }
      const r = g.resumen;
      const sismo = r.sismo ? `espectro E.030 (Z=${r.sismo.Z}, U=${r.sismo.U}, S=${r.sismo.S}, Tp=${r.sismo.Tp}, TL=${r.sismo.TL}, R=${r.sismo.R}) en X e Y` : "sin espectro (faltan zona o suelo)";
      return {
        ok: true,
        mensaje: [
          conformidad ? textoConformidad(conformidad) : "",
          `Armé el modelo de análisis ${nombre}: ${r.pisos} piso(s), ${r.columnas} columnas, ${r.vigas} vigas y ${r.losas} paños de losa; secciones ${r.secciones.join(", ")}; cargas CM/CV de la E.020, masa E.030 y ${sismo}; ${r.combinaciones.length} combinaciones E.060.`,
          "Lo descargué para ETABS y está listo para abrir en Análisis Estructural.",
          g.supuestos.length ? `Supuestos que debes confirmar: ${g.supuestos.join(" ")}` : "",
          g.avisos.length ? `Atención: ${g.avisos.join(" ")}` : "",
        ].filter(Boolean).join("\n"),
        resumen: `Modelo de análisis listo (${r.pisos} piso(s), ${r.columnas} columnas, ${r.vigas} vigas, ${r.losas} losas).`,
        supuestos: g.supuestos, avisos: g.avisos,
        opciones: listo ? [{texto: "Abrir en Análisis Estructural", herramienta: "abrir_analisis", args: {}, recomendada: true}] : [],
      };
    },
  },
  {
    name: "ciclo_completo",
    description: "Ciclo completo NovaCad + Análisis Estructural: arma (si faltan) las láminas, el modelo de análisis, abre Análisis Estructural en automático (análisis sísmico, revisión E.030, diseño de columnas) y, cuando vuelve el diseño, lo aplica a las láminas. Úsalo para 'estructura y analiza', 'haz todo el ciclo', 'diseña y dibuja', 'proceso completo'.",
    parameters: {type: "object", properties: {}},
    async run(args, ctx) {
      const pasos = [];
      if (!ctx.memoria?.modeloEstructural) {
        const plano = (await import("./estructuraPlano.js")).ESTRUCTURA_SKILLS.find((x) => x.name === "plano_estructuras");
        const r = await plano.run({}, ctx);
        if (!r.ok) return {...r, error: `No pude armar las láminas: ${r.error ?? "error"}`};
        pasos.push(`Láminas: ${(r.laminas ?? []).join(", ")}.`);
      }
      const modelo = await ANALISIS_SKILLS.find((x) => x.name === "modelo_analisis").run({}, ctx);
      if (!modelo.ok) return modelo;
      pasos.push(modelo.resumen);
      ctx.memoria.esperandoAnalisis = Date.now();
      const abierta = ctx.abrirPagina ? ctx.abrirPagina(RUTA_CICLO) : globalThis.open?.(RUTA_CICLO, "_blank");
      if (abierta === null) return {ok: false, error: "El navegador bloqueó la ventana de Análisis Estructural: permite las ventanas emergentes de este sitio y vuelve a pedirlo."};
      return {ok: true, mensaje: [...pasos, "Abrí Análisis Estructural en automático: analiza el sismo, revisa con la E.030 y diseña las columnas. Cuando termine, aplico aquí el diseño a las láminas (cuadro de columnas, zapatas y notas E.030 art. 9.2)."].join("\n"), resumen: "Ciclo en marcha en Análisis Estructural."};
    },
  },
  {
    name: "aplicar_diseno",
    description: "Trae el diseño verificado en Análisis Estructural (columnas diseñadas con las fuerzas del análisis sísmico) y rehace las láminas con ese armado: el cuadro de columnas, el metrado y el modelo usan el acero que cumple. Úsalo para 'aplica el diseño', 'trae el diseño del análisis', 'actualiza las láminas con el diseño'.",
    parameters: {type: "object", properties: {}},
    async run(args, ctx) {
      let paquete = null;
      try { paquete = JSON.parse(globalThis.localStorage?.getItem(DISENO_DEL_AGENTE) || "null"); } catch { /* sin almacenamiento */ }
      if (!paquete?.columnas || !Object.keys(paquete.columnas).length) {
        return {ok: false, error: "No hay un diseño enviado desde Análisis Estructural. Allí corre el análisis sísmico, abre Analizar ▸ Revisión del agente, pulsa «Diseñar todas las columnas» y luego «Enviar diseño al agente».",
          opciones: [{texto: "Abrir Análisis Estructural", herramienta: "abrir_analisis", args: {}}]};
      }
      // Los modelos de la versión 1 llevaban las columnas no cuadradas y las L/T sin su giro en planta:
      // sus derivas y ratios no valen. Los de la 2, las L de lados distintos con los ejes cambiados en el motor.
      if (!(Number(paquete.version) >= 3)) {
        return {ok: false, error: "El diseño guardado es de un análisis anterior, que tomaba mal la orientación o la rigidez de las columnas y placas en L: sus derivas y su acero no valen. Arma otra vez el modelo («envía a análisis»), analiza y envía el diseño.",
          opciones: [{texto: "Armar el modelo de análisis", herramienta: "modelo_analisis", args: {}, recomendada: true}]};
      }
      // El diseño se guarda en un solo lugar del navegador: puede ser del plano que se analizó antes.
      const plano = identidadDe(ctx);
      if (!mismoPlano(paquete.plan, plano)) {
        return {ok: false, error: `El diseño guardado es de otro plano (${nombreDelPlano(paquete.plan)}) y este es el ${nombreDelPlano(plano)}: no lo apliqué. Analiza este plano`,
          opciones: [{texto: "Analizar y diseñar este plano", herramienta: "ciclo_completo", args: {}, recomendada: true}]};
      }
      if (plano && !paquete.plan && !args?.confirmado) {
        return {ok: false, error: `El diseño guardado no dice de qué plano es${paquete.modelo ? ` (modelo «${paquete.modelo}»)` : ""}. Confirma que es de este (${nombreDelPlano(plano)}) antes de cambiar su acero`,
          opciones: [{texto: "Sí, es de este plano: aplicar", herramienta: "aplicar_diseno", args: {confirmado: true}}, {texto: "Analizar este plano", herramienta: "ciclo_completo", args: {}, recomendada: true}]};
      }
      ctx.memoria.disenoColumnas = paquete.columnas;
      ctx.memoria.reaccionesColumnas = Array.isArray(paquete.reacciones) && paquete.reacciones.length ? paquete.reacciones : null;
      ctx.memoria.vigasAnalisis = Array.isArray(paquete.vigas) && paquete.vigas.length ? paquete.vigas : null;
      ctx.memoria.revisionAnalisis = paquete.revision ?? null;
      ctx.memoria.cortantesColumnas = paquete.cortantesColumnas ?? null;
      ctx.memoria.resultadosSismicos = paquete.sismo ?? null;
      const lineas = textoDiseno(paquete.columnas);
      if (ctx.memoria.reaccionesColumnas) {
        const t = ctx.memoria.reaccionesColumnas.reduce((s, r) => ({pd: s.pd + r.pd, pl: s.pl + r.pl}), {pd: 0, pl: 0});
        lineas.push(`Reacciones de ${ctx.memoria.reaccionesColumnas.length} apoyos (CM ${t.pd.toFixed(1)} t, CV ${t.pl.toFixed(1)} t en total): con ellas se dimensionan las zapatas.`);
      }
      if (ctx.memoria.vigasAnalisis) lineas.push(`Fuerzas de ${ctx.memoria.vigasAnalisis.length} vigas (envolvente E.060 con sismo): con ellas se diseña el acero de cada tramo.`);
      const revision = paquete.revision?.texto ? `Revisión E.030: ${paquete.revision.texto}` : "";
      // Mismos pedidos de la última generación y sin volver a preguntar los datos: solo cambia el diseño.
      const r = await (await import("./estructuraPlano.js")).rehacerLaminas(ctx);
      if (!r) {
        return {ok: true, mensaje: ["Guardé el diseño del análisis; se aplicará al generar las láminas.", ...lineas, revision].filter(Boolean).join("\n"),
          opciones: [{texto: "Generar las láminas", herramienta: "plano_estructuras", args: {}, recomendada: true}]};
      }
      if (!r.ok) return {...r, error: `Guardé el diseño, pero no pude rehacer las láminas: ${r.error ?? "error"}`};
      // No cumplía la deriva y Análisis Estructural encontró con qué cumpliría: se ofrece, no se aplica sola.
      const propuesta = propuestaParaElIngeniero(paquete.propuestaRigidez, ctx);
      ctx.memoria.propuestaRigidez = propuesta?.opciones.find((o) => o.herramienta === "aplicar_rigidez")?.args ?? null;
      // Lo que dice el mensaje es lo que dibuja el cuadro (verificado contra el modelo recién armado).
      const dibujado = Object.fromEntries((ctx.memoria.modeloEstructural?.refuerzoColumnas ?? []).map((f) => [f.tipo, f.refuerzo]));
      const distintos = Object.values(paquete.columnas).filter((t) => t.aumentado && dibujado[t.tipo] && dibujado[t.tipo] !== `${t.n}Ø${t.barra}`);
      return {
        ...r, ok: true,
        mensaje: [`Apliqué el diseño de Análisis Estructural al cuadro de columnas, al metrado y al modelo:`, ...lineas, revision,
          distintos.length ? `Atención: ${distintos.map((t) => `${t.tipo} quedó dibujada con ${dibujado[t.tipo]}`).join(", ")}.` : "",
          r.mensaje ?? ""].filter(Boolean).join("\n"),
        ...(propuesta ? {resumen: `${propuesta.texto}\n${r.resumen ?? "Apliqué el diseño a las láminas."}`, ...(propuesta.opciones.length ? {opciones: propuesta.opciones} : {})} : {}),
      };
    },
  },
  {
    name: "abrir_analisis",
    description: "Abre Análisis Estructural con el modelo que armó modelo_analisis (en otra pestaña).",
    parameters: {type: "object", properties: {}},
    async run(_args, ctx) {
      let guardado = null;
      try { guardado = JSON.parse(globalThis.localStorage?.getItem(MODELO_DEL_AGENTE) || "null"); } catch { /* sin almacenamiento */ }
      if (guardado && !mismoPlano(guardado.plan, identidadDe(ctx))) return {ok: false, error: `El modelo pendiente es de otro plano (${nombreDelPlano(guardado.plan)}). Arma el de este`, opciones: [{texto: "Armar el modelo de este plano", herramienta: "modelo_analisis", args: {}, recomendada: true}]};
      if (!guardado) return {ok: false, error: "No hay un modelo de análisis pendiente. Pide primero \"envía a análisis\".", opciones: [{texto: "Armar el modelo de análisis", herramienta: "modelo_analisis", args: {}}]};
      const abierta = ctx.abrirPagina ? ctx.abrirPagina(RUTA_ANALISIS) : globalThis.open?.(RUTA_ANALISIS, "_blank");
      return abierta === null
        ? {ok: false, error: "El navegador bloqueó la ventana nueva. Permite las ventanas emergentes de este sitio o abre Análisis Estructural desde el menú y usa Archivo ▸ Importar .e2k con el archivo descargado."}
        : {ok: true, mensaje: "Abrí Análisis Estructural con el modelo. Revisa los supuestos, luego corre el análisis."};
    },
  },
];
