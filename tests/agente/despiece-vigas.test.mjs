// Despiece de las vigas de pórtico: largos de bastones (E.060 12.10–12.12), anclaje con gancho (12.5,
// 21.7.2.3) y empalmes por traslape del corrido (12.15, 21.5.2.3), y su dibujo en la elevación.
import test from 'node:test';
import assert from 'node:assert/strict';
import {anclajeConGancho, corteNegativo, demandaGravedad, disenarVigas, largosBastones, longitudDesarrollo, longitudTraslape, LARGO_VARILLA, peralteEfectivo} from '../../resources/js/ingenieria/diseno/viga.js';
import {EMPALMES_DESPACHO, DESARROLLO_DESPACHO} from '../../resources/js/ingenieria/laminas/detallesTipicos.js';
import {planoPortico} from '../../resources/js/ingenieria/planos/porticoPlano.js';
import {cajaTexto, separarTextos} from '../../resources/js/ingenieria/laminas/separarTextos.js';
import {L as CAPAS} from '../../resources/js/ingenieria/cad/primitives.js';
import {conMateriales, materialesDelProyecto} from '../../resources/js/ingenieria/criterios/materiales.js';

test('con f\'c 210 y fy 4200 los largos nunca bajan del cuadro del despacho ni de la E.060', () => {
  for (const e of EMPALMES_DESPACHO) {
    for (const superior of [false, true]) {
      const t = longitudTraslape(e.barra, {superior});
      assert.ok(t.largo >= (superior ? e.sup : e.inf) - 1e-9 && t.largo >= t.norma - 1e-9, `traslape ${superior ? 'superior' : 'inferior'} ${e.barra}`);
    }
    assert.ok(anclajeConGancho(e.barra).gancho >= e.gancho / 100 - 1e-9, `gancho ${e.barra}`);
    const a = anclajeConGancho(e.barra);
    assert.ok(a.ldg >= (e.anclaje ?? 0) - 1e-9 && a.ldg >= a.ldgNorma - 1e-9, `ldg ${e.barra}`);
  }
  // 5/8" inferior: el cuadro da 0.50 y la clase B (12.15.1, 1.3 ℓd) 0.75: manda la norma.
  assert.equal(longitudTraslape('5/8"', {superior: false}).largo, 0.75);
  // Ld nunca por debajo del cuadro de desarrollo (ni de la norma).
  for (const d of DESARROLLO_DESPACHO) assert.ok(longitudDesarrollo(d.barra, {superior: true}) >= d.sup - 1e-9);
  // 5/8" sin anclaje en el cuadro: ℓdg = 0.24 fy db/√f'c (12.5.2) = 0.35 m; 12 db = 0.19 < pata del cuadro 0.30.
  assert.deepEqual([anclajeConGancho('5/8"').ldg, anclajeConGancho('5/8"').gancho], [0.35, 0.3]);
});

test('fuera de las condiciones del cuadro (f\'c menor o fy mayor) manda la fórmula de la E.060', () => {
  // Clase B = 1.3 ℓd (12.15.1); ℓd de la Tabla 12.1 con 2.6 √f'c en barras de 3/4" y menores.
  const t = longitudTraslape('5/8"', {fc: 175, fy: 4200});
  assert.equal(t.fuente, 'E.060 12.15.1 clase B');
  assert.ok(t.largo > 0.75 && t.largo === t.norma);
  assert.ok(longitudDesarrollo('5/8"', {fc: 175}) > longitudDesarrollo('5/8"', {fc: 210}));
  // fy del proyecto (CRITERIOS.acero.fy) por defecto.
  const fy5200 = conMateriales(materialesDelProyecto({fy: 5200}), () => longitudDesarrollo('5/8"'));
  assert.ok(fy5200 > longitudDesarrollo('5/8"'), 'con fy mayor, ℓd mayor');
});

test('punto donde el negativo baja a un valor: parábola con las caras empotradas', () => {
  // Mi = Md = wℓ²/12 (W = wℓ²/2 = 6 Mi): inflexión a 0.211 ℓ.
  assert.ok(Math.abs(corteNegativo(1, 1, 6, 0) - 0.2113) < 1e-3);
  assert.equal(corteNegativo(1, 1, 6, 2), 0, 'las corridas ya bastan en la cara');
  assert.equal(corteNegativo(10, 10, 6, 0), null, 'negativo en todo el tramo');
});

