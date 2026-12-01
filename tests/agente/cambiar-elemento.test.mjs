// Cambiar un elemento puntual: se entiende el pedido, se ubica en el plano, se rediseña y se redibuja con
// la medida del ingeniero, sin tocar los demás elementos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {agregarCambio, aplicarAZapatas, cambioDelTexto, cambioDeViga, columnasConCambios, medidas, mismoCruce} from '../../resources/js/ingenieria/agente/cambiosElementos.js';
import {resolverCambio, verificacion} from '../../resources/js/ingenieria/agente/skills/elementos.js';
import {modeloE2k} from '../../resources/js/ingenieria/analisis/modeloE2k.js';
import {runAgent, AGENTE_SERVIDOR} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {PLANOS} from '../../scripts/agente/planos.mjs';
import {paresDelManifiesto} from '../../scripts/agente/pares-entrenamiento.mjs';

test('entiende el pedido sin IA: elemento, lugar y medida nueva', () => {
  const casos = {
    'la viga del eje B es de 30x60': {elemento: 'viga', eje: 'B', b: 0.3, h: 0.6},
    'cambia la viga del eje 14 entre A y C a 0.25 x 0.50': {elemento: 'viga', eje: '14', entre: ['A', 'C'], b: 0.25, h: 0.5},
    'la viga del eje V´ en el techo va de 25 por 40 cm': {elemento: 'viga', eje: 'V´', planta: 'techo', b: 0.25, h: 0.4},
    'la viga del eje B debe ser 30x60 en vez de 25x40': {elemento: 'viga', eje: 'B', b: 0.3, h: 0.6},
    'cambia la viga del eje 2 de 25x40 a 30x70': {elemento: 'viga', eje: '2', b: 0.3, h: 0.7},
    'la columna B/3 de 40x50': {elemento: 'columna', cruces: ['B/3'], b: 0.4, h: 0.5},
    'la columna del eje B con 3 es de 40x50': {elemento: 'columna', cruces: ['B/3'], b: 0.4, h: 0.5},
    'las columnas C1 son de 30x50': {elemento: 'columna', tipo: 'C1', b: 0.3, h: 0.5},
    'alarga la placa PL2 a 1.50x1.20': {elemento: 'columna', tipo: 'PL2', b: 1.5, h: 1.2},
    'la zapata A/1 de 1,50x1,80': {elemento: 'zapata', cruces: ['A/1'], b: 1.5, h: 1.8},
    'agranda la zapata Z3 a 180x200': {elemento: 'zapata', tipo: 'Z3', b: 1.8, h: 2},
    'las vigas de cimentación de 30x70': {elemento: 'viga_cimentacion', b: 0.3, h: 0.7},
    'quita mi cambio': {accion: 'quitar'},
    'deshaz el último cambio': {accion: 'quitar'},
  };
  for (const [t, esperado] of Object.entries(casos)) assert.deepEqual(cambioDelTexto(t), esperado, t);
  // Lo ambiguo, lo que no trae medida o es una pregunta no se adivina: lo interpreta el modelo.
  for (const t of ['la viga está mal', '¿por qué la viga del eje B es de 30x60?', 'la viga de 30x60', 'la columna de 40x50', 'el aligerado es de 25', 'cómo queda la viga del eje B de 30x60', 'vigas 25x40, 30x60 y 30x70 en el eje B']) assert.equal(cambioDelTexto(t), null, t);
  assert.deepEqual(medidas('0.30 x 0.60'), [0.3, 0.6]);
  assert.ok(mismoCruce('3/B', 'b/03') && mismoCruce("V'/1", '1/V´') && !mismoCruce('3/B', '3/C'));
});

// Planta 2 x 3 de columnas de 0.30 con una L de 1.00x0.80 (e 0.25) en la esquina 1/A.
const rect = (x, y, b, h) => [{x: x - b / 2, y: y - h / 2}, {x: x + b / 2, y: y - h / 2}, {x: x + b / 2, y: y + h / 2}, {x: x - b / 2, y: y + h / 2}];
const col = (eje, x, y) => ({tipo: 'C1', eje, x, y, b: 0.3, h: 0.3, forma: 'rectangular', area: 0.09, espesor: 0.3, nodo: {x, y}, contorno: rect(x, y, 0.3, 0.3), bloque: 0});
const L = {...col('1/A', 0.35, 0.25), tipo: 'PL1', forma: 'L', b: 1, h: 0.8, area: 0.3875, espesor: 0.25, clase: 'placa', nodo: {x: 0, y: 0},
  contorno: [[-0.15, -0.15], [0.85, -0.15], [0.85, 0.1], [0.1, 0.1], [0.1, 0.65], [-0.15, 0.65]].map(([x, y]) => ({x, y}))};
