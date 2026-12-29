// Columnas dibujadas con su tarrajeo. Hay arquitecturas que dibujan la columna terminada (0.43x0.43,
// 0.33x0.63, 1.03x1.03) y el ingeniero estructura el concreto (0.40x0.40, 0.30x0.60, 1.00x1.00):
// 1.5 cm de tarrajeo por cara. Solo se descuenta si es la costumbre de todo el plano: casi todos los
// lados terminan en 3 u 8 cm y casi ninguno en múltiplo de 5 (ILO: 10 de 10 módulos; VINCHOS: 0 de 15).

export const TARRAJEO = 0.015;
const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const area2 = (P) => P.reduce((s, a, i) => s + a.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * a.y, 0);

export function dibujadasConTarrajeo(columnas) {
  const lados = columnas.flatMap((c) => [c.b, c.h]).filter((v) => v > 0);
  if (lados.length < 6) return false;
  const resto = (v) => ((Math.round(v * 100) % 5) + 5) % 5;
  const con = lados.filter((v) => resto(v) === 3).length, exactos = lados.filter((v) => resto(v) === 0).length;
  return con >= 0.65 * lados.length && exactos <= 0.1 * lados.length;
}

// Contorno metido `d` hacia adentro (sirve para L, T y U). Null si algún lado desaparece.
function meter(original, d) {
  const P = original.filter((p, i) => { const q = original[(i + 1) % original.length]; return Math.hypot(q.x - p.x, q.y - p.y) > 1e-4; });
  const n = P.length;
  if (n < 3) return null;
  const s = area2(P) >= 0 ? 1 : -1;
  const lados = P.map((a, i) => {
    const b = P[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y), u = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    return {p: {x: a.x - u.y * d * s, y: a.y + u.x * d * s}, u};
  });
  const Q = lados.map((b, i) => {
    const a = lados[(i - 1 + n) % n], den = a.u.x * b.u.y - a.u.y * b.u.x;
    if (Math.abs(den) < 1e-6) return b.p; // vértice en medio de un lado recto
    const t = ((b.p.x - a.p.x) * b.u.y - (b.p.y - a.p.y) * b.u.x) / den;
    return {x: a.p.x + a.u.x * t, y: a.p.y + a.u.y * t};
  });
  return area2(Q) * s > 0 ? Q : null;
}

// Cambia las columnas a su medida de concreto. Devuelve cuántas cambió (0: el plano no trae tarrajeo).
export function quitarTarrajeo(columnas) {
  if (!dibujadasConTarrajeo(columnas)) return 0;
  let n = 0;
  for (const c of columnas) {
    const Q = c.contorno?.length >= 3 ? meter(c.contorno, TARRAJEO) : null;
    if (!Q) continue;
    const xs = Q.map((p) => p.x), ys = Q.map((p) => p.y);
    Object.assign(c, {contorno: Q, b: r2(Math.max(...xs) - Math.min(...xs)), h: r2(Math.max(...ys) - Math.min(...ys)), area: r4(Math.abs(area2(Q)) / 2)});
    n++;
  }
  return n;
}
