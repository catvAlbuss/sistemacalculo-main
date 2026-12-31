import {remedioAxial} from "../diseno/axialColumna.js";
// Estado de uso de lo que generó el agente: qué está calculado, qué es dato del ingeniero, qué es supuesto
// y qué no cumple. Es la compuerta que dice hasta dónde se puede usar; determinista, sin IA. Nunca dice
// «apto para construir»: los planos los firma un ingeniero civil colegiado (E.060 1.2.1.2).
//   NO_USAR   hay algo que no cumple o no coincide: corregir antes de seguir.
//   (Una parte «no aplica» no cuenta para el nivel: solo existe con la marca de estructura liviana.)
//   BORRADOR  se apoya en supuestos o le falta el análisis: sirve para predimensionar.
// El paso siguiente, «PARA CONSTRUCCIÓN», lo declara el ingeniero colegiado en agente/skills/emision.js.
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
export function estadoDeUso({modelo = null, datos = {}, coherencia = null, encimados = 0, fueraDeLamina = [], revision = null, dudas = [], conAnalisis = true, auditoria = null} = {}) {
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
  // Estructura liviana: solo con la marca explícita del modelo (`estructuraLiviana.postes`, que pone la plantilla cuando
  // supone postes sin columnas de concreto). «No aplica» no da por resuelto nada: lo que falta de los postes, de su
  // cimentación y de su anclaje sale aquí y niega el sello. Sin la marca, lo vacío es «falta».
  const L = modelo.estructuraLiviana?.postes?.length > 0 ? modelo.estructuraLiviana : null, NO_APLICA = "no aplica: estructura liviana supuesta";
  if (L) {
    const definidos = !vacio(L.material) && !vacio(L.seccion), p0 = L.postes[0], ejesL = [...new Set(L.postes.map((p) => p?.eje).filter(Boolean))];
    const donde = `${L.postes.length} ${L.postes.length === 1 ? "poste" : "postes"}${ejesL.length ? ` (ejes ${ejesL.slice(0, 6).join(", ")})` : ""}`;
    add("Postes de la estructura liviana", definidos ? "dato" : "supuesto", definidos ? `${donde}: ${L.material}, ${L.seccion}` : `${donde}${p0?.b > 0 && p0?.h > 0 ? ` de ${Number(p0.b).toFixed(2)}x${Number(p0.h).toFixed(2)} m en la arquitectura` : ""}, sin material o sin sección: no están diseñados`, definidos ? null : "dime el material y la sección, o «columnas de 0.25x0.25 en los cruces» si son de concreto");
    const resuelto = (x) => x?.cumple === true && ["calculado", "dato del ingeniero"].includes(x.fuente);
    const sin = [["cimentacion", "la cimentación"], ["anclaje", "el anclaje"], ["levantamiento", "el levantamiento por viento"]].filter(([q]) => !resuelto(L[q]));
    if (sin.some(([q]) => L[q]?.cumple === false)) add("Cimentación y anclaje de los postes", "no cumple", `${donde}: no pasa ${sin.filter(([q]) => L[q]?.cumple === false).map(([, t]) => t).join(", ")}`, "agranda la cimentación o el anclaje");
    else if (sin.length) add("Cimentación y anclaje de los postes", "falta", `${donde}: sin cálculo ni dato de ${sin.map(([, t]) => t).join(", ")}`, "da el diseño de los postes y su cimentación, o pide columnas de concreto");
    else add("Cimentación y anclaje de los postes", "calculado", `${donde}: cimentación, anclaje y levantamiento por viento verificados`);
  }
  if (!(Number(c.hz) > 0) || !(Number(c.df) > 0)) add("Hz y Df", L && c.tipo === "liviana" ? "no aplica" : "falta", L && c.tipo === "liviana" ? NO_APLICA : "el modelo no trae el peralte o la profundidad de la cimentación", L && c.tipo === "liviana" ? null : suelos);
  else add("Hz y Df", sinProf ? "supuesto" : "dato", `Hz ${Number(c.hz ?? 0).toFixed(2)} m, Df ${Number(c.df ?? 0).toFixed(2)} m`, sinProf ? suelos : null);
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
  if (!ref.length) add("Columnas y placas", L ? "no aplica" : "falta", L ? NO_APLICA : "el modelo no trae columnas ni placas con su acero", L ? null : "revisa la planta leída o dime dónde van las columnas");
  else if (malas.length) add("Columnas y placas", "no cumple", `${malas.map((r) => r.tipo).join(", ")}: la demanda pasa su capacidad`, "cambia la sección o el acero");
  else add("Columnas y placas", todas ? "calculado" : "supuesto", ver.length ? `${ver.length} de ${ref.length} tipos verificados en Análisis Estructural` : "acero mínimo (1 %), sin análisis sísmico", todas ? null : ANALISIS);

  // Estribos de columnas de pórtico (E.060 21.6.4), calculados por tipo en diseno/estribosColumna.js.
  const est = ref.filter((r) => r.estribado), estMal = est.filter((r) => !r.estribado.cumple);
  if (estMal.length) add("Estribos de columnas", "no cumple", estMal.slice(0, 3).map((r) => `${r.tipo}${r.estribado.fuente === "ingeniero" ? " (los puso el ingeniero)" : ""}: ${r.estribado.fallas.join("; ")}`).join(". "), estMal[0].estribado.propuesta ? `usa los de la norma: ${estMal.map((r) => `${r.tipo} ${r.estribado.propuesta}`).join("; ")}` : "agranda la columna");
  else if (est.length) add("Estribos de columnas", "calculado", `${est.length} tipos con separación, longitud y acero de confinamiento de la E.060 21.6.4${est.every((r) => r.estribado.cortante) ? " y cortante por capacidad de la 21.6.5" : ""}`);

  // Columna fuerte – viga débil (E.060 21.6.2), nudo por nudo en diseno/columnaFuerte.js. Con placas (muros o dual tipo I) no rige.
  const nu = modelo.nudos;
  if (nu?.malos?.length) add("Columna fuerte – viga débil", "no cumple", nu.propuestas.map((p) => `${p.tipo}: ${p.nudos} nudos, el peor ${p.peor.razon.toFixed(2)} en ${p.peor.eje} (pide 1.20, E.060 21.6.2)`).join("; "), nu.propuestas.map((p) => `${p.tipo}: ${p.texto}`).join("; "));
  else if (nu?.total) add("Columna fuerte – viga débil", nu.axial === "análisis" ? "calculado" : "supuesto", `${nu.exigidos ? `${nu.exigidos} de ${nu.total} nudos la exigen y cumplen` : `ninguno de los ${nu.total} nudos la exige (Pu ≤ 0.1 f'c Ag, E.060 21.6.2.1)`}${nu.debiles ? `; en ${nu.debiles} la columna es más débil que las vigas: conviene ${nu.sugerencias.map((p) => `${p.tipo}: ${p.texto}`).join("; ")}` : ""}${nu.axial === "análisis" ? "" : "; con la carga axial de gravedad, sin la del sismo: con ella un nudo puede pasar a exigirla"}`, nu.axial === "análisis" ? null : ANALISIS);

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
    // La viga en que se apoya la escalera (diseno/vigaEscalera.js): por gravedad, así que aquí no hay sismo aproximado que valga.
    const conE = todasV.filter((v) => v.escalera), malE = conE.filter((v) => v.escalera.cumple === false), lugarV = (v) => `eje ${v.eje} ${(v.entre ?? []).join("–")}`;
    if (malE.length) add("Viga que recibe la escalera", "no cumple", [...new Set(malE.map((v) => `${lugarV(v)} (${v.b.toFixed(2)}x${v.h.toFixed(2)})${v.escalera.motivos?.length ? `: ${v.escalera.motivos.join("; ")}` : ""}`))].join(". "), malE.every((v) => v.escalera.propuesta) ? `propuesta: ${[...new Set(malE.map((v) => `${lugarV(v)} de ${v.escalera.propuesta.b.toFixed(2)}x${v.escalera.propuesta.h.toFixed(2)}`))].join(", ")}` : "cambia la sección o pon otra viga bajo la llegada");
    else if (conE.length) add("Viga que recibe la escalera", "calculado", `${[...new Set(conE.map(lugarV))].join(", ")}: con la reacción de la escalera por gravedad${conE.some((v) => v.escalera.ladoSupuesto) ? "; no se sabe por qué lado llega y se cargaron los dos" : ""}`);
    if ((modelo.plantas ?? []).some((p) => p.losa?.escalerasSinViga > 0)) add("Apoyo de la escalera", "supuesto", "no reconocí una viga por donde la escalera llega al piso: su carga no está en ninguna viga", "dime en qué viga o muro se apoya");
    const sec = todasV.filter((v) => !v.eje), malSec = sec.filter((v) => v.secundaria?.cumple === false), conSec = sec.filter((v) => v.secundaria?.cumple);
    if (malSec.length) add("Vigas chatas, de volado y cumbrera", "no cumple", `${malSec.length} de ${sec.length} no pasan flexión o cortante`, "cambia la sección");
    else if (sec.length) add("Vigas chatas, de volado y cumbrera", conSec.length === sec.length ? "calculado" : "supuesto", conSec.length === sec.length ? `${sec.length} diseñadas por gravedad` : "sección y armado del despacho");
  }
  else add("Vigas", L ? "no aplica" : "falta", L ? NO_APLICA : "el modelo no trae vigas", L ? null : "revisa la planta leída o dime qué ejes llevan viga");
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

  // Viga canal: mientras falte la reacción de la cubierta metálica, su cálculo no está completo.
  const plantas = modelo.plantas?.length ? modelo.plantas : [{vigas: modelo.vigas, losa: modelo.losa, losas: modelo.losa ? 1 : 0}];
  const nombrePlanta = (p, i) => p.nombre ?? (i === plantas.length - 1 ? "techo" : p.niveles > 1 ? "pisos típicos" : `piso ${i + 1}`);
  const canales = plantas.flatMap((p, i) => (p.vigas ?? []).filter((v) => v.canal).map((v) => ({...v, planta: nombrePlanta(p, i)})));
  if (canales.length) {
    const sin = canales.filter((v) => v.pendiente), ejesDe = (vs) => [...new Set(vs.map((v) => `eje ${v.eje} (${v.planta})`))].join(", ");
    if (sin.length) add("Viga canal", "falta", `${ejesDe(sin)}: falta la ${[...new Set(sin.map((v) => v.pendiente))].join("; ")}; está calculada sin ella`, "pide esa reacción a quien diseña la estructura metálica y vuelve a generar");
    else if (canales.some((v) => v.canal.acero?.cumple !== true)) add("Viga canal", canales.some((v) => v.canal.acero?.cumple === false) ? "no cumple" : "falta", `${ejesDe(canales.filter((v) => v.canal.acero?.cumple !== true))}: el labio o el ala no tienen un acero que cumpla`, "aumenta el espesor del ala");
    else add("Viga canal", "calculado", `${ejesDe(canales)}: núcleo, labio y ala, con la reacción de la cubierta`);
  }

  // Aleros sin viga de borde: solo valen con la losa comprobada sin ella (diseno/bordeAlero.js).
  const bordes = plantas.flatMap((p, i) => {
    if (!(p.losas > 0) || !p.losa) return [];
    if (!Array.isArray(p.losa.bordesSinViga)) return p.losa.alero > 0 ? [{planta: nombrePlanta(p, i), motivos: ["la planta no trae la comprobación de sus aleros"]}] : [];
    return p.losa.bordesSinViga.map((q) => ({...(q ?? {}), planta: nombrePlanta(p, i)}));
  });
  if (bordes.length) {
    const comprobado = (q) => q.estado === "cumple" && q.Mu > 0 && q.Vn > 0;
    const texto = (q) => `${q.eje ? `eje ${q.eje}` : "alero"} (${q.planta})${q.motivos?.length ? `: ${q.motivos.join("; ")}` : ""}`;
    const mal = bordes.filter((q) => q.estado === "no cumple"), sin = bordes.filter((q) => q.estado !== "no cumple" && !comprobado(q));
    const conViga = mal.find((q) => q.viga?.cumple), arreglo = conViga ? `agrega una viga de borde de ${conViga.viga.b.toFixed(2)}x${conViga.viga.h.toFixed(2)} m, o haz maciza la losa del alero` : "agrega una viga de borde o haz maciza la losa del alero";
    if (mal.length) add("Borde de alero sin viga", "no cumple", [...mal, ...sin].slice(0, 4).map(texto).join(". "), arreglo);
    else if (sin.length) add("Borde de alero sin viga", "falta", sin.slice(0, 4).map((q) => texto({...q, motivos: q.motivos?.length ? q.motivos : ["sin comprobación de la losa"]})).join(". "), "vuelve a generar con las cargas de la losa, o agrega una viga de borde");
    else add("Borde de alero sin viga", "calculado", `${bordes.length} ${bordes.length === 1 ? "borde" : "bordes"} (${bordes.map((q) => `${q.eje ? `eje ${q.eje}` : "alero"}, ${q.planta}`).join("; ")}): la losa cumple sola en flexión, cortante y peralte`);
  }

  // Piezas dibujadas con su mínimo pero sin el diseño por agua, terreno o uso: no se puede construir con ellas.
  const cist = (modelo.cisternas ?? []).filter((q) => q.porVerificar), trib = (modelo.tribunas ?? []).filter((q) => q.porVerificar);
  if (cist.length) add("Cisterna", cist.some((q) => q.cumple === false) ? "no cumple" : "supuesto", `${cist.length === 1 ? "sus muros" : `${cist.length} cisternas: sus muros`}, fondo y losa van con el acero mínimo, sin el empuje del agua y del suelo${cist.some((q) => q.pendientes?.length) ? ` (${[...new Set(cist.flatMap((q) => q.pendientes ?? []))].slice(0, 3).join("; ")})` : ""}`, "diseña la cisterna con el estudio de suelos y el nivel de agua");
  const axiales = modelo.axialColumnas ?? [], pasadas = axiales.filter((x) => !x.cumple);
  if (pasadas.length) add("Carga axial de columnas", "no cumple", `${pasadas.map((x) => `${x.tipo} en ${x.eje}: Pu = ${x.Pu.toFixed(0)} t y resiste ${x.phiPn.toFixed(0)} t; ${remedioAxial(x)}`).slice(0, 6).join("; ")} (E.060 10.3.6, solo gravedad)`, "agranda esas columnas: «la columna C-1 de 0.40x0.60»");
  else if (axiales.length) add("Carga axial de columnas", "supuesto", `con ${Math.max(...axiales.map((x) => x.pisos))} piso(s) cargando, la más exigida usa el ${Math.round(axiales[0].razon * 100)} % de su capacidad; falta el sismo`, "envía las reacciones del Análisis Estructural");
  const pss = modelo.porticosSinSotano;
  if (pss) add("Pórticos bajo tierra", "falta", `los pórticos empiezan en ±0.00 y no muestran ${[...pss.niveles.map((n) => String(n.nombre).toLowerCase()), ...(pss.pisoElevado ? [`el piso +${Number(pss.pisoElevado).toFixed(2)}`] : [])].join(", ")}; esas columnas y vigas no están calculadas con su carga`, "no se puede sellar hasta dibujar y calcular esos niveles");
  // Lo que depende del sótano y sigue abierto aunque el muro y los pórticos se resuelvan (EDIFICIO 9).
  const cotasS = (modelo.sotanos ?? []).map((q) => q.cota).filter(Number.isFinite), pisoHondo = cotasS.length ? Math.min(...cotasS) : null;
  if (pisoHondo !== null && Number(c.df) > 0 && -Number(c.df) > pisoHondo) add("Cimentación y sótano", "no cumple", `Df = ${Number(c.df).toFixed(2)} m queda por encima del piso más profundo (${pisoHondo.toFixed(2)} m)`, "da en Datos del proyecto un Df por debajo de ese piso, con el estudio de suelos");
  const largosSin = (modelo.murosSinColumneta ?? []).filter((m) => m.largo > 5.005); // 5.00 m justos cumplen
  if (largosSin.length) add("Columnetas en muros largos", "falta", `${largosSin.map((m) => `eje ${m.eje}: ${Number(m.largo).toFixed(2)} m`).join(", ")} de muro sin columneta en medio (E.070 20.1b: hasta 5 m)`, "pide en el chat «propón columnetas» y confírmalas");
  const sueltos = modelo.vigas?.length ? (modelo.cimientoCorrido?.tramos ?? []).filter((t) => !t.eje && !t.concreto && t.largo >= 2.5) : [];
  if (sueltos.length) add("Muros fuera de eje", "supuesto", `${sueltos.length} de 2.50 m o más (el mayor, ${Math.max(...sueltos.map((t) => t.largo)).toFixed(2)} m) no tienen elevación con sus columnetas y su solera`, "confirma su arriostre con el detalle de tabiquería (E.070)");
  if (modelo.sotanos?.length && !modelo.huecosSotanoConfirmados) add("Huecos de las losas sobre sótanos", "supuesto", "rampa, ductos y doble altura no están confirmados", "confírmalos con la arquitectura");
  if (modelo.muroSotano?.porVerificar) add("Muro de sótano", "supuesto", `e = ${Number(modelo.muroSotano.espesor ?? 0).toFixed(2)} m sin verificar con el empuje del terreno`, suelos);
  if (trib.length) add("Tribuna o gradería", trib.some((q) => q.cumple === false) ? "no cumple" : "supuesto", `${trib.length} ${trib.length === 1 ? "tramo" : "tramos"} con el predimensionamiento por gravedad, por verificar`, "verifica la gradería con su sobrecarga y el sismo");
  if (modelo.tanqueElevado?.porDisenar) add("Tanque elevado", "falta", `${modelo.tanqueElevado.area ? `${Number(modelo.tanqueElevado.area).toFixed(2)} m² en planta: ` : ""}losa, vigas y muros sin diseñar con el peso del agua`, "diseña el tanque o quítalo del encargo");

  // El metrado, auditado contra sí mismo (metrado/auditoria.js): concreto y acero de las mismas piezas.
  if (auditoria) {
    const graves = auditoria.filter((a) => a.nivel === "alto");
    if (graves.length) add("Metrado", "no cumple", graves.slice(0, 3).map((a) => `${a.fila}: ${a.problema}`).join("; "), "revísalo antes de comprar");
    else add("Metrado", "calculado", "concreto y acero de cada elemento coinciden");
  }

  // Lo dibujado contra el modelo (laminas/coherenciaVigas.js): sección, barras y largo de cada viga.
  const difV = modelo.coherenciaVigas?.diferencias ?? [];
  if (difV.length) add("Vigas: planos y metrado", "no cumple", difV.slice(0, 3).map((d) => d.texto).join(" ") + (difV.length > 3 ? ` Y ${difV.length - 3} más.` : ""), "vuelve a generar las láminas");
  else if (modelo.coherenciaVigas?.tramos) add("Vigas: planos y metrado", "calculado", `${modelo.coherenciaVigas.tramos} tramos con la misma sección, acero y largo en pórticos, cortes y metrado`);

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
