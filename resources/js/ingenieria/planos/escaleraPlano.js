// Detalle de escalera (corte longitudinal de un tramo), como el expediente: "DETALLE ESCALERA
// TRAMO I ESC.: 1/25". Pasos, contrapasos, garganta, descanso, acero y sus llamadas.
//
// Predimensionamiento (criterio usual en Perú; el ingeniero lo confirma):
//  - contrapaso ≤ 0.175 m: n = ceil(altura de entrepiso / 0.175) repartido entre los tramos;
//  - paso: el de la arquitectura (0.25–0.30 m);
//  - descanso: no menor que el ancho del tramo ni que el del despacho (RNE A.010);
//  - garganta t = L/25 (L: proyección horizontal entre las vigas que apoyan el tramo), mínimo 0.15 m;
//  - cada tramo se apoya en una viga: al fondo del descanso, o al borde del piso donde llega el último.
//    Esa luz es la misma que se dibuja, se calcula y se mide;
//  - acero: el del despacho (Ø1/2" @0.20 inferior, Ø3/8" @0.20 negativo, Ø3/8" @0.25 de repartición)
//    verificado y, si no alcanza, cerrado por diseno/escalera.js (E.060 9.2.1, 9.7.2, 9.7.3, 11.3.1.1, 12.5.2).

import {L, line, pline, text, circle, cota} from "../cad/primitives.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {disenarEscalera, disenarVigaEscalera} from "../diseno/escalera.js";
import {anchoTexto, anchoArial} from "../laminas/rotulo.js";

const r2 = (v) => Math.round(v * 100) / 100;
const ceil05 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;
// Valores del despacho en criterios/criteriosEstructurales.js (CRITERIOS.escalera), con su fuente.
export const CRITERIOS_ESCALERA = CRITERIOS.escalera;
// Peso por metro de cada barra (kg/m, ASTM A615).
const KG_M = {'3/8"': 0.56, '1/2"': 0.994, '5/8"': 1.552, '3/4"': 2.235, '1"': 3.973};

// Contrapasos seguidos como máximo (RNE A.010) y parte del piso desde la que la planta se toma como completa.
export const MAX_CONTRAPASOS = 17;
const COBERTURA_COMPLETA = 0.75;
// ¿Es una escalera? Un tramo de más de 17 contrapasos seguidos no lo es: son filas de carpetas o de butacas
// dibujadas cada 0.30 m (ilo 7: 21 y 18 líneas).
export const esEscalera = (e) => Boolean(e?.tramos?.length) && e.tramos.every((t) => t.peldanos + 1 <= MAX_CONTRAPASOS);

