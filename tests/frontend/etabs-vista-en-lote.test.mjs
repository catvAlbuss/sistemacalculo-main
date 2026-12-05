import test from "node:test";
import assert from "node:assert/strict";
import {crearVistaEnLote} from "../../resources/js/etabs/visor/vistaEnLote.js";

const evento = () => { const fns = new Set(); return {addEventListener: (f) => fns.add(f), removeEventListener: (f) => fns.delete(f), dispatch: (e) => fns.forEach((f) => f(e)), get n() { return fns.size; }}; };

function visor() {
  const db = {events: {entityAppended: evento(), entityErased: evento(), entityModified: evento(), layerAppended: evento(), layerModified: evento()}, regenes: 0, async regen() { this.regenes++; }};
  const enVista = new Set();
  const llamadas = {quitar: 0, limpiar: 0};
  const view = {hasEntity: (id) => enVista.has(id), addEntity: (x) => [x].flat().forEach((e) => enVista.add(e.objectId)),
    removeEntity: (x) => [x].flat().forEach((e) => { llamadas.quitar++; enVista.delete(e.objectId); }), clear: () => { llamadas.limpiar++; enVista.clear(); }, addLayer() {}, updateEntity() {}};
  const contexto = {isActive: true, doc: {database: db}, view, suspend() { this.isActive = false; }, resume() { this.isActive = true; }};
  // El visor real reenvía los eventos a la vista solo con el contexto activo.
  for (const [nombre, fn] of [["entityAppended", (e) => contexto.isActive && view.addEntity(e.entity)], ["entityErased", (e) => contexto.isActive && view.removeEntity(e.entity)]]) db.events[nombre].addEventListener(fn);
  const manager = {context: contexto};
  return {db, view, enVista, llamadas, contexto, manager};
}
const ent = (i) => ({objectId: `e${i}`});

test("un redibujo grande no borra entidad por entidad en la vista: la regenera una vez", async () => {
  const v = visor();
  for (let i = 0; i < 2000; i++) v.view.addEntity(ent(i));
  const lote = crearVistaEnLote({getManager: () => v.manager, limite: 500, programar: () => {}});
  lote.editar(v.db, () => { for (let i = 0; i < 2000; i++) v.db.events.entityErased.dispatch({entity: ent(i)}); });
  lote.editar(v.db, () => { for (let i = 2000; i < 4000; i++) v.db.events.entityAppended.dispatch({entity: ent(i)}); });
  assert.equal(v.contexto.isActive, false, "la vista queda suspendida durante la tanda");
  assert.equal(v.llamadas.quitar, 0);
  await lote.listo();
  assert.equal(v.contexto.isActive, true);
  assert.equal(v.llamadas.quitar, 0, "ni una baja suelta en la vista");
  assert.equal(v.llamadas.limpiar, 1);
  assert.equal(v.db.regenes, 1);
  assert.equal(v.db.events.entityErased.n, 1, "suelta sus escuchas");
});

test("un cambio chico se repite tal cual en la vista, sin regenerar", async () => {
  const v = visor();
  for (let i = 0; i < 10; i++) v.view.addEntity(ent(i));
  const lote = crearVistaEnLote({getManager: () => v.manager, limite: 500, programar: () => {}});
  let encuadre = 0;
  lote.editar(v.db, () => { v.db.events.entityErased.dispatch({entity: ent(3)}); v.db.events.entityAppended.dispatch({entity: [ent(20), ent(21)]}); });
  lote.alTerminar(() => encuadre++);
  assert.equal(encuadre, 0, "el encuadre espera a que la vista muestre lo nuevo");
  await lote.listo();
  assert.equal(encuadre, 1);
  assert.equal(v.db.regenes, 0);
  assert.ok(!v.enVista.has("e3") && v.enVista.has("e20") && v.enVista.has("e21"));
});

test("si la vista no muestra ese dibujo, edita sin tocarla", async () => {
  const v = visor();
  v.contexto.isActive = false;
  const lote = crearVistaEnLote({getManager: () => v.manager, programar: () => {}});
  assert.equal(lote.editar(v.db, () => 7), 7);
  let ya = false; lote.alTerminar(() => { ya = true; });
  assert.ok(ya);
  await lote.listo();
  assert.equal(v.contexto.isActive, false, "no reactiva un documento que no está en pantalla");
});

// La carrera que dejaba la vista sin la arquitectura (visor real, 05/12/2026): tras rehacer las láminas la
// vista se regenera por trozos; si a la mitad el agente dibuja algo más (la verificación de muros), los
// trozos que llegaban mientras esa tanda esperaba su turno se perdían.
test('una tanda chica durante una regeneración no pierde los trozos: la vista termina con todo', async () => {
  const fns = (n) => { const s = new Set(); return {addEventListener: (f) => s.add(f), removeEventListener: (f) => s.delete(f), dispatch: (e) => s.forEach((f) => f(e))}; };
  const db = {events: {entityAppended: fns(), entityErased: fns(), entityModified: fns(), layerAppended: fns(), layerModified: fns()}, entidades: [],
    agregar(lista) { this.entidades.push(...lista); this.events.entityAppended.dispatch({entity: lista}); },
    async regen() { const todas = [...this.entidades]; for (let i = 0; i < todas.length; i += 500) { await new Promise((r) => setTimeout(r, 0)); this.events.entityAppended.dispatch({entity: todas.slice(i, i + 500)}); } }};
  const enVista = new Set();
  const view = {hasEntity: (id) => enVista.has(id), addEntity: (x) => [x].flat().forEach((e) => enVista.add(e.objectId)), removeEntity: (x) => [x].flat().forEach((e) => enVista.delete(e.objectId)), clear: () => enVista.clear(), addLayer() {}};
  const contexto = {isActive: true, doc: {database: db}, view, suspend() { this.isActive = false; }, resume() { this.isActive = true; }};
  db.events.entityAppended.addEventListener((e) => { if (contexto.isActive) [e.entity].flat().filter((x) => !enVista.has(x.objectId)).forEach((x) => enVista.add(x.objectId)); });
  const ent = (i) => ({objectId: `e${i}`});
  db.agregar(Array.from({length: 2000}, (_, i) => ent(i)));
  const programados = [];
  const lote = crearVistaEnLote({getManager: () => ({context: contexto}), limite: 500, programar: (fn) => programados.push(fn)});
  lote.editar(db, () => db.agregar(Array.from({length: 1000}, (_, i) => ent(2000 + i)))); // láminas: tanda grande
  programados.shift()();
  await new Promise((r) => setTimeout(r, 2)); // la regeneración va por la mitad
  lote.editar(db, () => db.agregar(Array.from({length: 10}, (_, i) => ent(5000 + i)))); // marcas de la verificación
  programados.shift()();
  await lote.listo();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(enVista.size, db.entidades.length, `faltan ${db.entidades.length - enVista.size} entidades en la vista`);
  assert.equal(contexto.isActive, true, 'la vista queda activa');
});
