// Cuadro de columnas con el formato del expediente de referencia (módulo XIV):
//
//   ESCALA 1/25 |            CUADRO DE COLUMNAS
//   NIVEL       | CONCRETO   |  C1   |  C2   |  C3
//   1° Piso     | f'c 210    | sección con estribos y varillas
//               | Refuerzo y estribaje | medidas · nØ5/8" · estribaje
//   DESPIECE DE ESTRIBOS     | cada estribo suelto con su gancho
//
// Las columnas en L llevan dos estribos, uno por ala, que se cruzan en la esquina
// (así los dibuja el ingeniero). Todo en unidades de lámina (1 = 1 m a 1/50).

import {ladosDe} from "../analisis/orientacionColumna.js";
import {L, line, pline, circle, text, cota} from "../cad/primitives.js";
import {CRITERIOS, textoEstribos} from "../criterios/criteriosEstructurales.js";
import {desplazarPoligono} from "../planos/aligeradoPlano.js";
import {refuerzoMinimo} from "./laminaEstructuras.js";
import {varillasPorCaraColumneta, armadoDelDespacho, conAceroPedido} from "../criterios/porCimentacion.js";
import {anchoTexto} from "./rotulo.js";
import {cajaComoVisor, segmentoCruzaCaja} from "./colocarTextos.js";
import {claseSecundaria} from "../diseno/viga.js";
import {leerDistribucion} from "../criterios/justificacion.js";
import {elegirEstribos, revisarConfinamiento, sistemaDeColumnas, textoSeparacion} from "../diseno/estribosColumna.js";
import {conArea, nucleoResiste, seccionDeColumna} from "../diseno/interaccionColumna.js";
import {demandaCortante} from "../diseno/cortanteColumna.js";
import {diametro, ejeDelEstribo, estriboDetallado, ganchoDetallado, llamadaAbanico, varilla} from "./aceroDetalle.js";

const r4 = (v) => Math.round(v * 10000) / 10000;
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const add = (a, b) => ({x: a.x + b.x, y: a.y + b.y});
const cruz = (a, b) => a.x * b.y - a.y * b.x;
const area2 = (pts) => pts.reduce((s, p, i) => s + cruz(p, pts[(i + 1) % pts.length]), 0);

// Contorno sin vértices repetidos ni alineados.
function limpiar(pts) {
  let out = pts.filter((p, i) => Math.hypot(p.x - pts[(i + 1) % pts.length].x, p.y - pts[(i + 1) % pts.length].y) > 1e-4);
  out = out.filter((b, i) => {
    const a = out[(i - 1 + out.length) % out.length], c = out[(i + 1) % out.length];
    const u = sub(b, a), v = sub(c, b);
    return Math.abs(cruz(u, v)) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1) > 0.03;
  });
  return out.length >= 3 ? out : pts;
}

// Estribos de una sección: uno por ala en las L (rectángulos que comparten la
// esquina exterior), uno solo en las demás. Devuelve los contornos de concreto de
// cada estribo; el recubrimiento se descuenta después.
export function alasDeSeccion(contorno) {
  const pts = limpiar(contorno);
  if (pts.length === 8) return alasDeT(pts) ?? [pts];
  if (pts.length !== 6) return [pts];
  const s = Math.sign(area2(pts)) || 1;
  const i = pts.findIndex((b, j) => s * cruz(sub(b, pts[(j + 5) % 6]), sub(pts[(j + 1) % 6], b)) < 0); // vértice entrante
  if (i < 0) return [pts];
  const v = (j) => pts[(i + j) % 6];
  const o = v(3); // esquina exterior opuesta
  const ala1 = [o, v(4), v(5), add(v(5), sub(o, v(4)))];
  const ala2 = [o, v(2), v(1), add(v(1), sub(o, v(2)))];
  return [ala1, ala2];
}

// T (8 vértices, dos entrantes): el ala y el alma completa, dos rectángulos que se cruzan, como los dos
// estribos del ingeniero en la CT 1.00x0.60. Un estribo no puede doblar hacia afuera en una esquina entrante.
function alasDeT(pts) {
  const s = Math.sign(area2(pts)) || 1, n = 8, v = (i) => pts[((i % n) + n) % n];
  const ent = pts.map((_, j) => j).filter((j) => s * cruz(sub(v(j), v(j - 1)), sub(v(j + 1), v(j))) < 0);
  if (ent.length !== 2) return null;
  const [i, j] = (ent[1] - ent[0] === 3) ? ent : (ent[0] + n - ent[1] === 3) ? [ent[1], ent[0] + n] : [null, null];
  if (i === null) return null; // U, Z o cruz: otra forma
  // De i a j va el alma (i, i+1, i+2, j); del otro lado, el ala (j+1 … i-1).
  const ala = [v(j + 1), v(j + 2), v(j + 3), v(j + 4)], proy = (p) => { const a = ala[1], b = ala[2], d = sub(b, a), t = ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x ** 2 + d.y ** 2); return add(a, {x: d.x * t, y: d.y * t}); };
  return [ala, [v(i + 1), v(i + 2), proy(v(i + 2)), proy(v(i + 1))]];
}

// Apoyo lateral de las varillas intermedias (E.060 7.10.5.3): cada varilla de esquina y cada varilla
// alternada va en la esquina de un estribo o con un gancho, y ninguna queda a más de 0.15 m libres de una
// apoyada. Por cada ala, las varillas intermedias enfrentadas se toman de a dos con un estribo interior
// cerrado y, si queda una, con un gancho suplementario. Devuelve [{tipo: "estribo"|"gancho", eje: [puntos]}].
export function trabasDeSeccion(alas, varillas, {recubrimiento, de, db, todas = false}) {
  const out = [], hecho = [];
  const R = (db + de) / 2;
  for (const ala of alas) {
    if (ala.length !== 4) continue;
    const q = ejeDelEstribo(ala, recubrimiento, de);
    // De cada par de caras, la que forma ángulo recto con sus vecinas es la base: la traba de un trapecio va a escuadra.
    const chueca = ([o, u, w, z]) => { const cs = (a, b, c) => Math.abs((b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y)) / (Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - a.x, c.y - a.y) || 1); return cs(o, u, w) + cs(u, o, z); };
    const base = (a, b) => (chueca(b) < chueca(a) - 0.02 ? b : a);
    for (const [o, u, w, z] of [base([q[0], q[1], q[3], q[2]], [q[3], q[2], q[0], q[1]]), base([q[0], q[3], q[1], q[2]], [q[1], q[2], q[0], q[3]])]) {
      const L = Math.hypot(u.x - o.x, u.y - o.y);
      const eu = {x: (u.x - o.x) / L, y: (u.y - o.y) / L}, lado = Math.sign(-(w.x - o.x) * eu.y + (w.y - o.y) * eu.x) || 1, ew = {x: -eu.y * lado, y: eu.x * lado};
      // Altura de la cara de enfrente en cada punto: constante en un rectángulo, inclinada en un trapecio (ILO 8, C4 en
      // esquina de lindero), que antes se quedaba sin la traba de sus barras intermedias.
      const enS = (p) => ({s: (p.x - o.x) * eu.x + (p.y - o.y) * eu.y, t: (p.x - o.x) * ew.x + (p.y - o.y) * ew.y}), w0 = enS(w), z0 = enS(z);
      const alto = (s) => (Math.abs(z0.s - w0.s) < 1e-6 ? w0.t : w0.t + ((z0.t - w0.t) * (s - w0.s)) / (z0.s - w0.s));
      const recta = Math.abs(w0.s) < 0.01 && Math.abs(z0.t - w0.t) < 0.01, tolPar = recta ? 0.04 : 0.08, tolCara = recta ? 0.02 : 0.03;
      const loc = varillas.map((p) => ({s: (p.x - o.x) * eu.x + (p.y - o.y) * eu.y, t: (p.x - o.x) * ew.x + (p.y - o.y) * ew.y}));
      const cara = (t0) => loc.filter((p) => Math.abs(p.t - t0(p.s)) < tolCara && p.s > R + 0.02 && p.s < L - R - 0.02).map((p) => p.s).sort((a, b) => a - b);
      const abajo = cara(() => R), arriba = cara((s) => alto(s) - R);
      // Las varillas que ya son esquina del estribo de otra ala están apoyadas.
      const apoyada = (s, t) => alas.some((otra) => otra !== ala && ejeDelEstribo(otra, recubrimiento, de).some((e) => { const c = {s: (e.x - o.x) * eu.x + (e.y - o.y) * eu.y, t: (e.x - o.x) * ew.x + (e.y - o.y) * ew.y}; return Math.hypot(c.s - s, c.t - t) < 2 * R + 0.02; }));
      const pares = abajo.flatMap((s) => { const e = arriba.filter((x) => Math.abs(x - s) < tolPar).sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0]; return e === undefined ? [] : [{s: (s + e) / 2, ok: apoyada(s, R) && apoyada(e, alto(e) - R)}]; });
      // En orden: queda sin apoyo solo la que sigue a una apoyada, a 0.15 m libres o menos. Simétrico.
      const pide = new Set();
      let ultima = R, sinApoyo = false;
      pares.forEach((p, i) => {
        if (!p.ok && !sinApoyo && p.s - ultima - db <= 0.15) { sinApoyo = true; return; }
        if (!p.ok) { pide.add(i); pide.add(pares.length - 1 - i); }
        ultima = p.s; sinApoyo = false;
      });
      if (todas) pares.forEach((p, i) => pide.add(i)); // más ramas de confinamiento (E.060 21.6.4.1): ninguna sin traba
      if (sinApoyo && pares.length > 1 && !pares.at(-1).ok && L - R - pares.at(-1).s - db > 0.15) pide.add(pares.length - 1).add(0);
      const xs = [...pide].filter((i) => !pares[i].ok).sort((p, q) => p - q).map((i) => pares[i].s);
      const P = (s, t) => ({x: o.x + eu.x * s + ew.x * t, y: o.y + eu.y * s + ew.y * t});
      const nuevo = (eje) => { const m = {x: eje.reduce((a, p) => a + p.x, 0) / eje.length, y: eje.reduce((a, p) => a + p.y, 0) / eje.length}; const k = `${eje.length}|${m.x.toFixed(2)}|${m.y.toFixed(2)}|${Math.hypot(eje[1].x - eje[0].x, eje[1].y - eje[0].y).toFixed(2)}`; if (hecho.includes(k)) return; hecho.push(k); out.push({tipo: eje.length === 4 ? "estribo" : "gancho", eje}); };
      for (let i = 0, j = xs.length - 1; i <= j; i++, j--) {
        // (con `todas`, abajo se enlazan además las que no tienen otra justo enfrente)
        if (i === j) nuevo([P(xs[i] + R, 0), P(xs[i] + R, alto(xs[i] + R))]);
        // En las alas de una L o T, un estribo interior largo repite las ramas del exterior: dos grapas dan lo mismo.
        else if (alas.length > 1 && xs[j] - xs[i] > 0.35) for (const s of [xs[i], xs[j]]) nuevo([P(s + R, 0), P(s + R, alto(s + R))]);
        else nuevo([P(xs[i] - R, 0), P(xs[j] + R, 0), P(xs[j] + R, alto(xs[j] + R)), P(xs[i] - R, alto(xs[i] - R))]);
      }
      // L y T: las varillas de las dos caras de un ala no quedan siempre enfrentadas; la grapa va a la más cercana de la
      // otra cara, algo inclinada (su aporte se cuenta por el coseno, figura 21.6.4.1).
      if (todas) {
        const par = (s) => pares.some((p) => Math.abs(p.s - s) < tolPar / 2 + 1e-6), solasA = abajo.filter((s) => !par(s)), usadas = new Set();
        for (const s of solasA) {
          const e = arriba.filter((x) => !usadas.has(x)).sort((p, q) => Math.abs(p - s) - Math.abs(q - s))[0];
          if (e === undefined || Math.abs(e - s) > 0.12) continue;
          usadas.add(e); nuevo([P(s + R, 0), P(e + R, alto(e + R))]);
        }
      }
    }
  }
  return out;
}

// Varillas: esquinas de cada estribo (sin repetir) y las que faltan repartidas en los lados.
// Sección rectangular con número par de varillas y dos diámetros: las mismas en caras opuestas. Primero las
// esquinas y las caras con más varillas (el diámetro mayor) y al final las del medio de las otras dos.
function varillasSimetricas(alas, n, rec) {
  if (alas.length !== 1 || alas[0].length !== 4 || n < 6 || n % 2) return null;
  const q = desplazarPoligono(alas[0], -rec), pares = (n - 4) / 2, a = Math.ceil(pares / 2), b = pares - a;
  const entre = (p, r, k) => Array.from({length: k}, (_, i) => ({x: p.x + ((r.x - p.x) * (i + 1)) / (k + 1), y: p.y + ((r.y - p.y) * (i + 1)) / (k + 1)}));
  return [...q, ...entre(q[0], q[1], a), ...entre(q[2], q[3], a), ...entre(q[1], q[2], b), ...entre(q[3], q[0], b)];
}

