// Verificación de la platea y de la losa maciza por resistencia (E.060, DS 010-2009-VIVIENDA).
// Platea, método rígido (reparto lineal de presiones por carga y excentricidad): presión en el suelo en
// servicio (15.2, con sismo ≤ 1.3 qadm), punzonamiento de cada columna 11.12.2.1, cortante en una dirección
// 11.3.1.1 y flexión de las franjas entre líneas de columnas, con el acero mínimo de 9.7.2 y 10.5.4.
// No reemplaza un análisis con balasto (interacción suelo–estructura): sirve para plateas rígidas como
// las del despacho (Hz ≥ 0.60 m). Unidades: t, m; f'c y fy en kg/cm².

import {aceroFlexion, armadoPorMetro, disenarZapata, FI_CORTE, VARILLAS} from "./zapata.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {peralteUtilLosa} from "./vigueta.js";
import {anclajeConGancho} from "./viga.js";
import {cuantiaMinimaLosa} from "../criterios/materiales.js";

const raizMPa = (fc) => Math.sqrt(fc * 0.0980665), T_M2 = 101.97162;

// Malla de la platea del despacho (llamadas «Ø3/4"@15cm SUPERIOR / INFERIOR» del expediente).
export const MALLA_PLATEA = {barra: '3/4"', sep: 0.15};

// Acero que pidió el ingeniero ({barra, sep?}). Sin separación, la que da al menos la misma área por
// metro que la malla del despacho (múltiplos de 5 cm, entre 0.10 y 0.30 m): cambiar Ø3/4" @0.15 por
// Ø5/8" da @0.10. Si la barra es tan chica que ni a 0.10 m alcanza, se usa 0.10 y se avisa (`falta`).
export function mallaPedida(pedido, base = MALLA_PLATEA) {
  const v = VARILLAS.find((x) => x.d === pedido?.barra);
  if (!v) return {...base, pedido: false};
  if (Number(pedido.sep) > 0) return {barra: v.d, sep: Number(pedido.sep), pedido: true, equivalente: false};
  const asBase = VARILLAS.find((x) => x.d === base.barra).area / base.sep;
  const sep = Math.min(0.3, Math.floor(v.area / asBase / 0.05 + 1e-9) * 0.05);
  const malla = {barra: v.d, sep: Math.max(0.1, Math.round(sep * 100) / 100), pedido: true, equivalente: true};
  return {...malla, falta: v.area / malla.sep < asBase - 0.05 ? {puesto: v.area / malla.sep, base: asBase} : null};
}

