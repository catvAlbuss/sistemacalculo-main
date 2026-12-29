import test from 'node:test';
import assert from 'node:assert/strict';
import {continuarColumnas} from '../../resources/js/ingenieria/lectura/continuidadColumnas.js';
import {quitarNucleos, voladosDesdePlanta} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {planoCimentacion, fachadasEnVolado, planoTabiqueria, dentroPoligono} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';

const rect = (x0, y0, x1, y1) => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
const col = (eje, nx, ny, b, h, tipo, extra = {}) => ({eje, nodo: {x: nx, y: ny}, x: nx, y: ny, b, h, area: b * h, forma: 'rectangular', clase: 'columna', tipo, espesor: Math.min(b, h), bloque: 0, contorno: rect(nx - b / 2, ny - h / 2, nx + b / 2, ny + h / 2), ...extra});

test('un muro de 0.13 leído como placa sigue siendo la columna de abajo', () => {
  const base = [col('1/A', 0, 0, 0.6, 0.4, 'C1'), col('1/B', 5, 0, 0.6, 0.4, 'C1')];
  const piso = [col('1/A', 100, 50, 0.57, 0.13, 'PL3', {clase: 'placa'}), col('1/B', 105, 50, 0.6, 0.4, 'C1')];
  const r = continuarColumnas(base, piso);
  assert.deepEqual(r.corregidas, ['1/A']);
  assert.deepEqual([r.columnas[0].tipo, r.columnas[0].b, r.columnas[0].x, r.columnas[0].y], ['C1', 0.6, 100, 50]);
  assert.equal(r.columnas[0].contorno[0].x, 99.7);
  assert.equal(piso[0].tipo, 'PL3', 'no cambia la lectura recibida');
});

test('la misma sección lleva el mismo nombre y una distinta no repite uno usado', () => {
  const base = [col('1/A', 0, 0, 0.6, 0.4, 'C1'), col('1/B', 5, 0, 0.3, 0.3, 'C2')];
  const r = continuarColumnas(base, [col('1/A', 0, 0, 0.5, 0.5, 'C1'), col('1/B', 5, 0, 0.3, 0.3, 'C2')]);
  assert.deepEqual(r.columnas.map((c) => c.tipo), ['C3', 'C2']);
  assert.deepEqual(r.corregidas, []);
});

test('un muro sin columna debajo no se inventa', () => {
  const r = continuarColumnas([col('1/B', 5, 0, 0.6, 0.4, 'C1')], [col('1/A', 0, 0, 0.57, 0.13, 'PL1')]);
  assert.equal(r.corregidas.length, 0);
  assert.equal(r.columnas[0].b, 0.57);
});

test('la losa no pasa por dentro de una placa en U', () => {
  const U = [{x: 2, y: 2}, {x: 4.4, y: 2}, {x: 4.4, y: 2.3}, {x: 2.3, y: 2.3}, {x: 2.3, y: 4.7}, {x: 4.4, y: 4.7}, {x: 4.4, y: 5}, {x: 2, y: 5}];
  const placa = {forma: 'U', clase: 'placa', b: 2.4, h: 3, espesor: 0.3, contorno: U};
  const celda = {P: rect(0, 0, 8, 7), tipo: 'aligerada', motivo: null, dir: 'u'};
  const r = quitarNucleos([celda], [placa], {x: 1, y: 0}, {x: 0, y: 1});
  const area = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const hueco = r.filter((c) => c.tipo === 'abertura');
  assert.equal(hueco.length, 1);
  assert.ok(Math.abs(area(hueco[0].P) - 7.2) < 1e-6);
  assert.ok(Math.abs(r.reduce((s, c) => s + area(c.P), 0) - 56) < 1e-6, 'las franjas cubren el resto del paño');
  // Una U chica (sin caja por dentro) no abre la losa.
  assert.equal(quitarNucleos([celda], [{...placa, b: 1.2}], {x: 1, y: 0}, {x: 0, y: 1}).length, 1);
});

