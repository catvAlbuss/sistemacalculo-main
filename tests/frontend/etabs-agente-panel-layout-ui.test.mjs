// El panel del agente en un navegador real: lo que informa tiene el espacio y el cuadro de texto vacío no
// crece. Se prueba en los tamaños en que se usa (PC, laptop baja, panel angosto y celular).
// CAPTURAS=<carpeta> guarda una imagen de cada tamaño para mirarla.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {build} from 'vite';
import vue from '@vitejs/plugin-vue';
import {runBrowserFixture, removeTempDir} from './browserFixture.mjs';

const browser = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const RESPUESTA = `Cambié Cimentación a zapatas. Rehice las láminas con el cambio (E-01, E-02, E-03).
Estado de uso: BORRADOR, se apoya en supuestos.
◐ Supuesto, confírmalo: Capacidad del suelo (q adm): sin estudio de suelos, usé 1.50 kg/cm²; Zapatas: acero y verificaciones con cargas por área tributaria; Vigas: 12 tramos por gravedad
✓ Calculado: Viguetas del aligerado (6 paños diseñados; flexión y cortante); Losa maciza (2 paños)
Análisis: revisé las secciones y las luces del módulo.
· [vigas] Viga principal de 4.40 m de luz: h≈L/11=0.4 m.
· [columnas] Secciones de columna suficientes por gravedad para 1 nivel(es) (w=1.5 t/m²).`;

