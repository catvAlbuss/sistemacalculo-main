import test from 'node:test';
import assert from 'node:assert/strict';
import {analizarCasosSismicos, crearLote, separarComun} from '../../resources/js/cad/engine/motorBackend.js';

const respuesta = (status, cuerpo) => new Response(JSON.stringify(cuerpo), {status, headers: {'Content-Type': 'application/json'}});
const casos = [
  {nodes: [1, 2], elements: [3], spectrum_x: [1], spectrum_y: [2], seismicCaseName: 'SDX'},
  {nodes: [1, 2], elements: [3], spectrum_x: [9], spectrum_y: [], seismicCaseName: 'DER XX'},
];
const rutas = {urlLote: '/lote', urlSola: '/sola'};

test('the model travels once and each case keeps exactly its own payload', () => {
  const {comun, items} = separarComun(casos);
  assert.deepEqual(comun, {nodes: [1, 2], elements: [3]});
  assert.deepEqual(items.map((i) => ({...comun, ...i})), casos);
  // Un Y vacío (caso solo-X) es un dato propio: no se pierde ni se confunde con «falta».
  assert.deepEqual(items[1].spectrum_y, []);
  // Una clave que un caso no tiene no puede pasar a común (se la pondríamos a quien no la lleva).
  const r = separarComun([{nodes: 1, spectrum_y: [2]}, {nodes: 1}]);
  assert.deepEqual(r, {comun: {nodes: 1}, items: [{spectrum_y: [2]}, {}]});
});

test('one request for all the cases, results in order', async () => {
  const urls = [];
  const r = await analizarCasosSismicos(casos, {...rutas, pedir: async (url, o) => {
    urls.push(url);
    return respuesta(200, {success: true, results: JSON.parse(o.body).items.map((i) => ({success: true, n: i.seismicCaseName}))});
  }});
  assert.deepEqual(urls, ['/lote']);
  assert.deepEqual(r.map((x) => x.n), ['SDX', 'DER XX']);
});

test('without the batch route (or if it fails) the cases go one after another, never all at once', async () => {
  for (const lote of [() => respuesta(404, {}), () => respuesta(504, {}), () => respuesta(200, {success: true, results: []}), () => { throw new TypeError('Failed to fetch'); }]) {
    let vivos = 0, maximo = 0;
    const urls = [];
    const r = await analizarCasosSismicos(casos, {...rutas, pedir: async (url, o) => {
      urls.push(url);
      if (url === '/lote') return lote();
      vivos++; maximo = Math.max(maximo, vivos);
      await new Promise((ok) => setTimeout(ok, 2));
      vivos--;
      return respuesta(200, {success: true, n: JSON.parse(o.body).seismicCaseName});
    }});
    assert.deepEqual(urls, ['/lote', '/sola', '/sola']);
    assert.equal(maximo, 1);
    assert.deepEqual(r.map((x) => x.n), ['SDX', 'DER XX']);
  }
});

test('engine not available (503): reported once per case, without waiting again for each one', async () => {
  const urls = [];
  const r = await analizarCasosSismicos(casos, {...rutas, pedir: async (url) => { urls.push(url); return respuesta(503, {success: false, error: 'No se pudo instalar'}); }});
  assert.deepEqual(urls, ['/lote']);
  assert.ok(r.every((x) => x.success === false && x.error === 'No se pudo instalar'));
});

test('a single case does not use the batch route', async () => {
  const urls = [];
  await analizarCasosSismicos([casos[0]], {...rutas, pedir: async (url) => { urls.push(url); return respuesta(200, {success: true}); }});
  assert.deepEqual(urls, ['/sola']);
});

test('column batches share the same rule: sequential fallback, and a 503 is not retried per column', async () => {
  let vivos = 0, maximo = 0;
  const llamar = crearLote({...rutas, ventanaMs: 2, pedir: async (url) => {
    if (url === '/lote') return respuesta(504, {});
    vivos++; maximo = Math.max(maximo, vivos);
    await new Promise((ok) => setTimeout(ok, 2));
    vivos--;
    return respuesta(200, {success: true});
  }});
  await Promise.all([1, 2, 3, 4].map((n) => llamar({n})));
  assert.equal(maximo, 1);
  const urls = [];
  const sin = crearLote({...rutas, ventanaMs: 2, pedir: async (url) => { urls.push(url); return respuesta(503, {error: 'sin motor'}); }});
  const rs = await Promise.allSettled([1, 2, 3].map((n) => sin({n})));
  assert.ok(rs.every((x) => x.status === 'rejected' && x.reason.message === 'sin motor'));
  assert.deepEqual(urls, ['/lote']);
});

// El servidor a veces contesta con una página (login o corte del hosting): el ingeniero veía «Unexpected token '<'».
const pagina = (status, html, extra = {}) => Object.assign(new Response(html, {status, headers: {'Content-Type': 'text/html'}}), extra);
test('a page instead of JSON is explained: expired session, time cut, rate limit', async () => {
  const {leerRespuestaMotor} = await import('../../resources/js/cad/engine/motorBackend.js');
  await assert.rejects(leerRespuestaMotor(pagina(200, '<!DOCTYPE html><form action="/login"><input name="password">')), (e) => e.sesion && /sesión venció/.test(e.message));
  await assert.rejects(leerRespuestaMotor(pagina(419, '<html>Page Expired')), (e) => e.sesion === true);
  await assert.rejects(leerRespuestaMotor(pagina(504, '<html>Gateway Timeout')), (e) => e.tiempo && /HTTP 504/.test(e.message));
  await assert.rejects(leerRespuestaMotor(pagina(429, '<html>Too Many')), (e) => e.limite === true);
  assert.deepEqual(await leerRespuestaMotor(respuesta(504, {success: false, error: 'x'})), {success: false, error: 'x'});
});

test('batch cut by the host: cases go one by one; expired session: stops with its message', async () => {
  const urls = [];
  const r = await analizarCasosSismicos(casos, {...rutas, pedir: async (url, o) => { urls.push(url); return url === '/lote' ? pagina(504, '<html>timeout') : respuesta(200, {success: true, n: JSON.parse(o.body).seismicCaseName}); }});
  assert.deepEqual(urls, ['/lote', '/sola', '/sola']); assert.deepEqual(r.map((x) => x.n), ['SDX', 'DER XX']);
  const otra = [];
  await assert.rejects(analizarCasosSismicos(casos, {...rutas, pedir: async (url) => { otra.push(url); return pagina(200, '<html><a href="/login">'); }}), (e) => e.sesion === true);
  assert.deepEqual(otra, ['/lote']);
  await assert.rejects(analizarCasosSismicos([casos[0]], {...rutas, pedir: async () => pagina(504, '<html>')}), (e) => e.tiempo === true);
});
