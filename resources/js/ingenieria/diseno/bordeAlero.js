// Alero de losa sin viga en su borde: se comprueba que la losa lo sostiene sola antes de dibujarlo así. Un borde sin viga
// nunca es un silencio: sale con su estado en la lámina, la memoria y el estado de uso (que bloquea la emisión).
//   perpendicular: las viguetas siguen en voladizo; M = w·a²/2 + P·a en la cara de la viga (E.060 8.11, 10 y 11);
//   paralela: el alero descansa en la vigueta del borde, de viga a viga, con la carga P encima; las vigas que la
//             reciben salen en voladizo hasta el borde;
//   maciza: franja de 1 m en voladizo.
// Peralte para no calcular deflexiones (E.060 Tabla 9.1): voladizo ℓ/8 nervada y ℓ/10 maciza; vigueta continua ℓ/21,
// un extremo discontinuo ℓ/18.5 y simple ℓ/16. Con menos peralte la deflexión hay que calcularla: queda como «falta».
// Unidades: t, m.
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {aceroFlexion, FI_CORTE, VARILLAS} from "./zapata.js";
import {areaBarras, minimosVigueta, peralteUtilLosa, VIGUETA} from "./vigueta.js";

const r3 = (v) => Math.round(v * 1000) / 1000;
const cortante = (b, d, fc, f = 1) => FI_CORTE * f * 0.17 * Math.sqrt(fc * 0.0980665) * 101.97162 * b * d;

// tipo; volado a (m, desde la cara de la viga); h; wu (t/m² mayorada); Pu (t/m mayorada en el borde); superior e inferior:
// barras de la vigueta [{n, d}] (o cm²/m en maciza, superiorPorMetro); luz y extremos discontinuos (0, 1 o 2) si es paralela.
// Devuelve {estado: "cumple" | "no cumple" | "falta", motivos, Mu, Vu, ...}. Sin un dato necesario, «falta».
export function verificarAleroSinViga({tipo, volado, h, wu, Pu = 0, superior = null, inferior = null, superiorPorMetro = null, luz = null, discontinuos = 0, fc = CRITERIOS.concreto.losa, fy = CRITERIOS.acero.fy} = {}) {
  const base = {tipo: tipo ?? null, volado: volado > 0 ? r3(volado) : null};
  if (!["perpendicular", "paralela", "maciza"].includes(tipo) || !(volado > 0) || !(h > 0) || !(wu > 0) || (tipo === "paralela" && !(luz > 0))) return {...base, estado: "falta", motivos: ["sin los datos para comprobar la losa"]};
  const d = peralteUtilLosa(h), {bw, bf} = VIGUETA, mal = [], falta = [];
  // Acero que pide el momento, con el mínimo de la vigueta y su excepción (E.060 10.5.3).
  const pide = (Mu, b, min) => { const As = aceroFlexion(Mu, b, d, {fc, fy}); return As === null ? Infinity : Math.max(As, Math.min(min, (4 / 3) * As)); };
  const compara = (nombre, As, hay) => { if (!(hay > 0)) falta.push(`acero ${nombre} sin definir`); else if (As > hay + 0.01) mal.push(`flexión: pide ${Number.isFinite(As) ? `${As.toFixed(2)} cm²` : "más peralte"} de acero ${nombre} y hay ${hay.toFixed(2)}`); };
  let Mu, Vu, Vn, hMinimo;
  if (tipo === "paralela") {
    const w = bf * wu + Pu, min = minimosVigueta(h, {fc, fy});
    Mu = (w * luz ** 2) / (discontinuos === 2 ? 8 : 10);
    Vu = w * (luz / 2) * (discontinuos === 2 ? 1 : 1.15) - w * d; Vn = cortante(bw, d, fc, 1.1);
    compara("inferior", pide(Mu, bf, min.pos), areaBarras(inferior));
    compara("superior", pide(discontinuos === 2 ? (w * luz ** 2) / 24 : Mu, bw, min.neg), areaBarras(superior));
    hMinimo = luz / [21, 18.5, 16][discontinuos];
  } else {
    const b = tipo === "maciza" ? 1 : bf, bNervio = tipo === "maciza" ? 1 : bw;
    Mu = b * ((wu * volado ** 2) / 2 + Pu * volado); Vu = b * (wu * Math.max(0, volado - d) + Pu); Vn = cortante(bNervio, d, fc, tipo === "maciza" ? 1 : 1.1);
    if (tipo === "maciza") compara("superior por metro", pide(Mu, 1, (0.0018 * 100 * h * 100) / 2), superiorPorMetro);
    else compara("superior", pide(Mu, bw, minimosVigueta(h, {fc, fy}).neg), areaBarras(superior));
    hMinimo = volado / (tipo === "maciza" ? 10 : 8);
  }
  if (Vu > Vn * 1.005) mal.push(`cortante: ${Vu.toFixed(2)} t pasa de ${Vn.toFixed(2)} t`);
  if (h < hMinimo - 1e-6) falta.push(`deflexión: h = ${h.toFixed(2)} m es menor que ${hMinimo.toFixed(2)} m (E.060 Tabla 9.1), hay que calcularla`);
  return {...base, estado: mal.length ? "no cumple" : falta.length ? "falta" : "cumple", motivos: [...mal, ...falta], Mu: r3(Mu), Vu: r3(Vu), Vn: r3(Vn), hMinimo: r3(hMinimo), ...(tipo === "paralela" ? {luz: r3(luz)} : {})};
}

// La viga que lleva el alero hasta el borde: su acero corrido de arriba toma el voladizo. Devuelve el motivo si no alcanza, o null.
export function voladizoDeViga({b, h, volado, ancho, wu, Pu = 0, corridas, fc = CRITERIOS.concreto.vigas, fy = CRITERIOS.acero.fy, recubrimiento = 0.04}) {
  if (!corridas?.n) return "la viga que recibe el alero no tiene acero calculado";
  const Mu = ancho * ((wu * volado ** 2) / 2 + Pu * volado) + (1.4 * 2.4 * b * h * volado ** 2) / 2, As = aceroFlexion(Mu, b, h - recubrimiento - 0.02, {fc, fy});
  const hay = corridas.n * (VARILLAS.find((v) => v.d === corridas.barra)?.area ?? 0);
  return As === null || As > hay + 0.01 ? `la viga ${b.toFixed(2)}x${h.toFixed(2)} que recibe el alero pide ${As === null ? "más sección" : `${As.toFixed(1)} cm² arriba y lleva ${hay.toFixed(1)}`}` : null;
}
