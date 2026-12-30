import test from 'node:test';
import assert from 'node:assert/strict';
import {vaciosConAspa} from '../../resources/js/ingenieria/lectura/vaciosConAspa.js';
import {planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {planoPortico, quitarTramo} from '../../resources/js/ingenieria/planos/porticoPlano.js';

const u = {x: 1, y: 0}, v = {x: 0, y: 1};
const linea = (x0, y0, x1, y1, capa = 'PROY') => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const aspa = (x0, y0, x1, y1) => [linea(x0, y0, x1, y1), linea(x0, y1, x1, y0)];
const columna = (x, y, eje, id) => ({id, tipo: 'C1', eje, x, y, b: 0.4, h: 0.4, area: 0.16, at: 12, forma: 'rectangular', clase: 'columna', nodo: {x, y},
  contorno: [{x: x - 0.2, y: y - 0.2}, {x: x + 0.2, y: y - 0.2}, {x: x + 0.2, y: y + 0.2}, {x: x - 0.2, y: y + 0.2}]});
// Tres vanos de 5 m (A–D) por uno de 6 (1–2); el salón ocupa de B a D.
const xs = {A: 0, B: 5, C: 10, D: 15}, ys = {1: 0, 2: 6};
const columnas = Object.entries(xs).flatMap(([a, x]) => Object.entries(ys).map(([n, y]) => columna(x, y, `${a}/${n}`, a + n)));
const ejes = [...Object.entries(xs).map(([nombre, x]) => ({nombre, p: {x, y: -2}, q: {x, y: 8}})), ...Object.entries(ys).map(([nombre, y]) => ({nombre, p: {x: -2, y}, q: {x: 17, y}}))];
const lectura = {ejes, columnas, columnetas: []};

test('aspa de doble altura: el rectángulo que cruzan las dos diagonales; ni ductos ni rampas ni una sola diagonal', () => {
  const puntos = columnas.flatMap((c) => c.contorno), leer = (items) => vaciosConAspa(items, {puntos, u, v});
  const [r, ...otros] = leer(aspa(5.2, 0.2, 14.8, 5.8));
  assert.equal(otros.length, 0);
  assert.ok(Math.abs(r.area - 9.6 * 5.6) < 0.01);
  assert.equal(leer(aspa(1, 1, 2.5, 2.5)).length, 0, 'ducto');
  assert.equal(leer([linea(0, 0, 10, 3), linea(0, 6, 10, 3)]).length, 0, 'flecha de rampa: se juntan, no se cruzan');
  assert.equal(leer([linea(5, 0, 15, 6)]).length, 0);
  assert.equal(leer(aspa(30, 0, 40, 6)).length, 0, 'fuera del edificio');
});

test('losa de entrepiso: en la doble altura no hay aligerado ni las vigas que la cruzan; en el techo sí', () => {
  const items = aspa(5.2, 0.2, 14.8, 5.8);
  const ver = (planta, conVacios) => planoAligerado({lectura, items, planta, conVacios}).modelo;
  const lleno = planoAligerado({lectura, items: [], planta: 'entrepiso'}).modelo, vacio = ver('entrepiso', true), techo = ver('techo', false);
  assert.deepEqual(vacio.sinViga, [{eje: 'C', entre: vacio.sinViga[0].entre}]);
  assert.equal(vacio.vigas.filter((q) => q.eje === 'C').length, 0);
  assert.ok(vacio.vigas.some((q) => q.eje === 'B') && vacio.vigas.some((q) => q.eje === 'D') && vacio.vigas.some((q) => q.eje === '1'), 'las del borde quedan');
  assert.ok(vacio.losa.vacios > 45, `vacío ${vacio.losa.vacios}`);
  assert.equal(techo.vigas.filter((q) => q.eje === 'C').length, lleno.vigas.filter((q) => q.eje === 'C').length);
  assert.ok(!(techo.losa.vacios > 0));
});

test('pórtico: el entrepiso sin viga queda abierto y sin ladrillo donde la planta no tiene muro', () => {
  const eje = ejes.find((e) => e.nombre === 'C'), cols = columnas.filter((c) => c.eje.startsWith('C/'));
  const fachada = [{a: {x: 0, y: 0.2}, b: {x: 0, y: 5.8}}];
  const dibujar = (extra) => planoPortico({eje, columnas: cols, entrepisos: [3.65], altura: 7.15, ...extra}).contenido.primitivas;
  const muros = (p) => p.filter((q) => q.type === 'hatch' && /BRSTD/.test(q.patron ?? '')).length;
  const base = dibujar({}), abierto = dibujar({muros: {1: fachada, 2: fachada}, sinViga: (nivel) => nivel === 0});
  assert.ok(muros(base) > 0);
  assert.equal(muros(abierto), 0);
  assert.ok(muros(dibujar({muros: {1: [{a: {x: 10, y: 0.2}, b: {x: 10, y: 5.8}}], 2: fachada}})) > 0, 'con muro en su eje sí lleva');
  const losa = (p) => p.filter((q) => q.type === 'text' && /LOSA E=/.test(q.value ?? '')).length;
  assert.equal(losa(base), 1);
  assert.equal(losa(abierto), 0);
});

test('quitar un tramo corta en las caras lo que pasa de largo y no toca otras capas ni otros niveles', () => {
  const capas = new Set(['V']), caja = {x0: 4, x1: 8, y0: 3, y1: 4, capas};
  const viga = {type: 'pline', layer: 'V', closed: true, points: [[0, 3.2], [12, 3.2], [12, 3.7], [0, 3.7]]};
  const r = quitarTramo([viga, {...viga, layer: 'M'}, {type: 'line', layer: 'V', a: [0, 3.5], b: [12, 3.5]}, {type: 'text', layer: 'V', at: [6, 3.5], h: 0.1, value: 'x'}, {type: 'line', layer: 'V', a: [5, 7], b: [6, 7]}], caja);
  const x = (p) => (p.points ?? [p.a, p.b]).map((q) => q[0]);
  assert.deepEqual(r.filter((p) => p.layer === 'V' && p.closed).map((p) => [Math.min(...x(p)), Math.max(...x(p))]), [[0, 4], [8, 12]]);
  assert.deepEqual(r.filter((p) => p.type === 'line').map((p) => x(p)), [[0, 4], [8, 12], [5, 6]]);
  assert.equal(r.filter((p) => p.type === 'text').length, 0);
  assert.equal(r.filter((p) => p.layer === 'M').length, 1);
});
