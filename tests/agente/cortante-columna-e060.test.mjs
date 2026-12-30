import test from 'node:test';
import assert from 'node:assert/strict';
import {cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {demandaCortante, tramosDeColumnas} from '../../resources/js/ingenieria/diseno/cortanteColumna.js';
import {conArea, seccionDeColumna} from '../../resources/js/ingenieria/diseno/interaccionColumna.js';
import {avisoNudos, revisarNudos, supuestoDeNudos} from '../../resources/js/ingenieria/diseno/columnaFuerte.js';
import {leerDistribucion} from '../../resources/js/ingenieria/criterios/justificacion.js';
import {notasTecnicas} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {requisitosDeEmision} from '../../resources/js/ingenieria/agente/skills/emision.js';

const puntos = (q) => q.map(([x, y]) => ({x, y}));
const rect = (b, h, x = 0, y = 0) => puntos([[x - b / 2, y - h / 2], [x + b / 2, y - h / 2], [x + b / 2, y + h / 2], [x - b / 2, y + h / 2]]);
const area = (q) => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p.x * r.y - r.x * p.y; }, 0)) / 2;
const columna = (tipo, contorno, forma, extra = {}) => ({tipo, contorno, forma, clase: 'columna', b: Math.max(...contorno.map((p) => p.x)) - Math.min(...contorno.map((p) => p.x)), h: Math.max(...contorno.map((p) => p.y)) - Math.min(...contorno.map((p) => p.y)), x: 0, y: 0, area: area(contorno), ...extra});
const fila = (c, op = {}) => cuadroColumnas([c], {alturaLibre: 2.6, ...op}).filas[0];
const viga = (As, wcm = 1) => ({eje: '1', entre: ['1/A', '1/B'], largo: 5, b: 0.3, h: 0.5, armado: {corridas: {n: 3, barra: '5/8"'}, sup: {izq: {As}, der: {As}}, inf: {izq: {As: As / 2}, med: {As}, der: {As: As / 2}}}, calculo: {wcm, wcv: wcm / 3}});
const cols = (lado) => [0, 5].map((x, i) => columna('C1', rect(lado, lado, x), 'rectangular', {eje: `1/${'AB'[i]}`, x}));

test('Vu por capacidad: 2 Mpr / altura libre y resistencia contados a mano (0.40x0.40, 8Ø5/8")', () => {
  const v = [[-0.14, -0.14], [0.14, -0.14], [0.14, 0.14], [-0.14, 0.14], [0, 0.14], [0, -0.14], [0.14, 0], [-0.14, 0]].map(([x, y]) => ({x, y}));
  const S = seccionDeColumna(rect(0.4, 0.4), conArea(v, [{n: 8, barra: '5/8"'}])), [x, y] = demandaCortante({S, alas: [rect(0.4, 0.4)], alturaLibre: 2.6});
  assert.ok(Math.abs(x.Vu - (2 * x.Mpr) / 2.6) < 1e-6 && Math.abs(x.Vu - y.Vu) < 0.01);
  assert.ok(x.Mpr / 1.25 > 17 && x.Mpr / 1.25 < 24, x.Mpr / 1.25); // momento en la falla balanceada
  assert.ok(Math.abs(x.d - (0.4 - 0.04 - 0.0095 - 0.00795)) < 1e-6);
  assert.ok(Math.abs(x.Vc - (0.53 * Math.sqrt(210) * 40 * x.d * 100) / 1000) < 1e-6);
  assert.equal(demandaCortante({S, alas: [rect(0.4, 0.4)], alturaLibre: 2.6, analisis: 90})[0].gobierna, 'análisis');
});

test('las vigas del nudo ponen el tope, piso por piso; en la base manda la columna', () => {
  const niveles = [{vigas: [viga(6)]}, {vigas: [viga(6)]}], t = tramosDeColumnas({columnas: cols(0.4), niveles, cotas: [3, 5.6]});
  const [p1, p2] = t('C1', {x: 1, y: 0});
  assert.equal(p1.abajo, Infinity); assert.ok(p1.arriba < 20 && p1.arriba === p2.abajo);
  assert.ok(Math.abs(p1.ln - 2.5) < 1e-9 && Math.abs(p2.ln - 2.1) < 1e-9);
  assert.equal(t('C1', {x: 0, y: 1})[0].arriba, Infinity); // sin vigas en esa dirección no hay tope
});

