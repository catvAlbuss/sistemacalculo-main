// Cambiar un elemento puntual de la estructura: se rediseña, se redibuja, se metra y va al modelo de
// análisis con la medida del ingeniero. La medida se respeta: si no cumple, se dice (no se agranda sola).
import {agregarCambio, cambiosDe, claveCruce, destino, guardarCambios, medidas, mismoCruce, nombreEje, textoCambio} from "../cambiosElementos.js";
import {orientacionColumna} from "../../analisis/orientacionColumna.js";
import {aumentosDe} from "../../analisis/holguraPlacas.js";
import {leerEstructura, rehacerLaminas} from "./estructuraPlano.js";
import {firmaRigidez, holgurasDelPlano} from "./analisisEstructural.js";
import {registrarEvento} from "../../aprendizaje/registro.js";

const hoy = () => new Date().toISOString().slice(0, 10);
const r3 = (v) => Math.round(v * 1000) / 1000;
const secc = (b, h) => `${b.toFixed(2)}x${h.toFixed(2)}`;

// Lo que el agente había propuesto para el elemento antes del cambio ({b, h, luz?}) o null.
export function propuestaDelElemento(c, modelo) {
  if (!modelo) return null;
  if (c.elemento === "viga") {
    const v = (modelo.plantas ?? []).flatMap((p) => p.vigas ?? []).find((q) => !q.fija && q.b && q.h && nombreEje(q.eje) === nombreEje(c.eje)
      && (!c.entre || c.entre.every((n) => (q.entre ?? []).map(nombreEje).includes(nombreEje(n)))));
    return v ? {b: v.b, h: v.h, ...(v.largo ? {luz: r3(v.largo)} : {})} : null;
  }
  if (c.elemento === "viga_cimentacion") { const v = (modelo.cimentacion?.vigas ?? [])[0]; return v?.b && v?.h ? {b: v.b, h: v.h} : null; }
  if (c.elemento === "zapata") {
    const z = (modelo.cimentacion?.zapatas ?? []).find((q) => (q.ejes ?? []).some((x) => (c.cruces ?? []).some((y) => mismoCruce(x, y))));
    return z?.B && z?.L ? {b: z.B, h: z.L} : null;
  }
  const col = (modelo.columnas ?? []).find((q) => (c.cruces ?? []).some((x) => mismoCruce(x, q.eje)));
  return col?.b && col?.h ? {b: col.b, h: col.h} : null;
}

// Evento de aprendizaje de un cambio de medida (registro.js → AgenteAprendizajeController, clave "elemento").
export function eventoDeCambio(c, modeloAntes, rasgos = {}) {
  const p = propuestaDelElemento(c, modeloAntes);
  return {tipo: "correccion", clave: "elemento", tipoElemento: c.elemento, valor: secc(c.b, c.h), propuesto: p ? secc(p.b, p.h) : null,
    contexto: {b: c.b, h: c.h, ...(p ? {bPropuesto: p.b, hPropuesto: p.h, ...(p.luz ? {luz: p.luz} : {})} : {}),
      ...(Number(modeloAntes?.niveles) > 0 ? {niveles: Number(modeloAntes.niveles)} : {}), ...(c.cruces?.length ? {cruces: c.cruces.length} : {})},
    rasgos: rasgos ?? {}};
}

const RANGO = {viga: [0.1, 1.5], columna: [0.15, 6], zapata: [0.4, 12], viga_cimentacion: [0.15, 2]};
const enEje = (c, n) => String(c.eje ?? "").split("/").map(nombreEje).includes(nombreEje(n));

