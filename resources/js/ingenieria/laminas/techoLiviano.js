// Cargas de un techo de cobertura liviana (sin losa) para las vigas que lo reciben, en t/m² de planta.
// Fuentes, una por valor:
//  · Carga viva: E.020, carga viva del techo: 30 kgf/m² para planchas onduladas o plegadas, calaminas y similares,
//    con cualquier pendiente, salvo donde pueda acumularse nieve.
//  · Cubierta: plancha TR4 de 0.5 mm (partida del despacho 02.04.02.02) con 1.20 m² de plancha por m² cubierto.
//  · Correas: el mismo tubo y la misma separación que mide la planilla (metrado.js → correas).
//  · Viento: E.020, presión estática 0.005·C·Vh² con la velocidad mínima de 75 km/h hasta 10 m de altura. La
//    velocidad del lugar no está en los datos y estos coeficientes no se pudieron cotejar con el texto de la norma:
//    van como verificación y con aviso (`porConfirmar`).
//  · Combinaciones: E.060 9.2: 1.4 CM + 1.7 CV; 1.25 (CM + CV + CVi); 0.9 CM − 1.25 CVi.
const ACERO = 7850; // kg/m³

const CV_LIVIANA = 30, PLANCHA = {espesor: 0.0005, desarrollo: 1.2}, VIENTO = {V: 75, k: 0.005, exponente: 0.22};

// Peso por metro del tubo cuadrado escrito en la descripción de las correas (2"X2"X2.00mm).
export function pesoTubo(descripcion = "") {
  const m = /(\d+(?:\.\d+)?)"\s*X\s*(\d+(?:\.\d+)?)"\s*X\s*(\d+(?:[.,]\d+)?)\s*mm/i.exec(descripcion);
  if (!m) return null;
  const [a, b, e] = [Number(m[1]) * 0.0254, Number(m[2]) * 0.0254, Number(m[3].replace(",", ".")) / 1000];
  return 2 * (a + b - 2 * e) * e * ACERO;
}

/** pendiente en m/m; altura del techo en m; correas: {separacion, descripcion}. */
export function cargasTechoLiviano({pendiente = 0, altura = 0, correas = {}} = {}) {
  const k = Math.sqrt(1 + pendiente ** 2), grados = (Math.atan(pendiente) * 180) / Math.PI;
  const plancha = PLANCHA.espesor * PLANCHA.desarrollo * ACERO * k, tubo = pesoTubo(correas.descripcion);
  const deCorreas = tubo && correas.separacion > 0 ? (tubo / correas.separacion) * k : 0;
  const cm = plancha + deCorreas, Vh = VIENTO.V * Math.max(1, altura / 10) ** VIENTO.exponente, q = VIENTO.k * Vh ** 2;
  // Más de 15°: +0.7 / −0.3 a barlovento y −0.6 a sotavento; hasta 15°: +0.3 / −0.7. Con ±0.3 de presión interior.
  const [presion, succion] = (grados > 15 ? [0.7, 0.6] : [0.3, 0.7]).map((c) => (c + 0.3) * q);
  // La viga se diseña con 1.4 CM + 1.7 CV: si el viento hacia abajo pide más, la carga viva equivalente lo recoge.
  const cvDiseno = Math.max(CV_LIVIANA, (1.25 * (cm + CV_LIVIANA + presion) - 1.4 * cm) / 1.7);
  const levanta = Math.max(0, 1.25 * succion - 0.9 * cm);
  const r1 = (v) => Math.round(v * 10) / 10;
  return {cm: cm / 1000, cv: cvDiseno / 1000,
    detalle: {cubierta: r1(plancha), correas: r1(deCorreas), cm: r1(cm), cv: CV_LIVIANA, cvDiseno: r1(cvDiseno), viento: {V: r1(Vh), presion: r1(presion), succion: r1(succion), levanta: r1(levanta), porConfirmar: true}}};
}

export const avisoTechoLiviano = ({cubierta, correas, cv, cvDiseno, viento: w}) => `Techo de cobertura liviana: las vigas se diseñan con cubierta ${cubierta} + correas ${correas} kg/m², carga viva ${cv} kg/m² (E.020) y viento de ${w.V} km/h (${w.presion} kg/m² hacia abajo${cvDiseno > cv ? `, que con U = 1.25 (CM + CV + CVi) manda y equivale a ${cvDiseno} kg/m² de carga viva` : ""}; ${w.succion} kg/m² de succión). La fijación de la plancha y de las correas debe resistir ${w.levanta} kg/m² hacia arriba. Confirma la velocidad del viento del lugar, los coeficientes de la E.020 y si puede acumularse nieve.`;