const planta = () => [L, col('1/B', 5, 0), col('1/C', 10, 0), col('2/A', 0, 4), col('2/B', 5, 4), col('2/C', 10, 4)].map((c) => ({...c, contorno: c.contorno.map((p) => ({...p}))}));
const caja = (c) => [['x', Math.min], ['x', Math.max], ['y', Math.min], ['y', Math.max]].map(([k, f]) => Math.round(f(...c.contorno.map((p) => p[k])) * 1000) / 1000);

test('la columna cambia de medida sin salirse del borde ni tocar a las demás', () => {
  const r = columnasConCambios(planta(), [{elemento: 'columna', cruces: ['A/2', '2/B'], b: 0.5, h: 0.6}]), de = (e) => r.find((c) => c.eje === e);
  // 2/A: borde izquierdo y superior → esas caras no se mueven. 2/B: borde superior, centrada en X.
  assert.deepEqual(caja(de('2/A')), [-0.15, 0.35, 3.55, 4.15]);
  assert.deepEqual(caja(de('2/B')), [4.75, 5.25, 3.55, 4.15]);
  assert.equal(de('2/A').area, 0.3); assert.ok(Math.abs(de('2/A').x - 0.1) < 1e-9);
  assert.equal(de('2/A').tipo, de('2/B').tipo); assert.notEqual(de('2/A').tipo, de('1/B').tipo);
  for (const e of ['1/A', '1/B', '1/C', '2/C']) assert.deepEqual(caja(de(e)), caja(planta().find((c) => c.eje === e)), e);
  assert.ok(r.every((c) => c.at >= 0));
  const igual = planta(); assert.equal(columnasConCambios(igual, []), igual);
});

test('la placa en L se alarga desde su esquina y conserva el espesor', () => {
  const [pl] = columnasConCambios(planta(), [{elemento: 'columna', cruces: ['1/A'], b: 1.5, h: 1.2}]);
  assert.deepEqual(caja(pl), [-0.15, 1.35, -0.15, 1.05]);
  assert.ok(Math.abs(pl.area - 0.25 * (1.5 + 1.2 - 0.25)) < 1e-4, `${pl.area}`);
  assert.equal(pl.espesor, 0.25); assert.equal(pl.forma, 'L');
});

test('la viga se cambia en todo el eje, en un tramo o solo en una planta; el último pedido manda', () => {
  const cs = planta(), tramo = (e, d, h, p) => cambioDeViga(cambios, {eje: e, desde: cs.find((c) => c.eje === d), hasta: cs.find((c) => c.eje === h), columnas: cs, planta: p});
  let cambios = [{elemento: 'viga', eje: '1', b: 0.3, h: 0.6}];
  assert.equal(tramo('1', '1/A', '1/B').h, 0.6); assert.equal(tramo('2', '2/A', '2/B'), null);
  cambios = agregarCambio(cambios, {elemento: 'viga', eje: '1', entre: ['B', 'C'], b: 0.3, h: 0.5});
  assert.equal(tramo('1', '1/A', '1/B').h, 0.6); assert.equal(tramo('1', '1/B', '1/C').h, 0.5);
  cambios = [{elemento: 'viga', eje: '2', planta: 'techo', b: 0.25, h: 0.4}];
  assert.equal(tramo('2', '2/A', '2/B', 'techo').h, 0.4); assert.equal(tramo('2', '2/A', '2/B', 'entrepiso'), null);
  // Mismo destino: se reemplaza; un cruce repetido sale del cambio anterior.
  assert.equal(agregarCambio([{elemento: 'viga', eje: '1', b: 0.3, h: 0.6}], {elemento: 'viga', eje: '1', b: 0.3, h: 0.7}).length, 1);
  const r = agregarCambio([{elemento: 'columna', cruces: ['1/B', '1/C'], b: 0.4, h: 0.4}], {elemento: 'columna', cruces: ['C/1'], b: 0.5, h: 0.5});
  assert.deepEqual(r.map((c) => c.cruces), [['1/B'], ['C/1']]);
});

