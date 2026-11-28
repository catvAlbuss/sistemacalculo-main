import test from 'node:test';
import assert from 'node:assert/strict';
import {identificarPlano, mensajeTipoDePlano} from '../../resources/js/ingenieria/lectura/tipoDePlano.js';
import {columnasDesdePostes} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {cota, escalonarCadena, L} from '../../resources/js/ingenieria/cad/primitives.js';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';

const linea = (capa, n = 1) => Array.from({length: n}, (_, i) => ({tipo: 'linea', capa, puntos: [{x: i, y: 0}, {x: i, y: 1}]}));
const texto = (t) => ({tipo: 'texto', capa: 'TEXTOS', texto: t, centro: {x: 0, y: 0}});

test('a beam schedule with Mexican rebar notation is recognized and explained, not answered with "no axes found"', () => {
  const items = [...linea('ARMADO DE TRABES', 120), ...linea('Croquis Trabes', 100), ...['EST#2@20cm.', '2#4', '3#5', 'C1', 'EST#3@20cm.', '4#5'].map(texto)];
  const id = identificarPlano(items, {vistas: []});
  assert.equal(id.tipo, 'detalleRefuerzo');
  const m = mensajeTipoDePlano(id);
  assert.match(m, /cuadro o detalle de refuerzo/);
  assert.match(m, /notación del acero es la mexicana/);
  assert.match(m, /abre la planta de arquitectura/);
});

test('architecture, finished structure sheets and a file with both are told apart (titles weigh more than line counts)', () => {
  const arq = identificarPlano([...linea('MUROS', 400), ...linea('MOBILIARIO', 3000), ...['DORMITORIO', 'COCINA', 'SS.HH', 'NPT +0.15'].map(texto)], {vistas: [{titulo: 'PLANTA PRIMER NIVEL'}]});
  assert.equal(arq.tipo, 'arquitectura');
  const est = identificarPlano([...linea('VIGAS', 300), ...linea('ACERO', 200), ...["F'C=210 KG/CM2", 'CUADRO DE COLUMNAS'].map(texto)], {vistas: [{titulo: 'PLANO DE CIMENTACION'}, {titulo: 'ALIGERADO'}]});
  assert.equal(est.tipo, 'estructuras');
  const mixto = identificarPlano([...linea('MUROS', 300), ...linea('VIGAS', 300), ...['DORMITORIO', "F'C=210"].map(texto)], {vistas: [{titulo: 'PLANTA PRIMER NIVEL'}, {titulo: 'PLANO DE CIMENTACION'}]});
  assert.equal(mixto.tipo, 'mixto');
  // Una «losa deportiva» de la arquitectura no es una losa estructural.
  assert.equal(identificarPlano([...linea('MUROS', 50), ...['PATIO', 'AULA'].map(texto)], {vistas: [{titulo: 'LOSA DEPORTIVA'}]}).tipo, 'arquitectura');
  assert.equal(identificarPlano([], {vistas: []}).tipo, 'desconocido');
});

test('posts of a light structure become concrete columns with the section the engineer gave, at the same crossings', () => {
  const postes = [{eje: 'A/1', x: 0, y: 0, b: 0.15, h: 0.15, capa: '.'}, {eje: 'B/1', x: 4, y: 0, b: 0.15, h: 0.15, capa: '.'}, {eje: 'A/2', x: 0, y: 5, b: 0.15, h: 0.15, capa: '.'}];
  const {columnas, tipos} = columnasDesdePostes(postes, {b: 0.25, h: 0.30});
  assert.equal(columnas.length, 3);
  assert.deepEqual(columnas.map((c) => c.eje), ['A/1', 'B/1', 'A/2']);
  assert.ok(columnas.every((c) => c.b === 0.25 && c.h === 0.30 && c.contorno.length === 4 && c.desdePoste));
  assert.equal(tipos.length, 1);
  assert.equal(tipos[0].cantidad, 3);
  assert.deepEqual(rutaDirecta('columnas de 0.25x0.30 en todos los cruces'), {tool: 'plano_estructuras', args: {columnas_en_cruces: '0.25x0.30'}});
  assert.deepEqual(rutaDirecta('pon columnas de 0,30 x 0,30 en los postes').args, {columnas_en_cruces: '0.30x0.30'});
  assert.equal(rutaDirecta('las columnas de 0.30x0.30 estan bien'), null);
});

test('chained dimensions with short spans: a number that would sit on its neighbour steps out, the lines stay', () => {
  const h = 0.1;
  const cadena = [[0, 0.13], [0.13, 0.43], [0.43, 4.43]].map(([a, b]) => cota(L.COTAS_E, [a, 0], [b, 0], 0, h));
  const sale = escalonarCadena(cadena);
  const textos = sale.filter((q) => q.type === 'text');
  assert.equal(textos.length, 3);
  assert.equal(sale.filter((q) => q.type === 'line').length, cadena.flat().filter((q) => q.type === 'line').length);
  // 0.13 y 0.30 chocaban: el segundo sube un escalón; el de 4.00, con espacio, queda en su sitio.
  assert.ok(Math.abs(textos[1].at[1] - textos[0].at[1]) >= 1.2 * h);
  assert.equal(textos[2].at[1], textos[0].at[1]);
});
