import test from 'node:test';
import assert from 'node:assert/strict';
import {crearCargadorDetalles} from '../../resources/js/etabs/agente/detallesDespacho.js';

const ok = {status: 200, json: async () => ({piezas: [{id: 'estandar-001'}]})};

test('a failed download is not remembered: the next sheet tries again, and meanwhile it is reported', async () => {
  const cola = [() => { throw new TypeError('Failed to fetch'); }, () => ok];
  let n = 0;
  const d = crearCargadorDetalles({activo: () => true, pedir: async () => cola[n++]()});
  assert.equal(await d.cargar('estandar'), null);
  assert.match(d.falta(), /No pude cargar los detalles típicos.*salieron sin ellos/);
  assert.equal((await d.cargar('estandar')).length, 1);
  assert.equal(d.falta(), null);
  await d.cargar('estandar');
  assert.equal(n, 2, 'once loaded it is not downloaded again');
});

test('missing on the server (404), empty or damaged library is reported too', async () => {
  for (const r of [{status: 404}, {status: 200, json: async () => ({piezas: []})}, {status: 200, json: async () => { throw new SyntaxError('x'); }}]) {
    const d = crearCargadorDetalles({activo: () => true, pedir: async () => r});
    assert.equal(await d.cargar('corte_cimiento'), null);
    assert.match(d.falta(), /los cortes de cimiento del despacho/);
  }
});

test('a user without the library neither downloads it nor sees a warning', async () => {
  let n = 0;
  const d = crearCargadorDetalles({activo: () => false, pedir: async () => { n++; return ok; }});
  assert.equal(await d.cargar('estandar'), null);
  assert.equal(n, 0);
  assert.equal(d.falta(), null);
});

test('two sheets at once share one download', async () => {
  let n = 0;
  const d = crearCargadorDetalles({activo: () => true, pedir: async () => { n++; return ok; }});
  await Promise.all([d.cargar('estandar'), d.cargar('estandar')]);
  assert.equal(n, 1);
});