const planta = (n, paso) => ({columnas: Array.from({length: n * n}, (_, i) => col(`${(i % n) + 1}/${String.fromCharCode(65 + Math.floor(i / n))}`, (i % n) * paso, Math.floor(i / n) * paso, 0.4, 0.4, 'C1', {id: `C${i}`, at: paso * paso})), ejes: Array.from({length: n}, (_, i) => [{nombre: `${i + 1}`, p: {x: i * paso, y: -1}, q: {x: i * paso, y: n * paso}}, {nombre: String.fromCharCode(65 + i), p: {x: -1, y: i * paso}, q: {x: n * paso, y: i * paso}}]).flat()});
const cimentar = (pisos, tipo, extra = {}) => planoCimentacion({lectura: planta(4, 5), items: [], caja: {x0: -1, y0: -1, x1: 16, y1: 16}}, {tipo, pisos, qadm: 15, ...extra});

test('zapatas que no pidió el ingeniero: platea si ocupan más de media planta', () => {
  assert.equal(cimentar(2, 'zapatas_si_caben').tipo, 'zapatas');
  const r = cimentar(9, 'zapatas_si_caben');
  assert.equal(r.tipo, 'platea');
  assert.match(r.avisos[0], /ocuparían el \d+ % de la planta: usé platea/);
  assert.equal(cimentar(9, 'zapatas').tipo, 'zapatas', 'si las pidió, se respetan');
});

test('sin Hz que cumpla todo, la platea queda sin fallas de resistencia y lo dice', () => {
  const r = planoCimentacion({lectura: planta(4, 4), items: [], caja: {x0: -1, y0: -1, x1: 13, y1: 13}}, {tipo: 'platea', pisos: 9, qadm: 15});
  assert.match(r.avisos.join('\n'), /La platea NO cumple/);
  assert.doesNotMatch(r.avisos.find((a) => /NO cumple/.test(a)), /punzonamiento|cortante/);
});

test('la fachada en volado se lee de sus columnetas alineadas; una suelta no es volado', () => {
  const l = planta(3, 5), cta = (x, y) => ({x, y, b: 0.2, h: 0.13, contorno: rect(x - 0.1, y - 0.065, x + 0.1, y + 0.065)});
  const lectura = {...l, columnetas: [0, 3, 6, 9.5].map((x) => cta(x, 11.13))};
  assert.deepEqual(voladosDesdePlanta({lectura, items: []}), [{lado: 'v1', ancho: 1}]);
  assert.deepEqual(voladosDesdePlanta({lectura: {...l, columnetas: [cta(2, 11.1)]}, items: []}), []);
  assert.deepEqual(fachadasEnVolado({...l, columnetas: undefined}), []);
});

test('códigos de columneta y nombres: ninguno queda bajo el relleno de una columna', () => {
  const caja = (x, y, b, h) => [{x: x - b / 2, y: y - h / 2}, {x: x + b / 2, y: y - h / 2}, {x: x + b / 2, y: y + h / 2}, {x: x - b / 2, y: y + h / 2}];
  const col = (tipo, x, y, b = 0.4, h = 0.4) => ({tipo, eje: `${y > 2 ? 2 : 1}/${x > 2 ? 'B' : 'A'}`, nodo: {x, y}, x, y, b, h, contorno: caja(x, y, b, h)});
  const columnas = [col('C1', 0, 0), col('C1', 5, 0), col('C1', 0, 4), col('C1', 5, 4), col('PL1', 0.05, 0.6, 0.25, 1.6)];
  const columnetas = [{x: 0.3, y: 4, b: 0.2, h: 0.13, contorno: caja(0.3, 4, 0.2, 0.13)}, {x: 4.7, y: 0, b: 0.2, h: 0.13, contorno: caja(4.7, 0, 0.2, 0.13)}, {x: -0.32, y: 0, b: 0.2, h: 0.13, contorno: caja(-0.32, 0, 0.2, 0.13)}];
  const ejes = [{nombre: 'A', p: {x: 0, y: -2}, q: {x: 0, y: 6}}, {nombre: 'B', p: {x: 5, y: -2}, q: {x: 5, y: 6}}, {nombre: '1', p: {x: -2, y: 0}, q: {x: 7, y: 0}}, {nombre: '2', p: {x: -2, y: 4}, q: {x: 7, y: 4}}];
  const {contenido} = planoTabiqueria({lectura: {ejes, columnas, columnetas}, items: []});
  const textos = contenido.primitivas.filter((p) => p.type === 'text' && /^(p[a-z]|C1|PL1)$/.test(p.value));
  assert.equal(textos.length, 8);
  for (const t of textos) assert.ok(!columnas.some((c) => dentroPoligono({x: t.at[0], y: t.at[1]}, c.contorno)), `${t.value} en ${t.at}`);
});
