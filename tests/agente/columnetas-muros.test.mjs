// Observación del cliente (05/12/2026): «no puedo cambiar la dimensión del muro y no puede añadir
// columnetas». El pedido «los muros de tabiquería que sean de 13 cm» se aplicaba como «columnas como la
// arquitectura = no», salía IGUAL y se aprendía. Ahora: espesorMuro, la herramienta columnetas y una
// corrección que no es del tema del pedido se rechaza.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {ESTRUCTURA_SKILLS} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {COLUMNETAS_SKILLS} from '../../resources/js/ingenieria/agente/skills/columnetas.js';
import {columnetaEn, conAgregadas, dondeEsta, medidaTipica, proponerColumnetas, puntoDePlanta, puntoEntreEjes, ubicarEnMuro} from '../../resources/js/ingenieria/agente/columnetasAgregadas.js';
import {murosDelEdificio, planoTabiqueria} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {laminasConPlantilla} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {criteriosMetrado, metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

// Planta 10x10 con columnas 0.40 en una grilla de 5 m; muros de 0.15 en el perímetro, uno interior por
// y = 7.5 que llega en T al de la izquierda (sin columna ahí) y termina libre a 3.5 m, en metros (k = 1).
function planta() {
  const columnas = [], ejes = [];
  for (let i = 0; i < 3; i++) {
    ejes.push({nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 12}, inclinado: false}, {nombre: String(i + 1), p: {x: -2, y: i * 5}, q: {x: 12, y: i * 5}, inclinado: false});
    for (let j = 0; j < 3; j++) {
      const x = i * 5, y = j * 5;
      columnas.push({tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x, y, b: 0.4, h: 0.4, area: 0.16, at: 25, forma: 'rectangular', clase: 'columna', nodo: {x, y},
        contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: x + a, y: y + b}))});
    }
  }
  const muro = (a, b) => {
    const d = {x: b.x - a.x, y: b.y - a.y}, l = Math.hypot(d.x, d.y), n = {x: (-d.y / l) * 0.075, y: (d.x / l) * 0.075};
    return [{tipo: 'linea', capa: 'A-MUROS', puntos: [{x: a.x + n.x, y: a.y + n.y}, {x: b.x + n.x, y: b.y + n.y}]}, {tipo: 'linea', capa: 'A-MUROS', puntos: [{x: a.x - n.x, y: a.y - n.y}, {x: b.x - n.x, y: b.y - n.y}]}];
  };
  const items = [
    ...muro({x: 0.2, y: 0}, {x: 9.8, y: 0}), ...muro({x: 0.2, y: 10}, {x: 9.8, y: 10}),
    ...muro({x: 0, y: 0.2}, {x: 0, y: 9.8}), ...muro({x: 10, y: 0.2}, {x: 10, y: 9.8}),
    ...muro({x: 0.075, y: 7.5}, {x: 3.5, y: 7.5}),
  ];
  return {columnas, ejes, items, lectura: {columnas, ejes, columnetas: [], titulo: 'PRIMER NIVEL'}};
}
const generar = (estructura = {}) => {
  const p = planta();
  return laminasConPlantilla({lectura: p.lectura, items: p.items, caja: {x0: -3, y0: -3, x1: 13, y1: 13}, k: 1, config: {modo: 'adaptativa', laminas: []}, cimentacion: 'platea', datos: {}, estructura: {niveles: 1, ...estructura}});
};

test('los pedidos del cliente van directo a la herramienta correcta', () => {
  assert.deepEqual(rutaDirecta('los muros de tabiqueria q sea de 13 cm'), {tool: 'corregir_estructura', args: {decision: 'espesorMuro', valor: '13 cm'}});
  assert.equal(rutaDirecta('muros de soga').args.valor, 'soga');
  assert.equal(rutaDirecta('el muro de contención de 25 cm'), null, 'un muro de contención no es tabiquería');
  assert.deepEqual(rutaDirecta('propón las columnetas que faltan'), {tool: 'columnetas', args: {accion: 'proponer'}});
  assert.deepEqual(rutaDirecta('agrega una columneta de 15x25 en el eje 2 entre A y B').args, {accion: 'agregar', eje: '2', entre: ['A', 'B'], seccion: '15x25'});
  assert.equal(rutaDirecta('pon una columneta en lo seleccionado').args.seleccion, true);
  assert.equal(rutaDirecta('confirma 1, 3 y 5'), null, 'sin propuestas pendientes no se adivina');
  assert.deepEqual(rutaDirecta('confirma 1, 3 y 5', {columnetasPropuestas: [{}]}).args, {accion: 'confirmar', numeros: [1, 3, 5]});
});

