// "¿Qué pide la norma para una columna?", "compara E.060 con ACI y Eurocódigo en vigas", "revisa mis
// columnas con el ACI": el agente responde con los artículos leídos en el texto de cada reglamento
// (criterios/normasPorElemento.js) y, si ya hay láminas, comprueba las medidas dibujadas.

import {ladosDe} from "../../analisis/orientacionColumna.js";
import {CODIGOS, ELEMENTOS, codigoDe, elementoDe, textoNorma, verificarElemento} from "../../criterios/normasPorElemento.js";

const m2 = (x) => Number(x).toFixed(2);
const esPlaca = (c) => c.clase === "placa" || /^PL/i.test(String(c.tipo ?? ""));

// Medidas de lo dibujado, por elemento: [{nombre, medidas}]. Solo lo que el modelo sabe; el resto
// queda sin comprobar (no se supone).
export function medidasDelModelo(modelo, elemento) {
  if (!modelo) return [];
  const unicos = (lista, clave) => [...new Map(lista.map((x) => [clave(x), x])).values()];
  if (elemento === "columna") {
    return unicos((modelo.columnas ?? []).map((c) => ({...c, ...ladosDe(c)})).filter((c) => c.b && c.h && !esPlaca(c)), (c) => `${c.tipo}|${m2(c.b)}x${m2(c.h)}`)
      .map((c) => ({nombre: `${c.tipo ?? "columna"} ${m2(c.b)}x${m2(c.h)}`, medidas: {b: c.b, h: c.h}}));
  }
  if (elemento === "muro") {
    return unicos((modelo.columnas ?? []).map((c) => ({...c, ...ladosDe(c)})).filter((c) => c.b && c.h && esPlaca(c)), (c) => `${c.tipo}|${m2(c.b)}x${m2(c.h)}`)
      .map((c) => ({nombre: `${c.tipo ?? "placa"} ${m2(c.b)}x${m2(c.h)}`, medidas: {t: c.espesor ?? Math.min(c.b, c.h), ...(modelo.alturaPiso ? {altura: modelo.alturaPiso} : {})}}));
  }
  if (elemento === "viga") {
    return unicos((modelo.vigas ?? []).filter((v) => v.b && v.h), (v) => `${m2(v.b)}x${m2(v.h)}`)
      .map((v) => ({nombre: `viga ${m2(v.b)}x${m2(v.h)}`, medidas: {b: v.b, h: v.h, ...(v.luz ? {luz: v.luz} : {})}}));
  }
  if (elemento === "losaAligerada" && modelo.losa?.espesor) {
    return [{nombre: `aligerado de ${m2(modelo.losa.espesor)} m`, medidas: {espesor: modelo.losa.espesor, ...(modelo.losa.luz ? {luz: modelo.losa.luz} : {})}}];
  }
  if (elemento === "zapata" && modelo.cimentacion?.hz) {
    const platea = modelo.cimentacion.tipo === "platea";
    return [{nombre: `${platea ? "platea" : "zapata"} Hz ${m2(modelo.cimentacion.hz)} m`, medidas: {hz: Number(modelo.cimentacion.hz)}}];
  }
  return [];
}

// Líneas "en tu proyecto": solo los puntos que se pudieron comprobar con lo dibujado.
export function revisionDelModelo(modelo, elemento, codigos) {
  const lineas = [];
  let noCumple = 0, comprobados = 0;
  for (const {nombre, medidas} of medidasDelModelo(modelo, elemento)) {
    for (const c of codigos) {
      const puntos = verificarElemento(elemento, medidas, c).filter((p) => p.cumple !== null);
      if (!puntos.length) continue;
      comprobados += puntos.length;
      noCumple += puntos.filter((p) => !p.cumple).length;
      lineas.push(`   – ${nombre} · ${c}: ${puntos.map((p) => `${p.cumple ? "cumple" : "NO CUMPLE"} ${p.tema.toLowerCase()} (${p.texto}; ${p.art})`).join("; ")}`);
    }
  }
  return {lineas, noCumple, comprobados};
}

