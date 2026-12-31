import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compararUso, peralteQueCumple, planDeArreglos, seccionPorAxial} from '../../resources/js/ingenieria/agente/resolverPendientes.js';
import {pideResolver} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {columnasConCambios} from '../../resources/js/ingenieria/agente/cambiosElementos.js';
import {conAceroPedido} from '../../resources/js/ingenieria/criterios/porCimentacion.js';
import {planoPortico} from '../../resources/js/ingenieria/planos/porticoPlano.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';

const parte = (elemento, estado, detalle = '', accion = '') => ({elemento, estado, detalle, accion});

test('el pedido de resolver se entiende sin IA y no se confunde con otros', () => {
  for (const t of ['soluciona las advertencias', 'resuelve los errores', 'arregla lo que no cumple', 'corrige los pendientes', 'cuales son las advertencias', 'deshaz los arreglos']) assert.ok(pideResolver(t), t);
  for (const t of ['arregla los textos encimados', 'por que hay advertencias', 'corrige la viga del eje 2 a 0.30x0.60', 'genera las laminas', 'corrige el metrado', 'cambia la columna c1']) assert.ok(!pideResolver(t), t);
});

test('una viga que no pasa crece de 5 en 5 cm hasta cumplir; una que no puede, lo dice', () => {
  const v = {b: 0.25, h: 0.3, largo: 6, calculo: {neg: [14, 14], pos: [9], V: [12]}, armado: {cumple: false}};
  const h = peralteQueCumple(v);
  assert.ok(h > 0.3 && h <= 1 && Math.abs(h * 20 - Math.round(h * 20)) < 1e-9, `${h}`);
  assert.equal(peralteQueCumple({...v, calculo: {neg: [900], pos: [900], V: [900]}}), null);
  assert.equal(peralteQueCumple({b: 0.25, h: 0.3}), null);
});

test('la sección por carga axial cubre la razón y crece por el lado corto', () => {
  const s = seccionPorAxial({b: 0.3, h: 0.5}, 1.4);
  assert.ok(s.b * s.h >= 0.3 * 0.5 * 1.4 && s.b > 0.3);
  assert.equal(seccionPorAxial({b: 0, h: 0.5}, 1.4), null);
});

test('la norma con un solo arreglo va sola; con dos, elige el ingeniero; el dato se pide', () => {
  const modelo = {columnas: [{tipo: 'C1', eje: 'A/1', b: 0.3, h: 0.5, forma: 'rectangular'}], axialColumnas: [{tipo: 'C1', cumple: false, razon: 1.3, acero: {As: 40}}]};
  const p = planDeArreglos({modelo, uso: {partes: [parte('Columnetas en muros largos', 'no cumple'), parte('Carga axial de columnas', 'no cumple'), parte('Hz y Df', 'supuesto'), parte('Algo nuevo', 'no cumple', 'x', 'y')]}});
  assert.equal(p.auto.length, 1);
  assert.deepEqual(p.decision[0].opciones.map((o) => o.con), ['acero', 'seccion']);
  assert.equal(p.dato[0].elemento, 'Hz y Df');
  assert.equal(p.abierto[0].elemento, 'Algo nuevo', 'lo que no sabe resolver no se calla');
});

test('solo cuenta como resuelto lo que bajó al volver a evaluar', () => {
  const c = compararUso({partes: [parte('Vigas', 'no cumple'), parte('Platea', 'no cumple')]}, {partes: [parte('Vigas', 'cumple'), parte('Platea', 'no cumple'), parte('Nudos', 'no cumple')]});
  assert.deepEqual([c.resueltas, c.siguen.map((x) => x.elemento), c.nuevas.map((x) => x.elemento)], [['Vigas'], ['Platea'], ['Nudos']]);
});

test('el acero pedido nunca baja del que ya tiene ni entra apretado', () => {
  const base = {n: 8, As: 15.84, texto: '8Ø5/8"'}, c = {b: 0.4, h: 0.4, forma: 'rectangular'};
  assert.ok(conAceroPedido({...c, aceroPedido: 30}, base).As >= 30);
  assert.equal(conAceroPedido({...c, aceroPedido: 10}, base), base);
  assert.equal(conAceroPedido({...c, aceroPedido: 400}, base), base);
});

