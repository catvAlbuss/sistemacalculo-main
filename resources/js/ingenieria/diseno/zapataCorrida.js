// Zapata corrida bajo placas (muros de concreto): la carga de la placa repartida a lo largo de
// sus tramos y una zapata que sigue cada tramo con el mismo volado a los dos lados y en los
// extremos, como la «ZAPATA CORRIDA Hz = 0.70 m» del despacho (edificio9 y VINCHOS 14).
//
// Norma (E.060, DS 010-2009-VIVIENDA, textos en storage/app/private/normas/e060-2009):
//   · área con cargas en servicio y la capacidad admisible del EMS; con sismo, 0.8·PS contra
//     1.3·qadm (15.2, el mismo criterio de predimensionarZapatas);
//   · momento en la cara del muro de concreto (15.4.2 a), cortante a «d» de esa cara (15.5.2 y
//     11.3.1.1), peralte sobre el refuerzo ≥ 300 mm (15.7);
//   · acero mínimo 0.0018 b·h con fy ≥ 4200 (9.7.2), también como acero longitudinal de repartición;
//   · el acero transversal se desarrolla desde la cara del muro (15.6.3) con gancho (12.5.2): el
//     volado no puede ser menor que el recubrimiento contra el suelo (7.7.1) más ℓdg.
// F2: las reacciones del análisis (PythonEngineController / OpenSeesPy) llegan como pd, pl, ps de
// la placa y reemplazan las del área tributaria sin cambiar estas reglas.
// Unidades: t, m; f'c y fy en kg/cm².

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {cuantiaMinimaLosa} from "../criterios/materiales.js";
import {aceroFlexion, armadoPorMetro, FI_CORTE, VARILLAS} from "./zapata.js";
import {anclajeConGancho} from "./viga.js";

const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;
const arriba05 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;
const raizMPa = (fc) => Math.sqrt(fc * 0.0980665);
const T_M2 = 101.97162;

