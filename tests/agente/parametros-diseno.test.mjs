// f'c, fy y recubrimientos como datos del proyecto que el ingeniero corrige por chat: lectura del valor,
// rango con su norma, cascada por elemento, paso al diseño, a las especificaciones y al metrado.
// Los rangos salen de normasVerificadas.js (E.060 7.7.1, 9.4.1, 9.5.1, 9.7.2, 21.2.9–21.2.11, 21.3.2,
// 21.3.3; E.070 9.1, 11.10, 20.1 f). Todo resultado es una propuesta que revisa un ingeniero colegiado.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';
import {
  CLAVES_MATERIALES, DESPACHO, INTEGRACION, PARAMETROS_MATERIALES, avisosDeIntegracion, conMateriales, cuantiaMinimaLosa,
  especificacionConMateriales, materialesActivos, materialesDelProyecto, validarMaterial, valorMaterial,
} from '../../resources/js/ingenieria/criterios/materiales.js';
import {DECISIONES} from '../../resources/js/ingenieria/aprendizaje/casos.js';
import {disenarZapata} from '../../resources/js/ingenieria/diseno/zapata.js';
import {disenarVigueta, peralteUtilLosa} from '../../resources/js/ingenieria/diseno/vigueta.js';
import {disenarMaciza, verificarPlatea} from '../../resources/js/ingenieria/diseno/platea.js';
import {ESTRUCTURA_SKILLS, materialesDeSesion} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {notasTecnicas} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

const corregir = ESTRUCTURA_SKILLS.find((s) => s.name === 'corregir_estructura');

test('cada material es una decisión corregible con rango y sustento normativo', () => {
  assert.equal(CLAVES_MATERIALES.length, 11);
  for (const k of CLAVES_MATERIALES) {
    assert.ok(DECISIONES[k], `${k} en DECISIONES`);
    assert.match(PARAMETROS_MATERIALES[k].sustento, /E\.0(60|70) \d/, `${k}: sustento con artículo`);
  }
  // Los valores por defecto son los del despacho (criteriosEstructurales.js), no de este archivo.
  assert.deepEqual([DESPACHO.fcVigas, DESPACHO.fcCimentacion, DESPACHO.fy, DESPACHO.recubrimientoCimentacion], [210, 210, 4200, 0.075]);
});

test('lectura del valor dicho en el chat', () => {
  assert.equal(valorMaterial('fcVigas', "f'c=280 kg/cm2"), 280);
  assert.equal(valorMaterial('fcVigas', '28 MPa'), 280);
  assert.equal(valorMaterial('fy', 'grado 60'), 4200);
  assert.equal(valorMaterial('fy', 'el acero es grado 40'), 2800);
  assert.equal(valorMaterial('fy', '420 MPa'), 4200);
  assert.equal(valorMaterial('recubrimientoCimentacion', '7.5 cm'), 0.075);
  assert.equal(valorMaterial('recubrimientoCimentacion', '75 mm'), 0.075);
  assert.equal(valorMaterial('recubrimientoCimentacion', '75'), 0.075, 'número suelto ≥ 20: mm, como la E.060 7.7.1');
  assert.equal(valorMaterial('recubrimientoVigas', '4'), 0.04, 'entre 1 y 20: cm');
  assert.equal(valorMaterial('recubrimientoLosa', '0.025'), 0.025, 'menor que 1: m');
  assert.equal(valorMaterial('fcLosa', 'no sé'), null);
});