test('la zapata conserva al ras la cara del lindero; si no, queda centrada en su columna', () => {
  const cs = planta().filter((c) => /[BC]$/.test(c.eje) && c.eje.startsWith('1')); // 1/B interior, 1/C
  const z = [{x0: 4.4, x1: 5.6, y0: -0.15, y1: 1.05, B: 1.2, L: 1.2}, {x0: 9.4, x1: 10.6, y0: -0.6, y1: 0.6, B: 1.2, L: 1.2}];
  assert.equal(aplicarAZapatas(z, cs, [{elemento: 'zapata', cruces: ['1/B'], b: 1.8, h: 2}]), 1);
  assert.deepEqual([z[0].x0, z[0].x1, z[0].y0, z[0].y1, z[0].B, z[0].L, z[0].fija], [4.1, 5.9, -0.15, 1.85, 1.8, 2, true]);
  assert.deepEqual([z[1].x0, z[1].B, z[1].fija], [9.4, 1.2, undefined]);
});

test('lo que no existe en el plano se dice con lo que sí hay, y no se cambia nada', () => {
  const E = {columnas: planta(), ejesNombrados: ['1', '2', 'A', 'B', 'C'].map((nombre) => ({nombre}))}, ctx = {memoria: {modeloEstructural: {niveles: 1, cimentacion: {tipo: 'zapatas', zapatas: [{tipo: 'Z1', ejes: ['2/A']}]}}}};
  const error = (a) => resolverCambio(a, ctx, E).error, ok = (a) => resolverCambio(a, ctx, E).cambio;
  assert.match(error({elemento: 'viga', eje: 'Z', b: 0.3, h: 0.6}), /No encuentro el eje «Z».*1, 2, A, B, C/);
  assert.match(error({elemento: 'viga', eje: '1', entre: ['A', 'Z'], b: 0.3, h: 0.6}), /hay columnas en A, B, C/);
  assert.match(error({elemento: 'viga', eje: '1', planta: 'entrepiso', b: 0.3, h: 0.6}), /un piso/);
  assert.match(error({elemento: 'columna', cruces: ['9/Z'], b: 0.4, h: 0.4}), /No hay columna en 9\/Z/);
  assert.match(error({elemento: 'columna', tipo: 'C9', b: 0.4, h: 0.4}), /Hay: PL1, C1/);
  assert.match(error({elemento: 'columna', cruces: ['1/A'], b: 0.25, h: 0.25}), /mayores que eso/);
  assert.match(error({elemento: 'zapata', cruces: ['1/A'], b: 0.8, h: 0.9}), /no cubre la columna/);
  assert.match(error({elemento: 'viga', eje: '1', b: 3, h: 6}), /fuera de lo que se dibuja/);
  assert.match(error({elemento: 'viga', eje: '1'}), /Dime la medida/);
  assert.match(resolverCambio({elemento: 'zapata', cruces: ['2/A'], b: 2, h: 2}, {memoria: {modeloEstructural: {cimentacion: {tipo: 'platea'}}}}, E).error, /es platea/);
  assert.deepEqual(ok({elemento: 'zapata', tipo: 'Z1', seccion: '1.50x1.50'}), {elemento: 'zapata', b: 1.5, h: 1.5, cruces: ['2/A']});
  assert.deepEqual(ok({elemento: 'columna', tipo: 'C1', seccion: '40x40'}).cruces, ['1/B', '1/C', '2/A', '2/B', '2/C']);
  assert.deepEqual(ok({elemento: 'viga', eje: '02', entre: ['a', 'B'], seccion: '30x60'}), {elemento: 'viga', b: 0.3, h: 0.6, eje: '2', entre: ['A', 'B']});
});