// El pedido con sus elementos ubicados en el plano, o {error} con lo que sí hay.
export function resolverCambio(args, ctx, estructura) {
  const columnas = estructura.columnas ?? [], ejes = (estructura.ejesNombrados ?? []).map((e) => e.nombre);
  const [b, h] = args.seccion ? medidas(args.seccion) ?? [] : [Number(args.b), Number(args.h)];
  if (!(b > 0 && h > 0)) return {error: "Dime la medida (ej. 30x60)."};
  const [min, max] = RANGO[args.elemento] ?? [];
  if (!min) return {error: `No sé cambiar «${args.elemento}». Puedo cambiar vigas, columnas o placas, zapatas y vigas de cimentación.`};
  if ([b, h].some((v) => v < min || v > max)) return {error: `${b.toFixed(2)}x${h.toFixed(2)} m está fuera de lo que se dibuja para ese elemento (${min} a ${max} m por lado).`};
  if (args.elemento === "viga_cimentacion") {
    if (ctx.memoria?.modeloEstructural?.cimentacion?.tipo === "platea") return {error: "La cimentación es platea: no lleva vigas de cimentación. Si quieres zapatas con vigas, pide «usa zapatas»."};
    return {cambio: {elemento: "viga_cimentacion", b, h}};
  }
  if (args.elemento === "viga") {
    const eje = ejes.find((n) => nombreEje(n) === nombreEje(args.eje));
    if (!eje) return {error: `No encuentro el eje «${args.eje ?? ""}» en la planta. Los ejes son: ${ejes.join(", ")}.`};
    const suyas = columnas.filter((c) => enEje(c, eje));
    if (suyas.length < 2) return {error: `En el eje ${eje} no hay dos columnas: no lleva viga de pórtico.`};
    const entre = args.entre?.length === 2 ? args.entre.map((n) => ejes.find((x) => nombreEje(x) === nombreEje(n))) : null;
    if (entre && (entre.some((n) => !n) || entre[0] === entre[1] || !entre.every((n) => suyas.some((c) => enEje(c, n))))) {
      return {error: `En el eje ${eje} hay columnas en ${suyas.map((c) => String(c.eje).split("/").find((n) => nombreEje(n) !== nombreEje(eje)) ?? c.eje).join(", ")}: dime entre cuáles va la viga.`};
    }
    const planta = ["techo", "entrepiso"].includes(args.planta) ? args.planta : null;
    if (planta === "entrepiso" && (ctx.memoria?.modeloEstructural?.niveles ?? 2) < 2) return {error: "El módulo es de un piso: no tiene entrepiso."};
    return {cambio: {elemento: "viga", b, h, eje, ...(entre ? {entre} : {}), ...(planta ? {planta} : {})}};
  }
  if (args.elemento === "zapata" && ctx.memoria?.modeloEstructural?.cimentacion?.tipo === "platea") return {error: "La cimentación es platea: no hay zapatas. Si las quieres, pide «usa zapatas» y luego dime su medida."};
  // Columnas y zapatas: por cruce de ejes o por el tipo que muestra la lámina.
  const pedidos = args.cruces?.length ? args.cruces : args.cruce ? [args.cruce] : [];
  let elegidas = [];
  if (args.tipo) {
    const t = String(args.tipo).toUpperCase().replace(/\s+/g, "");
    if (args.elemento === "zapata") {
      const z = (ctx.memoria?.modeloEstructural?.cimentacion?.zapatas ?? []).filter((q) => q.tipo === t), cruces = z.flatMap((q) => q.ejes ?? []);
      elegidas = columnas.filter((c) => cruces.some((x) => mismoCruce(x, c.eje)));
    } else elegidas = columnas.filter((c) => c.tipo === t);
    if (!elegidas.length) return {error: `No hay ${args.elemento} «${t}». Hay: ${[...new Set(args.elemento === "zapata" ? (ctx.memoria?.modeloEstructural?.cimentacion?.zapatas ?? []).map((q) => q.tipo) : columnas.map((c) => c.tipo))].join(", ")}.`};
  } else {
    const faltan = pedidos.filter((x) => !columnas.some((c) => mismoCruce(c.eje, x)));
    if (!pedidos.length || faltan.length) return {error: `${faltan.length ? `No hay columna en ${faltan.join(", ")}.` : "Dime en qué cruce de ejes está (ej. B/3) o su tipo (ej. C1)."} Las columnas están en: ${columnas.map((c) => c.eje).join(", ")}.`};
    elegidas = columnas.filter((c) => pedidos.some((x) => mismoCruce(x, c.eje)));
  }
  for (const c of elegidas) {
    if (args.elemento === "zapata" && (b < c.b - 0.01 || h < c.h - 0.01)) return {error: `La zapata de ${b.toFixed(2)}x${h.toFixed(2)} m no cubre la columna ${c.tipo} de ${c.eje} (${c.b.toFixed(2)}x${c.h.toFixed(2)}).`};
    if (args.elemento === "columna" && (c.forma === "L" || c.forma === "T")) {
      if (!orientacionColumna(c).segura) return {error: `La ${c.tipo} de ${c.eje} tiene una sección irregular que no sé estirar: cámbiala en la arquitectura.`};
      if (Math.min(b, h) < (c.espesor ?? 0.2) + 0.05) return {error: `La ${c.tipo} de ${c.eje} es en ${c.forma} con espesor ${(c.espesor ?? 0).toFixed(2)} m: sus lados deben ser mayores que eso.`};
    }
  }
  return {cambio: {elemento: args.elemento, b, h, cruces: elegidas.map((c) => c.eje)}};
}

