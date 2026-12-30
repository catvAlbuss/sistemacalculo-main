// Formalidad de las láminas: títulos sin el nombre de la vista, tramos cortos de viga (E.060 21.5.1.2),
// letra mínima impresa y rótulo con los cargos (proyectista, revisor, dibujante).
import test from 'node:test';
import assert from 'node:assert/strict';
import {tituloDeLamina, prefijoDeTitulo} from '../../resources/js/ingenieria/laminas/componerPaquete.js';
import {disenarVigas} from '../../resources/js/ingenieria/diseno/viga.js';
import {LETRA_MINIMA_MM, letraMinima} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {rotuloDespacho} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';
import {CAMPOS_PROYECTO} from '../../resources/js/ingenieria/laminas/rotulo.js';

test('títulos: el módulo va delante; el nombre de una vista o nivel no', () => {
  assert.equal(tituloDeLamina('MÓDULO XIV', 'PLANO DE CIMENTACIÓN'), 'MÓDULO XIV - PLANO DE CIMENTACIÓN');
  assert.equal(tituloDeLamina('BLOQUE A', 'CORTE 1-1'), 'BLOQUE A - CORTE 1-1');
  for (const vista of ['PLANTA', '1ER NIVEL', 'PRIMER NIVEL', 'PLANTA TÍPICA', '2° PISO', 'Planta Techo', 'ARQUITECTURA', 'PLANO- TABIQUERIA 1° NIVEL', '']) {
    assert.equal(tituloDeLamina(vista, 'PLANO DE CIMENTACIÓN'), 'PLANO DE CIMENTACIÓN', vista);
    assert.equal(prefijoDeTitulo(vista), '', vista);
  }
});

test('viga: un tramo con luz libre menor que 4h no manda en la sección (E.060 21.5.1.2)', () => {
  const demanda = (M, V) => ({neg: [M, 0, M], pos: [0, M / 2, 0], V: [V, V], fuente: 'gravedad'});
  const normal = {b: 0.25, h: 0.4, libre: 4.0, wcm: 1.2, wcv: 0.3, demanda: demanda(3, 4)};
  const corto = {b: 0.25, h: 0.4, libre: 0.29, wcm: 0.5, wcv: 0.1, demanda: demanda(0.1, 0.1)};
  const solo = disenarVigas([normal]);
  const {tramos, tipos} = disenarVigas([normal, corto]);
  // El tramo normal sale igual que sin el corto: el corto no le cambia estribos ni cumplimiento.
  assert.equal(tramos[0].distribucion, solo.tramos[0].distribucion);
  assert.equal(tramos[0].cumple, true);
  assert.ok(!/Rto\.@0\.05\b/.test(tramos[0].distribucion), tramos[0].distribucion);
  // El corto queda como observación, confinado en todo su largo, sin cortante por capacidad.
  assert.equal(tramos[1].corto, true);
  assert.equal(tramos[1].cumple, true);
  assert.ok(tramos[1].Vu < 1, `Vu ${tramos[1].Vu}`);
  assert.match(tramos[1].observaciones[0], /E\.060 21\.5\.1\.2/);
  assert.match(tramos[1].distribucion, /^1@0\.05, Rto\.@/);
  assert.equal(tipos['0.25x0.40'].cortos, 1);
});

test('letra mínima impresa: 1.8 mm en un marco A1 (decisión del usuario, 30/12)', () => {
  assert.equal(LETRA_MINIMA_MM, 1.8);
  assert.ok(Math.abs(letraMinima(41) - (1.8 * 41) / 841) < 1e-12);
});