test('rangos: fuera de rango se rechaza con el motivo y su artículo', () => {
  const no = (k, v, re, datos) => { const r = validarMaterial(k, v, datos); assert.equal(r.ok, false, `${k}=${v}`); assert.match(r.error, re); assert.match(r.error, /No lo apliqué|no se acepta/); };
  no('fcVigas', 175, /mínimo de 210.*E\.060 21\.3\.2\.1/);
  no('fcVigas', 600, /tope de 560.*21\.3\.2\.2/);
  no('fcLosa', 175, /mínimo de 210.*21\.2\.9/);
  no('fcCimentacion', 175, /mínimo de 210.*21\.2\.10/);
  no('fy', 5000, /21\.3\.3.*9\.5\.1/);
  no('fy', 3500, /4200 \(grado 60\) o 2800 \(grado 40\)/);
  no('recubrimientoCimentacion', 0.05, /mínimo de 7 cm.*7\.7\.1/);
  no('recubrimientoVigas', 0.03, /mínimo de 4 cm/);
  no('recubrimientoLosa', 0.015, /mínimo de 2 cm/);
  no('recubrimientoColumnetas', 0.01, /E\.070 11\.10/);
  no('recubrimientoCimentacion', 0.15, /tope de revisión del agente/);
  assert.deepEqual(validarMaterial('fcVigas', 280).ok, true);
  assert.deepEqual(validarMaterial('fy', 2800).ok, true);
  assert.deepEqual(validarMaterial('fcColumnetas', 175).ok, true, 'E.070 20.1 f');
  // Zona 1 con categoría C o D: el capítulo 21 no es obligatorio (E.060 21.2.11) y rige 9.4.1.
  const z1 = validarMaterial('fcVigas', 175, {zona: '1', categoria: 'C'});
  assert.equal(z1.ok, true); assert.match(z1.sustento, /21\.2\.11.*9\.4\.1/);
  assert.equal(validarMaterial('fcVigas', 175, {zona: '1', categoria: 'A2'}).ok, false, 'esencial: rige el capítulo 21');
  assert.equal(validarMaterial('fcVigas', 175, {zona: '2', categoria: 'C'}).ok, false);
});

test('cascada: f\'c de columnas es el general; la losa sigue a las vigas; la cimentación a columnas', () => {
  const a = materialesDelProyecto({fcColumnas: 280});
  assert.deepEqual(a.fc, {columnas: 280, vigas: 280, losa: 280, cimentacion: 280, columnetas: 175});
  const b = materialesDelProyecto({fcVigas: 280});
  assert.deepEqual([b.fc.columnas, b.fc.vigas, b.fc.losa, b.fc.cimentacion], [210, 280, 280, 210]);
  assert.equal(b.origen.fcLosa, 'fcVigas');
  const c = materialesDelProyecto({fcVigas: 280, fcLosa: 210, fcCimentacion: 245});
  assert.deepEqual([c.fc.losa, c.fc.cimentacion], [210, 245]);
  assert.deepEqual(materialesDelProyecto({}).corregidos, []);
});

test('conMateriales pone los valores y los devuelve, también si falla o es asíncrona', async () => {
  const m = materialesDelProyecto({fcVigas: 280, fy: 2800, recubrimientoCimentacion: 0.08});
  conMateriales(m, () => {
    assert.deepEqual([CRITERIOS.concreto.vigas, CRITERIOS.acero.fy, CRITERIOS.cimentacion.recubrimiento], [280, 2800, 0.08]);
    assert.deepEqual(materialesActivos().corregidos.sort(), ['fcLosa', 'fcVigas', 'fy', 'recubrimientoCimentacion']);
  });
  assert.deepEqual([CRITERIOS.concreto.vigas, CRITERIOS.acero.fy, CRITERIOS.cimentacion.recubrimiento], [210, 4200, 0.075]);
  assert.throws(() => conMateriales(m, () => { throw new Error('x'); }));
  assert.equal(CRITERIOS.concreto.vigas, 210);
  await conMateriales(m, async () => { await null; assert.equal(CRITERIOS.acero.fy, 2800); });
  assert.equal(CRITERIOS.acero.fy, 4200);
  assert.equal(conMateriales(null, () => 7), 7);
});

test('cuantía mínima de losas y zapatas según fy (E.060 9.7.2)', () => {
  assert.equal(cuantiaMinimaLosa(4200), 0.0018);
  assert.equal(cuantiaMinimaLosa(2800), 0.002);
});

// Diseño: el mismo elemento con los materiales del proyecto da otro resultado (y el mismo sin ellos).
const z = {B: 2, L: 2, x0: -1, y0: -1, x1: 1, y1: 1, pd: 30, pl: 12, ps: 0}, col = [{x0: -0.2, y0: -0.2, x1: 0.2, y1: 0.2}];

test('zapata: fy 2800 sube el mínimo a 0.0020 y el recubrimiento cambia el peralte útil', () => {
  const base = disenarZapata(z, col, {h: 0.6});
  // As min = 0.0018·100·60 = 10.8 cm²/m con fy 4200; 0.0020·100·60 = 12 cm²/m con fy 2800.
  const g40 = conMateriales(materialesDelProyecto({fy: 2800}), () => disenarZapata(z, col, {h: 0.6}));
  assert.ok(g40.x.inferior.as >= 12 - 1e-9 || g40.x.as >= 12 - 1e-9 || g40.x.inferior.barra !== base.x.inferior.barra || g40.x.inferior.sep !== base.x.inferior.sep,
    `fy 2800: ${JSON.stringify(g40.x.inferior)} vs ${JSON.stringify(base.x.inferior)}`);
  const rec = conMateriales(materialesDelProyecto({recubrimientoCimentacion: 0.1}), () => disenarZapata(z, col, {h: 0.6}));
  assert.ok(Math.abs((base.d - rec.d) - 0.025) < 1e-9, `d ${base.d} → ${rec.d}`);
  assert.ok(Math.abs(disenarZapata(z, col, {h: 0.6}).d - base.d) < 1e-12, 'fuera de conMateriales vuelve al despacho');
});

