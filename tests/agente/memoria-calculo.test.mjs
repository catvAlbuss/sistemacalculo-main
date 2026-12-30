// Memoria de cálculo: sale del mismo modelo que las láminas y el metrado. Los casos son los que señalaron los
// ingenieros revisores (29/12/2026): la memoria con secciones que no son las del plano, el metrado con otro acero
// y láminas que rotulan una viga que no existe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {concordancia, firmaModelo, memoriaCalculo} from '../../resources/js/ingenieria/memoria/memoriaCalculo.js';
import {MEMORIA_SKILLS, PRONTO} from '../../resources/js/ingenieria/agente/skills/memoriaCalculo.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {igualarColumnasPorTipo} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {verificarVigas} from '../../resources/js/ingenieria/laminas/coherenciaVigas.js';
import {disenarVigas} from '../../resources/js/ingenieria/diseno/viga.js';
import {predimensionarEscalera, detallesEscaleraPorTramo, partesDeEscalera} from '../../resources/js/ingenieria/planos/escaleraPlano.js';

const dim = predimensionarEscalera({tramos: [{peldanos: 10, huella: 0.3, ancho: 1.5}, {peldanos: 10, huella: 0.3, ancho: 1.5}]}, 3.4);
const tramos = detallesEscaleraPorTramo(dim);
const modelo = () => {
  const vigas = [{tipo: 'V-101', eje: '1', b: 0.3, h: 0.4, largo: 4.2, entre: ['A', 'B']}, {tipo: 'V-101', eje: '2', b: 0.3, h: 0.4, largo: 4.2, entre: ['A', 'B']}];
  const losa = {espesor: 0.2, areaBruta: 40, areaPanos: 34, panos: [], maciza: 0, vacios: 0};
  return {proyecto: 'CASA', niveles: 2, entrepisos: [3.4], techo: 6.8, losaTecho: true, cimentacion: {tipo: 'platea', hz: 0.5, df: 1.5, ancho: 6, largo: 8}, cimientoCorrido: {tramos: []},
    columnas: [], refuerzoColumnas: [], columnetas: [], vsa: [], dinteles: [], vigas, losa, plantas: [{niveles: 2, losas: 2, vigas, losa}],
    escalera: {...dim, tramosPorNivel: 2, niveles: 1, partes: partesDeEscalera(dim, tramos, 1), vigaDescanso: tramos[0].viga, diseno: tramos[0].diseno}};
};
const con = (m) => ({...metradoEstructuras(m), firma: firmaModelo(m)});
const ROTULOS = ['V-101 (0.30x0.40)', ...tramos.flatMap((t) => t.contenido.primitivas.filter((p) => p.type === 'text').map((p) => p.value))];

test('lo dibujado, lo medido y la memoria coinciden; la viga de la escalera también cuenta', () => {
  const m = modelo(), r = memoriaCalculo({modelo: m, metrado: con(m), textos: ROTULOS});
  assert.deepEqual(r.concordancia.diferencias, []);
  const tabla = r.bloques.find((b) => b.titulo === 'Losa y viga de la escalera');
  assert.ok(tabla.filas.length === 7 && tabla.filas.every((f) => f[3] === 'Cumple'), JSON.stringify(tabla.filas));
  assert.ok(!r.resumen.pendientes.some((p) => /escalera/i.test(p)), 'la escalera ya tiene su cálculo');
});

test('caso de los revisores: la lámina dice 30x53 y la viga es 30x40', () => {
  const m = modelo();
  const d = concordancia(m, con(m), [...ROTULOS, 'V-101 (0.30x0.53)']).diferencias;
  assert.equal(d.length, 1);
  assert.match(d[0], /0\.30x0\.53.*no existe en el modelo/);
  // Y al revés: la sección del modelo ya no está en ninguna lámina.
  assert.ok(concordancia(m, con(m), ROTULOS.map((t) => t.replace('V-101 (0.30x0.40)', 'V-101 (0.30x0.27)'))).diferencias.some((x) => /0\.30x0\.27/.test(x)));
});

test('la leyenda del pórtico es de una de sus vigas (0.30x0.60 junto a una viga de 0.30x0.40)', () => {
  const viga = {eje: '1', b: 0.3, h: 0.4, largo: 5, armado: {corridas: {n: 3, barra: '5/8"'}}};
  const portico = (t, acero) => ({apoyos: [{eje: 'A'}, {eje: 'B'}], geometria: {pisos: [0], ejes: [{nombre: 'A', s0: -0.2, s1: 0.2}, {nombre: 'B', s0: 5.2, s1: 5.6}]},
    contenido: {primitivas: [{type: 'pline', closed: true, layer: 'E-VIGAS', points: [[-0.2, 2.6], [5.6, 2.6], [5.6, 3], [-0.2, 3]]}, {type: 'text', layer: 'E-VIGAS', value: t, at: [-3, 3], h: 0.1}, {type: 'text', layer: 'E-ESTRIBOS', value: acero, at: [-3, 3], h: 0.1}]}});
  const mal = (t, acero) => verificarVigas({porticos: [{eje: '1', portico: portico(t, acero)}], vigaDe: () => viga}).diferencias.filter((d) => d.codigo === 'leyenda').length;
  assert.equal(mal('V-102 0.30x0.40', '6Ø5/8": 3 sup. + 3 inf. corridos'), 0);
  assert.equal(mal('V-101 0.30x0.60', '6Ø5/8": 3 sup. + 3 inf. corridos'), 1);
  assert.equal(mal('V-102 0.30x0.40', '8Ø1": 4 sup. + 4 inf. corridos'), 1);
});

