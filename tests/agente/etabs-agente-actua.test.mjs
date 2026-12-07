// El agente ACTÚA sobre el dibujo: un pedido de cambio termina con la lámina cambiada o con un aviso
// claro de que no cambió. Nunca con una respuesta de chat que parezca un cambio hecho.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runAgent, pideCambio, AGENTE_SERVIDOR} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {elegirEntidades} from '../../resources/js/ingenieria/agente/skills/edicionDirecta.js';

// Motor de IA falso: devuelve las respuestas en orden y guarda lo que se le pidió.
function motor(respuestas) {
  const pedidos = [];
  const fetchImpl = async (_url, {body}) => {
    pedidos.push(JSON.parse(body));
    const r = respuestas[Math.min(pedidos.length - 1, respuestas.length - 1)];
    const message = typeof r === 'string' ? {role: 'assistant', content: r}
      : {role: 'assistant', content: '', tool_calls: [{id: `c${pedidos.length}`, type: 'function', function: {name: r.tool, arguments: JSON.stringify(r.args ?? {})}}]};
    return {ok: true, json: async () => ({choices: [{message}], usage: {}})};
  };
  return {fetchImpl, pedidos};
}
// Dibujo falso con las mismas operaciones del contexto real (drawingContext.js).
let id = 0;
const txt = (contents, x, y, extra = {}) => ({dxfTypeName: 'MTEXT', layer: 'E-TEXTO', contents, height: 0.2, width: 0, rotation: 0, location: {x, y, z: 0}, objectId: ++id, ...extra});
function dibujo(entidades, seleccion = []) {
  return {
    memoria: {ubicacionesPlanos: [{titulo: 'PLANO DE CIMENTACIÓN', caja: {x0: 0, y0: 0, x1: 10, y1: 10}}, {titulo: 'PLANO DE LOSA ALIGERADA', caja: {x0: 20, y0: 0, x1: 30, y1: 10}}]},
    revisionDibujo: 0, entidades,
    entidadesDelAgente() { return this.entidades.filter((e) => !e.arquitectura); },
    seleccion: () => seleccion,
    modificar(_l, ids, fn) { const r = fn(this.entidades.filter((e) => ids.includes(e.objectId))); this.revisionDibujo++; return r; },
    moverEntidades(_l, movs) { for (const m of movs) { const e = this.entidades.find((q) => q.objectId === m.id); e.location.x += m.dx; e.location.y += m.dy; } this.revisionDibujo++; return movs.length; },
    borrarEntidades(_l, ids) { const n = this.entidades.length; this.entidades = this.entidades.filter((e) => !ids.includes(e.objectId)); this.revisionDibujo++; return n - this.entidades.length; },
  };
}
const editar = SKILLS.find((s) => s.name === 'editar_laminas');

test('distingue un pedido de cambio de una pregunta', () => {
  for (const t of ['cambia la cimentación a zapatas', 'está mal, la losa debe ser maciza', 'se confundió en el eje B, corrígelo', 'quita ese rótulo', 'mueve el cuadro a la derecha', 'la viga va con 0.30x0.60 en vez de 0.25x0.40', 'Borra lo seleccionado']) assert.equal(pideCambio(t), true, t);
  for (const t of ['¿por qué platea?', '¿cómo calculaste la zapata?', 'explícame la losa', 'qué falta', 'hola', '¿puedes cambiar la escala?']) assert.equal(pideCambio(t), false, t);
});

test('si el modelo contesta con texto a un pedido de cambio, se le exige actuar y el cambio se dibuja', async () => {
  const ctx = dibujo([txt('V(0.25x0.40)', 2, 2)]);
  const {fetchImpl, pedidos} = motor(['Claro, la viga debería ser de 0.30x0.60. Lo tendré en cuenta.', {tool: 'editar_laminas', args: {accion: 'reescribir', texto: 'V(0.25x0.40)', nuevo_texto: 'V(0.30x0.60)'}}, 'Hecho.']);
  const r = await runAgent({text: 'cambia el rótulo V(0.25x0.40) por V(0.30x0.60)', settings: AGENTE_SERVIDOR, context: ctx, fetchImpl});
  assert.equal(pedidos[0].tool_choice, 'auto');
  assert.equal(pedidos[1].tool_choice, 'required');           // la segunda vez no puede responder con texto
  assert.match(pedidos[1].messages.at(-1).content, /CAMBIO en su lámina/);
  assert.equal(ctx.entidades[0].contents, 'V(0.30x0.60)');   // el dibujo cambió de verdad
  assert.equal(r.dibujoCambiado, true);
  assert.doesNotMatch(r.reply, /NO cambió/);
  assert.match(r.reply, /Reescribí 1 texto/);
});

