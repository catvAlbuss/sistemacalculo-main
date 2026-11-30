// Diseño de vigas, platea y losa maciza, y el camino de las fuerzas del análisis hasta cada tramo.
// Referencias independientes: cuentas a mano y equilibrio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aceroMaximo, aceroMinimo, barrasPorCapa, demandaAnalisis, demandaGravedad, disenarVigas, momentoNominal, peralteEfectivo} from '../../resources/js/ingenieria/diseno/viga.js';
import {disenarMaciza, verificarPlatea} from '../../resources/js/ingenieria/diseno/platea.js';
import {VARILLAS} from '../../resources/js/ingenieria/diseno/zapata.js';
import {paqueteParaAgente, vigasParaAgente} from '../../resources/js/cad/engine/disenoAgente.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {posicionesEstribos} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';

const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m ?? ''} ${a} ≠ ${b} ± ${tol}`);
const area = (d) => VARILLAS.find((v) => v.d === d).area;
const base = {b: 0.3, h: 0.6, libre: 5, wcm: 2, wcv: 0.8};
const uno = (demanda, extra = {}) => disenarVigas([{...base, ...extra, demanda: {fuente: 'análisis', neg: [0, 0, 0], pos: [0, 0, 0], V: [0, 0], ...demanda}}]).tramos[0];

test('límites de acero de la E.060 para 0.30x0.60 (cuenta a mano)', () => {
  const d = 0.54;
  cerca(peralteEfectivo(0.6), d, 1e-9);
  // 10.5.2: 0.22·√20.59/411.9·30·54 = 3.93 cm²; 10.3.4: 0.75·0.02125 = 0.01594 → 25.8 cm².
  cerca(aceroMinimo(0.3, d), 3.927, 0.01);
  cerca(aceroMaximo(0.3, d), 0.75 * 0.85 * 0.85 * (210 / 4200) * (6000 / 10200) * 30 * 54, 1e-6);
  // 0.30 − 2·(0.04 + 0.0095) = 0.201 m → 5 barras de 5/8" con 2.5 cm libres.
  assert.equal(barrasPorCapa(0.3, '5/8"'), 5);
  assert.equal(barrasPorCapa(0.25, '5/8"'), 4);
});

test('el acero puesto resiste cada momento y cumple 21.5.2.1 y 21.5.2.2', () => {
  for (const neg of [2, 9, 16, 24]) for (const pos of [1, 8, 15]) {
    const a = uno({neg: [neg, neg / 5, neg * 0.8], pos: [neg / 3, pos, neg / 4], V: [10, 10]});
    if (!a.cumple) continue;
    const d = 0.54, d2 = 0.51, Mn = (As, n) => 0.9 * momentoNominal(As, 0.3, n > 5 ? d2 : d);
    const corr = a.corridas.n * area(a.corridas.barra);
    assert.ok(Mn(a.sup.izq.As, a.corridas.n + a.sup.izq.n) >= neg - 0.05, `negativo ${neg}`);
    assert.ok(Mn(a.inf.med.As, a.corridas.n + a.inf.med.n) >= pos - 0.05, `positivo ${pos}`);
    assert.ok(0.9 * momentoNominal(corr, 0.3, d) >= neg / 5 - 0.05, 'lo que hay fuera de los bastones');
    assert.ok(a.corridas.n >= 2 && corr >= aceroMinimo(0.3, d) - 1e-6);
    assert.ok(a.inf.izq.As >= a.sup.izq.As / 2 - 0.03, 'positivo en la cara ≥ 1/2 del negativo');
    assert.ok(corr >= Math.max(a.sup.izq.As, a.sup.der.As) / 4 - 0.3, '1/4 en todo el largo');
    assert.ok(Math.max(a.sup.izq.As, a.inf.med.As) <= aceroMaximo(0.3, d) + 0.06);
  }
});

test('cortante por capacidad: Mpr de los dos extremos más la gravedad (a mano)', () => {
  const a = uno({neg: [12, 0, 12], pos: [4, 6, 4], V: [0, 0]});
  const Mpr = (As) => 1.25 * momentoNominal(As, 0.3, 0.54), Vg = (1.25 * 2.8 * 5) / 2;
  cerca(a.Vu, (Mpr(a.sup.izq.As) + Mpr(a.inf.der.As)) / 5 + Vg, 1e-6);
  assert.ok(uno({neg: [12, 0, 12], pos: [4, 6, 4], V: [40, 40]}).Vu === 40, 'si el análisis pide más, manda el análisis');
});

test('los estribos colocados resisten el cortante y respetan el confinamiento de 21.5.3', () => {
  for (const V of [5, 15, 30, 42]) {
    const a = uno({neg: [10, 0, 10], pos: [4, 6, 4], V: [V, V]});
    const [, n, s0, s1] = /1@0\.05, (\d+)@([\d.]+), Rto\.@([\d.]+)/.exec(a.distribucion).map(Number);
    assert.ok(s0 <= Math.min(0.54 / 4, 8 * VARILLAS.find((v) => v.d === a.corridas.barra).db, 24 * 0.00952, 0.3) + 1e-9, a.distribucion);
    assert.ok(0.05 + n * s0 >= 2 * 0.6 - 1e-9, 'cubre 2h');
    assert.ok(s1 <= 0.54 / 2 + 1e-9);
    const Vc = 0.17 * Math.sqrt(210 * 0.0980665) * 101.97162 * 0.3 * 0.54, Vs = (2 * 0.71 * 4.2 * 0.54) / s0;
    assert.ok(0.85 * (Vc + Vs) >= a.Vu - 0.05, `${V} t: ${0.85 * (Vc + Vs)} < ${a.Vu}`);
    assert.ok(posicionesEstribos(a.distribucion, 5).length > 10);
  }
});

test('una viga que no alcanza no recibe un acero inventado', () => {
  const a = uno({neg: [90, 0, 90], pos: [40, 60, 40], V: [20, 20]});
  assert.equal(a.cumple, false);
  assert.match(a.avisos.join(' '), /no entra|máximo/);
  assert.equal(uno({neg: [10, 0, 10], pos: [5, 5, 5], V: [200, 200]}).cumple, false, 'cortante excesivo');
});

test('gravedad: momentos de una viga continua conocida', () => {
  const t = [{luz: 6, libre: 5.5, wcm: 2, wcv: 0}, {luz: 6, libre: 5.5, wcm: 2, wcv: 0}], [a, b] = demandaGravedad(t);
  const w = 1.4 * 2, Mapoyo = (w * 36) / 8, V = (w * 6) / 2 + Mapoyo / 6;
  cerca(a.neg[2], Mapoyo - (V * 0.25 * 2) / 3, 1e-9, 'en la cara del apoyo central');
  cerca(a.neg[2], b.neg[0], 1e-9, 'simétrica');
  cerca(a.neg[0], (w * 5.5 ** 2) / 16, 1e-9, 'apoyo extremo');
  cerca(a.pos[1], ((w * 6) / 2 - Mapoyo / 6) ** 2 / (2 * w), 1e-9, 'positivo del tramo');
});

// Barra del paquete con M(s) = m0 + (m1 − m0)·r en el máximo y lo mismo negado en el mínimo.
const barra = (x1, x2, m0, m1, extra = {}) => ({z: 3, b: 0.3, h: 0.6, x1, y1: 0, x2, y2: 0, r: [0, 0.5, 1], M: [0, 0.5, 1].map((r) => [m0 + (m1 - m0) * r, -(m0 + (m1 - m0) * r) * 2]), V: [8, 4, 8], ...extra});
const tramo = {a: {x: 0.25, y: 0}, b: {x: 4.75, y: 0}, seccion: {b: 0.3, h: 0.6}};

test('las fuerzas del análisis llegan a su tramo, con las caras interpoladas', () => {
  const d = demandaAnalisis(tramo, [barra(0, 5, 10, 0)]);
  assert.equal(d.fuente, 'análisis');
  cerca(d.neg[0], 19, 0.01, 'negativo en la cara (no en el eje)'); // 2·(10 − 0.05·10)
  cerca(d.neg[2], 2 * (10 - 2 * (0.25 + 0.75 * 4.5)), 0.01, 'al comenzar la zona del otro apoyo');
  cerca(d.pos[0], 9.5, 0.01);
  cerca(d.V[0], 7.6, 0.45, 'cortante en la cara');
  // La misma viga dibujada al revés en el modelo da lo mismo.
  const al = {...barra(0, 5, 10, 0), x1: 5, x2: 0, M: [...barra(0, 5, 10, 0).M].reverse()};
  assert.deepEqual(demandaAnalisis(tramo, [al]).neg.map((v) => Math.round(v * 100)), d.neg.map((v) => Math.round(v * 100)));
  // En dos barras (nudo intermedio), la envolvente es la misma.
  const dos = demandaAnalisis(tramo, [barra(0, 2.5, 10, 5), barra(2.5, 5, 5, 0)]);
  cerca(dos.neg[0], d.neg[0], 0.01); cerca(dos.neg[2], d.neg[2], 0.01);
});

test('no se usan fuerzas de otra viga, de otra sección ni de un tramo a medias', () => {
  const ok = barra(0, 5, 10, 0);
  assert.equal(demandaAnalisis(tramo, []), null);
  assert.equal(demandaAnalisis(tramo, [{...ok, y1: 3, y2: 3}]), null, 'paralela a 3 m');
  assert.equal(demandaAnalisis(tramo, [{...ok, x1: 2, x2: 2, y1: -2, y2: 3}]), null, 'perpendicular');
  assert.equal(demandaAnalisis(tramo, [{...ok, h: 0.5}]), null, 'se analizó con otro peralte');
  assert.equal(demandaAnalisis(tramo, [barra(0, 2.5, 10, 5)]), null, 'solo cubre la mitad');
});

test('el CAD manda en t·m las envolventes de las vigas y ninguna columna', () => {
  const nudo = (x, z) => ({position: {x, y: 0, z}}), T = 9.80665;
  const reg = (id, combo, m, v) => ({frameId: id, comboId: combo, stations: Array.from({length: 21}, (_, i) => ({relativeStation: i / 20, M3: m * T, V2: v * T}))});
  const shapes = [{id: 1, type: 'beam', node1: nudo(0, 3), node2: nudo(5, 3)}, {id: 2, type: 'column', node1: nudo(0, 0), node2: nudo(0, 3)}, {id: 3, type: 'beam', node1: nudo(5, 3), node2: nudo(9, 3)}];
  const resultados = {frameForces: [reg(1, 'ENV Max', 5, 3), reg(1, 'ENV Min', -8, -6), reg(2, 'ENV Max', 1, 1), reg(2, 'ENV Min', -1, -1), reg(1, '1.4CM+1.7CV', 99, 99), reg(3, 'ENV Max', 5, 3)]};
  const v = vigasParaAgente({shapes, resultados, seccionDe: () => ({b: 0.3, h: 0.6})});
  assert.equal(v.length, 1, 'la viga 3 no tiene ENV Min: no se manda');
  assert.deepEqual([v[0].M[0], v[0].V[0], v[0].b, v[0].h, v[0].x2, v[0].z], [[5, -8], 6, 0.3, 0.6, 5, 3]);
  assert.equal(vigasParaAgente({shapes, resultados, seccionDe: () => null}).length, 0, 'sin sección conocida no se manda');
  assert.equal(paqueteParaAgente({columnas: [], vigas: v}).vigas.length, 1);
});

const columnas = [];
for (const i of [0, 1, 2]) for (const j of [0, 1]) columnas.push({tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x: i * 5, y: j * 6, b: 0.4, h: 0.4, area: 0.16, at: 15, forma: 'rectangular', clase: 'columna', nodo: {x: i * 5, y: j * 6},
  contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: i * 5 + a, y: j * 6 + b}))});
const ejes = [0, 1, 2].map((i) => ({nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 8}, inclinado: false})).concat([0, 1].map((j) => ({nombre: String(j + 1), p: {x: -2, y: j * 6}, q: {x: 12, y: j * 6}, inclinado: false})));
const cargas = {cm: () => 0.5, cv: 0.2, cmMaciza: (e) => 2.4 * e + 0.2};

test('la losa reparte su carga a las vigas: lo que cargan todas es lo que pesa la losa', () => {
  const p = planoAligerado({lectura: {columnas, ejes, columnetas: []}, alero: 0, cargas});
  const ejesV = p.modelo.vigas.filter((v) => v.armado);
  assert.equal(ejesV.length, 7);
  assert.ok(ejesV.every((v) => v.armado.fuente === 'gravedad' && v.entre.length === 2));
  // Viguetas en la luz corta (5 m): las vigas A, B y C cargan; B, el doble que las del borde.
  const L = (eje) => p.modelo.vigas.find((v) => v.eje === eje).armado;
  assert.ok(L('B').Vu > L('A').Vu && L('B').Vu > L('1').Vu);
});

test('las barras del análisis entran al plano y el resto queda por gravedad', () => {
  const p = planoAligerado({lectura: {columnas, ejes, columnetas: []}, alero: 0, cargas});
  const s = p.modelo.vigas.find((v) => v.eje === 'B');
  const b = {z: 3, b: s.b, h: s.h, x1: 5, y1: 0, x2: 5, y2: 6, r: [0, 0.5, 1], M: [[2, -14], [9, 0], [2, -14]], V: [10, 2, 10]};
  const q = planoAligerado({lectura: {columnas, ejes, columnetas: []}, alero: 0, cargas, barrasAnalisis: [b]});
  const de = (e) => q.modelo.vigas.find((v) => v.eje === e).armado;
  assert.equal(de('B').fuente, 'análisis'); assert.equal(de('A').fuente, 'gravedad');
});

test('el metrado de una viga es el acero que está dibujado', () => {
  const armado = {corridas: {n: 3, barra: '5/8"'}, sup: {izq: {n: 2, barra: '5/8"', largo: 1.5}, der: {n: 0}}, inf: {izq: {n: 0}, med: {n: 1, barra: '3/4"', largo: 3}, der: {n: 0}}, estribo: '3/8"', distribucion: '1@0.05, 10@0.10, Rto.@0.20 C/E'};
  const v = {tipo: 'V-101', eje: 'A', b: 0.3, h: 0.6, largo: 5, armado};
  const p = metradoEstructuras({niveles: 1, techo: 3, columnas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, area: 50, zapatas: []}, vigas: [v], plantas: [{niveles: 1, losas: 0, vigas: [v], losa: null}]}).partidas.find((x) => x.item === '02.03.07.01.03');
  const f = (re) => p.filas.find((x) => re.test(x.descripcion));
  assert.equal(f(/corridos/).varillas, 6);
  assert.deepEqual([f(/superior izq/).varillas, f(/superior izq/).longitud], [2, 1.5]);
  assert.deepEqual([f(/inferior/).varillas, f(/inferior/).longitud, f(/inferior/).diametro], [1, 3, '3/4"']);
  assert.equal(f(/superior der/), undefined);
  assert.equal(f(/estribos/).varillas, posicionesEstribos(armado.distribucion, 5).length);
});

const colP = (x, y, P) => ({x, y, x0: x - 0.2, x1: x + 0.2, y0: y - 0.2, y1: y + 0.2, pd: P * 0.8, pl: P * 0.2, ps: 0});
const huella = {x0: -0.5, x1: 4.5, y0: -0.5, y1: 4.5, area: 25};
const cuatro = (P) => [colP(0, 0, P), colP(4, 0, P), colP(0, 4, P), colP(4, 4, P)];
const malla = {barra: '3/4"', sep: 0.15};

test('platea: presión neta y punzonamiento contra la cuenta a mano', () => {
  const r = verificarPlatea({columnas: cuatro(20), huella, h: 0.6, qadm: 15, malla, df: 1.5});
  // (80 + 2.4·0.6·25 + 1.8·0.9·25·0.9)/25 − 1.8·1.5
  cerca(r.qneta, (80 + 36 + 36.45) / 25 - 2.7, 1e-9);
  cerca(r.qu, (4 * (1.4 * 16 + 1.7 * 4)) / 25, 1e-9, 'centrada: presión uniforme');
  cerca(r.x.mu, (r.qu * 3.6 ** 2) / 10, 1e-9);
  assert.ok(r.cumple, r.avisos.join('; '));
});

test('platea: no cumple con suelo débil, mucha carga, poca altura o carga excéntrica', () => {
  const v = (x) => verificarPlatea({columnas: cuatro(20), huella, h: 0.6, qadm: 15, malla, df: 1.5, ...x});
  assert.match(v({qadm: 2}).avisos.join(), /presión neta/);
  assert.match(v({columnas: cuatro(200), qadm: 99}).avisos.join(), /punzonamiento|flexión/);
  assert.match(v({h: 0.2, columnas: cuatro(60), qadm: 99}).avisos.join(), /punzonamiento/);
  assert.match(v({malla: {barra: '3/8"', sep: 0.25}}).avisos.join(), /malla/);
  const exc = [colP(0, 0, 80), colP(0, 4, 80), colP(4, 0, 1), colP(4, 4, 1)];
  assert.ok(v({columnas: exc, qadm: 99}).qneta > v({columnas: cuatro(40.5), qadm: 99}).qneta, 'la excentricidad sube la presión');
  assert.equal(v({columnas: []}).cumple, false);
});

test('losa maciza: el acero resiste su momento, con el mínimo de 9.7.2', () => {
  for (const [ancho, largo] of [[2, 3], [4, 4], [5, 7]]) {
    const r = disenarMaciza({ancho, largo, h: 0.2, cm: 0.7, cv: 0.3}), wu = 1.4 * 0.7 + 1.7 * 0.3;
    const As = (a) => area(a.barra) / a.sep, Mn = (A) => 0.9 * momentoNominal(A, 1, 0.17);
    assert.ok(Mn(As(r.superior)) >= (wu * ancho ** 2) / 10 - 1e-6);
    assert.ok(Mn(As(r.inferior)) >= (wu * ancho ** 2) / 12 - 1e-6);
    assert.ok(As(r.superior) + As(r.inferior) >= 3.6 - 1e-9, '0.0018·100·20');
  }
  assert.equal(disenarMaciza({ancho: 14, largo: 14, h: 0.2, cm: 0.7, cv: 0.5}).cumple, false);
});

test('estado de uso: exige la revisión E.030 en regla, la platea verificada y todas las vigas con el análisis', () => {
  const datos = {zona: 4, suelo: 'S1', categoria: 'C', hz: 0.6, df: 1.5, qadm: 2}, revision = {texto: 'ok', noCumple: 0};
  const viga = (fuente, cumple = true) => ({eje: 'A', b: 0.3, h: 0.6, entre: ['A/1', 'A/2'], armado: {fuente, cumple}});
  const m = (x = {}) => ({niveles: 1, refuerzoColumnas: [{tipo: 'C1', verificado: {cumple: true}}], plantas: [{losas: 1, vigas: [viga('análisis')], losa: {panos: [{armado: {}}]}}],
    cimentacion: {tipo: 'platea', hz: 0.6, df: 1.5, platea: {cumple: true, avisos: []}, reacciones: {emparejadas: 4, total: 4}}, ...x});
  const n = (modelo, extra = {}) => estadoDeUso({modelo, datos, revision, ...extra}).nivel;
  assert.equal(n(m()), 'REVISAR');
  assert.equal(n(m(), {revision: null}), 'BORRADOR');
  assert.equal(n(m(), {revision: {noCumple: 2}}), 'NO_USAR');
  const con = (vigas, losa = {panos: [{armado: {}}]}) => m({plantas: [{losas: 1, vigas, losa}]});
  assert.equal(n(con([viga('análisis'), viga('gravedad')])), 'BORRADOR');
  assert.equal(n(con([viga('análisis', false)])), 'NO_USAR');
  assert.equal(n(con([viga('análisis'), {eje: 'B', b: 0.3, h: 0.6}])), 'BORRADOR', 'un tramo sin diseño');
  assert.equal(n(con([viga('análisis'), {eje: '', tipo: 'VCH', b: 0.2, h: 0.2}])), 'BORRADOR', 'vigas chatas con el armado del despacho');
  assert.equal(n(con([viga('análisis')], {panos: [{armado: {}}], maciza: 5, panosMacizos: [{cumple: false}]})), 'NO_USAR');
  assert.equal(n(con([viga('análisis')], {panos: [{armado: {}}], maciza: 5, panosMacizos: [{cumple: true}]})), 'REVISAR');
  const cim = (c) => m({cimentacion: {...m().cimentacion, ...c}});
  assert.equal(n(cim({platea: {cumple: false, avisos: ['x']}})), 'NO_USAR');
  assert.equal(n(cim({reacciones: null})), 'BORRADOR');
  assert.equal(n(cim({platea: undefined})), 'BORRADOR');
});
