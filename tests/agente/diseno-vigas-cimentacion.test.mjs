// Vigas de cimentación (excentricidad de las zapatas) y secundarias, contra cuentas a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aceroMinimo, disenarSecundaria, disenarVigaCimentacion, momentoNominal} from '../../resources/js/ingenieria/diseno/viga.js';
import {excentrizarZapatas, planoCimentacion} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {distinguirRepetidos} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';

const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m ?? ''} ${a} ≠ ${b} ± ${tol}`);
const sRto = (d) => Number(/Rto\.@([\d.]+)/.exec(d)[1]);

test('secundaria: cada cara resiste su momento, con el mínimo, y los estribos su cortante', () => {
  for (const [Msup, Minf, Vu] of [[0, 0, 1], [4, 1, 5], [9, 7, 12], [14, 3, 18]]) {
    const r = disenarSecundaria({b: 0.3, h: 0.5, Msup, Minf, Vu}), d = 0.44;
    assert.ok(r.cumple, r.avisos.join());
    assert.ok(0.9 * momentoNominal(r.sup.As, 0.3, d) >= Msup - 0.1 && 0.9 * momentoNominal(r.inf.As, 0.3, d) >= Minf - 0.1);
    assert.ok(Math.min(r.sup.As, r.inf.As) >= aceroMinimo(0.3, d) - 0.03 && r.sup.n >= 2);
    const s = sRto(r.distribucion), Vc = 0.17 * Math.sqrt(210 * 0.0980665) * 101.97162 * 0.3 * d;
    assert.ok(0.85 * (Vc + (2 * 0.71 * 4.2 * d) / s) >= Vu - 0.02 && s <= d / 2 + 1e-9);
  }
  assert.equal(disenarSecundaria({b: 0.2, h: 0.2, Msup: 20}).cumple, false, 'no inventa un acero');
  assert.equal(disenarSecundaria({b: 0.25, h: 0.4, Vu: 90}).cumple, false);
});

test('viga de cimentación: toma Pu·e arriba, el amarre del 10 % y la dimensión mínima de 21.12.3.2', () => {
  const r = disenarVigaCimentacion({b: 0.4, h: 0.6, libre: 3, entreColumnas: 5, M0: 18, M1: 0, wu: 1, Pu: 60});
  cerca(r.Vu, 18 / 3 + 1.5, 1e-9, 'cortante = M/L + w·L/2');
  assert.ok(0.9 * momentoNominal(r.sup.As, 0.4, 0.51) >= 18 + 0.9 - 0.1);
  const fuerte = disenarVigaCimentacion({b: 0.4, h: 0.6, libre: 3, entreColumnas: 5, M0: 40});
  assert.ok(0.9 * momentoNominal(fuerte.inf.As, 0.4, 0.51) >= 20 - 0.1, 'la mitad abajo');
  const sola = disenarVigaCimentacion({b: 0.4, h: 0.6, libre: 3, entreColumnas: 5, Pu: 900});
  assert.ok((sola.sup.As + sola.inf.As) * 4.2 * 0.9 >= 90 - 0.6, 'amarre: 10 % de Pu en tracción');
  assert.ok(r.cumple);
  const angosta = disenarVigaCimentacion({b: 0.25, h: 0.6, libre: 5, entreColumnas: 7});
  cerca(angosta.minima, 0.35, 1e-9); assert.equal(angosta.cumple, false);
  cerca(disenarVigaCimentacion({b: 0.4, h: 0.6, libre: 9, entreColumnas: 12}).minima, 0.4, 1e-9, 'no pasa de 0.40');
  assert.ok(sRto(r.distribucion) <= Math.min(0.4, 0.3, 16 * 0.01588));
});

// 3x2 columnas de 0.40 a 5 y 6 m.
const columnas = () => [0, 1, 2].flatMap((i) => [0, 1].map((j) => ({id: `${i}${j}`, tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x: i * 5, y: j * 6, b: 0.4, h: 0.4, area: 0.16, at: 12, forma: 'rectangular', clase: 'columna', nodo: {x: i * 5, y: j * 6},
  contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: i * 5 + a, y: j * 6 + b}))})));
const ejes = [0, 1, 2].map((i) => ({nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 8}, inclinado: false})).concat([0, 1].map((j) => ({nombre: String(j + 1), p: {x: -2, y: j * 6}, q: {x: 12, y: j * 6}, inclinado: false})));
const muro = (x0, x1, y) => [-0.07, 0.07].map((o) => ({tipo: 'linea', capa: 'MUROS', puntos: [{x: x0, y: y + o}, {x: x1, y: y + o}], centro: {x: (x0 + x1) / 2, y}}));
const plano = (items = [], o = {}) => planoCimentacion({lectura: {columnas: columnas(), ejes, columnetas: []}, items, caja: {x0: -3, y0: -3, x1: 13, y1: 9}, k: 1}, {tipo: 'zapatas', pisos: 3, ...o});

test('cada zapata excéntrica tiene su viga, diseñada con Pu·e', () => {
  const p = plano();
  assert.ok(p.zapatas.some((z) => z.excentrica), 'hay zapatas de borde');
  assert.equal(p.modelo.vigas.length, 7);
  assert.ok(p.modelo.vigas.every((v) => v.armado?.cumple && v.b === p.modelo.vigas[0].b));
  const z = p.zapatas.find((q) => q.columnas[0].id === '00'), c = z.columnas[0];
  const e = Math.abs((z.x0 + z.x1) / 2 - c.x), Pu = Math.max(1.4 * z.pd + 1.7 * z.pl, 1.25 * (z.pd + z.pl));
  const Ms = p.modelo.vigas.filter((q) => q.eje === '1').map((q) => q.armado.M);
  assert.ok(Ms.some((M) => Math.abs(M - Pu * e) < 1e-6), `${Ms} no contiene ${Pu * e}`);
  assert.ok(p.vigaCimentacion.sup.As >= Math.max(...p.modelo.vigas.map((v) => v.armado.sup.As)) - 1e-9, 'el detalle dibuja la más armada');
});

test('bajo un muro, si la zapata es excéntrica va viga y no cimiento ciclópeo', () => {
  assert.equal(plano(muro(0.2, 4.8, 0)).modelo.vigas.length, 7, 'el tramo con muro también es viga');
  const centradas = plano(muro(0.2, 4.8, 0), {zapatasExcentricas: false});
  assert.equal(centradas.modelo.vigas.length, 6, 'sin excentricidad, bajo el muro sigue el cimiento corrido');
});

test('con zapatas centradas no hay momento por excentricidad', () => {
  assert.ok(plano([], {zapatasExcentricas: false}).modelo.vigas.every((v) => v.armado.M === 0));
});

test('la medianera se alarga junto al lindero sin perder área', () => {
  const cols = columnas(), z = cols.map((c) => ({...c, B: 2, L: 2, x0: c.x - 1, x1: c.x + 1, y0: c.y - 1, y1: c.y + 1, pd: 30, pl: 10}));
  excentrizarZapatas(z, cols);
  const m = z.find((q) => q.id === '10'); // borde inferior, entre dos columnas
  assert.equal(m.excentrica, 'medianera');
  assert.ok(m.L < m.B && m.B * m.L >= 4 - 1e-6, `${m.B}x${m.L}`);
  cerca(m.y0, -0.2, 1e-9, 'al ras de la cara'); cerca((m.x0 + m.x1) / 2, 5, 1e-9, 'centrada a lo largo');
  assert.equal(z.find((q) => q.id === '00').B, 2, 'la esquinera no cambia');
});

test('volado y viga chata: diseñados con su carga, y el metrado lleva ese acero', () => {
  const p = planoAligerado({lectura: {columnas: columnas(), ejes, columnetas: []}, alero: 0, cargas: {cm: () => 0.5, cv: 0.4}, volados: [{lado: 'v1', ancho: 2}]});
  const vol = p.modelo.vigas.filter((v) => v.tipo === 'V VARIABLE'), vch = p.modelo.vigas.find((v) => v.tipo === 'VCH');
  assert.equal(vol.length, 3); assert.ok(vol.every((v) => v.secundaria.cumple) && vch.secundaria.cumple);
  // El del medio carga 5.05 m (las vigas de borde van al ras de la columna): V = w·L + P y M = w·L²/2 + P·L.
  const m = vol.reduce((a, b) => (b.secundaria.Vu > a.secundaria.Vu ? b : a));
  const w = 1.4 * (5.05 * 0.5 + 2.4 * 0.25 * 0.4) + 1.7 * 5.05 * 0.4, P = 1.4 * 5.05 * (0.27 + 0.096);
  cerca(m.secundaria.Vu, w * 2 + P, 1e-6);
  assert.ok(0.9 * momentoNominal(m.secundaria.sup.As, m.b, m.h - 0.06) >= w * 2 + P * 2 - 0.1);
  const met = metradoEstructuras({niveles: 1, techo: 3, columnas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, area: 60, zapatas: []}, vigas: [m], plantas: [{niveles: 1, losas: 0, vigas: [m], losa: null}]});
  const f = met.partidas.find((x) => x.item === '02.03.07.01.03').filas;
  assert.equal(f.find((x) => /superior/.test(x.descripcion)).varillas, m.secundaria.sup.n);
});

test('el metrado de la viga de cimentación lleva su acero diseñado', () => {
  const armado = {sup: {n: 4, barra: '3/4"'}, inf: {n: 3, barra: '5/8"'}, estribo: '3/8"', distribucion: '1@0.05, Rto.@0.20 C/E', cumple: true};
  const met = metradoEstructuras({niveles: 1, techo: 3, columnas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, area: 60, zapatas: [], vigas: [{eje: 'A', largo: 4, b: 0.4, h: 0.6, armado}]}, vigas: []});
  const f = met.partidas.find((x) => x.item === '02.03.03.03').filas;
  assert.deepEqual(f.slice(0, 2).map((x) => [x.varillas, x.diametro]), [[4, '3/4"'], [3, '5/8"']]);
});

test('estado de uso: vigas de cimentación y secundarias', () => {
  const datos = {zona: 4, suelo: 'S1', categoria: 'C', hz: 0.6, df: 1.5, qadm: 2}, revision = {noCumple: 0};
  const n = (vigas, sec = [], reacciones = {emparejadas: 1, total: 1}) => estadoDeUso({datos, revision, modelo: {niveles: 1, refuerzoColumnas: [{tipo: 'C1', verificado: {cumple: true}}],
    plantas: [{losas: 1, vigas: [{eje: 'A', armado: {fuente: 'análisis', cumple: true}}, ...sec], losa: {panos: [{armado: {}}]}}],
    cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, reacciones, zapatas: [{tipo: 'Z1', cumple: true, acero: {x: {}, y: {}}}], vigas}}}).nivel;
  assert.equal(n([{armado: {cumple: true}}]), 'REVISAR');
  assert.equal(n([{armado: {cumple: false}}]), 'NO_USAR');
  assert.equal(n([{}]), 'BORRADOR');
  assert.equal(n([{armado: {cumple: true}}], [], null), 'BORRADOR');
  assert.equal(n([], [{tipo: 'VCH', eje: '', secundaria: {cumple: true}}]), 'REVISAR');
  assert.equal(n([], [{tipo: 'VCH', eje: '', secundaria: {cumple: false}}]), 'NO_USAR');
  assert.equal(n([], [{tipo: 'VCH', eje: ''}]), 'BORRADOR');
});

test('dos ejes distintos con el mismo nombre no se confunden (ni se parte el que está leído dos veces)', () => {
  const v = (nombre, y) => ({nombre, p: {x: 0, y}, q: {x: 20, y}, radio: 0.3}), h = (nombre, x) => ({nombre, p: {x, y: 0}, q: {x, y: 30}, radio: 0.3});
  const ejes = [v('8', 25), v('10', 18), v('14', 12), v('14', 0), h('A', 0), h('C', 5)];
  assert.deepEqual(distinguirRepetidos(ejes), [{nombre: '14', nuevos: ['14A']}]);
  assert.deepEqual(ejes.map((e) => e.nombre), ['8', '10', '14', '14A', 'A', 'C'], 'el cercano a los demás conserva el nombre');
  const doble = [v('8', 25), v('14', 12), v('14', 12.2)];
  assert.deepEqual(distinguirRepetidos(doble), []);
  const cruzados = [v('1', 0), h('1', 0), v('2', 5)];
  assert.deepEqual(distinguirRepetidos(cruzados), [], 'un 1 horizontal y otro vertical no son el mismo problema');
});