// columnas: [{x, y, x0, y0, x1, y1, pd, pl, ps}] (centro, caja y cargas de servicio); huella: {x0, y0, x1, y1, area};
// malla: {barra, sep} de cada cara y dirección. qadm en t/m²; relleno: peso sobre la platea (t/m²).
// f'c, fy y recubrimiento: los del proyecto (criterios/materiales.js), por defecto los del despacho.
export function verificarPlatea({columnas, huella, h, qadm, malla, df = 1.5, fc = CRITERIOS.concreto.cimentacion, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento}) {
  const avisos = [];
  const A = huella.area, B = huella.x1 - huella.x0, L = huella.y1 - huella.y0;
  if (!columnas.length || !(A > 0)) return {cumple: false, avisos: ["sin columnas o sin área"]};
  const suma = (f) => columnas.reduce((t, c) => t + f(c), 0);
  const cx = (huella.x0 + huella.x1) / 2, cy = (huella.y0 + huella.y1) / 2;
  const peso = 2.4 * h * A + 1.8 * Math.max(0, df - h) * A * 0.9; // platea y relleno (descontando elementos)
  const enServicio = (fs) => {
    const P = suma((c) => c.pd + c.pl + fs * (c.ps ?? 0)), N = P + peso;
    const ex = suma((c) => (c.pd + c.pl + fs * (c.ps ?? 0)) * (c.x - cx)) / N, ey = suma((c) => (c.pd + c.pl + fs * (c.ps ?? 0)) * (c.y - cy)) / N;
    return {N, ex, ey, q: (N / A) * (1 + (6 * Math.abs(ex)) / B + (6 * Math.abs(ey)) / L)};
  };
  const s = enServicio(0), e = enServicio(0.8);
  // Presión neta: el EMS da qadm a la profundidad Df; el peso del suelo retirado no la aumenta.
  const qneta = s.q - 1.8 * df, qsismo = e.q - 1.8 * df;
  if (qneta > qadm + 1e-6) avisos.push(`la presión neta ${(qneta / 10).toFixed(3)} kg/cm² pasa qadm ${(qadm / 10).toFixed(2)} (${Math.ceil(100 * (qneta / qadm - 1))} % más)`);
  if (qsismo > 1.3 * qadm + 1e-6) avisos.push(`la presión neta con sismo ${(qsismo / 10).toFixed(2)} kg/cm² pasa 1.3 qadm`);
  // Cargas últimas: la presión que flexiona la platea es la de las columnas (el peso propio se equilibra solo).
  const Pu = (c) => Math.max(1.4 * c.pd + 1.7 * c.pl, 1.25 * (c.pd + c.pl) + (c.ps ?? 0));
  const qu = (suma(Pu) / A) * (1 + (6 * Math.abs(s.ex)) / B + (6 * Math.abs(s.ey)) / L);
  // Al cruce de las dos capas de la malla: recubrimiento + un diámetro (nunca menos que con Ø3/4", del lado seguro).
  const d = h - recubrimiento - Math.max(0.019, VARILLAS.find((v) => v.d === malla?.barra)?.db ?? 0);
  let punzonamiento = 0;
  for (const c of columnas) {
    const z = {x0: huella.x0, y0: huella.y0, x1: huella.x1, y1: huella.y1, B: huella.x1 - huella.x0, L: huella.y1 - huella.y0, pd: Pu(c) / 1.4, pl: 0, ps: 0};
    punzonamiento = Math.max(punzonamiento, disenarZapata(z, [c], {h, fc, fy, recubrimiento}).punzonamiento);
  }
  if (punzonamiento > 1) avisos.push(`el punzonamiento llega al ${Math.round(100 * punzonamiento)} % de la resistencia (E.060 11.12.2.1)`);
  // Franjas: luz mayor entre líneas de columnas y volado mayor, en cada dirección.
  const direccion = (eje) => {
    const lineas = [];
    for (const c of [...columnas].sort((p, q) => p[eje] - q[eje])) { const u = lineas.at(-1); if (u && c[eje] - u.p < 0.6) u.cara1 = Math.max(u.cara1, c[`${eje}1`]); else lineas.push({p: c[eje], cara0: c[`${eje}0`], cara1: c[`${eje}1`]}); }
    let libre = 0;
    for (let i = 1; i < lineas.length; i++) libre = Math.max(libre, lineas[i].cara0 - lineas[i - 1].cara1);
    const volado = Math.max(0, lineas[0].cara0 - huella[`${eje}0`], huella[`${eje}1`] - lineas.at(-1).cara1);
    const mu = Math.max((qu * libre ** 2) / 10, (qu * volado ** 2) / 2), vu = qu * Math.max(0, Math.max(libre / 2, volado) - d);
    // 10.5.4: 0.0018 b h entre las dos caras (0.0020 con fy < 4200, E.060 9.7.2), con al menos 2/3 en la de tracción.
    const As = Math.max(aceroFlexion(mu, 1, d, {fc, fy}) ?? Infinity, (cuantiaMinimaLosa(fy) * 2 / 3) * 100 * h * 100);
    return {libre, volado, mu, vu, As, corte: vu / (FI_CORTE * 0.17 * raizMPa(fc) * T_M2 * d)};
  };
  const x = direccion("x"), y = direccion("y");
  const puesto = VARILLAS.find((v) => v.d === malla.barra).area / malla.sep;
  for (const [k, r] of [["x", x], ["y", y]]) {
    if (r.As > puesto + 0.01) avisos.push(`la flexión en ${k} pide ${Number.isFinite(r.As) ? `${r.As.toFixed(1)} cm²/m` : "más peralte"} y la malla Ø${malla.barra} @${malla.sep.toFixed(2)} da ${puesto.toFixed(1)}`);
    if (r.corte > 1) avisos.push(`el cortante en ${k} llega al ${Math.round(100 * r.corte)} % de la resistencia (E.060 11.3.1.1)`);
  }
  return {cumple: !avisos.length, avisos, qneta, qsismo, qu, punzonamiento, x, y, puesto, d};
}

