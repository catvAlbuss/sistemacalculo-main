// Lo que cambia con el tipo de cimentación y el metrado de columnetas piso por piso.
import test from 'node:test';
import assert from 'node:assert/strict';
import {altoCimientoCorrido, varillasPorCaraColumneta, armadoDelDespacho} from '../../resources/js/ingenieria/criterios/porCimentacion.js';
import {cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

const rect = (b, h) => [{x: 0, y: 0}, {x: b, y: 0}, {x: b, y: h}, {x: 0, y: h}];
const col = (tipo, b, h) => ({tipo, contorno: rect(b, h), b, h, forma: 'rectangular', x: b / 2, y: h / 2, area: b * h, espesor: Math.min(b, h)});
const partida = (met, item) => met.partidas.find((p) => p.item === item);
const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} ≠ ${b}`);

test('cimiento corrido y columnetas según platea o zapatas', () => {
  assert.equal(altoCimientoCorrido('platea'), 0.8);
  assert.equal(altoCimientoCorrido('zapatas'), 0.7);
  assert.equal(varillasPorCaraColumneta(0.25, 'zapatas'), 2);
  assert.ok(varillasPorCaraColumneta(0.6, 'zapatas') > 2);
});

test('armado del despacho: solo con zapatas y nunca bajo el 1 % de la E.060', () => {
  const a = armadoDelDespacho({b: 0.4, h: 0.4, forma: 'rectangular'}, 'zapatas');
  assert.equal(a.texto, '8Ø3/4" + 2Ø5/8"');
  assert.ok(a.As >= 0.01 * 1600 && a.modulos >= 3);
  assert.equal(armadoDelDespacho({b: 0.4, h: 0.4, forma: 'rectangular'}, null), null);
  assert.equal(armadoDelDespacho({b: 0.6, h: 0.6, forma: 'rectangular'}, 'zapatas'), null);
});

test('cuadro con dos diámetros: un renglón por diámetro y estribo interior', () => {
  const q = cuadroColumnas([col('C2', 0.4, 0.4)], {tipoCimentacion: 'zapatas'});
  assert.equal(q.filas[0].varillas, 10);
  assert.equal(q.filas[0].piezas.filter((p) => p.tipo === 'estribo').length, 2);
  const textos = q.contenido.primitivas.filter((p) => p.type === 'text').map((p) => p.value);
  assert.ok(textos.includes('4Ø3/4"') && textos.includes('2Ø5/8"'));
  assert.ok(!textos.some((t) => /\d\+\d/.test(t)), 'sin etiqueta larga encimada');
});

const modelo = (x = {}) => ({niveles: 2, techo: 6, entrepisos: [3], vigaPeralte: 0.5, columnas: [], plantas: [], vigas: [], cimentacion: {tipo: 'zapatas', zapatas: []},
  columnetas: [{codigo: 'pa', b: 0.25, h: 0.13}, {codigo: 'pa', b: 0.25, h: 0.13, juntoVentana: true}], ...x});
const volumen = (m) => partida(metradoEstructuras(m), '02.03.08.01');

test('columnetas por piso: sin planta leída se repite el 1er piso, también la junto a ventana', () => {
  const p = volumen(modelo());
  cerca(p.total, 0.25 * 0.13 * 2 * (2.5 + 1.3), 0.01, 'dos pisos');
  assert.ok(p.filas.every((f) => f.simil === 2));
});

test('columnetas por piso: cada planta leída aporta las suyas y una leída a medias no', () => {
  const arriba = Array.from({length: 5}, () => ({codigo: 'pa', b: 0.25, h: 0.13}));
  const leida = volumen(modelo({muroPorNivel: {2: 1.4}, columnetasPorNivel: {2: arriba}}));
  assert.equal(leida.filas.reduce((s, f) => s + f.simil, 0), 7);
  assert.ok(leida.filas.some((f) => /2° piso/.test(f.descripcion)));
  const aMedias = volumen(modelo({muroPorNivel: {2: 0.3}, columnetasPorNivel: {2: arriba}}));
  assert.equal(aMedias.filas.reduce((s, f) => s + f.simil, 0), 4);
  const azotea = volumen(modelo({columnetasAzotea: arriba}));
  assert.ok(azotea.filas.some((f) => /parapeto de azotea/.test(f.descripcion) && f.alto === 0.8));
});
