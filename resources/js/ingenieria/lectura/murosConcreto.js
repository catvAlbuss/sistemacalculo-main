// Muros de concreto del primer piso (contención de un desnivel) dibujados en la planta de arquitectura.
// No son albañilería: van en PLACAS del metrado y llevan malla en dos caras.
//
// Hacen falta las dos señales a la vez (medido con las planillas firmadas de VINCHOS: 6 → 9.4 m de 9.51;
// 9 → 14.0 de 14.08; 10 → 9.4 de 9.37; ninguno de más en los otros 23 planos):
//  - la planta lo anota («Muro de contención», «MURO DE CONTENCION A=0.20M»), y
//  - su espesor no es de ladrillo: 0.20 m (con tarrajeo en una o dos caras, 0.215–0.23) o 0.24 con tarrajeo
//    en una sola cara (0.255), porque la otra da al terreno. Soga y cabeza dan 0.13–0.16 y 0.24–0.27–0.28.
const NOTA = /(muro|placa)s?\s+de\s+(contenci|concreto)/i;

export function espesorDeConcreto(e) {
  if (e >= 0.195 && e <= 0.235) return 0.2;
  if (e >= 0.25 && e <= 0.26) return 0.24;
  return null;
}

/** ¿La planta (caja de sus ejes, en metros, con 2 m alrededor) anota un muro de concreto? */
export function anotaMuroDeConcreto(items, ejes, k = 1) {
  const ps = (ejes ?? []).flatMap((e) => [e.p, e.q]);
  if (!ps.length) return false;
  const m = 2, x0 = Math.min(...ps.map((p) => p.x)) - m, x1 = Math.max(...ps.map((p) => p.x)) + m, y0 = Math.min(...ps.map((p) => p.y)) - m, y1 = Math.max(...ps.map((p) => p.y)) + m;
  return items.some((it) => it.tipo === "texto" && NOTA.test(it.texto ?? "") && it.centro.x / k > x0 && it.centro.x / k < x1 && it.centro.y / k > y0 && it.centro.y / k < y1);
}
