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

test('column calls made together travel in one batch request; if the batch route fails each goes alone', async () => {
  const {crearLote} = await import('../../resources/js/cad/engine/motorBackend.js');
  const peticiones = [];
  const pedir = async (url, o) => {
    peticiones.push(url);
    const body = JSON.parse(o.body);
    if (url === '/lote') return respuesta(200, {success: true, results: body.items.map((x) => (x.malo ? {success: false, error: 'faltan campos'} : {success: true, eco: x.n}))});
    return respuesta(200, {success: true, eco: body.n, sola: true});
  };
  const llamar = crearLote({urlLote: '/lote', urlSola: '/sola', pedir, ventanaMs: 5});
  const [a, b, c] = await Promise.allSettled([llamar({n: 1}), llamar({n: 2}), llamar({n: 3, malo: true})]);
  assert.deepEqual(peticiones, ['/lote']);
  assert.equal(a.value.eco, 1);
  assert.equal(b.value.eco, 2);
  assert.match(c.reason.message, /faltan campos/);

  // Servidor sin la ruta por lotes (404): cada una por su ruta de siempre.
  peticiones.length = 0;
  const viejo = crearLote({urlLote: '/lote', urlSola: '/sola', ventanaMs: 5, pedir: async (url, o) => { peticiones.push(url); return url === '/lote' ? respuesta(404, {}) : respuesta(200, {success: true, eco: JSON.parse(o.body).n}); }});
  const rs = await Promise.all([viejo({n: 1}), viejo({n: 2})]);
  assert.deepEqual(rs.map((r) => r.eco), [1, 2]);
  assert.deepEqual(peticiones, ['/lote', '/sola', '/sola']);

  // Una sola llamada no se envuelve en lote; más de 10 se parten.
  peticiones.length = 0;
  const muchos = crearLote({urlLote: '/lote', urlSola: '/sola', pedir, ventanaMs: 5});
  await muchos({n: 0});
  assert.deepEqual(peticiones, ['/sola']);
  peticiones.length = 0;
  await Promise.all(Array.from({length: 23}, (_, i) => muchos({n: i})));
  assert.deepEqual(peticiones, ['/lote', '/lote', '/lote']);
});