// Platea de una obra pequeña (un nivel y poca área): espesor y malla calculados, no los del edificio de 2–3
// pisos. h = el mayor de: anclaje con gancho de la barra de columna sobre las dos capas de la malla inferior
// (E.060 12.5.2 y recubrimiento de 7.7.1), 0.30 m sobre el refuerzo inferior (15.7) y lo que pidan
// punzonamiento, cortante y flexión. Malla por cara y dirección = el mayor entre flexión y mínimo (9.7.2, 10.5.4).
// verificar(h, malla) → resultado de verificarPlatea (el más exigido si hay varios bloques).
// Devuelve {h, malla, manda: {espesor, malla}, minimos, platea}; null si no es obra pequeña o si ningún
// espesor hasta 1.20 m cumple por resistencia (entonces sigue la regla del edificio, con sus avisos).
export function plateaObraPequena({pisos, area, verificar, barraColumna = null, fc = CRITERIOS.concreto.cimentacion, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento}, C = CRITERIOS.platea.obraPequena) {
  if (!(pisos <= C.pisos) || !(area > 0) || area > C.area) return null;
  const arriba = (x) => Math.round(Math.ceil(x / 0.05 - 1e-6) * 5) / 100, dbDe = (d) => VARILLAS.find((v) => v.d === d)?.db ?? 0.019;
  const barra = barraColumna ?? C.barraColumna, ldg = anclajeConGancho(barra, {fc, fy}).ldg;
  const minimosCon = (db) => ({anclaje: recubrimiento + 2 * db + ldg, norma157: recubrimiento + db + 0.3});
  const op = {preferidas: ['1/2"', '5/8"', '3/4"', '1"'], sepMax: 0.25};
  let malla = {barra: '1/2"', sep: 0.2};
  let minimos = minimosCon(dbDe(malla.barra)), desde = arriba(Math.max(minimos.anclaje, minimos.norma157));
  for (let h = desde; h <= 1.2 + 1e-9; h = Math.round((h + 0.05) * 100) / 100) {
    let r = null;
    // La malla depende de d y d del diámetro: dos o tres vueltas bastan.
    for (let i = 0; i < 4; i++) {
      r = verificar(h, malla);
      const As = Math.max(r.x?.As ?? Infinity, r.y?.As ?? Infinity), m = Number.isFinite(As) ? armadoPorMetro(As, h, op) : null;
      if (!m) { r = null; break; }
      if (m.barra === malla.barra && m.sep === malla.sep) break;
      malla = {barra: m.barra, sep: m.sep};
    }
    if (!r) continue;
    minimos = minimosCon(dbDe(malla.barra));
    if (h < arriba(Math.max(minimos.anclaje, minimos.norma157)) - 1e-9) continue;
    // La presión del suelo no baja con más peralte: no hace crecer la platea, queda en los avisos.
    if (r.avisos.some((a) => !/presión neta/.test(a))) continue;
    const base = arriba(Math.max(minimos.anclaje, minimos.norma157)), As = Math.max(r.x.As, r.y.As), min = cuantiaMinimaLosa(fy) * 2 / 3 * 1e4 * h;
    return {h, malla, minimos, platea: r, As, manda: {
      espesor: h > base + 1e-9 ? "resistencia (punzonamiento, cortante o flexión)" : minimos.anclaje >= minimos.norma157 ? `anclaje con gancho de Ø${barra} de columna, ldg ${ldg.toFixed(2)} m (E.060 12.5.2)` : "0.30 m sobre el refuerzo inferior (E.060 15.7)",
      malla: As > min + 0.01 ? "flexión" : "acero mínimo (E.060 9.7.2 y 10.5.4)"}};
  }
  return null;
}

// Losa maciza apoyada en sus bordes: franja de 1 m de la luz corta, w·l²/10 en apoyos y w·l²/12 en el
// centro (del lado de la seguridad frente a su trabajo en dos direcciones), con el mínimo de 9.7.2 en las
// dos direcciones. largo y ancho en m; cm y cv en t/m².
export function disenarMaciza({ancho, largo, h, cm, cv, fc = CRITERIOS.concreto.losa, fy = CRITERIOS.acero.fy}) {
  const l = Math.max(0.3, Math.min(ancho, largo)), wu = 1.4 * (cm + 0) + 1.7 * cv, d = peralteUtilLosa(h);
  const min = cuantiaMinimaLosa(fy) * 100 * h * 100; // E.060 9.7.2
  const neg = aceroFlexion((wu * l ** 2) / 10, 1, d, {fc, fy}), pos = aceroFlexion((wu * l ** 2) / 12, 1, d, {fc, fy});
  const op = {minima: '3/8"', preferidas: ['3/8"', '1/2"', '5/8"'], sepMax: 0.25};
  const superior = neg === null ? null : armadoPorMetro(Math.max(neg, min / 2), h, op), inferior = pos === null ? null : armadoPorMetro(Math.max(pos, min / 2), h, op);
  const vu = wu * (l / 2 - d), corte = Math.max(0, vu) / (FI_CORTE * 0.17 * raizMPa(fc) * T_M2 * d);
  return {luz: l, wu, superior, inferior, corte, cumple: Boolean(superior && inferior) && corte <= 1};
}
