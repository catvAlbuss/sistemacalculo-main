// Plano de cubierta de un techo sin losa (nave, tribuna, módulo de cobertura liviana): lo que la planta de
// aligerado ya resolvió (ejes, columnas, vigas y cotas) con las correas y la cumbrera, o con la zona que salva
// la estructura metálica. Los ingenieros del despacho lo entregan en sus módulos de cubierta (VINCHOS 7, 12 y 13).
// Las correas son las mismas que mide metrado.js (02.04.01): su número por faldón sale del mismo faldón y separación.
import {L, line, pline, text} from "../cad/primitives.js";
import {anchoArial} from "./rotulo.js";

// Lo propio de una losa, que aquí no hay.
const DE_LOSA = new Set([L.VIGUETAS, L.ALIGERADO, L.TEXTO_LOSA, L.MALLA, L.ACERO_LONG]);
const r4 = (v) => Math.round(v * 10000) / 10000;
const puntos = (p) => p.points ?? (p.a ? [p.a, p.b] : p.at ? [p.at] : p.c ? [p.c] : []);

// ¿La primitiva corre toda junto a la recta del eje? (las vigas de concreto que no van en un eje metálico).
const juntoAlEje = (p, eje, ancho) => {
  const dx = eje.q.x - eje.p.x, dy = eje.q.y - eje.p.y, l = Math.hypot(dx, dy) || 1, ps = puntos(p);
  return ps.length > 0 && ps.every(([x, y]) => Math.abs((x - eje.p.x) * dy - (y - eje.p.y) * dx) / l < ancho);
};

/**
 * base: contenido del aligerado (planoAligerado); columnas: las de la planta; ejes: lectura.ejes.
 * metalicos: nombres de los ejes que salva la estructura metálica. cumbrera: {a, d|b}; pendiente: m/m.
 * correas: {separacion, menosEdificio}; alero en metros; cobertura: descripción de la plancha.
 */