test('vigueta y losa maciza: el recubrimiento de losa cambia el peralte útil y fy el acero', () => {
  assert.ok(Math.abs(peralteUtilLosa(0.2) - (0.2 - 0.03)) < 1e-12, '2 cm + 1 cm al centro de la barra');
  const d3 = conMateriales(materialesDelProyecto({recubrimientoLosa: 0.03}), () => peralteUtilLosa(0.2));
  assert.ok(Math.abs(d3 - 0.16) < 1e-12);
  const tramos = [{luz: 4.5, libre: 4.2}, {luz: 4.5, libre: 4.2}];
  const base = disenarVigueta(tramos, {h: 0.2, cm: 0.5, cv: 0.2});
  const g40 = conMateriales(materialesDelProyecto({fy: 2800}), () => disenarVigueta(tramos, {h: 0.2, cm: 0.5, cv: 0.2}));
  assert.notDeepEqual(JSON.stringify(g40), JSON.stringify(base), 'fy 2800 pide más acero en la vigueta');
  const maciza = (x) => disenarMaciza({ancho: 4.5, largo: 5, h: 0.15, cm: 0.36, cv: 0.2, ...x});
  const mBase = maciza(), mG40 = conMateriales(materialesDelProyecto({fy: 2800}), () => maciza());
  assert.notDeepEqual(JSON.stringify(mG40), JSON.stringify(mBase), 'losa maciza con fy 2800');
});

test('platea: fy y recubrimiento de cimentación del proyecto', () => {
  const colP = (x, y, P) => ({x, y, x0: x - 0.2, x1: x + 0.2, y0: y - 0.2, y1: y + 0.2, pd: P * 0.8, pl: P * 0.2, ps: 0});
  const args = {columnas: [colP(0, 0, 20), colP(4, 0, 20), colP(0, 4, 20), colP(4, 4, 20)], huella: {x0: -0.5, x1: 4.5, y0: -0.5, y1: 4.5, area: 25}, h: 0.6, qadm: 15, malla: {barra: '3/4"', sep: 0.15}, df: 1.5};
  const base = verificarPlatea(args);
  const otro = conMateriales(materialesDelProyecto({fy: 2800, recubrimientoCimentacion: 0.1}), () => verificarPlatea(args));
  assert.notDeepEqual(JSON.stringify(otro), JSON.stringify(base));
});

test('especificaciones técnicas: la nota del despacho sale con los materiales del proyecto', () => {
  const lineas = (m) => conMateriales(m, () => notasTecnicas({cimentacion: 'zapatas'}).primitivas.filter((p) => p.type === 'text').map((p) => especificacionConMateriales(p.value)));
  const despacho = lineas(null);
  assert.ok(despacho.includes("Concreto f'c=210 kg/cm² en zapatas y vigas de cimentación, columnas, vigas y losas."), despacho.join(' | '));
  assert.ok(despacho.includes('Acero ASTM A615 - G60, fy=4200 kg/cm².'));
  const p = lineas(materialesDelProyecto({fcVigas: 280, fy: 2800, recubrimientoCimentacion: 0.08, recubrimientoVigas: 0.05}));
  assert.ok(p.includes("Concreto f'c=210 kg/cm² en zapatas y vigas de cimentación y columnas; f'c=280 kg/cm² en vigas y losas."), p.join(' | '));
  assert.ok(p.includes('Acero ASTM A615 - G40, fy=2800 kg/cm².'));
  assert.ok(p.includes('Platea, zapatas y vigas de cimentación: 8 cm.'));
  assert.ok(p.includes('Columnas: 4 cm; vigas peraltadas: 5 cm.'));
  assert.equal(especificacionConMateriales('Otra nota.'), 'Otra nota.');
});