test('el cuadro cierra los estribos si el cortante lo pide y la fila lleva Vu y φVn', () => {
  for (const c of [columna('C1', rect(0.25, 0.25), 'rectangular'), columna('C1', rect(0.3, 0.3), 'rectangular'), columna('C1', rect(0.7, 0.5), 'rectangular'),
    columna('C1', puntos([[0, 0], [0.5, 0], [0.5, 0.3], [0.3, 0.3], [0.3, 0.5], [0, 0.5]]), 'L'), columna('CT1', puntos([[0, 0.3], [0.35, 0.3], [0.35, 0], [0.65, 0], [0.65, 0.3], [1, 0.3], [1, 0.6], [0, 0.6]]), 'T')]) {
    const e = fila(c, {tramosCortante: (_t, u) => [{ln: 2.6, arriba: 15, abajo: Infinity}]}).estribado, d = leerDistribucion(e.distribucion);
    assert.equal(e.cumple, true, `${c.b} ${e.fallas}`); assert.equal(e.cortante.length, 2);
    for (const x of e.cortante) { assert.ok(Math.min(x.VnLo, x.VnResto) >= x.Vu - 0.05); assert.ok(d.resto <= x.d / 2 + 1e-9 || x.Vu < 5); }
  }
  // Con 0.15 en el resto la 0.25x0.25 pasaba de d/2 (0.096 m).
  assert.ok(leerDistribucion(fila(columna('C1', rect(0.25, 0.25), 'rectangular')).distribucion).resto <= 0.096);
});

test('si la sección no puede con el cortante, no cumple y no se emite; con placas no se calcula', () => {
  const c = columna('C1', rect(0.7, 0.3), 'rectangular'), corta = fila(c, {tramosCortante: () => [{ln: 0.5, arriba: Infinity, abajo: Infinity}]});
  assert.equal(corta.estribado.cumple, false); assert.match(corta.estribado.fallas.join(), /21\.6\.5\.1/);
  const uso = estadoDeUso({modelo: {refuerzoColumnas: [corta], cimentacion: {}}});
  assert.match(requisitosDeEmision({uso, modelo: {}}).faltan.join('|'), /Estribos de columnas: C1.*21\.6\.5\.1/);
  assert.equal(fila(c, {conPlacas: true}).estribado, undefined);
});

test('nudo bajo 1.2 exento solo por la carga de gravedad: bloquea el sello, sale en la lámina y dice que el sismo puede exigirlo', () => {
  const nudos = {aplica: true, ...revisarNudos({columnas: cols(0.3), niveles: [{vigas: [viga(15)]}, {vigas: [viga(15)]}], altos: [3, 3],
    varillasDe: (c) => ({varillas: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({x: c.x + x * 0.09, y: y * 0.09})), porBarra: [{n: 4, barra: '5/8"'}]})})};
  assert.equal(nudos.malos.length, 0); assert.ok(nudos.debiles > 0 && nudos.axial === 'gravedad');
  const uso = estadoDeUso({modelo: {columnas: [{}], cimentacion: {}, nudos}}), p = uso.partes.find((q) => /Columna fuerte/.test(q.elemento));
  assert.equal(p.estado, 'supuesto'); assert.match(p.detalle, /sismo.*puede pasar a exigirla/);
  assert.match(requisitosDeEmision({uso, modelo: {nudos}}).faltan.join('|'), /Columna fuerte/);
  for (const conAnalisis of [true, false]) assert.match(requisitosDeEmision({uso: estadoDeUso({conAnalisis, modelo: {columnas: [{}], cimentacion: {}, nudos}}), modelo: {nudos}}).faltan.join('|'), /Columna fuerte/);
  assert.match(avisoNudos(nudos), /con la del sismo puede pasar a exigirse/);
  const lamina = notasTecnicas({supuestos: supuestoDeNudos(nudos)}).primitivas.map((q) => q.value ?? '').join(' ');
  assert.match(lamina, /nudos bajo 1\.2/); assert.match(lamina, /CON EL\s+SISMO/);
  assert.deepEqual(supuestoDeNudos({...nudos, axial: 'análisis'}), []);
});

test('cisterna, muro de sótano, tribuna y tanque por verificar bloquean el sello', () => {
  const base = {cimentacion: {}}, faltan = (m) => requisitosDeEmision({uso: estadoDeUso({modelo: {...base, ...m}}), modelo: m}).faltan.join('|');
  for (const [m, re] of [[{cisternas: [{porVerificar: true, cumple: true, pendientes: []}]}, /Cisterna:/], [{muroSotano: {espesor: 0.25, porVerificar: true}}, /Muro de sótano:/], [{tribunas: [{porVerificar: true, cumple: true}]}, /Tribuna o gradería:/], [{tanqueElevado: {area: 6, porDisenar: true}}, /Tanque elevado:/]]) {
    assert.match(faltan(m), re); assert.doesNotMatch(faltan({}), re);
  }
  assert.doesNotMatch(faltan({cisternas: [{porVerificar: false}], tribunas: [{porVerificar: false}]}), /Cisterna:|Tribuna/);
});