// Viga continua de 4 tramos (5.2, 3.4, 6.0, 4.5) con gravedad. Con bastones (soloCorridas: false): así se
// prueba el despiece de bastones, que sigue para las vigas cuyo acero no entra solo en corridas.
function vigaContinua(luces = [5.2, 3.4, 6.0, 4.5], {soloCorridas = false} = {}) {
  const tr = luces.map((l) => ({luz: l, libre: l - 0.25, wcm: 2.6, wcv: 1.0}));
  const dem = demandaGravedad(tr);
  for (let i = 1; i < dem.length; i++) { const M = Math.max(dem[i - 1].neg[2], dem[i].neg[0]); dem[i - 1].neg[2] = M; dem[i].neg[0] = M; }
  return {tr, r: disenarVigas(tr.map((t, i) => ({...t, b: 0.25, h: 0.5, demanda: dem[i]})), {soloCorridas})};
}

// Criterio del despacho (especialista, 09/12/2026): «bastones no van, solamente aceros largos».
test("solo corridas: las corridas cubren el mayor momento de la sección y no quedan bastones", () => {
  const {r} = vigaContinua(undefined, {soloCorridas: true});
  const {r: conBastones} = vigaContinua();
  for (const a of r.tramos) {
    for (const q of [a.sup.izq, a.sup.der, a.inf.izq, a.inf.med, a.inf.der]) assert.equal(q.n, 0, "sin bastones");
    assert.ok(a.cumple, a.avisos.join("; "));
  }
  const As = (c) => c.n * ({"5/8\"": 1.99, "3/4\"": 2.84, "1\"": 5.1}[c.barra] ?? 0);
  const mayor = Math.max(...conBastones.tramos.flatMap((a) => [a.sup.izq.As, a.sup.der.As, a.inf.izq.As, a.inf.med.As, a.inf.der.As]));
  assert.ok(As(r.tramos[0].corridas) >= mayor - 0.05, `corridas ${As(r.tramos[0].corridas)} cm² cubren ${mayor} cm²`);
});

test('cada bastón lleva su largo desde la cara y la regla de la norma que lo fija', () => {
  const {tr, r} = vigaContinua();
  let bastones = 0;
  r.tramos.forEach((a, i) => {
    const ln = tr[i].libre;
    for (const [cara, q] of [['sup', a.sup.izq], ['sup', a.sup.der], ['inf', a.inf.izq], ['inf', a.inf.der]]) {
      if (!q.n) { assert.equal(q.largo, 0); continue; }
      bastones++;
      assert.match(q.regla, /^E\.060 12\./);
      assert.ok(q.largo <= Math.round(ln * 50) / 100 + 1e-9, 'no pasa de la mitad de la luz');
      assert.ok(q.largo >= longitudDesarrollo(q.barra, {superior: cara === 'sup'}) - 1e-9 || q.largo === Math.round(ln * 50) / 100, 'al menos ℓd desde la cara (12.2)');
      assert.ok(Math.abs(q.largo * 20 - Math.round(q.largo * 20)) < 1e-6 || q.largo === Math.round(ln * 50) / 100, 'múltiplo de 5 cm');
    }
    if (a.inf.med.n) { bastones++; assert.ok(a.inf.med.largo <= ln && a.inf.med.largo >= 2 * longitudDesarrollo(a.inf.med.barra) - 1e-9); }
  });
  assert.ok(bastones >= 4, 'la viga de prueba pide bastones');
  // Tramo de 6 m: el bastón superior pasa el punto de inflexión más d (12.12.3), entre ℓn/5 y ℓn/2.
  const t = r.tramos[2];
  assert.ok(t.sup.izq.largo > tr[2].libre / 5 && t.sup.izq.largo <= tr[2].libre / 2);
  // Tramo corto entre dos largos (3.4 m): el negativo no se anula y el bastón cruza el tramo.
  assert.equal(r.tramos[1].sup.izq.largo, Math.round(tr[1].libre * 50) / 100);
});

test('largosBastones: sin bastones no hay largos', () => {
  const corr = {n: 3, barra: '5/8"'}, nada = {n: 0, barra: '5/8"', As: 5.97};
  const L = largosBastones({ln: 4, h: 0.5, b: 0.25, wcm: 2, wcv: 1, demanda: {neg: [5, 0, 5], pos: [0, 4, 0]}, corr, sup: {izq: nada, der: nada}, inf: {izq: nada, med: nada, der: nada}});
  assert.deepEqual([L.sup.izq.largo, L.sup.der.largo, L.inf.med.largo], [0, 0, 0]);
});

