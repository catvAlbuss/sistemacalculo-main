import test from 'node:test';
import assert from 'node:assert/strict';
import {conEfecto, efectoEntre, fotoDelDibujo, ordenarPorPedido, pedidoSinVerse, textoDelEfecto} from '../../resources/js/ingenieria/agente/efectoDibujo.js';
import {runAgent, AGENTE_SERVIDOR} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {correccionesPosibles, errorDeCorreccion} from '../../resources/js/ingenieria/agente/correccionesPanel.js';
import {estribosDeTexto, materialesDeSesion, correccionesDeSesion} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {conMateriales} from '../../resources/js/ingenieria/criterios/materiales.js';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';
import {createDrawingContext} from '../../resources/js/ingenieria/cad/drawingContext.js';
import {repartirBloques} from '../../resources/js/ingenieria/agente/respuestaVisual.js';

let id = 0;
const texto = (t, x, y) => ({objectId: ++id, dxfTypeName: 'MTEXT', layer: 'T', contents: t, location: {x, y}, geometricExtents: {min: {x, y}, max: {x: x + 1, y: y + 0.2}}});
const linea = (x0, y0, x1, y1) => ({objectId: ++id, dxfTypeName: 'LINE', layer: 'L', startPoint: {x: x0, y: y0}, endPoint: {x: x1, y: y1}, geometricExtents: {min: {x: Math.min(x0, x1), y: Math.min(y0, y1)}, max: {x: Math.max(x0, x1), y: Math.max(y0, y1)}}});
const SECCIONES = [{titulo: 'PLANO DE LOSA', lamina: 'E-03', escala: 1, origen: {x: 0, y: 0}, caja: {x0: 0, y0: 0, x1: 10, y1: 10}},
  {titulo: 'PÓRTICO B-B', lamina: 'E-06', escala: 1, origen: {x: 20, y: 0}, caja: {x0: 20, y0: 0, x1: 30, y1: 10}}];
function contexto(entidades) {
  return {memoria: {seccionesDibujo: SECCIONES}, revisionDibujo: 0, revisionUsuario: 0, antesDeCambiar: null, entidades,
    tocar() { this.antesDeCambiar?.(); }, entidadesDelAgente() { return this.entidades; },
    redibujar(nuevas) { this.tocar(); this.entidades = nuevas; this.revisionDibujo++; }};
}
const base = () => [texto('V(0.30x0.40)', 2, 2), linea(0, 1, 9, 1), texto('V-101', 22, 3), texto('29/12/2026', 50, 1)];

test('redibujar lo mismo NO es un cambio, aunque las entidades sean otras', async () => {
  const ctx = contexto(base());
  const {efecto} = await conEfecto(ctx, async () => ctx.redibujar(base()));
  assert.equal(ctx.revisionDibujo, 1);
  assert.equal(efecto.cambio, false);
});

test('dice en qué plano cambió, qué decía y qué dice ahora; también ve cambios solo de líneas', async () => {
  const ctx = contexto(base());
  const {efecto} = await conEfecto(ctx, async () => ctx.redibujar([texto('V(0.30x0.60)', 2, 2), linea(0, 1, 9, 1), texto('V-101', 22, 3), texto('29/12/2026', 50, 1)]));
  assert.deepEqual(efecto.zonas.map((z) => [z.titulo, z.lamina]), [['PLANO DE LOSA', 'E-03']]);
  assert.deepEqual(efecto.zonas[0].textos, [{antes: 'V(0.30x0.40)', ahora: 'V(0.30x0.60)', veces: 1}]);
  assert.match(textoDelEfecto(efecto), /PLANO DE LOSA \(E-03\): «V\(0.30x0.40\)» → «V\(0.30x0.60\)»/);
  const soloLinea = contexto(base());
  const r = await conEfecto(soloLinea, async () => { const b = base(); b[1] = linea(0, 1.3, 9, 1.3); soloLinea.redibujar(b); });
  assert.equal(r.efecto.cambio, true);
  assert.equal(r.efecto.zonas[0].titulo, 'PLANO DE LOSA');
});

test('una lámina que solo se corre de sitio no cuenta como cambiada', () => {
  const a = contexto(base()), b = contexto([texto('V(0.30x0.40)', 2, 2), linea(0, 1, 9, 1), texto('V-101', 27, 3), texto('29/12/2026', 50, 1)]);
  b.memoria.seccionesDibujo = [SECCIONES[0], {...SECCIONES[1], origen: {x: 25, y: 0}, caja: {x0: 25, y0: 0, x1: 35, y1: 10}}];
  assert.equal(efectoEntre(fotoDelDibujo(a), fotoDelDibujo(b)).cambio, false);
});