test('un metrado de otra versión del plano se nota', () => {
  const viejo = con(modelo()), m = modelo();
  m.plantas[0].vigas = m.vigas = m.vigas.map((v) => ({...v, h: 0.5}));
  assert.notEqual(firmaModelo(m), viejo.firma);
  assert.ok(concordancia(m, viejo).diferencias.length > 0);
});

test('columnas del mismo tipo: una sola medida en planta, cuadro y metrado', () => {
  const c = (h, x) => ({tipo: 'C1', forma: 'rectangular', clase: 'columna', b: 0.4, h, area: 0.4 * h, contorno: [{x, y: 0}, {x: x + 0.4, y: 0}, {x: x + 0.4, y: h}, {x, y: h}]});
  const avisos = new Map(), r = igualarColumnasPorTipo({columnas: [c(0.4, 0), c(0.4, 4), c(0.4, 8), c(0.38, 12), {...c(0.6, 16)}]}, avisos);
  assert.deepEqual(r.columnas.map((x) => x.h.toFixed(2)), ['0.40', '0.40', '0.40', '0.40', '0.60'], 'hasta 3 cm es la misma columna; más, otra');
  assert.equal(avisos.get('C1'), '0.40x0.40');
});

test('viga de gran luz: se busca un armado que entre y, si no alcanza, se dice', () => {
  const t = (M) => ({tipo: 'V', eje: 'E', b: 0.3, h: 0.9, libre: 9.6, demanda: {neg: [M / 2, 0, M / 2], pos: [M / 4, M, M / 4], V: [30, 30]}});
  const bien = disenarVigas([t(75)]).tramos[0], mal = disenarVigas([t(160)]).tramos[0];
  assert.equal(bien.cumple, true, bien.avisos?.join('; '));
  assert.equal(mal.cumple, false);
  assert.ok(mal.avisos.some((a) => /no entra/.test(a)));
  assert.ok(mal.inf.med.n > 0, 'dibuja lo que entra, no solo las corridas');
});

function contexto(extra = {}) {
  const m = modelo(), hecho = [];
  return {hecho, ctx: {memoria: {modeloEstructural: m, metrado: con(m)}, permisos: {memoriaCalculo: true},
    entidadesDelAgente: () => ROTULOS.map((t) => ({dxfTypeName: 'TEXT', textString: t})),
    autorizarMemoria: async (d) => { hecho.push(['folio', d]); return {permitido: true, folio: 'MC-2026-0001'}; },
    descargarMemoria: async (r, nombre, op) => { hecho.push(['word', nombre, op.folio]); }, ...extra}};
}
const correr = (ctx) => MEMORIA_SKILLS[0].run({}, ctx);

test('el cliente ve la opción y se le avisa que estará disponible pronto; no se genera nada', async () => {
  const {ctx, hecho} = contexto({permisos: {memoriaCalculo: false}});
  const r = await correr(ctx);
  assert.equal(r.mensaje, PRONTO);
  assert.match(PRONTO, /disponible pronto/);
  assert.deepEqual(hecho, []);
  // Aunque el navegador diga que sí, si el servidor lo niega tampoco sale.
  const b = contexto({autorizarMemoria: async () => ({permitido: false})});
  assert.equal((await correr(b.ctx)).mensaje, PRONTO);
  assert.deepEqual(b.hecho, []);
});

test('root: pide folio, descarga y resume; con una diferencia no descarga', async () => {
  const {ctx, hecho} = contexto();
  const r = await correr(ctx);
  assert.ok(r.coincide && /MC-2026-0001/.test(r.mensaje), r.mensaje);
  assert.deepEqual(hecho.map((x) => x[0]), ['folio', 'word']);
  assert.match(hecho[0][1].firma, /^[0-9A-F]{16}$/);
  assert.equal(ctx.memoria.memoriaCalculo.folio, 'MC-2026-0001');
  const malo = contexto({entidadesDelAgente: () => [...ROTULOS, 'V-101 (0.30x0.27)'].map((t) => ({dxfTypeName: 'TEXT', textString: t}))});
  const q = await correr(malo.ctx);
  assert.equal(q.coincide, false);
  assert.match(q.mensaje, /0\.30x0\.27/);
  assert.deepEqual(malo.hecho, []);
});