test('si la lámina no cambia, lo dice sin rodeos (y no lo dice en una pregunta)', async () => {
  const ctx = dibujo([txt('Z1', 1, 1)]);
  const registrados = [];
  ctx.registrarPedido = async (p) => { registrados.push(p); return {ok: true}; };
  const charla = motor(['Entendido, tomaré en cuenta que la columna está girada.']);
  const r = await runAgent({text: 'la columna del eje B está mal, corrígela', settings: AGENTE_SERVIDOR, context: ctx, fetchImpl: charla.fetchImpl});
  assert.equal(r.dibujoCambiado, false);
  assert.match(r.reply, /La lámina NO cambió con este pedido/);
  // Nunca un «no» vacío: queda registrado para enseñárselo y dice qué sí puede hacer ahora.
  assert.match(r.reply, /Lo dejé registrado/);
  assert.match(r.reply, /acota entre A y C/);
  assert.deepEqual(registrados.map((p) => p.texto), ['la columna del eje B está mal, corrígela']);
  assert.equal(charla.pedidos.length, 2);                      // insistió una vez
  const pregunta = await runAgent({text: '¿por qué pusiste platea?', settings: AGENTE_SERVIDOR, context: dibujo([txt('Z1', 1, 1)]), fetchImpl: motor(['Por las placas.']).fetchImpl});
  assert.doesNotMatch(pregunta.reply, /NO cambió/);
  assert.equal(registrados.length, 1);                          // una pregunta no se registra
});

test('editar_laminas: borra, mueve, reescribe y cambia tamaño solo en lo que dibujó el agente', async () => {
  const arq = txt('SALA', 3, 3, {arquitectura: true});
  const ctx = dibujo([txt('Z1', 1, 1), txt('Z1', 25, 5), txt('CORTE 2-2', 5, 5), arq]);
  // Por plano: solo el Z1 de la cimentación.
  let r = await editar.run({accion: 'borrar', texto: 'Z1', plano: 'cimentacion'}, ctx);
  assert.equal(r.ok, true); assert.equal(r.borrados, 1);
  assert.deepEqual(ctx.entidades.map((e) => e.contents), ['Z1', 'CORTE 2-2', 'SALA']);
  r = await editar.run({accion: 'mover', texto: 'corte 2-2', dx: 1.5, dy: -0.5}, ctx);
  assert.equal(r.ok, true); assert.deepEqual([ctx.entidades[1].location.x, ctx.entidades[1].location.y], [6.5, 4.5]);
  assert.match(r.mensaje, /1\.5 m a la derecha y 0\.5 m hacia abajo/);
  r = await editar.run({accion: 'tamano_texto', texto: 'CORTE', factor: 1.5}, ctx);
  assert.equal(r.ok, true); assert.ok(Math.abs(ctx.entidades[1].height - 0.3) < 1e-9);
  // La arquitectura no se toca: ni por texto ni por selección.
  r = await editar.run({accion: 'borrar', texto: 'SALA'}, ctx);
  assert.equal(r.ok, false); assert.match(r.error, /No encontré/);
  const conSeleccion = dibujo([txt('Z2', 1, 1), arq]); conSeleccion.seleccion = () => [arq.objectId];
  r = await editar.run({accion: 'borrar', seleccion: true}, conSeleccion);
  assert.equal(r.ok, false); assert.match(r.error, /arquitectura/);
  assert.equal(conSeleccion.entidades.length, 2);
  // Lo seleccionado del agente sí.
  conSeleccion.seleccion = () => [conSeleccion.entidades[0].objectId, arq.objectId];
  r = await editar.run({accion: 'borrar', seleccion: true}, conSeleccion);
  assert.equal(r.ok, true); assert.match(r.mensaje, /1 elemento\(s\) seleccionados no son de mis láminas/);
  assert.deepEqual(conSeleccion.entidades.map((e) => e.contents), ['SALA']);
});

test('editar_laminas: sin selección o sin coincidencias no cambia nada y lo dice; muchos rótulos se confirman', async () => {
  const ctx = dibujo([txt('C1', 1, 1)]);
  assert.match(elegirEntidades({seleccion: true}, ctx).error, /No hay nada seleccionado/);
  assert.match(elegirEntidades({texto: 'V-101', plano: 'portico'}, ctx).error, /No encuentro un plano «portico»/);
  assert.match((await editar.run({accion: 'mover', texto: 'C1'}, ctx)).error, /cuánto mover/);
  assert.equal(ctx.revisionDibujo, 0);
  const muchos = dibujo(Array.from({length: 20}, (_, i) => txt('C1', i, 1)));
  const r = await editar.run({accion: 'borrar', texto: 'C1'}, muchos);
  assert.equal(r.sinCambios, true); assert.equal(muchos.entidades.length, 20); assert.equal(r.opciones[0].args.confirmado, true);
  assert.equal((await editar.run(r.opciones[0].args, muchos)).borrados, 20);
});
