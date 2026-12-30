// Viga canal: la viga de borde de una cubierta metálica que la arquitectura dibuja en sus cortes con un labio y un ala
// inclinada para recoger el agua (VINCHOS 7, ejes 36 y 37). Se lee su forma real, se calcula y con esa forma se dibuja y
// se metra; no es un rectángulo ni lleva una sección de plantilla.
//   núcleo: el rectángulo macizo de abajo, que trabaja como viga del eje (E.060 10 y 11);
//   alas (labio y ala): ménsulas con su peso y el del agua, acero mínimo de losa 0.0018·b·h (E.060 9.7.2) a no más de
//   3 veces su espesor ni 0.40 m, y el transversal por flexión en su arranque.
import {aceroFlexion, VARILLAS} from "./zapata.js";

// El dato que solo da el diseño de la estructura metálica: con él se completa el cálculo de la viga canal.
export const REACCION_CUBIERTA = "reacción de la cubierta metálica (t/m, muerta y viva)";

const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 10000) / 10000;
const areaDe = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

// Forma de un contorno cerrado (m) si es una viga canal: cóncavo, con lados inclinados y tamaño de viga; o null.
export function formaDeCanal(puntos) {
  let p = puntos.filter((a, i) => { const b = puntos[(i + 1) % puntos.length]; return Math.hypot(a.x - b.x, a.y - b.y) > 0.003; });
  p = p.filter((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length]; return Math.abs((q.x - a.x) * (b.y - q.y) - (q.y - a.y) * (b.x - q.x)) > 0.02 * Math.hypot(q.x - a.x, q.y - a.y) * Math.hypot(b.x - q.x, b.y - q.y); });
  if (p.length < 8 || p.length > 16) return null;
  if (areaDe(p) < 0) p = p.reverse();
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y), x0 = Math.min(...xs), y0 = Math.min(...ys), ancho = Math.max(...xs) - x0, alto = Math.max(...ys) - y0, area = areaDe(p);
  if (!(ancho >= 0.5 && ancho <= 1.5 && alto >= 0.5 && alto <= 1.5 && area >= 0.12 && area <= 0.6 * ancho * alto)) return null;
  p = p.map((q) => ({x: q.x - x0, y: q.y - y0}));
  const lados = p.map((a, i) => { const b = p[(i + 1) % p.length]; return {a, b, i, dx: b.x - a.x, dy: b.y - a.y, l: Math.hypot(b.x - a.x, b.y - a.y)}; });
  // Dos lados largos inclinados y paralelos: las dos caras del ala. Sin ellos es una placa en planta o un perfil.
  const inclinados = lados.filter((s) => s.l > 0.3 && Math.min(Math.abs(s.dx), Math.abs(s.dy)) > 0.15 * s.l);
  if (inclinados.length !== 2 || Math.abs(inclinados[0].dx * inclinados[1].dy - inclinados[0].dy * inclinados[1].dx) > 0.12 * inclinados[0].l * inclinados[1].l) return null;
  // Núcleo: sobre el lado de apoyo (el horizontal de abajo), hasta el fondo de la canal (los dos vértices entrantes de arriba).
  const base = lados.find((s) => Math.abs(s.dy) < 0.01 && s.a.y < 0.01 && s.l >= 0.15);
  const entrante = (i) => { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length]; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) < -1e-6; };
  const fondo = p.filter((q, i) => entrante(i) && q.y > 0.4 * alto * 0.5 && q.y > 0.2).map((q) => q.y);
  if (!base || !fondo.length) return null;
  const nucleo = {b: r2(base.l), h: r2(Math.min(...fondo))};
  // Cantos libres del labio y del ala: van abiertos, sin encofrado.
  const cantos = lados.filter((s) => s.l < 0.2 && s.a.y > 0.2 && !entrante(s.i) && !entrante((s.i + 1) % p.length)).reduce((t, s) => t + s.l, 0);
  const perimetro = lados.reduce((t, s) => t + s.l, 0);
  const [i0, i1] = inclinados, e = Math.abs((i1.a.x - i0.a.x) * i0.dy - (i1.a.y - i0.a.y) * i0.dx) / i0.l;
  return {puntos: p.map((q) => ({x: r4(q.x), y: r4(q.y)})), ancho: r2(ancho), alto: r2(alto), area: r4(area), perimetro: r4(perimetro), encofrado: r4(perimetro - cantos), nucleo, xNucleo: r4(Math.min(base.a.x, base.b.x)), ala: {largo: r2(Math.max(i0.l, i1.l)), e: r2(e)}};
}

