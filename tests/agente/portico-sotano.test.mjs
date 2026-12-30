import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planoPortico} from '../../resources/js/ingenieria/planos/porticoPlano.js';
import {L} from '../../resources/js/ingenieria/cad/primitives.js';

const col = (x, n) => ({contorno: [{x: x - 0.2, y: -0.2}, {x: x + 0.2, y: -0.2}, {x: x + 0.2, y: 0.2}, {x: x - 0.2, y: 0.2}], nodo: {x, y: 0}, x, y: 0, eje: `1/${n}`, tipo: 'C1', forma: 'rectangular', b: 0.4, h: 0.4});
const muro = [{a: {x: 0, y: 0}, b: {x: 5, y: 0}}];
// Sótano a -3.00 y dos pisos: todo medido desde el sótano, como lo manda laminasPlantilla.
const p = planoPortico({eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 6, y: 0}}, columnas: [col(0, 'A'), col(5, 'B')], viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1, peralte: 0.6},
  altura: 9, entrepisos: [3, 6], muros: {1: [], 2: muro, 3: muro}, bajoTierra: {fondo: -3, nombres: ['SÓTANO']},
  columnetas: [{contorno: [{x: 2.4, y: -0.07}, {x: 2.6, y: -0.07}, {x: 2.6, y: 0.07}, {x: 2.4, y: 0.07}], codigo: 'pa', b: 0.2, h: 0.13}]});
const textos = p.contenido.primitivas.filter((q) => q.type === 'text').map((q) => q.value);

test('los niveles se rotulan con su cota real y el sótano con su nombre', () => {
  for (const t of ['SÓTANO NPT=-3.00m', '1° NIVEL NPT=+0.00m', '2° NIVEL NPT=+3.00m', 'TECHO NFP=+6.00m', 'NFZ=-4.00m']) assert.ok(textos.includes(t), `falta ${t}: ${textos.filter((x) => /N[PF]/.test(x))}`);
});

test('en el sótano no hay tabique, solera ni columneta', () => {
  const abajo = p.contenido.primitivas.filter((q) => q.layer === L.MUROS_E && q.points?.every(([, y]) => y < 2.9));
  assert.equal(abajo.length, 0);
  assert.ok(p.modelo.vsa.length > 0 && p.modelo.vsa.every((v) => v.nivel >= 2));
  assert.ok(p.modelo.columnetas[0].alto < 5.2 && p.modelo.columnetas[0].alto > 4.5, `${p.modelo.columnetas[0].alto}`);
});

test('sin sótano los rótulos siguen igual', () => {
  const q = planoPortico({eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 6, y: 0}}, columnas: [col(0, 'A'), col(5, 'B')], altura: 3, viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1.5, peralte: 0.6}});
  const t = q.contenido.primitivas.filter((x) => x.type === 'text').map((x) => x.value);
  for (const r of ['BASE NPN=+0.00m', 'TECHO NFP=+3.00m', 'NFZ=-1.50m']) assert.ok(t.includes(r));
});

test('una columneta que no se dibuja no deja su código suelto', () => {
  const codigos = (muros) => {
    const q = planoPortico({eje: {nombre: '1', p: {x: -1, y: 0}, q: {x: 6, y: 0}}, columnas: [col(0, 'A'), col(5, 'B')], viga: {b: 0.25, h: 0.5}, cimentacion: {tipo: 'zapatas', df: 1, peralte: 0.6},
      altura: 9, entrepisos: [3, 6], muros, bajoTierra: {fondo: -3, nombres: ['SÓTANO']},
      columnetas: [{contorno: [{x: 2.4, y: -0.07}, {x: 2.6, y: -0.07}, {x: 2.6, y: 0.07}, {x: 2.4, y: 0.07}], codigo: 'pa', b: 0.2, h: 0.13}]});
    return q.contenido.primitivas.filter((x) => x.type === 'text' && x.value === 'PA').map((x) => x.at[1]);
  };
  assert.equal(codigos({1: [], 2: [], 3: []}).length, 0, 'paños abiertos en todos los pisos');
  const [y] = codigos({1: [], 2: [], 3: muro});
  assert.ok(y > 6 && y < 9, `rotulada en el piso donde está: ${y}`);
  const [abajo] = codigos({1: [], 2: muro, 3: muro});
  assert.ok(abajo > 3 && abajo < 6);
});
