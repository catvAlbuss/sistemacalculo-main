import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parse} from '@vue/compiler-sfc';
import {compile} from '@vue/compiler-dom';
import * as Vue from 'vue';
import {renderToString} from '@vue/server-renderer';
import {repartirBloques, bloquesDeRespuesta, partirLista} from '../../resources/js/ingenieria/agente/respuestaVisual.js';
import {estadoDelProyecto, siguientePaso, sugerencias, accionesPara, ACCIONES_PRINCIPALES, MAS_ACCIONES} from '../../resources/js/ingenieria/agente/flujoProyecto.js';

const flujoDe = (m, l, o = {}) => ({flujo: estadoDelProyecto(m, l), paso: siguientePaso(m, l, o), chips: sugerencias(m, l), planoListo: ['lista', 'parcial'].includes(l), lectura: {estado: l}});

// Render the actual panel template, without invoking the CAD viewer or network.
const source = readFileSync(new URL('../../resources/js/etabs/components/AgentePredimPanel.vue', import.meta.url), 'utf8');
const {descriptor} = parse(source);
const render = new Function('Vue', compile(descriptor.template.content, {mode: 'function', prefixIdentifiers: true}).code)(Vue);
const noop = () => {};
const eventos = Array.from({length: 19}, (_, i) => ({evento_id: i, clave: 'cimentacion', valor: 'platea', propuesto: 'zapatas', rasgos: {niveles: 0, placas: false}}));
async function panel(overrides = {}) {
  const state = {
    busy: false, controller: null, estadoTono: 'ok', estadoTexto: 'Disponible', ICON: {}, runs: [],
    vistaAgente: 'asistente', revision: {activa: true, sinPermiso: false, cargando: false, error: '', eventos, revisando: {}, errores: {}},
    lectura: {estado: 'vacio'}, verLectura: false, ESTADO_LECTURA: {},
    verMenu: false, adjuntos: [], draftText: '', motorListo: true,
    ...flujoDe({}, 'vacio'), ACCIONES_PRINCIPALES, MAS_ACCIONES, accionesPara, conAnalisis: true, ICONO_ACCION: {}, accion: noop,
    modal: {abierto: false}, met: {abierto: false}, carga: {visible: false, titulo: '', segundos: 0},
    emit: noop, irAlMenu: noop, abrirDatos: noop, reset: noop, cargarPendientes: noop,
    revisarEvento: noop, ejecutar: noop, send: noop, adjuntar: noop, autoAlto: noop,
    pegar: noop, cancel: noop, amplio: false, cambiarAncho: noop, textoRef: null, bloquesDeRespuesta, repartirBloques,
    corregibles: [], verCorregir: false, seleccionados: 0, verZona: noop, deshacer: noop, corregirDirecto: noop, usarSeleccion: noop,
    bloquesVisibles: (run) => (run.efecto && !run.verDetalle ? repartirBloques(bloquesDeRespuesta(run.respuesta)).visibles : bloquesDeRespuesta(run.respuesta)), ...overrides,
  };
  state.chipsVisibles ??= state.chips.filter((c) => c.texto !== state.paso.texto);
  const ssr = {};
  const html = await renderToString(Vue.createSSRApp({render, setup: () => state}), ssr);
  // Lo teletransportado (al body) va aparte: se agrega al final para poder revisarlo.
  return html + Object.values(ssr.teleports ?? {}).join('');
}

test('19 pending corrections do not appear ahead of the assistant actions', async () => {
  const html = await panel();
  assert.match(html, /Revisiones/);
  assert.match(html, /19/);
  assert.doesNotMatch(html, /Propuesta anterior|zapatas|ag-review-context/);
});

