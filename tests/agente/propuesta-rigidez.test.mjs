// No cumple la deriva: se busca con el análisis qué alargar, se propone sin tapar vanos y solo se dibuja
// cuando el ingeniero lo acepta.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buscarRigidez, textoVariante, varianteE2k, VARIANTE_CERO} from '../../resources/js/cad/engine/propuestaRigidez.js';
import {agenteCadMixin} from '../../resources/js/cad/mixins/analysis/agenteCad.js';
import {paqueteParaAgente} from '../../resources/js/cad/engine/disenoAgente.js';
import {aumentosDe, holguras} from '../../resources/js/ingenieria/analisis/holguraPlacas.js';
import {firmaRigidez, propuestaParaElIngeniero} from '../../resources/js/ingenieria/agente/skills/analisisEstructural.js';
import {runAgent, AGENTE_SERVIDOR} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';

const E2K = [
  '  FRAMESECTION  "PL1-100X80"  MATERIAL "FC"  SHAPE "Concrete L" D 1 B 0.8 TF 0.25 TW 0.25',
  '  FRAMESECTION  "C1-30X40"  MATERIAL "FC"  SHAPE "Concrete Rectangular" D 0.3 B 0.4',
  '  FRAMESECTION  "V-30X50"  MATERIAL "FC"  SHAPE "Concrete Rectangular" D 0.5 B 0.3',
  '  CONCRETESECTION  "PL1-100X80"  LONGBARMATERIAL "A615"',
  '  LINEASSIGN  "C1"  "Piso2"  SECTION "PL1-100X80"  ANG 0 RELEASE ""',
  '  LINEASSIGN  "C1"  "Piso1"  SECTION "PL1-100X80"  ANG 0 RELEASE ""',
  '  LINEASSIGN  "C2"  "Piso1"  SECTION "PL1-100X80"  ANG 270 RELEASE ""',
  '  LINEASSIGN  "C3"  "Piso1"  SECTION "C1-30X40"  ANG 0',
  '  LINEASSIGN  "B1"  "Piso1"  SECTION "V-30X50"',
].join('\r\n');
const PLACAS = [{linea: 'C1', maxX: 0.4, maxY: 1}, {linea: 'C2', maxX: 1, maxY: 0.2}];
const seccion = (t, n) => { const m = new RegExp(`FRAMESECTION\\s+"${n}".*?D ([\\d.]+) B ([\\d.]+)`).exec(t); return m && [Number(m[1]), Number(m[2])]; };
const deLinea = (t, l) => [...t.matchAll(new RegExp(`LINEASSIGN\\s+"${l}".*?SECTION "([^"]+)"`, 'g'))].map((m) => m[1]);

