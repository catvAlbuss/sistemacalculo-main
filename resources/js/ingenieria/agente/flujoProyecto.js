// En qué va el proyecto y cuál es el siguiente paso, para que usar el agente sea simple: el panel
// muestra las etapas (plano → láminas → análisis → diseño → metrado → memoria), UN botón con lo siguiente y
// sugerencias según la etapa. Puro: lee la memoria del agente (ctx.memoria) y el estado de la lectura.

export const ETAPAS = [
  {id: "plano", titulo: "Plano"},
  {id: "laminas", titulo: "Láminas"},
  {id: "analisis", titulo: "Análisis"},
  {id: "diseno", titulo: "Diseño"},
  {id: "metrado", titulo: "Metrado"},
  {id: "memoria", titulo: "Memoria"},
];

// lectura: "vacio" | "leyendo" | "lista" | "parcial" | "no".
// Lo que solo tiene sentido con Análisis Estructural vinculado (casilla del panel).
export const DE_ANALISIS = new Set(["ciclo_completo", "aplicar_diseno", "abrir_analisis", "modelo_analisis"]);
export const accionesPara = (lista, conAnalisis = true) => (conAnalisis ? lista : lista.filter((a) => !DE_ANALISIS.has(a.herramienta)));

// conAnalisis: false = sin vincular con Análisis Estructural (plano → láminas → metrado). Si ya hay un
// análisis hecho o en curso, sus etapas se siguen mostrando.
// memoriaCalculo: true = este usuario ya puede sacar la memoria de cálculo; si no, su etapa se ve como «pronto».
export function estadoDelProyecto(memoria = {}, lectura = "vacio", {conAnalisis = true, memoriaCalculo = false} = {}) {
  const hecho = {
    plano: lectura === "lista" || lectura === "parcial",
    laminas: Boolean(memoria.modeloEstructural),
    analisis: Boolean(memoria.resultadosSismicos || memoria.revisionAnalisis),
    diseno: Boolean(memoria.disenoColumnas),
    metrado: Boolean(memoria.metrado),
    memoria: Boolean(memoria.memoriaCalculo),
  };
  const enCurso = {plano: lectura === "leyendo", analisis: Boolean(memoria.esperandoAnalisis) && !hecho.analisis};
  const vinculado = conAnalisis || hecho.analisis || hecho.diseno || Boolean(enCurso.analisis);
  const visibles = ETAPAS.filter((e) => vinculado || (e.id !== "analisis" && e.id !== "diseno"));
  const actual = visibles.find((e) => !hecho[e.id] && (memoriaCalculo || e.id !== "memoria"))?.id ?? null;
  return {
    hecho, enCurso, actual, conAnalisis: vinculado,
    etapas: visibles.map((e) => ({...e, estado: hecho[e.id] ? "hecho" : e.id === "memoria" && !memoriaCalculo ? "pronto" : enCurso[e.id] ? "en_curso" : e.id === actual ? "actual" : "pendiente"})),
  };
}

const A = {
  informe: {texto: "Leer la arquitectura y ver los criterios", herramienta: "informe_arquitectura", pedido: "Analiza la arquitectura", detalle: "Qué identifiqué, qué pide la norma, qué datos faltan y qué recomiendo, antes de dibujar."},
  todo: {texto: "Hacer todo: láminas, análisis y diseño", herramienta: "ciclo_completo", pedido: "Estructura y analiza", detalle: "Dibujo las láminas, las analizo en Análisis Estructural y aplico el diseño."},
  laminas: {texto: "Solo las láminas", herramienta: "plano_estructuras", pedido: "Genera las láminas de estructuras", detalle: "Cimentación, aligerado, pórticos y cuadros."},
  pasoAPaso: {texto: "Paso a paso", herramienta: "construir_estructura", pedido: "Construye la estructura paso a paso", detalle: "Te pregunto lo dudoso antes de dibujar."},
  analizar: {texto: "Analizar y diseñar", herramienta: "ciclo_completo", pedido: "Estructura y analiza", detalle: "Análisis sísmico, revisión E.030 y diseño de columnas en Análisis Estructural."},
  aplicar: {texto: "Aplicar el diseño a las láminas", herramienta: "aplicar_diseno", pedido: "Aplica el diseño", detalle: "Cuadro de columnas, cimentación y notas sísmicas con lo calculado."},
  metrado: {texto: "Sacar el metrado", herramienta: "metrar_estructura", pedido: "Saca el metrado de estructuras", detalle: "Partidas y Excel de lo dibujado."},
  memoria: {texto: "Memoria de cálculo", herramienta: "memoria_calculo", pedido: "Genera la memoria de cálculo", detalle: "En Word, con las mismas secciones y acero de las láminas y el metrado."},
  revisar: {texto: "Revisar como ingeniero", herramienta: "revisar_norma", pedido: "Revisa como ingeniero", detalle: "Los 15 puntos de la norma: qué cumple y qué falta."},
  aprender: {texto: "Aprende de mis correcciones", herramienta: "aprender_correcciones", pedido: "Aprende de mis correcciones", detalle: "Si corregiste la cimentación a mano, aprendo tu criterio."},
  resolver: {texto: "Resolver advertencias", herramienta: "resolver_pendientes", pedido: "Soluciona las advertencias", detalle: "Arreglo lo que la norma resuelve, vuelvo a verificar y te pregunto lo demás."},
  ordenar: {texto: "Ordenar la lámina", herramienta: "revisar_laminas", pedido: "Revisa las láminas", args: {corregir: true}, detalle: "Textos encimados y fuera de lámina."},
  estado: {texto: "¿En qué vamos?", herramienta: "estado_proyecto", pedido: "¿En qué vamos?"},
};

