// Zapatas o platea calculadas solo con carga vertical: no se pueden emitir y el ingeniero declara lo que el agente no calcula.
import test from 'node:test';
import assert from 'node:assert/strict';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {requisitosDeEmision} from '../../resources/js/ingenieria/agente/skills/emision.js';

const zapata = {tipo: 'Z1', cumple: true, acero: {x: {}, y: {}}};
const datos = {zona: '4', suelo: 'S1', categoria: 'A2', hz: 0.6, df: 1.5, qadm: 1.5, especialista: 'X', cip: '12345'};
const con = (reacciones) => ({columnas: [{tipo: 'C1', b: 0.4, h: 0.4}], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, zapatas: [zapata], ...(reacciones ? {reacciones} : {})}});
const faltan = (m) => requisitosDeEmision({uso: estadoDeUso({modelo: m, datos}), datos, modelo: m}).faltan.filter((t) => /^Zapatas/.test(t));

test('footings without seismic reactions, or with only some of them, block the construction stamp', () => {
  assert.match(faltan(con(null))[0], /sin sismo/);
  assert.equal(faltan(con({emparejadas: 3, total: 4})).length, 1);
  assert.equal(faltan(con({emparejadas: 4, total: 4})).length, 0);
});

test('the engineer declares the strong column check because the agent does not compute it', () => {
  const m = con(null);
  assert.ok(requisitosDeEmision({uso: estadoDeUso({modelo: m, datos}), datos, modelo: m}).declara.some((t) => /21\.6\.2/.test(t)));
});
