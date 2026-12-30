// Parasoles verticales de concreto («C-Z») en planta, como los planos firmados de ILO: su contorno inclinado,
// el código al costado y, en la planta de cimiento corrido, el tramo de cimiento que lleva cada uno.
import {L, line, pline, text, hatch} from "../cad/primitives.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";

// Largo (d) y ancho (n) de la lámina, unitarios, y las esquinas de una franja de ese largo y el ancho pedido.
function franja(p, ancho, largo = p.b) {
  const [a, b, c] = p.contorno, l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
  const [u, w, l] = l1 >= l2 ? [a, b, l1] : [b, c, l2], d = {x: (w.x - u.x) / l, y: (w.y - u.y) / l}, n = {x: -d.y, y: d.x};
  const q = (s, t) => ({x: p.x + d.x * s + n.x * t, y: p.y + d.y * s + n.y * t});
  return {d, n, q, esquinas: [q(-largo / 2, -ancho / 2), q(largo / 2, -ancho / 2), q(largo / 2, ancho / 2), q(-largo / 2, ancho / 2)]};
}
const pt = (p) => [Math.round(p.x * 10000) / 10000, Math.round(p.y * 10000) / 10000];

/** Puntos que ocupan (con su cimiento): los ejes y sus burbujas van por fuera. */
export function bordesDeParasoles(parasoles) {
  return (parasoles ?? []).flatMap((p) => franja(p, CRITERIOS.parasoles.cimiento.ancho).esquinas);
}

export function dibujarParasoles(parasoles, {cimiento = false} = {}) {
  const P = CRITERIOS.parasoles, prim = [];
  for (const p of parasoles ?? []) {
    const f = franja(p, P.cimiento.ancho);
    prim.push(pline(L.COLUMNAS, p.contorno.map(pt), true), hatch(L.COLUMNAS, p.contorno.map(pt), {solido: true}));
    if (cimiento) prim.push(line(L.CIMIENTO, pt(f.esquinas[0]), pt(f.esquinas[1])), line(L.CIMIENTO, pt(f.esquinas[1]), pt(f.esquinas[2])), line(L.CIMIENTO, pt(f.esquinas[2]), pt(f.esquinas[3])), line(L.CIMIENTO, pt(f.esquinas[3]), pt(f.esquinas[0])));
    let ang = (Math.atan2(f.d.y, f.d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    // El código entre la lámina y el borde de su cimiento, sin tocar ninguno.
    prim.push(text(L.COLUMNAS_ID, pt(f.q(0, (p.h / 2 + P.cimiento.ancho / 2) / 2)), P.codigo, 0.1, Math.round(ang * 10) / 10));
  }
  return prim;
}
