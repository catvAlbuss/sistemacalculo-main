// Diseño de la losa de un tramo de escalera (franja de 1 m), para su detalle y su metrado. E.060:
//   cargas 9.2.1 (U = 1.4 CM + 1.7 CV) · φ 9.3.2 (flexión 0.90, cortante 0.85) · acero mínimo y de
//   repartición 9.7.2 y 10.5.4 (0.0018 b·t con fy ≥ 4200) · separación 9.7.3 (≤ 3t y ≤ 400 mm) · cortante
//   del concreto 11.3.1.1 · anclaje con gancho estándar 12.5.2 (y 7.1 para su pata de 12 db).
// Modelo: losa simplemente apoyada en su proyección horizontal (tramo y descansos, de viga a viga), M+ = wu·Ln²/8: del lado
// seguro para el positivo. Negativo en los apoyos y repartición: el mínimo de 9.7.2 (el despacho dibuja
// Ø3/8" @0.20 arriba y @0.25 de repartición; si con esta garganta no llegan al mínimo, se cierra la separación).
// Cargas: peso propio de la losa inclinada y los peldaños (2.4 t/m³), acabados 100 kg/m² y carga viva de
// escalera 200 kg/m² (CRITERIOS.escalera.cargaViva, lámina de edificio9). Con el análisis estructural (F2:
// OpenSeesPy) llegan Mu y Vu del modelo y reemplazan a estos (opción `demanda`).
// Unidades: t, m; f'c y fy en kg/cm².

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {cuantiaMinimaLosa} from "../criterios/materiales.js";
import {ACABADOS} from "../analisis/modeloE2k.js";
import {aceroFlexion, FI_CORTE, VARILLAS} from "./zapata.js";
import {anclajeConGancho, disenarSecundaria, longitudDesarrollo} from "./viga.js";

const V = (d) => VARILLAS.find((v) => v.d === d);
const raizMPa = (fc) => Math.sqrt(fc * 0.0980665), T_M2 = 101.97162;
const abajo05 = (v) => Math.floor(v / 0.05 + 1e-9) * 0.05;

// Separación (múltiplo de 5 cm) con la que la barra da As (cm²/m), sin pasar de sMax ni de la separación del
// despacho. Primero la barra más delgada que queda a 0.15 o más; si ninguna, la primera que queda a 0.10.
function elegir(As, {barra, sMax, sDespacho}) {
  const desde = VARILLAS.findIndex((v) => v.d === barra);
  for (const sMin of [0.15, 0.1]) for (let i = desde; i < VARILLAS.length; i++) {
    const v = VARILLAS[i], s = Math.min(sDespacho, sMax, abajo05(v.area / Math.max(As, 1e-6)));
    if (s >= sMin - 1e-9) return {barra: v.d, separacion: Math.round(s * 100) / 100, As: v.area / s};
  }
  const v = VARILLAS.at(-1);
  return {barra: v.d, separacion: 0.1, As: v.area / 0.1, noAlcanza: true};
}

