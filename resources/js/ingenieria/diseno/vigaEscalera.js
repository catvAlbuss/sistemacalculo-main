// Viga de piso que recibe la llegada de la escalera. El tramo que llega y el que sale del piso se apoyan en ella
// (diseno/escalera.js: cada tramo va de viga a viga), así que toma la reacción de la losa de la escalera, Vu = wu·Ln/2 por
// metro, en el ancho de la caja. Sin esa carga, la viga del borde del hueco salía diseñada solo con su peso y su losa.
// Cargas mayoradas E.060 9.2.1 (vienen de disenarEscalera). Momentos en los apoyos, los de empotramiento perfecto; en el
// tramo, los de viga simplemente apoyada: del lado seguro los dos. Unidades: t, m.

// Carga repartida q (t/m) entre s0 y s1 de un tramo de luz L: {neg: [izq, der], pos, V: [izq, der]}.
export function efectosDeCargaParcial({q, s0, s1, L}) {
  const a = Math.max(0, Math.min(s0, L)), b = Math.max(a, Math.min(s1, L)), c = b - a;
  if (!(q > 0) || !(c > 0) || !(L > 0)) return {neg: [0, 0], pos: 0, V: [0, 0]};
  const W = q * c, Rd = (W * (a + b)) / 2 / L, Ri = W - Rd, x = a + Ri / q; // cortante nulo dentro de la carga
  // Empotramiento: integral de P·x·(L−x)²/L² y su simétrica.
  const F = (t) => (L * L * t * t) / 2 - (2 * L * t ** 3) / 3 + t ** 4 / 4, izq = (q * (F(b) - F(a))) / (L * L), der = (q * (F(L - a) - F(L - b))) / (L * L);
  return {neg: [izq, der], pos: Ri * x - (q * (x - a) ** 2) / 2, V: [Ri, Rd]};
}

// demanda: {neg: [i, m, d], pos: [i, m, d], V: [i, d]} de diseno/viga.js, más los efectos de la escalera.
export function conEscalera(demanda, e) {
  return {...demanda, neg: [demanda.neg[0] + e.neg[0], demanda.neg[1], demanda.neg[2] + e.neg[1]], pos: [demanda.pos[0], demanda.pos[1] + e.pos, demanda.pos[2]], V: [demanda.V[0] + e.V[0], demanda.V[1] + e.V[1]]};
}

/**
 * Tramos de viga que reciben la escalera. caja: la de escalerasEnPlanta (u0, u1, v0, v1, marchaU) con `llegada`: 0, 1 o
 * null (el lado, sobre la marcha, por el que llega al piso; null = no se sabe y se cargan los dos, del lado seguro).
 * tramos: [{s0, s1, pos, paraleloAMarcha}] en los ejes de la caja: s a lo largo de la viga, pos sobre la marcha (m).
 * La caja llega hasta 1.20 m más allá del último peldaño (cimentacionPlano.js): la viga puede estar en ese tramo.
 * Devuelve [{i, desde, hasta}] con el tramo cargado medido desde el inicio de la viga (s0).
 */
export function vigasDeLlegada(caja, tramos, tolerancia = 0.6, adentro = 1.3) {
  const [m0, m1, a0, a1] = caja.marchaU ? [caja.u0, caja.u1, caja.v0, caja.v1] : [caja.v0, caja.v1, caja.u0, caja.u1], salida = [];
  for (const lado of caja.llegada === 0 || caja.llegada === 1 ? [caja.llegada] : [0, 1]) {
    const borde = lado ? m1 : m0, cerca = tramos.map((t, i) => ({...t, i, d: Math.abs(t.pos - borde), dentro: lado ? borde - t.pos : t.pos - borde})).filter((t) => !t.paraleloAMarcha && t.d < (t.dentro > 0 ? Math.max(tolerancia, Math.min(adentro, (m1 - m0) / 3)) : tolerancia) && Math.min(t.s1, a1) - Math.max(t.s0, a0) > 0.3);
    const d = Math.min(...cerca.map((t) => t.d));
    for (const t of cerca) if (t.d < d + 0.1 && !salida.some((q) => q.i === t.i)) salida.push({i: t.i, desde: Math.max(t.s0, a0) - t.s0, hasta: Math.min(t.s1, a1) - t.s0});
  }
  return salida;
}