test('una corrección que no es del tema del pedido no se aplica ni se aprende', async () => {
  const corregir = ESTRUCTURA_SKILLS.find((s) => s.name === 'corregir_estructura');
  const eventos = [];
  const ctx = {memoria: {ultimoPedido: 'los muros de tabiqueria q sea de 13 cm', propuesta: {propuesta: {decisiones: {}}, rasgos: {}}}, registrarAprendizaje: async (e) => eventos.push(e)};
  const r = await corregir.run({decision: 'columnasComoArquitectura', valor: 'no'}, ctx);
  assert.equal(r.ok, false);
  assert.match(r.error, /no es sobre Columnas.*decision=espesorMuro/);
  assert.equal(eventos.length, 0, 'no se aprende');
  assert.equal(ctx.memoria.decisionesSesion, undefined);
  // Una respuesta corta a una propuesta del agente sí pasa; y el pedido correcto, también.
  const ok = await corregir.run({decision: 'espesorMuro', valor: '13 cm'}, ctx);
  assert.equal(ok.ok, true);
  assert.deepEqual(ctx.memoria.decisionesSesion.at(-1), {clave: 'espesorMuro', valor: 0.13, porque: null});
  ctx.memoria.ultimoPedido = 'sí, hazlo';
  ctx.memoria.propuesta = {propuesta: {decisiones: {}}, rasgos: {}};
  assert.equal((await corregir.run({decision: 'mallaCimentacion', valor: 'sí'}, ctx)).ok, true);
});

test('muro de 13 cm: cortes del cimiento corrido y metrado; de cabeza, el ladrillo de cabeza del despacho', () => {
  const base = generar();
  const trece = generar({espesorMuro: 0.13});
  assert.ok(base.modelo.cimientoCorrido.tramos.length > 0);
  assert.ok(trece.modelo.cimientoCorrido.tramos.every((t) => t.espesor === 0.13));
  const sobrecimiento = (r) => metradoEstructuras(r.modelo).partidas.find((p) => /CONCRETO EN SOBRECIMIENTO/.test(p.descripcion ?? p.nombre ?? ''));
  const ancho = (r) => JSON.stringify(sobrecimiento(r)).match(/"ancho":([\d.]+)/)?.[1];
  assert.equal(ancho(trece), '0.13');
  assert.equal(ancho(generar({espesorMuro: 0.25})), String(criteriosMetrado().ladrillo(0.25)), 'muro de cabeza → ladrillo de cabeza de las planillas del despacho');
});

test('propuesta: el encuentro en T y el extremo libre, nunca sobre una columna', () => {
  const p = planta();
  const {tramos} = murosDelEdificio({columnas: p.columnas, items: p.items, k: 1, cerrarPuertas: false});
  const props = proponerColumnetas({tramos, columnas: p.columnas, columnetas: []}, {medida: [0.15, 0.25]});
  const cerca = (x, y) => props.find((c) => Math.hypot(c.x - x, c.y - y) < 0.3);
  assert.equal(cerca(0, 7.5)?.tipo, 'encuentro en T', JSON.stringify(props.map((c) => [c.tipo, c.x, c.y])));
  assert.equal(cerca(3.5 - 0.125, 7.5)?.tipo, 'extremo libre');
  assert.ok(!props.some((c) => p.columnas.some((col) => Math.hypot(col.x - c.x, col.y - c.y) < 0.3)), 'ninguna encima de una columna');
  assert.equal(cerca(0, 7.5).h, 0.25, 'en el muro vertical, el lado largo va en Y');
});

test('ubicar: entre ejes, en el muro más cercano y desde una lámina', () => {
  const p = planta();
  const {tramos} = murosDelEdificio({columnas: p.columnas, items: p.items, k: 1, cerrarPuertas: false});
  const e = puntoEntreEjes(p.ejes, 'A', ['1', '2']);
  assert.deepEqual([Math.round(e.punto.x * 100) / 100, e.punto.y], [0, 2.5]);
  assert.match(puntoEntreEjes(p.ejes, 'Z', ['1', '2']).error, /No encuentro el eje «Z»/);
  const m = ubicarEnMuro({x: 0.3, y: 7}, tramos);
  assert.ok(Math.abs(m.centro.x) < 0.01 && Math.abs(m.centro.y - 7) < 0.01, 'se lleva al eje del muro');
  assert.match(ubicarEnMuro({x: 7, y: 7}, tramos).error, /no hay un muro/);
  const c = columnetaEn(m.centro, [0.15, 0.25], m.d);
  assert.deepEqual([c.b, c.h], [0.15, 0.25]);
  // Un clic en la lámina de tabiquería (escala 0.5, origen 100,200) vuelve a la planta.
  const u = [{titulo: 'PLANO DE TABIQUERÍA', escala: 0.5, origen: {x: 100, y: 200}, caja: {x0: 90, y0: 190, x1: 120, y1: 220}}];
  assert.deepEqual(puntoDePlanta({x: 101, y: 202}, {k: 1, ubicaciones: u}).punto, {x: 2, y: 4});
  assert.match(puntoDePlanta({x: 101, y: 202}, {k: 1, ubicaciones: [{...u[0], titulo: 'PLANO DE TABIQUERÍA 2° PISO'}]}).error, /Marca el lugar/);
  assert.match(dondeEsta({x: 0.1, y: 3.9}, p.ejes), /^cerca de (A\/2|2\/A), a 1\.10 m$/);
  assert.equal(medidaTipica([{b: 0.25, h: 0.15}, {b: 0.15, h: 0.25}, {b: 0.15, h: 0.15}]).join('x'), '0.15x0.25');
  assert.equal(conAgregadas([{x: 1, y: 1}], [{x: 1.05, y: 1, contorno: []}]).length, 1, 'no duplica una que ya está');
});