// dim: el de predimensionarEscalera (paso, cpExacto, garganta, Lh). demanda: {Mu, Vu} del análisis (opcional).
export function disenarEscalera(dim, {fc = CRITERIOS.concreto?.losa ?? 210, fy = CRITERIOS.acero?.fy ?? 4200, demanda = null, criterio = CRITERIOS.escalera} = {}) {
  const C = criterio, t = dim.garganta, p = dim.paso, cp = dim.cpExacto ?? dim.cp, Ln = dim.Lh;
  const cos = p / Math.hypot(p, cp), avisos = [];
  // Cargas por m² de proyección horizontal (franja de 1 m).
  const CM = 2.4 * (t / cos + cp / 2) + ACABADOS / 1000, CV = C.cargaViva / 1000;
  const wu = 1.4 * CM + 1.7 * CV;
  const Mu = demanda?.Mu ?? (wu * Ln ** 2) / 8, Vu = demanda?.Vu ?? (wu * Ln) / 2;
  const rec = C.recubrimiento, dbL = V(C.aceroLong.diametro).db, d = t - rec - dbL / 2;
  const asMin = cuantiaMinimaLosa(fy) * 100 * t * 100;                 // cm²/m (9.7.2, 10.5.4)
  const sMax = Math.min(3 * t, 0.4);                                    // 9.7.3
  const asFlex = aceroFlexion(Mu, 1, d, {fc, fy});
  if (asFlex === null) avisos.push(`la garganta t = ${t.toFixed(2)} m no alcanza para Mu = ${Mu.toFixed(2)} t·m: auméntala`);
  const long = elegir(Math.max(asFlex ?? 0, asMin), {barra: C.aceroLong.diametro, sMax, sDespacho: C.aceroLong.separacion});
  const neg = elegir(asMin, {barra: C.aceroNeg.diametro, sMax, sDespacho: C.aceroNeg.separacion});
  const transv = elegir(asMin, {barra: C.aceroTransv.diametro, sMax, sDespacho: C.aceroTransv.separacion});
  for (const [n, a] of [["longitudinal", long], ["negativo", neg], ["repartición", transv]]) if (a.noAlcanza) avisos.push(`acero ${n}: ni Ø1" @0.10 da lo pedido`);
  const phiVc = FI_CORTE * 0.17 * raizMPa(fc) * T_M2 * 1 * d;            // 11.3.1.1
  if (Vu > phiVc + 1e-9) avisos.push(`cortante Vu = ${Vu.toFixed(2)} t > φVc = ${phiVc.toFixed(2)} t (E.060 11.3.1.1): aumenta la garganta`);
  // Anclajes: inferior en el cimiento con gancho (12.5.2); el negativo, ℓd recto en la losa o el descanso (12.2).
  const anc = anclajeConGancho(long.barra, {fc, fy});
  const ldNeg = longitudDesarrollo(neg.barra, {fc, fy, superior: false});
  const hc = C.cimiento.alto - CRITERIOS.cimentacion.recubrimiento;
  if (anc.ldg > hc + 1e-9) avisos.push(`el anclaje ℓdg = ${anc.ldg.toFixed(2)} m no entra en el cimiento de ${C.cimiento.alto.toFixed(2)} m`);
  return {
    cargas: {CM, CV, wu}, Mu, Vu, d, asFlex, asMin, sMax, phiVc,
    long, neg, transv, ldg: anc.ldg, gancho: anc.gancho, ldNeg,
    fuente: demanda ? "análisis" : "gravedad (simplemente apoyada, wu·Ln²/8)",
    avisos, cumple: !avisos.length,
  };
}

// Viga que apoya los tramos (al fondo del descanso y en la llegada al piso). Carga: la reacción de la losa
// (Vu del tramo más largo) más su peso propio, en toda la luz de la caja; simplemente apoyada para el positivo
// (wL²/8) y wL²/24 arriba por el empotramiento parcial. Peralte: el del despacho (0.40) o el que pidan L/16
// (E.060 9.6.2.1) y su acero, de 5 en 5 cm.
export function disenarVigaEscalera(dim, diseno = disenarEscalera(dim), {fc = CRITERIOS.concreto?.vigas ?? 210, fy = CRITERIOS.acero?.fy ?? 4200, criterio = CRITERIOS.escalera} = {}) {
  const {b, h: h0} = criterio.vigaDescanso, luz = dim.caja ?? Math.min(2, dim.nTramos ?? 1) * (dim.ancho ?? 1.2);
  const inicial = Math.max(h0, Math.ceil(luz / 16 / 0.05 - 1e-9) * 0.05);
  let r = null;
  for (let h = inicial; h <= inicial + 0.3 + 1e-9; h += 0.05) {
    const wu = diseno.Vu + 1.4 * 2.4 * b * h, Minf = (wu * luz ** 2) / 8, Msup = Minf / 3;
    const armado = disenarSecundaria({b, h, Msup, Minf, Vu: (wu * luz) / 2, fc, fy, recubrimiento: criterio.recubrimiento});
    r = {b, h: Math.round(h * 100) / 100, luz, wu, armado: {...armado, Msup, Minf}, cumple: armado.cumple};
    if (armado.cumple) break;
  }
  return r;
}
