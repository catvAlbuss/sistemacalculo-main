// Viga cumbrera: una sola sección, calculada antes de dibujar, para la planta, el pórtico, el cuadro, el metrado y
// la memoria.
//   b = ancho de las vigas de los ejes; h = luz / 12 a 5 cm (predimensionamiento del despacho), desde 0.30 m y sin
//   pasar de la viga secundaria del proyecto; sube de 5 en 5 cm hasta cumplir flexión y cortante (E.060 10 y 11).
//   En las planillas del despacho la cumbrera tampoco lleva la sección de la viga principal: área 0.12 m² y perímetro
//   0.92 m en VINCHOS 1, 2 y 5 (~0.30x0.40), 0.08 m² y 0.71 m en VINCHOS 3, 8, 10, 11 y 14 (~0.30x0.30).
//   Carga: con viguetas paralelas a ella, la franja de 0.60 m que le toca (como toda viga paralela a las viguetas);
//   si las viguetas le llegan, media luz a cada lado. U = 1.4 CM + 1.7 CV (E.060 9.2.1).
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {disenarSecundaria} from "./viga.js";

const {peralteMinimo: PERALTE_MINIMO, peralteMaximo: PERALTE_MAXIMO, luzSobrePeralte: LUZ_SOBRE_PERALTE, franjaParalela: FRANJA_PARALELA} = CRITERIOS.vigas.cumbrera;
const r2 = (v) => Math.round(v * 100) / 100;
const px = (p, e) => p.x * e.x + p.y * e.y;

// luz (m, entre las vigas que la apoyan), franja (m de losa que carga), cmLosa y cv en t/m². Sin cargas devuelve solo
// la sección (armado null: queda como supuesto).
export function disenarCumbrera({luz, b, secundaria = 0.4, franja = FRANJA_PARALELA, cmLosa = null, cv = 0, fc = CRITERIOS.concreto.vigas}) {
  let h = r2(Math.min(Math.max(PERALTE_MINIMO, secundaria), Math.max(PERALTE_MINIMO, Math.ceil(luz / LUZ_SOBRE_PERALTE / 0.05 - 1e-9) * 0.05)));
  if (!(cmLosa > 0)) return {b, h, luz: r2(luz), franja, armado: null};
  for (;; h = r2(h + 0.05)) {
    const w = 1.4 * (franja * cmLosa + 2.4 * b * h) + 1.7 * franja * cv, M = (w * luz ** 2) / 8;
    // Apoyo simple para el momento de abajo y la mitad arriba, por la continuidad sobre cada viga (lado seguro).
    const armado = disenarSecundaria({b, h, Msup: M / 2, Minf: M, Vu: (w * luz) / 2, fc, barras: ['1/2"', '5/8"', '3/4"', '1"']});
    if (armado.cumple || h >= PERALTE_MAXIMO - 1e-9) return {b, h, luz: r2(luz), franja, armado};
  }
}

// Apoyos de una cumbrera que pasa por el punto a en la dirección d (unitaria), de s0 a s1: las vigas de los ejes que
// la cruzan. datos (aligeradoPlano → apoyosCumbrera): {tramos: [{a, b, d}], dirViguetas, cmLosa, cv, b, secundaria}.
export function cumbreraSobreVigas({a, d, s0, s1}, datos) {
  const n = {x: -d.y, y: d.x}, t = px(a, n), tramos = datos?.tramos ?? [];
  const cruces = tramos.filter((v) => Math.abs(px(v.d, d)) < 0.2 && Math.min(px(v.a, n), px(v.b, n)) < t + 0.3 && Math.max(px(v.a, n), px(v.b, n)) > t - 0.3)
    .map((v) => px(v.a, d)).filter((s) => s > s0 - 0.5 && s < s1 + 0.5).sort((p, q) => p - q).filter((s, i, l) => i === 0 || s - l[i - 1] > 0.5);
  const luz = cruces.length >= 2 ? Math.max(...cruces.slice(1).map((s, i) => s - cruces[i])) : s1 - s0;
  // Viguetas que le llegan: media distancia a la viga paralela de cada lado.
  let franja = FRANJA_PARALELA;
  if (datos?.dirViguetas && Math.abs(px(datos.dirViguetas, d)) < 0.5) {
    const otras = tramos.filter((v) => Math.abs(px(v.d, d)) > 0.9).map((v) => px(v.a, n) - t);
    const lados = [Math.min(...otras.filter((x) => x > 0.3)), Math.min(...otras.filter((x) => x < -0.3).map((x) => -x))].filter(Number.isFinite);
    if (lados.length) franja = Math.max(FRANJA_PARALELA, lados.reduce((p, q) => p + q, 0) / 2);
  }
  return {...disenarCumbrera({luz: Math.max(0.5, luz), b: datos?.b ?? CRITERIOS.vigas.ancho, secundaria: datos?.secundaria, franja, cmLosa: datos?.cmLosa, cv: datos?.cv}), apoyos: cruces.length};
}
