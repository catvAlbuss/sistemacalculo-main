// Coherencia de vigas entre láminas, cortes y metrado (observaciones de ingenieros revisores, 29/12):
// «el pórtico dibuja 30x53 y el corte dice 30x40», «dice .80 y mide .53», «hay aceros que no son los calculados».
// Mide lo DIBUJADO en el pórtico (sus primitivas, no lo que el código cree haber dibujado) contra el modelo del que
// salen la planta, los cortes y el metrado. Devuelve {tramos, diferencias: [{codigo, eje, nivel, tramo, dice, mide, texto}]}.

import {L} from "../cad/primitives.js";
import {posicionesEstribos} from "../criterios/criteriosEstructurales.js";
import {claseSecundaria} from "../diseno/viga.js";

const TOL = 0.011; // 1 cm: lo que se lee en una cota de dos decimales
const f2 = (v) => v.toFixed(2);

// Profundidades (arriba, abajo) de un polígono cerrado cortado por la vertical x.
function corteVertical(points, x) {
  const ys = [];
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
    if ((ax <= x && bx > x) || (bx <= x && ax > x)) ys.push(ay + ((x - ax) / (bx - ax)) * (by - ay));
  }
  return ys.length >= 2 ? {arriba: Math.max(...ys), abajo: Math.min(...ys)} : null;
}
const alturaEn = (p, x) => {
  const q = p.points ?? [p.a, p.b];
  for (let i = 1; i < q.length; i++) {
    const [a, b] = q[i - 1][0] <= q[i][0] ? [q[i - 1], q[i]] : [q[i], q[i - 1]];
    if (b[0] - a[0] > 1e-6 && a[0] <= x && b[0] >= x) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return null;
};

// porticos: [{eje, columnas (en el orden dibujado), portico}]; vigaDe(eje, nivel, A, B) → viga del modelo o null;
// sinViga(eje, nivel, A, B) → true si ahí no va viga; cuadro y cortes: filas con {seccion: "30x40"}.
export function verificarVigas({porticos = [], vigaDe, sinViga = () => false, cuadro = [], cortes = [], vigas = []} = {}) {
  const diferencias = [];
  let tramos = 0;
  for (const {eje, portico} of porticos) {
    const g = portico.geometria, prims = portico.contenido.primitivas, orden = portico.apoyos ?? [];
    const cuerpos = prims.filter((p) => p.type === "pline" && p.closed && p.layer === L.VIGAS && p.points?.length >= 4);
    const aceros = prims.filter((p) => p.layer === L.ACERO_LONG && (p.type === "line" || (p.type === "pline" && p.points?.length > 1)));
    const rotulos = prims.filter((p) => p.type === "text" && p.layer === L.VIGAS).map((p) => ({p, m: /\((\d+\.\d+)x(\d+\.\d+)\)/.exec(p.value)})).filter((q) => q.m)
      .map(({p, m}) => ({x: p.at[0], y: p.at[1], b: Number(m[1]), h: Number(m[2])}));
    const nT = Math.max(0, g.pisos.length - 1);
    // La leyenda («V-101 0.30x0.60» con su acero corrido): tiene que ser de una viga de ESTE pórtico.
    const leyenda = prims.filter((p) => p.type === "text" && p.layer === L.VIGAS).map((p) => /^V[A-Z]*-?\d*\s+(\d+\.\d+)x(\d+\.\d+)$/.exec(p.value)).find(Boolean);
    const acero = prims.map((p) => (p.type === "text" ? /^(\d+)Ø([^:]+): \d+ sup\. \+ \d+ inf\. corridos/.exec(p.value) : null)).find(Boolean);
    const propias = [];
    for (let nivel = 0; nivel <= nT; nivel++) {
      const hechos = [];
      for (let i = 0; i < g.ejes.length - 1; i++) {
        const a = g.ejes[i].s1, b = g.ejes[i + 1].s0, A = orden[i], B = orden[i + 1];
        if (b - a < 0.3 || !A || !B || sinViga(eje, nivel, A, B)) continue;
        const x = a + (b - a) * 0.37, tope = nivel < nT ? g.pisos[nivel + 1] : null;
        // La viga del nivel: en un entrepiso, la que arranca en su piso; en el techo, la más alta que cruza la vertical.
        const candidatas = cuerpos.map((p) => ({cuerpo: p, ...corteVertical(p.points, x)})).filter((c) => c.arriba !== undefined && (tope === null ? c.arriba > g.pisos[nT] + 0.8 : Math.abs(c.arriba - tope) < 0.02));
        const c = candidatas.sort((p, q) => (q.arriba - q.abajo) - (p.arriba - p.abajo))[0];
        const v = vigaDe(eje, nivel, A, B), donde = {eje, nivel, tramo: `${g.ejes[i].nombre}-${g.ejes[i + 1].nombre}`};
        const lugar = `Eje ${eje}, tramo ${donde.tramo}, ${nivel < nT ? `piso ${nivel + 1}` : "techo"}`;
        if (!c) { if (v) diferencias.push({codigo: "sinDibujo", ...donde, dice: `${f2(v.b)}x${f2(v.h)}`, mide: null, texto: `${lugar}: la viga ${f2(v.b)}x${f2(v.h)} está en la planta y en el metrado, pero el pórtico no la dibuja.`}); continue; }
        if (!v) { diferencias.push({codigo: "sinModelo", ...donde, dice: null, mide: c.arriba - c.abajo, texto: `${lugar}: el pórtico dibuja una viga que no está en la planta ni en el metrado.`}); continue; }
        tramos++;
        propias.push(v);
        const mide = c.arriba - c.abajo, cuerpo = c.cuerpo;
        if (Math.abs(mide - v.h) > TOL) diferencias.push({codigo: "peralte", ...donde, dice: v.h, mide, texto: `${lugar}: el modelo y el metrado llevan ${f2(v.b)}x${f2(v.h)}, pero el pórtico la dibuja con peralte ${f2(mide)}.`});
        const propio = rotulos.find((r) => r.x > a - 0.05 && r.x < b + 0.05 && r.y < c.abajo + 0.25 && r.y > c.abajo - 1.6);
        hechos.push({v, propio, donde, lugar});
        if (propio && (Math.abs(propio.h - v.h) > TOL || Math.abs(propio.b - v.b) > TOL)) diferencias.push({codigo: "rotulo", ...donde, dice: `${f2(propio.b)}x${f2(propio.h)}`, mide: `${f2(v.b)}x${f2(v.h)}`, texto: `${lugar}: el rótulo dice ${f2(propio.b)}x${f2(propio.h)} y la viga es ${f2(v.b)}x${f2(v.h)}.`});
        // Barras en esa vertical: dos corridas y, además, solo las del despiece que pasan por ahí.
        const ys = aceros.map((p) => alturaEn(p, x)).filter((y) => y !== null && y < c.arriba + 0.01 && y > c.abajo - 0.01);
        const deAhi = (portico.despiece?.barras ?? []).filter((q) => q.nivel === nivel && q.desde <= x && q.hasta >= x);
        if (ys.length !== 2 + deAhi.length) diferencias.push({codigo: "barras", ...donde, dice: 2 + deAhi.length, mide: ys.length, texto: `${lugar}: la elevación dibuja ${ys.length} barras y el despiece tiene ${2 + deAhi.length}.`});
        // Largo y estribos del vano: los mismos que cuenta el metrado.
        if (v.largo > 0 && Math.abs(v.largo - (b - a)) > 0.05) diferencias.push({codigo: "largo", ...donde, dice: v.largo, mide: b - a, texto: `${lugar}: el metrado cuenta ${f2(v.largo)} m de viga y el pórtico dibuja ${f2(b - a)} m entre columnas.`});
        if (v.armado?.distribucion) {
          // ±1: la luz redondeada puede dejar el último estribo a un lado u otro.
          const debe = posicionesEstribos(v.armado.distribucion, b - a).length;
          const hay = prims.filter((p) => p.type === "line" && p.layer === L.ESTRIBOS && Math.abs(p.a[0] - p.b[0]) < 1e-4 && p.a[0] > a - 1e-3 && p.a[0] < b + 1e-3).filter((p) => { const k = corteVertical(cuerpo.points, p.a[0]); return k && Math.max(p.a[1], p.b[1]) < k.arriba + 0.01 && Math.min(p.a[1], p.b[1]) > k.abajo - 0.01; }).length;
          if (Math.abs(hay - debe) > 1) diferencias.push({codigo: "estribos", ...donde, dice: debe, mide: hay, texto: `${lugar}: la elevación dibuja ${hay} estribos y «${v.armado.distribucion}» da ${debe}.`});
        }
        for (const q of (portico.despiece?.barras ?? []).filter((q) => q.nivel === nivel && q.tipo === "bastón del tramo" && q.desde >= a - 0.01 && q.hasta <= b + 0.01)) {
          const m = v.armado?.inf?.med;
          if (!m || m.n !== q.n || m.barra !== q.barra) diferencias.push({codigo: "baston", ...donde, dice: `${q.n}Ø${q.barra}`, mide: m ? `${m.n}Ø${m.barra}` : null, texto: `${lugar}: el pórtico rotula ${q.n}Ø${q.barra} abajo y el diseño da ${m ? `${m.n}Ø${m.barra}` : "ninguno"}.`});
        }
      }
      // Un tramo sin rótulo se lee con el del tramo vecino rotulado: si su sección es otra, hay que decirlo.
      const conRotulo = hechos.filter((q) => q.propio);
      for (const q of hechos) if (!q.propio && conRotulo.length && !conRotulo.some((r) => Math.abs(r.propio.h - q.v.h) < TOL && Math.abs(r.propio.b - q.v.b) < TOL)) {
        diferencias.push({codigo: "sinRotulo", ...q.donde, dice: null, mide: `${f2(q.v.b)}x${f2(q.v.h)}`, texto: `${q.lugar}: la viga es ${f2(q.v.b)}x${f2(q.v.h)} y el pórtico no lo rotula.`});
      }
    }
    if (leyenda && propias.length) {
      const b = Number(leyenda[1]), h = Number(leyenda[2]), iguales = propias.filter((v) => Math.abs(v.b - b) < TOL && Math.abs(v.h - h) < TOL), con = iguales.filter((v) => v.armado?.corridas);
      const corr = (v) => `${2 * v.armado.corridas.n}Ø${v.armado.corridas.barra}`, dice = acero && `${acero[1]}Ø${acero[2]}`;
      if (!iguales.length) diferencias.push({codigo: "leyenda", eje, dice: `${f2(b)}x${f2(h)}`, mide: null, texto: `Eje ${eje}: la leyenda del pórtico dice ${f2(b)}x${f2(h)} y ninguna de sus vigas tiene esa sección.`});
      else if (acero && con.length && !con.some((v) => corr(v) === dice)) diferencias.push({codigo: "leyenda", eje, dice, mide: corr(con[0]), texto: `Eje ${eje}: la leyenda del pórtico dice ${dice} corridos y el diseño de la viga ${f2(b)}x${f2(h)} da ${corr(con[0])}.`});
    }
  }
  // Cada sección del modelo, con su nombre exacto en el cuadro de vigas; las diseñadas, además, en los cortes.
  const cm = (v) => Math.round(v * 100), clave = (v) => `${cm(v.b)}x${cm(v.h)}`;
  const deEje = vigas.filter((v) => v.b > 0 && v.h > 0);
  const falta = (codigo, lista, filas, donde) => {
    for (const k of new Set(lista.map(clave))) if (!filas.some((f) => f.seccion === k)) diferencias.push({codigo, dice: null, mide: k, texto: `La viga ${k} está en la planta y en el metrado, pero no en ${donde}.`});
    for (const f of filas) if (!lista.some((v) => clave(v) === f.seccion)) diferencias.push({codigo, dice: f.seccion, mide: null, texto: `En ${donde} hay una viga ${f.seccion} que no está en la planta.`});
  };
  if (deEje.length) {
    falta("cuadro", deEje, cuadro, "el cuadro de vigas");
    falta("cortes", deEje.filter((v) => v.armado?.corridas), cortes, "los cortes de vigas");
  }
  const juego = (q) => (q?.n > 0 ? `${q.n}Ø${q.barra}` : "nada");
  const ya = new Set();
  const una = (x) => { if (!ya.has(x.texto)) { ya.add(x.texto); diferencias.push(x); } };
  // Secundarias (cumbrera, chatas, volado, borde): su columna del cuadro lleva el acero que cuenta el metrado.
  for (const v of deEje.filter((q) => q.secundaria?.sup && q.secundaria?.inf)) {
    const clase = claseSecundaria(v), f = cuadro.find((q) => q.clase === clase && q.seccion === clave(v)), z = v.secundaria, quien = `La viga ${v.tipo} ${clave(v)}`;
    if (!cuadro.some((q) => q.clase)) break; // cuadro sin clases: no hay con qué comparar
    if (!f) { una({codigo: "secundaria", dice: null, mide: clave(v), texto: `${quien} no tiene su propia columna en el cuadro de vigas.`}); continue; }
    for (const [cara, a, b] of [["arriba", f.sup, z.sup], ["abajo", f.inf, z.inf]]) if (juego(a) !== juego(b)) una({codigo: "secundaria", dice: juego(a), mide: juego(b), texto: `${quien}: el cuadro dice ${juego(a)} ${cara} y el metrado cuenta ${juego(b)}.`});
    if (f.estribo !== z.estribo || f.distribucion !== z.distribucion) una({codigo: "secundaria", dice: `${f.estribo} ${f.distribucion}`, mide: `${z.estribo} ${z.distribucion}`, texto: `${quien}: los estribos del cuadro no son los que cuenta el metrado.`});
  }
  // Viga canal: con su forma en el cuadro, no como un rectángulo.
  for (const v of deEje.filter((q) => q.canal)) if (!cuadro.some((f) => f.clase === "CANAL" && f.seccion === clave(v))) una({codigo: "canal", dice: null, mide: clave(v), texto: `La viga canal ${clave(v)} no está en el cuadro con su forma.`});
  // Cumbrera de los pórticos: con la sección de la planta, o la de la viga del eje si cae sobre él.
  for (const {eje, portico} of porticos) {
    const c = portico.geometria?.vigaCumbrera;
    if (c && deEje.length && !deEje.some((v) => clave(v) === clave(c))) una({codigo: "cumbrera", eje, dice: clave(c), mide: null, texto: `Eje ${eje}: el pórtico dibuja la cumbrera ${clave(c)} y ninguna viga de la planta tiene esa sección.`});
  }
  // Acero de los cortes contra el del metrado: las corridas de cada tramo y el bastón más fuerte de cada cara.
  for (const f of cortes.filter((q) => q.aceros)) {
    const vs = deEje.filter((v) => v.armado?.corridas && clave(v) === f.seccion);
    for (const v of vs) if (!f.aceros.every((a) => [a.sup, a.inf].every((c) => c.some((q) => juego(q) === juego(v.armado.corridas))))) una({codigo: "acero", eje: v.eje, dice: f.aceros.map((a) => a.inf.map(juego).join(" + ")).join(" / "), mide: juego(v.armado.corridas), texto: `Viga ${f.seccion}, eje ${v.eje}: el metrado cuenta ${juego(v.armado.corridas)} corridos por cara y el corte no los muestra.`});
    for (const cara of ["sup", "inf"]) {
      const bs = vs.flatMap((v) => Object.values(v.armado[cara] ?? {})).filter((q) => q?.n > 0), hay = f.aceros.flatMap((a) => a[cara].map(juego));
      const mayor = Math.max(0, ...bs.map((q) => q.As ?? 0));
      if (bs.length && !bs.filter((q) => (q.As ?? 0) >= mayor - 1e-6).some((q) => hay.includes(juego(q)))) una({codigo: "acero", dice: hay.join(" / "), mide: juego(bs.find((q) => (q.As ?? 0) >= mayor - 1e-6)), texto: `Viga ${f.seccion}: el bastón ${cara === "sup" ? "superior" : "inferior"} más fuerte del metrado (${juego(bs.find((q) => (q.As ?? 0) >= mayor - 1e-6))}) no está en los cortes.`});
    }
  }
  return {tramos, diferencias};
}
