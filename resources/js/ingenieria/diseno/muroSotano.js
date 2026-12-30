// Muro de sótano (muro perimetral de contención de los niveles bajo tierra): espesor y acero mínimo con su
// sustento, y lo que falta para diseñarlo por empuje. Cada número dice de dónde sale:
//  - E.060 14.5.3.2: el espesor de los muros exteriores de sótanos no debe ser menor que 200 mm (y 21.9.3.4:
//    200 mm cuando una placa se vuelve muro exterior de contención en el sótano).
//  - E.060 14.5.3.1: ni menor de 1/25 de la altura entre elementos que le den apoyo lateral (las losas).
//  - Criterio del despacho, medido en su proyecto de referencia (edificio9, planta de sótano): muro de 0.25 m
//    en los cuatro lados, cara exterior al ras de la cara exterior de las columnas del borde.
//  - E.060 14.3.1 (a, b) y 14.8.2: cuantía mínima horizontal 0.002 y vertical 0.0015.
//  - E.060 14.8.3: con espesor ≥ 250 mm, el acero en las dos caras (14.3.2 exime de las dos capas a los muros
//    de sótano más delgados).
//  - E.060 14.3.3 y 14.8.4: separación ≤ 3 veces el espesor y ≤ 400 mm.
//  - E.060 7.7.1: recubrimiento 40 mm en la cara en contacto permanente con el suelo (barras de 5/8" y menores,
//    7.7.1 b) y 20 mm en la cara interior (muros no expuestos, barras de 1 3/8" y menores, 7.7.1 c).
//  - El empuje (E.060 9.2.5: U = 1.4 CM + 1.7 CV + 1.7 CE) necesita el peso unitario, la cohesión y el ángulo de
//    fricción del terreno, que da el EMS (E.050 art. 33.3): sin ellos el acero es el mínimo y queda POR VERIFICAR.

import {armadoPorMetro} from "./zapata.js";

export const MURO_SOTANO = {
  espesorMinimo: 0.2,       // m — E.060 14.5.3.2 y 21.9.3.4
  espesorDespacho: 0.25,    // m — medido en la planta de sótano del proyecto de referencia (edificio9)
  esbeltez: 25,             // E.060 14.5.3.1: e ≥ altura entre apoyos / 25
  cuantiaHorizontal: 0.002, // E.060 14.3.1 (a)
  cuantiaVertical: 0.0015,  // E.060 14.3.1 (b)
  dosCapasDesde: 0.25,      // m — E.060 14.8.3
  separacionMaxima: 0.4,    // m — E.060 14.3.3 / 14.8.4 (y 3e)
  recubrimientoExterior: 0.04, // m — E.060 7.7.1 (b), barras ≤ 5/8"
  recubrimientoInterior: 0.02, // m — E.060 7.7.1 (c), muros
  fuentes: {
    espesor: "E.060 14.5.3.2 (≥ 0.20 m), 14.5.3.1 (≥ altura entre losas / 25) y criterio del despacho (0.25 m en su proyecto de referencia)",
    acero: "cuantías mínimas de E.060 14.3.1 (0.002 horizontal, 0.0015 vertical), dos caras con e ≥ 0.25 m (14.8.3), separación ≤ 3e y ≤ 0.40 m (14.3.3, 14.8.4)",
    empuje: "E.060 9.2.5 (U = 1.4 CM + 1.7 CV + 1.7 CE) con los parámetros del EMS (E.050 art. 33.3)",
  },
};

const arriba5 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;

// sotanos: los de lectura/nivelesBajoTierra.js (más profundo primero, con su cota). espesor: el que fijó el
// ingeniero, si lo hizo. Devuelve {espesor, capas, vertical, horizontal, alturas, alto, avisos, fuentes}.
// tope: N.P.T. de la losa que lo corona (el primer piso elevado sobre la vereda); sin él, el terreno (±0.00).
export function muroDeSotano(sotanos = [], {espesor = null, tope = 0} = {}) {
  const avisos = [];
  // Alto de cada tramo: del piso del nivel al piso del nivel de arriba; el más alto, hasta su losa.
  const alturas = sotanos.map((s, i) => {
    const arriba = i + 1 < sotanos.length ? sotanos[i + 1].cota : tope;
    return Number.isFinite(s.cota) && Number.isFinite(arriba) ? Math.round((arriba - s.cota) * 100) / 100 : null;
  });
  const conocidas = alturas.filter((h) => h > 0);
  const hEntreApoyos = conocidas.length ? Math.max(...conocidas) : 0;
  const porNorma = Math.max(MURO_SOTANO.espesorMinimo, hEntreApoyos / MURO_SOTANO.esbeltez);
  let e = arriba5(Math.max(porNorma, MURO_SOTANO.espesorDespacho));
  if (Number(espesor) > 0) {
    if (espesor + 1e-9 < porNorma) avisos.push(`El muro de sótano de ${Number(espesor).toFixed(2)} m es menor que el mínimo de la E.060 (${porNorma.toFixed(2)} m: 14.5.3.2 y 14.5.3.1): usé ${arriba5(porNorma).toFixed(2)} m.`);
    e = Math.max(Number(espesor), arriba5(porNorma));
  }
  const capas = e + 1e-9 >= MURO_SOTANO.dosCapasDesde ? 2 : 1;
  const porCara = (rho) => (rho * 100 * e * 100) / capas; // cm²/m en cada cara
  const op = {minima: '3/8"', preferidas: ['3/8"', '1/2"', '5/8"'], sepMin: 0.15, sepMax: MURO_SOTANO.separacionMaxima};
  const vertical = armadoPorMetro(porCara(MURO_SOTANO.cuantiaVertical), e, op);
  const horizontal = armadoPorMetro(porCara(MURO_SOTANO.cuantiaHorizontal), e, op);
  const sinCota = sotanos.filter((s) => !Number.isFinite(s.cota));
  if (sinCota.length) avisos.push(`No leí el N.P.T. de ${sinCota.map((s) => s.nombre).join(" y ")}: sin él no puedo dar el alto del muro de sótano ni metrarlo. Dime la cota del piso (por ejemplo «sótano NPT -3.00»).`);
  const porConfirmar = sotanos.filter((s) => s.porConfirmar && Number.isFinite(s.cota));
  if (porConfirmar.length) avisos.push(`Cota de ${porConfirmar.map((s) => `${s.nombre} ${s.cota.toFixed(2)}`).join(" y ")}: la tomé de los N.P.T. negativos del plano por orden de profundidad; confírmala.`);
  avisos.push(`Muro de sótano e=${e.toFixed(2)} m con el acero MÍNIMO de la E.060 (14.3); el diseño por empuje del terreno (E.060 9.2.5) necesita el peso unitario, la cohesión y el ángulo de fricción del EMS (E.050 art. 33.3): POR VERIFICAR antes de construir.`);
  return {
    espesor: Math.round(e * 100) / 100, capas, vertical, horizontal, alturas, tope,
    alto: conocidas.length === alturas.length ? Math.round(conocidas.reduce((s, h) => s + h, 0) * 100) / 100 : null,
    recubrimiento: {exterior: MURO_SOTANO.recubrimientoExterior, interior: MURO_SOTANO.recubrimientoInterior},
    porVerificar: true, avisos, fuentes: MURO_SOTANO.fuentes,
  };
}