test('dice si la medida pedida cumple; si no, la respeta y lo advierte', () => {
  const c = {elemento: 'viga', eje: '1', b: 0.25, h: 0.3}, con = (...armados) => ({plantas: [{vigas: armados.map((armado) => ({eje: '1', b: 0.25, h: 0.3, fija: true, armado}))}]});
  assert.match(verificacion(c, con({cumple: true})), /Cumple con las cargas de gravedad; falta el sismo/);
  assert.match(verificacion(c, {...con({cumple: true, fuente: 'análisis'}), cimentacion: {reacciones: {}}}), /con las fuerzas del análisis/);
  assert.match(verificacion(c, con({cumple: true}, {cumple: false, avisos: ['flexión']})), /NO CUMPLE: 1 de 2.*flexión.*Respeté tu medida/);
  assert.match(verificacion({elemento: 'zapata', cruces: ['1/B']}, {cimentacion: {zapatas: [{cumple: true, ejes: ['1/B', '1/C']}]}}), /la dibujé combinada \(1\/B con 1\/C\)/);
});

test('el modelo de análisis lleva la sección del tramo cambiado, piso por piso', () => {
  const cs = planta(), eje = (nombre, p, q) => ({nombre, p: {x: p[0], y: p[1]}, q: {x: q[0], y: q[1]}});
  const ejes = [eje('1', [-1, 0], [11, 0]), eje('2', [-1, 4], [11, 4]), eje('A', [0, -1], [0, 5]), eje('B', [5, -1], [5, 5]), eje('C', [10, -1], [10, 5])];
  const viga = (e, a, b, s = {}) => ({eje: e, entre: [a, b], b: 0.3, h: 0.4, ...s}), comunes = [viga('1', '1/A', '1/B'), viga('1', '1/B', '1/C'), viga('2', '2/A', '2/B'), viga('2', '2/B', '2/C'), viga('A', '1/A', '2/A'), viga('B', '1/B', '2/B'), viga('C', '1/C', '2/C')];
  const techo = comunes.map((v) => (v.eje === '1' && v.entre[1] === '1/C' ? {...v, h: 0.7, fija: true} : v));
  const {texto} = modeloE2k({estructura: {escala: 1, columnas: cs, ejesNombrados: ejes}, modelo: {niveles: 2, entrepisos: [3], techo: 6, vigas: comunes, plantas: [{vigas: comunes}, {vigas: techo}]}, datos: {}, nombre: 'x'});
  const de = (piso) => [...texto.matchAll(new RegExp(`LINEASSIGN  "(B\\d+)"  "${piso}"  SECTION "([^"]+)"`, 'g'))].map((m) => m[2]).sort();
  assert.deepEqual(de('Piso1'), Array(7).fill('V-30X40'));
  assert.deepEqual(de('Piso2'), [...Array(6).fill('V-30X40'), 'V-30X70']);
  assert.match(texto, /FRAMESECTION {2}"V-30X70"/);
});

test('el pedido inequívoco se ejecuta directo, sin IA que lo conteste con texto', async () => {
  const pasos = [], ctx = {memoria: {}, revisionDibujo: 0};
  const skill = {name: 'cambiar_elemento', description: '', parameters: {type: 'object', properties: {}}, run: async (args) => { pasos.push(args); ctx.revisionDibujo++; return {ok: true, mensaje: 'Cambié la viga.'}; }};
  const r = await runAgent({text: 'la viga del eje B es de 30x60', settings: AGENTE_SERVIDOR, context: ctx, skills: [skill], fetchImpl: async () => { throw new Error('llamó a la IA'); }});
  assert.deepEqual(pasos, [{accion: 'cambiar', elemento: 'viga', b: 0.3, h: 0.6, eje: 'B'}]);
  assert.equal(r.dibujoCambiado, true); assert.equal(r.reply, 'Cambié la viga.');
});

