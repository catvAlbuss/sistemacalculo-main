import test from 'node:test';
import assert from 'node:assert/strict';
import {resultadoParaIA} from '../../resources/js/ingenieria/agente/resultadoParaIA.js';
import {AGENTE_SERVIDOR, promptDelSistema, runAgent} from '../../resources/js/ingenieria/agente/agentRunner.js';

test('el resultado para la IA quita lo repetido y conserva cada pendiente, aviso y error', () => {
  const r = {ok: true, mensaje: 'Partidas (2):\nA | 1\nB | 2', partidas: 'A | 1\nB | 2', avisos: ['revisa la viga'],
    resumen: 'Estado de uso: NO USAR TODAVÍA', estadoDeUso: {nivel: 'NO_USAR', titulo: 'x', partes: [{elemento: 'Platea'}]},
    revisionNorma: {total: 2, puntos: [{id: 1, valor: 1, falta: ''}, {id: 2, valor: 0.5, falta: 'qadm'}, {id: 3, valor: 1, falta: 'fecha'}]},
    coherencia: {verificados: ['a', 'b'], faltan: ['C3']}};
  const copia = structuredClone(r), ia = resultadoParaIA(r);
  assert.deepEqual(r, copia, 'el panel sigue con el resultado completo');
  assert.equal(ia.partidas, undefined);
  assert.match(ia.mensaje, /B \| 2/);
  assert.deepEqual(ia.avisos, ['revisa la viga']);
  assert.deepEqual(ia.revisionNorma.puntos.map((p) => p.id), [2, 3]);
  assert.equal(ia.revisionNorma.completos, 1);
  assert.deepEqual(ia.estadoDeUso, {nivel: 'NO_USAR', titulo: 'x'});
  assert.deepEqual(ia.coherencia, {verificados: 2, faltan: ['C3']});
  assert.deepEqual(resultadoParaIA({ok: false, error: 'sin ejes'}), {ok: false, error: 'sin ejes'});
  assert.equal(resultadoParaIA({partidas: 'X', mensaje: 'otra cosa'}).partidas, 'X');
  assert.equal(resultadoParaIA({estadoDeUso: {partes: [1]}, resumen: 'otro'}).estadoDeUso.partes.length, 1);
});

test('las instrucciones no llevan el inventario por módulo, pero sí la regla de no copiar otro módulo', () => {
  const p = promptDelSistema(AGENTE_SERVIDOR);
  assert.doesNotMatch(p, /títulos inventariados/);
  assert.match(p, /Un caso parecido no identifica el módulo actual/);
});

test('lo que cambia en cada turno va después del historial, para aprovechar la caché del proveedor', async () => {
  let body;
  await runAgent({text: 'Explica qué falta por definir', context: {memoria: {}}, history: [{role: 'user', content: 'hola'}, {role: 'assistant', content: 'dime'}],
    fetchImpl: async (u, i) => { body = JSON.parse(i.body); return {ok: true, json: async () => ({choices: [{message: {role: 'assistant', content: 'ok'}}], usage: {}})}; }});
  const m = body.messages, iHist = m.findIndex((x) => x.content === 'dime'), iEstado = m.findLastIndex((x) => x.role === 'system');
  assert.equal(m[0].role, 'system');
  assert.ok(iHist > 0 && iEstado > iHist, JSON.stringify(m.map((x) => x.role)));
  assert.equal(m.at(-1).role, 'user');
});