test('la variante alarga cada placa hasta su holgura, según hacia dónde mira, y no toca lo demás', () => {
  const t = varianteE2k(E2K, PLACAS, {...VARIANTE_CERO, ex: 0.6, ey: 0.5});
  assert.deepEqual(deLinea(t, 'C1'), ['PL1-100X80__C1', 'PL1-100X80__C1']);      // en todos sus pisos
  assert.deepEqual(seccion(t, 'PL1-100X80__C1'), [1.4, 1.3]);                      // ANG 0: D en X (tope 0.40)
  assert.deepEqual(seccion(t, 'PL1-100X80__C2'), [1.2, 1.4]);                      // ANG 270: D en Y (tope 0.20)
  assert.deepEqual(seccion(t, 'PL1-100X80'), [1, 0.8]);
  assert.match(t, /CONCRETESECTION {2}"PL1-100X80__C1"/); assert.match(t, /CONCRETESECTION {2}"PL1-100X80__C2"/);
  assert.match(t, /__C2" {2}ANG 270 RELEASE/);
  assert.deepEqual([seccion(t, 'V-30X50'), seccion(t, 'C1-30X40')], [[0.5, 0.3], [0.3, 0.4]]);
  const s = varianteE2k(E2K, PLACAS, {...VARIANTE_CERO, vigas: 0.1, columnas: 0.05});
  assert.deepEqual([seccion(s, 'V-30X50'), seccion(s, 'C1-30X40'), seccion(s, 'PL1-100X80')], [[0.6, 0.3], [0.35, 0.45], [1, 0.8]]);
  assert.equal(varianteE2k(E2K, PLACAS, VARIANTE_CERO), E2K);
});

// Edificio de mentira: la deriva baja con cada medida.
const edificio = (kx, ky, extra = () => 0) => async (v) => ({x: kx / (1 + v.ex) - extra(v), y: ky / (1 + v.ey) - extra(v), limite: 0.007});
const placas = [{linea: 'C1', maxX: 1, maxY: 1}];
test('la búsqueda da la menor medida que cumple, sin alargar la dirección que ya cumple', async () => {
  const evaluar = edificio(0.0098, 0.005), r = await buscarRigidez({evaluar, base: await evaluar(VARIANTE_CERO), placas});
  assert.equal(r.cumple, true); assert.deepEqual(r.variante, {ex: 0.4, ey: 0, vigas: 0, columnas: 0});
  const q = edificio(0.0098, 0.0091), s = await buscarRigidez({evaluar: q, base: await q(VARIANTE_CERO), placas});
  assert.deepEqual(s.variante, {ex: 0.4, ey: 0.3, vigas: 0, columnas: 0});
  assert.ok(s.llamadas <= 12, `${s.llamadas} análisis`); assert.equal(new Set(s.historial.map((h) => JSON.stringify([h.ex, h.ey, h.vigas, h.columnas]))).size, s.llamadas);
  // Las dos direcciones se ayudan (placas en T y L): reparte en vez de llevar una al tope.
  const juntas = async (v) => ({x: 0.0101 - 0.005 * v.ex - 0.0012 * v.ey, y: 0.0096 - 0.0056 * v.ey, limite: 0.007}), b = await buscarRigidez({evaluar: juntas, base: await juntas(VARIANTE_CERO), placas});
  assert.deepEqual(b.variante, {ex: 0.5, ey: 0.5, vigas: 0, columnas: 0});
  assert.equal(await buscarRigidez({evaluar, base: {x: 0.006, y: 0.007, limite: 0.007}, placas}), null);
});

test('si las placas no bastan sigue con vigas y columnas; si nada basta, lo dice', async () => {
  const conVigas = edificio(0.015, 0.005, (v) => v.vigas * 0.01), r = await buscarRigidez({evaluar: conVigas, base: await conVigas(VARIANTE_CERO), placas});
  assert.equal(r.cumple, true); assert.deepEqual(r.variante, {ex: 0.9, ey: 0, vigas: 0.1, columnas: 0}); // Y no hacía falta: se quita
  const nada = edificio(0.03, 0.005), n = await buscarRigidez({evaluar: nada, base: await nada(VARIANTE_CERO), placas});
  assert.equal(n.cumple, false);
  // Sin placas que puedan crecer no gasta análisis en ellas.
  const sinPlacas = await buscarRigidez({evaluar: nada, base: await nada(VARIANTE_CERO), placas: []});
  assert.equal(sinPlacas.cumple, false); assert.ok(sinPlacas.historial.every((h) => h.ex === 0 && h.ey === 0));
  // Lo que empeora la deriva no se queda en la propuesta.
  const empeora = async (v) => ({x: 0.02 + v.ex * 0.01, y: 0.02 + v.ey * 0.01, limite: 0.007}), e = await buscarRigidez({evaluar: empeora, base: await empeora(VARIANTE_CERO), placas});
  assert.deepEqual(e.variante, VARIANTE_CERO);
  assert.match(textoVariante(r.variante), /placas hasta 0\.90 m más en X, vigas 10 cm más peraltadas/);
});

const L = (eje, x, y) => ({tipo: 'PL1', eje, x: x + 0.35, y: y + 0.25, b: 1, h: 0.8, area: 0.3875, forma: 'L', espesor: 0.25, clase: 'placa', nodo: {x, y}, bloque: 0,
  contorno: [[-0.15, -0.15], [0.85, -0.15], [0.85, 0.1], [0.1, 0.1], [0.1, 0.65], [-0.15, 0.65]].map(([a, b]) => ({x: x + a, y: y + b}))});
const col = (eje, x, y) => ({tipo: 'C1', eje, x, y, b: 0.3, h: 0.3, forma: 'rectangular', area: 0.09, espesor: 0.3, nodo: {x, y}, bloque: 0, contorno: [[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]].map(([a, b]) => ({x: x + a, y: y + b}))});
const planta = () => [L('1/A', 0, 0), col('1/B', 5, 0), col('2/A', 0, 4), col('2/B', 5, 4)];

test('la holgura respeta puertas, ventanas, columnas vecinas y el borde del bloque', () => {
  const libre = holguras({columnas: planta()});
  assert.deepEqual(libre.map((h) => [h.eje, h.maxX, h.maxY]), [['1/A', 1, 1]]);   // solo la placa; tope 1 m
  const puerta = holguras({columnas: planta(), vanos: [{tipo: 'puerta', nombre: 'P-1', p: {x: 1.7, y: 0}}]})[0];
  assert.ok(puerta.maxX > 0.2 && puerta.maxX <= 0.35, `${puerta.maxX}`); assert.equal(puerta.limitaX, 'puerta P-1'); assert.equal(puerta.maxY, 1);
  const ventana = holguras({columnas: planta(), vanos: [{tipo: 'ventana', nombre: 'V-1', p: {x: 1.7, y: 0}}]})[0];
  assert.ok(ventana.maxX < puerta.maxX);
  const junto = holguras({columnas: [L('1/A', 0, 0), col('1/B', 2, 0), col('2/A', 0, 4), col('2/B', 5, 4)]})[0];
  assert.ok(junto.maxX <= 0.4 && /columna de 1\/B/.test(junto.limitaX)); assert.equal(junto.maxY, 1);
  // El bloque termina ahí: ni fuera del edificio ni cruzando la junta.
  const corto = holguras({columnas: [L('1/A', 0, 0), {...col('2/A', 0, 4)}, {...col('1/B', 5, 0), bloque: 1}]})[0];
  assert.equal(corto.maxX, 0); assert.equal(corto.limitaX, 'el borde del bloque');
  assert.deepEqual(aumentosDe([puerta], {ex: 0.9, ey: 0.3}).map((a) => [a.dx, a.dy]), [[puerta.maxX, 0.3]]);
  assert.deepEqual(aumentosDe([corto], {ex: 0.5, ey: 0}), []);
});

// Contexto mínimo del agente: la arquitectura se puede leer y no tiene vanos.
const contexto = () => ({memoria: {estructura: {escala: 1, columnas: planta()}, modeloEstructural: {plantas: []}}, readPlan: () => ({items: []}), revisionDibujo: 0});
const PROPUESTA = {cumple: true, variante: {ex: 0.4, ey: 0.2, vigas: 0.1, columnas: 0}, base: {x: 0.0098, y: 0.0075}, final: {x: 0.0068, y: 0.0066}, limite: 0.007, pruebas: 8};

test('el ingeniero ve qué cambia, de cuánto a cuánto, y decide con un botón', () => {
  const p = propuestaParaElIngeniero(PROPUESTA, contexto());
  assert.match(p.texto, /X 0\.0098 → 0\.0068, Y 0\.0075 → 0\.0066 \(límite 0\.007\)/);
  assert.match(p.texto, /PL1 de 1\/A: 1\.00x0\.80 → 1\.40x1\.00/); assert.match(p.texto, /vigas 10 cm más peraltadas/);
  assert.match(p.texto, /confírmalo con el arquitecto/);
  assert.deepEqual(p.opciones.map((o) => o.herramienta), ['aplicar_rigidez', 'estado_proyecto']);
  assert.deepEqual(p.opciones[0].args, {variante: PROPUESTA.variante, para: firmaRigidez(contexto())});
  assert.match(propuestaParaElIngeniero({...PROPUESTA, variante: {...VARIANTE_CERO, columnas: 0.1}}, contexto()).texto, /columnas C1 0\.30x0\.30 → 0\.40x0\.40/);
  const no = propuestaParaElIngeniero({...PROPUESTA, cumple: false}, contexto());
  assert.match(no.texto, /no encontré cómo.*placas nuevas/); assert.deepEqual(no.opciones, []);
  assert.equal(propuestaParaElIngeniero(null, contexto()), null);
  // Si la arquitectura no se puede leer no se sabe qué vano taparía: no propone alargar placas.
  const ciego = {...contexto(), readPlan: () => { throw new Error('sin plano'); }};
  assert.equal(propuestaParaElIngeniero({...PROPUESTA, variante: {...VARIANTE_CERO, ex: 0.4}}, ciego), null);
});

test('aceptar una propuesta que ya se aplicó o es de otra estructura no cambia nada', async () => {
  const s = SKILLS.find((x) => x.name === 'aplicar_rigidez'), ctx = contexto(), antes = JSON.stringify(ctx.memoria.estructura);
  const otra = contexto(); otra.memoria.estructura.columnas[0].b = 1.4;
  assert.notEqual(firmaRigidez(ctx), firmaRigidez(otra));
  const r = await s.run({variante: PROPUESTA.variante, para: firmaRigidez(otra)}, ctx);
  assert.equal(r.ok, false); assert.match(r.error, /propuesta vigente/); assert.equal(JSON.stringify(ctx.memoria.estructura), antes);
  // La IA no puede inventar una variante: sin propuesta del análisis no hay qué aplicar.
  for (const args of [{variante: PROPUESTA.variante}, {}]) assert.match((await s.run(args, contexto())).error, /propuesta vigente/);
});

test('el botón que confirma un cambio se ejecuta con sus argumentos, sin pasar por la IA', async () => {
  const llamado = [], args = {variante: PROPUESTA.variante, para: 'abc'};
  const skill = {name: 'aplicar_rigidez', description: '', parameters: {type: 'object', properties: {}}, run: async (a, ctx) => { llamado.push(a); ctx.revisionDibujo++; return {ok: true, mensaje: 'Apliqué la propuesta.'}; }};
  const r = await runAgent({text: 'Acepto: aplicar y redibujar', accionSolicitada: {herramienta: 'aplicar_rigidez', args}, settings: AGENTE_SERVIDOR, context: {memoria: {}, revisionDibujo: 0}, skills: [skill], fetchImpl: async () => { throw new Error('llamó a la IA'); }});
  assert.deepEqual(llamado, [args]); assert.equal(r.reply, 'Apliqué la propuesta.'); assert.equal(r.dibujoCambiado, true);
});

// Análisis Estructural con un motor de mentira: la deriva X depende del D de la placa.
const cadFalso = (dInicial = 0.0098) => {
  const abiertos = [];
  return Object.assign(Object.create(agenteCadMixin), {
    abiertos, _modeloDelAgente: {texto: E2K, nombre: 'm.e2k', placas: PLACAS}, actual: E2K,
    importarE2kTexto(t) { abiertos.push(t); this.actual = t; return true; }, async runSeismicAnalysis() {}, _initSeismic() {},
    _revisionAgenteActual() {
      const D = seccion(this.actual, 'PL1-100X80__C1')?.[0] ?? 1, v = (d, x) => ({grupo: `Sismo ${d}`, titulo: 'Deriva inelástica máxima', valor: x.toFixed(4)});
      return (this.revisionAgente = {parametros: {limiteDeriva: 0.007}, verificaciones: [v('X', dInicial / D), v('Y', 0.005)]});
    },
  });
};
test('Análisis Estructural propone con sus propios análisis y deja abierto el modelo original', async () => {
  const cad = cadFalso(), dicho = [], t = await cad.proponerRigidezAgente((x) => dicho.push(x));
  assert.match(t, /Propuesta para cumplir la deriva/); assert.ok(dicho.length >= 2 && dicho.every((x) => /Probé .*deriva X/.test(x)));
  assert.deepEqual(cad._propuestaRigidez.variante, {ex: 0.4, ey: 0, vigas: 0, columnas: 0}); assert.equal(cad._propuestaRigidez.cumple, true);
  assert.equal(cad.actual, E2K, 'el modelo abierto al final es el original');
  assert.deepEqual(paqueteParaAgente({columnas: [], propuestaRigidez: cad._propuestaRigidez}).propuestaRigidez, cad._propuestaRigidez);
  assert.equal('propuestaRigidez' in paqueteParaAgente({columnas: []}), false);
  const imposible = cadFalso(0.05); assert.match(await imposible.proponerRigidezAgente(), /no alcanza/);
  assert.equal(imposible._propuestaRigidez.cumple, false); assert.equal(imposible.actual, E2K);
  // 0.00704 se lee «0.0070», pero no cumple: se compara el valor sin redondear.
  const justo = cadFalso(), revision = justo._revisionAgenteActual; justo._revisionAgenteActual = function () { const r = revision.call(this); r.verificaciones[0].valor = '0.0070'; r.verificaciones[0].exacto = 0.00704; return r; };
  assert.ok(justo._derivasPorDireccion().x > 0.007);
  const cumple = cadFalso(0.006); assert.equal(await cumple.proponerRigidezAgente(), null); assert.equal(cumple._propuestaRigidez, null);
});

test('si un análisis de la búsqueda falla, no hay propuesta y vuelve al modelo original', async () => {
  const cad = cadFalso(); let n = 0;
  cad.runSeismicAnalysis = async () => { if (++n === 2) throw new Error('motor ocupado'); };
  assert.match(await cad.proponerRigidezAgente(), /No pude completar.*motor ocupado/);
  assert.equal(cad._propuestaRigidez, null); assert.equal(cad.actual, E2K);
});

test('un cambio que no se pudo hacer dice su causa, sin nombre técnico ni un consejo que la contradiga', async () => {
  const skill = {name: 'aplicar_rigidez', description: '', parameters: {type: 'object', properties: {}}, run: async () => ({ok: false, error: 'La propuesta ya se aplicó'})};
  const r = await runAgent({text: 'Cambia: aplicar y redibujar', accionSolicitada: {herramienta: 'aplicar_rigidez', args: {}}, settings: AGENTE_SERVIDOR, context: {memoria: {}, revisionDibujo: 0}, skills: [skill], fetchImpl: async () => { throw new Error('llamó a la IA'); }});
  assert.equal(r.dibujoCambiado, false); assert.match(r.reply, /ya se aplicó/); assert.doesNotMatch(r.reply, /aplicar_rigidez|no encontré cómo dibujarlo/);
});

test('aplicar el diseño rehace las láminas sin volver a abrir el formulario de datos', async () => {
  const {ESTRUCTURA_SKILLS} = await import('../../resources/js/ingenieria/agente/skills/estructuraPlano.js');
  const plano = ESTRUCTURA_SKILLS.find((x) => x.name === 'plano_estructuras'), original = plano.run, ctx = {...contexto(), pedirDatos: async () => { throw new Error('abrió el formulario'); }};
  ctx.memoria.ultimaGeneracion = {args: {cimentacion: 'zapatas'}};
  const paquete = {version: 3, columnas: {PL1: {tipo: 'PL1', n: 12, barra: '5/8"', cumple: true, ratio: 0.5, columnas: 1}}, propuestaRigidez: PROPUESTA};
  let pedido = null; const previo = globalThis.localStorage;
  plano.run = async (a, c) => { pedido = a; await c.pedirDatos?.(); return {ok: true, laminas: ['E-01'], mensaje: 'Láminas.'}; };
  globalThis.localStorage = {getItem: () => JSON.stringify(paquete), setItem() {}, removeItem() {}};
  try {
    const r = await SKILLS.find((x) => x.name === 'aplicar_diseno').run({}, ctx);
    assert.equal(r.ok, true); assert.equal(pedido.cimentacion, 'zapatas'); assert.equal(typeof ctx.pedirDatos, 'function');
    assert.match(r.resumen, /^PROPUESTA para cumplir la deriva/); assert.equal(r.opciones[0].herramienta, 'aplicar_rigidez');
    assert.deepEqual(ctx.memoria.propuestaRigidez, r.opciones[0].args);
  } finally { plano.run = original; globalThis.localStorage = previo; }
});
