// Espectros de NORMA en un .e2k de ETABS: la función no trae puntos T–Sa, trae los parámetros
//   FUNCTION "Y antiguo"  FUNCTYPE "SPECTRUM"  SPECTYPE "PERU NTE E.030 2014"  ZONE ZONE3
//            CATEGORY A  SOILTYPE S3  IA 1  IP 1  R0 8
// y ETABS dibuja la curva. Aquí se genera igual (Sa/g = Z·U·C·S/R, R = R0·Ia·Ip; C = 2.5,
// 2.5·TP/T o 2.5·TP·TL/T²), con las tablas de la E.030 del proyecto (criterios/datosProyecto.js).
// Validado con MODULO 15: «Y antiguo» (zona 3, A, S3, R0 8) da la misma curva que «X antiguo», que
// el mismo .e2k trae con puntos (meseta 0.1969, TP = 1.0, TL = 1.6).
import {E030} from "../../ingenieria/criterios/datosProyecto.js";

const r4 = (v) => Math.round(v * 1e4) / 1e4;

// Parámetros de la línea FUNCTION (tokens sin comillas: ZONE ZONE3, CATEGORY A, SOILTYPE S3…).
export function parametrosNormaE2k(linea) {
  const tok = (clave) => new RegExp(`(?:^|\\s)${clave}\\s+"?([^\\s"]+)"?`, "i").exec(linea)?.[1] ?? null;
  const zona = Number(String(tok("ZONE") ?? "").replace(/\D/g, "")) || null;
  const num = (clave, def) => (tok(clave) !== null && Number.isFinite(Number(tok(clave))) ? Number(tok(clave)) : def);
  return {zona, categoria: (tok("CATEGORY") ?? "").toUpperCase(), suelo: (tok("SOILTYPE") ?? "").toUpperCase(), ia: num("IA", 1), ip: num("IP", 1), r0: num("R0", null)};
}

// ¿Es un espectro de la E.030 peruana que sabemos generar?
export const esEspectroE030 = (spectype) => /E\.?\s*030/i.test(String(spectype ?? "")) && /PERU|NTE/i.test(String(spectype ?? ""));

// Puntos T–Sa (Sa en g) o null si faltan parámetros. Malla fina y con TP y TL exactos (los quiebres).
export function espectroDeNormaE2k(p) {
  const Z = E030.Z[p.zona];
  const S = E030.S[p.zona]?.[p.suelo];
  const per = E030.periodos[p.suelo];
  const cat = p.categoria === "A" ? "A2" : p.categoria;
  const U = E030.categorias[cat]?.U;
  const R = p.r0 ? p.r0 * (p.ia || 1) * (p.ip || 1) : null;
  if (!Z || !S || !per || !U || !R) return null;
  const {Tp, TL} = per;
  const C = (T) => (T < Tp ? 2.5 : T < TL ? 2.5 * (Tp / T) : 2.5 * ((Tp * TL) / (T * T)));
  const Ts = new Set([Tp, TL].map(r4));
  for (let T = 0; T < 2 - 1e-9; T += 0.05) Ts.add(r4(T));
  for (let T = 2; T < 4 - 1e-9; T += 0.1) Ts.add(r4(T));
  for (let T = 4; T <= 10 + 1e-9; T += 0.25) Ts.add(r4(T));
  return {
    points: [...Ts].sort((a, b) => a - b).map((T) => ({T, Sa: r4((Z * U * C(T) * S) / R)})),
    descripcion: `E.030: Z=${Z}, U=${U}, S=${S}, TP=${Tp}, TL=${TL}, R=${R}`,
  };
}