test('las columnetas agregadas llegan al cuadro de columnetas y al metrado', () => {
  const p = planta();
  const {tramos} = murosDelEdificio({columnas: p.columnas, items: p.items, k: 1, cerrarPuertas: false});
  const nueva = columnetaEn(ubicarEnMuro({x: 0, y: 2.5}, tramos).centro, [0.15, 0.25], {x: 0, y: 1});
  const sin = generar(), con = generar({columnetasAgregadas: [nueva]});
  assert.equal(con.modelo.columnetas.length, sin.modelo.columnetas.length + 1);
  assert.ok(con.modelo.columnetas.some((c) => c.codigo), 'con su código del cuadro');
  const metro = (r) => JSON.stringify(metradoEstructuras(r.modelo).partidas.filter((x) => /COLUMNETA/i.test(x.descripcion ?? x.nombre ?? '')));
  assert.notEqual(metro(con), metro(sin), 'el metrado de columnetas cambia');
});

test('la herramienta agrega entre ejes, avisa si no hay muro y no inventa la medida', async () => {
  const p = planta();
  const tool = COLUMNETAS_SKILLS[0];
  const guardado = {};
  const ctx = {memoria: {estructura: {columnas: p.columnas, ejesNombrados: p.ejes, listaColumnetas: [], escala: 1}}, readPlan: () => ({items: p.items, itemsArquitectura: p.items}),
    guardarDatosProyecto: (d) => Object.assign(guardado, d), generaciones: () => ({})};
  assert.match((await tool.run({accion: 'agregar', eje: 'A', entre: ['1', '2']}, ctx)).error, /dime la medida/);
  const r = await tool.run({accion: 'agregar', eje: 'A', entre: ['1', '2'], seccion: '15x25'}, ctx);
  assert.equal(r.ok, true, r.error);
  assert.match(r.mensaje, /Agregué una columneta de 0\.15x0\.25 m \(la que indicaste\) en el eje A entre 1 y 2/);
  assert.equal(guardado.columnetasAgregadas.length, 1, 'se guarda con el proyecto');
  assert.match((await tool.run({accion: 'agregar', eje: 'B', entre: ['2', '3'], seccion: '15x25'}, ctx)).error, /no hay un muro/);
  assert.match((await tool.run({accion: 'agregar', eje: 'A', entre: ['1', '2'], seccion: '15x25'}, ctx)).error, /ya hay/);
  // Sin medida, la de las columnetas que ya hay (la agregada).
  const prop = await tool.run({accion: 'proponer'}, {...ctx, draw: () => {}, iniciarGeneracion: () => {}, cerrarGeneracion: () => {}, borrarGeneracion: () => 0});
  assert.match(prop.mensaje, /de 0\.15x0\.25 m \(la más usada/);
  const conf = await tool.run({accion: 'confirmar', numeros: [1]}, {...ctx, borrarGeneracion: () => 0});
  assert.equal(conf.ok, true);
  assert.equal(ctx.memoria.columnetasAgregadas.length, 2);
  assert.equal((await tool.run({accion: 'quitar'}, ctx)).ok, true);
  assert.equal(ctx.memoria.columnetasAgregadas.length, 0);
});

test('tabiquería de otro nivel: la agregada va solo donde ese nivel tiene muro', () => {
  const p = planta();
  const enMuro = columnetaEn({x: 0, y: 2.5}, [0.15, 0.25], {x: 0, y: 1}), alAire = columnetaEn({x: 7, y: 7}, [0.15, 0.25], {x: 1, y: 0});
  const t = planoTabiqueria({lectura: p.lectura, items: p.items, k: 1}, {agregadas: [enMuro, alAire]});
  assert.equal(t.columnetasCodificadas.length, 1);
  assert.ok(Math.hypot(t.columnetasCodificadas[0].x - 0, t.columnetasCodificadas[0].y - 2.5) < 0.01);
});
