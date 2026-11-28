// ¿Qué plano me dieron? Antes de estructurar, el agente reconoce qué tipo de dibujo abrió el cliente
// para no responder con un error técnico («no encontré ejes») a un plano que no es de arquitectura:
// un cuadro de vigas, las láminas de estructuras de otro ingeniero, instalaciones o un levantamiento
// topográfico. Mira lo que cualquier ingeniero miraría: los nombres de las capas, los textos
// (ambientes, títulos, notación de acero) y lo que hay dibujado. Puro, sin DOM.

import {detectarVistas} from "./lectorPlano.js";

const sinTildes = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

// Pistas por tipo: capas (nombre) y textos. Cada pista suma por entidad o texto que la cumple.
const PISTAS = {
  arquitectura: {
    capas: /MURO|TABIQUE|WALL|ALBA|PUERTA|VENTANA|DOOR|WINDOW|VANO|MOBIL|MUEBLE|SANIT|APARATO|PISO|ACABADO|ARQ|A-|AMBIENTE|VEREDA|JARDIN|BARANDA|ESCALERA/,
    textos: /\b(DORMITORIO|DORM\.?|COCINA|SALA|COMEDOR|BANO|SS\.?\s?HH|S\.?H\.?|AULA|DIRECCION|DEPOSITO|PATIO|HALL|LAVANDERIA|ESTAR|OFICINA|ALMACEN|TOPICO|GARAJE|COCHERA|CORREDOR|PASADIZO|N\.?\s?P\.?\s?T|PLANTA\s+(GENERAL|DE\s+DISTRIBUCION|PRIMER|SEGUNDO|TERCER|\d)|DISTRIBUCION|ELEVACION|CORTE\s+[A-Z]-[A-Z])\b/,
  },
  estructuras: {
    capas: /COLUMNA|COLUMN|PLACA|VIGA|BEAM|ZAPATA|CIMIENT|PLATEA|ALIGERAD|VIGUETA|LOSA|ACERO|ESTRIBO|ESTRUC|E-|CONCRETO|SOBRECIM/,
    textos: /\b(PLANO\s+DE\s+CIMENTACION|CIMIENTO\s+CORRIDO|ALIGERADO|LOSA\s+(ALIGERADA|MACIZA)|CUADRO\s+DE\s+COLUMNAS|ZAPATA|PLATEA|VIGA\s+DE\s+CIMENTACION|V-?\d{2,}|VCH|F'?C\s*=|FY\s*=|ESPECIFICACIONES\s+TECNICAS|RECUBRIMIENTOS?)\b/,
  },
  detalleRefuerzo: {
    capas: /ARMADO|REFUERZO|TRABE|CROQUIS|DESPIECE|DETALLE|CUADRO/,
    // Acero en cualquier notación: 3Ø5/8", Ø3/8, 2#4 (México), EST#2@20cm, estribos [] 1@0.05…
    textos: /(\d\s*[ØΦ]\s*\d)|([ØΦ]\s*\d\/\d)|(\d\s*#\s*\d)|(\bEST\.?\s*#?\s*\d)|(@\s*\d+(\.\d+)?\s*(CM|M)?\b)|\bESTRIBOS?\b|\bTRABES?\b/,
  },
  instalaciones: {
    capas: /^I[ESM]-|ELECTR|SANITAR|DESAGUE|AGUA\s*FRIA|TUBERIA|ALUMBRADO|TOMACORR|MONTANTE|IISS|IIEE|DATA|GAS/,
    textos: /\b(TABLERO|TOMACORRIENTE|INTERRUPTOR|CAJA\s+DE\s+REGISTRO|MONTANTE|DESAGUE|AGUA\s+FRIA|AGUA\s+CALIENTE|PVC\s*[ØΦ]|SUMIDERO|POZO\s+A\s+TIERRA|LUMINARIA)\b/,
  },
  topografia: {
    capas: /CURVA|TOPO|NIVEL\s*DE\s*TERRENO|COTA\s*TERRENO|BM|PERIMETRO|LINDERO|POLIGONAL|CATASTR/,
    textos: /\b(CURVAS?\s+DE\s+NIVEL|BM\s*-?\d|LINDERO|POLIGONAL|COORDENADAS\s+UTM|ESTE|NORTE|AREA\s+DEL\s+TERRENO|PERIMETRO)\b/,
  },
};

const NOMBRES = {
  arquitectura: "una planta de arquitectura",
  estructuras: "un plano de estructuras ya resuelto (láminas de un ingeniero)",
  detalleRefuerzo: "un cuadro o detalle de refuerzo, con secciones de vigas o columnas y su acero",
  instalaciones: "un plano de instalaciones",
  topografia: "un levantamiento topográfico o plano de terreno",
  mixto: "un archivo con la arquitectura y las láminas de estructuras juntas",
};

// Lo que el agente puede hacer con cada tipo (sin inventar lo que no está).
const QUE_HACER = {
  arquitectura: "Con la arquitectura genero las láminas de estructuras.",
  estructuras: "No necesito estructurarlo: ya trae la estructura. Puedo aprender tu estilo de él («aprende mi estilo de este plano») o metrarlo; para láminas nuevas abre la arquitectura.",
  detalleRefuerzo: "No es una planta: no tiene muros ni ejes de un edificio que estructurar. Para generar láminas abre la planta de arquitectura; este cuadro me sirve como referencia de cómo armas tus secciones.",
  instalaciones: "Para estructurar necesito la planta de arquitectura (muros, vanos y ejes); en instalaciones los muros vienen de fondo y sin todos sus datos.",
  topografia: "Con el terreno no se estructura el edificio: abre la planta de arquitectura. El terreno sirve para los niveles de la cimentación.",
  mixto: "Estructuro desde las plantas de arquitectura del archivo (elige la vista si hay varias); las láminas que ya trae me sirven para comparar y aprender tu estilo.",
};

// Títulos de vista: la señal más fuerte (el ingeniero guarda la arquitectura de fondo dentro de sus
// láminas, y una arquitectura puede traer capas de acero: las líneas engañan, los títulos no).
const TITULO_ESTRUCTURA = /CIMENTACION|CIMIENTO|ALIGERADO|LOSA\s+(ALIGERADA|MACIZA|DE\s+(TECHO|ENTREPISO|\d))|PLATEA|ZAPATA|TABIQUERIA|ENCOFRADO|ESTRUCTURA|PORTICO|ELEVACION\s+DE\s+(VIGAS|PORTICO)|CUADRO\s+DE\s+(COLUMNAS|VIGAS)/;
const TITULO_ARQUITECTURA = /PLANTA|DISTRIBUCION|NIVEL|PISO|AZOTEA|TECHOS?|ARQUITECTURA|ELEVACION|CORTE/;

// items: los del lector (aplanarModelo): {tipo, capa, texto, puntos…}.
export function identificarPlano(items = [], {vistas = null} = {}) {
  const puntos = Object.fromEntries(Object.keys(PISTAS).map((k) => [k, 0]));
  const evidencia = Object.fromEntries(Object.keys(PISTAS).map((k) => [k, new Map()]));
  const anotar = (tipo, clave, peso) => { puntos[tipo] += peso; evidencia[tipo].set(clave, (evidencia[tipo].get(clave) ?? 0) + peso); };
  // Capas: cada capa DISTINTA que nombra un tipo suma 15, más un poco por su cantidad (tope 10):
  // diez mil líneas de muebles no pesan más que el nombre de la capa.
  const porCapa = new Map();
  for (const it of items) if (it.tipo !== "texto") porCapa.set(it.capa ?? "0", (porCapa.get(it.capa ?? "0") ?? 0) + 1);
  for (const [capa, n] of porCapa) {
    const c = sinTildes(capa);
    for (const [tipo, p] of Object.entries(PISTAS)) if (p.capas.test(c)) anotar(tipo, `capa ${capa}`, 15 + Math.min(10, n / 50));
  }
  // Textos: 3 por rótulo (ambientes, títulos, notación del acero), con tope por tipo.
  let mexicana = 0;
  const deTexto = Object.fromEntries(Object.keys(PISTAS).map((k) => [k, 0]));
  for (const it of items) {
    if (it.tipo !== "texto" || !it.texto) continue;
    const t = sinTildes(it.texto);
    if (t.length > 160) continue; // notas largas: no son rótulos
    for (const [tipo, p] of Object.entries(PISTAS)) {
      const m = p.textos.exec(t);
      if (m && deTexto[tipo] < 300) { deTexto[tipo] += 3; anotar(tipo, m[0].trim().slice(0, 24), 3); }
    }
    if (/\d\s*#\s*\d|EST\s*#\s*\d|TRABES?/.test(t)) mexicana++;
  }
  // Vistas con título (las que tienen ejes): 60 cada una para su tipo.
  let titulosEst = 0, titulosArq = 0;
  for (const v of vistas ?? detectarVistas(items)) {
    const t = sinTildes(v.titulo);
    if (!t) continue;
    if (TITULO_ESTRUCTURA.test(t)) { titulosEst++; anotar("estructuras", `vista «${v.titulo}»`, 60); }
    else if (TITULO_ARQUITECTURA.test(t)) { titulosArq++; anotar("arquitectura", `vista «${v.titulo}»`, 60); }
  }
  const total = Object.values(puntos).reduce((a, b) => a + b, 0);
  const orden = Object.entries(puntos).sort((a, b) => b[1] - a[1]);
  let [tipo, valor] = orden[0] ?? ["desconocido", 0];
  // Con plantas estructurales tituladas es un plano de estructuras, aunque traiga la arquitectura
  // de fondo; las láminas del ingeniero también traen acero dibujado (no es "solo un detalle").
  if (titulosEst && titulosEst >= titulosArq && tipo !== "estructuras") tipo = "estructuras";
  if (tipo === "detalleRefuerzo" && titulosEst) tipo = "estructuras";
  // Arquitectura y estructura en el mismo archivo (el ingeniero trabaja sobre la arquitectura, o el
  // arquitecto adjunta las láminas): las dos con peso parecido, o plantas tituladas de las dos.
  const arq = puntos.arquitectura, est = puntos.estructuras;
  if ((tipo === "arquitectura" || tipo === "estructuras") && Math.min(arq, est) >= 0.45 * Math.max(arq, est)) tipo = "mixto";
  if (!total || valor < 15) tipo = "desconocido";
  const confianza = total ? Math.round((100 * (tipo === "mixto" ? arq + est : puntos[tipo] ?? 0)) / total) : 0;
  const pistas = tipo === "desconocido" ? [] : tipo === "mixto"
    ? [...evidenciaDe(evidencia.arquitectura).slice(0, 2), ...evidenciaDe(evidencia.estructuras).slice(0, 2)]
    : evidenciaDe(evidencia[tipo]).slice(0, 4);
  const notas = mexicana >= 3 ? ["La notación del acero es la mexicana (#4 = 1/2\", #5 = 5/8\", «trabe» = viga)."] : [];
  return {
    tipo, confianza, puntos: Object.fromEntries(Object.entries(puntos).map(([k, v]) => [k, Math.round(v)])), pistas, notas,
    vistas: {estructura: titulosEst, arquitectura: titulosArq},
    nombre: NOMBRES[tipo] ?? "un dibujo que no reconozco como planta de un edificio",
    queHacer: QUE_HACER[tipo] ?? "Para generar láminas necesito la planta de arquitectura con sus muros y, si los tiene, sus ejes.",
  };
}

const evidenciaDe = (mapa) => [...mapa.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);

// Mensaje para el cliente cuando no se puede estructurar lo que abrió.
export function mensajeTipoDePlano(id) {
  const base = `Este dibujo parece ser ${id.nombre}${id.pistas.length ? ` (veo ${id.pistas.join(", ")})` : ""}.`;
  return [base, ...id.notas, id.queHacer].join(" ");
}