// escalera: {tramos: [{peldanos, huella, ancho}]} de escalerasEnPlanta; altura: de piso a piso (m).
// como: la escalera de otro piso del mismo edificio, en la misma caja. Los tramos no crecen: se agregan vueltas completas
// (múltiplos de sus tramos), para que la llegada quede en el mismo lado y cada tramo entre en la caja.
export function predimensionarEscalera(escalera, altura, {como = null} = {}) {
  const C = CRITERIOS_ESCALERA;
  const contrapasos0 = Math.ceil(altura / C.contrapasoMax);
  // Tramos por nivel: los que se ven en la planta o, si la planta muestra menos, los que salen de
  // sus peldaños (un tramo de k peldaños dibujados sube k + 1 contrapasos: ilo 3 tramos de 7) y
  // nunca más de 17 contrapasos seguidos (RNE A.010).
  const pelda = (escalera?.tramos ?? []).map((t) => t.peldanos).filter((x) => x > 0).sort((a, b) => a - b);
  const porPlanta = pelda.length ? Math.round(contrapasos0 / (pelda[Math.floor(pelda.length / 2)] + 1)) : 1;
  // Si los tramos vistos ya suben casi todo el piso (5 + 6 + 5 peldaños = 19 de 21 contrapasos), la planta está
  // completa y manda: la cuenta por peldaños inventaba un cuarto tramo (ilo 1: el ingeniero tiene 3).
  const vistos = pelda.reduce((s, x) => s + x + 1, 0), completa = vistos >= COBERTURA_COMPLETA * contrapasos0;
  const vuelta = como?.nTramos ?? 0, cabe = vuelta ? Math.min(MAX_CONTRAPASOS, Math.max(como.porTramo, ...pelda.map((x) => x + 1))) : 0;
  // Una vuelta más solo si entre las dos queda por dónde pasar (2.10 m). Si no, y falta poco (hasta 2 pasos por tramo),
  // se alargan los mismos tramos: así lo dibuja la arquitectura de edificio9 (19 contrapasos en 10 + 9, contra 8 + 8).
  const vueltas0 = vuelta ? Math.max(1, Math.ceil(contrapasos0 / (vuelta * cabe) - 1e-9)) : 1;
  const vueltas = vueltas0 > 1 && altura / vueltas0 - C.gargantaMin < 2.1 && Math.ceil(contrapasos0 / vuelta) <= Math.min(MAX_CONTRAPASOS, cabe + 2) ? 1 : vueltas0;
  const nTramos = vuelta ? vuelta * vueltas : Math.max(1, escalera?.tramos?.length ?? 1, completa ? 1 : porPlanta, Math.ceil(contrapasos0 / MAX_CONTRAPASOS));
  const contrapasos = Math.max(2 * nTramos, contrapasos0);
  const cp = altura / contrapasos;
  const huellas = (escalera?.tramos ?? []).map((t) => t.huella).filter((x) => x >= 0.25 && x <= 0.32);
  const paso = huellas.length ? r2(huellas.sort((a, b) => a - b)[Math.floor(huellas.length / 2)]) : 0.3;
  const ancho = Math.max(...(escalera?.tramos ?? [{ancho: 1.2}]).map((t) => t.ancho), 0.9);
  const porTramo = Math.ceil(contrapasos / nTramos);
  // Descanso que deja la caja leída con el tramo más largo. Si no llega al del despacho se dibuja el que hay, y nunca
  // menos que el ancho del tramo: si no cabe, queda en descansoLibre y se escribe como conflicto.
  const largoCaja = escalera?.u1 !== undefined && nTramos > 1 ? (escalera.marchaU ? escalera.u1 - escalera.u0 : escalera.v1 - escalera.v0) : null;
  const dibujado = pelda.length ? pelda.at(-1) * paso : 0, puntas = largoCaja !== null && largoCaja - dibujado > 1.8 ? 2 : 1;
  const descansoLibre = largoCaja === null ? null : r2(puntas === 2 ? (largoCaja - dibujado) / 2 - Math.max(0, (porTramo - 1) * paso - dibujado) : largoCaja - (porTramo - 1) * paso);
  const descanso = r2(Math.max(ancho, Math.min(Math.max(C.descanso, ancho), descansoLibre ?? Infinity)));
  const dim = {nTramos, contrapasos, porTramo, cp: Math.round(cp * 1000) / 1000, cpExacto: cp, paso, ancho: r2(ancho), descanso, ...(descansoLibre === null ? {} : {descansoLibre})};
  const Lh = Math.max(...contrapasosPorTramo(dim, escalera).map((n, i) => luzDeTramo(dim, n, i)));
  const t = Math.max(C.gargantaMin, ceil05(Lh / 25));
  // Ancho de la caja: luz de las vigas de descanso (dos tramos lado a lado si la escalera va y vuelve).
  const caja = escalera?.u1 !== undefined ? (escalera.marchaU ? escalera.v1 - escalera.v0 : escalera.u1 - escalera.u0) : 0;
  return {...dim, garganta: r2(t), Lh: r2(Lh), caja: r2(Math.max(caja, Math.min(2, nTramos) * ancho))};
}

// Luz horizontal del tramo entre sus apoyos: el de abajo (cimiento, o la viga al fondo del descanso del que
// sale) y el de arriba (la viga al fondo del descanso, o la del borde del piso en el último).
function luzDeTramo(dim, n, i) {
  const D = dim.descanso, b = CRITERIOS_ESCALERA.vigaDescanso.b;
  return (i ? D : 0) + (n - 1) * dim.paso + (i === dim.nTramos - 1 ? b : D);
}

