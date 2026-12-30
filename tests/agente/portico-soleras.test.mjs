// Vigas soleras del pórtico como las dibuja el ingeniero (VINCHOS 1, 11 y 14; ILO 2, 5 y 8): coronan el muro ciego y el
// alféizar de la ventana, que sube libre hasta la viga con la altura del cuadro de la arquitectura.
import test from 'node:test';
import assert from 'node:assert/strict';
import {planoPortico, vanosDesdeArquitectura} from '../../resources/js/ingenieria/planos/porticoPlano.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {L} from '../../resources/js/ingenieria/cad/primitives.js';

const col = (x, n) => ({contorno: [{x: x - 0.15, y: -0.15}, {x: x + 0.15, y: -0.15}, {x: x + 0.15, y: 0.15}, {x: x - 0.15, y: 0.15}], nodo: {x, y: 0}, x, y: 0, eje: `1/${n}`, tipo: 'C2', forma: 'rectangular'});
const base = {eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 6, y: 0}}, columnas: [col(0, '7'), col(5, '9')], altura: 3.2, viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1.5, peralte: 0.6}};
const bandas = (p) => p.contenido.primitivas.filter((q) => q.type === 'pline' && q.layer === L.VIGAS && q.closed && q.points.length === 4 && Math.abs(Math.abs(q.points[0][1] - q.points[3][1]) - 0.2) < 1e-6);

test('window sill, width and height are read from the small table beside its code, also when rotated', () => {
  const t = (texto, x, y) => ({tipo: 'texto', texto, centro: {x, y}, alto: 0.1});
  const recta = [t('V-4', 0, 0), t('2.10', 0.44, -0.01), t('2.14', 0.02, -0.17), t('0.61', 0.44, -0.18)];
  assert.deepEqual((({alfeizar, ancho, alto}) => [alfeizar, ancho, alto])(vanosDesdeArquitectura(recta)[0]), [2.1, 2.14, 0.61]);
  const girada = [t('V-22', 0, 0), t('2.10', 0, 0.53), t('3.15', 0.17, 0.01), t('0.63', 0.17, 0.53)];
  assert.deepEqual((({alfeizar, ancho, alto}) => [alfeizar, ancho, alto])(vanosDesdeArquitectura(girada)[0]), [2.1, 3.15, 0.63]);
  assert.equal(vanosDesdeArquitectura([t('V-9', 0, 0)])[0].alfeizar, undefined, 'without a table nothing is invented');
});

test('a blank wall is crowned by one solera right below the beam', () => {
  const p = planoPortico(base), [b] = bandas(p);
  assert.deepEqual(p.modelo.vsa.map((v) => [v.nombre, v.largo]), [['muro', 4.7]]);
  assert.ok(Math.abs(b.points[0][1] - (3.2 - 0.5 - 0.025)) < 1e-6, `top at ${b.points[0][1]}`);
});

test('a window has its solera on the sill and stays open up to the beam', () => {
  const v = {tipo: 'ventana', nombre: 'V-4', p: {x: 2.5, y: 0}, alcance: 1.2, alfeizar: 2.1, ancho: 4.7, alto: 0.6};
  const p = planoPortico({...base, vanos: [v]}), [b] = bandas(p);
  assert.equal(Math.max(...b.points.map((q) => q[1])), 2.1);
  assert.equal(p.modelo.dinteles.length, 0);
  assert.deepEqual(p.ventanasSinAltura, []);
  assert.deepEqual(planoPortico({...base, vanos: [{...v, alfeizar: undefined, ancho: undefined, alto: undefined}]}).ventanasSinAltura, ['V-4'], 'unknown sill is reported as an assumption');
});

test('a window narrower than its panel keeps its own width and the wall beside it', () => {
  const p = planoPortico({...base, vanos: [{tipo: 'ventana', nombre: 'V-32', p: {x: 2.5, y: 0}, alcance: 1.2, alfeizar: 0, ancho: 1.1, alto: 2}]});
  const w = p.contenido.primitivas.find((q) => q.type === 'pline' && q.layer === L.LAMINA && q.closed);
  const xs = w.points.map((q) => q[0]);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1.1) < 1e-6);
  assert.deepEqual(p.modelo.vsa.map((v) => v.nombre), ['muro', 'muro'], 'floor-to-ceiling window has no sill solera');
});

test('a tall gable gets a second solera at eave level', () => {
  const p = planoPortico({...base, altura: 5, columnas: [col(0, '7'), col(10, '9')], eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 11, y: 0}}, cumbrera: {a: {x: 5, y: 0}, d: {x: 0, y: 1}}, pendiente: 0.45});
  assert.equal(p.modelo.vsa.filter((v) => v.hastial).length, 1);
  assert.equal(p.modelo.vsa.length, 2);
});

test('the drawn window decides its place and direction, not the distance of its code', () => {
  const t = (texto, x, y) => ({tipo: 'texto', texto, centro: {x, y}, alto: 0.1}), raya = (a, b) => ({tipo: 'linea', capa: 'A-GLAZ', puntos: [{x: a[0], y: a[1]}, {x: b[0], y: b[1]}]});
  // Código a 1.6 m del eje 1; la ventana, sobre él, de 1.5 m.
  const items = [t('V-9', 2, 1.6), t('1.20', 2.44, 1.59), t('1.50', 2.02, 1.43), t('1.50', 2.44, 1.42), raya([1, 0.06], [2.5, 0.06]), raya([1, -0.06], [2.5, -0.06])];
  const [v] = vanosDesdeArquitectura(items);
  assert.ok(Math.abs(v.p.x - 1.75) < 1e-6 && Math.abs(v.p.y) < 1e-6 && Math.abs(Math.abs(v.u.x) - 1) < 1e-6);
  assert.ok(planoPortico({...base, vanos: [v]}).vanos.includes('V-9'));
  const cruzada = {...v, u: {x: 0, y: 1}};
  assert.ok(!planoPortico({...base, vanos: [cruzada]}).vanos.includes('V-9'), 'a window of the crossing wall is not drawn here');
});

test('a blank wall over 5 m without a columneta is reported and blocks the construction seal', () => {
  const largo = {...base, columnas: [col(0, '7'), col(8, '9')], eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 9, y: 0}}};
  assert.deepEqual(planoPortico(largo).murosLargos.map((m) => m.largo), [7.7]);
  assert.deepEqual(planoPortico(base).murosLargos, []);
  const estado = JSON.stringify(estadoDeUso({modelo: {cimentacion: {tipo: 'zapatas', hz: 0.6, df: 2}, murosSinColumneta: [{eje: 'F', largo: 9.97}]}, datos: {hz: '0.6', df: '2.00'}}));
  assert.match(estado, /eje F: 9\.97 m de muro sin columneta/);
});