// Con un plano real (privado): redibujar no cambia nada más que lo pedido, y deshacer vuelve al inicio.
const BASE = join(PLANOS, 'estructuras');
const par = existsSync(join(BASE, 'pares.json')) ? paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync).find((p) => p.grupo === 'ilo' && p.id === 'modulo-07') : null;
test('ILO 7: cambiar una viga y deshacer deja la estructura exactamente como estaba', {skip: !par || !existsSync(par.rutaArquitectura), timeout: 240000}, async () => {
  const dm = await import('@mlightcad/data-model');
  const {createDrawingContext} = await import('../../resources/js/ingenieria/cad/drawingContext.js');
  const {SKILLS} = await import('../../resources/js/ingenieria/agente/skills/index.js');
  const {instalarRecorteXclip} = await import('../../resources/js/etabs/visor/recorteXclip.js');
  const {cargarPlantillaAdaptativa} = await import('../../scripts/agente/plantilla.mjs');
  const {AcDbLibreDwgMainThreadConverter} = await import('@mlightcad/libredwg-converter/node');
  dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
  instalarRecorteXclip({AcDbLibreDwgConverter: (await import('@mlightcad/libredwg-converter')).AcDbLibreDwgConverter, AcDbBlockReference: dm.AcDbBlockReference});
  const plantilla = await cargarPlantillaAdaptativa(), db = new dm.AcDbDatabase(), b = readFileSync(par.rutaArquitectura);
  await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, dm.AcDbFileType.DWG);
  let datos = {hz: '0.60', df: '1.50', zona: '3', suelo: 'S2', categoria: 'A2', qadm: '2'};
  const ctx = createDrawingContext({getDatabase: () => db, dm, loadTemplate: async () => plantilla, getProjectData: () => ({...datos}), setProjectData: (d) => { datos = {...datos, ...d}; }, afterDraw: () => {}});
  ctx.registrarAprendizaje = async () => ({ok: true});
  const hacer = (text) => runAgent({text, settings: AGENTE_SERVIDOR, context: ctx, fetchImpl: async () => { throw new Error('llamó a la IA'); }});
  // Toda la estructura menos lo que depende del orden: se compara antes y después.
  const foto = () => { const m = ctx.memoria.modeloEstructural; return {cubierta: m.cubierta, columnas: m.columnas, losa: m.losa, planos: m.planos, zapatas: m.cimentacion.zapatas, vigas: m.plantas.map((p) => p.vigas.map((v) => `${v.eje} ${(v.entre ?? []).join('-')} ${v.b}x${v.h}`))}; };
  await SKILLS.find((s) => s.name === 'plano_estructuras').run({cimentacion: 'zapatas'}, ctx);
  const inicial = foto();
  ctx.memoria.disenoColumnas = {C1: {tipo: 'C1', n: 12, barra: '5/8"', cumple: true, ratio: 0.5, columnas: 1}};
  const r = await hacer('la viga del eje C entre 14 y 10 es de 30x70');
  assert.equal(r.dibujoCambiado, true); assert.match(r.reply, /Vuelve a analizar/);
  assert.equal(ctx.memoria.disenoColumnas, undefined);              // el análisis era de otra estructura
  const cambiada = foto(), distintas = cambiada.vigas.map((p, i) => p.filter((v, j) => v !== inicial.vigas[i][j]));
  assert.deepEqual(distintas, [['C 14/C-10/C 0.3x0.7'], ['C 14/C-10/C 0.3x0.7']]);
  assert.deepEqual({...cambiada, vigas: 0}, {...inicial, vigas: 0});  // ni el techo, ni la losa, ni las zapatas
  const textos = ctx.entidadesDelAgente().map((e) => String(e.contents ?? e.textString ?? ''));
  assert.ok(textos.some((t) => /V\(0\.30x0\.70\)/.test(t)) && textos.some((t) => /\(0\.30x0\.70\) ·|V \(0\.30x0\.70\)/.test(t)), 'en la planta y en el pórtico');
  assert.deepEqual(datos.cambiosElementos.map((c) => c.eje), ['C']);  // queda con el proyecto
  const u = await hacer('quita mi cambio');
  assert.equal(u.dibujoCambiado, true); assert.deepEqual(foto(), inicial);
  // Al recargar la página: la sesión se pierde, pero el cambio rehace las MISMAS láminas (con zapatas, como
  // se generaron) y no vuelve a abrir el formulario de datos.
  ctx.memoria = {}; let formularios = 0;
  ctx.pedirDatos = async () => { formularios++; return null; };
  const tras = await hacer('la viga del eje C entre 14 y 10 es de 30x70');
  assert.equal(tras.dibujoCambiado, true, tras.reply); assert.equal(formularios, 0);
  assert.equal(typeof ctx.pedirDatos, 'function');
  assert.deepEqual(foto(), cambiada);
  assert.equal((await hacer('quita mi cambio')).dibujoCambiado, true); assert.deepEqual(foto(), inicial);
  const mal = await hacer('la viga del eje Z es de 30x60');
  assert.equal(mal.dibujoCambiado, false); assert.match(mal.reply, /No encuentro el eje «Z»/); assert.deepEqual(foto(), inicial);
});