test('reviews preserve zero and false context, individual actions and request errors', async () => {
  const html = await panel({vistaAgente: 'revisiones', revision: {activa: true, eventos: eventos.slice(0, 1), revisando: {}, errores: {0: 'No se pudo guardar'}, error: '', sinPermiso: false}});
  assert.match(html, /platea/);
  assert.match(html, /zapatas/);
  assert.match(html, /<dt>niveles<\/dt><dd>0<\/dd>/);
  assert.match(html, /<dt>placas<\/dt><dd>false<\/dd>/);
  assert.match(html, /Aprobar/);
  assert.match(html, /Rechazar/);
  assert.match(html, /No se pudo guardar/);
});

test('empty reviews and loading failures provide a clear next action', async () => {
  const revision = {activa: true, eventos: [], revisando: {}, errores: {}, error: '', sinPermiso: false};
  assert.match(await panel({vistaAgente: 'revisiones', revision}), /No hay correcciones pendientes/);
  assert.match(await panel({vistaAgente: 'revisiones', revision: {...revision, error: 'Sin conexión'}}), /Sin conexión[\s\S]*Reintentar/);
});

test('users without review permission do not receive the review navigation', async () => {
  const html = await panel({revision: {activa: true, sinPermiso: true, eventos: [], error: ''}});
  assert.doesNotMatch(html.match(/<nav[\s\S]*?<\/nav>/)[0], /Revisiones/);
});

test('no open file hides the review navigation, count and old corrections', async () => {
  const html = await panel({vistaAgente: 'revisiones', revision: {activa: false, sinPermiso: false, eventos, error: ''}});
  assert.doesNotMatch(html.match(/<nav[\s\S]*?<\/nav>/)[0], /Revisiones|ag-count/);
  assert.doesNotMatch(html, /Correcciones pendientes|zapatas|ag-review-context/);
});

test('switching to reviews keeps conversation and draft mounted', async () => {
  const run = {pedido: 'Analiza este plano', respuesta: 'Estructura lista', fotos: [], pasos: [], avisos: [], opciones: [], siguientes: []};
  const html = await panel({vistaAgente: 'revisiones', runs: [run], draftText: 'Continúa con las láminas'});
  assert.match(html, /aria-label="Conversación con NovaCad" style="display:none;"/);
  assert.match(html, /Analiza este plano/);
  assert.match(html, /Estructura lista/);
  assert.match(html, /Continúa con las láminas/);
  assert.match(html, /class="ag-compose" style="display:none;"/);
});

test('collapsed plan keeps status and problem count visible without listing every view', async () => {
  const lectura = {estado: 'parcial', nombre: 'Arquitectura.dwg', problemas: [{codigo: 'ejes', texto: 'Faltan ejes'}]};
  const html = await panel({lectura, ESTADO_LECTURA: {parcial: 'Revisar'}});
  assert.match(html, /Arquitectura.dwg/);
  assert.match(html, /1 por resolver/);
  assert.match(html, /Ver detalles del plano/);
  assert.doesNotMatch(html, /ag-views/);
});

test('the client sees creating progress step by step, and the activity stays collapsed once finished', async () => {
  const run = {pedido: 'Crear módulo VIII', respuesta: '', fotos: [], pasos: [{titulo: 'Consulta interna de referencias', estado: 'ok', icono: 'chispa', seg: '1 s'}], avisos: [], opciones: [], siguientes: [], vivo: 'Creando tu proyecto…'};
  const creating = await panel({busy: true, runs: [run]});
  assert.match(creating, /role="status"/);
  assert.match(creating, /Creando tu proyecto/);
  assert.match(creating, /ag-steps[\s\S]*Consulta interna de referencias/, 'mientras trabaja se ve qué va haciendo');
  const done = await panel({busy: false, runs: [{...run, vivo: '', respuesta: 'Proyecto comprobado.'}]});
  assert.match(done, /<details[^>]*class="ag-activity"[^>]*>/);
  assert.doesNotMatch(done, /<details[^>]*class="ag-activity"[^>]*open/);
});

