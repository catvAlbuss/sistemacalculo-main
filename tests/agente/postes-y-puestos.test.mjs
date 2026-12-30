import {test} from 'node:test';
import assert from 'node:assert/strict';
import {amarresDePostes, quitarTexturas} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {murosFueraDeEje} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';

const raya = (x, y0, y1) => ({pts: [{x, y: y0}, {x, y: y1}]});

test('muros repetidos en puestos iguales no son losetas de piso', () => {
  const g = [];
  for (let i = 0; i < 11; i++) for (const x of [0, 0.09, 3.6, 3.66, 3.7, 3.75]) g.push(raya(x, i * 2.24, i * 2.24 + 2.09));
  assert.equal(quitarTexturas(g), 0);
  assert.equal(g.length, 66);
});

test('una cuadrícula de losetas sí se quita, sueltas o de doble línea', () => {
  const g = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.push(raya(j * 0.6, i * 0.6, i * 0.6 + 0.6)); }
  assert.equal(quitarTexturas(g), 36);
  const d = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) d.push(raya(j * 0.6, i * 0.6, i * 0.6 + 0.58), raya(j * 0.6 + 0.02, i * 0.6, i * 0.6 + 0.58));
  assert.equal(quitarTexturas(d), 72);
});

test('postes livianos: el cimiento une cada poste con el siguiente donde no hay muro', () => {
  const postes = [0, 2.24, 4.48].flatMap((y) => [{x: 0, y}, {x: 3.65, y}]);
  const muro = {a: {x: 0.1, y: 0}, b: {x: 3.5, y: 0}, d: {x: 1, y: 0}};
  const s = amarresDePostes(postes, [muro], {x: 1.8, y: 2.24});
  assert.equal(s.length, 6); // 7 uniones menos la que ya tiene muro
  assert.ok(s.every((t) => t.amarre && t.largo > 2));
});

test('muros largos fuera de eje se avisan; los cortos, los de eje y los de concreto no', () => {
  const l = murosFueraDeEje([{largo: 11.8, eje: null}, {largo: 1.2, eje: null}, {largo: 6, eje: 'A'}, {largo: 5, eje: null, concreto: 0.2}]);
  assert.deepEqual(l.map((t) => t.largo), [11.8]);
});