export function planoCubierta({base, columnas = [], ejes = [], metalicos = [], liviana = false, cumbrera = null, pendiente = 0, correas = null, alero = 0, cobertura = ""}) {
  const pts = columnas.flatMap((c) => c.contorno ?? []);
  if (!base?.primitivas?.length || pts.length < 3) return null;
  const sinViga = ejes.filter((e) => metalicos.includes(e.nombre));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), caja = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  // La flecha de las viguetas va en la capa del marco: la que cae dentro de la planta es de la losa.
  const flecha = (p) => p.layer === L.LAMINA && p.type === "line" && puntos(p).every(([x, y]) => x > caja[0] && x < caja[2] && y > caja[1] && y < caja[3]);
  const prim = base.primitivas.filter((p) => !DE_LOSA.has(p.layer) && p.type !== "hatch" && !flecha(p) && !(liviana && p.layer === L.VIGAS)
    && !(p.layer === L.VIGAS && sinViga.some((e) => juntoAlEje(p, e, p.type === "text" ? 0.7 : 0.45))));
  const h = base.h ?? 0.25;
  // Dirección de la cumbrera o, sin ella, el lado largo de la planta.
  const eje0 = [...ejes].filter((e) => !e.inclinado).sort((a, b) => Math.hypot(b.q.x - b.p.x, b.q.y - b.p.y) - Math.hypot(a.q.x - a.p.x, a.q.y - a.p.y))[0];
  const dir = cumbrera?.d ?? (cumbrera?.b ? {x: cumbrera.b.x - cumbrera.a.x, y: cumbrera.b.y - cumbrera.a.y} : eje0 ? {x: eje0.q.x - eje0.p.x, y: eje0.q.y - eje0.p.y} : {x: 1, y: 0});
  const ld = Math.hypot(dir.x, dir.y) || 1, d = {x: dir.x / ld, y: dir.y / ld}, n = {x: -d.y, y: d.x};
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const s = pts.map((p) => pr(p, d)), t = pts.map((p) => pr(p, n)), s0 = Math.min(...s), s1 = Math.max(...s), t0 = Math.min(...t), t1 = Math.max(...t);
  const en = (a, b) => [r4(d.x * a + n.x * b), r4(d.y * a + n.y * b)];
  let giro = (Math.atan2(d.y, d.x) * 180) / Math.PI;
  if (giro > 90.5) giro -= 180; else if (giro <= -89.5) giro += 180;
  const notas = [];
  // Rótulo en un sitio sin otros textos ni líneas de viga: se prueba a lo largo y a lo ancho de la planta.
  const ocupados = prim.filter((p) => p.type === "text" || p.layer === L.VIGAS || p.layer === L.COLUMNAS).flatMap((p) => puntos(p).map(([x, y]) => ({s: x * d.x + y * d.y, t: x * n.x + y * n.y, m: p.type === "text" ? p.h * 2 : 0.1})));
  const rotulo = (renglones, pedido, ta, tb) => {
    // Entra entre las vigas de los extremos: en una planta chica la letra baja, nunca cruza la viga.
    const cabe = Math.min((0.85 * (s1 - s0) - 0.6) / Math.max(...renglones.map((r) => anchoArial(r, 1))), (0.8 * Math.abs(tb - ta)) / (renglones.length * 1.7));
    const alto = Math.max(h * 0.3, Math.min(pedido, cabe));
    const w = Math.max(...renglones.map((r) => anchoArial(r, alto))), hh = renglones.length * alto * 1.7;
    let mejor = null;
    for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) {
      const c = {s: s0 + ((s1 - s0) * i) / 12, t: ta + ((tb - ta) * j) / 8};
      const choca = ocupados.filter((o) => Math.abs(o.s - c.s) < w / 2 + o.m && Math.abs(o.t - c.t) < hh / 2 + o.m).length;
      const costo = choca * 100 + Math.abs(i - 6) + Math.abs(j - 4);
      if (!mejor || costo < mejor.costo) mejor = {costo, c, w, hh};
    }
    ocupados.push({...mejor.c, m: Math.max(mejor.hh, 0.3)});
    prim.push(text(L.TEXTO, en(mejor.c.s, mejor.c.t), renglones.join("\\P"), alto, Math.round(giro * 10) / 10));
    return mejor;
  };
  // Una línea a lo largo de la cumbrera se interrumpe en los rótulos que cruza: un texto tachado no se lee.
  const linea = (capa, a, b, v) => {
    const cortes = prim.filter((p) => p.type === "text").map((p) => {
      const partes = String(p.value).split("\\P"), w = Math.max(...partes.map((r) => anchoArial(r, p.h))) / 2, hh = partes.length * p.h * 0.85;
      const g = ((p.rot ?? 0) * Math.PI) / 180, co = Math.abs(Math.cos(g) * d.x + Math.sin(g) * d.y), si = Math.sqrt(Math.max(0, 1 - co * co));
      const o = {s: p.at[0] * d.x + p.at[1] * d.y, t: p.at[0] * n.x + p.at[1] * n.y};
      return Math.abs(o.t - v) < w * si + hh * co ? [o.s - (w * co + hh * si) - 0.05, o.s + (w * co + hh * si) + 0.05] : null;
    }).filter(Boolean).sort((x, y) => x[0] - y[0]);
    let desde = a;
    for (const [x, y] of cortes) { if (y <= desde || x >= b) continue; if (x > desde) prim.push(line(capa, en(desde, v), en(x, v))); desde = Math.max(desde, y); }
    if (desde < b) prim.push(line(capa, en(desde, v), en(b, v)));
  };
  const area = (s1 - s0) * (t1 - t0);
  const conCorreas = (liviana || !metalicos.length) && cumbrera && correas?.separacion > 0;
  if (!conCorreas) {
    prim.push(pline(L.COBERTURA, [en(s0, t0), en(s1, t0), en(s1, t1), en(s0, t1)], true));
    prim.push(line(L.COBERTURA, en(s0, t0), en(s1, t1)), line(L.COBERTURA, en(s0, t1), en(s1, t0)));
    rotulo([metalicos.length && !liviana ? "CUBIERTA METÁLICA" : "CUBIERTA LIVIANA", `ÁREA EN PLANTA = ${area.toFixed(2)} m²`, ...(cumbrera && pendiente > 0 ? [`TECHO A DOS AGUAS: PTE=${(pendiente * 100).toFixed(0)}%`] : []), "ESTRUCTURA Y ANCLAJES: POR DISEÑAR"], h * 0.8, t0, t1);
    notas.push("La estructura metálica de la cubierta no está diseñada: el plano ubica sus apoyos.");
  } else {
    const tc = pr(cumbrera.a, n), sesgo = tc > t0 + 0.3 && tc < t1 - 0.3 ? tc : (t0 + t1) / 2, k = Math.sqrt(1 + pendiente ** 2);
    // Mismo faldón y mismo número que la planilla: medio ancho más alero, inclinado.
    const porFaldon = Math.ceil((((t1 - t0) / 2 + alero) * k) / correas.separacion) + 1, m = (correas.menosEdificio ?? 0) / 2;
    const faldones = [[sesgo, t0 - alero], [sesgo, t1 + alero]];
    for (const [a, b] of faldones) {
      const f = b > a ? 1 : -1, c = s0 + (s1 - s0) * 0.12, g = h * 0.5, p0 = a + (b - a) * 0.3, p1 = a + (b - a) * 0.7;
      prim.push(line(L.TEXTO, en(c, p0), en(c, p1)), line(L.TEXTO, en(c, p1), en(c - g / 2, p1 - f * g)), line(L.TEXTO, en(c, p1), en(c + g / 2, p1 - f * g)));
      rotulo([`${porFaldon} CORREAS @${((((t1 - t0) / 2 + alero) * k) / (porFaldon - 1)).toFixed(2)} m`, `PTE=${(pendiente * 100).toFixed(0)}%`], h * 0.6, Math.min(a, b), Math.max(a, b));
    }
    linea(L.VIGAS, s0, s1, sesgo);
    for (const [a, b] of faldones) {
      for (let i = 0; i < porFaldon; i++) {
        const v = a + ((b - a) * (i + (i ? 0 : 0.12))) / (porFaldon - 1);
        linea(L.COBERTURA, s0 + m, s1 - m, v);
      }
    }
    if (cobertura) notas.push(`${cobertura}.`);
  }
  return {...base, titulo: "PLANO DE CUBIERTA", primitivas: prim, notas, areaPlanta: r4(area)};
}

