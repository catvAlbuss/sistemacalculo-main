import {test} from 'node:test';
import assert from 'node:assert/strict';
import {axialDeColumnas, remedioAxial} from '../../resources/js/ingenieria/diseno/axialColumna.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';

const col = (eje, x) => ({tipo: 'C1', eje, x, y: 0, area: 0.16, clase: 'columna', contorno: [{x: x - 0.2, y: -0.2}, {x: x + 0.2, y: -0.2}, {x: x + 0.2, y: 0.2}, {x: x - 0.2, y: 0.2}]});
const cols = [col('1/A', 0), col('2/A', 5)];
const viga = () => { const s = {As: 4}; return {eje: 'A', entre: ['1/A', '2/A'], b: 0.3, h: 0.5, largo: 4.6, calculo: {wcm: 6, wcv: 2}, armado: {corridas: {n: 2, barra: '5/8"'}, sup: {izq: s, der: s}, inf: {izq: s, der: s}}}; };
const nivel = () => ({vigas: [viga()], losa: null});
const varillasDe = () => ({varillas: Array.from({length: 8}, (_, i) => ({x: 0.1 * (i % 3), y: 0.1 * Math.floor(i / 3)})), porBarra: [{n: 8, barra: '5/8"'}]});
const correr = (n) => axialDeColumnas({columnas: cols, niveles: Array.from({length: n}, nivel), altos: Array(n).fill(3), varillasDe});

test('la carga axial suma todos los pisos, los de sótano también', () => {
  const [uno] = correr(1), [tres] = correr(3);
  // Una viga: 1.4·(6·4.6/2 + 0.16·2.4·3) + 1.7·(2·4.6/2)
  assert.ok(Math.abs(uno.Pu - (1.4 * (13.8 + 1.152) + 1.7 * 4.6)) < 0.02);
  assert.ok(Math.abs(tres.Pu - 3 * uno.Pu) < 0.03);
  assert.equal(tres.pisos, 3);
});

test('resistencia 0.80·0.70·Po (E.060 10.3.6) y acero que la haría cumplir', () => {
  const [x] = correr(3), As = 8 * 1.98, Po = (0.85 * 210 * (1600 - As) + 4200 * As) / 1000;
  assert.ok(Math.abs(x.phiPn - 0.56 * Po) < 1, `${x.phiPn} vs ${0.56 * Po}`);
  assert.ok(x.cumple);
  const n = 7, [y] = correr(n);
  assert.equal(y.cumple, false);
  if (y.acero) assert.ok(Math.abs(0.56 * (0.85 * 210 * (1600 - y.acero.As) + 4200 * y.acero.As) / 1000 - y.Pu) < 0.5);
  assert.match(remedioAxial(y), /agrandar/);
  assert.equal(correr(20)[0].acero, null);
});

test('una columna sobrecargada no deja sellar', () => {
  const r = estadoDeUso({modelo: {cimentacion: {}, columnas: [], axialColumnas: correr(7)}});
  assert.ok(JSON.stringify(r).includes('Carga axial de columnas'));
  assert.ok(JSON.stringify(r).includes('no cumple'));
});
