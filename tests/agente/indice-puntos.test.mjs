import test from 'node:test';
import assert from 'node:assert/strict';
import {cercanos, puntosDeLinea} from '../../resources/js/ingenieria/lectura/indicePuntos.js';

test('la rejilla devuelve, en el mismo orden, todo lo que encuentra el recorrido completo', () => {
  let s = 7; const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const [origen, tamano] of [[0, 50], [350000, 90000], [-8e6, 3]]) {
    const lista = Array.from({length: 3000}, (_, i) => ({i, tipo: i % 5 ? 'linea' : 'texto', puntos: [0, 1].map(() => ({x: origen + azar() * tamano, y: azar() * tamano}))}));
    for (let k = 0; k < 200; k++) {
      const p = {x: origen + (azar() * 1.4 - 0.2) * tamano, y: (azar() * 1.4 - 0.2) * tamano}, r = azar() * tamano * (k % 10 ? 0.02 : 0.8);
      const exacto = (it) => it.tipo === 'linea' && it.puntos.some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= r);
      assert.deepEqual(cercanos(lista, puntosDeLinea, p, r).filter(exacto).map((x) => x.i), lista.filter(exacto).map((x) => x.i));
    }
  }
});

test('lista vacía, coordenadas inválidas y lista que creció', () => {
  assert.deepEqual(cercanos([], puntosDeLinea, {x: 0, y: 0}, 1), []);
  const l = [{tipo: 'linea', puntos: [{x: NaN, y: 0}, {x: 1, y: 1}]}];
  assert.equal(cercanos(l, puntosDeLinea, {x: 1, y: 1}, 0.1).length, 1);
  l.push({tipo: 'linea', puntos: [{x: 1, y: 1}, {x: 5, y: 5}]});
  assert.equal(cercanos(l, puntosDeLinea, {x: 1, y: 1}, 0.1).length, 2);
});
