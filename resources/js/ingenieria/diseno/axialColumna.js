// Carga axial de gravedad que baja a cada columna, piso por piso, y lo que su sección resiste (E.060 10.3.6, estribos):
// Pu = 1.4 CM + 1.7 CV ≤ 0.80·φ·Po con φ = 0.70. CM y CV son las reacciones de las vigas ya diseñadas más el peso de la
// columna, sin la reducción de sobrecarga por área y pisos de la E.020 (queda del lado seguro); no trae el sismo ni los momentos:
// que cumpla aquí es necesario, no suficiente.
import {axialMaxima, conArea, seccionDeColumna} from "./interaccionColumna.js";
import {vigasPorNudo} from "./columnaFuerte.js";

const CUANTIA_MAXIMA = 0.04; // la del despacho en columnaFuerte.js: con más, la unión no se arma
const PHI = 0.7, MAXIMA = 0.8, r2 = (v) => Math.round(v * 100) / 100;

/** niveles: [{vigas, losa}] de abajo a arriba, altos: altura de cada uno; varillasDe(c) → {varillas, porBarra}. Una fila por tipo, la peor. */
export function axialDeColumnas({columnas = [], niveles = [], altos = [], varillasDe, fc = 210, fcVigas = 210, fy = 4200} = {}) {
  const llegan = vigasPorNudo({columnas, niveles, fcVigas, fy}), peores = new Map();
  for (const c of columnas) {
    if (!(c.contorno?.length > 2)) continue;
    let cm = 0, cv = 0, pisos = 0;
    niveles.forEach((_, n) => {
      const vs = llegan(c, n).map((e) => e.v);
      if (!vs.length) return;
      pisos++;
      cm += vs.reduce((s, v) => s + ((v.calculo?.wcm ?? 0) * v.largo) / 2, 0) + c.area * 2.4 * (altos[n] ?? 3);
      cv += vs.reduce((s, v) => s + ((v.calculo?.wcv ?? 0) * v.largo) / 2, 0);
    });
    if (!(cm > 0)) continue;
    const {varillas, porBarra} = varillasDe(c), S = seccionDeColumna(c.contorno, conArea(varillas, porBarra), {fc, fy});
    const Pu = 1.4 * cm + 1.7 * cv, phiPn = MAXIMA * PHI * axialMaxima(S), razon = Pu / phiPn;
    // Acero que la haría cumplir con la misma sección, o null si ni con la cuantía máxima alcanza.
    const Ag = S.Ag * 1e4, pide = ((Pu * 1000) / (MAXIMA * PHI) - 0.85 * fc * Ag) / (fy - 0.85 * fc), As = razon > 1.005 ? (pide / Ag <= CUANTIA_MAXIMA ? {As: r2(pide), cuantia: r2((pide / Ag) * 100)} : null) : undefined;
    if (!(peores.get(c.tipo)?.razon >= razon)) peores.set(c.tipo, {tipo: c.tipo, eje: c.eje, pisos, Pu: r2(Pu), phiPn: r2(phiPn), razon: r2(razon), cumple: razon <= 1.005, ...(As === undefined ? {} : {acero: As})});
  }
  return [...peores.values()].sort((a, b) => b.razon - a.razon);
}

export const remedioAxial = (x) => (x.acero ? `subir su acero a ${x.acero.As.toFixed(0)} cm² (${x.acero.cuantia.toFixed(1)} %) o agrandarla` : "agrandar la sección");
