// Nada de un plano pasa a otro: ni los datos guardados con el mismo nombre de archivo, ni el diseño o el
// modelo de Análisis Estructural que quedó en el navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {avisoRotulo, identidadDelPlano, mismoPlano, nombreDelPlano, revisarIdentidad} from '../../resources/js/ingenieria/agente/identidadPlano.js';
import {createDrawingContext} from '../../resources/js/ingenieria/cad/drawingContext.js';
import {paqueteParaAgente} from '../../resources/js/cad/engine/disenoAgente.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';

const vistas = (titulo, ...ejes) => [{titulo, ejes: ejes.map((nombre) => ({nombre}))}];
const VIII = identidadDelPlano(vistas('Primer nivel-Modulo VIII', 'X', 'O', '31', '33'));
const XIV = identidadDelPlano(vistas('Modulo XIV Primer nivel', 'Y', 'Z', '8', '10'));

test('el plano se reconoce por su módulo y sus ejes, aunque se edite', () => {
  assert.deepEqual(VIII, {modulos: [8], ejes: ['31', '33', 'O', 'X']});
  assert.equal(mismoPlano(VIII, XIV), false);
  assert.equal(mismoPlano(VIII, VIII), true);
  // Renombrar o agregar algún eje no lo convierte en otro plano.
  assert.equal(mismoPlano(VIII, {modulos: [8], ejes: ['31', '33', 'O', 'X1', 'P', '35']}), true);
  // El módulo 8 de otra serie tiene otros ejes; sin título, deciden los ejes.
  assert.equal(mismoPlano(VIII, {modulos: [8], ejes: ['1', '2', 'A', 'B']}), false);
  assert.equal(mismoPlano({modulos: [], ejes: ['1', '2', 'A']}, {modulos: [], ejes: ['G', 'Q', '25']}), false);
  // Sin identidad no se puede afirmar que sea otro.
  assert.equal(mismoPlano(null, XIV), true); assert.equal(identidadDelPlano([]), null);
  assert.match(nombreDelPlano(XIV), /módulo 14/);
});

const contexto = (datos, v = vistas('Modulo XIV Primer nivel', 'Y', 'Z', '8', '10')) => {
  const ctx = {datos: {...datos}, memoria: {}, readPlan: () => ({vistas: v, items: []}), datosProyecto: () => ctx.datos, guardarDatosProyecto: (d) => { Object.assign(ctx.datos, d); },
    reiniciarDatosProyecto: () => { ctx.datos = {}; }};
  return ctx;
};
test('los datos guardados con el mismo nombre de archivo no pasan a otro plano', () => {
  const ajeno = contexto({hz: '0.60', proyecto: 'MODULO VIII', cambiosElementos: [{}], identidadPlano: VIII});
  revisarIdentidad(ajeno);
  assert.deepEqual(ajeno.datos, {identidadPlano: XIV}); assert.match(ajeno.memoria.avisoIdentidad, /otro plano \(módulo 8\)/);
  // Los suyos se conservan, y los de antes de llevar identidad también si no nombran otro módulo.
  const suyo = contexto({hz: '0.60', identidadPlano: XIV}); revisarIdentidad(suyo);
  assert.equal(suyo.datos.hz, '0.60'); assert.equal(suyo.memoria.avisoIdentidad, undefined);
  const antiguo = contexto({hz: '0.70', decisionesAgente: {args: {vista: 'primer nivel'}}}); revisarIdentidad(antiguo);
  assert.equal(antiguo.datos.hz, '0.70'); assert.deepEqual(antiguo.datos.identidadPlano, XIV);
  for (const d of [{proyecto: 'I.E. MODULO VIII'}, {decisionesAgente: {args: {vista: 'Modulo VIII'}}}]) {
    const a = contexto({hz: '0.70', ...d}); revisarIdentidad(a); assert.equal(a.datos.hz, undefined, JSON.stringify(d));
  }
  // Una vez por sesión: lo que se dicte después no se borra.
  ajeno.datos.proyecto = 'MODULO VIII'; revisarIdentidad(ajeno); assert.equal(ajeno.datos.proyecto, 'MODULO VIII');
  assert.match(avisoRotulo(ajeno.datos, XIV), /El rótulo dice «MODULO VIII» y el plano es el módulo 14/);
  assert.equal(avisoRotulo({proyecto: 'I.E. Módulo XIV'}, XIV), null); assert.equal(avisoRotulo({proyecto: 'Mercado'}, XIV), null);
});