const col = (x, i, ancho = 0.25) => ({contorno: [{x: x - ancho / 2, y: -0.125}, {x: x + ancho / 2, y: -0.125}, {x: x + ancho / 2, y: 0.125}, {x: x - ancho / 2, y: 0.125}], nodo: {x, y: 0}, x, y: 0, eje: `1/${String.fromCharCode(65 + i)}`, tipo: 'C1', forma: 'rectangular'});
function porticoDe(luces, {niveles = 2, ancho = 0.25, dosAguas = false, columnetas = []} = {}) {
  const {r} = vigaContinua(luces);
  const xs = luces.reduce((a, l) => [...a, a.at(-1) + l], [0]);
  const columnas = xs.map((x, i) => col(x, i, ancho));
  const armados = (nivel, A, B) => { const i = columnas.indexOf(A); return columnas.indexOf(B) === i + 1 ? r.tramos[i] : null; };
  // A dos aguas: cumbrera a la mitad del pórtico y pendiente del 51 % (como un techo de la costa).
  const techo = dosAguas ? {cumbrera: {a: {x: xs.at(-1) / 2, y: -5}, d: {x: 0, y: 1}}, pendiente: 0.51} : {};
  return {r, xs, p: planoPortico({eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: xs.at(-1) + 1, y: 0}}, columnas, altura: 3 * niveles, entrepisos: niveles > 1 ? [3] : [], viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1.5, peralte: 0.6}, armados, columnetas: columnetas.map((x, i) => col(x, i + 10, 0.25)), ...techo})};
}

