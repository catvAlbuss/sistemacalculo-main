// Cada decisión se le pide al ingeniero una sola vez, y el aviso final no alarma por lo que es opcional.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {estadoDeUso, textoEstadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {dudasDeLectura} from '../../resources/js/ingenieria/analisis/fidelidad.js';
import {bloquesDeRespuesta} from '../../resources/js/ingenieria/agente/respuestaVisual.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {PLANOS} from '../../scripts/agente/planos.mjs';
import {paresDelManifiesto} from '../../scripts/agente/pares-entrenamiento.mjs';

const datos = {zona: '3', suelo: 'S2', categoria: 'A2', hz: '0.60', df: '1.50', qadm: '2'};
const modelo = {cimentacion: {tipo: 'platea', hz: 0.6, df: 1.5, platea: {cumple: true}}, refuerzoColumnas: [{tipo: 'C1'}], vigas: [{eje: '1', armado: {cumple: true}}]};

test('sin Análisis Estructural vinculado, lo que solo él verifica se dice una vez y no como pendiente', () => {
  const con = estadoDeUso({modelo, datos}), sin = estadoDeUso({modelo, datos, conAnalisis: false});
  assert.equal(con.nivel, 'BORRADOR'); assert.match(textoEstadoDeUso(con), /Supuesto, confírmalo:.*Análisis Estructural ▸ Enviar diseño/);
  assert.equal(sin.nivel, 'PREDIM');
  const t = textoEstadoDeUso(sin);
  assert.match(t, /PREDIMENSIONAMIENTO, el ingeniero lo verifica y lo firma/);
  assert.match(t, /Predimensionado, sin análisis sísmico: Platea, Análisis sísmico, Columnas y placas, Vigas\. .*activa «Vincular con Análisis Estructural»/);
  assert.doesNotMatch(t, /Supuesto, confírmalo|Enviar diseño al agente/);
  assert.notEqual(bloquesDeRespuesta(t)[0].tipo, 'mal'); assert.notEqual(bloquesDeRespuesta(t)[0].tipo, 'aviso');
  // Lo que sí falta de verdad se sigue diciendo, con o sin análisis.
  const sinSuelo = estadoDeUso({modelo, datos: {...datos, qadm: ''}, conAnalisis: false});
  assert.equal(sinSuelo.nivel, 'BORRADOR'); assert.match(textoEstadoDeUso(sinSuelo), /Supuesto, confírmalo: Capacidad del suelo/);
  const mal = estadoDeUso({modelo: {...modelo, cimentacion: {...modelo.cimentacion, platea: {cumple: false, avisos: ['punzonamiento']}}}, datos, conAnalisis: false});
  assert.equal(mal.nivel, 'NO_USAR');
});

test('el agente no pregunta en el chat lo que ya pregunta el formulario de las láminas', async () => {
  const preguntar = SKILLS.find((s) => s.name === 'preguntar_ingeniero'), args = (pregunta) => ({pregunta, opciones: ['Sí', 'No']});
  const conPanel = () => ({memoria: {}, pedirDatos: async () => null});
  for (const p of ['¿Qué cimentación uso: platea o zapatas?', '¿La losa del baño es maciza?', '¿El techo es a dos aguas?', '¿Malla completa o bastones?']) {
    const r = await preguntar.run(args(p), conPanel());
    assert.equal(r.ok, false, p); assert.match(r.error, /una sola vez.*plano_estructuras/);
  }
  // Lo que el formulario no pregunta, y todo cuando ya hay láminas o no hay panel, se puede preguntar.
  assert.equal((await preguntar.run(args('¿El proyecto tenía licencia antes de la norma nueva?'), conPanel())).ok, true);
  assert.equal((await preguntar.run(args('¿Qué cimentación uso?'), {memoria: {modeloEstructural: {}}, pedirDatos: async () => null})).ok, true);
  assert.equal((await preguntar.run(args('¿Qué cimentación uso?'), {memoria: {}})).ok, true);
});

