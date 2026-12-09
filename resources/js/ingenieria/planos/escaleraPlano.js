// Detalle de escalera (corte longitudinal de un tramo), como el expediente: "DETALLE ESCALERA
// TRAMO I ESC.: 1/25". Pasos, contrapasos, garganta, descanso, acero y sus llamadas.
//
// Predimensionamiento (criterio usual en Perú; el ingeniero lo confirma):
//  - contrapaso ≤ 0.175 m: n = ceil(altura de entrepiso / 0.175) repartido entre los tramos;
//  - paso: el de la arquitectura (0.25–0.30 m);
//  - garganta t = L/25 (L: proyección horizontal del tramo + descanso), mínimo 0.15 m;
//  - acero: el del despacho (Ø1/2" @0.20 inferior, Ø3/8" @0.20 negativo, Ø3/8" @0.25 de repartición)
//    verificado y, si no alcanza, cerrado por diseno/escalera.js (E.060 9.2.1, 9.7.2, 9.7.3, 11.3.1.1, 12.5.2).

import {L, line, pline, text, circle, cota} from "../cad/primitives.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {disenarEscalera} from "../diseno/escalera.js";
import {anchoTexto} from "../laminas/rotulo.js";

const r2 = (v) => Math.round(v * 100) / 100;
const ceil05 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;
// Valores del despacho en criterios/criteriosEstructurales.js (CRITERIOS.escalera), con su fuente.
export const CRITERIOS_ESCALERA = CRITERIOS.escalera;
// Peso por metro de cada barra (kg/m, ASTM A615).
const KG_M = {'3/8"': 0.56, '1/2"': 0.994, '5/8"': 1.552, '3/4"': 2.235, '1"': 3.973};

// escalera: {tramos: [{peldanos, huella, ancho}]} de escalerasEnPlanta; altura: de piso a piso (m).
export function predimensionarEscalera(escalera, altura) {
  const C = CRITERIOS_ESCALERA;
  const contrapasos0 = Math.ceil(altura / C.contrapasoMax);
  // Tramos por nivel: los que se ven en la planta o, si la planta muestra menos, los que salen de
  // sus peldaños (un tramo de k peldaños dibujados sube k + 1 contrapasos: ilo 3 tramos de 7) y
  // nunca más de 17 contrapasos seguidos (RNE A.010).
  const pelda = (escalera?.tramos ?? []).map((t) => t.peldanos).filter((x) => x > 0).sort((a, b) => a - b);
  const porPlanta = pelda.length ? Math.round(contrapasos0 / (pelda[Math.floor(pelda.length / 2)] + 1)) : 1;
  const nTramos = Math.max(1, escalera?.tramos?.length ?? 1, porPlanta, Math.ceil(contrapasos0 / 17));
  const contrapasos = Math.max(2 * nTramos, contrapasos0);
  const cp = altura / contrapasos;
  const huellas = (escalera?.tramos ?? []).map((t) => t.huella).filter((x) => x >= 0.25 && x <= 0.32);
  const paso = huellas.length ? r2(huellas.sort((a, b) => a - b)[Math.floor(huellas.length / 2)]) : 0.3;
  const ancho = Math.max(...(escalera?.tramos ?? [{ancho: 1.2}]).map((t) => t.ancho), 0.9);
  const porTramo = Math.ceil(contrapasos / nTramos);
  const Lh = (porTramo - 1) * paso + C.descanso;
  const t = Math.max(C.gargantaMin, ceil05(Lh / 25));
  return {nTramos, contrapasos, porTramo, cp: r2(cp), cpExacto: cp, paso, ancho: r2(ancho), garganta: r2(t), Lh: r2(Lh)};
}