test('empezar de cero borra lo del plano anterior en la sesión y en el panel', () => {
  let reinicios = 0;
  const ctx = createDrawingContext({getDatabase: () => null, dm: {}, getProjectData: () => ({}), setProjectData() {}, resetProjectData: () => { reinicios++; }});
  ctx.memoria = {datosChat: {hz: 1}, cambiosElementos: [1], decisionesSesion: [1], respuestasFormulario: {a: 1}, otra: 1};
  ctx.reiniciarDatosProyecto();
  assert.deepEqual(ctx.memoria, {otra: 1}); assert.equal(reinicios, 1);
});

const conGuardado = async (valor, fn) => {
  const antes = globalThis.localStorage;
  globalThis.localStorage = {getItem: () => JSON.stringify(valor), setItem() {}, removeItem() {}};
  try { return await fn(); } finally { globalThis.localStorage = antes; }
};
const columnas = [{sectionName: 'C1-30X30', label: 'C1', geometry: {shape: 'rect', n2: 3, n3: 3}, check: {base: {ratio: 0.5}, top: {ratio: 0.4}}}];
test('el diseño de un módulo no se aplica a otro', async () => {
  const aplicar = SKILLS.find((s) => s.name === 'aplicar_diseno'), de = (plan) => paqueteParaAgente({columnas, plan, modelo: 'm'});
  const ajeno = contexto({}), r = await conGuardado(de(VIII), () => aplicar.run({}, ajeno));
  assert.equal(r.ok, false); assert.match(r.error, /es de otro plano \(módulo 8\).*módulo 14/); assert.equal(ajeno.memoria.disenoColumnas, undefined);
  assert.equal(r.opciones[0].herramienta, 'ciclo_completo');
  const suyo = contexto({}); assert.equal((await conGuardado(de(XIV), () => aplicar.run({}, suyo))).ok, true); assert.ok(suyo.memoria.disenoColumnas.C1);
  // Un diseño que no dice de qué plano es (modelo abierto a mano): se confirma antes.
  const sin = contexto({}), p = await conGuardado(de(null), () => aplicar.run({}, sin));
  assert.equal(p.ok, false); assert.equal(sin.memoria.disenoColumnas, undefined);
  assert.deepEqual(p.opciones[0], {texto: 'Sí, es de este plano: aplicar', herramienta: 'aplicar_diseno', args: {confirmado: true}});
  assert.equal((await conGuardado(de(null), () => aplicar.run({confirmado: true}, sin))).ok, true);
  // Confirmar no sirve para aplicar el de otro plano.
  assert.equal((await conGuardado(de(VIII), () => aplicar.run({confirmado: true}, contexto({})))).ok, false);
});

test('no se abre en Análisis Estructural el modelo de otro plano', async () => {
  const abrir = SKILLS.find((s) => s.name === 'abrir_analisis'); let abiertas = 0;
  const ctx = {...contexto({}), abrirPagina: () => { abiertas++; return {}; }};
  const r = await conGuardado({texto: 'x', plan: VIII}, () => abrir.run({}, ctx));
  assert.equal(r.ok, false); assert.match(r.error, /otro plano \(módulo 8\)/); assert.equal(abiertas, 0);
  assert.equal((await conGuardado({texto: 'x', plan: XIV}, () => abrir.run({}, ctx))).ok, true); assert.equal(abiertas, 1);
});

test('Análisis Estructural olvida de qué plano era al abrir otro modelo', () => {
  const de = (f) => readFileSync(new URL(`../../resources/js/cad/mixins/${f}`, import.meta.url), 'utf8').replace(/\r/g, '');
  const cuerpo = (t, inicio) => t.slice(t.indexOf(inicio), t.indexOf(inicio) + 700);
  assert.match(cuerpo(de('io/file-io/json-io.js'), '  loadFromJSON(jsonData) {'), /_modeloDelAgente = null/);
  const auto = de('io/autosave.js');
  assert.equal((auto.match(/this\.importFromJSON\([^)]*\);\n\s+this\._modeloDelAgente = null/g) ?? []).length, (auto.match(/this\.importFromJSON\([^)]+\);/g) ?? []).length);
  // Se anota DESPUÉS de abrir el modelo (abrirlo lo borra), con su plano.
  const e2k = cuerpo(de('io/file-io/e2k-import.js'), 'const ok = this.importarE2kTexto(pendiente.texto');
  assert.match(e2k, /if \(ok\) this\._modeloDelAgente = \{.*plan: pendiente\.plan \|\| null\}/);
});
