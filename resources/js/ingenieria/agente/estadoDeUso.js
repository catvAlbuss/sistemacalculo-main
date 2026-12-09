// Estado de uso de lo que generó el agente: qué está calculado, qué es dato del ingeniero, qué es supuesto
// y qué no cumple. Es la compuerta que dice hasta dónde se puede usar; determinista, sin IA. Nunca dice
// «apto para construir»: los planos los firma un ingeniero civil colegiado (E.060 1.2.1.2).
//   NO_USAR   hay algo que no cumple o no coincide: corregir antes de seguir.
//   BORRADOR  se apoya en supuestos o le falta el análisis: sirve para predimensionar.
//   REVISAR   todo con dato o cálculo y sus verificaciones en regla: el ingeniero lo revisa y lo firma.

export const NIVELES_USO = {
  NO_USAR: "NO USAR TODAVÍA, hay puntos que no cumplen",
  BORRADOR: "BORRADOR, se apoya en supuestos",
  PREDIM: "PREDIMENSIONAMIENTO, el ingeniero lo verifica y lo firma",
  REVISAR: "LISTO PARA REVISIÓN Y FIRMA DEL INGENIERO",
};
const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
const ANALISIS = "Análisis Estructural ▸ Enviar diseño al agente";

// revision: el resumen de la revisión E.030 que llegó con el diseño ({texto, noCumple}); null = no hay análisis.
export function estadoDeUso({modelo = null, datos = {}, coherencia = null, encimados = 0, fueraDeLamina = [], revision = null, dudas = [], conAnalisis = true} = {}) {
  const partes = [];
  const add = (elemento, estado, detalle, accion = null) => partes.push({elemento, estado, detalle, ...(accion ? {accion} : {})});
  if (!modelo) return {nivel: "NO_USAR", titulo: NIVELES_USO.NO_USAR, partes: [{elemento: "Láminas", estado: "falta", detalle: "no hay láminas generadas"}]};
  const panel = "▤ Datos del proyecto", suelos = `${panel} (del estudio de suelos)`;

  // La planta que leyó el agente (analisis/fidelidad.js): si falta una columna, todo lo demás no vale.
  if (dudas.length) add("Lectura de la planta", "no cumple", `${dudas.slice(0, 4).join("; ")}${dudas.length > 4 ? ` y ${dudas.length - 4} más` : ""}`, "revisa las columnas y los ejes leídos contra la arquitectura");

  // Datos que solo puede dar el ingeniero.
  for (const [campo, nombre] of [["zona", "Zona sísmica"], ["suelo", "Perfil de suelo"], ["categoria", "Categoría de uso"]]) {
    if (vacio(datos[campo])) add(nombre, "supuesto", "no está en los datos del proyecto", panel); else add(nombre, "dato", String(datos[campo]));
  }
  const c = modelo.cimentacion ?? {}, sinProf = vacio(datos.hz) || vacio(datos.df), sinQ = vacio(datos.qadm);
  add("Hz y Df", sinProf ? "supuesto" : "dato", `Hz ${Number(c.hz ?? 0).toFixed(2)} m, Df ${Number(c.df ?? 0).toFixed(2)} m`, sinProf ? suelos : null);
  add("Capacidad del suelo (q adm)", sinQ ? "supuesto" : "dato", sinQ ? "sin estudio de suelos, usé 1.50 kg/cm²" : `${datos.qadm} kg/cm²`, sinQ ? suelos : null);

  // Cimentación.
  if (c.tipo === "zapatas") {
    const z = c.zapatas ?? [], mal = z.filter((x) => x.cumple === false), sin = z.filter((x) => x.cumple !== false && !(x.acero?.x && x.acero?.y));
    const conAnalisis = Boolean(c.reacciones) && c.reacciones.emparejadas === c.reacciones.total;
    if (mal.length) add("Zapatas", "no cumple", `${mal.length} de ${z.length} no pasan flexión, cortante o punzonamiento (${[...new Set(mal.map((x) => x.tipo).filter(Boolean))].slice(0, 6).join(", ")})`, "sube Hz o agranda la zapata");
    else if (!z.length || sin.length) add("Zapatas", "falta", `${sin.length} de ${z.length} sin acero`);
    else add("Zapatas", conAnalisis ? "calculado" : "supuesto", conAnalisis ? "acero y verificaciones con las reacciones del análisis" : "acero y verificaciones calculados con cargas por área tributaria, sin sismo", conAnalisis ? null : ANALISIS);
    const vc = c.vigas ?? [];
    if (vc.some((v) => v.armado?.cumple === false)) add("Vigas de cimentación", "no cumple", `${vc.filter((v) => v.armado?.cumple === false).length} de ${vc.length} no toman la excentricidad de sus zapatas`, "agranda la sección");
    else if (vc.length) { const todas = vc.every((v) => v.armado?.cumple); add("Vigas de cimentación", todas && conAnalisis ? "calculado" : "supuesto", todas ? `${vc.length} diseñadas con la excentricidad de sus zapatas${conAnalisis ? " y las reacciones del análisis" : ", con cargas por área tributaria"}` : "sección y armado del despacho, sin diseño por excentricidad", todas && conAnalisis ? null : ANALISIS); }
  } else if (c.tipo === "platea") {
    const conAnalisis = Boolean(c.reacciones) && c.reacciones.emparejadas === c.reacciones.total;
    if (c.platea?.cumple === false) add("Platea", "no cumple", c.platea.avisos.slice(0, 3).join("; "), "sube Hz, cambia la malla o amplía la platea");
    else add("Platea", c.platea && conAnalisis ? "calculado" : "supuesto", !c.platea ? "espesor y malla del despacho, sin diseño" : `presión, punzonamiento, cortante y flexión verificados ${conAnalisis ? "con las reacciones del análisis" : "con cargas por área tributaria, sin sismo"}`, c.platea && conAnalisis ? null : ANALISIS);
  }

  // Revisión E.030 (derivas, cortante mínimo, irregularidades) del análisis que se aplicó.
  if (!revision) add("Análisis sísmico", "supuesto", "sin análisis espectral ni revisión E.030", ANALISIS);
  else if (Number(revision.noCumple) > 0) add("Análisis sísmico", "no cumple", `la revisión E.030 tiene ${revision.noCumple} punto(s) que no cumplen${revision.texto ? `: ${String(revision.texto).slice(0, 160)}` : ""}`, "corrige la estructura y vuelve a analizar");
  else add("Análisis sísmico", "calculado", "análisis espectral con la revisión E.030 en regla");

  // Columnas y placas: verificadas en Análisis Estructural o con el acero mínimo.
  const ref = modelo.refuerzoColumnas ?? [], ver = ref.filter((r) => r.verificado), todas = ref.length > 0 && ver.length === ref.length;
  const malas = ver.filter((r) => r.verificado?.cumple === false || Number(r.verificado?.ratio) > 1);
  if (malas.length) add("Columnas y placas", "no cumple", `${malas.map((r) => r.tipo).join(", ")}: la demanda pasa su capacidad`, "cambia la sección o el acero");
  else add("Columnas y placas", todas ? "calculado" : "supuesto", ver.length ? `${ver.length} de ${ref.length} tipos verificados en Análisis Estructural` : "acero mínimo (1 %), sin análisis sísmico", todas ? null : ANALISIS);

  // Vigas y losas.
  const todasV = (modelo.plantas?.length ? modelo.plantas.flatMap((p) => p.vigas ?? []) : modelo.vigas ?? []);
  if (todasV.length) {
    // Las de los ejes se diseñan; chatas, cumbrera y volado van con el armado del despacho.
    // Con el sismo APROXIMADO (portal, sin análisis) una viga que cumple por gravedad y no alcanza con él no se
    // declara «no cumple»: la estimación es conservadora; lo decide el análisis.
    const con = todasV.filter((v) => v.armado), porSismoAprox = con.filter((v) => v.armado.cumple === false && v.sismoAproximado && v.cumpleGravedad);
    const mal = con.filter((v) => v.armado.cumple === false && !porSismoAprox.includes(v)), delAnalisis = con.filter((v) => v.armado.fuente === "análisis");
    const deEjes = todasV.filter((v) => v.eje);
    if (!mal.length && porSismoAprox.length) add("Vigas", "supuesto", `${porSismoAprox.length} de ${con.length} tramos (ejes ${[...new Set(porSismoAprox.map((v) => v.eje))].slice(0, 6).join(", ")}) cumplen por gravedad pero no alcanzan con el sismo aproximado (portal): verifícalos con el análisis`, ANALISIS);
    else if (mal.length) add("Vigas", "no cumple", `${mal.length} de ${con.length} tramos (ejes ${[...new Set(mal.map((v) => v.eje))].slice(0, 6).join(", ")}) no pasan flexión o cortante`, "cambia la sección");
    else if (con.length && con.length === deEjes.length && delAnalisis.length === con.length) add("Vigas", "calculado", `${con.length} tramos diseñados con las fuerzas del análisis`);
    else add("Vigas", "supuesto", !con.length ? "sección por luz y armado del despacho, sin diseño" : delAnalisis.length ? `${delAnalisis.length} de ${deEjes.length} tramos con las fuerzas del análisis; el resto, solo por gravedad` : `${con.length} tramos diseñados por gravedad y con el detalle sísmico mínimo; falta el sismo`, ANALISIS);
    const sec = todasV.filter((v) => !v.eje), malSec = sec.filter((v) => v.secundaria?.cumple === false), conSec = sec.filter((v) => v.secundaria?.cumple);
    if (malSec.length) add("Vigas chatas, de volado y cumbrera", "no cumple", `${malSec.length} de ${sec.length} no pasan flexión o cortante`, "cambia la sección");
    else if (sec.length) add("Vigas chatas, de volado y cumbrera", conSec.length === sec.length ? "calculado" : "supuesto", conSec.length === sec.length ? `${sec.length} diseñadas por gravedad` : "sección y armado del despacho");
  }
  const conLosa = (modelo.plantas ?? []).filter((p) => p.losas > 0), panos = conLosa.flatMap((p) => p.losa?.panos ?? []);
  if (panos.length) {
    const sin = panos.filter((p) => !p.armado).length, sinUso = vacio(datos.categoria) && (modelo.niveles ?? 1) > 1;
    if (sin) add("Viguetas del aligerado", "no cumple", `${sin} de ${panos.length} paños sin acero posible con ese espesor`, "aumenta el espesor o agrega una viga");
    else add("Viguetas del aligerado", sinUso ? "supuesto" : "calculado", `${panos.length} paños diseñados por flexión y cortante${sinUso ? " con sobrecarga de vivienda" : ""}`, sinUso ? panel : null);
  }
  const macizos = conLosa.flatMap((p) => p.losa?.panosMacizos ?? []);
  if (macizos.some((q) => q.cumple === false)) add("Losa maciza", "no cumple", `${macizos.filter((q) => q.cumple === false).length} de ${macizos.length} paños no pasan con ese espesor`, "aumenta el espesor");
  else if (conLosa.some((p) => p.losa?.maciza > 0)) {
    const todas = macizos.length > 0 && macizos.every((q) => q.cumple), sinUso = vacio(datos.categoria) && (modelo.niveles ?? 1) > 1;
    add("Losa maciza", todas && !sinUso ? "calculado" : "supuesto", todas ? `${macizos.length} paños diseñados por flexión y cortante${sinUso ? " con sobrecarga de vivienda" : ""}` : "acero por el ratio de las planillas del despacho, sin diseño");
  }

  // El dibujo.
  if (coherencia?.faltan?.length) add("Láminas", "no cumple", `el mensaje dice algo que no está dibujado: ${coherencia.faltan.slice(0, 4).join("; ")}`);
  if (encimados > 0) add("Presentación", "no cumple", `${encimados} par(es) de textos encimados`, "pídeme «ordena la lámina»");
  if (fueraDeLamina.length) add("Presentación", "no cumple", `se sale del marco: ${fueraDeLamina.join("; ")}`);

  // Sin vincular con Análisis Estructural (es opcional), lo que solo él verifica es predimensionamiento:
  // se dice una vez, no como una lista de pendientes que el ingeniero no puede resolver aquí.
  if (!conAnalisis) for (const p of partes) if (p.estado === "supuesto" && p.accion === ANALISIS) { p.estado = "predimensionado"; delete p.accion; }
  const hay = (...estados) => partes.some((p) => estados.includes(p.estado));
  const nivel = hay("no cumple", "falta") ? "NO_USAR" : hay("supuesto") ? "BORRADOR" : hay("predimensionado") ? "PREDIM" : "REVISAR";
  return {nivel, titulo: NIVELES_USO[nivel], partes};
}

