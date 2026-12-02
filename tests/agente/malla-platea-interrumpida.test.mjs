// La malla de la platea se interrumpe en las columnas y detrás de los rótulos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tramosFuera} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';

const caja = (x0, y0, x1, y1) => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
const largos = (ts) => ts.map(([p, q]) => [+p.x.toFixed(3), +q.x.toFixed(3)]);

test('una línea que cruza una columna queda en dos tramos', () => {
  assert.deepEqual(largos(tramosFuera({x: 0, y: 0.5}, {x: 10, y: 0.5}, [caja(4, 0, 5, 1)])), [[0, 4], [5, 10]]);
});

test('sin cruces la línea queda entera y una línea toda dentro desaparece', () => {
  assert.deepEqual(largos(tramosFuera({x: 0, y: 3}, {x: 10, y: 3}, [caja(4, 0, 5, 1)])), [[0, 10]]);
  assert.deepEqual(tramosFuera({x: 4.2, y: 0.5}, {x: 4.8, y: 0.5}, [caja(4, 0, 5, 1)]), []);
});

test('columna en L: la línea solo se corta donde hay concreto', () => {
  const L = [{x: 0, y: 0}, {x: 1, y: 0}, {x: 1, y: 0.3}, {x: 0.3, y: 0.3}, {x: 0.3, y: 1}, {x: 0, y: 1}];
  assert.deepEqual(largos(tramosFuera({x: -1, y: 0.6}, {x: 2, y: 0.6}, [L])), [[-1, 0], [0.3, 2]]);
  assert.deepEqual(largos(tramosFuera({x: -1, y: 0.1}, {x: 2, y: 0.1}, [L])), [[-1, 0], [1, 2]]);
});

test('varias zonas (columna y rótulo) se descuentan juntas, también si se traslapan', () => {
  assert.deepEqual(largos(tramosFuera({x: 0, y: 0.5}, {x: 10, y: 0.5}, [caja(1, 0, 2, 1), caja(1.5, 0, 3, 1), caja(6, 0, 7, 1)])), [[0, 1], [3, 6], [7, 10]]);
});
