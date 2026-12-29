// El formulario «Corregir el plano» del panel: qué se puede corregir en ESTE plano y con qué herramienta.
// Sale de la estructura dibujada (memoria.modeloEstructural), así solo se ofrecen vigas, columnas y zapatas que
// existen. Aplicar va directo a la herramienta: sin IA, sin tokens y sin que el pedido se interprete distinto.
//
// grupo: {id, titulo, elementos: [{id, texto, actual, pedir: "seccion"|"numero"|"opcion"|"acero"|"texto", ejemplo, opciones?, armar(valor) → {herramienta, args, pedido}}]}

import {nombreEje} from "./cambiosElementos.js";

const m2 = (v) => Number(v).toFixed(2);
const seccion = (b, h) => `${m2(b)}x${m2(h)}`;
const natural = (a, b) => String(a).localeCompare(String(b), "es", {numeric: true});
const corregir = (decision, nombre, unidad = "") => (valor) => ({herramienta: "corregir_estructura", args: {decision, valor: String(valor)}, pedido: `${nombre}: ${valor}${unidad}`});
const dato = (clave, nombre, unidad = "") => (valor) => ({herramienta: "datos_proyecto", args: {[clave]: String(valor)}, pedido: `${nombre} = ${valor}${unidad}`});

// Los más repetidos primero: «0.30x0.60 (y otras 2)».
function secciones(vigas) {
  const n = new Map();
  for (const v of vigas) n.set(seccion(v.b, v.h), (n.get(seccion(v.b, v.h)) ?? 0) + 1);
  const l = [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return l.length > 1 ? `${l[0]} y otras ${l.length - 1}` : l[0];
}

export function correccionesPosibles(memoria = {}) {
  const m = memoria?.modeloEstructural;
  if (!m) return [];
  const grupos = [], agregar = (id, titulo, elementos) => { if (elementos.length) grupos.push({id, titulo, elementos}); };
  const vigas = (m.plantas ?? []).flatMap((p) => p.vigas ?? []).filter((v) => v.eje && v.b > 0 && v.h > 0);
  const ejes = [...new Set(vigas.map((v) => nombreEje(v.eje)))].sort(natural);
  agregar("vigas", "Vigas", ejes.map((eje) => ({id: `viga:${eje}`, texto: `Eje ${eje}`, actual: secciones(vigas.filter((v) => nombreEje(v.eje) === eje)), pedir: "seccion", ejemplo: "30x60",
    armar: (valor) => ({herramienta: "cambiar_elemento", args: {accion: "cambiar", elemento: "viga", eje, seccion: valor}, pedido: `La viga del eje ${eje} es de ${valor}`})})));
  const columnas = m.columnas ?? [], tipos = [...new Set(columnas.map((c) => c.tipo).filter(Boolean))].sort(natural);
  agregar("columnas", "Columnas y placas", [
    ...tipos.map((tipo) => { const c = columnas.find((x) => x.tipo === tipo), n = columnas.filter((x) => x.tipo === tipo).length; return {id: `tipo:${tipo}`, texto: `${tipo} (todas: ${n})`, actual: seccion(c.b, c.h), pedir: "seccion", ejemplo: "40x40",
      armar: (valor) => ({herramienta: "cambiar_elemento", args: {accion: "cambiar", elemento: "columna", tipo, seccion: valor}, pedido: `La columna ${tipo} es de ${valor}`})}; }),
    ...columnas.filter((c) => c.eje).map((c) => ({id: `columna:${c.eje}`, texto: `Cruce ${c.eje} (${c.tipo})`, actual: seccion(c.b, c.h), pedir: "seccion", ejemplo: "40x40",
      armar: (valor) => ({herramienta: "cambiar_elemento", args: {accion: "cambiar", elemento: "columna", cruces: [c.eje], seccion: valor}, pedido: `La columna ${c.eje} es de ${valor}`})})),
    {id: "estribos", texto: "Estribos", actual: null, pedir: "texto", ejemplo: '3/8": 1@0.05, 8@0.10, resto @0.20', armar: corregir("estribos", "Estribos de columnas")},
  ]);
  const cim = m.cimentacion ?? {}, zapatas = cim.zapatas ?? [];
  const tiposZ = [...new Set(zapatas.map((z) => z.tipo).filter(Boolean))].sort(natural);
  const acero = cim.platea?.acero;
  agregar("cimentacion", "Cimentación", [
    {id: "tipoCim", texto: "Tipo de cimentación", actual: zapatas.length && !cim.platea ? "zapatas" : "platea", pedir: "opcion", opciones: ["zapatas", "platea"], armar: corregir("cimentacion", "Cimentación")},
    {id: "acero", texto: "Acero", actual: acero ? `Ø${acero.barra} @${m2(acero.sep)}` : null, pedir: "texto", ejemplo: '5/8" @0.20', armar: corregir("aceroCimentacion", "Acero de la cimentación")},
    ...tiposZ.map((tipo) => { const z = zapatas.find((x) => x.tipo === tipo); return {id: `zapata:${tipo}`, texto: `Zapata ${tipo}`, actual: z.B && z.L ? seccion(z.B, z.L) : null, pedir: "seccion", ejemplo: "1.80x1.80",
      armar: (valor) => ({herramienta: "cambiar_elemento", args: {accion: "cambiar", elemento: "zapata", tipo, seccion: valor}, pedido: `La zapata ${tipo} es de ${valor}`})}; }),
    {id: "hz", texto: "Peralte Hz (m)", actual: cim.hz ? m2(cim.hz) : null, pedir: "numero", ejemplo: "0.60", armar: dato("hz", "Hz", " m")},
    {id: "df", texto: "Profundidad Df (m)", actual: cim.df ? m2(cim.df) : null, pedir: "numero", ejemplo: "1.50", armar: dato("df", "Df", " m")},
    {id: "cimientoCorrido", texto: "Cimiento corrido", actual: m.cimientoCorrido?.tramos?.length ? "sí" : "no", pedir: "opcion", opciones: ["sí", "no"], armar: corregir("cimientoCorrido", "Cimiento corrido bajo muros")},
  ]);
  const losa = (m.plantas ?? []).map((p) => p.losa).find((l) => l?.espesor);
  agregar("losa", "Losa y muros", [
    ...(losa ? [{id: "tipoLosa", texto: "Tipo de losa", actual: losa.panos?.length ? "aligerada" : "maciza", pedir: "opcion", opciones: ["aligerada", "maciza"], armar: corregir("losa", "Losa")},
      {id: "espesorLosa", texto: "Espesor de losa (m)", actual: m2(losa.espesor), pedir: "opcion", opciones: ["0.17", "0.20", "0.25", "0.30"], armar: corregir("espesorLosa", "Espesor de losa", " m")}] : []),
    {id: "espesorMuro", texto: "Muros de tabiquería", actual: null, pedir: "opcion", opciones: ["13 cm (soga)", "23 cm (cabeza)"], armar: corregir("espesorMuro", "Espesor de los muros de tabiquería")},
  ]);
  const fc = m.materiales?.fc ?? {}, deFc = (id, texto, actual) => ({id, texto, actual: actual ? String(actual) : null, pedir: "opcion", opciones: ["210", "245", "280", "350"], armar: corregir(id, `f'c de ${texto.replace(/^f'c /, "")}`, " kg/cm²")});
  agregar("concreto", "Concreto f'c (kg/cm²)", [deFc("fcColumnas", "f'c columnas", fc.columnas), deFc("fcVigas", "f'c vigas", fc.vigas), deFc("fcLosa", "f'c losa", fc.losa), deFc("fcCimentacion", "f'c cimentación", fc.cimentacion)]);
  return grupos;
}

// Lo que se escribió, ¿sirve para ese elemento? null si está bien; si no, qué falta.
export function errorDeCorreccion(elemento, valor) {
  const v = String(valor ?? "").trim();
  if (!v) return "Escribe el valor nuevo.";
  if (elemento.pedir === "seccion" && !/^\d+(?:[.,]\d+)?\s*(?:x|×|por)\s*\d+(?:[.,]\d+)?$/i.test(v)) return `Escribe las dos medidas, por ejemplo ${elemento.ejemplo}.`;
  if (elemento.pedir === "numero" && !(Number(v.replace(",", ".")) > 0)) return `Escribe un número, por ejemplo ${elemento.ejemplo}.`;
  return null;
}