const entrada = resolve('agente-panel-fixture.js').replaceAll('\\', '/');
const fuente = `import {createApp, nextTick} from 'vue'; import Panel from './resources/js/etabs/components/AgentePredimPanel.vue';
const css = getComputedStyle, q = (s) => document.querySelector(s), box = (s) => q(s).getBoundingClientRect();
const frame = () => new Promise((r) => requestAnimationFrame(r)); const pausa = async () => { await nextTick(); for (let i = 0; i < 6; i++) await frame(); };
const check = (ok, m) => { if (!ok) throw Error(m); };
document.addEventListener('DOMContentLoaded', async () => { try {
  window.fetch = async (u) => ({ok: true, status: 200, json: async () => (String(u).includes('/llm/estado') ? {listo: true, vision: true} : {})});
  createApp(Panel).mount('#app'); await pausa(); await new Promise((r) => setTimeout(r, 300)); await pausa();
  const W = window.__caso, t = q('.ag-box textarea'), panel = box('.ag');
  const dentro = (s) => { const b = box(s); check(b.left >= panel.left - 1 && b.right <= panel.right + 1 && b.bottom <= panel.bottom + 1, s + ' se sale del panel'); };
  check(!q('.ag').classList.contains('is-chat'), 'sin conversación no es modo chat');
  const altoVacio = box('.ag-box').height; check(altoVacio <= 52, 'cuadro vacío de una línea: ' + altoVacio);
  // Un pedido largo lo hace crecer, con tope; al enviarlo vuelve a una línea.
  t.value = Array.from({length: 14}, (_, i) => 'línea ' + i).join('\\n'); t.dispatchEvent(new Event('input')); await pausa();
  const altoLleno = box('.ag-box').height; check(altoLleno > altoVacio + 20 && altoLleno <= 112, 'crece con tope: ' + altoLleno); dentro('.ag-compose');
  t.value = 'cambia la cimentación a zapatas'; t.dispatchEvent(new Event('input')); await pausa();
  q('.ag-compose').requestSubmit(); await pausa(); await new Promise((r) => setTimeout(r, 400)); await pausa();
  check(q('.ag-answer'), 'hay respuesta: ' + q('.ag-feed').textContent.slice(0, 200));
  check(t.value === '' && box('.ag-box').height <= altoVacio + 1, 'el cuadro vuelve a una línea al enviar: ' + box('.ag-box').height);
  check(q('.ag').classList.contains('is-chat'), 'con conversación');
  // La conversación es lo más grande del panel.
  const feed = box('.ag-feed[aria-label="Conversación con NovaCad"]');
  const parte = feed.height / panel.height; window.__parte = parte;
  check(parte >= W.minimo, 'la conversación ocupa ' + Math.round(parte * 100) + ' % (mínimo ' + W.minimo * 100 + ' %)');
  for (const s of ['.ag-head', '.ag-flow', '.ag-compose', '.ag-answer']) if (q(s).offsetParent) dentro === null || (() => { const b = box(s); check(b.left >= panel.left - 1 && b.right <= panel.right + 1, s + ' se sale a lo ancho'); })();
  check(q('.ag-feed[aria-label="Conversación con NovaCad"]').scrollWidth <= q('.ag-feed[aria-label="Conversación con NovaCad"]').clientWidth + 1, 'sin desplazamiento horizontal');
  check(document.documentElement.scrollWidth <= innerWidth, 'la página no se desborda');
  // Se ve el inicio de la respuesta (qué pasó con el dibujo), no su última línea.
  const cambio = box('.ag-efecto header'); check(q('.ag-efecto').textContent.includes('El plano cambió') && cambio.top >= feed.top - 1 && cambio.bottom <= feed.bottom, 'se ve si el dibujo cambió');
  // Informativo: por grupos, con lo calculado plegado y las viñetas con su etiqueta.
  check(/E-01[\\s\\S]*Hz=0\\.60[\\s\\S]*Hz=0\\.70/.test(q('.ag-efecto').textContent), 'dice lámina y antes → ahora');
  check(box('.ag-efecto').right <= panel.right + 1, 'la tarjeta de cambios no se sale');
  // Lo largo queda plegado detrás de un enlace; al abrirlo está todo.
  const todo = [...document.querySelectorAll('.ag-answer button')].find((b) => /detalle completo/i.test(b.textContent)); if (todo) { todo.click(); await pausa(); }
  const grupos = [...document.querySelectorAll('.ag-answer details')]; check(grupos.length === 2 && grupos[0].open && !grupos[1].open, 'lo supuesto abierto y lo calculado plegado');
  check(q('.ag-answer .is-aviso.is-linea').textContent.startsWith('BORRADOR'), 'estado de uso destacado');
  check([...document.querySelectorAll('.ag-answer li b')].map((x) => x.textContent).join() === 'vigas,columnas', 'viñetas con etiqueta');
  // Las sugerencias no pasan de una fila ni repiten el botón.
  const chips = q('.ag-chips'); if (chips?.offsetParent) check(box('.ag-chips').height <= 40, 'sugerencias en una fila: ' + box('.ag-chips').height);
  if (W.ampliar) { q('.ag-ampliar').click(); await pausa(); check(box('.ag').width >= 600, 'se amplía para leer: ' + box('.ag').width); q('.ag-ampliar').click(); await pausa(); check(box('.ag').width <= 421, 'vuelve a su ancho'); }
  q('#result').textContent = 'READY';
} catch (e) { q('#result').textContent = 'FAIL ' + e.stack; } });`;
const STUBS = {
  visor: 'export const AcApDocManager = {instance: null}; export const acapRunDatabaseEdit = (d, l, f) => f(); export const AcEdOpenMode = {Write: 8};',
  contexto: 'export const marcaDe = () => null; export const createDrawingContext = () => ({memoria: {modeloEstructural: true, resultadosSismicos: {}, disenoColumnas: {}}, revisionDibujo: 0});',
  sesion: 'export const crearSesionDeDocumento = () => ({version: () => 1, cambiar: () => false}); export const vincularDocumento = () => () => null;',
  agente: `export const AGENTE_SERVIDOR = {baseUrl: '/x'}; export const pideCambio = () => true; export const rutaDirecta = () => null; export const analizarResultado = async () => null; export const respuestaHonesta = () => ''; export const correrHerramienta = async () => ({ok: true});
    export const runAgent = async () => ({reply: ${JSON.stringify(RESPUESTA)}, steps: [{tool: 'corregir_estructura', result: {ok: true}}], usage: {}, dibujoCambiado: true, efecto: {cambio: true, entidades: 9, zonas: [{titulo: 'PLANO DE CIMENTACIÓN', lamina: 'E-01', clase: 'cambia', entidades: 9, textos: [{antes: 'Hz=0.60', ahora: 'Hz=0.70', veces: 1}], caja: null, ids: []}]}});`,
};

