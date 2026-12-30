import test from 'node:test';
import assert from 'node:assert/strict';
import {consultasDelPlano, aplicarRespuestas} from '../../resources/js/ingenieria/agente/consultas.js';
import {correccionesDeSesion} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {almaDePlaca, cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {laminasConPlantilla} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {auditarMetrado, filasDeMetrado, filasDePlanilla} from '../../resources/js/ingenieria/metrado/auditoria.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {requisitosDeEmision, vigilarEmision, EMISION_SKILLS} from '../../resources/js/ingenieria/agente/skills/emision.js';
import {resultadoParaIA} from '../../resources/js/ingenieria/agente/resultadoParaIA.js';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {SELLO_PROPUESTA} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';

const claves = (c) => c.consultas.map((q) => q.clave);
const placaL = {tipo: 'PL1', eje: '1/A', clase: 'placa', forma: 'L', b: 3, h: 2, espesor: 0.25, area: 3 * 0.25 + 1.75 * 0.25,
  contorno: [[0, 0], [3, 0], [3, 0.25], [0.25, 0.25], [0.25, 2], [0, 2]].map(([x, y]) => ({x, y}))};

test('C-Z: se pregunta solo lo que el plano tiene, y el ingeniero elige', () => {
  assert.deepEqual(claves(consultasDelPlano({rasgos: {niveles: 2}, propuesta: {decisiones: {cimentacion: {valor: 'platea', confianza: 0.9}}}})), []);
  const c = consultasDelPlano({rasgos: {niveles: 2}, propuesta: {decisiones: {cimentacion: {valor: 'platea', confianza: 0.9}}}, fachada: {parasoles: 20, placas: 4}});
  assert.deepEqual(claves(c), ['parasoles', 'bordePlaca']);
  assert.match(c.consultas[1].opciones[1].texto, /E\.C\./, 'C-Z ya lo usan los parasoles');
  assert.match(consultasDelPlano({rasgos: {niveles: 2}, fachada: {placas: 1}}).consultas.find((q) => q.clave === 'bordePlaca').opciones[1].texto, /C-Z/);
  const {elegido, eventos} = aplicarRespuestas(c.consultas, {parasoles: 'false', bordePlaca: 'bordes'});
  assert.deepEqual([elegido.parasoles, elegido.bordePlaca, eventos.length], [false, 'bordes', 2]);
  assert.deepEqual(correccionesDeSesion([{clave: 'parasoles', valor: false}, {clave: 'bordePlaca', valor: 'bordes'}]), {bordePlaca: 'bordes', parasoles: false});
});

test('placa por partes: mismo concreto, encofrado y acero que entera, sin repetir los cruces', () => {
  const alma = almaDePlaca(placaL);
  assert.ok(alma.area > 0 && alma.area < placaL.area);
  const fila = cuadroColumnas([placaL], {niveles: 2}).filas[0];
  const base = {niveles: 2, entrepisos: [3], techo: 6, vigas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, zapatas: []}, cimientoCorrido: {ancho: 0.4, alto: 0.7, tramos: []},
    columnas: [{...placaL, perimetro: 10}], refuerzoColumnas: [{tipo: 'PL1', refuerzo: fila.refuerzo}]};
  const entera = metradoEstructuras(base), partes = metradoEstructuras({...base, bordePlaca: 'C-Z', columnas: [{...placaL, perimetro: 10, alma}]});
  const p = (m, i) => m.partidas.find((q) => q.item === `02.03.05.01.0${i}`);
  for (const i of [1, 2, 3, 4]) assert.ok(Math.abs(p(entera, i).total - p(partes, i).total) < 0.02, `partida ${i}`);
  assert.deepEqual(p(partes, 1).filas.map((f) => f.descripcion), ['Placa PL1 borde C-Z', 'Placa PL1 alma']);
  assert.deepEqual(auditarMetrado(filasDeMetrado(partes.partidas)), []);
  const textos = (o) => JSON.stringify(cuadroColumnas([placaL], o));
  assert.ok(textos({codigoBorde: 'C-Z'}).includes('BORDES C-Z') && textos({}).includes('NÚCLEOS'));
});

