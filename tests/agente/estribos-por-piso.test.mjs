// Resto de estribos de columnas por piso: solo con el cortante del análisis (E.060 21.4.5.4 / 21.6.4.5,
// 11.3.1.1, 11.5.7.2); sin análisis queda el 0.20 del despacho en todos los pisos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {restoPorPiso} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {cortantesColumnasParaAgente} from '../../resources/js/cad/engine/disenoAgente.js';

test('sin análisis no hay estribaje por piso', () => {
  assert.equal(restoPorPiso(null), null);
  assert.equal(restoPorPiso([]), null);
});

test('con muros: abre a 0.25 arriba donde el cortante es bajo y cierra abajo donde es alto', () => {
  const pisos = [{Vu: 30, V2: 30, V3: 4, b: 0.3, h: 0.8}, {Vu: 22, V2: 22, V3: 3, b: 0.3, h: 0.8}, {Vu: 4, V2: 4, V3: 1, b: 0.3, h: 0.8}, {Vu: 3, V2: 3, V3: 1, b: 0.3, h: 0.8}];
  const r = restoPorPiso(pisos, {conPlacas: true});
  assert.ok(r.valores[0] < r.valores[3], r.valores.join());
  assert.equal(r.valores[3], 0.25, 'tope del despacho y ≤ 16 db (5/8") = 0.254');
  assert.match(r.texto, /^Rto\.@.+\(1°.*P\).*C\/E$/);
});

test('en pórticos el resto no pasa de 10 db (E.060 21.6.4.5)', () => {
  const r = restoPorPiso([{Vu: 2, b: 0.4, h: 0.4}], {conPlacas: false});
  assert.equal(r.valores[0], 0.15, '10 × 1.59 cm = 0.159 → 0.15');
  assert.equal(r.texto, 'Rto.@0.15 C/E');
});

test('el CAD manda el mayor cortante de cada tipo por piso (t)', () => {
  const col = (id, z0, z1, x = 0) => ({id, sectionName: 'C1-40X40', node1: {position: {x, y: 0, z: z0}}, node2: {position: {x, y: 0, z: z1}}});
  const shapes = [col(1, 0, 3), col(2, 0, 3, 5), col(3, 3, 6)];
  const kN = (v) => v * 9.80665;
  const env = (id, v) => ['Env Max', 'Env Min'].map((comboId) => ({frameId: id, comboId, stations: [{relativeStation: 0, V2: kN(v), V3: 0}, {relativeStation: 1, V2: -kN(v / 2), V3: kN(v / 3)}]}));
  const resultados = {frameForces: [...env(1, 5), ...env(2, 8), ...env(3, 2)]};
  const r = cortantesColumnasParaAgente({shapes, resultados, seccionDe: () => ({b: 0.4, h: 0.4})});
  assert.deepEqual(r.C1.map((p) => [p.z, p.Vu, p.V2, p.V3]), [[0, 8, 8, 2.67], [3, 2, 2, 0.67]]);
});