test('metrado: las partidas dicen el f\'c y el fy del proyecto', () => {
  const modelo = (materiales) => ({niveles: 1, techo: 3, columnas: [], vigas: [], plantas: [{niveles: 1, losas: 0, vigas: [], losa: null}],
    cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, area: 4, zapatas: [{tipo: 'Z-1', B: 2, L: 2, acero: {x: {barra: '5/8"', sep: 0.15}, y: {barra: '5/8"', sep: 0.15}}}]}, materiales});
  const desc = (m) => metradoEstructuras(modelo(m)).partidas.map((p) => p.descripcion).join('\n');
  const base = desc(null), p = desc(materialesDelProyecto({fcVigas: 280, fcCimentacion: 245, fy: 2800}));
  assert.match(base, /ZAPATAS F'C=210/); assert.match(base, /F'Y=4200/);
  assert.match(p, /ZAPATAS F'C=245/); assert.match(p, /F'Y=2800/); assert.doesNotMatch(p, /F'Y=4200/);
  assert.equal(CRITERIOS.concreto.vigas, 210, 'el metrado devuelve los criterios del despacho');
});

test('corregir_estructura: rechaza fuera de rango con su norma y aplica 280 a la sesión', async () => {
  const eventos = [];
  const ctx = {memoria: {propuesta: {propuesta: {decisiones: {}}, rasgos: {}}}, registrarAprendizaje: async (e) => eventos.push(e), datosProyecto: () => ({zona: '3', categoria: 'A2'})};
  // Sin plano abierto: la propuesta que el agente ya tenía (cada corrección la borra para recalcularla).
  const run = (a) => { ctx.memoria.propuesta ??= {propuesta: {decisiones: {}}, rasgos: {}}; return corregir.run(a, ctx); };
  const no = await run({decision: 'fcVigas', valor: "f'c=175"});
  assert.equal(no.ok, false); assert.match(no.error, /21\.3\.2\.1/);
  assert.equal(eventos.length, 0, 'lo rechazado no se aprende');
  const r = await run({decision: 'fcVigas', valor: '280'});
  assert.equal(r.ok ?? true, true, JSON.stringify(r).slice(0, 300));
  assert.match(JSON.stringify(r), /f'c de vigas a 280 kg\/cm² \(antes 210/);
  assert.deepEqual(ctx.memoria.decisionesSesion.at(-1), {clave: 'fcVigas', valor: 280, porque: null});
  assert.equal(materialesDeSesion(ctx).fc.losa, 280);
  const fy = await run({decision: 'fy', valor: 'grado 40'});
  assert.match(JSON.stringify(fy), /fy del acero a 2800/);
  assert.equal(materialesDeSesion(ctx).fy, 2800);
  const rec = await run({decision: 'recubrimientoCimentacion', valor: '5 cm'});
  assert.equal(rec.ok, false); assert.match(rec.error, /7\.7\.1/);
});

test('integración pendiente: mientras un generador no lea el valor, se avisa (no se da por hecho)', () => {
  const m = materialesDelProyecto({fcVigas: 280, recubrimientoVigas: 0.05});
  const avisos = avisosDeIntegracion(m, {...INTEGRACION, fcCimentacionEnDiseno: false, recubrimientoEnVigas: false});
  assert.ok(avisos.some((a) => /cimentaci/i.test(a)), avisos.join(' | '));
  assert.ok(avisos.some((a) => /recubrimiento/i.test(a)), avisos.join(' | '));
  const todo = Object.fromEntries(Object.keys(INTEGRACION).map((k) => [k, true]));
  assert.deepEqual(avisosDeIntegracion(m, todo), []);
  assert.deepEqual(avisosDeIntegracion(materialesDelProyecto({}), INTEGRACION), [], 'sin cambios no hay avisos');
});

test('conMateriales anidado: la interior devuelve los de la exterior y la última, los del despacho', async () => {
  const {conMateriales: con, materialesDelProyecto: delProyecto} = await import('../../resources/js/ingenieria/criterios/materiales.js');
  const {CRITERIOS: C} = await import('../../resources/js/ingenieria/criterios/criteriosEstructurales.js');
  const despacho = C.concreto.vigas;
  con(delProyecto({fcVigas: 280}), () => {
    assert.equal(C.concreto.vigas, 280);
    con(delProyecto({fcVigas: 350}), () => assert.equal(C.concreto.vigas, 350));
    assert.equal(C.concreto.vigas, 280);
  });
  assert.equal(C.concreto.vigas, despacho);
  assert.throws(() => con(delProyecto({fcVigas: 280}), () => { throw new Error('x'); }));
  assert.equal(C.concreto.vigas, despacho);
});
