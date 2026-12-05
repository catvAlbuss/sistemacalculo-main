// Fuerzas internas del CAD (engine/frameForceBackend.js → motorBackend.pedirConEspera): el hosting
// corta una petición larga con «504 Gateway Time-out» (una página HTML). El cálculo va en segundo
// plano y el navegador pregunta por el resultado; un corte llega como un mensaje claro, no como HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pedirConEspera} from '../../resources/js/cad/engine/motorBackend.js';

const resp = (status, cuerpo) => new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), {status});
const PAGINA_504 = '<html><head><title>504 Gateway Time-out</title></head><body><center><h1>504 Gateway Time-out</h1></center><hr><center>nginx</center></body></html>';
const sinEspera = {dormir: async () => {}, alEsperar: () => {}};

test('un 504 del hosting se explica en palabras, sin el HTML de la página', async () => {
    await assert.rejects(
        pedirConEspera('/api/backend/frame-forces', {method: 'POST', headers: {}}, {urlTrabajo: '/api/backend/trabajo', pedir: async () => resp(504, PAGINA_504), ...sinEspera}),
        (e) => e.tiempo === true && /cortó el cálculo por tiempo \(HTTP 504\)/.test(e.message) && !/<html|nginx/.test(e.message),
    );
});

test('pide en segundo plano y espera el resultado preguntando por el trabajo', async () => {
    const pedidas = [];
    const consultas = [];
    const respuestas = [resp(202, {success: true, pendiente: true}), resp(202, {success: true, pendiente: true}), resp(200, {success: true, frameForces: [{id: 'F1'}]})];
    const r = await pedirConEspera('/api/backend/frame-forces', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}, {
        urlTrabajo: '/api/backend/trabajo',
        pedir: async (url, o) => { pedidas.push([url, o.headers['X-Motor-Async']]); return resp(202, {success: true, trabajo: 'a'.repeat(24)}); },
        consultar: async (url) => { consultas.push(url); return respuestas.shift(); },
        ...sinEspera,
    });
    assert.deepEqual(pedidas, [['/api/backend/frame-forces', '1']]);
    assert.equal(consultas.length, 3);
    assert.equal(consultas[0], '/api/backend/trabajo/' + 'a'.repeat(24));
    assert.equal(r.ok, true);
    assert.deepEqual(r.body.frameForces, [{id: 'F1'}]);
});

test('un servidor sin modo en segundo plano responde de frente y eso es el resultado', async () => {
    const r = await pedirConEspera('/api/backend/frame-forces', {method: 'POST', headers: {}}, {urlTrabajo: '/api/backend/trabajo', pedir: async () => resp(200, {success: true, frameForces: []}), ...sinEspera});
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
});
