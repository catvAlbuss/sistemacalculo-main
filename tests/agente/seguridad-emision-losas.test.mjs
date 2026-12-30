// Lo que no cumple o no tiene dato se ve en la lámina y niega el sello para construcción. Casos de ILO 2 (paño de losa
// sin acero posible), VINCHOS 1, 2 y 5 (alero que toma la losa) y VINCHOS 7 (viga canal sin la reacción de la cubierta).
import test from 'node:test';
import assert from 'node:assert/strict';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {EMISION_SKILLS, requisitosDeEmision} from '../../resources/js/ingenieria/agente/skills/emision.js';
import {SELLO_PROPUESTA} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';
import {verificarAleroSinViga, voladizoDeViga} from '../../resources/js/ingenieria/diseno/bordeAlero.js';
import {disenarAlas, REACCION_CUBIERTA} from '../../resources/js/ingenieria/diseno/vigaCanal.js';
import {planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {cortesVigas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';

const DATOS = {zona: 3, suelo: 'S2', categoria: 'A2', hz: 0.6, df: 1.5, qadm: 1.5, especialista: 'Ing. Prueba', cip: '12345'};
const armada = {tipo: 'V-101', eje: 'A', b: 0.3, h: 0.5, largo: 5, armado: {cumple: true, fuente: 'análisis'}};
const pano = {luz: 4, armado: {inferior: [{n: 1, d: '1/2"'}], superior: []}};
// Proyecto con todo lo demás en regla: así se ve qué bloquea cada punto.
const modelo = ({vigas = [armada], losa = {}} = {}) => ({niveles: 1, cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, reacciones: {emparejadas: 1, total: 1}, zapatas: [{tipo: 'Z1', cumple: true, acero: {x: {}, y: {}}}]},
  refuerzoColumnas: [{tipo: 'C1', verificado: {cumple: true, ratio: 0.5}}], plantas: [{niveles: 1, losas: 1, vigas, losa: {espesor: 0.2, panos: [pano], maciza: 0, bordesSinViga: [], ...losa}}]});
const emitir = async (m) => {
  const uso = estadoDeUso({modelo: m, datos: DATOS, revision: {noCumple: 0, texto: ''}});
  const sello = {objectId: 1, dxfTypeName: 'MTEXT', contents: SELLO_PROPUESTA};
  const ctx = {revisionDibujo: 1, datosProyecto: () => DATOS, entidadesDelAgente: () => [sello], modificar(_, ids, fn) { return fn([sello]); }, memoria: {modeloEstructural: m, estadoDeUso: uso}};
  const r = await EMISION_SKILLS[0].run({}, ctx);
  return {uso, listo: r.listo, faltan: r.faltan ?? [], sello: sello.contents};
};
const canal = {ancho: 0.87, alto: 0.8, area: 0.28, encofrado: 3.14, nucleo: {b: 0.3, h: 0.4}, xNucleo: 0, ala: {largo: 0.73, e: 0.14},
  puntos: [[0.3, 0], [0.3, 0.19], [0.868, 0.649], [0.777, 0.762], [0.32, 0.4], [0.227, 0.4], [0.15, 0.456], [0.15, 0.8], [0, 0.8], [0, 0]].map(([x, y]) => ({x, y}))};
const vigaCanal = (extra = {}) => ({...armada, tipo: 'V-102', eje: '36', b: 0.3, h: 0.4, canal: {...canal, acero: disenarAlas(canal)}, ...extra});
const cumple = {eje: 'U', estado: 'cumple', tipo: 'perpendicular', Mu: 0.16, Vn: 1.2, motivos: []};

test('sin pendientes el sello se ofrece: la base de las demás pruebas', async () => {
  const r = await emitir(modelo());
  assert.equal(r.listo, true, r.faltan.join('\n'));
});

test('ILO 2: un paño de losa sin acero posible niega el sello', async () => {
  const r = await emitir(modelo({losa: {panos: [pano, {luz: 7}]}}));
  assert.equal(r.listo, false);
  assert.match(r.faltan.join('\n'), /Viguetas del aligerado: 1 de 2 paños sin acero posible/);
  assert.equal(r.sello, SELLO_PROPUESTA);
});

test('viga canal pendiente y alero que no cumple niegan el sello; resueltos, dejan de impedirlo', async () => {
  const mal = {...cumple, estado: 'no cumple', motivos: ['cortante: 2.00 t pasa de 1.20 t'], viga: {b: 0.3, h: 0.45, cumple: true}};
  const a = await emitir(modelo({vigas: [armada, vigaCanal({pendiente: REACCION_CUBIERTA})]}));
  assert.equal(a.listo, false);
  assert.match(a.faltan.join('\n'), /Viga canal: eje 36 \(techo\): falta la reacción de la cubierta metálica.*estructura metálica/);
  const b = await emitir(modelo({losa: {bordesSinViga: [mal]}}));
  assert.equal(b.listo, false);
  assert.match(b.faltan.join('\n'), /Borde de alero sin viga: eje U \(techo\): cortante.*0\.30x0\.45/);
  const c = await emitir(modelo({vigas: [armada, vigaCanal()], losa: {bordesSinViga: [cumple]}}));
  assert.equal(c.listo, true, c.faltan.join('\n'));
  for (const e of ['Viga canal', 'Borde de alero sin viga']) assert.equal(c.uso.partes.find((p) => p.elemento === e).estado, 'calculado');
});

test('un alero sin comprobación, o con el dato vacío, es «falta» y nunca «calculado»', () => {
  const de = (losa) => estadoDeUso({modelo: modelo({losa}), datos: DATOS, revision: {noCumple: 0}}).partes.find((p) => p.elemento === 'Borde de alero sin viga')?.estado;
  for (const q of [{}, null, {eje: 'U'}, {...cumple, Mu: null}, {...cumple, estado: ''}, {estado: 'falta'}]) assert.equal(de({bordesSinViga: [q]}), 'falta', JSON.stringify(q));
  assert.equal(de({alero: 0.6, bordesSinViga: undefined}), 'falta');
  assert.equal(de({alero: 0.6, bordesSinViga: []}), undefined);
});

test('alero solo con la losa (VINCHOS 1 y 5, 0.60 m): cumple con su bastón; largo, sin acero o delgado, no', () => {
  const base = {tipo: 'perpendicular', volado: 0.6, h: 0.2, wu: 0.75, Pu: 0.378, superior: [{n: 1, d: '1/2"'}]};
  const r = verificarAleroSinViga(base);
  assert.equal(r.estado, 'cumple', r.motivos.join());
  assert.ok(Math.abs(r.Mu - 0.4 * (0.75 * 0.18 + 0.378 * 0.6)) < 1e-3);
  assert.equal(verificarAleroSinViga({...base, volado: 2.2}).estado, 'no cumple');
  assert.equal(verificarAleroSinViga({...base, superior: null}).estado, 'falta');
  assert.match(verificarAleroSinViga({...base, volado: 1.7, Pu: 0, superior: [{n: 2, d: '5/8"'}]}).motivos.join(), /Tabla 9\.1/);
  assert.equal(verificarAleroSinViga({...base, wu: null}).estado, 'falta');
  // Viguetas a lo largo del borde: la del borde lleva la canaleta de viga a viga y una de 9 m no alcanza.
  const paralela = {...base, tipo: 'paralela', inferior: [{n: 1, d: '1/2"'}], discontinuos: 1};
  assert.equal(verificarAleroSinViga({...paralela, luz: 2.5}).estado, 'cumple');
  assert.equal(verificarAleroSinViga({...paralela, luz: 9}).estado, 'no cumple');
  assert.match(voladizoDeViga({b: 0.25, h: 0.4, volado: 0.6, ancho: 5, wu: 0.75, corridas: null}), /sin|no tiene/);
});

const grilla = (xs, ys, m = 0.25) => {
  const x1 = Math.max(...xs), y1 = Math.max(...ys);
  return {columnetas: [], muros: [], columnas: xs.flatMap((x, i) => ys.map((y, j) => ({tipo: 'C1', eje: `${i + 1}/${'ABC'[j]}`, b: 2 * m, h: 2 * m, area: 4 * m * m, forma: 'rectangular', x, y, centro: {x, y}, nodo: {x, y},
    contorno: [[-m, -m], [m, -m], [m, m], [-m, m]].map(([a, b]) => ({x: x + a, y: y + b}))}))),
    ejes: [...xs.map((x, i) => ({nombre: String(i + 1), p: {x, y: -2}, q: {x, y: y1 + 2}})), ...ys.map((y, j) => ({nombre: 'ABC'[j], p: {x: -2, y}, q: {x: x1 + 2, y}}))]};
};

test('la planta comprueba el alero al que le quitó la viga y lo rotula si no cumple', () => {
  for (const [xs, ys] of [[[0, 9.8, 19.6], [0, 5]], [[0, 9.5], [0, 4.5, 9]]]) {
    const r = planoAligerado({lectura: grilla(xs, ys), cargas: {cm: () => 0.4, cv: 0.1}, aleroParaleloA: {x: 1, y: 0}, planta: 'techo'});
    const sin = r.modelo.losa.bordesSinViga, vigas = r.modelo.vigas.filter((v) => !v.eje && v.largo > 8);
    assert.equal(sin.length + vigas.length >= 2, true, 'cada alero tiene viga o comprobación');
    for (const q of sin) {
      assert.ok(['cumple', 'no cumple', 'falta'].includes(q.estado) && q.volado > 0);
      const dicho = r.contenido.primitivas.some((p) => p.type === 'text' && /ALERO SIN VIGA DE BORDE/.test(p.value));
      assert.equal(dicho, sin.some((x) => x.estado !== 'cumple'));
      assert.ok(r.contenido.notas.some((n) => /sin viga de borde/.test(n)));
    }
  }
});

test('el corte de la viga canal lleva su ala y dice que está pendiente', () => {
  const armado = {corridas: {n: 2, barra: '5/8"'}, sup: {}, inf: {}};
  const c = cortesVigas([vigaCanal({armado, pendiente: REACCION_CUBIERTA}), {...armada, h: 0.4, armado}]);
  const textos = c.contenido.primitivas.filter((p) => p.type === 'text').map((p) => p.value).join('|');
  assert.match(textos, /VIGA CANAL 30x40/); assert.match(textos, /ALA: Ø3\/8".*PENDIENTE/); assert.equal(c.filas.length, 2);
  assert.ok(c.contenido.primitivas.some((p) => p.type === 'pline' && p.closed && p.points.length === canal.puntos.length));
});

// ILO 11: postes sin columnas de concreto.
const liviana = (extra = {}) => ({niveles: 1, cimentacion: {tipo: 'liviana', hz: null, df: null}, refuerzoColumnas: [], vigas: [], plantas: [], estructuraLiviana: {postes: [{eje: 'A', b: 0.1, h: 0.1}, {eje: 'B', b: 0.1, h: 0.1}], ...extra}});
const estadoDe = (r, e) => r.uso.partes.find((p) => p.elemento === e)?.estado;

test('ILO 11: la estructura liviana no se sella sin dato, con material ni con concreto a medio definir', async () => {
  const sinDato = await emitir(liviana());
  assert.equal(sinDato.listo, false);
  assert.equal(estadoDe(sinDato, 'Postes de la estructura liviana'), 'supuesto');
  for (const e of ['Hz y Df', 'Columnas y placas', 'Vigas']) {
    const p = sinDato.uso.partes.find((x) => x.elemento === e);
    assert.equal(p.estado, 'no aplica'); assert.match(p.detalle, /estructura liviana supuesta/);
  }
  assert.doesNotMatch(JSON.stringify(sinDato.uso.partes.filter((p) => /postes/i.test(p.elemento))), /cumplen|verificados/);

  const conMaterial = await emitir(liviana({material: 'acero A36', seccion: 'tubo 100x100x3 mm'}));
  assert.equal(conMaterial.listo, false);
  assert.equal(estadoDe(conMaterial, 'Postes de la estructura liviana'), 'dato');
  assert.equal(estadoDe(conMaterial, 'Cimentación y anclaje de los postes'), 'falta');
  assert.match(conMaterial.faltan.join('\n'), /levantamiento por viento/);
  // Un «cumple» sin fuente no cuenta.
  assert.equal(estadoDe(await emitir(liviana({material: 'a', seccion: 'b', cimentacion: {cumple: true}, anclaje: {cumple: true}, levantamiento: {cumple: true}})), 'Cimentación y anclaje de los postes'), 'falta');

  const {estructuraLiviana, ...aMedias} = liviana();
  const concreto = await emitir({...aMedias, cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, zapatas: []}});
  assert.equal(concreto.listo, false);
  assert.equal(estadoDe(concreto, 'Columnas y placas'), 'falta');
  assert.equal(estadoDe(concreto, 'Postes de la estructura liviana'), undefined);
});

test('módulo normal con columnas, vigas o Hz vacíos: «falta», nunca «no aplica»', async () => {
  const r = await emitir({...modelo({vigas: []}), refuerzoColumnas: [], cimentacion: {tipo: 'liviana', hz: null, df: null}, estructuraLiviana: {postes: []}});
  assert.equal(r.listo, false);
  for (const e of ['Hz y Df', 'Columnas y placas', 'Vigas']) assert.equal(estadoDe(r, e), 'falta', e);
});
