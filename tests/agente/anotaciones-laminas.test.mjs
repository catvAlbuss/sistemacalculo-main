// El ingeniero agrega cotas, notas y llamadas, y copia, gira, escala o recolorea lo dibujado: se
// hace en el dibujo, sin pisar lo que hay, y lo agregado vuelve a su sitio al rehacer las láminas.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as dm from '@mlightcad/data-model';
import {createDrawingContext, marcaDe} from '../../resources/js/ingenieria/cad/drawingContext.js';
import {L, line, circle, text} from '../../resources/js/ingenieria/cad/primitives.js';
import {cajaTexto} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {anotacionesDe, reaplicarAnotaciones} from '../../resources/js/ingenieria/agente/skills/anotaciones.js';

const CLAVE = 'laminas:PLANTA', O = {x: 100, y: 0};
const ejes = [['A', 0], ['B', 4], ['C', 8]].map(([nombre, x]) => ({nombre, p: {x, y: -1.5}, q: {x, y: 11.5}}))
  .concat([['1', 0], ['2', 5], ['3', 10]].map(([nombre, y]) => ({nombre, p: {x: -1.5, y}, q: {x: 9.5, y}})));
const enLamina = ([x, y]) => [x + O.x, y + O.y];

// La "lámina": ejes con burbujas, un muro por el eje 2, un rótulo en B/2 y la cadena de cotas de abajo.
function laminaBase() {
  const p = [];
  for (const e of ejes) {
    p.push({...line(L.EJES, enLamina([e.p.x, e.p.y]), enLamina([e.q.x, e.q.y]))});
    const b = enLamina(e.nombre.match(/\d/) ? [e.p.x - 0.3, e.p.y] : [e.p.x, e.p.y - 0.3]);
    p.push(circle(L.EJES, b, 0.25), text(L.EJES, b, e.nombre, 0.2));
  }
  p.push(line(L.MUROS_E, enLamina([0, 4.9]), enLamina([8, 4.9])), line(L.MUROS_E, enLamina([0, 5.1]), enLamina([8, 5.1])));
  p.push(text(L.TEXTO, enLamina([4.3, 5.4]), 'C1', 0.15));
  p.push(line(L.COTAS_E, enLamina([0, -0.8]), enLamina([8, -0.8])), text(L.COTAS_E, enLamina([2, -0.7]), '4.00', 0.08), text(L.COTAS_E, enLamina([6, -0.7]), '4.00', 0.08));
  return p;
}

function nuevoCtx() {
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  let datos = {};
  const ctx = createDrawingContext({getDatabase: () => db, dm, getProjectData: () => ({...datos}), setProjectData: (d) => { datos = {...datos, ...d}; }});
  ctx.guardarDatosProyecto = (d) => { datos = {...datos, ...d}; };
  const dibujarBase = () => { ctx.iniciarGeneracion(CLAVE); ctx.draw(laminaBase(), 'base', {unitsPerMeter: 1}); ctx.cerrarGeneracion(CLAVE); };
  dibujarBase();
  ctx.memoria.ultimaGeneracion = {clave: CLAVE};
  ctx.memoria.estructura = {ejesNombrados: ejes};
  ctx.memoria.ubicacionesPlanos = [{titulo: 'PLANO DE CIMENTACIÓN', escala: 1, k: 1, origen: O, caja: {x0: 97, y0: -3, x1: 111, y1: 13}}];
  return {ctx, db, dibujarBase, datos: () => datos};
}
const run = (ctx, name, args) => SKILLS.find((s) => s.name === name).run(args, ctx);
const textos = (ctx) => ctx.entidadesDelAgente().filter((e) => /TEXT/.test(e.dxfTypeName));
const deAnotacion = (ctx) => ctx.entidadesDelAgente().filter((e) => marcaDe(e).includes('|'));
const seTocan = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

test('cota entre dos ejes: mide bien, usa la capa de las cotas del plano y no pisa la cadena ni las burbujas', async () => {
  const {ctx} = nuevoCtx();
  const antes = textos(ctx).map((e) => cajaTexto(e));
  const r = await run(ctx, 'anotar_lamina', {tipo: 'cota', plano: 'cimentación', ejes: ['A', 'C']});
  assert.equal(r.ok, true, r.error);
  const nuevo = deAnotacion(ctx).find((e) => /TEXT/.test(e.dxfTypeName));
  assert.equal(nuevo.contents, '8.00');
  assert.equal(nuevo.layer, L.COTAS_E);                     // la capa de las cotas que ya había
  assert.ok(Math.abs(nuevo.height - 0.08) < 1e-9);          // y su misma letra
  const c = cajaTexto(nuevo);
  assert.ok(antes.every((b) => !seTocan(c, b)), 'no pisa textos ni burbujas');
  assert.ok(nuevo.location.y < -0.8, 'abajo, por fuera de la cadena existente');
  assert.deepEqual(Object.keys(ctx.generaciones()), [CLAVE]); // la anotación cuenta con su lámina
  const mal = await run(ctx, 'anotar_lamina', {tipo: 'cota', plano: 'cimentación', ejes: ['A', '1']});
  assert.equal(mal.ok, false); assert.match(mal.error, /no son paralelos/);
});