test('auditoría de una planilla: acero que falta, largo que es el alto, barra pesada como otra; «PL 1» es «PL1»', () => {
  const con = (t) => filasDePlanilla(t), ace = (t) => filasDePlanilla(t, {acero: true});
  const a = auditarMetrado({
    'Cimentación: concreto': con(['Zapata 01 | m3 | 4 | 1.5 | 1.5 | 0.6 | 1 | 5.4', 'Zapata 02 | m3 | 2 | 1.8 | 1.8 | 0.6 | 1 | 3.89']),
    'Cimentación: acero': ace(['Zapata 01', 'Malla 5/8 | kg | 4 | 1.4 | 0 | 0 | 10 | 86.9']),
    'Placas: concreto': con(['PL1 | m3 | 2 | 1.5 | 0.25 | 3 | 1 | 2.25']),
    'Placas: acero': ace(['PL 1', 'Longitudinal Ø 5/8" | kg | 2 | 3.5 | 0 | 0 | 10 | 108.6']),
    'Columnetas: concreto': con(['Col. a | m3 | 3 | 3.08 | 0.13 | 3.08 | 1 | 3.7']),
  });
  assert.ok(a.some((x) => x.fila === 'Zapata 02' && /no encuentro su acero/.test(x.problema)));
  assert.ok(a.some((x) => x.fila === 'Col. a' && /es el alto repetido/.test(x.problema)));
  assert.ok(!a.some((x) => /PL ?1/.test(x.fila)), JSON.stringify(a));
});

test('un metrado que no cuadra baja el estado de uso', () => {
  const uso = (auditoria) => estadoDeUso({modelo: {cimentacion: {}}, datos: {}, auditoria}).partes.find((p) => p.elemento === 'Metrado');
  assert.equal(uso(null), undefined);
  assert.equal(uso([]).estado, 'calculado');
  assert.equal(uso([{nivel: 'alto', fila: 'Z1', problema: 'sin acero'}]).estado, 'no cumple');
});

const contexto = (extra = {}) => {
  const sello = {objectId: 1, dxfTypeName: 'MTEXT', contents: SELLO_PROPUESTA};
  return {sello, revisionDibujo: 3, datosProyecto: () => ({especialista: 'Ing. Prueba', cip: 'CIP N° 12345'}), entidadesDelAgente: () => [sello],
    modificar(_, ids, fn) { this.revisionDibujo++; return fn([sello]); },
    memoria: {modeloEstructural: {cimentacion: {}, escalera: {}, parasoles: [{}]}, estadoDeUso: {partes: [{elemento: 'Vigas', estado: 'calculado', detalle: ''}]}}, ...extra};
};
const emitir = EMISION_SKILLS[0];

test('para construcción: con supuestos o sin CIP no se emite, y no hay forma de forzarlo', async () => {
  assert.match(requisitosDeEmision({}).faltan[0], /Generar/);
  const c = contexto({datosProyecto: () => ({especialista: 'Ing. Prueba', cip: ''})});
  c.memoria.estadoDeUso.partes.push({elemento: 'Capacidad del suelo (q adm)', estado: 'supuesto', detalle: 'sin estudio de suelos'});
  const r = await emitir.run({declaro: '3-abc'}, c);
  assert.equal(r.listo, false);
  assert.equal(r.faltan.length, 2);
  assert.equal(c.sello.contents, SELLO_PROPUESTA);
});

test('para construcción: lo declara el ingeniero con el botón; si el dibujo cambia, vuelve a propuesta', async () => {
  const c = contexto(), r = await emitir.run({declaro: true}, c);
  assert.ok(r.listo && r.declara.some((x) => /parasoles/.test(x)) && r.declara.some((x) => /escalera/i.test(x)));
  assert.equal(c.sello.contents, SELLO_PROPUESTA, 'el modelo de IA no puede declararlo');
  const viejo = r.opciones[0].args;
  c.revisionDibujo++;
  assert.ok((await emitir.run(viejo, c)).opciones, 'el permiso era para otro dibujo');
  const e = await emitir.run({declaro: c.memoria.emisionOfrecida}, c);
  assert.ok(e.ok);
  assert.equal(c.sello.contents, 'PARA CONSTRUCCIÓN – CIP 12345');
  assert.equal(vigilarEmision(c), null);
  c.revisionDibujo++;
  assert.match(vigilarEmision(c), /volvió a «PROPUESTA»/);
  assert.equal(c.sello.contents, SELLO_PROPUESTA);
});