test('etapas, un botón con el siguiente paso y sugerencias según la etapa', async () => {
  const vacio = await panel();
  assert.match(vacio, /Abre la arquitectura \(DWG\) para empezar/);
  assert.match(vacio, /Abre primero la arquitectura/);
  // Plano leído: primero el informe de lectura; dibujar queda como alternativa.
  const lectura = await panel(flujoDe({}, 'lista'));
  assert.match(lectura, /Leer la arquitectura y ver los criterios/);
  assert.match(lectura, /O bien:[\s\S]*Hacer todo[\s\S]*Solo las láminas/);
  assert.equal(lectura.match(/Hacer todo: láminas, análisis y diseño/g).length, 1, 'la alternativa no se repite en el menú');
  const listo = await panel(flujoDe({informeArquitectura: {}}, 'lista'));
  assert.match(listo, /Hacer todo: láminas, análisis y diseño/);
  assert.match(listo, /O bien:[\s\S]*Solo las láminas[\s\S]*Paso a paso/);
  assert.match(listo, /Más acciones/);
  assert.doesNotMatch(listo, /class="ag-chips"/, 'al empezar no se repiten las acciones como sugerencias');
  assert.equal(listo.match(/Hacer todo: láminas, análisis y diseño/g).length, 1, 'la acción principal aparece una sola vez');
  const esperando = await panel(flujoDe({modeloEstructural: true, esperandoAnalisis: true}, 'lista'));
  assert.match(esperando, /Analizando en Análisis Estructural…/);
  assert.match(esperando, /is-en_curso/);
  const sinMotor = await panel({...flujoDe({}, 'lista'), motorListo: false});
  assert.match(sinMotor, /estructura y analiza/);
  assert.doesNotMatch(sinMotor.match(/<textarea[^>]*>/)[0], /disabled/, 'sin IA también se escribe');
});

test('la respuesta se lee por bloques: no cumple, supuesto, calculado, viñetas y análisis', () => {
  const b = bloquesDeRespuesta('Estado de uso: NO USAR TODAVÍA, hay puntos que no cumplen.\n✗ No cumple: Zapatas: 2 de 8 → sube Hz; Vigas: 1 tramo\n✓ Calculado: Viguetas (6 paños; flexión y cortante); Losa\n⚠ La lámina NO cambió con este pedido: no encontré cómo.\nAnálisis: conviene revisar.\n· [vigas] luz 4.40 m');
  assert.deepEqual(b.map((x) => x.tipo), ['mal', 'mal', 'ok', 'mal', 'titulo', 'texto', 'lista']);
  assert.deepEqual(b[1].items.map((x) => x.texto), ['Zapatas: 2 de 8 → sube Hz', 'Vigas: 1 tramo']);
  assert.deepEqual(b[2].items.map((x) => x.texto), ['Viguetas (6 paños; flexión y cortante)', 'Losa']);
  assert.match(b[3].texto, /La lámina NO cambió con este pedido: no encontré cómo/);
  assert.deepEqual(b[6].items, [{etiqueta: 'vigas', texto: 'luz 4.40 m'}]);
  assert.deepEqual(partirLista('a (x; y); b'), ['a (x; y)', 'b']);
  assert.deepEqual(bloquesDeRespuesta('Hola\n\nmundo').map((x) => x.texto), ['Hola', 'mundo']);
});

test('tras dibujar se encuadran las laminas: el margen de zoomTo es un factor, no una distancia', async () => {
  const {readFileSync} = await import('node:fs');
  const fuente = readFileSync(new URL('../../resources/js/etabs/components/AgentePredimPanel.vue', import.meta.url), 'utf8');
  const llamadas = [...fuente.matchAll(/\.zoomTo\(new dm\.AcGeBox2d\(.*\), ([^)]+)\);/g)].map((m) => Number(m[1]));
  assert.ok(llamadas.length && llamadas.every((m) => m >= 1 && m <= 1.2), JSON.stringify(llamadas));
});

