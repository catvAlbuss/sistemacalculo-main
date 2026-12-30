import test from 'node:test';
import assert from 'node:assert/strict';
import {rutaDirecta, runAgent, AGENTE_SERVIDOR} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {cambioDelTexto} from '../../resources/js/ingenieria/agente/cambiosElementos.js';

const corre = (t, m) => rutaDirecta(t, m);
test('correcciones con valor: exactas y sin IA', () => {
  assert.deepEqual(corre('usa zapatas en vez de platea'), {tool: 'corregir_estructura', args: {decision: 'cimentacion', valor: 'zapatas'}});
  assert.deepEqual(corre('la losa es de 25').args, {decision: 'espesorLosa', valor: '0.25'});
  assert.deepEqual(corre('la losa que sea maciza').args, {decision: 'losa', valor: 'maciza'});
  assert.equal(corre('cuánto es 1.4*0.45+1.7*0.2').args.expresion, '1.4*0.45+1.7*0.2');
  assert.equal(corre('el proyecto está en Huancayo').tool, 'datos_proyecto');
  assert.deepEqual(cambioDelTexto('la C1 que sea de 30x50'), {elemento: 'columna', b: 0.3, h: 0.5, tipo: 'C1'});
  assert.deepEqual(cambioDelTexto('la Z2 es de 1.50x1.80'), {elemento: 'zapata', b: 1.5, h: 1.8, tipo: 'Z2'});
});
test('lo que cambia el dibujo no se dispara con una negación, una duda o una parte', () => {
  for (const t of ['no generes las láminas todavía', 'no borres nada', 'quita la columna B2', 'borra la cota de abajo', 'quita los planos de arquitectura', 'la losa del baño es de 25', 'no uses platea', 'la losa es de 99', 'haz la lámina más grande', 'dibuja el detalle de la escalera', 'con IA: genera las láminas']) assert.equal(corre(t), null, t);
});
test('con una pregunta pendiente, la respuesta es para esa pregunta', () => {
  const m = {construccion: {pendiente: {clave: 'cimentacion', opciones: [{valor: 'zapatas', texto: 'Zapatas aisladas', recomendada: true}, {valor: 'platea', texto: 'Platea'}]}}};
  assert.deepEqual(corre('platea', m), {tool: 'construir_estructura', args: {accion: 'responder', clave: 'cimentacion', valor: 'platea'}});
  assert.equal(corre('sí', m).args.valor, 'zapatas');
  assert.equal(corre('gracias', m), null);
  assert.equal(corre('usa platea', {preguntaAbierta: {pregunta: '¿?', opciones: ['usa platea', 'x']}}), null);
});
test('en producción un pedido entendido no llama a la IA; uno abierto, sí', async () => {
  let llamadas = 0;
  const fetchImpl = async () => { llamadas++; return {ok: true, status: 200, json: async () => ({choices: [{message: {content: 'Depende del suelo.'}}]}), text: async () => ''}; };
  const skills = [{name: 'plano_estructuras', description: 'x', parameters: {type: 'object', properties: {}}, run: async () => ({ok: true, mensaje: 'Láminas listas.'})}];
  const pide = (text) => runAgent({text, settings: AGENTE_SERVIDOR, context: {memoria: {}}, skills, fetchImpl});
  assert.equal((await pide('quisiera las láminas')).directa, true);
  assert.match((await pide('hola')).reply, /sin gastar IA/);
  assert.equal(llamadas, 0);
  await pide('compara platea y zapatas en costo');
  assert.ok(llamadas > 0);
});
test('dos acciones en un pedido: se hacen las dos, en orden, y lo dibujado se revisa solo', async () => {
  const hechas = [];
  const hace = (name) => ({name, description: 'x', parameters: {type: 'object', properties: {}}, run: async (args) => { hechas.push(name); return {ok: true, mensaje: `${name} listo.`}; }});
  const fetchImpl = async () => { throw new Error('no debía llamar a la IA'); };
  await runAgent({text: 'genera las láminas y saca el metrado', settings: AGENTE_SERVIDOR, context: {memoria: {}}, skills: ['plano_estructuras', 'metrar_estructura', 'revisar_laminas'].map(hace), fetchImpl});
  assert.deepEqual(hechas, ['plano_estructuras', 'revisar_laminas', 'metrar_estructura']);
});
test('«¿qué falta?» responde al ingeniero, sin instrucciones para el modelo', async () => {
  const {estadoParaUsuario} = await import('../../resources/js/ingenieria/agente/estadoAgente.js');
  const t = estadoParaUsuario({memoria: {estructura: {titulo: 'PRIMER NIVEL', columnas: [1, 2]}, modeloEstructural: {}, paqueteLaminas: {cantidad: 2, codigos: ['E-01', 'E-02'], pendientes: ['q adm supuesto']}}, referenciaActual: () => ({modulo: 2, candidatos: [{serie: 1}]})});
  assert.match(t, /Falta:\n• q adm supuesto\n• El metrado/);
  assert.doesNotMatch(t, /[a-z]+_[a-z]+|no asumas|no los presentes|al ingeniero/i);
});
test('«¿qué falta?» por el camino completo, con las herramientas reales', async () => {
  const {SKILLS} = await import('../../resources/js/ingenieria/agente/skills/index.js');
  const out = await runAgent({text: 'qué falta', settings: AGENTE_SERVIDOR, context: {memoria: {}}, skills: SKILLS, fetchImpl: async () => { throw new Error('no debía llamar a la IA'); }});
  assert.equal(out.steps[0].result.ok, true);
  assert.match(out.reply, /genera las láminas/);
});