// Las vigas canal de los cortes y los ejes donde van: el par simétrico (izquierda y derecha) cuya separación es la de
// dos ejes paralelos. ejes: [{nombre, p, q}] en m. Devuelve Map nombre del eje → forma. Sin par no se supone nada.
export function vigasCanal(items, ejes, k = 1) {
  const formas = [];
  for (const it of items) {
    if (it.tipo !== "poli" || !(it.puntos?.length >= 8) || it.puntos.length > 20) continue;
    const pts = it.puntos.map((q) => ({x: q.x / k, y: q.y / k})), f = formaDeCanal(pts);
    if (f) formas.push({f, x: Math.min(...pts.map((q) => q.x)), y: Math.min(...pts.map((q) => q.y)), apoyo: Math.min(...pts.map((q) => q.x)) + f.xNucleo + f.nucleo.b / 2});
  }
  const rectos = ejes.filter((e) => !e.inclinado && e.nombre), out = new Map();
  for (const a of formas) for (const b of formas) {
    // Del par, la que mira a un lado y la que mira al otro; el contorno interior es el concreto (el exterior, el tarrajeo).
    if (b.x <= a.x + 3 || Math.abs(a.y - b.y) > 0.05 || Math.abs(a.f.area - b.f.area) > 0.03 * a.f.area || Math.abs(a.f.xNucleo - (b.f.ancho - b.f.xNucleo - b.f.nucleo.b)) > 0.05) continue;
    const d = b.apoyo - a.apoyo;
    for (const e of rectos) for (const g of rectos) {
      if (e === g) continue;
      const v = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(v.x, v.y) || 1, w = {x: g.q.x - g.p.x, y: g.q.y - g.p.y}, m = Math.hypot(w.x, w.y) || 1;
      if (Math.abs(v.x * w.y - v.y * w.x) / l / m > 0.03) continue;
      if (Math.abs(Math.abs((g.p.x - e.p.x) * v.y - (g.p.y - e.p.y) * v.x) / l - d) > 0.35) continue;
      for (const q of [e, g]) if (!out.has(q.nombre) || a.f.area < out.get(q.nombre).area) out.set(q.nombre, {...a.f, haciaAdentro: a.f.xNucleo < a.f.ancho / 2 - a.f.nucleo.b / 2});
    }
  }
  return out;
}

// Acero de las alas (por metro de viga): transversal en ménsula y longitudinal de reparto. fc, fy en kg/cm².
export function disenarAlas(forma, {fc = 210, fy = 4200, recubrimiento = 0.04} = {}) {
  const {ala, nucleo, area} = forma, e = Math.max(0.1, ala.e), d = e - recubrimiento - 0.005;
  const areaAlas = area - nucleo.b * nucleo.h, agua = Math.max(0, (forma.ancho - nucleo.b) * (forma.alto - nucleo.h) / 2);
  const w = 1.4 * (2.4 * e) + 1.7 * (agua / ala.largo), M = (w * ala.largo ** 2) / 2;
  const min = 0.0018 * 100 * e * 100, v = VARILLAS.find((x) => x.d === '3/8"'), tope = Math.min(3 * e, 0.4);
  const sep = (as) => Math.max(0.05, Math.floor(Math.min(tope, v.area / as) / 0.05 + 1e-9) * 0.05);
  const As = Math.max(min, aceroFlexion(M, 1, d, {fc, fy}) ?? Infinity);
  const desarrollo = ala.largo + (forma.alto - nucleo.h) + 2 * nucleo.h; // labio + ala + anclaje en el núcleo
  return {areaAlas: r4(areaAlas), agua: r4(agua), M: r4(M), transversal: {barra: '3/8"', sep: r2(sep(As)), largo: r2(desarrollo)},
    longitudinal: {barra: '3/8"', n: Math.max(4, Math.ceil((ala.largo + forma.alto - nucleo.h) / sep(min)) + 1)}, cumple: As < Infinity && v.area / sep(As) >= As - 1e-6};
}
