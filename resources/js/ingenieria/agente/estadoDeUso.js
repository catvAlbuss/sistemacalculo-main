// Estado de uso de lo que generó el agente: qué está calculado, qué es dato del ingeniero, qué es supuesto
// y qué no cumple. Es la compuerta que dice hasta dónde se puede usar; determinista, sin IA. Nunca dice
// «apto para construir»: los planos los firma un ingeniero civil colegiado (E.060 1.2.1.2).
//   NO_USAR   hay algo que no cumple o no coincide: corregir antes de seguir.
//   BORRADOR  se apoya en supuestos o le falta el análisis: sirve para predimensionar.
//   REVISAR   todo con dato o cálculo y sus verificaciones en regla: el ingeniero lo revisa y lo firma.

export const NIVELES_USO = {
  NO_USAR: "NO USAR TODAVÍA, hay puntos que no cumplen",
  BORRADOR: "BORRADOR, se apoya en supuestos",
  REVISAR: "LISTO PARA REVISIÓN Y FIRMA DEL INGENIERO",
};
const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
const ANALISIS = "Análisis Estructural ▸ Enviar diseño al agente";

export function estadoDeUso({modelo = null, datos = {}, coherencia = null, encimados = 0, fueraDeLamina = []} = {}) {
  const partes = [];
  const add = (elemento, estado, detalle, accion = null) => partes.push({elemento, estado, detalle, ...(accion ? {accion} : {})});
  if (!modelo) return {nivel: "NO_USAR", titulo: NIVELES_USO.NO_USAR, partes: [{elemento: "Láminas", estado: "falta", detalle: "no hay láminas generadas"}]};
  const panel = "▤ Datos del proyecto", suelos = `${panel} (del estudio de suelos)`;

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
    if ((c.vigas ?? []).length) add("Vigas de cimentación", "supuesto", "sección y armado del despacho, sin diseño por excentricidad", "Calcular zapatas");
  } else if (c.tipo === "platea") add("Platea", "supuesto", "espesor y malla del despacho, sin diseño con las reacciones", ANALISIS);

  // Columnas y placas: verificadas en Análisis Estructural o con el acero mínimo.
  const ref = modelo.refuerzoColumnas ?? [], ver = ref.filter((r) => r.verificado), todas = ref.length > 0 && ver.length === ref.length;
  const malas = ver.filter((r) => r.verificado?.cumple === false || Number(r.verificado?.ratio) > 1);
  if (malas.length) add("Columnas y placas", "no cumple", `${malas.map((r) => r.tipo).join(", ")}: la demanda pasa su capacidad`, "cambia la sección o el acero");
  else add("Columnas y placas", todas ? "calculado" : "supuesto", ver.length ? `${ver.length} de ${ref.length} tipos verificados en Análisis Estructural` : "acero mínimo (1 %), sin análisis sísmico", todas ? null : ANALISIS);

  // Vigas y losas.
  if ((modelo.vigas ?? []).length) {
    const todasVigas = modelo.vigas.every((v) => v.verificado);
    add("Vigas", todasVigas ? "calculado" : "supuesto", todasVigas ? "diseñadas con las fuerzas del análisis" : "sección por luz y armado del despacho, sin diseño con las fuerzas del análisis", todasVigas ? null : ANALISIS);
  }
  const conLosa = (modelo.plantas ?? []).filter((p) => p.losas > 0), panos = conLosa.flatMap((p) => p.losa?.panos ?? []);
  if (panos.length) {
    const sin = panos.filter((p) => !p.armado).length, sinUso = vacio(datos.categoria) && (modelo.niveles ?? 1) > 1;
    if (sin) add("Viguetas del aligerado", "no cumple", `${sin} de ${panos.length} paños sin acero posible con ese espesor`, "aumenta el espesor o agrega una viga");
    else add("Viguetas del aligerado", sinUso ? "supuesto" : "calculado", `${panos.length} paños diseñados por flexión y cortante${sinUso ? " con sobrecarga de vivienda" : ""}`, sinUso ? panel : null);
  }
  if (conLosa.some((p) => p.losa?.maciza > 0)) add("Losa maciza", "supuesto", "acero por el ratio de las planillas del despacho, sin diseño");

  // El dibujo.
  if (coherencia?.faltan?.length) add("Láminas", "no cumple", `el mensaje dice algo que no está dibujado: ${coherencia.faltan.slice(0, 4).join("; ")}`);
  if (encimados > 0) add("Presentación", "no cumple", `${encimados} par(es) de textos encimados`, "pídeme «ordena la lámina»");
  if (fueraDeLamina.length) add("Presentación", "no cumple", `se sale del marco: ${fueraDeLamina.join("; ")}`);

  const nivel = partes.some((p) => p.estado === "no cumple" || p.estado === "falta") ? "NO_USAR" : partes.some((p) => p.estado === "supuesto") ? "BORRADOR" : "REVISAR";
  return {nivel, titulo: NIVELES_USO[nivel], partes};
}

// Para el chat: el nivel y, agrupado, lo que no cumple, lo supuesto (con cómo resolverlo) y lo calculado.
export function textoEstadoDeUso(e) {
  const de = (...estados) => e.partes.filter((p) => estados.includes(p.estado));
  const linea = (p) => `${p.elemento}: ${p.detalle}${p.accion ? ` → ${p.accion}` : ""}`;
  const mal = de("no cumple", "falta"), sup = de("supuesto"), cal = de("calculado");
  return [`Estado de uso: ${e.titulo}.`,
    ...(mal.length ? [`✗ No cumple: ${mal.map(linea).join("; ")}.`] : []),
    ...(sup.length ? [`◐ Supuesto, confírmalo: ${sup.map(linea).join("; ")}.`] : []),
    ...(cal.length ? [`✓ Calculado: ${cal.map((p) => `${p.elemento} (${p.detalle})`).join("; ")}.`] : []),
    ...(e.nivel === "REVISAR" ? ["El ingeniero responsable lo revisa y lo firma."] : [])].join("\n");
}