test('nota y llamada: en un hueco libre, sin pisar el muro ni el rótulo, dentro del plano', async () => {
  const {ctx} = nuevoCtx();
  const muro = [4.9, 5.1].map((y) => y + O.y);
  for (const [tipo, texto] of [['texto', 'VER DETALLE 1'], ['llamada', 'Z-1 VER CUADRO']]) {
    const antes = textos(ctx).map((e) => cajaTexto(e));
    const r = await run(ctx, 'anotar_lamina', {tipo, plano: 'cimentación', cruces: ['B/2'], texto});
    assert.equal(r.ok, true, r.error);
    const t = deAnotacion(ctx).filter((e) => /TEXT/.test(e.dxfTypeName)).find((e) => e.contents === texto);
    const c = cajaTexto(t);
    assert.ok(antes.every((b) => !seTocan(c, b)), `${tipo}: no pisa otros textos`);
    assert.ok(c.y0 > muro[1] || c.y1 < muro[0], `${tipo}: no queda sobre el muro`);
    assert.ok(c.x0 >= 97 && c.x1 <= 111 && c.y0 >= -3 && c.y1 <= 13, `${tipo}: dentro del plano`);
  }
  // La llamada lleva su flecha: líneas desde el cruce B/2.
  const desdeB2 = deAnotacion(ctx).filter((e) => e.dxfTypeName === 'LINE' && Math.hypot(e.startPoint.x - 104, e.startPoint.y - 5) < 1e-6);
  assert.equal(desdeB2.length, 3);
});

test('lo agregado queda con el proyecto: vuelve al rehacer las láminas y se quita solo', async () => {
  const {ctx, dibujarBase, datos} = nuevoCtx();
  await run(ctx, 'anotar_lamina', {tipo: 'cota', plano: 'cimentación', ejes: ['1', '3'], lado: 'izquierda'});
  await run(ctx, 'anotar_lamina', {tipo: 'texto', plano: 'cimentación', cruces: ['A/3'], texto: 'NOTA 1'});
  assert.equal(datos().anotacionesLaminas.length, 2);
  const foto = () => deAnotacion(ctx).filter((e) => /TEXT/.test(e.dxfTypeName)).map((e) => `${e.contents}@${e.location.x.toFixed(3)},${e.location.y.toFixed(3)}`).sort();
  const antes = foto();
  assert.deepEqual(antes.map((t) => t.split('@')[0]), ['10.00', 'NOTA 1']);
  // Rehacer: la lámina se borra (con sus anotaciones) y vuelve a dibujarse.
  ctx.borrarGeneracion(CLAVE);
  assert.equal(deAnotacion(ctx).length, 0);
  dibujarBase();
  ctx.memoria = {...ctx.memoria, anotacionesLaminas: undefined};   // como al recargar: vienen del proyecto
  assert.deepEqual(reaplicarAnotaciones(ctx, CLAVE), []);
  assert.deepEqual(foto(), antes);
  // Una que ya no tiene plano: se avisa, no se pierde.
  ctx.memoria.ubicacionesPlanos = [{...ctx.memoria.ubicacionesPlanos[0], titulo: 'PLANO DE ALIGERADO'}];
  assert.match(reaplicarAnotaciones(ctx, CLAVE)[0], /ya no está en las láminas/);
  const q = await run(ctx, 'anotar_lamina', {accion: 'quitar', numeros: [2]});
  assert.equal(q.ok, true);
  assert.deepEqual(foto().map((t) => t.split('@')[0]), ['10.00']);
  assert.equal(anotacionesDe(ctx).length, 1);
});

test('editar lo dibujado: copiar en serie, girar, escalar y cambiar el color', async () => {
  const {ctx} = nuevoCtx();
  const c1 = () => textos(ctx).filter((e) => e.contents === 'C1');
  const r = await run(ctx, 'editar_laminas', {accion: 'copiar', texto: 'C1', exacto: true, dx: 0, dy: -1, veces: 2});
  assert.equal(r.ok, true, r.error);
  const ys = c1().map((e) => e.location.y).sort((a, b) => a - b);
  assert.deepEqual(ys.map((y) => +y.toFixed(3)), [3.4, 4.4, 5.4]);
  assert.ok(c1().every((e) => marcaDe(e) === CLAVE));       // las copias son de la lámina
  const [original] = c1().filter((e) => Math.abs(e.location.y - 5.4) < 1e-6);
  await run(ctx, 'editar_laminas', {accion: 'escalar', texto: 'C1', exacto: true, factor: 2});
  assert.ok(Math.abs(original.height - 0.3) < 1e-9);
  await run(ctx, 'editar_laminas', {accion: 'girar', texto: 'C1', exacto: true, grados: 90});
  assert.ok(Math.abs(original.rotation - Math.PI / 2) < 1e-9);
  await run(ctx, 'editar_laminas', {accion: 'color', texto: 'C1', exacto: true, color: 'rojo'});
  assert.ok(c1().every((e) => e.color.colorIndex === 1));
  await run(ctx, 'editar_laminas', {accion: 'capa', texto: 'C1', exacto: true, capa: 'E-NOTAS'});
  assert.ok(c1().every((e) => e.layer === 'E-NOTAS'));
  const mal = await run(ctx, 'editar_laminas', {accion: 'color', texto: 'C1', color: 'fucsia brillante'});
  assert.equal(mal.ok, false); assert.match(mal.error, /No reconozco el color/);
});