// Corte de un tramo: n contrapasos, n-1 pasos y el descanso arriba. Coordenadas en metros.
export function detalleEscalera(dim, {nombre = "TRAMO I"} = {}) {
  const C = CRITERIOS_ESCALERA;
  const n = dim.porTramo, p = dim.paso, cp = dim.cpExacto, t = dim.garganta;
  const H = n * cp, xLanding = (n - 1) * p, xFin = xLanding + C.descanso;
  const cos = p / Math.hypot(p, cp), m = cp / p, dy = t / cos;
  const prim = [];
  // Perfil de concreto: peldaños arriba, garganta y descanso abajo.
  const arriba = [[0, 0]];
  for (let i = 0; i < n; i++) { arriba.push([i * p, (i + 1) * cp]); if (i < n - 1) arriba.push([(i + 1) * p, (i + 1) * cp]); }
  arriba.push([xFin, H]);
  const xb = (H - t + dy) / m;
  const contorno = [...arriba, [xFin, H - t], [xb, H - t], [0, -dy]];
  prim.push(pline(L.ALIGERADO, contorno.map(([x, y]) => [r2(x * 1000) / 1000, r2(y * 1000) / 1000]), true));
  // Apoyo inferior (cimiento de la escalera) y nivel de piso.
  prim.push(pline(L.ALIGERADO, [[-0.25, -dy], [0.35, -dy], [0.35, -dy - 0.5], [-0.25, -dy - 0.5]], true));
  prim.push(line(L.NIVELES, [-1.0, 0], [-0.05, 0]), line(L.NIVELES, [xFin + 0.05, H], [xFin + 0.9, H]));
  const h = 0.12;
  prim.push(text(L.NIVELES, [-0.6, 0.08], "NPT ±0.00", h * 0.8), text(L.NIVELES, [xFin + 0.5, H + 0.08], `NPT +${H.toFixed(2)}`, h * 0.8));
  // Acero inferior a 3 cm: sube por la garganta, sigue por el descanso y ancla abajo con gancho.
  const rec = 0.03, dyr = rec / cos;
  const xbr = (H - t + rec + dy - dyr) / m;
  prim.push(pline(L.ACERO_LONG, [[0.05, -dy + dyr + 0.05 * m - 0.35], [0.05, -dy + dyr + 0.05 * m], [xbr, H - t + rec], [xFin - rec, H - t + rec], [xFin - rec, H - rec]]));
  // Negativos en los apoyos (L/4) bajo la cara superior.
  const lneg = Math.max(0.6, dim.Lh / 4);
  const yTop = (x) => m * x - 0.04 / cos; // bajo los quiebres de los peldaños (dentro del concreto)
  prim.push(pline(L.ACERO_LONG, [[0.05, -dy + 0.15], [0.05, yTop(0.05) - 0.02], [lneg, yTop(lneg) - 0.02]]));
  prim.push(pline(L.ACERO_LONG, [[xLanding - lneg, yTop(xLanding - lneg) - 0.02], [xLanding - 0.02, H - 0.05], [xFin - rec, H - 0.05]]));
  // Transversales: puntos a lo largo de la garganta.
  for (let x = 0.3; x < xb - 0.1; x += C.aceroTransv.separacion) prim.push(pline(L.ACERO_LONG, [[x - 0.012, m * x - dy + dyr + 0.03], [x + 0.012, m * x - dy + dyr + 0.03]]));
  // Llamadas y cotas.
  const xm = xb * 0.5, ym = m * xm - dy;
  prim.push(text(L.TEXTO, [xm + 0.55, ym - 0.35], `Ø${C.aceroLong.diametro} @${C.aceroLong.separacion.toFixed(2)}`, h));
  prim.push(text(L.TEXTO, [xm + 0.55, ym - 0.55], `Ø${C.aceroTransv.diametro} @${C.aceroTransv.separacion.toFixed(2)} (transversal)`, h * 0.85));
  prim.push(text(L.TEXTO, [-0.55, 0.45], `Ø${C.aceroNeg.diametro} @${C.aceroNeg.separacion.toFixed(2)}`, h * 0.85));
  prim.push(text(L.TEXTO, [xLanding * 0.55, m * xLanding * 0.55 + cp + 0.55], `P = ${p.toFixed(2)}   CP = ${dim.cp.toFixed(3)}`, h * 0.85));
  prim.push(text(L.TEXTO, [xb * 0.3 + 0.5, m * (xb * 0.3) - dy - 0.25], `t = ${t.toFixed(2)}`, h * 0.85));
  prim.push(text(L.TEXTO, [xLanding + C.descanso / 2, H - t - 0.2], `DESCANSO e = ${t.toFixed(2)}`, h * 0.8));
  prim.push(text(L.TEXTO, [xFin * 0.4, -dy - 0.8], `${n} CP de ${dim.cp.toFixed(3)} m · ancho ${dim.ancho.toFixed(2)} m · f'c = 210 kg/cm²`, h * 0.8));
  const caja = {x0: -1.1, y0: -dy - 1.0, x1: xFin + 1.0, y1: H + 0.5};
  // Metrado de este tramo (por ancho): área del corte, encofrado (fondo + contrapasos) y acero.
  const area = Math.abs(contorno.reduce((s, [x, y], i) => { const [x2, y2] = contorno[(i + 1) % contorno.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
  const fondo = Math.hypot(xb, H - t + dy) + C.descanso;
  // Acero del metrado: el del diseño (el mismo que se dibuja en el detalle por tramo).
  const dis = disenarEscalera(dim), kgm = (b) => KG_M[b] ?? C.aceroLong.kgm;
  const nLong = Math.floor(dim.ancho / dis.long.separacion) + 1;
  const largoLong = fondo + 0.35 + t;
  const nTransv = Math.floor(fondo / dis.transv.separacion) + 1;
  const nNeg = Math.floor(dim.ancho / dis.neg.separacion) + 1;
  const modelo = {
    concreto: area * dim.ancho, encofrado: fondo * dim.ancho + n * cp * dim.ancho,
    acero: nLong * largoLong * kgm(dis.long.barra) + nTransv * dim.ancho * kgm(dis.transv.barra) + 2 * nNeg * (lneg + 0.3) * kgm(dis.neg.barra),
  };
  return {
    modelo,
    contenido: {titulo: `DETALLE DE ESCALERA - ${nombre}`, primitivas: prim, marco: caja, ejes: caja, h,
      notas: [`Escalera: ${dim.contrapasos} contrapasos de ${dim.cp.toFixed(3)} m, paso ${dim.paso.toFixed(2)} m, garganta ${t.toFixed(2)} m (predimensionado: confirmar)`]},
  };
}

// Contrapasos de cada tramo: los del nivel repartidos según los peldaños que la planta dibuja en
// cada tramo (o por igual: el resto va primero al primer tramo y luego al último).
export function contrapasosPorTramo(dim, escalera = null) {
  const n = Math.max(1, dim.nTramos ?? 1), total = dim.contrapasos;
  const pesos = (escalera?.tramos ?? []).map((t) => t.peldanos).filter((x) => x > 0);
  let base, orden;
  if (pesos.length === n) {
    // Mayor resto: cada tramo lleva la parte entera de su cuota y los que faltan van a los de
    // mayor resto (6, 5 y 6 peldaños en planta con 20 contrapasos: 7, 6 y 7).
    const suma = pesos.reduce((a, b) => a + b, 0), cuota = pesos.map((w) => (total * w) / suma);
    base = cuota.map((c) => Math.max(2, Math.floor(c)));
    orden = cuota.map((c, i) => [c - Math.floor(c), i]).sort((x, y) => y[0] - x[0]).map(([, i]) => i);
  } else {
    base = Array.from({length: n}, () => Math.floor(total / n));
    orden = [0, n - 1, ...Array.from({length: n}, (_, i) => i).slice(1, -1)];
  }
  for (let k = 0; base.reduce((a, b) => a + b, 0) < total; k++) base[orden[k % orden.length]]++;
  for (let k = n - 1; base.reduce((a, b) => a + b, 0) > total && k >= 0; k--) if (base[k] > 2) base[k]--;
  return base;
}

const ROMANOS = ["I", "II", "III", "IV", "V", "VI"];

// Detalle de UN tramo, como el ingeniero ("DETALLE DE ESCALERA TRAMO II"): el tramo de n contrapasos con su
// garganta, el descanso de abajo (los tramos que no nacen en el piso) o el cimiento (el primero), el descanso
// de arriba con su viga, el acero del diseño (diseno/escalera.js, E.060) y sus cotas.
// Coordenadas en metros: x = 0 en el primer contrapaso, y = 0 en el piso del que sube el tramo.
//   - Acero en dos capas (longitudinal abajo, negativo arriba, repartición en punto a su separación).
//   - Quiebres entrantes (losa con el descanso de llegada, abajo; descanso de salida con la losa, arriba): las
//     barras se CRUZAN y cada una sigue hasta la cara opuesta, como el despacho (edificio9): la barra en
//     tracción que siguiera el quiebre empujaría el recubrimiento hacia afuera.
//   - Anclajes: la inferior baja al cimiento y termina con gancho estándar (ℓdg de E.060 12.5.2, pata de 12 db
//     de 7.1); en el descanso, las barras entran a la viga con gancho.
//   - Cimiento 0.40 x 0.60 con su estribo y 6 barras; recubrimiento contra el suelo de E.060 7.7.1 a.
//   - Cotas de paso y contrapaso en un peldaño, del descanso y la garganta.
export function detalleTramoEscalera(dim, {indice = 0, contrapasos, total = 1, desde = 0, diseno = null} = {}) {
  const C = CRITERIOS_ESCALERA;
  const n = contrapasos ?? dim.porTramo, p = dim.paso, cp = dim.cpExacto, t = dim.garganta;
  const H = n * cp, xL = (n - 1) * p, D = Math.max(C.descanso, C.descansoDetalle), xFin = xL + D;
  const m = cp / p, cos = p / Math.hypot(p, cp), dy = t / cos;
  const dis = diseno ?? disenarEscalera(dim);
  const primero = indice === 0;
  const R = (v) => Math.round(v * 1000) / 1000;
  const P = (x, y) => [R(x), R(y)];
  const prim = [];
  // Concreto: peldaños arriba; abajo la garganta (paralela a la línea de las narices) que llega al fondo del
  // descanso de arriba y, abajo, al fondo del descanso inferior o al cimiento (relleno hasta su cara).
  const narices = [];
  for (let i = 0; i < n; i++) { narices.push(P(i * p, (i + 1) * cp)); if (i < n - 1) narices.push(P((i + 1) * p, (i + 1) * cp)); }
  const yGar = (x) => m * x + cp - dy; // fondo de la losa inclinada
  const xArriba = (H - t - cp + dy) / m; // donde la garganta toca el fondo del descanso de arriba
  const xAbajo = (-t - cp + dy) / m;     // donde toca el fondo del descanso de abajo
  const vb = C.vigaDescanso;
  const {ancho: wc, alto: hc} = C.cimiento;
  const contorno = primero
    ? [P(0, 0), ...narices, P(xFin, H), P(xFin, H - t), P(xArriba, H - t), ...(yGar(wc) > 0 ? [P(wc, yGar(wc)), P(wc, 0)] : [P(-yGar(0) / m, 0)])]
    : [P(-D, 0), P(0, 0), ...narices, P(xFin, H), P(xFin, H - t), P(xArriba, H - t), P(xAbajo, -t), P(-D, -t)];
  prim.push(pline(L.ALIGERADO, contorno, true));
  const rect = (x0, y0, x1, y1, capa = L.ALIGERADO) => pline(capa, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], true);
  prim.push(rect(xFin - vb.b, H - vb.h, xFin, H));
  if (!primero) prim.push(rect(-D, -vb.h, -D + vb.b, 0));
  if (primero) prim.push(rect(0, -hc, wc, 0));
  // Acero. Capas de la losa: inferior a r de la garganta, superior a r de la cara de arriba (t - r).
  const r = C.recubrimiento, rc = CRITERIOS.cimentacion.recubrimiento, rv = 0.013;
  const g = Math.min(dis.gancho, t - 2 * r);                     // pata del gancho dentro del descanso
  const yInf = (x) => yGar(x) + r / cos, ySup = (x) => yGar(x) + (t - r) / cos;
  const xEn = (yObjetivo, desplazo) => (yObjetivo - cp + dy - desplazo / cos) / m; // x donde la capa llega a y
  // Repartición (perpendicular al corte): puntos a su separación en las dos capas.
  const sT = dis.transv.separacion;
  const fila = (a, b, k0 = 0) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / sT));
    for (let i = k0; i <= k; i++) prim.push(circle(L.ACERO_LONG, P(a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k), rv));
  };
  const xs0 = primero ? r + 0.02 : 0.02;
  fila([xs0, yInf(xs0) + 0.02], [xArriba - 0.05, yInf(xArriba - 0.05) + 0.02]);
  fila([xs0, ySup(xs0) - 0.02], [xArriba - 0.05, ySup(xArriba - 0.05) - 0.02]);
  fila([xArriba + sT / 2, H - t + r + 0.02], [xFin - vb.b - 0.05, H - t + r + 0.02]);
  fila([xL + 0.1, H - r - 0.02], [xFin - vb.b - 0.05, H - r - 0.02]);
  if (!primero) { fila([-D + vb.b + 0.05, -t + r + 0.02], [xAbajo - 0.1, -t + r + 0.02]); fila([-D + vb.b + 0.05, -r - 0.02], [-0.1, -r - 0.02]); }
  // Cruce arriba (descanso de llegada): la inferior de la losa sigue recta hasta la cara de arriba del descanso
  // y corre por ella hasta la viga; la inferior del descanso entra a la losa hasta su capa de arriba.
  const xsA = xEn(H - r, r), xsB = xEn(H - t + r, t - r);
  const finViga = H - vb.h + rc;
  // Abajo: en el primer tramo, la inferior baja al cimiento con gancho; en los demás, cruce con el descanso.
  let inicioInf;
  if (primero) {
    const xv = wc - rc - 0.02;                                   // junto a la cara interior del cimiento
    inicioInf = [P(xv - dis.gancho, -hc + rc + 0.03), P(xv, -hc + rc + 0.03), P(xv, Math.max(yInf(xv), 0))];
  } else {
    const xc = xEn(-r, r);                                       // la inferior de la losa llega a la cara de arriba del descanso
    inicioInf = [P(-D + r, -r - g), P(-D + r, -r), P(xc, -r)];
  }
  prim.push(pline(L.ACERO_LONG, [...inicioInf, P(xsA, H - r), P(xFin - r, H - r), P(xFin - r, finViga)]));
  prim.push(pline(L.ACERO_LONG, [P(xFin - r - 0.03, H - t + r + g), P(xFin - r - 0.03, H - t + r), P(xsB, H - t + r), P(xsB - Math.min(dis.ldNeg, xsB) * cos, ySup(xsB - Math.min(dis.ldNeg, xsB) * cos))]));
  // Negativo (capa de arriba de la losa) en los apoyos: L/4 y no menos de su ℓd.
  const lneg = Math.max(0.6, dis.ldNeg, (xL + D) / 4);
  if (primero) {
    // Arriba de la losa, desde el cimiento (anclado con gancho a su lado exterior) hasta L/4.
    prim.push(pline(L.ACERO_LONG, [P(rc + 0.02 + dis.gancho, -hc + rc + 0.06), P(rc + 0.02, -hc + rc + 0.06), P(rc + 0.02, ySup(rc + 0.02)), P(lneg, ySup(lneg))]));
    // Estribo y barras del cimiento.
    prim.push(rect(rc, -hc + rc, wc - rc, -rc, L.ACERO_LONG));
    const nb = Math.max(4, C.cimiento.barras), filas = nb / 2;
    for (let i = 0; i < filas; i++) for (const xx of [rc + 0.02, wc - rc - 0.02]) prim.push(circle(L.ACERO_LONG, P(xx, -hc + rc + 0.02 + (i * (hc - 2 * rc - 0.04)) / Math.max(1, filas - 1)), rv));
  } else {
    // Cruce abajo: la de arriba del descanso sigue recta hasta la capa de abajo de la losa; la de arriba de
    // la losa baja hasta la cara de abajo del descanso.
    prim.push(pline(L.ACERO_LONG, [P(-D + r + 0.03, -r - g), P(-D + r + 0.03, -r), P(xEn(-r, r), -r)]));
    const xd = xEn(-t + r, t - r);
    prim.push(pline(L.ACERO_LONG, [P(xd, -t + r), P(lneg, ySup(lneg))]));
  }
  // Negativo arriba (al llegar al descanso): de L/4 antes del quiebre hasta ℓd dentro del descanso.
  prim.push(pline(L.ACERO_LONG, [P(xL - lneg, ySup(xL - lneg) - 0.015), P(xEn(H - r - 0.015, t - r), H - r - 0.015), P(Math.min(xFin - vb.b, xEn(H - r, t - r) + dis.ldNeg), H - r - 0.015)]));
  // Niveles (primero el de abajo, luego el de arriba).
  const h = 0.12;
  const xIzq = primero ? -0.05 : -D - 0.05;
  prim.push(line(L.NIVELES, P(xIzq - 0.9, 0), P(xIzq, 0)), line(L.NIVELES, P(xFin + 0.05, H), P(xFin + 0.95, H)));
  prim.push(text(L.NIVELES, P(xIzq - 0.45, 0.08), primero ? "NPT ±0.00" : `DESCANSO +${desde.toFixed(2)}`, h * 0.8), text(L.NIVELES, P(xFin + 0.5, H + 0.08), `+${(desde + H).toFixed(2)}`, h * 0.8));
  // Cotas: paso y contrapaso en el segundo peldaño, descanso y garganta.
  // Paso sobre un peldaño alto y contrapaso junto a uno bajo (lejos uno del otro: no se enciman).
  const k = Math.max(0, n - 3), j = Math.min(2, n - 1);
  prim.push(...cota(L.COTAS_E, P(k * p, (k + 1) * cp), P((k + 1) * p, (k + 1) * cp), 0.12, h * 0.7, `P=${p.toFixed(2)}`));
  const xc = j * p - 0.1, tc = h * 0.25;
  prim.push(line(L.COTAS_E, P(xc, j * cp), P(xc, (j + 1) * cp)), line(L.COTAS_E, P(xc - tc, j * cp - tc), P(xc + tc, j * cp + tc)), line(L.COTAS_E, P(xc - tc, (j + 1) * cp - tc), P(xc + tc, (j + 1) * cp + tc)));
  prim.push(line(L.COTAS_E, P(xc - 0.05, j * cp), P(j * p, j * cp)), text(L.COTAS_E, P(xc - 0.1 - anchoTexto(`CP=${dim.cp.toFixed(3)}`, h * 0.7) * 1.2, (j + 0.5) * cp), `CP=${dim.cp.toFixed(3)}`, h * 0.7, 0, "izq"));
  prim.push(...cota(L.COTAS_E, P(xL, H), P(xFin, H), 0.2, h * 0.7, `${D.toFixed(2)}`));
  // Llamadas del acero: abajo de la garganta (inferior y repartición), arriba (negativo).
  const xm = xArriba * 0.5, ym = yGar(xm);
  const etLong = `Ø${dis.long.barra} @${dis.long.separacion.toFixed(2)} INFERIOR`, etTr = `Ø${dis.transv.barra} @${dis.transv.separacion.toFixed(2)} REPARTICIÓN`;
  const etNeg = `Ø${dis.neg.barra} @${dis.neg.separacion.toFixed(2)} SUPERIOR`;
  prim.push(line(L.COTAS_E, P(xm, yInf(xm)), P(xm + 0.45, ym - 0.3)), text(L.TEXTO, P(xm + 0.5, ym - 0.3), etLong, h * 0.9, 0, "izq"));
  prim.push(text(L.TEXTO, P(xm + 0.5, ym - 0.3 - h * 1.5), etTr, h * 0.8, 0, "izq"));
  prim.push(text(L.TEXTO, P(xm + 0.5, ym - 0.3 - h * 3), `t = ${t.toFixed(2)}`, h * 0.8, 0, "izq"));
  const xn = Math.max(0.3, xL - lneg * 0.6);
  prim.push(line(L.COTAS_E, P(xn, ySup(xn)), P(xn - 0.5, ySup(xn) + 0.75)), text(L.TEXTO, P(xn - 0.55, ySup(xn) + 0.75), etNeg, h * 0.9, 0, "der"));
  prim.push(text(L.TEXTO, P(xL + D / 2, H - Math.max(t, vb.h) - 0.25), `DESCANSO e = ${t.toFixed(2)} · VIGA ${vb.b.toFixed(2)}x${vb.h.toFixed(2)}`, h * 0.75));
  const yPie = (primero ? -hc : -vb.h) - 0.3;
  if (primero) prim.push(text(L.TEXTO, P(wc + 0.15, -hc / 2), `CIMIENTO ${wc.toFixed(2)}x${hc.toFixed(2)}: ${C.cimiento.barras}Ø${C.cimiento.barra} □Ø${C.cimiento.estribo} · ANCLAJE CON GANCHO ldg=${dis.ldg.toFixed(2)} (E.060 12.5)`, h * 0.7, 0, "izq"));
  prim.push(text(L.TEXTO, P((xIzq + xFin) / 2, yPie), `${n} CP de ${dim.cp.toFixed(3)} m · ancho ${dim.ancho.toFixed(2)} m · f'c = ${CRITERIOS.concreto.losa} kg/cm² · recubrimiento ${Math.round(r * 100)} cm`, h * 0.8));
  const caja = {x0: xIzq - 1.0, y0: yPie - 0.25, x1: xFin + 1.0, y1: H + 0.6};
  const nombre = `TRAMO ${ROMANOS[indice] ?? indice + 1}`;
  return {
    diseno: dis,
    contenido: {titulo: `DETALLE DE ESCALERA ${nombre}`, primitivas: prim, marco: caja, ejes: caja, h,
      notas: indice === 0 ? [`Escalera: ${dim.contrapasos} contrapasos de ${dim.cp.toFixed(3)} m en ${total} tramo(s), paso ${dim.paso.toFixed(2)} m, garganta ${t.toFixed(2)} m (predimensionado: confirmar). Acero por gravedad con wu = ${dis.cargas.wu.toFixed(2)} t/m² (E.060 9.2.1): Mu = ${dis.Mu.toFixed(2)} t·m/m, As = ${(dis.asFlex ?? 0).toFixed(2)} cm²/m, mínimo ${dis.asMin.toFixed(2)} (9.7.2)${dis.avisos.length ? `; ${dis.avisos.join("; ")}` : ""}`] : []},
  };
}

// Un detalle por tramo (TRAMO I, TRAMO II…), como los dibuja el ingeniero.
export function detallesEscaleraPorTramo(dim, escalera = null) {
  const cps = contrapasosPorTramo(dim, escalera);
  const diseno = disenarEscalera(dim);
  // Niveles de cada tramo sobre el piso: el descanso de llegada de uno es la salida del siguiente.
  return cps.map((n, i) => detalleTramoEscalera(dim, {indice: i, contrapasos: n, total: cps.length, desde: cps.slice(0, i).reduce((s, k) => s + k, 0) * dim.cpExacto, diseno}));
}
