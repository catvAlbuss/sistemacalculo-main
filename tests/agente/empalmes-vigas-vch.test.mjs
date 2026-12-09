// Detalle de empalmes de vigas (tabla «VALORES DE "M"» del ingeniero, E.060 12.15 / 21.5.2.3) y vacíos de
// ductos y ascensor en el aligerado (los bordes llevan viga chata, como el ingeniero).
import test from 'node:test';
import assert from 'node:assert/strict';
import {detalleEmpalmesVigas} from '../../resources/js/ingenieria/laminas/detallesTipicos.js';
import {ajustarAlAmbiente} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';

test('la tabla VALORES DE "M" sale de las longitudes de traslape que recibe', () => {
  const d = detalleEmpalmesVigas([{barra: '1/2"', inf: 0.55, sup: 0.72}, {barra: '5/8"', inf: 0.69, sup: 0.9}]);
  const textos = d.primitivas.filter((p) => p.type === 'text' || p.texto || p.text).map((p) => p.text ?? p.texto ?? p.value);
  assert.match(d.titulo, /EMPALMES TRASLAPADOS PARA VIGAS/);
  assert.ok(textos.some((t) => /VALORES DE "M"/.test(t)), 'tabla rotulada');
  for (const v of ['0.55', '0.72', '0.69', '0.90']) assert.ok(textos.includes(v), `falta ${v}`);
  assert.ok(textos.some((t) => /21\.5\.2\.3/.test(t)), 'cita la ubicación de empalmes de la E.060');
});

test('el ducto del ascensor entre sus muros se separa del paño (no todo el paño)', () => {
  const u = {x: 1, y: 0}, v = {x: 0, y: 1};
  const celda = {P: [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 5}, {x: 0, y: 5}], tipo: 'aligerada', motivo: null};
  // Caja de 1.8 x 2.0 con muros, junto al hall.
  const muros = [[{x: 2, y: 1.5}, {x: 3.8, y: 1.5}], [{x: 3.8, y: 1.5}, {x: 3.8, y: 3.5}], [{x: 3.8, y: 3.5}, {x: 2, y: 3.5}], [{x: 2, y: 3.5}, {x: 2, y: 1.5}]];
  const textos = [{t: 'Ducto de Ascensor', p: {x: 2.9, y: 2.5}}, {t: 'Hall', p: {x: 5, y: 4}}];
  const [hueco, ...resto] = ajustarAlAmbiente(celda, textos, muros, u, v, {es: (t) => /asc?ensor|ducto/i.test(t), MIN: 0.6});
  const xs = hueco.P.map((p) => p.x), ys = hueco.P.map((p) => p.y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [2, 3.8, 1.5, 3.5]);
  assert.ok(resto.length >= 2, 'el resto del paño sigue con losa');
});

test('cuadro de irregularidad: con la revisión E.030 dice lo que dio; sin análisis, POR VERIFICAR (no inventa regular)', async () => {
  const {lineasIrregularidad, notasTecnicas} = await import('../../resources/js/ingenieria/laminas/formatoDespacho.js');
  const sin = lineasIrregularidad(null);
  assert.equal(sin.length, 9, 'cinco de la Tabla 8 y cuatro de la Tabla 9');
  assert.ok(sin.every((l) => /POR VERIFICAR$/.test(l)));
  const con = lineasIrregularidad({lista: [{titulo: 'Torsional (en planta)', estado: 'no_cumple', valor: '1.42', limite: '≤ 1.3'}, {titulo: 'Masa o peso', estado: 'cumple', valor: '—'}], Ia: 1, Ip: 0.75});
  assert.ok(con.some((l) => /^Torsional \(Tabla 9, Ip\): IRREGULAR \(1\.42; límite ≤ 1\.3\)$/.test(l)), con.join('\n'));
  assert.ok(con.some((l) => /^Masa o peso \(Tabla 8, Ia\): REGULAR$/.test(l)));
  const textos = notasTecnicas({irregularidades: {lista: [{titulo: 'Torsional (en planta)', estado: 'no_cumple'}], Ia: 1, Ip: 0.75}}).primitivas.map((p) => p.text ?? p.texto ?? p.value);
  assert.ok(textos.some((t) => /CUADRO DE IRREGULARIDAD/.test(t)));
  assert.ok(textos.some((t) => /Ip=0\.75/.test(t)) && textos.some((t) => /R=Ro·Ia·Ip=6\.00/.test(t)), 'R reducido con el Ip del análisis');
});
