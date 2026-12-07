// Dimensionamiento de elementos aprendido de lo que el despacho dibujó: rasgos numéricos de cada
// tramo de viga (y de cada columna), la sección que propone hoy la regla del agente y la inferencia
// del modelo entrenado por scripts/agente/entrenar-dimensiones.mjs.
//
// El modelo NO reemplaza a la regla: predice una CORRECCIÓN sobre ella (Δb, Δh) y la sección se
// lleva a la medida comercial (múltiplos de 0.05 m). Si el modelo no está activo (no le ganó a la
// regla en el proyecto no visto), proponerSeccion devuelve la regla tal cual.
//
// Solo números: ni nombres de ejes, ni textos de planos, ni coordenadas absolutas.
import {seccionVigaDespacho, espesorDeApoyo} from "../diseno/estructura.js";
import {tramosEntreColumnas} from "../planos/cimentacionPlano.js";
import {direccionViguetas, direccionPrincipal, luzEntreEjes} from "../planos/aligeradoPlano.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {reglasPara, REGLAS_DESPACHO} from "../metrado/reglasDespacho.js";
import {predecirRegresion} from "./modelosRegresion.js";

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const dot = (a, b) => a.x * b.x + a.y * b.y;

// ---------- Rótulos del ingeniero ----------

// "V(30x60cm)", "V (30 X 70)", "V(0.30x0.85)", "VIGA (30X60cm)", "V 101 (25 X 60)", "VC(0.30x0.70)",
// "VC 101 (0.40x0.70)", "VCH(20x20cm)" → {tipo, b, h} en metros. null si no es un rótulo de viga.
const ROTULO = /^\s*(VIGA|VCH|VC|VB|V)(?![A-Z])\s*(?:-?\s*\d+\s*(?=\())?\(?\s*(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*(?:cm|CM|m)?\s*\)?\s*$/;
export function parsearRotuloViga(texto) {
  const m = ROTULO.exec(String(texto ?? "").replace(/\s+/g, " "));
  if (!m) return null;
  const num = (s) => Number(s.replace(",", "."));
  let b = num(m[2]), h = num(m[3]);
  // Centímetros si alguno pasa de 1.5 (30x60, 25 X 60); si no, metros (0.30x0.60).
  if (b > 1.5 || h > 1.5) { b /= 100; h /= 100; }
  if (!(b >= 0.1 && b <= 1.0 && h >= 0.1 && h <= 1.5)) return null;
  const tipo = {VIGA: "viga", V: "viga", VC: "viga_cimentacion", VCH: "chata", VB: "borde"}[m[1]];
  return {tipo, b: r2(b), h: r2(h)};
}

// Medida comercial: múltiplos de 0.05 m dentro de un rango.
export const comercial = (v, min = 0.15, max = 1.5) => r2(Math.min(max, Math.max(min, Math.round(v / 0.05 + 1e-9) * 0.05)));
// Corrección sobre una medida de la regla: menos de 2.5 cm es «dejar la regla» (no se mueve una
// columna de 0.43 a 0.45 por ruido); si no, la medida corregida va a la comercial.
export const corregirMedida = (base, delta, min = 0.15, max = 1.5) => (!Number.isFinite(delta) || Math.abs(delta) < 0.025 ? base : comercial(base + delta, min, max));

// ---------- Vigas: rasgos de cada tramo y la regla de hoy ----------

export const RASGOS_VIGA = [
  "luz", "luzLibre", "luzMayor", "relLuz", "luzLinea", "cargaLosa", "principal", "tributaria", "tributariaLosa",
  "perimetral", "tramosEje", "extremo", "apoyoMax", "apoyoMin", "apoyoPlaca", "pisos", "ultimoNivel",
  "luzLosa", "ejes", "columnas", "areaPlanta", "bRegla", "hRegla", "secundaria",
];

// Peralte de las vigas que no cargan losa según la zona sísmica, como laminasPlantilla.js
// (Z = 0.45 → 0.50; si no, 0.40), salvo que el proyecto lo indique.
export const secundariaPorZona = (Z, dato = null) => (Number(dato) > 0 ? Number(dato) : Number(Z) >= 0.45 ? 0.5 : 0.4);

// Posiciones (proyección sobre n) de los ejes rectos paralelos a d.
function posicionesParalelas(ejes, d) {
  const n = {x: -d.y, y: d.x};
  return [...new Set(ejes.filter((e) => !e.inclinado).map((e) => {
    const v = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(v.x, v.y) || 1;
    return Math.abs(dot(v, d) / l) > 0.97 ? r2(dot({x: (e.p.x + e.q.x) / 2, y: (e.p.y + e.q.y) / 2}, n)) : null;
  }).filter((x) => x !== null))].sort((a, b) => a - b);
}

// Tramos de viga de una planta (lectura de leerVista) con sus rasgos y la sección de la regla
// (seccionVigaDespacho con los mismos datos que aligeradoPlano.js). Devuelve [{tramo, rasgos, regla}].
//   pisos: niveles del módulo; secundaria: peralte de las que no cargan (secundariaPorZona);
//   tipoCimentacion: "platea" | "zapatas" | null (reglas del despacho de ese sistema);
//   ultimoNivel: la planta es la del techo.
export function rasgosVigasDePlanta({lectura, pisos = 1, secundaria = 0.4, tipoCimentacion = null, ultimoNivel = false}) {
  const columnas = lectura?.columnas ?? [], ejes = lectura?.ejes ?? [];
  if (columnas.length < 2 || ejes.length < 2) return [];
  const tramos = tramosEntreColumnas(columnas);
  if (!tramos.length) return [];
  const reglasVigas = (tipoCimentacion ? reglasPara(tipoCimentacion)?.vigas : REGLAS_DESPACHO.vigas) ?? null;
  const u = direccionPrincipal(ejes);
  const dirViguetas = direccionViguetas(ejes, u);
  const cargaLosa = (t) => !dirViguetas || Math.abs(t.d.x * dirViguetas.x + t.d.y * dirViguetas.y) < 0.5;
  const luzEjes = (t) => Math.hypot(t.hasta.nodo.x - t.desde.nodo.x, t.hasta.nodo.y - t.desde.nodo.y);
  const cargan = tramos.filter(cargaLosa);
  const luzMayor = Math.max(0, ...cargan.map(luzEjes));
  const lineaMayor = new Map(), lineaTodas = new Map(), porEje = new Map();
  for (const t of cargan) lineaMayor.set(t.eje, Math.max(lineaMayor.get(t.eje) ?? 0, luzEjes(t)));
  for (const t of tramos) { lineaTodas.set(t.eje, Math.max(lineaTodas.get(t.eje) ?? 0, luzEjes(t))); porEje.set(t.eje, [...(porEje.get(t.eje) ?? []), t]); }
  const xs = columnas.map((c) => c.x), ys = columnas.map((c) => c.y);
  const areaPlanta = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  const luzLosa = luzEntreEjes(ejes, u);
  return tramos.map((t) => {
    const carga = cargaLosa(t);
    const principal = carga && (lineaMayor.get(t.eje) ?? 0) >= 0.8 * luzMayor;
    const regla = seccionVigaDespacho({luzMayor, principal, pisos, secundaria, apoyos: [t.desde, t.hasta]}, reglasVigas, CRITERIOS.vigas);
    // Ancho tributario: mitad de la separación a los ejes paralelos de cada lado.
    const n = {x: -t.d.y, y: t.d.x}, pos = dot({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, n);
    const paralelos = posicionesParalelas(ejes, t.d);
    const antes = paralelos.filter((p) => p < pos - 0.3), despues = paralelos.filter((p) => p > pos + 0.3);
    const lados = [antes.length ? (pos - antes.at(-1)) / 2 : 0, despues.length ? (despues[0] - pos) / 2 : 0];
    const tributaria = lados[0] + lados[1];
    const linea = porEje.get(t.eje) ?? [t];
    const proy = (q) => dot(q, t.d);
    const orden = [...linea].sort((p, q) => proy(p.a) - proy(q.a));
    const i = orden.indexOf(t);
    const espesores = [t.desde, t.hasta].map((c) => espesorDeApoyo(c) ?? 0);
    const rasgos = {
      luz: r2(luzEjes(t)), luzLibre: r2(t.largo), luzMayor: r2(luzMayor), relLuz: r3(luzMayor ? luzEjes(t) / luzMayor : 1),
      luzLinea: r2(lineaTodas.get(t.eje) ?? 0), cargaLosa: carga ? 1 : 0, principal: principal ? 1 : 0,
      tributaria: r2(tributaria), tributariaLosa: carga ? r2(tributaria) : 0, perimetral: lados.some((x) => x === 0) ? 1 : 0,
      tramosEje: linea.length, extremo: i === 0 || i === orden.length - 1 ? 1 : 0,
      apoyoMax: r2(Math.max(...espesores)), apoyoMin: r2(Math.min(...espesores)),
      apoyoPlaca: [t.desde, t.hasta].some((c) => c.clase === "placa" || Math.max(c.b, c.h) >= 3 * (espesorDeApoyo(c) ?? 1)) ? 1 : 0,
      pisos: Number(pisos) || 1, ultimoNivel: ultimoNivel ? 1 : 0, luzLosa: r2(luzLosa ?? 0),
      ejes: ejes.length, columnas: columnas.length, areaPlanta: r2(areaPlanta),
      bRegla: regla.b, hRegla: regla.h, secundaria,
    };
    return {tramo: t, rasgos, regla};
  });
}

// ---------- Columnas: rasgos y la regla de hoy (la columna de la arquitectura) ----------

export const RASGOS_COLUMNA = ["ladoMenor", "ladoMayor", "forma", "area", "placa", "tributaria", "borde", "pisos", "columnas", "luzMax", "bRegla", "hRegla"];
const FORMAS = {rectangular: 0, rect: 0, L: 1, T: 2};
export function rasgosColumna({columna, tributaria = 0, borde = false, pisos = 1, columnas = 1, luzMax = 0}) {
  const menor = Math.min(columna.b, columna.h), mayor = Math.max(columna.b, columna.h);
  return {
    ladoMenor: r2(menor), ladoMayor: r2(mayor), forma: FORMAS[columna.forma] ?? 3, area: r3(Number(columna.area) || menor * mayor),
    placa: columna.clase === "placa" ? 1 : 0, tributaria: r2(tributaria), borde: borde ? 1 : 0, pisos: Number(pisos) || 1,
    columnas, luzMax: r2(luzMax), bRegla: r2(menor), hRegla: r2(mayor),
  };
}

// ---------- Inferencia ----------

// Sección propuesta para un elemento: la regla corregida por el modelo si está activo; si no, la
// regla tal cual. paquete: MODELO_DIMENSIONES[tipo] de modeloDimensiones.js ({activo, lados, b, h,
// rangos, validacion}); rasgos: los de rasgosVigasDePlanta / rasgosColumna; regla: {b, h} de hoy.
// Devuelve {b, h, fuente: "modelo" | "regla", regla, correccion?}.
export function proponerSeccion(paquete, rasgos, regla) {
  const base = {b: regla.b, h: regla.h, fuente: "regla", regla};
  // lados: las medidas que corrige el modelo (["b", "h"], solo ["b"] o solo ["h"]).
  const lados = (paquete?.lados ?? ["b", "h"]).filter((k) => paquete?.[k]);
  if (!paquete?.activo || !lados.length) return base;
  const [bMin, bMax] = paquete.rangos?.b ?? [0.2, 0.6], [hMin, hMax] = paquete.rangos?.h ?? [0.2, 1.2];
  const dh = lados.includes("h") ? predecirRegresion(paquete.h, rasgos) : 0, db = lados.includes("b") ? predecirRegresion(paquete.b, rasgos) : 0;
  if (![dh, db].every(Number.isFinite)) return base;
  const b = corregirMedida(regla.b, db, bMin, bMax), h = corregirMedida(regla.h, dh, hMin, hMax);
  return {b, h, fuente: "modelo", regla, correccion: {b: r2(b - regla.b), h: r2(h - regla.h)}};
}
