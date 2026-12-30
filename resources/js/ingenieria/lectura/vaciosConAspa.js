// Doble altura: el arquitecto cruza el ambiente que no tiene piso con dos diagonales de esquina a esquina
// (ILO 3: dos ambientes; ILO 5: el salón). Ahí la losa de entrepiso no pasa: contarla cobraba concreto,
// ladrillo, encofrado y acero de una losa que no existe.
//
// Devuelve los rectángulos [{u0, u1, v0, v1, area}] en metros, en las direcciones u y v de la planta.
const LARGO_MIN = 3, LADO_MIN = 2, AREA_MIN = 8; // menos que eso es un ducto, un mueble o el símbolo de una puerta

export function vaciosConAspa(items, {puntos, u, v, k = 1}) {
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const ru = puntos.map((p) => pr(p, u)), rv = puntos.map((p) => pr(p, v));
  const U0 = Math.min(...ru) - 0.5, U1 = Math.max(...ru) + 0.5, V0 = Math.min(...rv) - 0.5, V1 = Math.max(...rv) + 0.5;
  const diagonales = [];
  for (const i of items) {
    if ((i.tipo !== "linea" && i.tipo !== "poli") || i.puntos?.length !== 2) continue;
    const [a, b] = i.puntos.map((p) => { const m = {x: p.x / k, y: p.y / k}; return {a: pr(m, u), b: pr(m, v)}; });
    const du = b.a - a.a, dv = b.b - a.b, l = Math.hypot(du, dv);
    if (l < LARGO_MIN || Math.min(Math.abs(du), Math.abs(dv)) < LADO_MIN * 0.95) continue;
    const c = {u0: Math.min(a.a, b.a), u1: Math.max(a.a, b.a), v0: Math.min(a.b, b.b), v1: Math.max(a.b, b.b), sube: du * dv > 0};
    if (c.u0 < U0 || c.u1 > U1 || c.v0 < V0 || c.v1 > V1) continue;
    diagonales.push(c);
  }
  const area = (c) => Math.max(0, c.u1 - c.u0) * Math.max(0, c.v1 - c.v0);
  const vacios = [];
  for (const a of diagonales) {
    if (!a.sube) continue;
    for (const b of diagonales) {
      if (b.sube) continue;
      // Las dos cruzan el mismo rectángulo (una puede arrancar en el borde de un descanso: ILO 3).
      const comun = area({u0: Math.max(a.u0, b.u0), u1: Math.min(a.u1, b.u1), v0: Math.max(a.v0, b.v0), v1: Math.min(a.v1, b.v1)});
      const r = {u0: Math.min(a.u0, b.u0), u1: Math.max(a.u1, b.u1), v0: Math.min(a.v0, b.v0), v1: Math.max(a.v1, b.v1)};
      r.area = area(r);
      if (r.area < AREA_MIN || comun < 0.75 * r.area) continue;
      if (!vacios.some((o) => area({u0: Math.max(o.u0, r.u0), u1: Math.min(o.u1, r.u1), v0: Math.max(o.v0, r.v0), v1: Math.min(o.v1, r.v1)}) > 0.5 * Math.min(o.area, r.area))) vacios.push(r);
    }
  }
  return vacios;
}
