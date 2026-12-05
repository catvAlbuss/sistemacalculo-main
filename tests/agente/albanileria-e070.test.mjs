// E.070 (RM 011-2006-VIVIENDA) con sismo E.030-2018, comparado con cuentas a mano. Casa de 10 x 10 m
// (Ap = 100 m²), 2 pisos de 2.60 m, zona 4, suelo S2, vivienda (U = 1), King Kong industrial.
import test from 'node:test';
import assert from 'node:assert/strict';
import {areasDeInfluencia, barrasPara, columnasDelMuro, disenarColumna, disenarSolera, factorC, murosDeAlbanileria, rigidezMuro, separacionDeConfinamiento, verificarAlbanileria, UNIDADES} from '../../resources/js/ingenieria/diseno/albanileria.js';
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

test('áreas de influencia (24.1, método racional): cuatro muros perimetrales se reparten la losa por igual', () => {
  const muros = murosDeAlbanileria([tramo({x: 0, y: 0}, {x: 10, y: 0}), tramo({x: 10, y: 0}, {x: 10, y: 10}), tramo({x: 10, y: 10}, {x: 0, y: 10}), tramo({x: 0, y: 10}, {x: 0, y: 0})]);
  const a = areasDeInfluencia(muros, [], [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 10}, {x: 0, y: 10}], 0.25);
  const v = [...a.values()];
  cerca(v.reduce((s, x) => s + x, 0), 100, 1e-6, 'toda la losa');
  for (const x of v) cerca(x, 25, 1e-6, 'triángulo de 25 m²');
});

test('columna de confinamiento (27.3) contra la cuenta a mano: Vc 3 t, T 2 t, C 10 t, muro de 13 cm, f\'c 175', () => {
  const c = disenarColumna({Vc: 3, T: 2, C: 10, t: 0.13, fc: 175});
  // Acf = 3000/(0.2·175·0.85) = 100.8 cm² < 15t = 195 cm² → 13 × 15 cm (20.5: peralte ≥ 15 cm).
  assert.deepEqual([c.b, c.d, c.Ac], [13, 15, 195]); cerca(c.Acf, 100.84, 0.01);
  // As = Vc/(fy·0.8·0.85) + T/(fy·0.85) = 1.05 + 0.56 = 1.61 < 4 φ 8 mm (2.01 cm²) → 4 φ 8 mm.
  assert.equal(c.As, 2.01); assert.deepEqual([c.barras.n, c.barras.barra], [4, '8mm']);
  // An = 9 × 11 = 99 cm² ≥ As + (C/0.7 − As·fy)/(0.85·0.8·f'c) = 51 cm²; s = mín(s1 5.2, s2 12.6, s3 5, s4 10) = 5 cm.
  assert.equal(c.An, 99); assert.equal(c.s, 5);
  assert.match(c.estribos, /^\[\] 6mm 1@5, \d+@5, r@25 cm$/);
  // Con más compresión el núcleo no alcanza y la columna crece.
  assert.ok(disenarColumna({Vc: 3, T: 0, C: 30, t: 0.13, fc: 175}).d > 15);
});

test('solera (27.3.b): tracción Ts y mínimo 4 φ 8 mm; columnas y paños de un muro (Tabla 11)', () => {
  const s = disenarSolera({Ts: 5, t: 0.13, espesorLosa: 0.2, fc: 175});
  // 5000/(0.9·4200) = 1.32 cm²; 0.1·175·260/4200 = 1.08 cm² → manda el mínimo 4 φ 8 mm.
  assert.equal(s.As, 2.01); assert.equal(s.barras.barra, '8mm');
  assert.equal(disenarSolera({Ts: 12, t: 0.13, fc: 175}).barras.barra, '1/2"', '12000/(0.9·4200) = 3.17 cm² > 4 φ 3/8" (2.84) → 4 φ 1/2"');
  const m = murosDeAlbanileria([tramo({x: 0, y: 0}, {x: 8, y: 0})])[0];
  assert.deepEqual(columnasDelMuro(m, [col(0, 0), col(4, 0), col(8, 0)]), {Nc: 3, Lm: 4, panos: [4, 4]});
  assert.deepEqual(columnasDelMuro(m, [col(0, 0), col(8, 0)]), {Nc: 2, Lm: 8, panos: [8]});
  assert.deepEqual(barrasPara(4.5), {n: 4, barra: '1/2"', area: 5.16});
});

test('con cargas de gravedad: Pg real en 26.3, esfuerzo axial 19.1b y diseño de confinamientos por muro', () => {
  const muros = simetrica();
  const areas = new Map(muros.map((m) => [m.id, 12]));
  const confinamiento = new Map(muros.map((m) => [m.id, {Nc: 2, Lm: m.L}]));
  const sin = verificarAlbanileria(muros, datos), con = verificarAlbanileria(muros, {...datos, areas, confinamiento});
  // Pg piso 1 = peso propio + 12 m² × (0.75 + 0.25·0.20) × 2 pisos = 4.87 + 19.2 = 24.07 t.
  cerca(con.pisos[0].X.filas[0].Pg, 1.8 * 0.13 * 4 * 2.6 * 2 + 12 * 0.8 * 2, 0.01);
  assert.ok(con.pisos[0].X.filas[0].Vm > sin.pisos[0].X.filas[0].Vm, 'la carga de la losa aumenta Vm (0.23 Pg)');
  // 19.1b: Pm = 4.87 + 12 × 0.95 × 2 = 27.67 t → σm = 27.67/(4 × 0.13) = 53.2 t/m²; límite 0.15·650 = 97.5 y 0.2·650·(1−(2.4/4.55)²) = 93.8.
  const ax = con.axial.find((a) => a.id === muros[0].id);
  cerca(ax.sigma, 27.67 / 0.52, 0.1); cerca(ax.limite, 0.2 * 650 * (1 - (2.4 / (35 * 0.13)) ** 2), 0.1); assert.equal(ax.cumple, true);
  const d = con.diseno.find((x) => x.id === muros[0].id);
  assert.ok(d.factor >= 2 && d.factor <= 3, '27c');
  assert.ok(d.piso1.extrema.barras.n >= 4 && d.piso1.solera.barras.n >= 4);
  assert.equal(d.superiores.length, 1, 'el 2° piso: agrietado (27.2) o no (27.4)');
});