// Qué dice el diseño del elemento ya cambiado (lo que quedó en el modelo dibujado).
export function verificacion(c, modelo) {
  const v = (lista, nombre) => {
    if (!lista.length) return "No lo encontré en lo dibujado.";
    const mal = lista.filter((q) => (q.armado ? q.armado.cumple === false : q.cumple === false)), avisos = [...new Set(mal.flatMap((q) => q.armado?.avisos ?? q.avisos ?? []))];
    return mal.length ? `NO CUMPLE: ${mal.length} de ${lista.length} ${nombre}${avisos.length ? ` (${avisos.slice(0, 3).join("; ")})` : ""}. Respeté tu medida: cámbiala o confírmala.` : lista.every((q) => q.armado || q.cumple) ? `Cumple ${lista.every((q) => !q.armado || q.armado.fuente === "análisis") && modelo?.cimentacion?.reacciones ? "con las fuerzas del análisis" : "con las cargas de gravedad; falta el sismo"} (${lista.length} ${nombre}).` : "Quedó sin diseño: faltan sus cargas.";
  };
  if (c.elemento === "viga") return v((modelo?.plantas ?? []).flatMap((p) => p.vigas ?? []).filter((q) => q.fija && nombreEje(q.eje) === nombreEje(c.eje) && Math.abs(q.b - c.b) < 0.006 && Math.abs(q.h - c.h) < 0.006), "tramo(s)");
  if (c.elemento === "viga_cimentacion") return v((modelo?.cimentacion?.vigas ?? []), "viga(s)");
  if (c.elemento === "zapata") {
    const suyas = (modelo?.cimentacion?.zapatas ?? []).filter((z) => (z.ejes ?? []).some((x) => c.cruces.some((y) => mismoCruce(x, y))));
    const unidas = suyas.filter((z) => (z.ejes ?? []).length > 1);
    return `${v(suyas, "zapata(s)")}${unidas.length ? ` Ojo: con esa medida se encima con su vecina y la dibujé combinada (${unidas.map((z) => z.ejes.join(" con ")).join("; ")}).` : ""}`;
  }
  const tipos = [...new Set((modelo?.columnas ?? []).filter((q) => c.cruces.some((x) => claveCruce(x) === claveCruce(q.eje))).map((q) => q.tipo))];
  return `Ahora es ${tipos.join(", ")} en el cuadro, con acero mínimo. Falta volver a analizar para saber si cumple.`;
}