test('rótulo: proyectista, revisor y dibujante con su CIP, revisión y lámina', () => {
  const r = rotuloDespacho({x: 0, y: 0, x1: 41, y1: 28.7});
  const campos = r.campos.map((c) => c.campo);
  for (const c of ['entidad', 'proyecto', 'ubicacion', 'especialista', 'cip', 'revisor', 'cipRevisor', 'dibujante', 'plano', 'especialidad', 'escala', 'fecha', 'revision', 'lamina']) assert.ok(campos.includes(c), c);
  const etiquetas = r.etiquetas.map((e) => e.text ?? e.texto ?? e.value).join(' | ');
  for (const e of ['PROYECTISTA', 'REVISÓ', 'DIBUJÓ', 'REV.']) assert.ok(etiquetas.includes(e), `${e} en ${etiquetas}`);
  // Las casillas no se salen del rótulo.
  for (const c of r.campos) assert.ok(c.x >= r.caja.x0 - 1e-9 && c.x + c.ancho <= r.caja.x1 + 1e-9, c.campo);
  // El formulario del panel pide los cargos nuevos.
  const delPanel = CAMPOS_PROYECTO.map((c) => c.campo);
  for (const c of ['revisor', 'cipRevisor', 'dibujante', 'revision']) assert.ok(delPanel.includes(c), c);
});

import {cuadroRevisiones} from '../../resources/js/ingenieria/laminas/detallesTipicos.js';
import {eventoDeCambio, propuestaDelElemento} from '../../resources/js/ingenieria/agente/skills/elementos.js';

test('cuadro de revisiones: un renglón por cambio con fecha; sin cambios no hay cuadro', () => {
  assert.equal(cuadroRevisiones([]), null);
  const c = cuadroRevisiones([{fecha: '07/12/2026', texto: 'Viga del eje A de 0.30x0.60 m'}, {fecha: '08/12/2026', texto: 'Columna C/3 de 0.25x0.25 m (X × Y)'}]);
  assert.equal(c.titulo, 'CUADRO DE REVISIONES');
  const textos = c.primitivas.filter((p) => p.type === 'text').map((p) => p.value);
  for (const t of ['REV.', 'FECHA', 'DESCRIPCIÓN', '1', '2', '07/12/2026', 'Viga del eje A de 0.30x0.60 m']) assert.ok(textos.includes(t), t);
  // Más de 8: el último renglón resume el resto.
  const muchos = cuadroRevisiones(Array.from({length: 11}, (_, i) => ({fecha: '07/12/2026', texto: `Cambio ${i + 1}`})));
  const ult = muchos.primitivas.filter((p) => p.type === 'text').map((p) => p.value);
  assert.ok(ult.some((t) => /y 4 cambio\(s\) más/.test(t)), ult.join(' | '));
});

test('corrección de un elemento: lo propuesto, lo puesto y el contexto numérico, sin nombres', () => {
  const modelo = {niveles: 2, plantas: [{vigas: [{eje: 'A', entre: ['1', '4'], b: 0.25, h: 0.4, largo: 5.2}, {eje: 'A', entre: ['4', '8'], b: 0.25, h: 0.5, largo: 6, fija: true}]}],
    columnas: [{eje: 'C/3', b: 0.3, h: 0.3}], cimentacion: {zapatas: [{ejes: ['A/1'], B: 1.2, L: 1.4}], vigas: [{b: 0.4, h: 0.5}]}};
  assert.deepEqual(propuestaDelElemento({elemento: 'viga', eje: 'A'}, modelo), {b: 0.25, h: 0.4, luz: 5.2});
  assert.deepEqual(propuestaDelElemento({elemento: 'columna', cruces: ['3/C']}, modelo), {b: 0.3, h: 0.3});
  assert.deepEqual(propuestaDelElemento({elemento: 'zapata', cruces: ['A/1']}, modelo), {b: 1.2, h: 1.4});
  assert.deepEqual(propuestaDelElemento({elemento: 'viga_cimentacion'}, modelo), {b: 0.4, h: 0.5});
  const e = eventoDeCambio({elemento: 'viga', eje: 'A', b: 0.3, h: 0.6, fecha: '2026-12-07'}, modelo, {niveles: 2});
  assert.deepEqual(e, {tipo: 'correccion', clave: 'elemento', tipoElemento: 'viga', valor: '0.30x0.60', propuesto: '0.25x0.40',
    contexto: {b: 0.3, h: 0.6, bPropuesto: 0.25, hPropuesto: 0.4, luz: 5.2, niveles: 2}, rasgos: {niveles: 2}});
  // Sin modelo previo: igual se registra lo pedido.
  assert.equal(eventoDeCambio({elemento: 'columna', cruces: ['B/2'], b: 0.4, h: 0.4}, null).propuesto, null);
});