// L y T: esquinas de los dos estribos, el cruce de las caras interiores y, en lo que queda libre de cada ala, las demás
// de a pares enfrentados (la grapa enlaza dos varillas, E.060 21.6.4.1 c). Siempre en el ala con la separación mayor y,
// en la T, igual a los dos lados. null si no alcanzan ni para esas o si no son dos alas rectangulares que se cruzan.
function varillasDeAlas(alas, n, rec) {
  if (alas.length !== 2 || alas.some((a) => a.length !== 4)) return null;
  let Q;
  try { Q = alas.map((a) => desplazarPoligono(a, -rec)); } catch { return null; }
  const puntos = [], poner = (p) => { if (!puntos.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 0.04)) puntos.push(p); };
  Q.forEach((q) => q.forEach(poner));
  const zonas = [];
  Q.forEach((q, i) => {
    const marco = (o, u, w) => {
      const e1 = sub(u, o), e2 = sub(w, o), m1 = e1.x ** 2 + e1.y ** 2, m2 = e2.x ** 2 + e2.y ** 2;
      const st = Q[1 - i].map((p) => { const d = sub(p, o); return {s: (d.x * e1.x + d.y * e1.y) / m1, t: (d.x * e2.x + d.y * e2.y) / m2}; });
      const s0 = Math.min(...st.map((p) => p.s)), s1 = Math.max(...st.map((p) => p.s)), t0 = Math.min(...st.map((p) => p.t)), t1 = Math.max(...st.map((p) => p.t));
      return {P: (s, t) => ({x: o.x + e1.x * s + e2.x * t, y: o.y + e1.y * s + e2.y * t}), largo: Math.sqrt(m1), s0, s1, cruza: t0 < 0.05 && t1 > 0.95 && s1 - s0 < 0.98};
    };
    const f = [marco(q[0], q[1], q[3]), marco(q[0], q[3], q[1])].find((x) => x.cruza);
    if (!f) return;
    const mias = [[0, f.s0], [f.s1, 1]].filter(([a, b]) => (b - a) * f.largo > 0.08);
    for (const [a, b] of mias) { const c = a === 0 ? b : a; poner(f.P(c, 0)); poner(f.P(c, 1)); zonas.push({a, b, f, k: 0, ancho: (b - a) * f.largo, par: mias.length === 2 && Math.abs((mias[0][1] - mias[0][0]) - (mias[1][1] - mias[1][0])) < 0.05 ? i : null}); }
  });
  let quedan = n - puntos.length;
  if (quedan < 0 || quedan % 2 || !zonas.length) return null;
  while (quedan > 0) {
    const z = [...zonas].sort((p, q) => q.ancho / (q.k + 1) - p.ancho / (p.k + 1)).find((x) => x.par === null || quedan >= 4) ?? zonas[0], grupo = z.par === null || quedan < 4 ? [z] : zonas.filter((x) => x.par === z.par);
    for (const x of grupo) { x.k++; quedan -= 2; }
  }
  for (const {a, b, f, k} of zonas) for (let j = 1; j <= k; j++) for (const t of [0, 1]) puntos.push(f.P(a + ((b - a) * j) / (k + 1), t));
  return puntos;
}

/** Las varillas del cuadro puestas en una columna de la planta (con su giro): para calcular con lo que se dibuja. */
export function varillasDeColumna(c, {grupos, estribo = CRITERIOS.columnas.estribo}) {
  const alas = alasDeSeccion(c.contorno), n = grupos.reduce((s, g) => s + g.n, 0), rec = CRITERIOS.columnas.recubrimiento + diametro(estribo) + diametro(grupos[0].barra) / 2;
  return {varillas: (grupos.length > 1 && varillasSimetricas(alas, n, rec)) || varillasDeSeccion(alas, n, rec), porBarra: grupos};
}

export function varillasDeSeccion(alas, n, rec) {
  const deAlas = varillasDeAlas(alas, n, rec);
  if (deAlas) return deAlas;
  const puntos = [];
  const lados = [];
  for (const ala of alas) {
    let q = ala;
    try { q = desplazarPoligono(ala, -rec); } catch { /* contorno raro */ }
    for (const p of q) if (!puntos.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 0.04)) puntos.push(p);
    q.forEach((a, j) => lados.push({a, b: q[(j + 1) % q.length]}));
  }
  // Las que faltan, repartidas a lo largo de los lados según su largo (como el ingeniero dibuja
  // las 22 varillas de una placa, no solo las esquinas y el centro de cada lado).
  const largo = (l) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
  // Rectángulo con número par: las mismas en caras opuestas, para que toda traba enlace dos varillas (E.060 21.6.4.1 c).
  if (alas.length === 1 && lados.length === 4 && n > 4 && n % 2 === 0 && Math.abs(largo(lados[0]) - largo(lados[2])) < 0.01 && Math.abs(largo(lados[1]) - largo(lados[3])) < 0.01) {
    const pares = (n - 4) / 2, a = Math.round((pares * largo(lados[0])) / (largo(lados[0]) + largo(lados[1])) + (largo(lados[0]) >= largo(lados[1]) ? 1e-6 : -1e-6));
    lados.forEach((l, j) => { const k = j % 2 ? pares - a : a; for (let i = 1; i <= k; i++) puntos.push({x: l.a.x + ((l.b.x - l.a.x) * i) / (k + 1), y: l.a.y + ((l.b.y - l.a.y) * i) / (k + 1)}); });
    return puntos;
  }
  for (let intento = 0; puntos.length < n && intento < 6; intento++) {
    const faltan = n - puntos.length, total = lados.reduce((s, l) => s + largo(l), 0) || 1;
    const cuota = lados.map((l) => (faltan * largo(l)) / total);
    const k = cuota.map(Math.floor);
    cuota.map((c, j) => [c - Math.floor(c), j]).sort((x, y) => y[0] - x[0]).slice(0, faltan - k.reduce((s, v) => s + v, 0)).forEach(([, j]) => k[j]++);
    const antes = puntos.length;
    lados.forEach((l, j) => {
      const existentes = puntos.filter((o) => {
        const t = ((o.x - l.a.x) * (l.b.x - l.a.x) + (o.y - l.a.y) * (l.b.y - l.a.y)) / (largo(l) ** 2 || 1);
        const d = Math.abs((o.x - l.a.x) * (l.b.y - l.a.y) - (o.y - l.a.y) * (l.b.x - l.a.x)) / (largo(l) || 1);
        return d < 0.02 && t > 0.02 && t < 0.98;
      }).length;
      const m = k[j] + existentes;
      for (let i = 1; i <= m && puntos.length < n; i++) {
        const q = {x: l.a.x + ((l.b.x - l.a.x) * i) / (m + 1), y: l.a.y + ((l.b.y - l.a.y) * i) / (m + 1)};
        if (!puntos.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.045)) puntos.push(q);
      }
    });
    if (puntos.length === antes) break;
  }
  return puntos;
}

// Renglones centrados en (x, yc), cada uno un texto propio, con la letra ajustada para
// que el más largo quepa en `ancho` (sin MTEXT: no se encima con la columna vecina).
// Con `franja` = [yArriba, yAbajo] la lista tampoco se sale por alto: con 9 pisos la columna NIVEL
// subía hasta pisar la escala del encabezado.
function renglones(lineas, x, yc, ancho, hMax, franja = null) {
  const lista = lineas.filter((l) => String(l).trim());
  // Con la holgura del visor (□, Ø y comillas se dibujan más anchos que la estimación).
  let h = Math.min(hMax, ...lista.map((l) => ancho / Math.max(0.1, anchoTexto(l, 1) * 1.2)));
  if (franja) {
    h = Math.min(h, (franja[0] - franja[1]) / (lista.length * 1.45));
    const medio = (lista.length * h * 1.45) / 2;
    yc = Math.max(franja[1] + medio, Math.min(franja[0] - medio, yc));
  }
  const paso = h * 1.45;
  return lista.map((l, i) => text(L.LAMINA, [r4(x), r4(yc + ((lista.length - 1) / 2 - i) * paso)], l, r4(h)));
}

// Letra mínima impresa (1.8 mm en A1) en unidades del cuadro, con aire para cuando entra algo achicado a la lámina.
const LETRA_MINIMA_CUADRO = 0.1;
// Renglones de una celda: si en una angosta quedarían bajo la letra mínima (la lámina los agranda y se salían o se
// desordenaban), el estribaje va en dos («□ 1/4"Ø: 1@0.05,» y «4@0.10,»).
function renglonesDeCelda(lineas, x, yc, ancho, hMax, franja) {
  const cabe = (l) => ancho / Math.max(0.1, anchoTexto(l, 1) * 1.2) >= LETRA_MINIMA_CUADRO;
  return renglones(lineas.flatMap((l) => (cabe(l) || !/, \S/.test(l) ? [l] : [l.slice(0, l.indexOf(", ") + 1), l.slice(l.indexOf(", ") + 2)])), x, yc, ancho, hMax, franja);
}

// Esquinas dobladas del estribo: cada vértice se reemplaza por un arco de radio `radio` (m)
// tangente a los dos lados, como se dobla la varilla en obra. Devuelve la polilínea (puntos) y,
// por vértice, los puntos de tangencia y el centro del doblez.
export function contornoDoblado(q, radio, segmentos = 6) {
  const pts = [], dobleces = [];
  const n = q.length;
  for (let i = 0; i < n; i++) {
    const c = q[i], a = q[(i + n - 1) % n], b = q[(i + 1) % n];
    const ua = sub(a, c), ub = sub(b, c);
    const la = Math.hypot(ua.x, ua.y) || 1, lb = Math.hypot(ub.x, ub.y) || 1;
    const va = {x: ua.x / la, y: ua.y / la}, vb = {x: ub.x / lb, y: ub.y / lb};
    const phi = Math.acos(Math.max(-1, Math.min(1, va.x * vb.x + va.y * vb.y))); // ángulo interior
    if (phi < 0.1 || phi > Math.PI - 0.05) { pts.push(c); dobleces.push({t0: c, t1: c, centro: c}); continue; }
    const r = Math.min(radio, 0.3 * Math.min(la, lb) * Math.tan(phi / 2)); // no más que el lado permite
    const dt = r / Math.tan(phi / 2);
    const t0 = {x: c.x + va.x * dt, y: c.y + va.y * dt}, t1 = {x: c.x + vb.x * dt, y: c.y + vb.y * dt};
    const bis = {x: va.x + vb.x, y: va.y + vb.y}, lbis = Math.hypot(bis.x, bis.y) || 1;
    const centro = {x: c.x + (bis.x / lbis) * (r / Math.sin(phi / 2)), y: c.y + (bis.y / lbis) * (r / Math.sin(phi / 2))};
    let a0 = Math.atan2(t0.y - centro.y, t0.x - centro.x), a1 = Math.atan2(t1.y - centro.y, t1.x - centro.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= segmentos; k++) {
      const ang = a0 + (da * k) / segmentos;
      pts.push({x: centro.x + r * Math.cos(ang), y: centro.y + r * Math.sin(ang)});
    }
    dobleces.push({t0, t1, centro});
  }
  return {pts, dobleces};
}

// Dónde cierra cada estribo (sus ganchos), como el detalle del ingeniero: el primero arriba a la
// derecha y, en las L, el segundo en su esquina más alejada del primero (ganchos alternados,
// no apilados en la misma esquina). Devuelve los polígonos con ese vértice primero.
export function cierresAlternados(ejes) {
  const desde = (q, i) => [...q.slice(i), ...q.slice(0, i)];
  const out = [];
  let previo = null;
  for (const q of ejes) {
    const i = previo
      ? q.reduce((m, p, k) => (Math.hypot(p.x - previo.x, p.y - previo.y) > Math.hypot(q[m].x - previo.x, q[m].y - previo.y) ? k : m), 0)
      : q.reduce((m, p, k) => (p.x + p.y > q[m].x + q[m].y ? k : m), 0);
    out.push(desde(q, i));
    previo = previo ?? q[i];
  }
  return out;
}

// Título como lo pone el ingeniero: "CUADRO DE COLUMNA(S)", "CUADRO DE PLACA(S)" o
// "CUADRO DE PLACA Y COLUMNA" según los tipos del cuadro.
export function tituloDelCuadro(secciones) {
  const placas = secciones.filter((c) => c.clase === "placa").length, columnas = secciones.length - placas;
  return placas && columnas ? "CUADRO DE PLACA Y COLUMNA" : placas ? (placas > 1 ? "CUADRO DE PLACAS" : "CUADRO DE PLACA") : columnas === 1 ? "CUADRO DE COLUMNA" : "CUADRO DE COLUMNAS";
}

// cajaComoVisor no mide un texto inclinado (la cota de un lado girado): su rectángulo, girado con él.
function cajaInclinada(p) {
  const a = ((p.rot ?? 0) * Math.PI) / 180, w = (anchoTexto(p.value, p.h) * HOLGURA_VISOR) / 2, h = p.h * 0.6, dx = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), dy = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
  return {x0: p.at[0] - dx, x1: p.at[0] + dx, y0: p.at[1] - dy, y1: p.at[1] + dy};
}

// Caja de lo dibujado, con sus textos medidos como los pinta el visor.
function cajaDibujada(prims) {
  const c = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity}, mas = (x, y) => { c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); };
  for (const p of prims) {
    if (p.type === "text") { const t = cajaComoVisor(p) ?? cajaInclinada(p); mas(t.x0, t.y0); mas(t.x1, t.y1); }
    else if (p.r > 0) { mas(p.c[0] - p.r, p.c[1] - p.r); mas(p.c[0] + p.r, p.c[1] + p.r); }
    else for (const q of p.points ?? [p.a, p.b]) if (q) mas(q[0], q[1]);
  }
  return c;
}