// Con un plano real (privado): lo corregido en el chat no se vuelve a preguntar en el formulario.
const BASE = join(PLANOS, 'estructuras');
const par = existsSync(join(BASE, 'pares.json')) ? paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync).find((p) => p.grupo === 'vinchos' && p.id === 'modulo-14') : null;
test('VINCHOS 14: lo que el ingeniero ya dijo en el chat no vuelve en el formulario, y se dibuja', {skip: !par || !existsSync(par.rutaArquitectura), timeout: 240000}, async () => {
  const dm = await import('@mlightcad/data-model');
  const {createDrawingContext} = await import('../../resources/js/ingenieria/cad/drawingContext.js');
  const {cargarPlantillaAdaptativa} = await import('../../scripts/agente/plantilla.mjs');
  const {AcDbLibreDwgMainThreadConverter} = await import('@mlightcad/libredwg-converter/node');
  dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
  const plantilla = await cargarPlantillaAdaptativa();
  const generar = async (decisionesSesion) => {
    const db = new dm.AcDbDatabase(), b = readFileSync(par.rutaArquitectura);
    await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, dm.AcDbFileType.DWG);
    let guardado = {...datos};
    const ctx = createDrawingContext({getDatabase: () => db, dm, loadTemplate: async () => plantilla, getProjectData: () => ({...guardado}), setProjectData: (d) => { guardado = {...guardado, ...d}; }, afterDraw: () => {}});
    ctx.registrarAprendizaje = async () => ({ok: true});
    ctx.memoria.decisionesSesion = decisionesSesion;
    const pedidos = [];
    ctx.pedirDatos = async (p) => { pedidos.push(p); return {decisiones: Object.fromEntries(p.consultas.map((c) => [c.clave, String(c.recomendado)]))}; };
    const r = await SKILLS.find((s) => s.name === 'plano_estructuras').run({}, ctx);
    assert.equal(r.ok, true, r.error);
    return {claves: pedidos.flatMap((p) => p.consultas.map((c) => c.clave)), r, ctx};
  };
  const libre = await generar([]);
  assert.ok(libre.claves.includes('mallaCimentacion'), `pregunta la malla: ${libre.claves}`);
  // Se recomienda la malla completa, como la dibuja el ingeniero en este módulo (antes el dato estaba vacío).
  assert.equal(libre.ctx.memoria.consultas.elegido.mallaCimentacion, true);
  const dicho = await generar([{clave: 'mallaCimentacion', valor: false, porque: null}]);
  assert.ok(!dicho.claves.includes('mallaCimentacion'), `ya no la pregunta: ${dicho.claves}`);
  assert.equal(dicho.ctx.memoria.consultas.elegido.mallaCimentacion, false);
  assert.equal(dicho.r.paraElIngeniero, undefined); // nada de «Confírmame…» después de confirmar
  // La malla son barras dibujadas: con ella hay muchas más líneas que con solo las llamadas.
  const lineas = (x) => x.ctx.entidadesDelAgente().filter((e) => /^LINE$/i.test(String(e.dxfTypeName))).length;
  assert.ok(lineas(libre) > lineas(dicho) + 20, `${lineas(libre)} líneas con malla, ${lineas(dicho)} sin ella`);
});

test('lo que solo afecta al modelo de análisis no bloquea las láminas si el análisis no está vinculado', () => {
  const L = {tipo: 'C2', eje: '8/Z', forma: 'L', b: 0.4, h: 0.5}; // sin contorno: no se sabe hacia dónde mira
  const e = {columnas: [L], ejesNombrados: [], ejesSinLeer: ['17']};
  assert.equal(dudasDeLectura(e).length, 2);
  const sin = dudasDeLectura(e, {conAnalisis: false});
  assert.equal(sin.length, 1); assert.match(sin[0], /eje 17/); // un eje sin leer sí cambia el dibujo
});

test('el estilo de la malla se aprende de las plateas del ingeniero, no de las plantas de zapatas', async () => {
  const {CASOS} = await import('../../resources/js/ingenieria/aprendizaje/casosAprendidos.js');
  const de = (n) => CASOS.find((c) => c.nombre === n).decisiones;
  // Medido en sus planos: malla completa en estas plateas y solo las llamadas del acero en estas otras.
  for (const n of ['vinchos:modulo-04', 'vinchos:modulo-06', 'vinchos:modulo-08', 'vinchos:modulo-14']) assert.equal(de(n).mallaCimentacion, true, n);
  for (const n of ['vinchos:modulo-01', 'vinchos:modulo-03', 'vinchos:modulo-10', 'vinchos:modulo-15']) assert.equal(de(n).mallaCimentacion, false, n);
  for (const c of CASOS) if (c.decisiones.cimentacion !== 'platea') assert.equal(c.decisiones.mallaCimentacion, null, c.nombre);
  // Los planos de prueba (los que el agente nunca vio) no están entre lo aprendido.
  assert.ok(!CASOS.some((c) => /edificio9|inicial/.test(c.nombre)));
});