// Corte de un tramo: n contrapasos, n-1 pasos y el descanso arriba. Coordenadas en metros.
export function detalleEscalera(dim, {nombre = "TRAMO I"} = {}) {
  const C = CRITERIOS_ESCALERA;
  const n = dim.porTramo, p = dim.paso, cp = dim.cpExacto, t = dim.garganta;
  const descanso = dim.descanso ?? C.descanso;
  const H = n * cp, xLanding = (n - 1) * p, xFin = xLanding + descanso;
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
  prim.push(text(L.TEXTO, [xLanding + descanso / 2, H - t - 0.2], `DESCANSO e = ${t.toFixed(2)}`, h * 0.8));
  prim.push(text(L.TEXTO, [xFin * 0.4, -dy - 0.8], `${n} CP de ${dim.cp.toFixed(3)} m · ancho ${dim.ancho.toFixed(2)} m · f'c = 210 kg/cm²`, h * 0.8));
  const caja = {x0: -1.1, y0: -dy - 1.0, x1: xFin + 1.0, y1: H + 0.5};
  // Metrado de este tramo (por ancho): área del corte, encofrado (fondo + contrapasos) y acero.
  const area = Math.abs(contorno.reduce((s, [x, y], i) => { const [x2, y2] = contorno[(i + 1) % contorno.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
  const fondo = Math.hypot(xb, H - t + dy) + descanso;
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
export function detalleTramoEscalera(dim, {indice = 0, contrapasos, total = 1, desde = 0, diseno = null, viga = null, enLosa = false, piso = null, rotulo = ""} = {}) {
  const C = CRITERIOS_ESCALERA;
  const n = contrapasos ?? dim.porTramo, p = dim.paso, cp = dim.cpExacto, t = dim.garganta;
  const H = n * cp, xL = (n - 1) * p, D = dim.descanso ?? C.descanso;
  // dim.graderia (planos/tribunaPlano.js): la última grada mide lo que las demás y la viga va al fondo de ella.
  const G = dim.graderia ?? null, ultimo = indice === total - 1, sale = G ? p : ultimo ? Math.max(0.9, C.vigaDescanso.b + 0.5) : D, xFin = xL + sale;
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
  const vb = viga ?? disenarVigaEscalera(dim, dis);
  // Cara lejana de la viga de arriba: al fondo del descanso, o pegada a la llegada en el último tramo (lo que
  // sigue es la losa del piso, que va en su planta).
  const xV = ultimo && !G ? xArriba + vb.b : xFin;
  // enLosa: el primer tramo arranca en la losa de un piso y no en el terreno: lo apoya la viga de llegada del piso de
  // abajo (la misma sección), con el recubrimiento de la escalera; no lleva cimiento.
  const {ancho: wc, alto: hc} = enLosa ? {ancho: vb.b, alto: vb.h} : C.cimiento;
  const contorno = primero
    ? [P(0, 0), ...narices, P(xFin, H), P(xFin, H - t), P(xArriba, H - t), ...(yGar(wc) > 0 ? [P(wc, yGar(wc)), P(wc, 0)] : [P(-yGar(0) / m, 0)])]
    : [P(-D, 0), P(0, 0), ...narices, P(xFin, H), P(xFin, H - t), P(xArriba, H - t), P(xAbajo, -t), P(-D, -t)];
  prim.push(pline(L.ALIGERADO, contorno, true));
  const rect = (x0, y0, x1, y1, capa = L.ALIGERADO) => pline(capa, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], true);
  prim.push(rect(xV - vb.b, H - vb.h, xV, H));
  if (!primero) prim.push(rect(-D, -vb.h, -D + vb.b, 0));
  if (primero) prim.push(rect(0, -hc, wc, 0));
  if (primero && enLosa) prim.push(pline(L.ALIGERADO, [P(0, 0), P(-0.7, 0), P(-0.7, -t), P(0, -t)])); // la losa del piso
  // Acero. Capas de la losa: inferior a r de la garganta, superior a r de la cara de arriba (t - r).
  const r = C.recubrimiento, rc = enLosa ? r : CRITERIOS.cimentacion.recubrimiento, rv = 0.013;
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
  if (!ultimo) {
    fila([xArriba + sT / 2, H - t + r + 0.02], [xFin - vb.b - 0.05, H - t + r + 0.02]);
    fila([xL + 0.1, H - r - 0.02], [xFin - vb.b - 0.05, H - r - 0.02]);
  }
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
  prim.push(pline(L.ACERO_LONG, [...inicioInf, P(xsA, H - r), P(xV - r, H - r), P(xV - r, finViga)]));
  prim.push(pline(L.ACERO_LONG, [P(xV - r - 0.03, H - t + r + g), P(xV - r - 0.03, H - t + r), P(xsB, H - t + r), P(xsB - Math.min(dis.ldNeg, xsB) * cos, ySup(xsB - Math.min(dis.ldNeg, xsB) * cos))]));
  // Negativo (capa de arriba de la losa) en los apoyos: L/4 y no menos de su ℓd.
  const lneg = Math.max(0.6, dis.ldNeg, luzDeTramo({...dim, descanso: D, nTramos: total}, n, indice) / 4);
  if (primero) {
    // Arriba de la losa, desde el cimiento (anclado con gancho a su lado exterior) hasta L/4.
    prim.push(pline(L.ACERO_LONG, [P(rc + 0.02 + dis.gancho, -hc + rc + 0.06), P(rc + 0.02, -hc + rc + 0.06), P(rc + 0.02, ySup(rc + 0.02)), P(lneg, ySup(lneg))]));
    // Estribo y barras del cimiento (las de la viga, con las demás vigas).
    if (!enLosa) prim.push(rect(rc, -hc + rc, wc - rc, -rc, L.ACERO_LONG));
    const nb = Math.max(4, C.cimiento.barras), filas = enLosa ? 0 : nb / 2;
    for (let i = 0; i < filas; i++) for (const xx of [rc + 0.02, wc - rc - 0.02]) prim.push(circle(L.ACERO_LONG, P(xx, -hc + rc + 0.02 + (i * (hc - 2 * rc - 0.04)) / Math.max(1, filas - 1)), rv));
  } else {
    // Cruce abajo: la de arriba del descanso sigue recta hasta la capa de abajo de la losa; la de arriba de
    // la losa baja hasta la cara de abajo del descanso.
    prim.push(pline(L.ACERO_LONG, [P(-D + r + 0.03, -r - g), P(-D + r + 0.03, -r), P(xEn(-r, r), -r)]));
    const xd = xEn(-t + r, t - r);
    prim.push(pline(L.ACERO_LONG, [P(xd, -t + r), P(lneg, ySup(lneg))]));
  }
  // Negativo arriba (al llegar al descanso): de L/4 antes del quiebre hasta ℓd dentro del descanso.
  prim.push(pline(L.ACERO_LONG, [P(xL - lneg, ySup(xL - lneg) - 0.015), P(xEn(H - r - 0.015, t - r), H - r - 0.015), P(Math.min(ultimo ? xFin - r : xFin - vb.b, xEn(H - r, t - r) + dis.ldNeg), H - r - 0.015)]));
  // Niveles (primero el de abajo, luego el de arriba).
  const h = 0.12;
  const xIzq = primero ? (enLosa ? -0.75 : -0.05) : -D - 0.05;
  // En un tramo típico (varios pisos) los niveles se miden desde el piso del que sale.
  const signo = (z) => `${z < -0.005 ? "-" : z > 0.005 ? "+" : "±"}${Math.abs(z).toFixed(2)}`; // los del semisótano son negativos
  const nivel = (z) => (!enLosa ? `+${z.toFixed(2)}` : Number.isFinite(piso) ? signo(piso + z) : `PISO +${z.toFixed(2)}`);
  prim.push(line(L.NIVELES, P(xIzq - 0.9, 0), P(xIzq, 0)), line(L.NIVELES, P(xFin + 0.05, H), P(xFin + 0.95, H)));
  prim.push(text(L.NIVELES, P(xIzq - 0.45, 0.08), primero ? (!enLosa ? "NPT ±0.00" : Number.isFinite(piso) ? `NPT ${signo(piso)}` : "NPT DEL PISO") : `DESCANSO ${nivel(desde)}`, h * 0.8), text(L.NIVELES, P(xFin + 0.5, H + 0.08), nivel(desde + H), h * 0.8));
  // Cotas: paso y contrapaso en el segundo peldaño, descanso y garganta.
  // Paso sobre un peldaño alto y contrapaso junto a uno bajo (lejos uno del otro: no se enciman).
  const k = Math.max(0, n - 3), j = Math.min(2, n - 1);
  prim.push(...cota(L.COTAS_E, P(k * p, (k + 1) * cp), P((k + 1) * p, (k + 1) * cp), cp + 0.06, h * 0.7).filter((q) => q.type !== "text"), text(L.COTAS_E, P((k + 0.5) * p, (k + 2) * cp + 0.06 + h * 1.3), `P=${p.toFixed(2)}`, h * 0.7)); // el rótulo es más ancho que el paso: encima de las marcas
  const xc = j * p - 0.1, tc = h * 0.25;
  prim.push(line(L.COTAS_E, P(xc, j * cp), P(xc, (j + 1) * cp)), line(L.COTAS_E, P(xc - tc, j * cp - tc), P(xc + tc, j * cp + tc)), line(L.COTAS_E, P(xc - tc, (j + 1) * cp - tc), P(xc + tc, (j + 1) * cp + tc)));
  prim.push(line(L.COTAS_E, P(xc - 0.05, j * cp), P(j * p, j * cp)), text(L.COTAS_E, P(xc - 0.1 - anchoTexto(`CP=${dim.cp.toFixed(3)}`, h * 0.7) * 1.2, (j + 0.5) * cp), `CP=${dim.cp.toFixed(3)}`, h * 0.7, 0, "izq"));
  if (!ultimo) prim.push(...cota(L.COTAS_E, P(xL, H), P(xFin, H), 0.2, h * 0.7, `${D.toFixed(2)}`));
  // Llamadas del acero: abajo de la garganta (inferior y repartición), arriba (negativo).
  const xm = xArriba * 0.5, ym = yGar(xm);
  // El bloque de la viga va bajo ella; el de la losa, debajo de ese si se cruzan.
  const yViga = H - Math.max(t, vb.h) - 0.25, yLosa = Math.min(ym - 0.3, yViga - h * 5.6);
  const etLong = `Ø${dis.long.barra} @${dis.long.separacion.toFixed(2)} INFERIOR`, etTr = `Ø${dis.transv.barra} @${dis.transv.separacion.toFixed(2)} REPARTICIÓN`;
  const etNeg = `Ø${dis.neg.barra} @${dis.neg.separacion.toFixed(2)} SUPERIOR`;
  prim.push(line(L.COTAS_E, P(xm, yInf(xm)), P(xm + 0.45, yLosa)), text(L.TEXTO, P(xm + 0.5, yLosa), etLong, h * 0.9, 0, "izq"));
  prim.push(text(L.TEXTO, P(xm + 0.5, yLosa - h * 1.7), etTr, h * 0.8, 0, "izq"));
  const xn = Math.max(0.3, xL - lneg * 0.6);
  prim.push(line(L.COTAS_E, P(xn, ySup(xn)), P(xn - 0.5, ySup(xn) + 0.75)), text(L.TEXTO, P(xn - 0.55 - anchoArial(etNeg, h * 0.9), ySup(xn) + 0.75), etNeg, h * 0.9, 0, "izq"));
  // Empieza donde ya pasó la garganta (a esa altura la losa queda a la izquierda) y la llamada del acero inferior.
  const xViga = Math.max((yViga - cp + dy + h * 1.2) / m + 0.15, xm + 0.6);
  prim.push(text(L.TEXTO, P(xViga, yViga), `${G ? "ÚLTIMA GRADA" : ultimo ? "LLEGADA AL PISO" : `DESCANSO e = ${t.toFixed(2)}`} · VIGA ${vb.b.toFixed(2)}x${vb.h.toFixed(2)}`, h * 0.75, 0, "izq"));
  // Acero de la viga: lo que dice la llamada es lo que se dibuja, se calcula y se mide.
  const av = vb.armado, cxv = xV - vb.b;
  if (av?.sup && av?.inf) {
    prim.push(text(L.TEXTO, P(xViga, yViga - h * 1.7), `${av.sup.n}Ø${av.sup.barra} SUP. + ${av.inf.n}Ø${av.inf.barra} INF.`, h * 0.75, 0, "izq"));
    prim.push(text(L.TEXTO, P(xViga, yViga - h * 3.4), `□Ø${av.estribo}: ${av.distribucion}`, h * 0.7, 0, "izq"));
    for (const [x0, y0] of [[cxv, H], ...(primero ? (enLosa ? [[0, 0]] : []) : [[-D, 0]])]) {
      prim.push(rect(x0 + r, y0 - vb.h + r, x0 + vb.b - r, y0 - r, L.ACERO_LONG));
      for (const [q, y] of [[av.sup, y0 - r - 0.02], [av.inf, y0 - vb.h + r + 0.02]]) for (let i = 0; i < q.n; i++) prim.push(circle(L.ACERO_LONG, P(x0 + r + 0.02 + (i * (vb.b - 2 * r - 0.04)) / Math.max(1, q.n - 1), y), rv));
    }
  }
  const yPie = Math.min((primero ? -hc : -vb.h) - 0.3, yLosa - h * 3.6 - (primero ? h * 1.6 : 0));
  if (primero) prim.push(text(L.TEXTO, P(wc + 0.15, Math.min(-hc + 0.05, yLosa - h * 3.4)), enLosa ? `ARRANCA EN LA LOSA DEL PISO · VIGA ${wc.toFixed(2)}x${hc.toFixed(2)} · ANCLAJE CON GANCHO ldg=${dis.ldg.toFixed(2)} (E.060 12.5)` : `CIMIENTO ${wc.toFixed(2)}x${hc.toFixed(2)}: ${C.cimiento.barras}Ø${C.cimiento.barra} □Ø${C.cimiento.estribo} · ANCLAJE CON GANCHO ldg=${dis.ldg.toFixed(2)} (E.060 12.5)`, h * 0.7, 0, "izq"));
  prim.push(text(L.TEXTO, P((xIzq + xFin) / 2, yPie), `${G ? `${n} GRADAS de ${p.toFixed(2)}x${dim.cp.toFixed(2)} m · largo ${G.largos}` : `${n} CP de ${dim.cp.toFixed(3)} m · ancho ${dim.ancho.toFixed(2)}`} m · garganta t = ${t.toFixed(2)} m · f'c = ${CRITERIOS.concreto.losa} kg/cm² · recubrimiento ${Math.round(r * 100)} cm`, h * 0.8));
  const caja = {x0: xIzq - 1.0, y0: yPie - 0.25, x1: xFin + 1.0, y1: H + 0.6};
  const nombre = `TRAMO ${ROMANOS[indice] ?? indice + 1}`;
  // Metrado de este tramo: el corte dibujado (sin la losa del piso al que llega) por su ancho.
  const corte = contorno.map(([x, y]) => [Math.min(x, xV), y]);
  const area = Math.abs(corte.reduce((s, [x, y], i) => { const [x2, y2] = corte[(i + 1) % corte.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
  const x0 = primero ? 0 : xAbajo, fondo = (primero ? 0 : D + xAbajo) + Math.hypot(xArriba - x0, yGar(xArriba) - yGar(x0)) + xV - xArriba;
  const kgm = (b) => KG_M[b], nBarras = (s) => Math.floor(dim.ancho / s) + 1;
  const modelo = {
    nombre: `Tramo ${ROMANOS[indice] ?? indice + 1}: ${n} contrapasos`, concreto: area * dim.ancho,
    encofrado: (fondo - (xV - Math.max(xV - vb.b, xArriba)) - (primero ? 0 : vb.b)) * dim.ancho + n * cp * dim.ancho,
    acero: nBarras(dis.long.separacion) * (fondo + (primero ? hc - rc + dis.gancho : g) + vb.h - rc) * kgm(dis.long.barra)
      + 2 * (Math.floor(fondo / sT) + 1) * dim.ancho * kgm(dis.transv.barra)
      + nBarras(dis.neg.separacion) * (2 * (lneg + dis.ldNeg) + (primero ? hc : 0)) * kgm(dis.neg.barra),
  };
  return {
    diseno: dis, viga: vb, modelo,
    contenido: {titulo: `DETALLE DE ESCALERA ${rotulo ? `${rotulo} - ` : ""}${nombre}`, primitivas: prim, marco: caja, ejes: caja, h,
      notas: indice === 0 ? [`Escalera: ${dim.contrapasos} contrapasos de ${dim.cp.toFixed(3)} m en ${total} tramo(s), paso ${dim.paso.toFixed(2)} m, garganta ${t.toFixed(2)} m (predimensionado: confirmar). Acero por gravedad con wu = ${dis.cargas.wu.toFixed(2)} t/m² (E.060 9.2.1): Mu = ${dis.Mu.toFixed(2)} t·m/m, As = ${(dis.asFlex ?? 0).toFixed(2)} cm²/m, mínimo ${dis.asMin.toFixed(2)} (9.7.2)${dis.avisos.length ? `; ${dis.avisos.join("; ")}` : ""}`] : []},
  };
}

// Un detalle por tramo (TRAMO I, TRAMO II…), como los dibuja el ingeniero.
export function detallesEscaleraPorTramo(dim, escalera = null, {enLosa = false, piso = null, rotulo = ""} = {}) {
  const cps = contrapasosPorTramo(dim, escalera);
  const diseno = disenarEscalera(dim), viga = disenarVigaEscalera(dim, diseno);
  // Niveles de cada tramo sobre el piso: el descanso de llegada de uno es la salida del siguiente.
  return cps.map((n, i) => detalleTramoEscalera(dim, {indice: i, contrapasos: n, total: cps.length, desde: cps.slice(0, i).reduce((s, k) => s + k, 0) * dim.cpExacto, diseno, viga, enLosa, piso, rotulo}));
}

const pisosDe = (ns) => (ns.length === 1 ? `${ns[0]}°` : ns.at(-1) - ns[0] === ns.length - 1 ? (ns.length === 2 ? `${ns[0]}° Y ${ns[1]}°` : `${ns[0]}°-${ns.at(-1)}°`) : ns.map((n) => `${n}°`).join(", "));
const MISMA_ALTURA = 0.05; // m: menos de 3 mm por contrapaso
/**
 * Escalera de todo el edificio. cotas: N.P.T. de cada piso al que llega (el 1.º sale de ±0.00). Los pisos de la misma
 * altura comparten detalle; uno de otra altura (casi siempre el primero) lleva el suyo, con sus contrapasos. Solo el que
 * nace en el terreno tiene cimiento: los demás arrancan en la losa. base: N.P.T. del primer piso cuando hay un semisótano
 * debajo: su entrepiso se mide desde ahí (no desde la vereda) y la escalera arranca en esa losa, sin cimiento.
 * masAbajo: los niveles más profundos (su escalera no se dibuja sin pasos leídos: se dice). leidos: pasosEnCorte.
 * bajo: {nombre, cota} de ese semisótano; el tramo que sube de él al primer piso lleva su propio detalle.
 */
export function escaleraDelEdificio(escalera, cotas, {base = 0, bajo = null, masAbajo = [], leidos = []} = {}) {
  const sobreSotano = base > 0 && cotas[0] - base >= 2.1, desde = sobreSotano ? base : 0;
  const alturas = cotas.map((z, i) => z - (cotas[i - 1] ?? desde)), grupos = [];
  alturas.forEach((h, i) => { const g = grupos.find((x) => Math.abs(x.altura - h) <= MISMA_ALTURA); if (g) g.pisos.push(i + 1); else grupos.push({altura: h, pisos: [i + 1]}); });
  // La típica (la que más se repite) manda la forma: su planta es la que se leyó.
  const tipico = [...grupos].sort((a, b) => b.pisos.length - a.pisos.length || b.pisos[0] - a.pisos[0])[0], varios = grupos.length > 1;
  tipico.dim = predimensionarEscalera(escalera, tipico.altura);
  const avisos = [], supuestos = [], partes = [];
  for (const g of grupos) {
    g.dim ??= predimensionarEscalera(escalera, g.altura, {como: tipico.dim});
    const enLosa = sobreSotano || !g.pisos.includes(1), piso = enLosa && g.pisos.length === 1 ? cotas[g.pisos[0] - 2] ?? desde : null;
    g.tramos = detallesEscaleraPorTramo(g.dim, escalera, {enLosa, piso, rotulo: varios || (sobreSotano && bajo) ? `${g.pisos.length > 1 ? "TÍPICA " : ""}${pisosDe(g.pisos)} PISO` : ""});
    partes.push(...partesDeEscalera(g.dim, g.tramos, g.pisos.length, {cimiento: !enLosa}).map((p) => (varios ? {...p, nombre: `${p.nombre} (${pisosDe(g.pisos)} piso)`} : p)));
    const {diseno, viga} = g.tramos[0], de = varios ? ` del ${pisosDe(g.pisos)} piso` : "";
    for (const a of [...diseno.avisos, ...viga.armado.avisos.map((x) => `viga de descanso: ${x}`)]) avisos.push(`Escalera${de}: ${a}.`);
    if (enLosa && diseno.ldg > viga.h - CRITERIOS_ESCALERA.recubrimiento + 1e-9) avisos.push(`Escalera${de}: el anclaje ldg = ${diseno.ldg.toFixed(2)} m no entra en la viga de arranque de ${viga.h.toFixed(2)} m.`);
    if (g === tipico) continue;
    const vueltas = g.dim.nTramos / tipico.dim.nTramos, libre = g.altura / vueltas - g.dim.garganta;
    supuestos.push(`Escalera del ${pisosDe(g.pisos)} piso (${g.altura.toFixed(2)} m de alto): ${g.dim.contrapasos} contrapasos de ${g.dim.cp.toFixed(3)} m en ${g.dim.nTramos} tramos, en la caja de la escalera típica.`);
    if (vueltas > 1 && libre < 2.1) avisos.push(`Escalera del ${pisosDe(g.pisos)} piso: quedan ${libre.toFixed(2)} m libres entre una vuelta y la siguiente (menos de 2.10 m). Revisa su forma con el arquitecto.`);
  }
  // Los contrapasos que dibuja la arquitectura contra los que se usan: si no son los mismos, se dice.
  const pelda = (escalera?.tramos ?? []).map((t) => t.peldanos).filter((x) => x > 0), vistos = pelda.reduce((s, x) => s + x + 1, 0), d = tipico.dim;
  if (pelda.length >= d.nTramos && vistos !== d.contrapasos) supuestos.push(`Escalera: la planta deja contar ${vistos} contrapasos (${(tipico.altura / vistos).toFixed(3)} m) y se usan ${d.contrapasos} de ${d.cp.toFixed(3)} m, por el máximo de ${CRITERIOS_ESCALERA.contrapasoMax} m.`);
  if (sobreSotano) {
    const h = bajo ? base - bajo.cota : 0, nombre = bajo?.nombre || "SEMISÓTANO";
    if (h >= 2.1 && h <= 6) {
      const g = {altura: h, pisos: [0], nombre, dim: predimensionarEscalera(escalera, h, {como: tipico.dim})};
      // Si el nivel de arranque apoya en otro sótano o en la cimentación no se sabe aquí: arranca en su losa.
      g.tramos = detallesEscaleraPorTramo(g.dim, escalera, {enLosa: true, piso: bajo.cota, rotulo: nombre});
      partes.push(...partesDeEscalera(g.dim, g.tramos, 1, {cimiento: false}).map((p) => ({...p, nombre: `${p.nombre} (${nombre.toLowerCase()})`})));
      grupos.push(g);
      for (const a of g.tramos[0].diseno.avisos) avisos.push(`Escalera del ${nombre.toLowerCase()}: ${a}.`);
      const vueltas = g.dim.nTramos / tipico.dim.nTramos, libre = h / vueltas - g.dim.garganta;
      if (vueltas > 1 && libre < 2.1) avisos.push(`Escalera del ${nombre.toLowerCase()}: quedan ${libre.toFixed(2)} m libres entre una vuelta y la siguiente (menos de 2.10 m). Revisa su forma con el arquitecto.`);
      const leido = leidos.find((q) => Math.abs(q.cotaInicio - bajo.cota) < 0.05 && Math.abs(q.cotaFin - base) < 0.05);
      supuestos.push(`Escalera del ${nombre.toLowerCase()} al primer piso (de ${bajo.cota.toFixed(2)} a +${base.toFixed(2)}): ${g.dim.contrapasos} contrapasos de ${g.dim.cp.toFixed(3)} m, en la caja de la escalera típica${g.dim.porTramo > tipico.dim.porTramo && vueltas === 1 ? `; descanso de ${g.dim.descanso.toFixed(2)} m` : ""}${leido && leido.contrapasos !== g.dim.contrapasos ? `. La arquitectura numera ${leido.contrapasos} de ${leido.contrahuella.toFixed(3)} m` : ""}.`);
    } else supuestos.push(`Escalera: el primer piso está en +${base.toFixed(2)}, sobre un semisótano; el tramo que baja de ahí no se dibuja, falta su cota.`);
  }
  if (sobreSotano) for (const [i, s] of masAbajo.entries()) supuestos.push(`Escalera del ${s.nombre.toLowerCase()} al ${(masAbajo[i + 1] ?? bajo).nombre.toLowerCase()}: SIN DIBUJAR, la arquitectura no da sus pasos. Falta ese dato.`);
  // El descanso no puede ser menor que el ancho del tramo: si la caja no lo da, es un conflicto y se escribe.
  for (const g of grupos) if (g.dim.descansoLibre != null && g.dim.descansoLibre < g.dim.ancho - 0.01) supuestos.push(`CONFLICTO, escalera ${g.nombre ? `del ${g.nombre.toLowerCase()}` : `(${pisosDe(g.pisos)} piso)`}: con ${g.dim.porTramo} contrapasos por tramo la caja deja ${Math.max(0, g.dim.descansoLibre).toFixed(2)} m de descanso, menos que el ancho del tramo (${g.dim.ancho.toFixed(2)} m). Alargar la caja o usar los contrapasos de la arquitectura.`);
  return {grupos, tipico, partes, avisos, supuestos};
}

// Todo lo que el detalle dibuja, para el metrado: cada tramo por nivel, las vigas que los apoyan (lo que
// cuelga bajo la losa) y el cimiento del primer tramo (uno solo, bajo el primer nivel).
export function partesDeEscalera(dim, detalles, niveles = 1, {cimiento = true} = {}) {
  const partes = detalles.map((d) => ({...d.modelo, veces: niveles}));
  const v = detalles[0]?.viga, C = CRITERIOS_ESCALERA, r = C.recubrimiento;
  if (v) {
    const cuelga = Math.max(0, v.h - dim.garganta), a = v.armado, estribos = estribosDe(a?.distribucion, v.luz);
    partes.push({nombre: `Viga ${v.b.toFixed(2)}x${v.h.toFixed(2)} de apoyo de los tramos (L = ${v.luz.toFixed(2)})`, veces: detalles.length * niveles,
      concreto: v.b * cuelga * v.luz, encofrado: (v.b + 2 * cuelga) * v.luz,
      acero: (a?.sup ? a.sup.n * KG_M[a.sup.barra] + a.inf.n * KG_M[a.inf.barra] : 0) * (v.luz + 0.6) + estribos * (2 * (v.b + v.h - 4 * r) + 0.2) * (KG_M[a?.estribo] ?? 0.56)});
  }
  if (!cimiento) return partes;
  const {ancho: b, alto: hc, barras, barra, estribo} = C.cimiento, rc = CRITERIOS.cimentacion.recubrimiento;
  partes.push({nombre: `Cimiento ${b.toFixed(2)}x${hc.toFixed(2)} del primer tramo`, veces: 1, concreto: b * hc * dim.ancho, encofrado: 0,
    acero: barras * dim.ancho * KG_M[barra] + (Math.floor(dim.ancho / 0.2) + 1) * (2 * (b + hc - 4 * rc) + 0.2) * KG_M[estribo]});
  return partes;
}

// Estribos de «1@0.05, Rto.@0.175 C/E» en la luz de la viga.
function estribosDe(distribucion, luz) {
  const s = Number(/Rto\.@([\d.]+)/.exec(distribucion ?? "")?.[1]) || 0.2;
  return Math.floor(Math.max(0, luz - 0.1) / s) + 1;
}
