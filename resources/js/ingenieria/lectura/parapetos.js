// Parapetos de la azotea (y muros de la caseta) por su geometría: dos líneas paralelas separadas el espesor de un
// muro de soga (0.13 a 0.20 m, con o sin tarrajeo). La capa no sirve: en ILO 3 están en la de vidrios («A-GLAZ») y en ILO 7 y 8 en la «0».
// Si la arquitectura no dibuja sus columnetas se proponen como las puso el ingeniero: en cada esquina y repartidas
// (planillas de ILO: una cada 2.4 m en el módulo 7 y cada 3.4 m en el 3).
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";

const AJENAS = /eje|indicador|cota|nivel|proy|junta|texto|agua|desag|mobiliar|baranda|escalera|corte/i;
const r4 = (v) => Math.round(v * 10000) / 10000;

/** @returns {{tramos: {a, b, d, largo, espesor}[], propuestas: {x, y, b, h, contorno}[]}} en metros de la vista */
export function parapetosDeAzotea(items, {caja, k = 1, ejes = [], columnas = [], columnetas = []}) {
  const eje = ejes.map((e) => ({x: e.q.x - e.p.x, y: e.q.y - e.p.y})).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y))[0] ?? {x: 1, y: 0};
  const l0 = Math.hypot(eje.x, eje.y) || 1, u = {x: eje.x / l0, y: eje.y / l0}, v = {x: -u.y, y: u.x};
  const S = (p) => p.x * u.x + p.y * u.y, T = (p) => p.x * v.x + p.y * v.y, P = (s, t) => ({x: r4(u.x * s + v.x * t), y: r4(u.y * s + v.y * t)});
  // Largo que ocupa el edificio, para no tomar los ejes ni las líneas de corte (que lo cruzan de lado a lado).
  const ref = [...columnas, ...columnetas], holgura = 3; // las dos: en la azotea puede haber solo las columnas de la caseta
  const lim = ref.length >= 3 ? {s0: Math.min(...ref.map(S)) - holgura, s1: Math.max(...ref.map(S)) + holgura, t0: Math.min(...ref.map(T)) - holgura, t1: Math.max(...ref.map(T)) + holgura} : null;
  const lineas = {s: [], t: []}; // s: corren en u (constante t); t: corren en v
  for (const it of items) {
    if (!it.puntos || AJENAS.test(it.capa ?? "")) continue;
    for (let i = 0; i + 1 < it.puntos.length; i++) {
      const [p, q] = [it.puntos[i], it.puntos[i + 1]];
      if (Math.min(p.x, q.x) < caja.x0 || Math.max(p.x, q.x) > caja.x1 || Math.min(p.y, q.y) < caja.y0 || Math.max(p.y, q.y) > caja.y1) continue;
      const a = {x: p.x / k, y: p.y / k}, b = {x: q.x / k, y: q.y / k}, ds = S(b) - S(a), dt = T(b) - T(a), largo = Math.hypot(ds, dt);
      if (largo < 0.3) continue;
      const enS = Math.abs(dt) < 0.01 * largo, enT = Math.abs(ds) < 0.01 * largo;
      if (!enS && !enT) continue;
      const [f, g] = enS ? [S, T] : [T, S], w = {i0: Math.min(f(a), f(b)), i1: Math.max(f(a), f(b)), c: (g(a) + g(b)) / 2};
      if (lim && (w.i0 < lim[enS ? "s0" : "t0"] || w.i1 > lim[enS ? "s1" : "t1"] || w.c < lim[enS ? "t0" : "s0"] || w.c > lim[enS ? "t1" : "s1"])) continue;
      lineas[enS ? "s" : "t"].push(w);
    }
  }
  const tramos = [];
  for (const dir of ["s", "t"]) {
    // Líneas de una misma recta, unidas (las corta cada columneta).
    const rectas = [];
    for (const w of lineas[dir].sort((a, b) => a.c - b.c)) {
      const r = rectas.find((x) => Math.abs(x.c - w.c) < 0.012);
      if (r) r.tr.push([w.i0, w.i1]); else rectas.push({c: w.c, tr: [[w.i0, w.i1]]});
    }
    for (const r of rectas) { r.tr.sort((a, b) => a[0] - b[0]); r.tr = r.tr.reduce((s, x) => { const z = s.at(-1); if (z && x[0] - z[1] < 0.35) z[1] = Math.max(z[1], x[1]); else s.push([...x]); return s; }, []); }
    const pares = [];
    for (let i = 0; i < rectas.length; i++) for (let j = i + 1; j < rectas.length; j++) {
      const e = Math.abs(rectas[j].c - rectas[i].c);
      if (e < 0.125 || e > 0.2) continue;
      for (const [a0, a1] of rectas[i].tr) for (const [b0, b1] of rectas[j].tr) {
        const s0 = Math.max(a0, b0), s1 = Math.min(a1, b1);
        if (s1 - s0 >= 0.9) pares.push({s0, s1, c: (rectas[i].c + rectas[j].c) / 2, e});
      }
    }
    // Un muro con tarrajeo da varios pares: queda el más largo de cada sitio.
    pares.sort((a, b) => (b.s1 - b.s0) - (a.s1 - a.s0));
    const mios = [];
    for (const p of pares) if (!mios.some((q) => Math.abs(q.c - p.c) < 0.25 && Math.min(q.s1, p.s1) - Math.max(q.s0, p.s0) > 0.1)) mios.push(p);
    for (const p of mios) {
      const [a, b] = dir === "s" ? [P(p.s0, p.c), P(p.s1, p.c)] : [P(p.c, p.s0), P(p.c, p.s1)];
      tramos.push({a, b, d: dir === "s" ? {...u} : {...v}, largo: r4(p.s1 - p.s0), espesor: r4(p.e)});
    }
  }
  return {tramos, propuestas: columnetas.length >= 4 ? [] : proponer(tramos, columnas)};
}

// Una en cada esquina y repartidas a no más de la separación del criterio, fuera de las columnas y sin repetir.
function proponer(tramos, columnas) {
  const {separacion, largo, espesor} = CRITERIOS.parapeto, lista = [];
  for (const t of tramos) {
    const n = Math.max(1, Math.ceil((t.largo - largo) / separacion)), m = {x: -t.d.y, y: t.d.x};
    for (let i = 0; i <= n; i++) {
      const s = largo / 2 + ((t.largo - largo) * i) / n, x = t.a.x + t.d.x * s, y = t.a.y + t.d.y * s;
      if (lista.some((o) => Math.hypot(o.x - x, o.y - y) < 0.6) || columnas.some((c) => Math.abs(c.x - x) < c.b / 2 + 0.1 && Math.abs(c.y - y) < c.h / 2 + 0.1)) continue;
      const q = (a, b) => ({x: r4(x + t.d.x * a + m.x * b), y: r4(y + t.d.y * a + m.y * b)}), L = largo / 2, E = espesor / 2;
      const horizontal = Math.abs(t.d.x) >= Math.abs(t.d.y);
      lista.push({x: r4(x), y: r4(y), b: horizontal ? largo : espesor, h: horizontal ? espesor : largo, contorno: [q(-L, -E), q(L, -E), q(L, E), q(-L, E)], propuesta: true});
    }
  }
  return lista;
}
