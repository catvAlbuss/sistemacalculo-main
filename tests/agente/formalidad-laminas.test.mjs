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
  for (const vista of ['PLANTA', '1ER NIVEL', 'PRIMER NIVEL', 'PLANTA TÍPICA', '2° PISO', 'Planta Techo', 'ARQUITECTURA', '']) {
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

test('letra mínima impresa: 1.1 mm en un marco A1', () => {
  assert.equal(LETRA_MINIMA_MM, 1.1);
  assert.ok(Math.abs(letraMinima(41) - (1.1 * 41) / 841) < 1e-12);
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
