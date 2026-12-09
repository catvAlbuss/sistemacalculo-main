// Losa de fondo de la cisterna (losa maciza de cimentación dentro del contorno de la cisterna).
// Espesor, f'c y malla: criterio del despacho (CRITERIOS.cisterna, medido en edificio9 y VINCHOS 15),
// comprobados con la E.060: Tabla 4.2 (f'c ≥ 28 MPa para baja permeabilidad en exposición al agua),
// 9.7.2 (acero ≥ 0.0018·b·h con fy ≥ 4200) y 9.7.3 (separación ≤ 3e y ≤ 400 mm). El recubrimiento
// contra el suelo es el de la cimentación (7.7.1 a). ACI 318-14 1.4.8 deja los tanques a ACI 350,
// que no está en la biblioteca de normas: el diseño por empuje del agua y del suelo lo verifica el
// ingeniero (la altura de agua es dato de instalaciones sanitarias, no se supone).
// Unidades: m, kg/cm².

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {cuantiaMinimaLosa} from "../criterios/materiales.js";
import {VARILLAS} from "./zapata.js";

const areaPoligono = (P) => Math.abs(P.reduce((s, p, i) => s + p.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * p.y, 0)) / 2;

// contorno: polígono de la cisterna en la planta (m). columnasDentro: tipos de las columnas o placas
// que caen dentro (sus cargas llegarían a la losa de fondo).
export function losaFondoCisterna(contorno, {espesor = CRITERIOS.cisterna.espesor, fc = CRITERIOS.cisterna.fc, acero = CRITERIOS.cisterna.acero, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento, columnasDentro = []} = {}) {
  const area = areaPoligono(contorno);
  const xs = contorno.map((p) => p.x), ys = contorno.map((p) => p.y);
  const caja = {x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys)};
  const barra = VARILLAS.find((v) => v.d === acero.barra) ?? VARILLAS[1];
  const asColocado = (acero.capas * barra.area) / acero.sep;          // cm²/m en cada dirección
  const asMin = cuantiaMinimaLosa(fy) * 100 * espesor * 100;          // cm²/m (E.060 9.7.2)
  const sepMax = Math.min(3 * espesor, 0.4);                          // E.060 9.7.3
  const avisos = [];
  if (asColocado < asMin - 1e-9) avisos.push(`la malla Ø${acero.barra} @${acero.sep.toFixed(2)} da ${asColocado.toFixed(2)} cm²/m, menos que 0.0018·b·h = ${asMin.toFixed(2)} (E.060 9.7.2)`);
  if (acero.sep > sepMax + 1e-9) avisos.push(`la separación ${acero.sep.toFixed(2)} pasa ${sepMax.toFixed(2)} m (E.060 9.7.3)`);
  if (fc < 280) avisos.push(`f'c = ${fc} kg/cm²: la E.060 (Tabla 4.2) pide 280 para concreto de baja permeabilidad expuesto al agua`);
  // Las capas tienen que entrar: abajo el recubrimiento contra el suelo (7.7.1 a) y arriba, en
  // contacto permanente con el agua, 40 mm para barras de 5/8" y menores (7.7.1 b).
  const arriba = barra.db <= 0.0159 ? 0.04 : 0.05;
  const libre = espesor - recubrimiento - arriba - 2 * acero.capas * barra.db;
  if (libre < 0) avisos.push(`con ${acero.capas} capa(s) de Ø${acero.barra} y recubrimientos ${recubrimiento.toFixed(3)}/${arriba.toFixed(2)} m no entran en e = ${espesor.toFixed(2)} m (E.060 7.7.1)`);
  if (columnasDentro.length) avisos.push(`apoyan ${columnasDentro.join(", ")} dentro de la cisterna: su carga llega a la losa de fondo, verifícala como cimentación (E.060 15.7, d ≥ 0.30 m)`);
  return {contorno, area, caja, espesor, fc, acero: {...acero}, asColocado, asMin, sepMax, recubrimiento: {abajo: recubrimiento, arriba}, avisos, cumple: !avisos.length};
}