// Segmentos de las líneas del dibujo (sin los ejes) y el rectángulo girado de un texto.
const segmentos = (prims) => prims.filter((q) => q.layer !== CAPAS.EJES).flatMap((q) => {
  if (q.type === 'line') return [[q.a, q.b]];
  if (q.type !== 'pline') return [];
  const pts = q.closed ? [...q.points, q.points[0]] : q.points;
  return pts.slice(1).map((b, k) => [pts[k], b]);
});
function cruzaTexto([a, b], t) {
  const c0 = cajaTexto({...t, at: [0, 0], rot: 0}), ang = ((t.rot ?? 0) * Math.PI) / 180, c = Math.cos(ang), s = Math.sin(ang);
  const loc = ([x, y]) => [(x - t.at[0]) * c + (y - t.at[1]) * s, -(x - t.at[0]) * s + (y - t.at[1]) * c];
  const p = loc(a), q = loc(b), d = [q[0] - p[0], q[1] - p[1]];
  let t0 = 0, t1 = 1;
  for (const [pk, qk] of [[-d[0], p[0] - c0.x0], [d[0], c0.x1 - p[0]], [-d[1], p[1] - c0.y0], [d[1], c0.y1 - p[1]]]) {
    if (Math.abs(pk) < 1e-12) { if (qk <= 1e-9) return false; continue; }
    const r = qk / pk;
    if (pk < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    if (t0 >= t1) return false;
  }
  return (t1 - t0) * Math.hypot(d[0], d[1]) > 1e-3;
}

test('el pórtico dibuja bastones con su cota y su llamada, y empalma el corrido donde la varilla no alcanza', () => {
  const {p, xs} = porticoDe([5.2, 3.4, 6.0, 4.5]);
  const {barras, avisos} = p.despiece;
  const bastones = barras.filter((b) => b.tipo !== 'empalme');
  assert.ok(bastones.length >= 4);
  const textos = p.contenido.primitivas.filter((q) => q.type === 'text').map((q) => q.value);
  for (const b of bastones) {
    assert.match(b.llamada, /^\d+Ø\d\/?\d?"? L=\d+\.\d\d$/);
    assert.ok(textos.includes(b.llamada), `llamada ${b.llamada} dibujada`);
    for (const d of b.desdeCara) assert.ok(textos.includes(d.toFixed(2)), `cota ${d.toFixed(2)} dibujada`);
  }
  // Un apoyo interior: una sola barra que cruza la columna (cotas a cada lado).
  assert.ok(bastones.some((b) => b.tipo === 'bastón de apoyo' && b.desdeCara.length >= 2));
  // Corrido de 19 m: empalmes arriba y abajo, fuera de 2h de las caras (21.5.2.3) y arriba en el tercio central.
  const empalmes = barras.filter((b) => b.tipo === 'empalme');
  assert.ok(empalmes.some((e) => e.cara === 'superior') && empalmes.some((e) => e.cara === 'inferior'));
  const caras = xs.map((x) => [x - 0.125, x + 0.125]);
  for (const e of empalmes) {
    const i = caras.findIndex(([, b], k) => k < caras.length - 1 && e.desde > b && e.hasta < caras[k + 1][0]);
    assert.ok(i >= 0, 'el empalme no toca un nudo');
    const fa = caras[i][1], fb = caras[i + 1][0], ln = fb - fa;
    assert.ok(e.desde >= fa + 1.0 - 1e-6 && e.hasta <= fb - 1.0 + 1e-6, 'fuera de 2h = 1.00 m de las caras');
    if (e.cara === 'superior') assert.ok(e.desde >= fa + ln / 3 - 1e-6 && e.hasta <= fb - ln / 3 + 1e-6, 'tercio central');
    // Clase B de la E.060 12.15.1 (mayor que el cuadro del despacho en 5/8"): 0.95 arriba y 0.75 abajo.
    assert.equal(e.largo, e.cara === 'superior' ? 0.95 : 0.75, 'traslape clase B');
    assert.ok(textos.some((t) => t.startsWith(`TRASLAPE ${e.largo.toFixed(2)}`)));
  }
  // Varillas de 9 m: entre empalmes consecutivos de una cara no hay más de 9 m.
  for (const cara of ['superior', 'inferior']) for (const nivel of [0, 1]) {
    const e = empalmes.filter((x) => x.cara === cara && x.nivel === nivel).sort((a, b) => a.desde - b.desde);
    for (let k = 1; k < e.length; k++) assert.ok(e[k].hasta - e[k - 1].desde <= LARGO_VARILLA + 1e-6);
  }
  // Columnas de 0.25: no dan ℓdg = 0.35 para el gancho de 5/8" (E.060 12.5.2, 21.7.2.3).
  assert.ok(avisos.some((a) => /ℓdg = 0\.35/.test(a) && /21\.7\.2\.3/.test(a)));
  // Con columnas de 0.45 el anclaje entra: sin aviso.
  assert.equal(porticoDe([5.2, 3.4, 6.0, 4.5], {ancho: 0.45}).p.despiece.avisos.filter((a) => /ℓdg/.test(a)).length, 0);
});

test('los textos del despiece no se enciman con nada y respetan la letra del pórtico', () => {
  const delDespiece = (t) => /^(TRASLAPE \d|\d+Ø.* L=\d|\d+\.\d\d$|Estr\. @)/.test(String(t.value));
  for (const luces of [[5.2, 3.4, 6.0, 4.5], [3.0, 2.6, 3.2], [7.5, 7.5]]) {
    const {p} = porticoDe(luces);
    const textos = p.contenido.primitivas.filter((q) => q.type === 'text');
    const cajas = textos.map(cajaTexto);
    for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) {
      const a = cajas[i], b = cajas[j];
      if (!delDespiece(textos[i]) && !delDespiece(textos[j])) continue; // los demás rótulos los revisa su dueño
      assert.ok(!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0), `${luces}: «${textos[i].value}» encima de «${textos[j].value}»`);
    }
    for (const t of textos.filter((q) => /TRASLAPE|L=\d/.test(q.value))) assert.ok(t.h >= 0.09 - 1e-9);
  }
});

test('un pórtico corto (corrido y ganchos dentro de 9 m) no lleva empalmes', () => {
  const {p} = porticoDe([2.8, 2.6, 2.8], {niveles: 1});
  assert.equal(p.despiece.barras.filter((b) => b.tipo === 'empalme').length, 0);
});