// Para el chat: el nivel y, agrupado, lo que no cumple, lo supuesto (con cómo resolverlo) y lo calculado.
export function textoEstadoDeUso(e) {
  const de = (...estados) => e.partes.filter((p) => estados.includes(p.estado));
  const linea = (p) => `${p.elemento}: ${p.detalle}${p.accion ? ` → ${p.accion}` : ""}`;
  const mal = de("no cumple", "falta"), sup = de("supuesto"), cal = de("calculado"), pre = de("predimensionado");
  return [`Estado de uso: ${e.titulo}.`,
    ...(mal.length ? [`✗ No cumple: ${mal.map(linea).join("; ")}.`] : []),
    ...(sup.length ? [`◐ Supuesto, confírmalo: ${sup.map(linea).join("; ")}.`] : []),
    ...(pre.length ? [`Predimensionado, sin análisis sísmico: ${pre.map((p) => p.elemento).join(", ")}. Para verificarlo con sismo, activa «Vincular con Análisis Estructural».`] : []),
    ...(cal.length ? [`✓ Calculado: ${cal.map((p) => `${p.elemento} (${p.detalle})`).join("; ")}.`] : []),
    ...(e.nivel === "REVISAR" ? ["El ingeniero responsable lo revisa y lo firma."] : [])].join("\n");
}