// El botón grande: lo que conviene hacer ahora (null = esperar o abrir un plano).
export function siguientePaso(memoria = {}, lectura = "vacio", {disenoPendiente = false, conAnalisis = true, memoriaCalculo = false} = {}) {
  const e = estadoDelProyecto(memoria, lectura, {conAnalisis, memoriaCalculo});
  // Después del metrado: la memoria de cálculo, si el usuario ya la tiene habilitada.
  const alFinal = () => (memoriaCalculo && !e.hecho.memoria ? {...A.memoria, alternativas: [A.revisar]} : {...A.revisar, alternativas: [A.aprender]});
  if (lectura === "vacio" || lectura === "no") return {texto: "Abre la arquitectura (DWG) para empezar", herramienta: null, detalle: lectura === "no" ? "Este plano no se puede estructurar: revisa los detalles de la lectura." : "Archivo ▸ Abrir, y el agente la lee sola."};
  if (lectura === "leyendo") return {texto: "Leyendo el plano…", herramienta: null, detalle: "Ejes, columnas, muros y textos."};
  if (!e.conAnalisis) {
    if (!e.hecho.laminas && !memoria.informeArquitectura) return {...A.informe, alternativas: [A.laminas, A.pasoAPaso]};
    if (!e.hecho.laminas) return {...A.laminas, alternativas: [A.pasoAPaso]};
    if (!e.hecho.metrado) return {...A.metrado, alternativas: [A.revisar]};
    return alFinal();
  }
  // Antes de dibujar, el informe de lectura (qué se identificó, norma, datos, recomendación).
  if (!e.hecho.laminas && !memoria.informeArquitectura) return {...A.informe, alternativas: [A.todo, A.laminas]};
  if (!e.hecho.laminas) return {...A.todo, alternativas: [A.laminas, A.pasoAPaso]};
  if (e.enCurso.analisis && !disenoPendiente) return {texto: "Analizando en Análisis Estructural…", herramienta: null, detalle: "Cuando vuelva el diseño, lo aplico solo a las láminas.", alternativas: [A.aplicar]};
  if (disenoPendiente || (e.hecho.analisis && !e.hecho.diseno)) return {...A.aplicar, alternativas: [A.revisar]};
  if (!e.hecho.analisis) return {...A.analizar, alternativas: [A.metrado, A.revisar]};
  if (!e.hecho.metrado) return {...A.metrado, alternativas: [A.revisar]};
  return alFinal();
}

// Sugerencias cortas junto al cuadro de texto (3–4, según la etapa).
export function sugerencias(memoria = {}, lectura = "vacio", {conAnalisis = true} = {}) {
  const e = estadoDelProyecto(memoria, lectura, {conAnalisis});
  if (!e.hecho.plano) return [];
  // Con algo que no cumple, lo primero es resolverlo.
  const resolver = e.hecho.laminas && memoria.estadoDeUso?.nivel === "NO_USAR" ? [A.resolver] : [];
  if (!e.conAnalisis) return e.hecho.laminas ? [...resolver, ...(e.hecho.metrado ? [] : [A.metrado]), A.revisar, A.ordenar, A.aprender, A.estado].slice(0, 4) : [A.laminas, A.pasoAPaso, A.estado];
  // El informe, cuando falta, ya es el botón grande: no se repite en las sugerencias.
  if (!e.hecho.laminas) return [A.todo, A.laminas, A.pasoAPaso, A.estado];
  const lista = [A.revisar, A.ordenar, A.aprender, A.estado];
  if (!e.hecho.analisis) lista.unshift(A.analizar);
  if (!e.hecho.metrado) lista.splice(1, 0, A.metrado);
  return [...resolver, ...lista].slice(0, 4);
}

// Acciones del menú inicial: las tres principales y el resto en «más acciones».
export const ACCIONES_PRINCIPALES = [A.todo, A.laminas, A.metrado, A.memoria];
export const MAS_ACCIONES = [A.pasoAPaso, {texto: "Proponer la estructura", herramienta: "proponer_estructura", pedido: "Analiza este plano y propón la estructura", detalle: "Qué estructura conviene y por qué, sin dibujar."}, A.revisar, A.ordenar, A.aplicar, A.aprender,
  {texto: "Justificar el diseño", herramienta: "justificar", pedido: "Justifica el diseño", detalle: "Cada decisión con su norma, de dónde salió y qué alternativas había."},
  {texto: "Norma por elemento", herramienta: "norma_elemento", pedido: "¿Qué pide la norma para cada elemento?", detalle: "E.060, ACI 318 y Eurocódigo 2 con el artículo leído en el texto."},
  {texto: "Abrir Análisis Estructural", herramienta: "abrir_analisis", pedido: "Abre análisis estructural", detalle: "Con el modelo que armé desde la arquitectura."}, A.resolver];
