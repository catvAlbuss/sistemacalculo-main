// E.070 (RM 011-2006-VIVIENDA) con sismo E.030-2018, comparado con cuentas a mano. Casa de 10 x 10 m
// (Ap = 100 m²), 2 pisos de 2.60 m, zona 4, suelo S2, vivienda (U = 1), King Kong industrial.
import test from 'node:test';
import assert from 'node:assert/strict';
import {factorC, murosDeAlbanileria, rigidezMuro, separacionDeConfinamiento, verificarAlbanileria, UNIDADES} from '../../resources/js/ingenieria/diseno/albanileria.js';
import {ALBANILERIA_SKILLS, alturaDePiso} from '../../resources/js/ingenieria/agente/skills/albanileria.js';
import {murosDelEdificio} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';

const cerca = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b} ± ${tol}`);
const tramo = (a, b, espesor = 0.13) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return {a, b, d: {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, largo: l, espesor}; };
const col = (x, y) => ({x, y, b: 0.25, h: 0.25});
const datos = {Z: 0.45, U: 1, S: 1.05, Tp: 0.6, TL: 2.0, zona: 4, niveles: 2, alturaPiso: 2.6, espesorLosa: 0.2, area: 100,
  centro: {x: 5, y: 5}, ancho: {X: 10, Y: 10}, cargaMuerta: 0.75, cargaViva: 0.2, unidad: 'industrial'};

test('Tabla 9 y factor C de la E.030', () => {
  assert.deepEqual([UNIDADES.industrial.fm, UNIDADES.industrial.vm, UNIDADES.artesanal.fm, UNIDADES.artesanal.vm], [65, 8.1, 35, 5.1]);
  assert.equal(factorC(0.1, {Tp: 0.6, TL: 2}), 2.5);
  cerca(factorC(1.0, {Tp: 0.6, TL: 2}), 1.5, 1e-12, 'Tp < T < TL: 2.5·Tp/T');
  cerca(factorC(4, {Tp: 0.6, TL: 2}), 2.5 * 0.6 * 2 / 16, 1e-12, 'T > TL');
  // Voladizo con Gm = 0.4 Em: δ = Vh³/(3EI) + 1.2 V h/(G A).
  const E = 325000, t = 0.13, L = 4, h = 2.6, I = t * L ** 3 / 12;
  cerca(rigidezMuro(E, t, L, h), 1 / (h ** 3 / (3 * E * I) + 1.2 * h / (0.4 * E * t * L)), 1e-6, 'K');
});

test('muros: 17c (≥ 1.20 m) y confinados cuando llegan a columna en sus dos extremos', () => {
  const muros = murosDeAlbanileria([tramo({x: 0, y: 0}, {x: 4, y: 0}), tramo({x: 0, y: 2}, {x: 1, y: 2}), tramo({x: 0, y: 4}, {x: 4, y: 4})], {confinantes: [col(0, 0), col(4, 0), col(0, 4)]});
  assert.deepEqual(muros.map((m) => [m.contribuye, m.confinado]), [[true, true], [false, false], [true, false]]);
  assert.equal(murosDeAlbanileria([tramo({x: 0, y: 0}, {x: 4, y: 0}, 0.15)], {ladrillo: () => 0.13})[0].t, 0.13, 'espesor efectivo sin tarrajeo (3.13)');
});

test('20.1b: columnas de confinamiento a lo sumo cada 2h y 5 m', () => {
  const muros = murosDeAlbanileria([tramo({x: 0, y: 0}, {x: 12, y: 0})], {confinantes: [col(0, 0), col(12, 0)]});
  const r = separacionDeConfinamiento(muros, [col(0, 0), col(12, 0)], {alturaEntreSoleras: 2.6});
  assert.equal(r.limite, 5, 'min(2 × 2.6, 5)');
  assert.deepEqual(r.fuera[0].nuevas.map((q) => q.x), [4, 8], 'dos columnetas: paños de 4 m');
  assert.equal(separacionDeConfinamiento(muros, [col(0, 0), col(12, 0)], {alturaEntreSoleras: 2.0}).limite, 4);
});

// Dos muros en X (y = 2 y y = 8) y dos en Y (x = 2 y x = 8), de 4 m, confinados: planta simétrica.
const simetrica = () => murosDeAlbanileria([
  tramo({x: 3, y: 2}, {x: 7, y: 2}), tramo({x: 3, y: 8}, {x: 7, y: 8}), tramo({x: 2, y: 3}, {x: 2, y: 7}), tramo({x: 8, y: 3}, {x: 8, y: 7}),
], {confinantes: [col(3, 2), col(7, 2), col(3, 8), col(7, 8), col(2, 3), col(2, 7), col(8, 3), col(8, 7)]});

test('densidad (19.2b), espesor (19.1a) y sismo de la E.030, contra la cuenta a mano', () => {
  const r = verificarAlbanileria(simetrica(), datos);
  // Σ L·t / Ap = 2 × 4 × 0.13 / 100 = 0.0104; Z·U·S·N/56 = 0.45 × 1 × 1.05 × 2 / 56 = 0.016875 → no cumple.
  cerca(r.densidad.X.confinados, 0.0104, 1e-9); cerca(r.densidad.X.requerida, 0.016875, 5e-4);
  assert.equal(r.densidad.X.cumple, false);
  // h libre = 2.60 − 0.20 = 2.40 → t ≥ 2.40/20 = 0.12 ≤ 0.13.
  assert.equal(r.espesor.cumple, true); cerca(r.espesor.tMin, 0.12, 1e-9);
  // T = 5.2/60 = 0.087 s < Tp → C = 2.5; P = 100 × (0.75 + 0.25 × 0.20) × 2 = 160 t; V = 0.45·1·2.5·1.05·160/3 = 63 t.
  cerca(r.sismo.T, 5.2 / 60, 1e-3); assert.equal(r.sismo.C, 2.5); cerca(r.sismo.P, 160, 1e-9); cerca(r.sismo.Vsevero, 63, 1e-9);
  // k = 1: F1 = 63 × 2.6/7.8 = 21 t, F2 = 42 t.
  assert.deepEqual(r.sismo.F, [21, 42]);
});

test('fisuración (26.2) y resistencia (26.4) en el 1er piso, contra la cuenta a mano', () => {
  const r = verificarAlbanileria(simetrica(), datos);
  const x = r.pisos[0].X;
  // VE = 63 t; Me = 21·2.6 + 42·5.2 = 273 t·m → α = 4 / (273/63) = 0.923.
  // Vm = 0.5 × 81 × 0.923 × 0.13 × 4 + 0.23 × (1.8 × 0.13 × 4 × 2.6 × 2) = 19.44 + 1.12 = 20.56 t por muro.
  const Vm = 0.5 * 81 * (4 / (273 / 63)) * 0.13 * 4 + 0.23 * (1.8 * 0.13 * 4 * 2.6 * 2);
  cerca(x.filas[0].Vm, Vm, 0.01); cerca(x.sumaVm, 2 * Vm, 0.02);
  assert.equal(x.VE, 63); assert.equal(x.resistencia, false, 'ΣVm 41 t < VE 63 t');
  // Moderado = 31.5 t; simétrico: cada muro ≥ la mitad (la torsión accidental lo aumenta).
  assert.ok(x.filas.every((f) => f.Ve >= 31.5 / 2 - 1e-9));
  assert.ok(x.fisuran.length === 2, 'Ve ≈ 16–17 t > 0.55 × 20.6 = 11.3 t');
  assert.equal(r.cumple, false);
});

test('la herramienta pide la zona y el suelo antes de verificar, y luego informa con los artículos', async () => {
  const tool = ALBANILERIA_SKILLS[0];
  const columnas = [[0, 0], [10, 0], [0, 10], [10, 10]].map(([x, y], i) => ({tipo: 'C1', eje: `X${i}`, x, y, b: 0.25, h: 0.25, contorno: [[-0.125, -0.125], [0.125, -0.125], [0.125, 0.125], [-0.125, 0.125]].map(([a, b]) => ({x: x + a, y: y + b}))}));
  const muro = (a, b) => { const d = {x: b.x - a.x, y: b.y - a.y}, l = Math.hypot(d.x, d.y), n = {x: (-d.y / l) * 0.075, y: (d.x / l) * 0.075}; return [{tipo: 'linea', capa: 'A-MUROS', puntos: [{x: a.x + n.x, y: a.y + n.y}, {x: b.x + n.x, y: b.y + n.y}]}, {tipo: 'linea', capa: 'A-MUROS', puntos: [{x: a.x - n.x, y: a.y - n.y}, {x: b.x - n.x, y: b.y - n.y}]}]; };
  const items = [...muro({x: 0.125, y: 0}, {x: 9.875, y: 0}), ...muro({x: 0.125, y: 10}, {x: 9.875, y: 10}), ...muro({x: 0, y: 0.125}, {x: 0, y: 9.875}), ...muro({x: 10, y: 0.125}, {x: 10, y: 9.875})];
  const dibujado = [];
  const ctx = {memoria: {estructura: {columnas, ejesNombrados: [], listaColumnetas: [], escala: 1}}, readPlan: () => ({items, itemsArquitectura: items}),
    datosProyecto: () => ({}), draw: (p) => dibujado.push(...p), iniciarGeneracion: () => {}, cerrarGeneracion: () => {}, borrarGeneracion: () => 0};
  assert.match((await tool.run({}, ctx)).error, /falta zona, suelo, categoria/);
  ctx.datosProyecto = () => ({zona: '4', suelo: 'S2', categoria: 'C', niveles: '2'});
  const r = await tool.run({}, ctx);
  assert.equal(r.ok, true, r.error);
  assert.match(r.mensaje, /19\.2b/); assert.match(r.mensaje, /20\.1b/); assert.match(r.mensaje, /26\.2/);
  assert.match(r.mensaje, /mayores? de|paño|cada 5\.00 m/);
  assert.ok(dibujado.length >= 4, 'cada muro marcado en el dibujo');
  // Los muros de 9.75 m entre columnas de esquina pasan los 5 m (20.1b): se dice y se propone confinar.
  assert.match(r.mensaje, /✗ \d paño/);
});

test('altura de piso: la del modelo dibujado, no el techo entre los pisos que dijo el ingeniero', () => {
  assert.equal(alturaDePiso({memoria: {modeloEstructural: {techo: 3, niveles: 1}}}).h, 3, 'planta de un nivel con techo a 3.00 m');
  assert.equal(alturaDePiso({memoria: {modeloEstructural: {entrepisos: [2.7, 5.4], techo: 8.1, niveles: 3}}}).h, 2.7);
  assert.match(alturaDePiso({memoria: {modeloEstructural: {techo: 1, niveles: 1}}}).fuente, /criterio del despacho/, 'fuera de rango no se cree');
});