const NOMBRES = {columna: "Columnas", viga: "Vigas", losaAligerada: "Losa aligerada", losaMaciza: "Losa maciza", zapata: "Zapatas y platea", muro: "Muros y placas", general: "Materiales y combinaciones"};

export const NORMAS_SKILLS = [
  {
    name: "norma_elemento",
    description: "Dice qué exige la norma para un elemento estructural (columna, viga, losa aligerada, losa maciza, zapata o platea, muro o placa, materiales y combinaciones) en la E.060 del Perú, el ACI 318 y el Eurocódigo 2, con el artículo leído en el texto de cada reglamento, y los compara. Si ya hay láminas, comprueba las medidas dibujadas. Úsala cuando pregunten qué pide una norma, por ACI o Eurocódigo, o por diferencias entre reglamentos; no cites artículos de memoria.",
    parameters: {type: "object", properties: {
      elemento: {type: "string", enum: Object.keys(ELEMENTOS), description: "Elemento estructural"},
      norma: {type: "string", enum: [...Object.keys(CODIGOS), "todas"], description: "Reglamento; 'todas' compara los tres"},
      texto: {type: "string", description: "La pregunta tal como la hizo el usuario (si no se sabe el elemento o la norma)"},
    }},
    async run(args = {}, ctx) {
      const elemento = elementoDe(args.elemento) ?? elementoDe(args.texto);
      const pedida = String(args.norma ?? "").trim();
      const codigo = pedida === "todas" ? null : codigoDe(pedida) ?? (/compar|diferenc|\bvs\b|versus|tres (normas|reglamentos)|todas/i.test(args.texto ?? "") ? null : codigoDe(args.texto));
      if (!elemento) {
        return {ok: true, consulta: true,
          mensaje: `Tengo leída la norma por elemento en tres reglamentos: ${Object.values(CODIGOS).map((c) => `${c.nombre}, ${c.edicion}`).join("; ")}. ¿De qué elemento?`,
          resumen: "¿De qué elemento quieres la norma?",
          opciones: Object.keys(ELEMENTOS).map((e) => ({texto: NOMBRES[e], herramienta: "norma_elemento", args: {elemento: e, norma: codigo ?? "todas"}}))};
      }
      const codigos = codigo ? [codigo] : Object.keys(CODIGOS);
      const partes = [textoNorma(elemento, codigo)];
      const rev = revisionDelModelo(ctx?.memoria?.modeloEstructural, elemento, codigos);
      if (rev.lineas.length) partes.push(`En tu proyecto (lo dibujado):\n${rev.lineas.join("\n")}`, "Solo comprobé lo que se puede medir en las láminas; cuantías, estribos y deflexiones se verifican con el diseño.");
      if (codigo && codigo !== "E.060") partes.push("El diseño del agente sigue la E.060; esto es una comparación, no un diseño con ese reglamento.");
      const otros = Object.keys(CODIGOS).filter((c) => c !== codigo);
      return {ok: true, elemento, norma: codigo ?? "todas", comprobados: rev.comprobados, noCumple: rev.noCumple,
        mensaje: partes.join("\n\n"),
        resumen: `${NOMBRES[elemento]} según ${codigo ?? "E.060, ACI 318 y Eurocódigo 2"}${rev.comprobados ? `: ${rev.noCumple ? `${rev.noCumple} punto(s) no cumplen` : "lo dibujado cumple lo comprobado"}` : ""}.`,
        opciones: [
          ...(codigo ? [{texto: "Comparar los tres reglamentos", herramienta: "norma_elemento", args: {elemento, norma: "todas"}}] : []),
          ...(codigo ? otros.map((c) => ({texto: `Ver ${CODIGOS[c].nombre}`, herramienta: "norma_elemento", args: {elemento, norma: c}})) : []),
          ...Object.keys(ELEMENTOS).filter((e) => e !== elemento).slice(0, codigo ? 2 : 4).map((e) => ({texto: NOMBRES[e], herramienta: "norma_elemento", args: {elemento: e, norma: codigo ?? "todas"}})),
        ]};
    },
  },
];