test('si solo cambia el rótulo, se sabe; y lo pedido que no aparece se avisa', async () => {
  const ctx = contexto(base());
  const {efecto} = await conEfecto(ctx, async () => { const b = base(); b[3] = texto('30/12/2026', 50, 1); ctx.redibujar(b); });
  assert.equal(efecto.soloRotulo, true);
  const otro = {cambio: true, zonas: [{titulo: 'A', textos: [{antes: 'x', ahora: '2'}]}, {titulo: 'B', textos: [{antes: 'y', ahora: 'V(0.30x0.60)'}]}]};
  assert.deepEqual(pedidoSinVerse('la viga del eje B es de 30x60', otro), []);
  assert.deepEqual(pedidoSinVerse('la viga del eje B es de 25x50', otro), ['25x50']);
  assert.equal(ordenarPorPedido(otro, 'viga de 30x60').zonas[0].titulo, 'B');
});

const herramienta = (run) => [{name: 'corregir_estructura', description: '', parameters: {type: 'object', properties: {}}, run}];
const pedir = (ctx, run, text = 'cambia la losa a maciza') => runAgent({text, accionSolicitada: {herramienta: 'corregir_estructura', args: {}, directa: true}, settings: AGENTE_SERVIDOR, context: ctx, skills: herramienta(run),
  fetchImpl: async () => { throw new Error('no debe usar la IA'); }});

test('el agente no dice «cambié» si el plano salió igual: lo primero que se lee es que no cambió', async () => {
  const ctx = {...contexto(base()), registrarPedido: async () => {}};
  const r = await pedir(ctx, async (_a, c) => { c.redibujar(base()); return {ok: true, mensaje: 'Cambié Tipo de losa a maciza.'}; });
  assert.equal(r.dibujoCambiado, false);
  assert.match(r.reply, /^⚠ El plano sigue IGUAL/);
});

test('cuando sí cambia, devuelve el efecto con dónde y no gasta IA', async () => {
  const ctx = {...contexto(base()), registrarPedido: async () => {}};
  const r = await pedir(ctx, async (_a, c) => { c.redibujar([texto('LOSA MACIZA', 2, 2), ...base().slice(1)]); return {ok: true, mensaje: 'Cambié Tipo de losa a maciza.'}; });
  assert.equal(r.dibujoCambiado, true);
  assert.equal(r.efecto.zonas[0].lamina, 'E-03');
  assert.doesNotMatch(r.reply, /sigue IGUAL/);
});

test('un cambio que solo tocó la fecha del rótulo no se da por hecho', async () => {
  const ctx = {...contexto(base()), registrarPedido: async () => {}};
  const r = await pedir(ctx, async (_a, c) => { const b = base(); b[3] = texto('30/12/2026', 50, 1); c.redibujar(b); return {ok: true, mensaje: 'Cambié algo.'}; });
  assert.equal(r.dibujoCambiado, false);
  assert.match(r.reply, /^⚠ Solo cambió el rótulo/);
});

test('estribos dichos por el ingeniero: se entienden y rigen mientras se dibuja', () => {
  assert.deepEqual(estribosDeTexto('3/8" 1@.05, 8@.10, resto @.20'), {barra: '3/8"', distribucion: '1@0.05, 8@0.10, Rto.@0.20 C/E'});
  assert.deepEqual(estribosDeTexto('8 a 10 cm, resto a 25 cm'), {barra: null, distribucion: '1@0.05, 8@0.10, Rto.@0.25 C/E'});
  assert.equal(estribosDeTexto('más juntos'), null);
  const antes = CRITERIOS.columnas.distribucionPorSeccion({b: 0.3, h: 0.3});
  const m = materialesDeSesion({memoria: {decisionesSesion: [{clave: 'estribos', valor: '3/8": 1@0.05, 8@0.10, Rto.@0.20 C/E'}]}});
  assert.equal(conMateriales(m, () => CRITERIOS.columnas.distribucionPorSeccion({b: 0.3, h: 0.3})), '1@0.05, 8@0.10, Rto.@0.20 C/E');
  assert.equal(CRITERIOS.columnas.distribucionPorSeccion({b: 0.3, h: 0.3}), antes);
});

test('«losa maciza» es toda la losa; «aligerada y maciza», solo los baños; el cimiento corrido se puede quitar', () => {
  assert.equal(correccionesDeSesion([{clave: 'losa', valor: 'maciza'}]).todaMaciza, true);
  assert.equal(correccionesDeSesion([{clave: 'losa', valor: 'aligerada y maciza'}]).todaMaciza, false);
  assert.equal(correccionesDeSesion([{clave: 'cimientoCorrido', valor: false}]).cimientoCorrido, false);
});

