// Muros que nacen sobre la losa de la cisterna (VINCHOS 15, cuarto de bombas): su sobrecimiento va con el espesor del
// ladrillo, no con la distancia de su cara a la viga del techo que la planta deja ver.
import test from 'node:test';
import assert from 'node:assert/strict';
import {sinVigas} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {planoTabiqueria} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';

const col = (x, y) => ({nombre: 'C1', tipo: 'C1', clase: 'columna', forma: 'rectangular', x, y, b: 0.4, h: 0.4, area: 0.16, contorno: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({x: x + i * 0.2, y: y + j * 0.2}))});
const linea = (capa, x0, y0, x1, y1) => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});

test('la viga proyectada no engorda el muro del cuarto de bombas', () => {
  const columnas = [col(0.2, 0.2), col(3.2, 0.2), col(0.2, 4.8), col(3.2, 4.8)], ejes = [{nombre: '1', p: {x: 0.2, y: -1}, q: {x: 0.2, y: 6}}, {nombre: 'A', p: {x: -1, y: 0.2}, q: {x: 4.4, y: 0.2}}];
  // Muro de 0.13 entre las dos columnas de la izquierda y el borde de la viga a 0.28 de su cara de fuera.
  const items = [linea('MUROS', 0, 0.4, 0, 4.6), linea('MUROS', 0.13, 0.4, 0.13, 4.6), linea('VIGAS', 0.28, 0.4, 0.28, 4.6)];
  const s = planoTabiqueria({lectura: {columnas, ejes, columnetas: []}, items: sinVigas(items), k: 1}).sobrecimiento;
  assert.equal(s.length, 1);
  assert.ok(Math.abs(s[0].espesor - 0.13) < 0.005 && Math.abs(s[0].largo - 4.2) < 0.02, JSON.stringify(s));
  assert.deepEqual(sinVigas([{tipo: 'texto', capa: 'VIGAS', texto: 'V-1'}, items[2]]).length, 1, 'solo salen las líneas');
});