// Medidas como en el cuadro del ingeniero: L y T con su espesor (1.00x0.60x0.30m),
// el resto lado x lado (0.90x0.90m).
export function medidasDeSeccion(c) {
  let b = Math.max(c.b, c.h), h = Math.min(c.b, c.h);
  // Columna rectangular girada (ILO 8, C3 en el lindero inclinado): sus lados, no la caja que la envuelve (0.43x0.43, no 0.56x0.56).
  const q4 = c.contorno?.length >= 4 ? limpiar(c.contorno) : [];
  if (q4.length === 4) {
    const l = q4.map((p, i) => sub(q4[(i + 1) % 4], p)), m = l.map((v) => Math.hypot(v.x, v.y));
    if (l.every((v, i) => Math.abs(v.x * l[(i + 1) % 4].x + v.y * l[(i + 1) % 4].y) < 0.03 * m[i] * m[(i + 1) % 4])) { const [p, r] = [(m[0] + m[2]) / 2, (m[1] + m[3]) / 2]; b = Math.max(p, r); h = Math.min(p, r); }
  }
  // Espesor al módulo de 5 cm si la lectura difiere en 1 cm (0.31 por el encuentro con la columna).
  const e = c.espesor && Math.abs(c.espesor - Math.round(c.espesor / 0.05) * 0.05) <= 0.011 ? Math.round(c.espesor / 0.05) * 0.05 : c.espesor;
  // Con un ala inclinada la caja envolvente no es ninguna medida de la placa: van las de sus alas.
  if (e && c.contorno?.length >= 6 && conAlaInclinada(c.contorno)) {
    const alas = tramosDePlaca(c.contorno, c.espesor).map((T) => T.largo).sort((p, q) => q - p);
    if (alas.length > 1) return `${alas.map((v) => v.toFixed(2)).join("x")}x${e.toFixed(2)}m`;
  }
  return (c.forma === "L" || c.forma === "T" || c.forma === "U") && e ? `${b.toFixed(2)}x${h.toFixed(2)}x${e.toFixed(2)}m` : `${b.toFixed(2)}x${h.toFixed(2)}m`;
}

const cotaCortaCol = (v) => v.toFixed(2).replace(/^0(?=\.)/, "");

// Cotas de una sección como las pone el ingeniero (".40", ".25"): en un rectángulo, el
// lado de arriba y el de la derecha; en L, T o irregulares, cada lado exterior (no los
// que llegan a una esquina entrante). Por fuera del contorno, alineadas con su lado.
export function cotasDeContorno(contorno, S, {separacion, alto, capa = L.COTAS_E}) {
  const pts = limpiar(contorno);
  const s = Math.sign(area2(pts)) || 1;
  const n = pts.length;
  const entrante = pts.map((b, j) => s * cruz(sub(b, pts[(j - 1 + n) % n]), sub(pts[(j + 1) % n], b)) < 0);
  let lados = pts.map((a, j) => ({a, b: pts[(j + 1) % n], j})).filter(({a, b, j}) => Math.hypot(b.x - a.x, b.y - a.y) > 0.05 && !entrante[j] && !entrante[(j + 1) % n]);
  const rectangulo = n === 4 && pts.every((b, j) => {
    const u = sub(b, pts[(j - 1 + n) % n]), v = sub(pts[(j + 1) % n], b);
    return Math.abs(u.x * v.x + u.y * v.y) < 1e-3 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) + 1e-9;
  });
  if (rectangulo) {
    const medio = (l) => ({x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2});
    const arriba = [...lados].sort((p, q) => medio(q).y - medio(p).y)[0];
    const derecha = [...lados].sort((p, q) => medio(q).x - medio(p).x)[0];
    lados = [arriba, derecha];
  }
  // cota() desplaza hacia la izquierda de a→b: hacia afuera es a la derecha si el contorno gira antihorario.
  return lados.flatMap(({a, b}) => cota(capa, S(a), S(b), -s * separacion, alto, cotaCortaCol(Math.hypot(b.x - a.x, b.y - a.y))));
}

// En una sección girada o en trapecio las llamadas del acero cruzaban la medida del lado de arriba: esa medida se corre
// a lo largo de su propia cota hasta el primer sitio que ninguna línea cruza. Si no lo hay, se queda.
export function librarCotas(cotas, lineas) {
  const segs = lineas.flatMap((p) => (p.type === "line" ? [[p.a, p.b]] : p.type === "pline" ? p.points.slice(1).map((q, i) => [p.points[i], q]) : []));
  for (const t of cotas.filter((p) => p.type === "text")) {
    const a = ((t.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), w = (anchoTexto(String(t.value), t.h) * HOLGURA_VISOR) / 2;
    const libre = (k) => { const o = [t.at[0] + c * k, t.at[1] + s * k], loc = (q) => [(q[0] - o[0]) * c + (q[1] - o[1]) * s, -(q[0] - o[0]) * s + (q[1] - o[1]) * c];
      return !segs.some(([p, q]) => segmentoCruzaCaja([loc(p), loc(q)], {x0: -w, x1: w, y0: -t.h * 0.45, y1: t.h * 0.45})); };
    if (libre(0)) continue;
    const k = Array.from({length: 48}, (_, i) => (Math.floor(i / 2) + 1) * t.h * 0.2 * (i % 2 ? 1 : -1)).find(libre);
    if (k !== undefined) t.at = [r4(t.at[0] + c * k), r4(t.at[1] + s * k)];
  }
}

// Formato del despacho (medido en los 44 cuadros de columnas de la biblioteca): secciones a la
// escala real que dice el encabezado (1/25), una celda por tipo tan ancha como su sección pide
// (mínimo 2.2 unidades de lámina), columnas de rótulos de 1.4 y 2.1, filas de título 0.83,
// nombres 0.68, sección ≥ 2.25, refuerzo 0.87 y despiece ≥ 1.55; las placas alargadas se dibujan
// de pie (lado largo vertical), como el ingeniero. En NIVEL van los pisos que cubre ("1° Piso",
// "2° Piso"…). Unidades de lámina (1 = 1 m a 1/50).
export const FORMATO_CUADRO_COLUMNAS = {c0: 1.4, c1: 2.1, titulo: 0.83, nombres: 0.68, seccion: 2.25, refuerzo: 0.87, despiece: 1.55, celdaMin: 2.2, margenCelda: 1.3, franjaPieza: 0.85, margenFila: 1.2};

// Rectángulo alargado (placa) girado 90° alrededor de su centro: el lado largo queda vertical.
export function dePie(c) {
  const pts = limpiar(c.contorno);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (pts.length !== 4 || w <= h * 1.5) return c;
  const g = (p) => ({x: c.x - (p.y - c.y), y: c.y + (p.x - c.x)});
  return {...c, contorno: c.contorno.map(g)};
}

// Tramos rectos de una placa (alas de espesor t): la franja de ancho t hacia adentro de cada lado
// exterior largo que cae entera dentro de la sección; las que caben en otra se descartan. Una U da
// tres tramos, una L dos, una T dos y un rectángulo uno. En metros: la caja y, en un ala inclinada
// (placa que sigue la fachada), además sus cuatro esquinas `q`, su dirección y `inclinado`.
const esInclinado = (a, b) => Math.abs(b.x - a.x) > 1e-3 && Math.abs(b.y - a.y) > 1e-3;
const conAlaInclinada = (contorno) => { const pts = limpiar(contorno); return pts.some((a, i) => { const b = pts[(i + 1) % pts.length]; return esInclinado(a, b) && Math.hypot(b.x - a.x, b.y - a.y) > 0.4; }); };
const cajaDe = (q) => ({x0: Math.min(...q.map((p) => p.x)), x1: Math.max(...q.map((p) => p.x)), y0: Math.min(...q.map((p) => p.y)), y1: Math.max(...q.map((p) => p.y))});
const esquinasDe = (N) => N.q ?? [{x: N.x0, y: N.y0}, {x: N.x1, y: N.y0}, {x: N.x1, y: N.y1}, {x: N.x0, y: N.y1}];
// Rectángulo metido `r` hacia adentro (en cualquier giro).
const adentro = (q, r) => q.map((p, i) => {
  const s = q[(i + 1) % 4], a = q[(i + 3) % 4], ls = Math.hypot(s.x - p.x, s.y - p.y), la = Math.hypot(a.x - p.x, a.y - p.y);
  return {x: p.x + (r * (s.x - p.x)) / ls + (r * (a.x - p.x)) / la, y: p.y + (r * (s.y - p.y)) / ls + (r * (a.y - p.y)) / la};
});
function dentroDe(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
export function tramosDePlaca(contorno, t) {
  const pts = limpiar(contorno), s = Math.sign(area2(pts)) || 1;
  const cajas = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], L0 = Math.hypot(b.x - a.x, b.y - a.y);
    if (L0 < 1.5 * t) return;
    const n = {x: (-s * (b.y - a.y)) / L0, y: (s * (b.x - a.x)) / L0}; // hacia adentro
    const punto = (u, v) => ({x: a.x + (b.x - a.x) * u + n.x * t * v, y: a.y + (b.y - a.y) * u + n.y * t * v});
    if (![0.03, 0.5, 0.97].every((u) => [0.25, 0.75].every((v) => dentroDe(punto(u, v), pts)))) return;
    const q = [a, b, punto(1, 1), punto(0, 1)];
    cajas.push({...cajaDe(q), largo: L0, ...(esInclinado(a, b) ? {inclinado: true, q, o: a, u: {x: (b.x - a.x) / L0, y: (b.y - a.y) / L0}, n, t} : {})});
  });
  // B dentro de A: por la caja, o en los ejes propios de un ala inclinada.
  const enAla = (A, p) => { const dx = p.x - A.o.x, dy = p.y - A.o.y, l = dx * A.u.x + dy * A.u.y, v = dx * A.n.x + dy * A.n.y; return l >= -0.02 && l <= A.largo + 0.02 && v >= -0.02 && v <= A.t + 0.02; };
  const contiene = (A, B) => A.inclinado ? esquinasDe(B).every((p) => enAla(A, p)) : B.inclinado ? false : A.x0 <= B.x0 + 0.01 && A.x1 >= B.x1 - 0.01 && A.y0 <= B.y0 + 0.01 && A.y1 >= B.y1 - 0.01;
  return cajas.filter((B, i) => !cajas.some((A, j) => j !== i && contiene(A, B) && (!contiene(B, A) || j < i)));
}

// Armado de una placa como el cuadro del despacho: en cada tramo, núcleos confinados en sus dos
// extremos (libre o encuentro) y el alma entre ellos con varillas a `separacion` en dos capas
// (una sola si t < 0.20 m). Devuelve los núcleos (cajas) y las varillas de núcleo y de alma.
export function armadoDePlaca(c, {recubrimiento, estribo}) {
  const P = CRITERIOS.placas, t = c.espesor ?? Math.min(c.b, c.h);
  const de = diametro(estribo), dN = diametro(P.barraNucleo), dA = diametro(P.barraAlma);
  const tramos = tramosDePlaca(c.contorno, t);
  if (!tramos.length) return null;
  const Ln = Math.max(P.nucleo, t + 0.3);
  const nucleos = [], almas = [];
  for (const T of tramos) {
    if (T.inclinado) {
      const en = (l, v) => ({x: T.o.x + T.u.x * l + T.n.x * v, y: T.o.y + T.u.y * l + T.n.y * v});
      const corteI = (a, b) => { const q = [en(a, 0), en(b, 0), en(b, T.t), en(a, T.t)]; return {...cajaDe(q), q, largo: b - a, ancho: T.t}; };
      if (T.largo <= 2 * Ln + P.separacion) { nucleos.push(corteI(0, T.largo)); continue; }
      nucleos.push(corteI(0, Ln), corteI(T.largo - Ln, T.largo));
      almas.push({...corteI(Ln, T.largo - Ln), caras: (v) => [en(Ln, v), en(T.largo - Ln, v)]});
      continue;
    }
    const enX = T.x1 - T.x0 >= T.y1 - T.y0, largo = enX ? T.x1 - T.x0 : T.y1 - T.y0;
    const corte = (a, b) => (enX ? {x0: a, x1: b, y0: T.y0, y1: T.y1} : {x0: T.x0, x1: T.x1, y0: a, y1: b});
    const ini = enX ? T.x0 : T.y0, fin = ini + largo;
    if (largo <= 2 * Ln + P.separacion) { nucleos.push(corte(ini, fin)); continue; }
    nucleos.push(corte(ini, ini + Ln), corte(fin - Ln, fin));
    almas.push({...corte(ini + Ln, fin - Ln), enX});
  }
  // Varillas del núcleo: esquinas y, en cada cara, las necesarias para no pasar de la separación.
  const cerca = (lista, p, d) => lista.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < d);
  const repartir = (a, b, sep) => { const L0 = Math.hypot(b.x - a.x, b.y - a.y), m = Math.max(1, Math.ceil(L0 / sep - 1e-6)); return Array.from({length: m + 1}, (_, i) => ({x: a.x + ((b.x - a.x) * i) / m, y: a.y + ((b.y - a.y) * i) / m})); };
  const barrasNucleo = [], porNucleo = [];
  const rN = recubrimiento + de + dN / 2;
  for (const N of nucleos) {
    const q = adentro(esquinasDe(N), rN);
    const propias = [];
    q.forEach((a, i) => { for (const p of repartir(a, q[(i + 1) % 4], P.separacion)) if (!cerca(barrasNucleo, p, 0.045)) { barrasNucleo.push(p); propias.push(p); } });
    porNucleo.push(propias);
  }
  // Alma: dos capas (o una al centro) entre los núcleos, sin repetir las del núcleo.
  const barrasAlma = [], porAlma = [];
  const rA = recubrimiento + de + dA / 2, dos = t >= P.dosCapasDesde - 1e-6;
  for (const A of almas) {
    const capas = A.caras ? (dos ? [rA, A.ancho - rA] : [A.ancho / 2]) : A.enX ? (dos ? [A.y0 + rA, A.y1 - rA] : [(A.y0 + A.y1) / 2]) : (dos ? [A.x0 + rA, A.x1 - rA] : [(A.x0 + A.x1) / 2]);
    const propias = [];
    for (const v of capas) {
      const [a, b] = A.caras ? A.caras(v) : A.enX ? [{x: A.x0, y: v}, {x: A.x1, y: v}] : [{x: v, y: A.y0}, {x: v, y: A.y1}];
      for (const p of repartir(a, b, P.separacion).slice(1, -1)) if (!cerca(barrasNucleo, p, 0.06) && !cerca(barrasAlma, p, 0.045)) { barrasAlma.push(p); propias.push(p); }
    }
    porAlma.push(propias);
  }
  return {nucleos, almas, barrasNucleo, barrasAlma, porNucleo, porAlma, dN, dA, t};
}

