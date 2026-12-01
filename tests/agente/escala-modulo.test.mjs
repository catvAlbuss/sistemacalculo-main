// La escala de las plantas sale del tamaño del módulo, como la elige el ingeniero: un módulo chico con la
// escala de uno grande (1/50) salía diminuto en una lámina casi vacía.
import test from 'node:test';
import assert from 'node:assert/strict';
import {factorModuloChico} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {moduloUnico} from '../../resources/js/ingenieria/agente/referenciasProyecto.js';
import {componerPaqueteLaminas} from '../../resources/js/ingenieria/laminas/componerPaquete.js';

const rejilla = (xs, ys) => [...xs.map((x) => ({p: {x, y: -1}, q: {x, y: 20}})), ...ys.map((y) => ({p: {x: -1, y}, q: {x: 30, y}}))];
test('1/25 hasta 4.9 m entre ejes extremos, 1/50 desde 6.1 m (medido en 27 módulos del ingeniero)', () => {
  for (const largo of [3.3, 3.8, 4.0, 4.9]) assert.equal(factorModuloChico(rejilla([0, largo], [0, 2])), 2, `${largo}`);
  for (const largo of [6.1, 8.6, 9.7, 20.5, 34.7]) assert.equal(factorModuloChico(rejilla([0, largo], [0, 3])), 1, `${largo}`);
  // Cuenta la dirección más larga, sin confundir ejes que se cruzan ni uno inclinado (Z´ del módulo XIV).
  assert.equal(factorModuloChico(rejilla([0, 3], [0, 4, 9])), 1);
  assert.equal(factorModuloChico([...rejilla([0, 3.75], [0]), {p: {x: -1, y: 2.2}, q: {x: 5, y: 0.6}}]), 2);
  assert.equal(factorModuloChico([]), 1);
});

const planta = (id, tipo, w, h) => ({id, tipo, titulado: true, contenido: {titulo: `PLANO ${id}`, primitivas: []}, caja: {x0: 0, y0: 0, x1: w, y1: h}});
test('a 1/25 la cimentación, el cimiento y la losa van juntas, y los pórticos en la siguiente', () => {
  const chico = [planta('cimentacion', 'cimentacion', 6.5, 5.5), planta('cimiento', 'cimiento', 6.5, 5.5), planta('aligerado', 'losa', 6.5, 5.5), ...[1, 2].map((i) => ({...planta(`portico${i}`, 'portico', 4, 5), nominal: 1}))];
  const {hojas} = componerPaqueteLaminas({contenidos: chico, escalaPlanos: 2, proyecto: 'M'});
  assert.deepEqual(hojas.map((h) => h.lamina.tipos.filter((t) => t !== 'otro').sort()), [['cimentacion', 'cimiento', 'losa'], ['portico']]);
  const escala = (id) => hojas.flatMap((h) => h.lamina.espacios).find((e) => e.id === id).escala;
  assert.deepEqual(['cimentacion', 'cimiento', 'aligerado'].map(escala), [2, 2, 2]);
  assert.equal(escala('portico1'), 1); // los pórticos del módulo XIV del ingeniero van a 1/50
  // Un módulo grande conserva su regla: 1/50 y cada familia en su lámina.
  const grande = componerPaqueteLaminas({contenidos: [planta('cimentacion', 'cimentacion', 18, 12), planta('aligerado', 'losa', 18, 12)], escalaPlanos: 1, proyecto: 'M'});
  assert.equal(grande.hojas.length, 2); assert.ok(grande.hojas.every((h) => h.lamina.espacios.every((e) => e.escala === 1)));
});

test('sin módulo en la vista ni en el archivo, manda el único escrito en el dibujo', () => {
  const t = (...textos) => textos.map((texto) => ({tipo: 'texto', texto}));
  assert.equal(moduloUnico(t('PISO DE CEMENTO', 'Elevación 1 - Módulo XV', 'Corte A - Módulo XV')), 15);
  assert.equal(moduloUnico(t('MÓDULO I', 'MÓDULO II')), null); // varios: no se adivina
  assert.equal(moduloUnico(t('PISO DE CEMENTO')), null);
});
