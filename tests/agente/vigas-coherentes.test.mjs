// La misma viga en planta, pórtico, cuadro, cortes y metrado, y calculada antes de dibujarse. Casos con la geometría de
// ILO 3, 4 y 6 y de VINCHOS 3, 7, 10, 12 y 14.
import test from 'node:test';
import assert from 'node:assert/strict';
import {momentosApoyos, momentosPortico} from '../../resources/js/ingenieria/diseno/vigueta.js';
import {demandaGravedad, disenarVigas, uniformarSecundarias} from '../../resources/js/ingenieria/diseno/viga.js';
import {disenarCumbrera} from '../../resources/js/ingenieria/diseno/cumbrera.js';
import {disenarAlas, formaDeCanal, vigasCanal} from '../../resources/js/ingenieria/diseno/vigaCanal.js';
import {cuadroVigas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {verificarVigas} from '../../resources/js/ingenieria/laminas/coherenciaVigas.js';
import {planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';

const cerca = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} y ${b}`);

test('viga continua con inercia por tramo: sin columnas coincide con la ecuación de tres momentos', () => {
  for (const I of [[1, 1], [1, 0.2]]) {
    const M = momentosApoyos([10, 6], [3, 3], I), F = momentosPortico([10, 6], [3, 3], I, [0, 0, 0]);
    cerca(F[0][1], M[1]); cerca(F[1][0], M[1]);
  }
  const [[a, b]] = momentosPortico([10], [3], [1], [1e12, 1e12]); // columnas rígidas: empotrada, wL²/12
  cerca(a, -25, 1e-3); cerca(b, -25, 1e-3);
});

test('con columnas, el tramo corto deja de llevarse el negativo del tramo largo (ILO 4: 10.5 y 6.3 m)', () => {
  const I = (h) => (0.3 * h ** 3) / 12, tramos = [{luz: 10.5, libre: 9.9, wcm: 3, wcv: 1, I: I(0.9)}, {luz: 6.3, libre: 5.6, wcm: 3, wcv: 1, I: I(0.55)}];
  const sin = demandaGravedad(tramos), con = demandaGravedad(tramos, {columnas: [0.02, 0.02, 0.02]});
  cerca(sin[0].neg[2], sin[1].neg[0], 6);
  assert.ok(con[1].neg[0] < 0.8 * sin[1].neg[0]);
  assert.ok(con[0].neg[2] > con[1].neg[0]);
});

// Grilla rectangular con columnas en cada cruce: xs (ejes numerados) por ys (ejes con letra).
const grilla = (xs, ys, lado = 0.5) => {
  const x1 = Math.max(...xs), y1 = Math.max(...ys), m = lado / 2;
  const columnas = xs.flatMap((x, i) => ys.map((y, j) => ({tipo: 'C1', eje: `${i + 1}/${'ABCDEF'[j]}`, b: lado, h: lado, area: lado * lado, forma: 'rectangular', x, y, centro: {x, y}, nodo: {x, y},
    contorno: [{x: x - m, y: y - m}, {x: x + m, y: y - m}, {x: x + m, y: y + m}, {x: x - m, y: y + m}]})));
  const ejes = [...xs.map((x, i) => ({nombre: String(i + 1), p: {x, y: -2}, q: {x, y: y1 + 2}})), ...ys.map((y, j) => ({nombre: 'ABCDEF'[j], p: {x: -2, y}, q: {x: x1 + 2, y}}))];
  return {columnas, ejes, columnetas: [], muros: []};
};
const cargas = {cm: () => 0.4, cv: 0.25};
const alturas = (xs, ys) => {
  const r = planoAligerado({lectura: grilla(xs, ys), cargas, alero: 0, pisos: 2, planta: 'entrepiso'});
  const m = new Map();
  for (const v of r.modelo.vigas.filter((q) => q.eje)) m.set(v.eje, [...(m.get(v.eje) ?? []), v]);
  return m;
};

test('peralte por tramo: el tramo corto lleva el suyo (ILO 4 y luces de ILO 3) y con luces parecidas no cambia', () => {
  for (const largas of [[0, 10.5, 16.8], [0, 8.26, 12.8]]) {
    const vs = alturas([0, 4.5, 9], largas).get('2').sort((p, q) => q.largo - p.largo);
    assert.equal(vs.length, 2);
    assert.ok(vs[0].h > vs[1].h, `${vs.map((v) => v.h)}`);
    assert.ok(vs.every((v) => v.armado.cumple), 'los dos tramos calculados cumplen');
    assert.ok(vs[1].h >= CRITERIOS.vigas.peraltaMinimo);
  }
  const pareja = alturas([0, 4.5, 9], [0, 7, 13]).get('2');
  assert.equal(new Set(pareja.map((v) => v.h)).size, 1);
});

test('cumbrera: sale de su luz y su carga, y cumple (VINCHOS 3 y 10)', () => {
  for (const luz of [4.16, 6.4]) {
    const r = disenarCumbrera({luz, b: 0.3, cmLosa: 0.4, cv: 0.1});
    assert.ok(r.h >= 0.3 - 1e-9 && r.h <= 0.4 + 1e-9 && r.armado.cumple, JSON.stringify(r));
  }
});

test('secundarias iguales entre plantas: gobierna el mayor acero de cada cara y el cuadro lo dice', () => {
  const s = (n, As, dist) => ({sup: {n: 2, barra: '1/2"', As: 2.58}, inf: {n, barra: '1/2"', As}, estribo: '3/8"', distribucion: dist, cumple: true, Vu: 1});
  const vigas = [{tipo: 'VCH', b: 0.2, h: 0.2, largo: 4, secundaria: s(2, 2.58, '1@0.05, Rto.@0.20 C/E')}, {tipo: 'VCH', b: 0.2, h: 0.2, largo: 5, secundaria: s(3, 3.87, '1@0.05, Rto.@0.10 C/E')}];
  uniformarSecundarias(vigas);
  assert.equal(vigas[0].secundaria.inf.n, 3);
  assert.match(vigas[0].secundaria.distribucion, /0\.10/);
  const cuadro = cuadroVigas(vigas).filas;
  assert.deepEqual(verificarVigas({cuadro, vigas}).diferencias, []);
  // Si una planta quedara con otro acero, la comprobación lo encuentra.
  const mal = [{...vigas[0], secundaria: {...vigas[0].secundaria, inf: {n: 2, barra: '1/2"', As: 2.58}}}, vigas[1]];
  assert.ok(verificarVigas({cuadro, vigas: mal}).diferencias.some((d) => d.codigo === 'secundaria'));
});

// Contorno de la viga canal de VINCHOS 7 (m), con los vértices alineados que trae el DWG.
const CANAL = [[0.3, 0], [0.2999, 0.1911], [0.8677, 0.6492], [0.777, 0.7622], [0.3216, 0.4], [0.2266, 0.3998], [0.1499, 0.4563], [0.1499, 0.7999], [0, 0.7999], [0, 0.3997], [0, 0.2498], [0, 0]].map(([x, y]) => ({x, y}));

test('viga canal: área y encofrado de su forma real (planilla: 0.28 m² y 3.14 m)', () => {
  const f = formaDeCanal(CANAL);
  cerca(f.area, 0.28, 0.005); cerca(f.encofrado, 3.14, 0.01);
  assert.deepEqual(f.nucleo, {b: 0.3, h: 0.4});
  assert.equal(formaDeCanal([[0, 0], [0.3, 0], [0.3, 0.5], [0, 0.5]].map(([x, y]) => ({x, y}))), null);
  const a = disenarAlas(f);
  assert.ok(a.cumple && a.transversal.sep <= Math.min(0.4, 3 * f.ala.e) + 1e-9); // E.060 9.7.2
});

test('viga canal: solo con el par simétrico a la separación de dos ejes, y va con su forma al cuadro', () => {
  const izq = {tipo: 'poli', puntos: CANAL}, der = {tipo: 'poli', puntos: CANAL.map((p) => ({x: 25.15 - p.x + 0.15, y: p.y}))};
  const ejes = [['36', 0], ['37', 25]].map(([nombre, y]) => ({nombre, p: {x: 0, y}, q: {x: 30, y}}));
  assert.deepEqual([...vigasCanal([izq, der], ejes).keys()].sort(), ['36', '37']);
  assert.equal(vigasCanal([izq], ejes).size, 0);
  assert.equal(vigasCanal([izq, der], [ejes[0], {...ejes[1], p: {x: 0, y: 12}, q: {x: 30, y: 12}}]).size, 0);
  const f = vigasCanal([izq, der], ejes).get('36'), v = {tipo: 'V-102', eje: '36', b: 0.3, h: 0.4, largo: 4, canal: {...f, acero: disenarAlas(f)}};
  const c = cuadroVigas([v]);
  assert.equal(c.filas[0].clase, 'CANAL');
  assert.ok(c.contenido.primitivas.some((p) => p.type === 'text' && /VIGA CANAL/.test(p.value)));
  assert.deepEqual(verificarVigas({cuadro: c.filas, vigas: [v]}).diferencias, []);
});

test('el corte lleva el acero que cuenta el metrado', () => {
  const [t] = disenarVigas([{b: 0.3, h: 0.5, libre: 6, wcm: 2, wcv: 1, demanda: {neg: [8, 0, 8], pos: [0, 6, 0], V: [10, 10], fuente: 'gravedad'}}]).tramos;
  const v = {tipo: 'V-101', eje: 'A', b: 0.3, h: 0.5, largo: 6, armado: t}, cuadro = [{seccion: '30x50', clase: 'EJE'}];
  const caras = (cara) => [{n: t.corridas.n, barra: t.corridas.barra}, ...Object.values(t[cara]).filter((q) => q.n > 0)];
  const bien = [{seccion: '30x50', aceros: [{sup: caras('sup'), inf: caras('inf')}]}];
  assert.deepEqual(verificarVigas({cuadro, cortes: bien, vigas: [v]}).diferencias, []);
  const mal = [{seccion: '30x50', aceros: [{sup: [{n: 9, barra: '1/4"'}], inf: [{n: 9, barra: '1/4"'}]}]}];
  assert.ok(verificarVigas({cuadro, cortes: mal, vigas: [v]}).diferencias.some((d) => d.codigo === 'acero'));
});
