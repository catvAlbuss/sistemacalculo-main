import test from 'node:test';
import assert from 'node:assert/strict';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

// La viga de borde del alero solo se descuenta de la losa cuando el alero está dentro del área medida.
const losaDe = (niveles, vigas, losa) => metradoEstructuras({niveles, techo: 3, columnas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, zapatas: [], vigas: []},
  plantas: [{losas: 1, vigas, losa: {espesor: 0.2, panos: [], ...losa}}]}).partidas.find((p) => p.item === '02.03.11.02').total;
const eje = {tipo: 'V-101', eje: '8', b: 0.25, h: 0.4, largo: 4}, borde = {tipo: 'VCH', eje: '', b: 0.2, h: 0.2, largo: 3.15, enAlero: true};

test('caseta de un nivel (VINCHOS 14): el área no trae el alero y su viga de borde no se resta', () => {
  const losa = {areaBruta: 11.9, areaPanos: 9.02};
  assert.equal(losaDe(1, [eje, borde], losa), losaDe(1, [eje], losa));
});

test('techo de varios niveles (VINCHOS 1, 9): el área llega al borde del alero y la viga sí se resta', () => {
  const losa = {areaBruta: 104, areaPanos: 100};
  assert.ok(Math.abs(losaDe(2, [eje], losa) - losaDe(2, [eje, borde], losa) - 0.63) < 0.011);
});