test('el diseño E.070 aplicado llega al cuadro de columnetas y al metrado (y avisa la columneta chica)', async () => {
  const {laminasConPlantilla} = await import('../../resources/js/ingenieria/laminas/laminasPlantilla.js');
  const {metradoEstructuras} = await import('../../resources/js/ingenieria/metrado/metrado.js');
  const {columnetaEn} = await import('../../resources/js/ingenieria/agente/columnetasAgregadas.js');
  // Planta 10 x 10 con columnas en las esquinas y un muro de 0.15 por el eje y = 0 (de 0.2 a 9.8).
  const columnas = [[0, 0], [10, 0], [0, 10], [10, 10]].map(([x, y], i) => ({tipo: 'C1', eje: `E${i}`, x, y, b: 0.4, h: 0.4, area: 0.16, at: 25, forma: 'rectangular', clase: 'columna', nodo: {x, y},
    contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: x + a, y: y + b}))}));
  const ejes = [{nombre: 'A', p: {x: 0, y: -2}, q: {x: 0, y: 12}}, {nombre: 'B', p: {x: 10, y: -2}, q: {x: 10, y: 12}}, {nombre: '1', p: {x: -2, y: 0}, q: {x: 12, y: 0}}, {nombre: '2', p: {x: -2, y: 10}, q: {x: 12, y: 10}}];
  const linea = (y) => [{tipo: 'linea', capa: 'A-MUROS', puntos: [{x: 0.2, y: y - 0.075}, {x: 9.8, y: y - 0.075}]}, {tipo: 'linea', capa: 'A-MUROS', puntos: [{x: 0.2, y: y + 0.075}, {x: 9.8, y: y + 0.075}]}];
  const items = [...linea(0)];
  const cta = columnetaEn({x: 5, y: 0}, [0.15, 0.25], {x: 1, y: 0}); // columneta al medio del muro
  const extrema = disenarColumna({Vc: 3, T: 6, C: 10, t: 0.13, fc: 175}), interior = disenarColumna({Vc: 2, T: 0, C: 5, t: 0.13, fc: 175});
  const diseno = [{id: 'M-1', a: {x: 0.2, y: 0}, b: {x: 9.8, y: 0}, eje: {x: 1, y: 0}, L: 9.6, t: 0.13, piso1: {extrema, interior, solera: disenarSolera({Ts: 12, t: 0.13, fc: 175})}, superiores: []}];
  const generar = (estructura) => laminasConPlantilla({lectura: {columnas, ejes, columnetas: [], titulo: 'P'}, items, caja: {x0: -3, y0: -3, x1: 13, y1: 13}, k: 1, config: {modo: 'adaptativa', laminas: []}, cimentacion: 'platea', datos: {}, estructura: {niveles: 1, columnetasAgregadas: [cta], ...estructura}});
  const sin = generar({}), con = generar({disenoConfinamientos: diseno});
  // La columneta está en medio del muro: toma el diseño de columna interior (Tabla 11).
  const fila = con.modelo.columnetas[0];
  assert.deepEqual([fila.diseno.barras, fila.diseno.barra], [interior.barras.n, interior.barras.barra]);
  assert.ok(!sin.modelo.columnetas[0].diseno, 'sin aplicar, el criterio del despacho');
  assert.ok(con.avisos.some((a) => /Cuadro de columnetas con el diseño E\.070/.test(a)));
  // Metrado: acero de columnetas con la barra y estribos de 6 mm del diseño; viguetas de amarre con la solera.
  const acero = (r, re) => JSON.stringify(metradoEstructuras(r.modelo).partidas.find((p) => re.test(p.descripcion ?? '')));
  assert.match(acero(con, /ACERO EN COLUMNETA/), /estribos Ø6mm/);
  assert.doesNotMatch(acero(sin, /ACERO EN COLUMNETA/), /6mm/);
  assert.match(acero(con, /ACERO EN VIGUETAS/), /4Ø1\/2\\"/, 'Ts 12 t → 4 φ 1/2"');
  // Una columneta dibujada más chica que la requerida se avisa (no se agranda sola).
  const grande = disenarColumna({Vc: 3, T: 0, C: 40, t: 0.13, fc: 175});
  const avisoChica = generar({disenoConfinamientos: [{...diseno[0], piso1: {...diseno[0].piso1, interior: grande}}]}).avisos.find((a) => /más chicas que las que pide/.test(a));
  assert.ok(grande.d > 25 && avisoChica, `${grande.d} cm`);
});