// Unión de rectángulos alineados con x e y ({x0, y0, x1, y1}): área y bordes (segmentos {a, b}),
// por una retícula con las coordenadas de todos los lados. Sirve para cualquier L, T, U o placa
// recta, y para las zapatas que la zapata corrida absorbe.
export function unionRectangulos(rects) {
  const xs = [...new Set(rects.flatMap((r) => [r4(r.x0), r4(r.x1)]))].sort((a, b) => a - b);
  const ys = [...new Set(rects.flatMap((r) => [r4(r.y0), r4(r.y1)]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  const lleno = [];
  let area = 0;
  for (let i = 0; i < nx; i++) {
    lleno.push([]);
    for (let j = 0; j < ny; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      const si = rects.some((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
      lleno[i].push(si);
      if (si) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
    }
  }
  const en = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && lleno[i][j];
  const segmentos = [];
  // Bordes verticales (en cada x) y horizontales (en cada y), unidos cuando siguen en la misma línea.
  for (let i = 0; i <= nx; i++) {
    let desde = null;
    for (let j = 0; j <= ny; j++) {
      const borde = j < ny && en(i - 1, j) !== en(i, j);
      if (borde && desde === null) desde = ys[j];
      if (!borde && desde !== null) { segmentos.push({a: {x: xs[i], y: desde}, b: {x: xs[i], y: ys[j]}}); desde = null; }
    }
  }
  for (let j = 0; j <= ny; j++) {
    let desde = null;
    for (let i = 0; i <= nx; i++) {
      const borde = i < nx && en(i, j - 1) !== en(i, j);
      if (borde && desde === null) desde = xs[i];
      if (!borde && desde !== null) { segmentos.push({a: {x: desde, y: ys[j]}, b: {x: xs[i], y: ys[j]}}); desde = null; }
    }
  }
  const caja = rects.length ? {x0: Math.min(...rects.map((r) => r.x0)), y0: Math.min(...rects.map((r) => r.y0)), x1: Math.max(...rects.map((r) => r.x1)), y1: Math.max(...rects.map((r) => r.y1))} : null;
  return {area, segmentos, caja};
}

export const seTocan = (a, b, holgura = 0.01) => a.x0 < b.x1 - holgura && b.x0 < a.x1 - holgura && a.y0 < b.y1 - holgura && b.y0 < a.y1 - holgura;
// Tramo con su volado, recortado al marco del edificio: en el lindero la zapata no sale de la cara de
// la placa (como las zapatas medianeras, excentrizarZapatas) y crece solo hacia adentro.
export const ampliar = (T, v, marco = null) => {
  const r = {x0: T.x0 - v, y0: T.y0 - v, x1: T.x1 + v, y1: T.y1 + v};
  // El marco nunca recorta la placa misma (su contorno ya está dentro de la huella).
  return marco ? {x0: Math.min(T.x0, Math.max(r.x0, marco.x0)), y0: Math.min(T.y0, Math.max(r.y0, marco.y0)), x1: Math.max(T.x1, Math.min(r.x1, marco.x1)), y1: Math.max(T.y1, Math.min(r.y1, marco.y1))} : r;
};

// Volado mínimo (m): recubrimiento contra el suelo (7.7.1 a, el del proyecto) + ℓdg de la barra
// transversal (12.5.2, o la del cuadro del despacho si es mayor), redondeado a 5 cm. Con Ø5/8" y
// f'c = 210: 0.075 + 0.35 → 0.45 m.
export function voladoMinimoCorrida(barra = '5/8"', {fc = CRITERIOS.concreto.cimentacion, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento} = {}) {
  return r2(arriba05(recubrimiento + anclajeConGancho(barra, {fc, fy}).ldg));
}

// Área necesaria (m²) con el criterio de servicio de predimensionarZapatas: 10 % por peso propio y
// relleno; CM + CV contra qadm y CM + CV + 0.8·PS contra 1.3·qadm (E.060 15.2).
export const areaNecesaria = ({pd = 0, pl = 0, ps = 0}, qadm) => Math.max((1.1 * (pd + pl)) / qadm, (1.1 * (pd + pl + 0.8 * ps)) / (1.3 * qadm));

// tramos: cajas de los tramos de la placa (laminas/cuadroColumnas.js → tramosDePlaca); fijos:
// rectángulos que ya son parte de esta cimentación (zapatas absorbidas). Sube el volado de 5 en
// 5 cm desde el mínimo hasta que el área alcanza; el tope (4 m) solo evita un bucle sin fin.
// marco: caja del edificio (o de su bloque); el volado no sale de ella. excentrica: algún lado quedó
// sin volado por el marco (el momento lo toma la viga de cimentación o la placa: se avisa).
export function predimensionarCorrida({tramos, pd = 0, pl = 0, ps = 0, qadm, voladoMinimo, fijos = [], marco = null}) {
  const areaReq = areaNecesaria({pd, pl, ps}, qadm);
  let v = voladoMinimo, u = null, rects = null;
  const excentrica = () => tramos.some((T, i) => Math.min(T.x0 - rects[i].x0, rects[i].x1 - T.x1, T.y0 - rects[i].y0, rects[i].y1 - T.y1) < v - 0.01);
  for (; v <= 4 + 1e-9; v = r2(v + 0.05)) {
    rects = [...tramos.map((T) => ampliar(T, v, marco)), ...fijos];
    u = unionRectangulos(rects);
    if (u.area >= areaReq - 1e-9) return {volado: v, rects, ...u, areaReq, cumpleArea: true, excentrica: excentrica()};
  }
  return {volado: r2(v - 0.05), rects, ...u, areaReq, cumpleArea: false, excentrica: excentrica()};
}

// Largo de la placa a lo largo de sus tramos (m), sin contar dos veces los encuentros.
export function largoDePlaca(tramos) {
  const t = Math.min(...tramos.map((T) => Math.min(T.x1 - T.x0, T.y1 - T.y0)));
  return Math.max(0, unionRectangulos(tramos).area / (t || 1));
}

// Diseño por metro lineal como zapata de muro de concreto. z: {volado, area, pd, pl, ps}. Devuelve el
// acero transversal (x, el que trabaja en el volado) y longitudinal (y, repartición) por metro.
export function disenarZapataCorrida(z, {h, fc = CRITERIOS.concreto.cimentacion, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento, barra = null} = {}) {
  const pd = z.pd ?? 0, pl = z.pl ?? 0, ps = z.ps ?? 0;
  const Pu = Math.max(1.4 * pd + 1.7 * pl, 1.25 * (pd + pl) + ps);
  const qu = Pu / z.area;
  const d = h - recubrimiento - Math.max(0.016, VARILLAS.find((v) => v.d === barra)?.db ?? 0);
  const avisos = [];
  let otraBarra = false;
  if (d < 0.3 - 1e-9) avisos.push(`el peralte sobre el refuerzo es ${d.toFixed(2)} m (mínimo 0.30 m, E.060 15.7)`);
  const asMin = cuantiaMinimaLosa(fy) * 100 * h * 100; // cm²/m (E.060 9.7.2)
  const mu = (qu * z.volado ** 2) / 2;
  const req = aceroFlexion(mu, 1, d, {fc, fy});
  const armar = (as, minima) => {
    const pedida = barra && VARILLAS.some((v) => v.d === barra) ? armadoPorMetro(as, h, {minima: barra, preferidas: [barra]}) : null;
    if (barra && !pedida) otraBarra = true;
    return pedida ?? armadoPorMetro(as, h, {minima});
  };
  const transversal = req === null ? null : armar(Math.max(req, asMin), '5/8"');
  const longitudinal = armar(asMin, '1/2"');
  if (!transversal) avisos.push("el acero transversal no entra con separación de 0.10 m: aumenta el peralte");
  const vu = qu * Math.max(0, z.volado - d);
  const corte = vu / (FI_CORTE * 0.17 * raizMPa(fc) * T_M2 * Math.max(d, 0.01));
  if (corte > 1) avisos.push(`el cortante llega al ${Math.round(100 * corte)} % de la resistencia (E.060 11.3.1.1)`);
  // Desarrollo del acero transversal desde la cara de la placa (E.060 15.6.3 y 12.5.2).
  const ldg = transversal ? anclajeConGancho(transversal.barra, {fc, fy}).ldg : 0;
  if (transversal && z.volado - recubrimiento < ldg - 1e-9) avisos.push(`el volado de ${z.volado.toFixed(2)} m no desarrolla el gancho de Ø${transversal.barra} (ℓdg ${ldg.toFixed(2)} m + recubrimiento, E.060 12.5.2)`);
  return {Pu, qu, h, d, asMin, mu, req, ldg, corte, punzonamiento: 0, avisos, cumple: !avisos.length, otraBarra,
    x: {volado: z.volado, mu, req, inferior: transversal, superior: null, corte}, y: {volado: 0, inferior: longitudinal, superior: null, corte: 0}};
}

// Malla única de la zapata corrida: la más pesada (cm²/m) entre la suya y la de las zapatas que
// absorbió (cada una diseñada como aislada con su columna), para no dejar una zona con menos acero.
export function mallaMasPesada(...armados) {
  return armados.filter(Boolean).reduce((a, b) => (!a || b.as > a.as + 1e-9 ? b : a), null);
}