test('el formulario solo ofrece lo que hay en el plano y arma la herramienta exacta', () => {
  const modelo = {plantas: [{vigas: [{eje: 'B', b: 0.3, h: 0.6}, {eje: '5', b: 0.3, h: 0.4}], losa: {espesor: 0.2, panos: [{}]}}], columnas: [{tipo: 'C1', eje: '5/B', b: 0.4, h: 0.4}], cimentacion: {platea: {acero: {barra: '3/4"', sep: 0.15}}, hz: 0.7, df: 2}, materiales: {fc: {columnas: 210}}};
  const g = correccionesPosibles({modeloEstructural: modelo}), de = (grupo, el) => g.find((x) => x.id === grupo).elementos.find((x) => x.id === el);
  assert.deepEqual(de('vigas', 'viga:B').armar('30x70'), {herramienta: 'cambiar_elemento', args: {accion: 'cambiar', elemento: 'viga', eje: 'B', seccion: '30x70'}, pedido: 'La viga del eje B es de 30x70'});
  assert.equal(de('cimentacion', 'acero').actual, 'Ø3/4" @0.15');
  assert.equal(de('losa', 'tipoLosa').actual, 'aligerada');
  assert.match(errorDeCorreccion(de('vigas', 'viga:B'), '30'), /30x60/);
  assert.equal(errorDeCorreccion(de('vigas', 'viga:B'), '0.30 x 0.70'), null);
  assert.deepEqual(correccionesPosibles({}), []);
});

test('con la tarjeta a la vista la respuesta se acorta, pero lo que NO cumple nunca se esconde', () => {
  const b = [{tipo: 'texto', texto: 'Cambié'}, {tipo: 'ok', texto: 'a'}, {tipo: 'mal', texto: 'NO cumple'}, {tipo: 'lista', items: []}, {tipo: 'titulo', texto: 'Análisis'}, {tipo: 'texto', texto: 'z'}];
  const r = repartirBloques(b);
  assert.deepEqual(r.visibles.map((x) => x.texto), ['Cambié', 'NO cumple', 'Análisis', 'z']);
  assert.equal(r.detalle.length, 2);
});

test('ordenar los rótulos recién dibujados (aún sin marca) no cuenta como tocar la arquitectura', () => {
  const fijo = {...texto('SALA', 1, 1), transformBy() {}}, nuevo = {...texto('V-101', 5, 5), transformBy() {}};
  const lista = [fijo];
  const db = {tables: {blockTable: {modelSpace: {newIterator: () => ({toArray: () => lista}), getIdAt: (q) => lista.find((e) => e.objectId === q)}}}};
  const ctx = createDrawingContext({getDatabase: () => db, dm: {AcGeMatrix3d: {makeTranslation: () => ({})}}});
  ctx.iniciarGeneracion('laminas:X');
  lista.push(nuevo);
  ctx.moverEntidades('ordenar', [{id: nuevo.objectId, dx: 1, dy: 0}]);
  assert.equal(ctx.revisionUsuario, 0);
  ctx.moverEntidades('mover', [{id: fijo.objectId, dx: 1, dy: 0}]);
  assert.equal(ctx.revisionUsuario, 1, 'lo del arquitecto sí cuenta');
});

test('la tarjeta muestra primero el plano donde se busca lo pedido', () => {
  const z = (titulo, ahora) => ({titulo, textos: [{antes: 'Hz = 0.60 m', ahora, veces: 1}]});
  const e = {cambio: true, zonas: [z('PLANO DE PÓRTICO EJE A-A', 'Hz = 0.70 m'), z('DETALLE DE LA CIMENTACIÓN', 'Hz = 0.70 m'), z('PLANO DE CIMENTACIÓN', 'Hz = 0.70 m')]};
  assert.deepEqual(ordenarPorPedido(e, 'Hz = 0.70 m').zonas.map((x) => x.titulo), ['PLANO DE CIMENTACIÓN', 'DETALLE DE LA CIMENTACIÓN', 'PLANO DE PÓRTICO EJE A-A']);
});

test('un dibujo cuyo título lleva la medida sale una sola vez, no como uno que se fue y otro que llegó', () => {
  const foto = (hz, extra) => ({usuario: 0, firmas: new Map([[`DETALLE: PLATEA Hz=${hz} m|linea|1`, [{seccion: {titulo: `DETALLE: PLATEA Hz=${hz} m`}, texto: null, caja: null, id: 1}]],
    [`DETALLE: PLATEA Hz=${hz} m|texto|${hz}`, [{seccion: {titulo: `DETALLE: PLATEA Hz=${hz} m`}, texto: `Hz=${hz}`, caja: null, id: 2}]], ...extra])});
  const e = efectoEntre(foto('0.60', []), foto('0.70', []));
  assert.deepEqual(e.zonas.map((z) => [z.titulo, z.entidades]), [['DETALLE: PLATEA Hz=0.70 m', 1]]);
  assert.equal(e.zonas[0].textos[0].antes, 'Hz=0.60');
});