export const ELEMENTOS_SKILLS = [
  {
    name: "cambiar_elemento",
    description: "Cambia la MEDIDA de un elemento puntual de la estructura y redibuja: una viga de un eje (o un tramo: entre A y C; o solo la del techo), una columna o placa (por cruce 'B/3' o por tipo 'C1'), una zapata (por cruce o tipo 'Z2') o las vigas de cimentación. Lo rediseña, actualiza planta, pórtico, cuadros, metrado y modelo, y dice si cumple. Úsalo para 'la viga del eje B es de 30x60', 'la columna B/3 de 40x50', 'agranda la zapata A/1 a 1.80x1.80', 'alarga la placa PL1 a 1.50x1.50'. accion 'quitar' vuelve a lo que propone el agente; 'listar' muestra los cambios hechos.",
    parameters: {type: "object", properties: {
      accion: {type: "string", enum: ["cambiar", "quitar", "listar"], description: "Por defecto, cambiar"},
      elemento: {type: "string", enum: ["viga", "columna", "zapata", "viga_cimentacion"], description: "Las placas son columna"},
      seccion: {type: "string", description: "Medida nueva como la dijo el ingeniero: '30x60' (cm) o '0.30x0.60' (m). Viga: ancho x peralte. Columna, placa y zapata: en X x en Y de la planta"},
      eje: {type: "string", description: "viga: el eje donde está"},
      entre: {type: "array", items: {type: "string"}, description: "viga: los dos ejes que la limitan, si es solo un tramo"},
      planta: {type: "string", enum: ["techo", "entrepiso"], description: "viga: solo si el ingeniero dijo en qué planta"},
      cruces: {type: "array", items: {type: "string"}, description: "columna o zapata: cruces de ejes ('B/3')"},
      tipo: {type: "string", description: "columna o zapata: tipo como en la lámina (C1, PL2, Z3), si no dijo el cruce"},
    }},
    async run(args, ctx) {
      const lista = cambiosDe(ctx);
      if (args.accion === "listar") return {ok: true, sinCambios: true, mensaje: lista.length ? `Cambios tuyos en esta estructura: ${lista.map(textoCambio).join("; ")}.` : "No hay cambios tuyos en elementos puntuales."};
      const rehacer = async (nueva, hecho, despues) => {
        const antes = {cambios: lista, ...Object.fromEntries(DEL_ANALISIS.map((k) => [k, ctx.memoria[k]]))};
        guardarCambios(ctx, nueva);
        // El análisis era de otra estructura: sus fuerzas y su acero ya no valen.
        const habiaAnalisis = despues.invalida && DEL_ANALISIS.some((k) => ctx.memoria[k]);
        if (habiaAnalisis) for (const k of DEL_ANALISIS) delete ctx.memoria[k];
        const r = await rehacerLaminas(ctx);
        if (!r) return {ok: true, mensaje: `${hecho} Aún no hay láminas: saldrán con este cambio.`};
        if (!r.ok) {
          guardarCambios(ctx, antes.cambios);
          for (const k of DEL_ANALISIS) if (antes[k] !== undefined) ctx.memoria[k] = antes[k];
          return {...r, ok: false, error: `No pude redibujar (${r.error ?? "error"}). No cambié nada.`};
        }
        const m = [`${hecho} Rehice las láminas${r.laminas?.length ? ` (${r.laminas.join(", ")})` : ""}.`, despues.texto?.() ?? "", habiaAnalisis ? "El análisis sísmico que habías aplicado era de la estructura anterior: lo quité. Vuelve a analizar." : ""].filter(Boolean).join("\n");
        if (r.igual || r.sinCambios) return {ok: true, sinCambios: true, mensaje: `${hecho} El dibujo ya estaba así: no cambió.`};
        return {ok: true, rehecho: true, laminas: r.laminas, avisos: (r.avisos ?? []).filter((a) => /NO cumple|combinada|no alcanz/i.test(a)).slice(0, 4), mensaje: `${m}${r.estadoDeUso ? `\nEstado de uso: ${r.estadoDeUso.titulo}.` : ""}`};
      };
      if (args.accion === "quitar") {
        if (!lista.length) return {ok: true, sinCambios: true, mensaje: "No hay cambios tuyos en elementos puntuales que quitar."};
        const quedan = args.elemento ? lista.filter((c) => !(c.elemento === args.elemento && (!args.eje || nombreEje(c.eje) === nombreEje(args.eje)) && (!args.cruces?.length || (c.cruces ?? []).some((x) => args.cruces.some((y) => mismoCruce(x, y)))))) : lista.slice(0, -1);
        const quitados = lista.filter((c) => !quedan.includes(c));
        if (!quitados.length) return {ok: true, sinCambios: true, mensaje: `No encontré ese cambio. Los que hay: ${lista.map(textoCambio).join("; ")}.`};
        return rehacer(quedan, `Quité tu cambio (${quitados.map(textoCambio).join("; ")}): vuelve a lo que propongo.`, {invalida: quitados.some((c) => ["viga", "columna"].includes(c.elemento))});
      }
      let estructura = ctx.memoria?.estructura;
      if (!estructura?.columnas?.length) { try { estructura = leerEstructura(ctx, "", null); } catch (error) { return {ok: false, error: `No pude leer la planta: ${error?.message ?? error}`}; } }
      const r = resolverCambio(args, ctx, estructura);
      if (r.error) return {ok: false, error: r.error.replace(/\.$/, "")};
      // Con la fecha: va al cuadro de revisiones de las láminas.
      const c = {...r.cambio, fecha: hoy()};
      const modeloAntes = ctx.memoria?.modeloEstructural ?? null;
      const mio = lista.findLast((q) => destino(q) === destino(c));
      const hecho = await rehacer(agregarCambio(lista, c), `Cambié la ${textoCambio(c)}.`.replace("Cambié la vigas", "Cambié las vigas").replace(/Cambié la (columnas|zapatas)/, "Cambié las $1"),
        {invalida: ["viga", "columna"].includes(c.elemento), texto: () => verificacion(c, ctx.memoria.modeloEstructural)});
      // La corrección es un dato para aprender a dimensionar (pendiente hasta que la apruebe un revisor):
      // lo que había propuesto el agente, lo que puso el ingeniero y el contexto numérico del elemento.
      if (hecho.ok && !hecho.sinCambios) void registrarEvento(eventoDeCambio(c, modeloAntes, ctx.memoria?.propuesta?.rasgos)).catch(() => {});
      // Volver atrás: a la medida que él había puesto antes o, si no había, a lo que propone el agente.
      if (hecho.ok && !hecho.sinCambios) hecho.deshacer = {herramienta: "cambiar_elemento", texto: `Deshacer: ${textoCambio(c)}`, args: mio
        ? {accion: "cambiar", elemento: mio.elemento, seccion: `${mio.b}x${mio.h}`, ...(mio.eje ? {eje: mio.eje} : {}), ...(mio.entre ? {entre: mio.entre} : {}), ...(mio.planta ? {planta: mio.planta} : {}), ...(mio.cruces ? {cruces: mio.cruces} : {})}
        : {accion: "quitar"}};
      return hecho;
    },
  },
  {
    name: "aplicar_rigidez",
    description: "Aplica la propuesta que hizo Análisis Estructural para cumplir la deriva (alargar placas, peraltar vigas, agrandar columnas) y redibuja. Úsalo SOLO cuando el ingeniero la acepta.",
    parameters: {type: "object", properties: {}},
    async run(args = {}, ctx) {
      const modelo = ctx.memoria?.modeloEstructural, columnas = ctx.memoria?.estructura?.columnas ?? [], r2 = (x) => Math.round(x * 100) / 100;
      if (!modelo || !columnas.length) return {ok: false, error: "No hay una estructura dibujada a la que aplicarle la propuesta"};
      const propuesta = args.para ? args : ctx.memoria.propuestaRigidez, v = propuesta?.variante;
      if (!v || propuesta.para !== firmaRigidez(ctx)) return {ok: false, error: "No hay una propuesta vigente para esta estructura (ya se aplicó o cambió después del análisis). Vuelve a analizar y te propongo de nuevo"};
      const num = (k) => Math.min(1, Math.max(0, Number(v?.[k]) || 0));
      const nuevos = aumentosDe(holgurasDelPlano(ctx), {ex: num("ex"), ey: num("ey")}).map((p) => ({elemento: "columna", cruces: [p.eje], b: r2(p.b + p.dx), h: r2(p.h + p.dy)}));
      if (num("columnas") > 0) nuevos.push(...columnas.filter((c) => c.forma === "rectangular" && c.clase !== "placa").map((c) => ({elemento: "columna", cruces: [c.eje], b: r2(c.b + num("columnas")), h: r2(c.h + num("columnas"))})));
      if (num("vigas") > 0) {
        const plantas = modelo.plantas ?? [];
        plantas.forEach((p, i) => p.vigas?.filter((q) => q.eje && q.entre?.length === 2).forEach((q) => {
          const entre = q.entre.map((cruce) => String(cruce).split("/").find((n) => nombreEje(n) !== nombreEje(q.eje)));
          if (entre.every(Boolean)) nuevos.push({elemento: "viga", eje: q.eje, entre, planta: i === plantas.length - 1 ? "techo" : "entrepiso", b: q.b, h: r2(q.h + num("vigas"))});
        }));
      }
      if (!nuevos.length) return {ok: false, error: "La propuesta no cambia ningún elemento de esta estructura"};
      const antes = cambiosDe(ctx), analisis = Object.fromEntries(DEL_ANALISIS.map((k) => [k, ctx.memoria[k]]));
      guardarCambios(ctx, nuevos.reduce(agregarCambio, antes));
      for (const k of DEL_ANALISIS) delete ctx.memoria[k];
      const r = await rehacerLaminas(ctx);
      if (!r?.ok) {
        guardarCambios(ctx, antes);
        for (const [k, x] of Object.entries(analisis)) if (x !== undefined) ctx.memoria[k] = x;
        return {ok: false, error: `No pude redibujar con la propuesta (${r?.error ?? "no hay láminas"}). No cambié nada`};
      }
      const deC = nuevos.filter((c) => c.elemento === "columna"), deV = nuevos.filter((c) => c.elemento === "viga");
      return {ok: true, rehecho: true, laminas: r.laminas,
        mensaje: [`Apliqué la propuesta y rehice las láminas${r.laminas?.length ? ` (${r.laminas.join(", ")})` : ""}.`, ...deC.slice(0, 12).map((c) => `· ${textoCambio(c)}`), deC.length > 12 ? `· y ${deC.length - 12} columnas más` : "", deV.length ? `· ${deV.length} tramos de viga ${Math.round(num("vigas") * 100)} cm más peraltados` : "",
          "Falta volver a analizar: hasta entonces no está verificada."].filter(Boolean).join("\n"),
        opciones: [{texto: "Volver a analizar y diseñar", herramienta: "ciclo_completo", args: {}, recomendada: true}]};
    },
  },
];
const DEL_ANALISIS = ["disenoColumnas", "reaccionesColumnas", "vigasAnalisis", "revisionAnalisis", "resultadosSismicos", "cortantesColumnas"];