test('cada traslape lleva anotada la separación de estribos del empalme: min(d/4, 0.15) (E.060 21.5.2.3)', () => {
  for (const luces of [[5.2, 3.4, 6.0, 4.5], [7.5, 7.5]]) {
    const {p} = porticoDe(luces);
    const prims = p.contenido.primitivas, empalmes = p.despiece.barras.filter((b) => b.tipo === 'empalme');
    assert.ok(empalmes.length > 0);
    const tope = Math.min(peralteEfectivo(0.5) / 4, 0.15);
    for (const e of empalmes) {
      assert.ok(e.estribos.s <= tope + 1e-9 && e.estribos.s > 0, `estribos @${e.estribos.s} en el traslape (tope ${tope})`);
      assert.ok(e.estribos.s <= e.estribos.d / 4 + 1e-9 && e.estribos.s <= 0.15 + 1e-9);
      // El valor escrito tampoco pasa del tope (no se redondea hacia arriba) y está junto a su traslape.
      // Un solo texto de dos renglones en la cota del traslape: «TRASLAPE 0.95» y «Estr. @0.10».
      const escritos = prims.filter((q) => q.type === 'text' && q.value.startsWith(`TRASLAPE ${e.largo.toFixed(2)}\\PEstr. @`) && q.at[0] >= e.desde - 0.3 && q.at[0] <= e.hasta + 0.3);
      assert.ok(escritos.length >= 1, `anotación del traslape en ${e.desde}–${e.hasta}`);
      for (const q of escritos) assert.ok(Number(q.value.match(/@(\d+\.\d+)/)[1]) <= tope + 1e-9);
    }
    // Y en la nota de la sección de la viga.
    assert.ok(prims.some((q) => q.type === 'text' && /Estr\. @0\.1\d* en traslapes/.test(q.value)));
  }
});

test('pórtico a dos aguas con columnetas junto a las columnas: ninguna línea cruza un texto del despiece', () => {
  const delDespiece = (t) => /^(TRASLAPE \d|\d+Ø.* L=\d|\d+\.\d\d$|Estr\. @)/.test(String(t.value));
  for (const [luces, niveles] of [[[6.0, 7.5], 2], [[6.5, 6.5], 1], [[5.2, 3.4, 6.0, 4.5], 2]]) {
    const xs = luces.reduce((a, l) => [...a, a.at(-1) + l], [0]);
    // Columnetas pegadas a las columnas extremas (como en el módulo que vio el QA).
    const {p} = porticoDe(luces, {niveles, dosAguas: true, columnetas: [xs[0] + 0.255, xs.at(-1) - 0.255]});
    const prims = p.contenido.primitivas, segs = segmentos(prims);
    // Las cotas del despiece llevan la letra de sus llamadas (las de la cadena de ejes son más grandes).
    const hDespiece = prims.find((q) => q.type === 'text' && /L=\d/.test(q.value)).h;
    // Y sus números son los largos desde la cara del despiece (el «2h» de la zona de confinamiento no es suyo).
    const largos = new Set(p.despiece.barras.flatMap((b) => b.desdeCara ?? []).map((d) => d.toFixed(2)));
    const propio = (q) => delDespiece(q) && (!/^\d+\.\d\d$/.test(q.value) || (Math.abs(q.h - hDespiece) < 1e-9 && largos.has(q.value)));
    assert.ok(prims.some((q) => q.type === 'text' && Math.abs(q.rot ?? 0) > 5 && propio(q)), 'hay textos del despiece inclinados');
    for (const t of prims.filter((q) => q.type === 'text' && propio(q))) {
      const malas = segs.filter((sg) => cruzaTexto(sg, t));
      assert.equal(malas.length, 0, `${luces}: «${t.value}» cruzado por ${malas.length} línea(s), p. ej. ${JSON.stringify(malas[0])}`);
    }
    // Cada varilla rinde: dos empalmes seguidos de la misma cara no quedan a un paso (con la pendiente, el
    // traslape que no choca se busca hacia atrás desde el más lejano, no en el tramo vecino).
    for (const cara of ['superior', 'inferior']) for (const nivel of [0, 1]) {
      const e = p.despiece.barras.filter((x) => x.tipo === 'empalme' && x.cara === cara && x.nivel === nivel).sort((m, q) => m.desde - q.desde);
      for (let k = 1; k < e.length; k++) assert.ok(e[k].desde - e[k - 1].desde > 3, `${luces}: empalmes ${cara} seguidos en ${e[k - 1].desde} y ${e[k].desde}`);
    }
    // La plantilla pasa después separarTextos.js: no tiene por qué mover ninguna llamada del despiece.
    const copia = prims.map((q) => ({...q})), llamadas = copia.filter((q) => q.type === 'text' && propio(q));
    const antes = llamadas.map((q) => q.at.join());
    separarTextos(copia);
    llamadas.forEach((q, i) => assert.equal(q.at.join(), antes[i], `${luces}: separarTextos movió «${q.value}»`));
  }
});