test('sin vincular con Análisis Estructural el flujo es plano → láminas → metrado, y la casilla está a la vista', async () => {
  const sin = {conAnalisis: false}, conLaminas = {informeArquitectura: {}, modeloEstructural: {}};
  assert.deepEqual(estadoDelProyecto(conLaminas, 'lista', sin).etapas.map((e) => e.id), ['plano', 'laminas', 'metrado', 'memoria']);
  assert.equal(siguientePaso({}, 'lista', sin).herramienta, 'informe_arquitectura');
  assert.equal(siguientePaso({informeArquitectura: {}}, 'lista', sin).herramienta, 'plano_estructuras');
  assert.equal(siguientePaso(conLaminas, 'lista', sin).herramienta, 'metrar_estructura');
  assert.equal(siguientePaso({...conLaminas, metrado: {}}, 'lista', sin).herramienta, 'revisar_norma');
  const ofrecidas = [siguientePaso({}, 'lista', sin), siguientePaso(conLaminas, 'lista', sin)].flatMap((p) => [p, ...(p.alternativas ?? [])]).concat(sugerencias({}, 'lista', sin), sugerencias(conLaminas, 'lista', sin), accionesPara(ACCIONES_PRINCIPALES, false), accionesPara(MAS_ACCIONES, false));
  assert.deepEqual(ofrecidas.filter((a) => ['ciclo_completo', 'aplicar_diseno', 'abrir_analisis'].includes(a.herramienta)), []);
  // Un análisis ya hecho o en curso no desaparece al desmarcar la casilla.
  assert.equal(estadoDelProyecto({...conLaminas, resultadosSismicos: {}}, 'lista', sin).etapas.length, 6);
  assert.equal(siguientePaso({...conLaminas, esperandoAnalisis: 1}, 'lista', {...sin, disenoPendiente: true}).herramienta, 'aplicar_diseno');
  const f = estadoDelProyecto(conLaminas, 'lista', sin);
  const html = await panel({flujo: f, paso: siguientePaso(conLaminas, 'lista', sin), chips: sugerencias(conLaminas, 'lista', sin), conAnalisis: false, planoListo: true, lectura: {estado: 'lista'}});
  assert.match(html, /type="checkbox"[^>]*>\s*Vincular con Análisis Estructural/);
  assert.doesNotMatch(html, /Analizar y diseñar|Hacer todo/);
  assert.match(html, /Sacar el metrado/);
});

test('mientras el agente dibuja, un aviso pide esperar (no parece un error ni una caída)', async () => {
  assert.doesNotMatch(await panel(), /ag-carga/);
  const html = await panel({busy: true, carga: {visible: true, titulo: 'Creando las láminas de estructuras', segundos: 12}});
  assert.match(html, /role="alertdialog"/);
  assert.match(html, /Creando las láminas de estructuras…/);
  assert.match(html, /Espera, por favor/);
  assert.match(html, /elige <b>«Esperar»<\/b>/);
  assert.match(html, /12 s/);
});

test('tras una corrección se ve qué cambió en el plano, con Ver y Deshacer; si no cambió, se dice', async () => {
  const run = {pedido: 'Zapatas de 0.70', respuesta: 'Listo.', fotos: [], pasos: [], avisos: [], opciones: [], siguientes: [], deshacer: {texto: 'volver a 0.60'},
    efecto: {cambio: true, entidades: 12, zonas: [{titulo: 'PLANO DE CIMENTACIÓN', lamina: 'E-01', clase: 'cambia', entidades: 12, textos: [{antes: 'Hz=0.60', ahora: 'Hz=0.70', veces: 1}], caja: {x0: 0, y0: 0, x1: 1, y1: 1}, ids: []}]}};
  const html = await panel({runs: [run]});
  assert.match(html, /El plano cambió/);
  assert.match(html, /E-01[\s\S]*Hz=0\.60[\s\S]*Hz=0\.70/);
  assert.match(html, /Deshacer/);
  const igual = await panel({runs: [{...run, deshacer: null, efecto: null, cambio: 'no'}]});
  assert.match(igual, /El plano sigue igual/);
  assert.doesNotMatch(igual, /El plano cambió/);
});
