import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchMotor} from '../../resources/js/cad/engine/motorBackend.js';

const respuesta = (status, cuerpo) => new Response(JSON.stringify(cuerpo), {status, headers: {'Content-Type': 'application/json'}});

test('while the server reinstalls the engine after a deploy, the analysis waits and retries instead of failing', async (t) => {
  const cola = [respuesta(503, {success: false, instalando: true, error: 'instalando'}), respuesta(503, {success: false, instalando: true}), respuesta(200, {success: true})];
  const llamadas = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => { llamadas.push([url, o.body]); return cola.shift(); });
  const avisos = [];
  const r = await fetchMotor('/api/backend/seismic/analyze', {method: 'POST', body: '{"a":1}'}, {alEsperar: (m) => avisos.push(m), dormir: async () => {}});
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), {success: true});
  assert.equal(llamadas.length, 3);
  assert.ok(llamadas.every(([u, b]) => u === '/api/backend/seismic/analyze' && b === '{"a":1}'));
  assert.equal(avisos.length, 2);
  assert.match(avisos[0], /se está instalando/);
});

test('other errors and a too-long installation return the response as is', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => respuesta(503, {success: false, error: 'otro'}));
  assert.equal((await fetchMotor('/x', {}, {dormir: async () => {}})).status, 503);
  t.mock.method(globalThis, 'fetch', async () => respuesta(500, {success: false}));
  assert.equal((await fetchMotor('/x', {}, {dormir: async () => {}})).status, 500);
  let n = 0;
  t.mock.method(globalThis, 'fetch', async () => { n++; return respuesta(503, {instalando: true}); });
  const r = await fetchMotor('/x', {}, {alEsperar: () => {}, dormir: async () => {}, esperaMs: 20000, maximoMs: 0});
  assert.equal(r.status, 503);
  assert.equal(n, 1);
});