// Columna de un eje retirado en el pórtico que lo cruza: termina en la losa del último piso que sí llega a ese eje.
// tramos: [[s0, s1]] de esas columnas; tope: cota donde terminan. La viga de más arriba acaba en la última columna que sigue.
const DE_COLUMNA = new Set([L.COLUMNAS, L.ESTRIBOS, L.ACERO_LONG]);
export function terminarColumnas(p, tramos, tope) {
  const c = p.contenido;
  if (!tramos.length || !c?.primitivas) return p;
  const r = 0.03, baja = ([x, y]) => [x, Math.min(y, tope)];
  const es = p.geometria?.ejes ?? [], quita = (e) => tramos.some(([a]) => Math.abs(a - e.s0) < 1e-6), siguen = es.filter((e) => !quita(e));
  const x0 = es.length && siguen.length ? (quita(es[0]) ? siguen[0].s0 : -Infinity) : -Infinity, x1 = es.length && siguen.length ? (quita(es.at(-1)) ? siguen.at(-1).s1 : Infinity) : Infinity;
  const fin0 = (es[0]?.s0 ?? 0) - 0.1, fin1 = (es.at(-1)?.s1 ?? 0) + 0.1, sobra = (x) => (x < x0 - 1e-6 && x >= fin0) || (x > x1 + 1e-6 && x <= fin1);
  const acorta = ([x, y]) => [Math.min(x1, Math.max(x0, x)), y];
  const prim = c.primitivas.flatMap((q) => {
    const ps = puntos(q);
    // Lo que queda sobre el último nivel de la columna retirada, a su lado: la viga y su acero se acortan; lo demás sobra.
    if (ps.length && q.layer !== L.EJES && ps.every(([, y]) => y > tope + 0.3) && ps.some(([x]) => sobra(x))) {
      if (ps.every(([x]) => sobra(x))) return [];
      if (q.points) return [{...q, points: q.points.map(acorta)}];
      if (q.a) return [{...q, a: acorta(q.a), b: acorta(q.b)}];
    }
    if (!ps.length || !(DE_COLUMNA.has(q.layer) || q.type === "hatch") || !tramos.some(([a, b]) => ps.every(([x]) => x >= a - r && x <= b + r))) return [q];
    if (ps.every(([, y]) => y >= tope - 1e-6)) return [];
    return [q.points ? {...q, points: q.points.map(baja)} : q.a ? {...q, a: baja(q.a), b: baja(q.b)} : q];
  });
  return {...p, contenido: {...c, primitivas: prim}};
}

