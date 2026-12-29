// Paso 2: el ingeniero confirma lo leído (ejes, columnas, muros, vanos, niveles) antes de diseñar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dudasDeLectura, firmaDeLectura, marcasDeLectura, modeloDeLectura, textoDeLectura, vanosDeMuros} from '../../resources/js/ingenieria/lectura/modeloLectura.js';

const caja = (x, y, b, h) => [{x: x - b / 2, y: y - h / 2}, {x: x + b / 2, y: y - h / 2}, {x: x + b / 2, y: y + h / 2}, {x: x - b / 2, y: y + h / 2}];
const col = (eje, x, y, b = 0.4, h = 0.4, tipo = 'C1') => ({eje, tipo, b, h, x, y, contorno: caja(x, y, b, h)});
const muro = (x0, y0, x1, y1, espesor = 0.13) => ({a: {x: x0, y: y0}, b: {x: x1, y: y1}, espesor});
const estructura = (extra = {}) => ({titulo: 'PRIMER NIVEL', ejesNombrados: [{nombre: 'B'}, {nombre: 'A'}, {nombre: '10'}, {nombre: '2'}],
  columnas: [col('2/A', 0, 0), col('2/B', 5, 0), col('10/A', 0, 4), col('10/B', 5, 4)], listaColumnetas: [{x: 2, y: 0, b: 0.13, h: 0.2, contorno: caja(2, 0, 0.13, 0.2)}], ...extra});

test('vanos: el hueco entre dos tramos alineados; con una columna en medio no es vano', () => {
  const v = vanosDeMuros([muro(0, 0, 2, 0), muro(2.9, 0, 5, 0), muro(5.2, 0, 9, 0), muro(20, 0, 25, 0)]);
  assert.deepEqual(v.map((x) => x.ancho), [0.9]);
  assert.deepEqual(vanosDeMuros([muro(0, 0, 2, 0), muro(2.9, 0, 5, 0)], [{x: 2.45, y: 0, b: 0.9, h: 0.4}]), []);
  assert.equal(vanosDeMuros([muro(3, 0, 3, 2), muro(3, 5, 3, 3)])[0].ancho, 1, 'vertical y dibujado al revés');
});

test('modelo: ejes en orden, la cara de una placa no es un muro y las dudas dicen dónde', () => {
  const m = modeloDeLectura({estructura: estructura(), muros: [muro(0.3, 0, 4.7, 0), muro(-0.1, 0, 0.1, 0, 0.4), muro(0, 0.3, 0, 3.7, 0.5)], niveles: 3,
    plantas: [{nivel: 2, titulo: '2° NIVEL', lectura: {columnas: [col('A/2', 0, 0), col('2/B', 5, 0), col('10/A', 0, 4), col('10/C', 9, 4)]}}]});
  assert.deepEqual(m.ejes, ['2', '10', 'A', 'B']);
  assert.equal(m.muros.length, 2);
  const t = m.dudas.map((d) => d.texto).join('\n');
  assert.match(t, /muro de 0\.50 m/);
  assert.match(t, /no están en la planta base: 10\/C/);
  assert.match(t, /no encontré las columnas de 10\/B/);
  assert.match(t, /3 niveles y solo encontré plantas hasta el 2°/);
  assert.match(textoDeLectura(m), /Columnas y placas: 4 — C1 0\.40x0\.40 \(4\)/);
  assert.equal(marcasDeLectura(m).filter((p) => p.type === 'circle').length, 1, 'solo se marca lo que tiene lugar');
});

test('una lectura limpia no inventa dudas; la firma cambia solo si cambia la lectura', () => {
  const de = (e) => modeloDeLectura({estructura: e, muros: [muro(0.3, 0, 4.7, 0)], niveles: 1});
  assert.deepEqual(dudasDeLectura(de(estructura())), []);
  assert.equal(firmaDeLectura(de(estructura())), firmaDeLectura(de(estructura())));
  assert.notEqual(firmaDeLectura(de(estructura())), firmaDeLectura(de(estructura({columnas: [col('2/A', 0, 0, 0.4, 0.6), col('2/B', 5, 0), col('10/A', 0, 4), col('10/B', 5, 4)]}))));
});

test('lo que dibuja el agente va PorCapa aunque el plano tenga otro color actual', async () => {
  const dm = await import('@mlightcad/data-model');
  const {createDrawingContext} = await import('../../resources/js/ingenieria/cad/drawingContext.js');
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  const porBloque = new dm.AcCmColor();
  porBloque.colorIndex = 0;
  db.cecolor = porBloque;
  const ctx = createDrawingContext({getDatabase: () => db, dm, afterDraw: () => {}});
  ctx.draw([{type: 'line', layer: 'E-VERIFICACION-OK', a: [0, 0], b: [1, 1]}, {type: 'line', layer: 'E-VERIFICACION-OK', a: [0, 0], b: [2, 1], color: 1}], 'x', {unitsPerMeter: 1});
  assert.deepEqual(db.tables.blockTable.modelSpace.newIterator().toArray().map((e) => e.color.colorIndex), [256, 1]);
});