/** Alma de una placa (lo que queda entre sus bordes confinados): área y largo; los bordes son el resto de la sección. */
export function almaDePlaca(c) {
  const a = armadoDePlaca(c, {recubrimiento: CRITERIOS.columnas.recubrimiento, estribo: CRITERIOS.columnas.estribo});
  const largo = (a?.almas ?? []).reduce((s, A) => s + (A.largo ?? Math.max(A.x1 - A.x0, A.y1 - A.y0)), 0);
  return {largo: r4(largo), area: r4(largo * (a?.t ?? 0))};
}

// Placa en el cuadro: contorno, núcleos con su estribo detallado, varillas de núcleo y de alma,
// una llamada por grupo (a una varilla de cada núcleo / de cada alma) y su refuerzo y despiece.
function dibujarPlaca(c, a, {S, fs, out, x0, wTipo, xm, y, hT, C, codigoBorde = null}) {
  const P = CRITERIOS.placas, de = diametro(C.estribo);
  const ejes = a.nucleos.map((N) => ejeDelEstribo(esquinasDe(N), C.recubrimiento, de));
  for (const q of cierresAlternados(ejes)) out.push(...estriboDetallado(q, S, {de, db: a.dN}));
  for (const p of a.barrasNucleo) out.push(varilla(p, a.dN, S, fs));
  for (const p of a.barrasAlma) out.push(varilla(p, a.dA, S, fs));
  out.push(...cotasDeContorno(c.contorno, S, {separacion: hT * 0.16, alto: hT * 0.15}));
  const hL = hT * 0.14, xFinL = r4(x0 + wTipo * 0.97);
  const yMin = Math.min(...c.contorno.map((p) => S(p)[1])), yMax = Math.max(...c.contorno.map((p) => S(p)[1]));
  // Una llamada por grupo, como el ingeniero: a la varilla más cercana a la etiqueta, por fuera de
  // las cotas (arriba los núcleos, abajo el alma).
  const etiquetaN = `${a.barrasNucleo.length}Ø${P.barraNucleo} (${codigoBorde ? `BORDES ${codigoBorde}` : "NÚCLEOS"})`;
  const etiquetaA = `Ø${P.barraAlma}@${P.separacion.toFixed(2)}${a.t >= P.dosCapasDesde ? " (2 CAPAS)" : ""}`;
  for (const [g, etiqueta, arriba] of [[a.barrasNucleo, etiquetaN, true], [a.barrasAlma, etiquetaA, false]]) {
    if (!g.length) continue;
    const wL = anchoTexto(etiqueta, hL) * HOLGURA_VISOR;
    const yG = arriba ? r4(Math.min(y[2] - hL * 1.6, yMax + hT * 0.5)) : r4(Math.max(y[3] + hL * 1.7, yMin - hT * 0.75));
    const quiebre = [r4(xFinL - wL), yG];
    const cercana = g.reduce((m, p) => { const d = (q) => Math.hypot(S(q)[0] - quiebre[0], S(q)[1] - quiebre[1]); return d(p) < d(m) ? p : m; }, g[0]);
    out.push(...llamadaAbanico([cercana], etiqueta, {S, fs, db: arriba ? a.dN : a.dA, quiebre, fin: [xFinL, yG], h: hL}));
  }
  const dims = medidasDeSeccion(c);
  const refuerzo = `${a.barrasNucleo.length}Ø${P.barraNucleo}${a.barrasAlma.length ? `+${a.barrasAlma.length}Ø${P.barraAlma}` : ""}`;
  const estribaje = textoEstribos(C.estribo, C.distribucionPorSeccion ? C.distribucionPorSeccion({...c, ...ladosDe(c)}) : C.distribucion, a.nucleos.length);
  const [e1, e2] = estribaje.split(/,\s*(?=Rto)/);
  out.push(...renglones([dims, refuerzo, e2 ? `${e1},` : e1, e2 ?? ""], xm, (y[3] + y[4]) / 2, wTipo * 0.9, hT * 0.15));
  // Despiece: un estribo por medida distinta de núcleo (hasta 3), con sus cotas.
  const distintos = [];
  // El estribo de un ala inclinada se despieza de pie.
  const rectos = a.nucleos.map((N) => (N.q ? {x0: 0, x1: N.ancho, y0: 0, y1: N.largo, girado: true} : N));
  rectos.forEach((N, j) => { const k = [N.x1 - N.x0, N.y1 - N.y0].map((v) => v.toFixed(2)).sort().join("x"); if (!distintos.some((d) => d.k === k)) distintos.push({k, j}); });
  const muestra = distintos.slice(0, 3), ancho1 = wTipo / muestra.length;
  muestra.forEach(({j}, i) => {
    const N = rectos[j], q = esquinasDe(N);
    let ext = q; try { ext = desplazarPoligono(q, -C.recubrimiento); } catch { /* caja simple */ }
    const m = {x: (N.x0 + N.x1) / 2, y: (N.y0 + N.y1) / 2};
    const f = Math.min(fs * 1.2, (ancho1 * 0.5) / Math.max(0.1, N.x1 - N.x0), ((y[4] - y[5]) * 0.5) / Math.max(0.1, N.y1 - N.y0));
    const ex = x0 + ancho1 * (i + 0.5), ey = (y[4] + y[5]) / 2;
    const SE = (p) => [r4(ex + (p.x - m.x) * f), r4(ey + (p.y - m.y) * f)];
    out.push(...estriboDetallado(N.girado ? ejeDelEstribo(q, C.recubrimiento, de) : ejes[j], SE, {de, db: a.dN}));
    out.push(...cotasDeContorno(ext, SE, {separacion: hT * 0.14, alto: hT * 0.14}));
  });
  return {dimensiones: dims, refuerzo, estribos: estribaje, varillas: a.barrasNucleo.length + a.barrasAlma.length};
}

// `diseno` (opcional): por tipo, el armado que dejó verificado Análisis Estructural
// ({n, ratio, aumentado}, ver cad/engine/disenoAgente.js). Un tipo con más acero se dibuja con ese
// número de varillas; uno que cumplió con el mínimo conserva el del cuadro y queda marcado verificado.
// Separación del resto de estribos por piso, solo con el cortante del análisis (cortantes: [{z, Vu (t), b, h}]
// del tipo, de abajo hacia arriba). E.060: no mayor que la requerida por cortante (Vs = Vu/φ − Vc, φ = 0.85
// 9.3.2.3; Vc = 0.17√f'c·bw·d = 0.53√f'c en kg/cm², 11.3.1.1, sin el beneficio de la compresión: lado seguro;
// s = Av·fy·d/Vs, 11.5.7.2) y, en el resto: con muros o dual tipo I (hay placas) ≤ 0.30 m, 16 db, 48 de, la
// menor dimensión y d/2 (21.4.5.4, 7.10.5.2, 11.5.5.1); en pórticos o dual tipo II ≤ 10 db y 0.25 m (21.6.4.5).
// Tope del despacho: 0.25 m (lo más abierto de su cuadro en pisos altos). Sin análisis: null (queda 0.20).
export function restoPorPiso(cortantes, {conPlacas = false, barra = CRITERIOS.columnas.barra, estribo = CRITERIOS.columnas.estribo, fc = CRITERIOS.concreto?.columnas ?? 210, fy = CRITERIOS.acero?.fy ?? 4200} = {}) {
  if (!cortantes?.length) return null;
  const db = diametro(barra), de = diametro(estribo), Av = 2 * Math.PI * (de * 100) ** 2 / 4; // cm², dos ramas
  const valores = cortantes.map(({Vu, V2 = Vu, V3 = Vu, b, h}) => {
    // Cada dirección con su cortante: V2 a lo largo del peralte h (bw = b) y V3 a lo largo del ancho b
    // (bw = h), como los ejes locales de ETABS; sin separar, el mayor en las dos (lado seguro). d/2 solo
    // donde hace falta refuerzo por cortante (Vu > 0.5·φVc, 11.5.6.1).
    const sDir = [[b, h, V2], [h, b, V3]].map(([ancho, alto, Vu]) => {
      const bw = ancho * 100, d = (alto - CRITERIOS.columnas.recubrimiento - de - db / 2) * 100, Vc = 0.53 * Math.sqrt(fc) * bw * d;
      const Vs = Math.max(0, (Vu * 1000) / 0.85 - Vc);
      return Math.min(Vs > 0 ? (Av * fy * d) / Vs / 100 : Infinity, conPlacas && Vu * 1000 > 0.5 * 0.85 * Vc ? d / 200 : Infinity);
    });
    const lim = conPlacas ? Math.min(0.3, 16 * db, 48 * de, Math.min(b, h)) : Math.min(10 * db, 0.25);
    return Math.round(Math.floor(Math.min(...sDir, lim, 0.25) / 0.025 + 1e-9) * 25) / 1000;
  });
  const tramos = [];
  valores.forEach((v, i) => { const u = tramos.at(-1); if (u && Math.abs(u.v - v) < 1e-6) u.hasta = i + 1; else tramos.push({v, desde: i + 1, hasta: i + 1}); });
  const fmt = (v) => (Math.round(v * 1000) / 1000).toFixed(Math.round(v * 1000) % 10 ? 3 : 2);
  const texto = tramos.length === 1 ? `Rto.@${fmt(tramos[0].v)} C/E`
    : `Rto.@${tramos.map((t) => `${fmt(t.v)} (${t.desde === t.hasta ? `${t.desde}°` : `${t.desde}°-${t.hasta}°`} P)`).join(", @")} C/E`;
  return {valores, tramos, texto};
}

