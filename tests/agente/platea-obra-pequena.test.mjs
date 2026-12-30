// Platea de obra pequeña: espesor y malla calculados (geometrías de ILO 9 y VINCHOS 8), no los de un edificio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {plateaObraPequena, verificarPlatea} from '../../resources/js/ingenieria/diseno/platea.js';

const caso = ({B, L, col, pd, nx = 2, ny = 2, qadm = 15}) => {
  const columnas = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = col / 2 + i * (B - col) / (nx - 1), y = col / 2 + j * (L - col) / (ny - 1);
    columnas.push({x, y, x0: x - col / 2, x1: x + col / 2, y0: y - col / 2, y1: y + col / 2, pd, pl: pd * 0.2, ps: 0});
  }
  const huella = {x0: 0, y0: 0, x1: B, y1: L, area: B * L};
  return {pisos: 1, area: B * L, verificar: (h, malla) => verificarPlatea({columnas, huella, h, malla, qadm, df: 1.5})};
};

test('ILO 9 (4 × 2 m): manda el anclaje de la barra de columna y la malla mínima', () => {
  const r = plateaObraPequena(caso({B: 3.97, L: 2, col: 0.25, pd: 2}));
  assert.equal(r.h, 0.5);
  assert.match(r.manda.espesor, /12\.5\.2/);
  assert.match(r.manda.malla, /mínimo/);
  assert.ok(r.platea.puesto >= r.As - 0.01 && r.platea.puesto < 18.9);
  assert.ok(r.h - 0.075 - 0.0127 >= 0.3);
});

test('VINCHOS 8 (4.5 × 9.7 m) cargada: cuando la flexión pide más, manda la flexión', () => {
  const r = plateaObraPequena(caso({B: 4.5, L: 9.7, col: 0.3, pd: 30, ny: 2}));
  assert.ok(r.platea.puesto >= r.As - 0.01);
  assert.equal(r.manda.malla, 'flexión');
});

test('barra de columna mayor pide más espesor; un edificio no usa esta regla', () => {
  const c = caso({B: 3.97, L: 2, col: 0.25, pd: 2});
  assert.ok(plateaObraPequena({...c, barraColumna: '3/4"'}).h > 0.5);
  assert.equal(plateaObraPequena({...c, pisos: 2}), null);
  assert.equal(plateaObraPequena({...c, area: 200}), null);
});