test('se pide en el chat sin IA', () => {
  for (const t of ['emite los planos para construcción', '¿están aptos para construir?', 'qué falta para construir']) assert.equal(rutaDirecta(t)?.tool, 'emitir_construccion', t);
});

test('el sello se vigila también tras recargar, y la IA no ve el permiso', () => {
  const c = contexto();
  c.sello.contents = 'PARA CONSTRUCCIÓN – CIP 12345';
  c.revisionDibujo = 0;
  assert.equal(vigilarEmision(c), null);
  c.revisionDibujo = 1;
  assert.match(vigilarEmision(c), /volvió/);
  assert.equal(c.sello.contents, SELLO_PROPUESTA);
  assert.ok(!JSON.stringify(resultadoParaIA({opciones: [{texto: 'x', args: {declaro: '3-secreto'}}]})).includes('secreto'));
});

test('auditoría: platea estructural con una malla y falso piso que no cubre la planta', () => {
  const platea = (n) => auditarMetrado({'Cimentación: concreto': filasDePlanilla(['Platea | m3 | 1 | 11.67 | 6.4 | 0.7 | 1 | 52.28']),
    'Cimentación: acero': filasDePlanilla(['Platea', `Longitudinal | kg | ${n} | 11.52 | 0.5 | 0.6 | 42 | 1184`, `Transversal | kg | ${n} | 6.25 | 0.5 | 0 | 77 | 1161`], {acero: true})}).filter((a) => /una sola malla/.test(a.problema));
  assert.deepEqual([platea(1).length, platea(2).length], [1, 0]);
  const piso = (m2) => auditarMetrado({'Falso piso': filasDePlanilla([`Area Total | m2 | 1 | Area | ${m2} | | 1`]),
    'Losa aligerada: encofrado': filasDePlanilla(['NIVEL N1', 'Paño 1 | m2 | 1 | | 200', 'NIVEL N2', 'Paño 2 | m2 | 1 | | 210'])}).filter((a) => a.categoria === 'Falso piso').length;
  assert.deepEqual([piso(90), piso(195)], [1, 0]);
});

test('láminas completas con bordes separados: cuadro, modelo, metrado y aviso dicen lo mismo', () => {
  const ejes = [0, 1, 2].flatMap((i) => [{nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 12}}, {nombre: String(i + 1), p: {x: -2, y: i * 5}, q: {x: 12, y: i * 5}}]);
  const pieza = (x, y, b, h, extra) => ({eje: `${'ABC'[x / 5]}/${y / 5 + 1}`, x, y, b, h, area: b * h, forma: 'rectangular', nodo: {x, y},
    contorno: [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]].map(([u, v]) => ({x: x + u, y: y + v})), ...extra});
  const columnas = [0, 5, 10].flatMap((x) => [0, 5, 10].map((y) => (x === 5 && y === 0 ? pieza(x, y, 2.4, 0.25, {tipo: 'PL1', clase: 'placa', espesor: 0.25}) : pieza(x, y, 0.4, 0.4, {tipo: 'C1', clase: 'columna'}))));
  const r = laminasConPlantilla({lectura: {columnas, ejes, columnetas: [], titulo: 'P'}, items: [], caja: {x0: -3, y0: -3, x1: 13, y1: 13}, k: 1, config: {modo: 'adaptativa', laminas: []},
    cimentacion: 'platea', datos: {}, estructura: {niveles: 2, bordePlaca: 'bordes'}});
  assert.equal(r.modelo.bordePlaca, 'C-Z');
  assert.ok(JSON.stringify(r.primitivas).includes('BORDES C-Z') && r.avisos.some((a) => /bordes confinados \(C-Z\)/.test(a)));
  const filas = metradoEstructuras(r.modelo).partidas.find((p) => p.item === '02.03.05.01.01').filas;
  assert.equal(filas.length, 2);
  assert.ok(Math.abs(filas.reduce((s, f) => s + f.ancho, 0) - 0.6) < 0.001);
});