export function cuadroColumnas(columnas, {escala = 2, niveles = 1, diseno = null, cortantes = null, conPlacas = false, cortanteEnPlacas = null, tipoCimentacion = null, codigoBorde = null, alturaLibre = null, tramosCortante = null, nivelesBajo = []} = {}) {
  const tipos = [];
  for (const c of columnas) {
    const t = tipos.find((x) => x.tipo === c.tipo);
    if (t) { t.cantidad++; t.miembros.push(c); } else tipos.push({tipo: c.tipo, muestra: dePie(c), cantidad: 1, miembros: [c]});
  }
  // Muestra del tipo: la medida más repetida entre sus columnas (en el módulo 8 la C2 son tres de
  // 0.30x0.30 y una lectura de 0.32x0.30; antes se dibujaba la primera que apareciera).
  for (const t of tipos) {
    const clave = (c) => [c.b, c.h].map((v) => Math.round(v * 100)).sort((p, q) => p - q).join("x");
    const cuenta = new Map();
    for (const c of t.miembros) cuenta.set(clave(c), (cuenta.get(clave(c)) ?? 0) + 1);
    const moda = [...cuenta].sort((p, q) => q[1] - p[1])[0]?.[0];
    if (moda && clave(t.muestra) !== moda) t.muestra = dePie(t.miembros.find((c) => clave(c) === moda));
  }
  tipos.sort((a, b) => a.tipo.localeCompare(b.tipo, "es", {numeric: true}));
  const C = CRITERIOS.columnas, F = FORMATO_CUADRO_COLUMNAS;
  const medida = (c) => { const xs = c.contorno.map((p) => p.x), ys = c.contorno.map((p) => p.y); return {w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys)}; };
  const fs = escala; // la escala del encabezado, sin achicar
  // Una franja legible por pieza del despiece: con cuatro en la celda mínima las cotas tapaban el estribo.
  const piezasSueltas = (t) => {
    if (t.muestra.clase === "placa") return 0;
    const ref = conAceroPedido(t.muestra, armadoDelDespacho(t.muestra, tipoCimentacion) ?? refuerzoMinimo(t.muestra.area)), grupos = ref.grupos ?? [{n: ref.n, barra: C.barra}], alas = alasDeSeccion(t.muestra.contorno);
    const trabas = trabasDeSeccion(alas, varillasDeColumna(t.muestra, {grupos}).varillas, {recubrimiento: C.recubrimiento, de: diametro(C.estribo), db: diametro(grupos[0].barra)});
    return alas.length + Math.min(3, trabas.length);
  };
  const anchos = tipos.map((t) => Math.max(F.celdaMin, medida(t.muestra).w * fs + F.margenCelda, piezasSueltas(t) * F.franjaPieza));
  // Las placas llevan sus llamadas por fuera de las cotas (con 0.5 la del alma tocaba la cota de abajo).
  const altoSeccion = Math.max(F.seccion, ...tipos.map((t) => medida(t.muestra).h * fs + F.margenFila + (t.muestra.clase === "placa" ? 1 : 0)));
  const c0 = F.c0, c1 = F.c1;
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const filas = [F.titulo, F.nombres, altoSeccion, F.refuerzo, F.despiece];
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f)); // y[0]=H … y[5]=0
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const hT = 1; // altura de referencia de textos (la del cuadro de 6 de alto del módulo XIV)
  const out = [];
  // Marco y líneas.
  out.push(pline(L.LAMINA, [[0, 0], [r4(W), 0], [r4(W), r4(H)], [0, r4(H)]], true));
  out.push(line(L.LAMINA, [0, r4(y[1])], [r4(W), r4(y[1])]));
  out.push(line(L.LAMINA, [c0 + c1, r4(y[2])], [r4(W), r4(y[2])]));
  out.push(line(L.LAMINA, [0, r4(y[3])], [r4(W), r4(y[3])]));
  out.push(line(L.LAMINA, [0, r4(y[4])], [r4(W), r4(y[4])]));
  out.push(line(L.LAMINA, [c0, r4(y[0])], [c0, r4(y[4])]));
  out.push(line(L.LAMINA, [c0 + c1, r4(y[1])], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), r4(y[1])], [r4(inicios[i]), 0]));
  // Rótulos fijos.
  out.push(...renglones(["ESCALA", `1/${Math.round(50 / escala)}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.85, hT * 0.2));
  out.push(text(L.LAMINA, [r4(c0 + (W - c0) / 2), r4((y[0] + y[1]) / 2)], tituloDelCuadro(tipos.map((t) => t.muestra)), Math.min(hT * 0.38, (W - c0) * 0.8 / Math.max(1, anchoTexto(tituloDelCuadro(tipos.map((t) => t.muestra)), 1) * HOLGURA_VISOR))));
  const pisos = [...nivelesBajo, ...Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`)]; // nivelesBajo: sótano y semisótano, del más profundo al más alto
  out.push(...renglones(["NIVEL", ...pisos], c0 / 2, y[1] - (y[1] - y[3]) * (pisos.length > 2 ? 0.4 : 0.3), c0 * 0.85, hT * 0.28, [y[1], y[3]]));
  out.push(...renglones(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) / 2, c1 * 0.88, hT * 0.24));
  out.push(text(L.LAMINA, [r4(c0 + c1 / 2), r4((y[2] + y[3]) / 2)], String(CRITERIOS.concreto.columnas), hT * 0.32));
  out.push(...renglones(["Refuerzo", "y estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.88, hT * 0.24));
  out.push(...renglones(["DESPIECE DE", "ESTRIBOS"], (c0 + c1) / 2, (y[4] + y[5]) / 2, (c0 + c1) * 0.85, hT * 0.3));

  const resumen = tipos.map((t, i) => {
    const c = t.muestra, d = diseno?.[t.tipo], minimo = conAceroPedido(c, armadoDelDespacho(c, tipoCimentacion) ?? refuerzoMinimo(c.area));
    const areaDe = (n) => n * Math.PI * (diametro(C.barra) * 50) ** 2; // cm²
    const ref = d?.aumentado && areaDe(d.n) > (minimo.As ?? areaDe(minimo.n)) + 0.01 ? {n: d.n, texto: `${d.n}Ø${C.barra}`} : minimo;
    const x0 = inicios[i], wTipo = anchos[i], xm = x0 + wTipo / 2;
    out.push(text(L.LAMINA, [r4(xm), r4((y[1] + y[2]) / 2)], t.tipo, Math.min(hT * 0.42, wTipo * 0.3)));
    // Sección a la escala del encabezado, centrada en su celda (un poco a la izquierda para el
    // rótulo de varillas); alrededor van las cotas de la sección.
    const cx = xm - Math.min(wTipo * 0.08, 0.25), cy = (y[2] + y[3]) / 2;
    const S = (p) => [r4(cx + (p.x - c.x) * fs), r4(cy + (p.y - c.y) * fs)];
    out.push(pline(L.COLUMNAS, c.contorno.map(S), true));
    // Placa: núcleos y alma (no una columna de 1 % de cuantía con todas las varillas iguales).
    const armado = c.clase === "placa" ? armadoDePlaca(c, {recubrimiento: C.recubrimiento, estribo: C.estribo}) : null;
    if (armado) return {tipo: t.tipo, cantidad: t.cantidad, ...dibujarPlaca(c, armado, {S, fs, out, x0, wTipo, xm, y, hT, C, codigoBorde})};
    // Acero como el detalle del ingeniero: estribo a doble línea con dobleces y ganchos a 135°,
    // varillas al diámetro real tangentes al estribo (dentro de los dobleces).
    const porBarra = ref.grupos ?? [{n: ref.n, barra: C.barra}], db = diametro(porBarra[0].barra);
    const alas = alasDeSeccion(c.contorno);
    const estribos = alas.map((a) => { try { return desplazarPoligono(a, -C.recubrimiento); } catch { return a; } }); // cara exterior
    const armar = (barraE, cuales) => {
      const de = diametro(barraE), ejes = cierresAlternados(alas.map((a) => ejeDelEstribo(a, C.recubrimiento, de))), r = C.recubrimiento + de + db / 2;
      const varillas = (porBarra.length > 1 && varillasSimetricas(alas, ref.n, r)) || varillasDeSeccion(alas, ref.n, r);
      return {estribo: barraE, trabas: cuales, de, ejes, varillas, ganchos: trabasDeSeccion(alas, varillas, {recubrimiento: C.recubrimiento, de, db, todas: cuales === "todas"})};
    };
    // Pórticos y dual tipo II: estribos calculados con E.060 21.6.4 (diseno/estribosColumna.js). Con placas (muros o dual
    // tipo I) rige 21.4.5 y va la distribución del despacho.
    const fijado = C.estribosFijados?.distribucion ? C.estribosFijados : null, sistema = sistemaDeColumnas({conPlacas, cortanteEnPlacas});
    let A = armar(C.estribo, "minimas"), estribado = null;
    if (sistema.norma === "21.6.4") {
      let nucleo = [c.contorno];
      try { nucleo = [desplazarPoligono(c.contorno, -C.recubrimiento)]; } catch { /* contorno raro: el Ag, lado seguro */ }
      const datos = {alas, nucleo, Ag: c.area, barras: porBarra.map((g) => g.barra), alturaLibre, fc: CRITERIOS.concreto?.columnas ?? 210, fy: CRITERIOS.acero?.fy ?? 4200,
        // Cortante que aparece si la columna fluye en sus dos extremos (21.6.5.1), piso por piso.
        cortante: demandaCortante({S: seccionDeColumna(c.contorno, conArea(A.varillas, porBarra), {fc: CRITERIOS.concreto?.columnas ?? 210, fy: CRITERIOS.acero?.fy ?? 4200}), alas, alturaLibre, tramos: tramosCortante ? (u) => tramosCortante(t.tipo, u) : null,
          analisis: Math.max(0, ...(cortantes?.[t.tipo] ?? []).map((q) => Number(q.Vu) || 0)), recubrimiento: C.recubrimiento, de: A.de, db}),
        nucleoDemostrado: Boolean(d?.cumple && nucleoResiste({contorno: c.contorno, nucleo: nucleo[0], varillas: A.varillas, porBarra, ratio: d.ratio, fc: CRITERIOS.concreto?.columnas ?? 210, fy: CRITERIOS.acero?.fy ?? 4200}))};
      const opciones = [...new Set([C.estribo, ...C.estribosPosibles.filter((b) => diametro(b) > diametro(C.estribo))])].flatMap((b) => ["minimas", "todas"].map((k) => armar(b, k))).map((o) => ({...o, ...revisarConfinamiento({...datos, estribo: o.estribo, ejes: o.ejes, trabas: o.ganchos})}));
      const e = elegirEstribos(opciones, {fijado, leer: leerDistribucion});
      A = e.opcion; estribado = {...e.dato, sistema: sistema.nombre, ...(datos.nucleoDemostrado ? {nucleo: "21.6.4.1 (d): el núcleo solo resiste las combinaciones del análisis"} : {})};
    }
    const {de, ejes, varillas, ganchos: trabas} = A, barraE = A.estribo;
    for (const q of ejes) out.push(...estriboDetallado(q, S, {de, db}));
    // Con dos diámetros, el mayor desde las esquinas (varillasDeSeccion las da primero) y el menor en las del medio.
    const barraDe = (p) => { let i = varillas.indexOf(p); return (porBarra.find((g) => (i -= g.n) < 0) ?? porBarra.at(-1)).barra; };
    for (const p of varillas) out.push(varilla(p, diametro(barraDe(p)), S, fs));
    const dibujarTraba = (t, S) => (t.tipo === "estribo" ? estriboDetallado(t.eje, S, {de, db}) : ganchoDetallado(t.eje, S, {de, db}));
    for (const t of trabas) out.push(...dibujarTraba(t, S));
    const cotasS = cotasDeContorno(c.contorno, S, {separacion: hT * 0.16, alto: hT * 0.15}), desdeLlamadas = out.length + cotasS.length;
    out.push(...cotasS);
    // Llamadas en abanico: las varillas de la mitad de arriba a una etiqueta arriba a la derecha
    // y las de abajo a otra abajo; el texto termina dentro de su celda.
    const hL = hT * 0.14, xFinL = r4(x0 + wTipo * 0.97);
    const grupos = [varillas.filter((p) => p.y >= c.y), varillas.filter((p) => p.y < c.y)].filter((g) => g.length);
    const yMin = Math.min(...c.contorno.map((p) => S(p)[1])), yMax = Math.max(...c.contorno.map((p) => S(p)[1]));
    grupos.forEach((g, k) => {
      const etiqueta = porBarra.map((r) => [g.filter((p) => barraDe(p) === r.barra).length, r.barra]).filter(([n]) => n).map(([n, b]) => `${n}Ø${b}`), wL = Math.max(0, ...etiqueta.map((e) => anchoTexto(e, hL))) * HOLGURA_VISOR;
      const yG = k === 0 ? r4(Math.min(y[2] - Math.max(hT * 0.25, hL * (1.5 + 1.3 * (etiqueta.length - 1))), yMax + hT * 0.3)) : r4(Math.max(y[3] + hL * (1.7 + 1.3 * (etiqueta.length - 1)), yMin - hT * 0.42)); // el último renglón, dentro de la celda
      const xIni = r4(xFinL - wL);
      out.push(...llamadaAbanico(g, etiqueta, {S, fs, db, quiebre: [xIni, yG], fin: [xFinL, yG], h: hL}));
    });
    librarCotas(cotasS, [...cotasS, ...out.slice(desdeLlamadas)]);
    // Refuerzo y estribaje.
    const n = alas.length;
    const dims = medidasDeSeccion(c);
    // El resto por piso, solo con 21.4.5 y si el análisis lo justifica (restoPorPiso); en pórticos ya sale del cortante por capacidad y del análisis.
    const porPiso = fijado || estribado ? null : restoPorPiso(cortantes?.[t.tipo], {conPlacas: true, estribo: barraE, barra: [...porBarra].sort((p, q) => diametro(p.barra) - diametro(q.barra))[0].barra});
    const distribucion = estribado ? estribado.distribucion : C.distribucionPorSeccion ? C.distribucionPorSeccion({...c, ...ladosDe(c), alturaLibre}) : C.distribucion;
    const estribaje = textoEstribos(barraE, distribucion, n).replace(/Rto\.@[\d.]+ C\/E/, (x) => porPiso?.texto ?? x);
    const [e1, e2] = estribaje.split(/,\s*(?=Rto)/);
    out.push(...renglones([dims, ref.texto, e2 ? `${e1},` : e1, e2 ?? "", estribado ? `Nudo${niveles > 1 ? " y empalme" : ""} @${textoSeparacion(estribado.nudo)}` : ""], xm, (y[3] + y[4]) / 2, wTipo * 0.9, hT * 0.15, [y[3], y[4]]));
    // Despiece: cada estribo suelto, uno al lado del otro.
    // Los interiores también van sueltos en el despiece: uno por medida distinta.
    const largoDe = (t) => t.eje.reduce((m, p, k) => m + (k || t.tipo === "estribo" ? Math.hypot(p.x - t.eje[(k + t.eje.length - 1) % t.eje.length].x, p.y - t.eje[(k + t.eje.length - 1) % t.eje.length].y) : 0), 0) + (t.tipo === "estribo" ? 4 * de : de);
    const sueltas = trabas.filter((t, k) => trabas.findIndex((o) => o.tipo === t.tipo && Math.abs(largoDe(o) - largoDe(t)) < 0.02) === k).slice(0, 3);
    const ancho1 = wTipo / (n + sueltas.length);
    // Cada pieza con sus cotas y ganchos cabe entera en su franja, sin tocar el borde ni la vecina: se mide ya dibujada,
    // se centra y, si no cabe, se reduce el dibujo y nunca la letra.
    const yb = y[5] + hT * 0.05, yt = y[4] - hT * 0.05;
    const piezaEnFranja = (eje, k, dibujar) => {
      const xs = eje.map((p) => p.x), ys = eje.map((p) => p.y), m = {x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2};
      const w = Math.max(0.1, Math.max(...xs) - Math.min(...xs)), h = Math.max(0.1, Math.max(...ys) - Math.min(...ys));
      const a = x0 + ancho1 * k + hT * 0.03, b = x0 + ancho1 * (k + 1) - hT * 0.03;
      const hacer = (f, cx, cy) => dibujar((p) => [r4(cx + (p.x - m.x) * f), r4(cy + (p.y - m.y) * f)]);
      let f = Math.min(escala * 1.2, (ancho1 * 0.5) / w, ((y[4] - y[5]) * 0.5) / h), caja = null;
      for (let i = 0; i < 40; i++, f *= 0.93) {
        caja = cajaDibujada(hacer(f, 0, 0));
        if (caja.x1 - caja.x0 <= b - a && caja.y1 - caja.y0 <= yt - yb) break;
      }
      return hacer(f, (a + b) / 2 - (caja.x0 + caja.x1) / 2, (yt + yb) / 2 - (caja.y0 + caja.y1) / 2);
    };
    const conCotas = (eje, SE) => cotasDeContorno(eje, SE, {separacion: hT * 0.14, alto: hT * 0.14});
    estribos.forEach((q, j) => out.push(...piezaEnFranja(q, j, (SE) => [...estriboDetallado(ejes[j], SE, {de, db}), ...conCotas(q, SE)])));
    sueltas.forEach((t, j) => {
      let ext = t.eje; if (t.tipo === "estribo") try { ext = desplazarPoligono(t.eje, de / 2); } catch { /* chico */ }
      out.push(...piezaEnFranja(t.eje, n + j, (SE) => [...dibujarTraba(t, SE), ...(t.tipo === "estribo" ? conCotas(ext, SE) : [])]));
    });
    return {tipo: t.tipo, cantidad: t.cantidad, dimensiones: dims, refuerzo: ref.texto, estribos: estribaje, distribucion, estribo: barraE, grupos: porBarra, ...(estribado ? {estribado} : {}), varillas: varillas.length,
      // Lo que lleva cada posición de estribo, para metrar lo dibujado: medida exterior sin ganchos.
      piezas: [...estribos.map((q) => ({tipo: "estribo", largo: r4(q.reduce((m, p, k) => m + Math.hypot(p.x - q[(k + 1) % q.length].x, p.y - q[(k + 1) % q.length].y), 0))})), ...trabas.map((t) => ({tipo: t.tipo, largo: r4(largoDe(t))}))],
      ...(d && d.n > 0 ? {verificado: {ratio: d.ratio, ratioOriginal: d.ratioOriginal, aumentado: ref !== minimo, cumple: d.cumple, minimo: minimo.texto}} : {})};
  });
  return {filas: resumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

// Cuadro de columnetas con el formato del expediente: una columna por código (pa, pb…)
// con la sección, sus medidas (".20", ".13"), varillas de 3/8" con su llamada en cada
// cara ("2Ø3/8\""), estribo de 1/4" con gancho, y el refuerzo y estribaje.
// Las secciones van a 1/25, la escala de todos los cuadros de columnetas del despacho, y el
// encabezado lo dice. Unidades de lámina (1 = 1 m a 1/50).
// El visor dibuja algo más ancho que la estimación de anchoTexto: margen para no encimar.
const HOLGURA_VISOR = 1.15;
const cotaCorta = (v) => v.toFixed(2).replace(/^0(?=\.)/, "");

// disenos: Map(código → diseño E.070 de ese tipo: {barras: {n, barra}, estribo, distribucion}); sin él, el
// criterio del despacho (CRITERIOS.columnetas) como siempre.
export function cuadroColumnetas(columnetas, {alto = 2.9, niveles = 1, disenos = null, tipoCimentacion = null} = {}) {
  const tipos = [];
  for (const c of columnetas) {
    if (!c.codigo) continue;
    const t = tipos.find((x) => x.codigo === c.codigo);
    if (t) t.cantidad++; else tipos.push({codigo: c.codigo, muestra: c, cantidad: 1});
  }
  if (!tipos.length) return null;
  tipos.sort((a, b) => a.codigo.localeCompare(b.codigo));
  const CT = CRITERIOS.columnetas;
  // Formato del despacho (37 cuadros de columnetas de la biblioteca): rótulos de 1.0 y 1.3,
  // filas de título 0.5, códigos 0.4, sección 1.4 y refuerzo 0.6 (en 2.9 de alto), secciones a
  // 1/25 como dice su encabezado y celdas según el largo de la columneta (mínimo 1.6).
  const c0 = 1.0, c1 = 1.3;
  // Con muchas varillas por cara (columnetas largas) la fila de la sección crece lo que piden sus llamadas con la letra
  // mínima impresa, y la del refuerzo, un renglón más si el estribaje no cabe en la celda angosta.
  const filas = [0.5, 0.4, 1.4, 0.6].map((f) => (f * alto) / 2.9);
  const pares = Math.max(...tipos.map((t) => disenos?.get?.(t.codigo)?.barras.n / 2 || varillasPorCaraColumneta(Math.max(t.muestra.b, t.muestra.h), tipoCimentacion)));
  filas[2] = Math.max(filas[2], (pares * 1.7 * LETRA_MINIMA_CUADRO) / 0.86);
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f));
  const hT = alto / 2.9 * 0.3;
  const CT0 = CRITERIOS.columnetas;
  const medidas = tipos.map((t) => ({b: Math.max(t.muestra.b, t.muestra.h), h: Math.min(t.muestra.b, t.muestra.h)}));
  // Cada celda se reparte sin encimar nada: margen | llamadas "2Ø3/8\"" | sección | cota | margen.
  // La letra de cotas y llamadas baja solo si las llamadas apiladas (una por par de varillas)
  // no entran en el alto de la fila.
  const filaSeccion = y[2] - y[3];
  // Refuerzo de cada tipo: el del diseño (E.070 Art. 27) o el del despacho.
  const armadoDe = (t, b) => { const d = disenos?.get?.(t.codigo); return d ? {porCara: Math.max(2, d.barras.n / 2), barra: d.barras.barra, estribo: d.estribo ?? "6mm", distribucion: d.distribucion, diseno: true, norma: d.norma, fc: d.fc} : {porCara: varillasPorCaraColumneta(b, tipoCimentacion), barra: CT0.barra, estribo: CT0.estribo, distribucion: CT0.distribucion, diseno: false}; };
  const armados = tipos.map((t, i) => armadoDe(t, medidas[i].b));
  const maxPares = Math.max(...armados.map((a) => a.porCara));
  const llamadaMax = armados.map((a) => `2Ø${a.barra}`).sort((x, y) => y.length - x.length)[0];
  const fijoDe = (h) => h * 0.8 + anchoTexto(llamadaMax, h) * HOLGURA_VISOR + h * 1.2 + h * 2.6;
  const hc = Math.min(hT * 0.4, (filaSeccion * 0.86) / (maxPares * 1.7));
  const margen = hc * 0.4;
  const anchoLlamada = anchoTexto(llamadaMax, hc) * HOLGURA_VISOR;
  const anchoCota = hc * 2.6;
  const fijo = fijoDe(hc);
  const den = 25, fs = 50 / den;
  const anchos = medidas.map((m) => Math.max(fijo + m.b * fs, 1.6, 2.4 * m.b + 1.1));
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const out = [];
  out.push(pline(L.LAMINA, [[0, 0], [W, 0], [W, H], [0, H]], true));
  out.push(line(L.LAMINA, [0, y[1]], [W, y[1]]), line(L.LAMINA, [c0 + c1, y[2]], [W, y[2]]), line(L.LAMINA, [c0, y[3]], [W, y[3]]));
  out.push(line(L.LAMINA, [c0, y[0]], [c0, 0]), line(L.LAMINA, [c0 + c1, y[1]], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), y[1]], [r4(inicios[i]), 0]));
  // Encabezados ajustados al ancho de su columna (en el visor la letra es más ancha).
  const ajusta = (lineas, x, yc, ancho, hMax, franja) => renglones(lineas, x, yc, ancho / HOLGURA_VISOR, hMax, franja);
  out.push(...ajusta(["ESCALA", `1/${den}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.8, hT * 0.42));
  out.push(text(L.LAMINA, [c0 + (W - c0) / 2, (y[0] + y[1]) / 2], "CUADRO DE COLUMNETAS", Math.min(hT * 0.85, (W - c0) * 0.8 / (anchoTexto("CUADRO DE COLUMNETAS", 1) * HOLGURA_VISOR))));
  out.push(...ajusta(["NIVEL", ...Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`)], c0 / 2, (y[1] + y[3]) / 2, c0 * 0.8, hT * 0.55, [y[1], y[3]]));
  out.push(...ajusta(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) * 0.5 - hT * 0.55, c1 * 0.84, hT * 0.45));
  out.push(text(L.LAMINA, [c0 + c1 / 2, (y[2] + y[3]) / 2 - hT * 0.6], String(CRITERIOS.concreto.columnetas), hT * 0.7));
  out.push(...ajusta(["Refuerzo y", "estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.84, hT * 0.48));
  const resumen = tipos.map((t, i) => {
    const {b, h: hh} = medidas[i];
    const x0 = inicios[i], wTipo = anchos[i], xm = x0 + wTipo / 2;
    out.push(text(L.LAMINA, [xm, (y[1] + y[2]) / 2], t.codigo, Math.min(hT * 0.8, wTipo * 0.5)));
    // Sección a continuación de las llamadas (a su izquierda), centrada en lo que queda.
    const izq = x0 + margen + anchoLlamada + hc * 1.2;
    const cx = izq + (wTipo - margen - anchoCota - (izq - x0) - b * fs) / 2 + (b * fs) / 2;
    const cy = (y[2] + y[3]) / 2 - hc * 0.6;
    const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs);
    const ele = t.muestra.area > 0 && t.muestra.contorno?.length > 4 ? columnetaConForma(t.muestra, armados[i]) : null;
    if (ele) {
      // En L o T: su contorno real, un estribo por ala y una varilla en cada esquina (E.060 7.10.5.3).
      const A = armados[i], SX = (p) => [X(p.x), Y(p.y)], de = diametro(A.estribo), db = diametro(A.barra), hL = hc;
      out.push(pline(L.COLUMNAS, ele.contorno.map(SX), true));
      for (const q of ele.estribos) out.push(...estriboDetallado(q, SX, {de, db}));
      for (const p of ele.varillas) out.push(varilla(p, db, SX, fs));
      out.push(...cotasDeContorno(ele.contorno, SX, {separacion: hc * 1.1, alto: hc}));
      const etiqueta = `${ele.varillas.length}Ø${A.barra}`, izquierda = [...ele.varillas].sort((p, q) => p.x - q.x || q.y - p.y)[0], yTxt = r4(Y(izquierda.y)), xFin = r4(x0 + margen);
      out.push(line(L.COTAS_E, SX(izquierda), [xFin, yTxt]), text(L.COTAS_E, [xFin, r4(yTxt + hL * 0.3)], etiqueta, hL, 0, "izq"));
      const estr = `${ele.estribos.length > 1 ? `${ele.estribos.length} ` : ""}□ ${A.estribo}Ø: ${A.distribucion.split(", Rto")[0]},`;
      out.push(...renglonesDeCelda([A.fc ? `${etiqueta} · f'c=${A.fc}` : etiqueta, estr, `Rto.@${A.distribucion.split("Rto.@")[1] ?? "0.20 C/E"}`], xm, (y[3] + y[4]) / 2, (wTipo * 0.9) / HOLGURA_VISOR, hT * 0.36, [y[3], y[4]]));
      return {codigo: t.codigo, cantidad: t.cantidad, medida: `${hh.toFixed(2)}x${b.toFixed(2)}`, area: t.muestra.area, refuerzo: etiqueta, estribos: textoEstribos(A.estribo, A.distribucion, ele.estribos.length), escala: `1/${den}`,
        diseno: A.norma ?? "sección con alas", barras: ele.varillas.length, barra: A.barra, estribo: A.estribo, distribucion: A.distribucion};
    }
    out.push(pline(L.COLUMNAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
    // Estribo de 1/4" a doble línea con ganchos y varillas de 3/8" al diámetro real, tangentes.
    const A = armados[i];
    const r = CT.recubrimiento, de = diametro(A.estribo), db = diametro(A.barra);
    const e = r + de / 2; // eje del estribo
    const est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
    const SX = (p) => [X(p.x), Y(p.y)];
    out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db})); // cierra arriba a la derecha
    const n = A.porCara;
    const v = r + de + db / 2; // centro de las varillas a la cara
    const xb = (j) => -b / 2 + v + (j * (b - 2 * v)) / Math.max(1, n - 1);
    const caras = [hh / 2 - v, -hh / 2 + v];
    for (let j = 0; j < n; j++) for (const yy of caras) out.push(varilla({x: xb(j), y: yy}, db, SX, fs));
    // Medidas de la sección (".20" arriba, ".13" a la derecha), como el ingeniero.
    out.push(...cota(L.COTAS_E, [X(-b / 2), Y(hh / 2)], [X(b / 2), Y(hh / 2)], hc * 1.1, hc, cotaCorta(b)));
    out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, cotaCorta(hh)));
    // Llamadas como el ingeniero: una "2Ø3/8\"" por cada par de varillas (las dos caras),
    // apiladas a la izquierda con 1.7 alturas de letra entre renglones (no se tocan),
    // centradas en la sección y sin salir de la fila; cada una con su línea hasta su par.
    const llamada = `2Ø${A.barra}`;
    const paso = hc * 1.7;
    const techo = y[2] - hc * 1.6, piso = y[3] + hc * 0.5;
    const arriba = Math.min(techo, Math.max(piso + (n - 1) * paso, cy + ((n - 1) * paso) / 2));
    const xFin = r4(x0 + margen);
    const xe = r4(xFin + anchoLlamada + hc * 0.4);
    for (let j = 0; j < n; j++) {
      const yTxt = r4(arriba - j * paso);
      out.push(line(L.COTAS_E, [X(xb(j)), Y(caras[1])], [xe, yTxt]), line(L.COTAS_E, [xe, yTxt], [xFin, yTxt]));
      out.push(text(L.COTAS_E, [xFin, r4(yTxt + hc * 0.3)], llamada, hc, 0, "izq"));
    }
    const total = 2 * n;
    const refuerzo = `${total}Ø${A.barra}`;
    const estribaje = textoEstribos(A.estribo, A.distribucion);
    // Refuerzo y estribaje: tres renglones que caben en el ancho de la celda.
    const renglon2 = `□ ${A.estribo}Ø: ${A.distribucion.split(", Rto")[0]},`;
    const renglon3 = `Rto.@${A.distribucion.split("Rto.@")[1] ?? "0.20 C/E"}`;
    out.push(...renglonesDeCelda([A.fc ? `${refuerzo} · f'c=${A.fc}` : refuerzo, renglon2, renglon3], xm, (y[3] + y[4]) / 2, (wTipo * 0.9) / HOLGURA_VISOR, hT * 0.36, [y[3], y[4]]));
    return {codigo: t.codigo, cantidad: t.cantidad, medida: `${hh.toFixed(2)}x${b.toFixed(2)}`, refuerzo, estribos: estribaje, escala: `1/${den}`, ...(A.diseno ? {diseno: A.norma ?? "E.070", barras: total, barra: A.barra, estribo: A.estribo, distribucion: A.distribucion} : {})};
  });
  return {filas: resumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

// Sección de una columneta en L o T, centrada en su caja: contorno, ejes de los estribos (uno por ala) y varillas.
function columnetaConForma(c, A) {
  const pts = limpiar(c.contorno), xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2, contorno = pts.map((p) => ({x: p.x - mx, y: p.y - my}));
  const alas = alasDeSeccion(contorno), de = diametro(A.estribo), db = diametro(A.barra), r = CRITERIOS.columnetas.recubrimiento;
  if (alas.length < 2) return null;
  return {contorno, estribos: cierresAlternados(alas.map((a) => ejeDelEstribo(a, r, de))), varillas: varillasDeSeccion(alas, 2 * A.porCara, r + de + db / 2)};
}

const anchoAprox = (s) => [...String(s)].reduce((a, ch) => a + (/[A-Z0-9@]/.test(ch) ? 0.68 : /[ .,:;'"]/.test(ch) ? 0.3 : 0.55), 0) * 0.55;

// Cuadro de vigas como el despacho ("CUADRO DE VIGA (30x40cm)", "(30x60cm)", "VIGA BORDE",
// "VIGA CHATA"): una columna por sección de viga del modelo, con la sección a 1/25, sus varillas
// arriba y abajo, el estribo con ganchos, sus medidas y el refuerzo y estribaje. Armado:
//   peraltadas: el corrido aprendido del despacho (armado.barras Ø armado.barra) y el estribo de vigas;
//   chatas y de borde (peralte < 0.35 m): 4Ø1/2" con estribo de 3/8" 1@0.05, 4@0.10, Rto.@0.20 C/E,
//   como el ingeniero. Es predimensionamiento: el diseño por flexión y cortante lo verifica el ingeniero.
const CHATA = {barras: 4, barra: '1/2"', estribo: '3/8"', distribucion: "1@0.05, 4@0.10, Rto.@0.20 C/E"};
const cm = (v) => Math.round(v * 100);
// diseno: {"0.30x0.60": {corridas, estribo, distribucion, …}} (diseno/viga.js); los bastones van en los pórticos.
// Sección de la viga canal con su contorno leído (diseno/vigaCanal.js) y el acero de sus alas: la barra transversal al
// medio del ala, anclada en el núcleo, y las longitudinales. X, Y: metros desde el centro del núcleo → papel.
function seccionCanal({b, h, canal}, X, Y, fs) {
  const dh = h - canal.nucleo.h, P = (q) => [X(q.x - canal.xNucleo - b / 2), Y(q.y + (q.y > 0.01 ? dh : 0) - h / 2)];
  const out = [pline(L.VIGAS, canal.puntos.map(P), true)];
  const n = canal.puntos.length, largo = (s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  const caras = canal.puntos.map((a, i) => ({a, b: canal.puntos[(i + 1) % n]})).filter((s) => largo(s) > 0.3 && Math.min(Math.abs(s.b.x - s.a.x), Math.abs(s.b.y - s.a.y)) > 0.15 * largo(s));
  if (caras.length !== 2 || !canal.acero) return out;
  // Eje del ala: la línea media de sus dos caras inclinadas, desde el núcleo hasta el canto libre menos el recubrimiento.
  const lejos = (p) => Math.abs(p.x - canal.xNucleo - canal.nucleo.b / 2), [[c0, c1], [d0, d1]] = caras.map((s) => (lejos(s.a) < lejos(s.b) ? [s.a, s.b] : [s.b, s.a]));
  const m0 = {x: (c0.x + d0.x) / 2, y: (c0.y + d0.y) / 2}, m1 = {x: (c1.x + d1.x) / 2, y: (c1.y + d1.y) / 2}, l = Math.hypot(m1.x - m0.x, m1.y - m0.y);
  const en = (t) => ({x: m0.x + (m1.x - m0.x) * t, y: m0.y + (m1.y - m0.y) * t}), fin = 1 - 0.04 / l;
  out.push(line(L.ACERO_LONG, P(en(-0.2)), P(en(fin))));
  const total = canal.acero.longitudinal.n, labio = canal.puntos.filter((p) => p.y > canal.alto - 0.01), q = Math.max(2, labio.length >= 2 ? Math.ceil(total / 2) : total), sube = canal.ala.e * 0.12;
  // Labio: su barra vertical, anclada en el núcleo, y el resto de las longitudinales.
  if (labio.length >= 2 && total > q) {
    const x = labio.reduce((s, p) => s + p.x, 0) / labio.length, y0 = canal.nucleo.h, y1 = canal.alto - 0.04;
    out.push(line(L.ACERO_LONG, P({x, y: y0 - 0.15}), P({x, y: y1})));
    for (let i = 0; i < total - q; i++) out.push(varilla({x: x + sube, y: y1 - 0.02 - ((y1 - y0 - 0.06) * i) / Math.max(1, total - q - 1)}, diametro(canal.acero.longitudinal.barra), P, fs));
  }
  for (let i = 0; i < q; i++) { const p = en(0.15 + ((fin - 0.2) * i) / (q - 1)); out.push(varilla({x: p.x - ((m1.y - m0.y) / l) * sube, y: p.y + ((m1.x - m0.x) / l) * sube}, diametro(canal.acero.longitudinal.barra), P, fs)); }
  return out;
}

export function cuadroVigas(vigas, {niveles = 1, armado = {barras: 6, barra: '5/8"'}, diseno = null} = {}) {
  const tipos = [];
  for (const v of vigas ?? []) {
    if (!(v?.b > 0 && v?.h > 0)) continue;
    const b = Math.round(v.b * 100) / 100, h = Math.round(v.h * 100) / 100; // la del modelo, no al módulo de 5 cm: es la que cuenta el metrado
    // Una secundaria con la misma medida que una viga de eje lleva otro acero: va en su propia columna.
    const clase = v.secundaria || /CUMBRERA/i.test(v.tipo ?? "") ? claseSecundaria(v) : v.canal ? "CANAL" : "EJE";
    let t = tipos.find((x) => x.clase === clase && Math.abs(x.b - b) < 1e-6 && Math.abs(x.h - h) < 1e-6);
    if (!t) tipos.push(t = {b, h, clase, codigos: new Set(), cantidad: 0, secundaria: v.secundaria ?? null, canal: v.canal ?? null, pendiente: v.pendiente ?? null});
    t.cantidad++;
    if (v.tipo) t.codigos.add(String(v.tipo));
  }
  if (!tipos.length) return null;
  tipos.sort((p, q) => q.h - p.h || q.b - p.b);
  const V = CRITERIOS.vigas;
  const deEje = (t) => t.clase === "EJE" || t.clase === "CANAL"; // la canal es una viga de eje: su núcleo lleva ese diseño
  const altoTotal = (t) => t.h + (t.canal ? t.canal.alto - t.canal.nucleo.h : 0);
  const disenada = (t) => (deEje(t) ? diseno?.[`${t.b.toFixed(2)}x${t.h.toFixed(2)}`] : null);
  // Secundarias (chatas, volado, cumbrera): el acero de su clase y sección, ya uniforme en todas las plantas
  // (diseno/viga.js: uniformarSecundarias), con el de arriba y el de abajo por separado, como lo cuenta el metrado.
  const secundaria = (t) => (t.secundaria?.sup && t.secundaria?.inf ? t.secundaria : null);
  const armadoDe = (t) => (!disenada(t) && secundaria(t) ? (({sup, inf, estribo, distribucion}) => ({barras: sup.n + inf.n, barra: sup.As >= inf.As ? sup.barra : inf.barra, sup, inf, estribo, distribucion}))(secundaria(t)) : disenada(t) ? {barras: 2 * disenada(t).corridas.n, barra: disenada(t).corridas.barra, estribo: disenada(t).estribo, distribucion: disenada(t).distribucion} : t.h < 0.35 ? CHATA : {barras: Math.max(4, armado.barras ?? 6), barra: armado.barra ?? '5/8"', estribo: V.estribo, distribucion: V.distribucion});
  const den = 25, fs = 50 / den;
  // Filas: título, nombre de la sección, sección (alto según la viga más peraltada), refuerzo.
  const hMax = Math.max(...tipos.map(altoTotal));
  const filas = [0.5, 0.55, Math.max(1.4, hMax * fs + 0.7), tipos.some((t) => t.canal?.acero) ? 1.05 : 0.75];
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f));
  const hT = 0.3, hc = 0.09;
  const c0 = 1.0, c1 = 1.3;
  const anchoLlamada = anchoTexto(`3Ø${armado.barra ?? '5/8"'}`, hc) * HOLGURA_VISOR;
  const anchos = tipos.map((t) => Math.max(1.9, 0.12 + anchoLlamada + 0.15 + (t.canal?.ancho ?? t.b) * fs + hc * 4));
  const W = c0 + c1 + anchos.reduce((s, w) => s + w, 0);
  const inicios = anchos.map((_, i) => c0 + c1 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const out = [];
  out.push(pline(L.LAMINA, [[0, 0], [W, 0], [W, H], [0, H]], true));
  out.push(line(L.LAMINA, [0, y[1]], [W, y[1]]), line(L.LAMINA, [c0 + c1, y[2]], [W, y[2]]), line(L.LAMINA, [c0, y[3]], [W, y[3]]));
  out.push(line(L.LAMINA, [c0, y[0]], [c0, 0]), line(L.LAMINA, [c0 + c1, y[1]], [c0 + c1, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), y[1]], [r4(inicios[i]), 0]));
  const ajusta = (lineas, x, yc, ancho, hm, franja) => renglones(lineas, x, yc, ancho / HOLGURA_VISOR, hm, franja);
  out.push(...ajusta(["ESCALA", `1/${den}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.8, hT * 0.42));
  out.push(text(L.LAMINA, [c0 + (W - c0) / 2, (y[0] + y[1]) / 2], "CUADRO DE VIGAS", Math.min(hT * 0.85, (W - c0) * 0.8 / (anchoTexto("CUADRO DE VIGAS", 1) * HOLGURA_VISOR))));
  out.push(...ajusta(["NIVEL", ...Array.from({length: Math.max(1, niveles)}, (_, i) => `${i + 1}° Piso`)], c0 / 2, (y[1] + y[3]) / 2, c0 * 0.8, hT * 0.55, [y[1], y[3]]));
  out.push(...ajusta(["CONCRETO", "f'c (kg/cm²)"], c0 + c1 / 2, y[1] - (y[1] - y[2]) * 0.5, c1 * 0.84, hT * 0.45));
  out.push(text(L.LAMINA, [c0 + c1 / 2, (y[2] + y[3]) / 2], String(CRITERIOS.concreto.vigas), hT * 0.7));
  out.push(...ajusta(["Refuerzo y", "estribaje"], c0 + c1 / 2, (y[3] + y[4]) / 2, c1 * 0.84, hT * 0.48));
  const filasResumen = tipos.map((t, i) => {
    const A = armadoDe(t);
    const x0 = inicios[i], w = anchos[i], xm = x0 + w / 2;
    const nombre = t.clase === "CUMBRERA" ? "VIGA CUMBRERA" : t.clase === "VOLADO" ? "VIGA EN VOLADO" : t.canal ? `VIGA CANAL${t.pendiente ? " (PENDIENTE)" : ""}` : t.h < 0.35 ? (t.codigos.has("VCH") ? "VIGA CHATA" : "VIGA BORDE") : "VIGA";
    const codigos = [...t.codigos].filter((c) => !/^V(IGA)?$|CUMBRERA/i.test(c)).slice(0, 3).join(", ");
    out.push(...ajusta([`${nombre} (${cm(t.b)}x${cm(t.h)}cm)`, ...(codigos ? [codigos] : [])], xm, (y[1] + y[2]) / 2, w * 0.92, hT * 0.4));
    // Sección: a la derecha de las llamadas, centrada en lo que queda de la celda.
    const izq = x0 + 0.12 + anchoLlamada + 0.15;
    // La canal se centra entera: su núcleo queda corrido hacia un lado y hacia abajo.
    const corrido = t.canal ? {x: t.canal.xNucleo + t.b / 2 - t.canal.ancho / 2, y: (t.h - altoTotal(t)) / 2} : {x: 0, y: 0};
    const cx = izq + (x0 + w - hc * 3 - izq) / 2 + corrido.x * fs, cy = (y[2] + y[3]) / 2 + corrido.y * fs;
    const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs);
    const b = t.b, hh = t.h;
    if (t.canal) out.push(...seccionCanal(t, X, Y, fs));
    else out.push(pline(L.VIGAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
    const r = V.recubrimiento, de = diametro(A.estribo), db = diametro(A.barra);
    const e = r + de / 2;
    const est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
    const SX = (p) => [X(p.x), Y(p.y)];
    out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db}));
    const porCara = Math.max(2, Math.ceil(A.barras / 2));
    const caras = [A.sup ?? {n: porCara, barra: A.barra}, A.inf ?? {n: porCara, barra: A.barra}].map(({n, barra}, k) => { const dv = diametro(barra), v = r + de + dv / 2; return {n, barra, dv, y: (k ? -1 : 1) * (hh / 2 - v), x: (j) => -b / 2 + v + (j * (b - 2 * v)) / Math.max(1, n - 1)}; });
    for (const c of caras) for (let j = 0; j < c.n; j++) out.push(varilla({x: c.x(j), y: c.y}, c.dv, SX, fs));
    if (t.canal) {
      const xi = -b / 2 - t.canal.xNucleo, xd = xi + t.canal.ancho, alto = altoTotal(t) - hh / 2;
      out.push(...cota(L.COTAS_E, [X(xi), Y(alto)], [X(xd), Y(alto)], hc * 1.1, hc, cotaCorta(t.canal.ancho)));
      out.push(...cota(L.COTAS_E, [X(xd), Y(alto)], [X(xd), Y(-hh / 2)], hc * 1.1, hc, cotaCorta(altoTotal(t))));
    } else {
      out.push(...cota(L.COTAS_E, [X(-b / 2), Y(hh / 2)], [X(b / 2), Y(hh / 2)], hc * 1.1, hc, cotaCorta(b)));
      out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, cotaCorta(hh)));
    }
    // Llamadas a la izquierda: arriba y abajo, cada una con su línea a la primera varilla de su cara.
    const conBastones = deEje(t) && (vigas ?? []).some((q) => q.armado && Math.abs(q.b - t.b) < 0.01 && Math.abs(q.h - t.h) < 0.01 && [q.armado.sup.izq, q.armado.sup.der, q.armado.inf.med, q.armado.inf.izq, q.armado.inf.der].some((x) => x.n > 0));
    const xFin = r4(x0 + 0.12), xe = r4(xFin + anchoLlamada + hc * 0.3);
    for (const [k, c] of caras.entries()) {
      const yTxt = r4(Y(c.y) + (k === 0 ? hc * 0.9 : -hc * 0.9));
      out.push(line(L.COTAS_E, [X(c.x(0)), Y(c.y)], [xe, yTxt]), line(L.COTAS_E, [xe, yTxt], [xFin, yTxt]));
      out.push(text(L.COTAS_E, [xFin, r4(yTxt + hc * 0.3)], `${c.n}Ø${c.barra}`, hc, 0, "izq"));
    }
    const [cs, ci] = caras;
    const refuerzo = cs.barra === ci.barra && cs.n === ci.n ? `${cs.n * 2}Ø${cs.barra}${conBastones ? " + bastones" : ""}` : `${cs.n}Ø${cs.barra} sup. + ${ci.n}Ø${ci.barra} inf.`;
    const [inicio, resto] = A.distribucion.split(", Rto");
    const alas = t.canal?.acero ? [`ALA: Ø${t.canal.acero.transversal.barra}@${t.canal.acero.transversal.sep.toFixed(2)}`, `+ ${t.canal.acero.longitudinal.n}Ø${t.canal.acero.longitudinal.barra} long.`] : [];
    out.push(...renglones([refuerzo, `□ ${A.estribo}Ø: ${inicio},`, `Rto${resto ?? ".@0.20 C/E"}`, ...alas], xm, (y[3] + y[4]) / 2, (w * 0.9) / HOLGURA_VISOR, hT * 0.36));
    return {seccion: `${cm(t.b)}x${cm(t.h)}`, clase: t.clase, cantidad: t.cantidad, codigos: [...t.codigos], refuerzo, sup: {n: cs.n, barra: cs.barra}, inf: {n: ci.n, barra: ci.barra}, estribo: A.estribo, distribucion: A.distribucion, estribos: textoEstribos(A.estribo, A.distribucion), escala: `1/${den}`};
  });
  return {filas: filasResumen, contenido: {primitivas: out, marco: {x0: 0, y0: 0, x1: r4(W), y1: r4(H)}, h: hT, notas: []}};
}

// Cortes de vigas (observación del ingeniero, 08/12): por cada sección de viga con bastones, el
// CORTE 1-1 en el apoyo (corridas + bastones superiores) y el CORTE 2-2 al centro de la luz (corridas
// + bastones inferiores), con las barras del despiece (diseno/viga.js) de su tramo más armado. Sección a
// 1/25 (metros, como los demás cortes). Las marcas 1-1 y 2-2 van en los pórticos.
// Cortes de vigas numerados como el ingeniero: cada corte es lo que se ve del acero en ese punto. En el
// apoyo (corridas + bastones de arriba) no se ve lo mismo que al centro (corridas + bastones de abajo):
// el tramo lleva «1 · 2 · 1»; si el acero no cambia a lo largo, un solo corte y «1 · 1 · 1». El número es
// global (mismo acero, mismo número en todos los pórticos). Devuelve {tipos, porSeccion: Map "bxh" →
// {apoyo, centro}} para que el pórtico ponga las marcas con el número de su corte.
export function numeracionCortes(vigas, {diseno = null, maximo = 4} = {}) {
  const grupos = new Map();
  for (const q of vigas ?? []) {
    if (!(q?.b > 0 && q?.h > 0) || !q.armado?.corridas) continue;
    const k = `${q.b.toFixed(2)}x${q.h.toFixed(2)}${q.canal ? " canal" : ""}`; // la canal lleva su propio corte, con su ala
    (grupos.get(k) ?? grupos.set(k, []).get(k)).push(q);
  }
  const suma = (gs) => gs.filter((g) => g.n > 0);
  const tipos = [];
  for (const [k, qs] of grupos) {
    const arm = qs.map((q) => q.armado);
    const corr = arm[0].corridas;
    const apoyo = arm.map((a) => [a.sup?.izq, a.sup?.der].filter(Boolean).sort((p, r) => (r.n ?? 0) - (p.n ?? 0))[0]).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const apoyoInf = arm.map((a) => [a.inf?.izq, a.inf?.der].filter(Boolean).sort((p, r) => (r.n ?? 0) - (p.n ?? 0))[0]).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const centro = arm.map((a) => a.inf?.med).filter(Boolean).sort((p, r) => (r.As ?? 0) - (p.As ?? 0))[0];
    const bast = (g) => (g?.n > 0 && g.largo !== 0 ? g : null);
    const sup1 = suma([corr, bast(apoyo)].filter(Boolean)), inf1 = suma([corr, bast(apoyoInf)].filter(Boolean));
    const sup2 = suma([corr]), inf2 = suma([corr, bast(centro)].filter(Boolean));
    const d = diseno?.[k.replace(" canal", "")];
    const igual = !bast(apoyo) && !bast(centro) && !bast(apoyoInf);
    tipos.push({k, b: qs[0].b, h: qs[0].h, canal: qs[0].canal ?? null, pendiente: qs.find((q) => q.pendiente)?.pendiente ?? null, codigos: [...new Set(qs.map((q) => q.tipo).filter(Boolean))].slice(0, 3), igual, partes: igual ? [["TODO EL TRAMO", sup1, inf1]] : [["APOYO", sup1, inf1], ["CENTRO DE LUZ", sup2, inf2]],
      estribo: d?.estribo ?? CRITERIOS.vigas.estribo, distribucion: d?.distribucion ?? CRITERIOS.vigas.distribucion});
  }
  tipos.sort((p, q) => q.h - p.h || q.b - p.b);
  const dibujados = tipos.slice(0, maximo), porSeccion = new Map();
  let n = 0;
  for (const t of dibujados) {
    t.cortes = t.partes.map(([donde, sup, inf]) => { n++; return [`${n}-${n}`, donde, sup, inf, String(n)]; });
    porSeccion.set(t.k, {apoyo: t.cortes[0][4], centro: t.cortes.at(-1)[4]});
    const sola = t.k.replace(" canal", "");
    if (t.canal && !tipos.some((q) => q.k === sola)) porSeccion.set(sola, porSeccion.get(t.k));
  }
  return {tipos: dibujados, porSeccion};
}

export function cortesVigas(vigas, {diseno = null} = {}) {
  const {tipos} = numeracionCortes(vigas, {diseno});
  if (!tipos.length) return null;
  const fs = 1, hc = 0.05, out = [], filas = [];
  const texto = (g) => g.map((x) => `${x.n}Ø${x.barra}`).join(" + ");
  let x = 0;
  for (const t of tipos.slice(0, 4)) {
    // Una sección de un solo corte lleva el título de la viga en un solo ancho: más ancho para que entre.
    // La canal va con su contorno completo: se centra entera y el título sube sobre el labio.
    const sube = t.canal ? t.canal.alto - t.canal.nucleo.h : 0, corre = t.canal ? t.canal.xNucleo + t.b / 2 - t.canal.ancho / 2 : 0;
    const w = Math.max(t.cortes.length === 1 ? 1.3 : 0.85, (t.canal?.ancho ?? t.b) + 0.6), r = CRITERIOS.vigas.recubrimiento, de = diametro(t.estribo);
    for (const [i, [nombre, donde, sup, inf]] of t.cortes.entries()) {
      const cx = x + w / 2 + i * w + corre, cy = t.h / 2 + 0.58;
      const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs), SX = (p) => [X(p.x), Y(p.y)];
      const b = t.b, hh = t.h;
      if (t.canal) out.push(...seccionCanal(t, X, Y, fs));
      else out.push(pline(L.VIGAS, [[X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], [X(b / 2), Y(hh / 2)], [X(-b / 2), Y(hh / 2)]], true));
      const e = r + de / 2, est = [{x: -b / 2 + e, y: -hh / 2 + e}, {x: b / 2 - e, y: -hh / 2 + e}, {x: b / 2 - e, y: hh / 2 - e}, {x: -b / 2 + e, y: hh / 2 - e}];
      const dbMax = Math.max(...[...sup, ...inf].map((g) => diametro(g.barra)));
      out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db: dbMax}));
      // Barras de cada cara: las corridas en las esquinas y los bastones entre ellas; si no entran en
      // una capa (separación libre ≥ 2.5 cm, E.060 7.6.1), la segunda capa a 2.5 cm.
      const cara = (grupo, signo) => {
        const lista = grupo.flatMap((g) => Array.from({length: g.n}, () => diametro(g.barra)));
        const orden = [...lista.slice(0, 2), ...lista.slice(2)];
        const libre = b - 2 * (r + de);
        const porCapa = Math.max(2, Math.floor((libre + 0.025) / (Math.max(...orden) + 0.025) + 1e-9));
        orden.forEach((db, j) => {
          const capa = Math.floor(j / porCapa), enCapa = Math.min(porCapa, orden.length - capa * porCapa), k = j % porCapa;
          const v = r + de + db / 2 + capa * (db + 0.025);
          const xx = enCapa === 1 ? 0 : -b / 2 + r + de + db / 2 + (k * (libre - db)) / (enCapa - 1);
          out.push(varilla({x: xx, y: signo * (hh / 2 - v)}, db, SX, fs));
        });
      };
      cara(sup, 1); cara(inf, -1);
      out.push(...cota(L.COTAS_E, [X(-b / 2), Y(-hh / 2)], [X(b / 2), Y(-hh / 2)], -hc * 1.1, hc, b.toFixed(2).replace(/^0/, "")));
      out.push(...cota(L.COTAS_E, [X(b / 2), Y(hh / 2)], [X(b / 2), Y(-hh / 2)], hc * 1.1, hc, hh.toFixed(2).replace(/^0/, "")));
      // En la canal, el rótulo de arriba va sobre el labio; el fondo de la canal queda libre.
      out.push(text(L.COTAS_E, [cx - corre, Y(hh / 2 + sube) + hc * 1.2], texto(sup), hc));
      if (sube) out.push(...cota(L.COTAS_E, [X(-b / 2 - t.canal.xNucleo), Y(hh / 2 + sube)], [X(-b / 2 - t.canal.xNucleo), Y(-hh / 2)], -hc * 1.1, hc, (hh + sube).toFixed(2).replace(/^0/, "")));
      out.push(text(L.COTAS_E, [cx, Y(-hh / 2) - hc * 3.4], texto(inf), hc));
      out.push(text(L.LAMINA, [cx, 0.2], `CORTE ${nombre}`, hc * 1.6), text(L.LAMINA, [cx, 0.09], donde, hc * 0.9));
    }
    const xm = x + (t.cortes.length * w) / 2;
    if (t.canal?.acero) out.push(text(L.COTAS_E, [xm, t.h + sube + 1.09], `ALA: Ø${t.canal.acero.transversal.barra}@${t.canal.acero.transversal.sep.toFixed(2)} + ${t.canal.acero.longitudinal.n}Ø${t.canal.acero.longitudinal.barra} long.${t.pendiente ? " - PENDIENTE: REACCIÓN DE LA CUBIERTA" : ""}`, hc * 0.9));
    out.push(text(L.LAMINA, [xm, t.h + sube + 0.96], `${t.canal ? "VIGA CANAL" : "VIGA"} ${Math.round(t.b * 100)}x${Math.round(t.h * 100)} cm${t.codigos.length ? ` (${t.codigos.join(", ")})` : ""}`, hc * 1.4));
    out.push(text(L.COTAS_E, [xm, t.h + sube + 0.83], `□ ${t.estribo}Ø: ${t.distribucion}`, hc));
    filas.push({seccion: `${Math.round(t.b * 100)}x${Math.round(t.h * 100)}`, cortes: t.cortes.map(([n, , s, i]) => `${n}: sup ${texto(s)}, inf ${texto(i)}`), aceros: t.cortes.map(([, , s, i]) => ({sup: s.map(({n, barra}) => ({n, barra})), inf: i.map(({n, barra}) => ({n, barra}))}))});
    x += t.cortes.length * w + 0.15;
  }
  const H = Math.max(...tipos.slice(0, 4).map((t) => t.h + (t.canal ? t.canal.alto - t.canal.nucleo.h + 0.14 : 0))) + 1.06;
  return {filas, contenido: {titulo: "CORTES DE VIGAS", primitivas: out, marco: {x0: -0.1, y0: 0, x1: r4(x), y1: r4(H)}}};
}