test('sin láminas la habilidad lo dice en vez de inventar', async () => {
  const r = await SKILLS.find((s) => s.name === 'resolver_pendientes').run({}, {memoria: {}});
  assert.equal(r.ok, false);
});

// Placas de 1.00 m de ancho y el muro por su cara, a 0.43 m del eje (VINCHOS 11).
const placa = (x, n) => ({contorno: [{x: x - 0.2, y: -0.5}, {x: x + 0.2, y: -0.5}, {x: x + 0.2, y: 0.5}, {x: x - 0.2, y: 0.5}], nodo: {x, y: 0}, x, y: 0, eje: `1/${n}`, tipo: 'P1', forma: 'rectangular', b: 0.4, h: 1});
const columneta = (x, y) => ({x, y, b: 0.2, h: 0.13, codigo: 'pa', contorno: [{x: x - 0.1, y: y - 0.07}, {x: x + 0.1, y: y - 0.07}, {x: x + 0.1, y: y + 0.07}, {x: x - 0.1, y: y + 0.07}]});
const portico = (columnetas) => planoPortico({eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 9, y: 0}}, columnas: [placa(0, 'A'), placa(8, 'B')], viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1, peralte: 0.6}, altura: 3, columnetas});

test('la columneta del muro que va por la cara de la placa es de ese pórtico', () => {
  assert.equal(portico([columneta(4, 0.43)]).modelo.columnetas.length, 1);
  assert.equal(portico([columneta(4, 0.9)]).modelo.columnetas.length, 0, 'fuera del ancho de las placas es de otro muro');
});

test('sobre un paso sin puerta del hastial siguen las dos soleras; bajo techo plano, no', () => {
  const cols = [columneta(3, 0), columneta(5, 0)], muros = {1: [{a: {x: 0, y: 0}, b: {x: 3, y: 0}}, {a: {x: 5, y: 0}, b: {x: 8, y: 0}}]};
  const base = {eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 9, y: 0}}, columnas: [placa(0, 'A'), placa(8, 'B')], viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1, peralte: 0.6}, altura: 3.2, columnetas: cols, muros};
  const enPaso = (p) => p.modelo.vsa.filter((v) => v.largo > 1.7 && v.largo < 2.1).length;
  assert.equal(enPaso(planoPortico({...base, cumbrera: {a: {x: 4, y: -5}, d: {x: 0, y: 1}}, pendiente: 0.4})), 2);
  assert.equal(enPaso(planoPortico(base)), 0);
});

test('en un cruce con columna y núcleo, el cambio de sección es solo de la columna', () => {
  const rect = (x0, y0, b, h) => [{x: x0, y: y0}, {x: x0 + b, y: y0}, {x: x0 + b, y: y0 + h}, {x: x0, y: y0 + h}];
  const de = (x0, y0, b, h, eje, clase) => ({contorno: rect(x0, y0, b, h), x: x0 + b / 2, y: y0 + h / 2, b, h, eje, clase, forma: 'rectangular', nodo: {x: x0 + b / 2, y: y0 + h / 2}});
  const cols = [de(0, 0, 0.4, 0.85, '2/B', 'columna'), de(0.4, 0, 2.45, 3.3, '2/B', 'placa'), de(6, 0, 0.4, 0.6, '2/C', 'columna')];
  const r = columnasConCambios(cols, [{elemento: 'columna', cruces: ['2/B'], b: 0.5, h: 0.85}, {elemento: 'acero_columna', cruces: ['2/B'], As: 69}]);
  assert.deepEqual(r.map((c) => [c.b, c.h]), [[0.5, 0.85], [2.45, 3.3], [0.4, 0.6]]);
  assert.deepEqual(r.map((c) => c.aceroPedido), [69, undefined, undefined]);
});