// Pórtico de un eje cuya cubierta es metálica: columnas, muros y cimentación, sin la viga de concreto que ese eje no
// lleva. El ingeniero lo dibuja (VINCHOS 7: ejes D, F e Y); sin él, esas columnas no tenían elevación.
const DE_VIGA = new Set([L.VIGAS, L.ALIGERADO, L.ACERO_LONG, L.ESTRIBOS, L.COBERTURA, L.LETRAS]);
export function porticoMetalico(p) {
  const g = p.geometria, c = p.contenido;
  if (!g?.ejes?.length || !c?.primitivas) return p;
  const x0 = g.ejes[0].s0, x1 = g.ejes.at(-1).s1, h = c.h ?? 0.2, anchoCol = Math.max(...g.ejes.map((e) => e.s1 - e.s0));
  // La viga inclinada baja, en la cara de fuera de la columna, lo que cae el faldón en ese ancho.
  const base = g.techo - g.viga.h - 0.35 - (g.pendiente ?? 0) * anchoCol, cols = g.ejes.map((e) => [e.s0 - 0.03, e.s1 + 0.03]);
  const deColumna = (ps) => cols.some(([a, b]) => ps.every(([x, y]) => x >= a && x <= b && y <= g.techo + 0.05));
  const entreColumnas = (ps) => ps.every(([x]) => x > g.ejes[0].s1 - 0.6 && x < g.ejes.at(-1).s0 + 0.6);
  const prim = c.primitivas.filter((q) => {
    const ps = puntos(q);
    if (!ps.length || !ps.every(([, y]) => y > base)) return true;
    if (q.layer === L.CORTE || q.layer === L.CODIGOS || q.layer === L.COTAS_E) return !entreColumnas(ps);
    return !(DE_VIGA.has(q.layer) && !((q.layer === L.ACERO_LONG || q.layer === L.ESTRIBOS) && deColumna(ps)));
  });
  // Perfil de la cubierta (sin su estructura): de cabeza a cabeza de columna y, a dos aguas, por la cumbrera.
  const perfil = g.cumbrera > g.techo && g.xCumbrera !== null ? [[x0, g.techo], [g.xCumbrera, g.cumbrera], [x1, g.techo]] : [[x0, g.techo], [x1, g.techo]];
  prim.push(pline(L.COBERTURA, perfil.map((q) => q.map(r4))), text(L.TEXTO, [r4((x0 + x1) / 2), r4(g.techo + h)], "CUBIERTA METÁLICA: ESTRUCTURA Y ANCLAJE POR DISEÑAR", r4(h * 0.7)));
  return {...p, contenido: {...c, primitivas: prim}};
}