test('panel del agente: la conversación tiene el espacio, en PC, laptop baja, panel angosto y celular', {skip: !existsSync(browser), timeout: 360000}, async () => {
  const plugin = {
    name: 'agente-panel', enforce: 'pre',
    resolveId(id) {
      if (id.endsWith('agente-panel-fixture.js')) return entrada;
      if (id.startsWith('@mlightcad/cad-simple-viewer')) return '\0visor';
      if (id === '@mlightcad/data-model') return '\0dm';
      if (id.endsWith('cad/drawingContext.js')) return '\0contexto';
      if (id.endsWith('sesionDocumento.js')) return '\0sesion';
      if (id.endsWith('agente/agentRunner.js')) return '\0agente';
    },
    load(id) { if (id === entrada) return fuente; if (id === '\0dm') return 'export default {};'; if (id.startsWith('\0') && STUBS[id.slice(1)]) return STUBS[id.slice(1)]; },
  };
  const hecho = await build({configFile: false, logLevel: 'error', define: {'process.env.NODE_ENV': '"production"'}, plugins: [plugin, vue()], build: {write: false, minify: true, lib: {entry: entrada, formats: ['iife'], name: 'AgentePanel'}}});
  const salida = (Array.isArray(hecho) ? hecho[0] : hecho).output, dir = mkdtempSync(join(tmpdir(), 'agente-panel-'));
  try {
    writeFileSync(join(dir, 'f.js'), salida.filter((x) => x.type === 'chunk').map((x) => x.code).join('\n'));
    writeFileSync(join(dir, 'f.css'), salida.filter((x) => x.type === 'asset' && x.fileName.endsWith('.css')).map((x) => x.source).join('\n'));
    for (const c of [
      {id: 'pc', width: 1480, height: 900, minimo: 0.55, ampliar: true},
      {id: 'laptop', width: 1366, height: 680, minimo: 0.45, ampliar: true},
      {id: 'bajo', width: 1280, height: 560, minimo: 0.38},
      {id: 'angosto', width: 800, height: 700, minimo: 0.45, ancho: 360},
      {id: 'celular', width: 390, height: 780, minimo: 0.5},
    ]) {
      const file = join(dir, `${c.id}.html`);
      writeFileSync(file, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="f.css"><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:#0b1220;--pr-panel:#15233a;--pr-soft:#1b2b45;--pr-text:#eaf0f8;--pr-muted:#93a4bc;--pr-line:#2a3d5c}#app{position:relative;height:100vh;width:${c.ancho ? `${c.ancho + 88}px` : '100%'}}</style><div id="app"></div><pre id="result" style="display:none">WAIT</pre><script>window.__caso=${JSON.stringify(c)}</script><script src="f.js"></script>`);
      const estado = await runBrowserFixture(browser, file, {timeoutMs: 60000, profile: join(dir, `p-${c.id}`), width: c.width, height: c.height, theme: 'dark', interact: async (send) => {
        if (process.env.CAPTURAS) { const {data} = await send('Page.captureScreenshot', {format: 'png'}); writeFileSync(join(process.env.CAPTURAS, `panel-${c.id}.png`), Buffer.from(data, 'base64')); }
        await send('Runtime.evaluate', {expression: 'document.querySelector("#result").textContent="PASS"'});
      }});
      assert.equal(estado, 'PASS', `${c.id}: ${estado}`);
    }
  } finally { removeTempDir(dir); }
});
