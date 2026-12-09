// Zapata corrida bajo placas y losa de fondo de la cisterna (PLAN-CONTINUAR 08/12, B.5). Casos de dos
// expedientes: las placas en U (2.45 x 3.31, t = 0.30) y en L (2.50 x 3.30) de edificio9, una placa recta
// de 0.25 x 3.00 como las de VINCHOS 14; la cisterna de edificio9 (interior 4.65 x 2.77, «CORTE A-A DE
// CISTERNA») y la de VINCHOS 15 (losa «E=20CM Ø1/2"@0.20m»). Las referencias son cuentas a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import {unionRectangulos, predimensionarCorrida, disenarZapataCorrida, voladoMinimoCorrida, areaNecesaria} from '../../resources/js/ingenieria/diseno/zapataCorrida.js';
import {losaFondoCisterna} from '../../resources/js/ingenieria/diseno/cisterna.js';
import {aceroFlexion} from '../../resources/js/ingenieria/diseno/zapata.js';
import {planoCimentacion, cisternasEnPlanta} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {tramosDePlaca} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';

const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m ?? ''} ${a} ≠ ${b} ± ${tol}`);
const pts = (lista) => lista.map(([x, y]) => ({x, y}));
// Placas de edificio9 (las mismas medidas que tests/agente/placas-rotuladas.test.mjs).
const U = pts([[2, 3.5], [2, 1], [4.45, 1], [4.45, 4.31], [4.15, 4.31], [4.15, 1.3], [2.3, 1.3], [2.3, 3.5]]);
const Lp = pts([[3.7, 6.15], [6.2, 6.15], [6.2, 2.85], [5.9, 2.85], [5.9, 5.85], [3.7, 5.85]]);

test('unión de rectángulos: área de la L y de la U sin contar dos veces los encuentros', () => {
  const L = unionRectangulos([{x0: 0, y0: 0, x1: 2, y1: 0.25}, {x0: 0, y0: 0, x1: 0.25, y1: 1.5}]);
  cerca(L.area, 2 * 0.25 + 0.25 * 1.25, 1e-9, 'L');
  assert.equal(L.segmentos.length, 6, 'una L tiene 6 lados');
  const tU = tramosDePlaca(U, 0.3);
  // U: fondo 2.45 x 0.30 + brazos de 2.20 (hasta 3.50) y 3.01 (hasta 4.31), de 0.30.
  cerca(unionRectangulos(tU).area, 2.45 * 0.3 + 0.3 * 2.2 + 0.3 * 3.01, 1e-6, 'U de edificio9');
  assert.equal(tramosDePlaca(Lp, 0.3).length, 2, 'L de edificio9: dos tramos');
});

test('volado mínimo: recubrimiento + ℓdg de 12.5.2 (Ø5/8", f\'c 210) → 0.45 m', () => {
  // ℓdg = 0.24·fy·db/√f'c = 0.24·411.9 MPa·15.9 mm/4.54 MPa = 0.346 → 0.35 (E.060 12.5.2) + 0.075 (7.7.1).
  cerca(voladoMinimoCorrida('5/8"'), 0.45, 1e-9);
  assert.ok(voladoMinimoCorrida('3/4"') >= voladoMinimoCorrida('5/8"'), 'barra mayor, volado mayor');
});

test('placa recta 0.25 x 3.00: ancho por carga y qadm (E.060 15.2) y diseño por metro como zapata de muro', () => {
  const tramos = [{x0: 0, y0: 0, x1: 3, y1: 0.25}];
  const carga = {pd: 60, pl: 20};
  const z = predimensionarCorrida({tramos, ...carga, qadm: 15, voladoMinimo: 0.45});
  // Área: 1.1·80/15 = 5.87 m²; (3 + 2v)(0.25 + 2v): v = 0.55 → 5.54, v = 0.60 → 6.09.
  cerca(areaNecesaria(carga, 15), 88 / 15, 1e-9);
  cerca(z.volado, 0.6, 1e-9, 'volado');
  cerca(z.area, 4.2 * 1.45, 1e-9, 'área');
  const d = disenarZapataCorrida({...z, ...carga}, {h: 0.6});
  const qu = (1.4 * 60 + 1.7 * 20) / z.area, mu = (qu * 0.6 ** 2) / 2;
  cerca(d.mu, mu, 1e-9, 'Mu = qu·v²/2 en la cara de la placa (15.4.2 a)');
  cerca(d.req, aceroFlexion(mu, 1, 0.6 - 0.075 - 0.016), 1e-9);
  assert.ok(d.x.inferior.as >= Math.max(d.req, 0.0018 * 60 * 100) - 1e-9, 'transversal ≥ requerido y ≥ 0.0018 b·h');
  assert.ok(d.y.inferior.as >= 0.0018 * 60 * 100 - 1e-9, 'longitudinal ≥ 0.0018 b·h (9.7.2)');
  cerca(d.corte, (qu * (0.6 - 0.509)) / (0.85 * 0.17 * Math.sqrt(21 * 0.980665) * 101.97162 * 0.509), 1e-6, 'cortante a d de la cara');
  assert.ok(d.cumple, d.avisos.join());
  assert.ok(!disenarZapataCorrida({...z, ...carga}, {h: 0.35}).cumple, 'h = 0.35 → d < 0.30 (15.7)');
});

// Planta de 3 x 2 columnas a 5 y 6 m; en B/1 una placa (U o L de edificio9, o recta) en lugar de la columna.
const ejes = [0, 1, 2].map((i) => ({nombre: 'ABC'[i], p: {x: i * 5, y: -3}, q: {x: i * 5, y: 9}, inclinado: false})).concat([0, 1].map((j) => ({nombre: String(j + 1), p: {x: -3, y: j * 6}, q: {x: 13, y: j * 6}, inclinado: false})));
const columna = (i, j) => ({id: `${i}${j}`, tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x: i * 5, y: j * 6, b: 0.4, h: 0.4, area: 0.16, at: 12, forma: 'rectangular', clase: 'columna', nodo: {x: i * 5, y: j * 6},
  contorno: pts([[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]).map((p) => ({x: i * 5 + p.x, y: j * 6 + p.y}))});
const placaEn = (contorno, forma, espesor) => {
  const xs = contorno.map((p) => p.x), ys = contorno.map((p) => p.y), b = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const mover = contorno.map((p) => ({x: p.x - cx + 5, y: p.y - cy}));
  return {id: '10', tipo: 'PL1', eje: 'B/1', x: 5, y: 0, b, h, espesor, area: unionRectangulos(tramosDePlaca(mover, espesor)).area, at: 12, forma, clase: 'placa', nodo: {x: 5, y: 0}, contorno: mover};
};
const lectura = (placa) => ({columnas: [columna(0, 0), placa, columna(2, 0), columna(0, 1), columna(1, 1), columna(2, 1)], ejes, columnetas: []});
const plano = (placa, items = [], o = {}) => planoCimentacion({lectura: lectura(placa), items, caja: {x0: -4, y0: -4, x1: 14, y1: 10}, k: 1}, {tipo: 'zapatas', pisos: 3, qadm: 15, ...o});

test('con zapatas, cada placa (recta, L y U) lleva zapata corrida que sigue sus tramos y entra al cuadro y al metrado', () => {
  const recta = placaEn(pts([[0, 0], [3, 0], [3, 0.25], [0, 0.25]]), 'rectangular', 0.25);
  for (const [placa, nombre] of [[recta, 'recta'], [placaEn(Lp, 'L', 0.3), 'L'], [placaEn(U, 'U', 0.3), 'U']]) {
    const p = plano(placa);
    assert.equal(p.corridas.length, 1, `${nombre}: una corrida`);
    const z = p.corridas[0];
    assert.equal(z.tipo, 'ZC1');
    assert.ok(z.area >= z.areaReq - 1e-9, `${nombre}: el área alcanza`);
    cerca(z.B, z.espesor + 2 * z.volado, 1e-9, `${nombre}: B = t + 2·volado`);
    assert.ok(z.volado >= 0.45 - 1e-9, 'volado mínimo');
    // Ninguna zapata aislada queda debajo de la corrida.
    for (const a of p.zapatas.filter((q) => !q.corrida)) assert.ok(!z.rects.some((r) => r.x0 < a.x1 - 0.01 && a.x0 < r.x1 - 0.01 && r.y0 < a.y1 - 0.01 && a.y0 < r.y1 - 0.01), `${nombre}: ${a.tipo} encima de la corrida`);
    // Dibujo: el contorno en la capa de zapatas y el tipo en la planta.
    const prim = p.contenido.primitivas;
    assert.ok(prim.some((q) => q.type === 'text' && /^ZC1\b/.test(q.value)), `${nombre}: rótulo ZC1`);
    const tipoZC = p.tiposZapata.find((t) => t.corrida);
    assert.ok(tipoZC && tipoZC.x && tipoZC.y && tipoZC.placas.includes('PL1'), `${nombre}: cuadro de zapatas`);
    const mz = p.modelo.zapatas.find((q) => q.corrida);
    cerca(mz.B * mz.L, z.area, 0.02, `${nombre}: B·L del metrado = área real`);
    const met = metradoEstructuras({cimentacion: {tipo: 'zapatas', hz: p.peralte, df: 2, ...p.modelo}});
    const concreto = met.partidas.find((q) => q.item === '02.03.02.01').filas.find((f) => /corrida/i.test(f.descripcion));
    cerca(concreto.parcial, mz.B * mz.L * mz.hz, 1e-3, `${nombre}: concreto = área × Hz`);
    assert.ok(met.partidas.find((q) => q.item === '02.03.02.02').filas.some((f) => /corrida/i.test(f.descripcion)), `${nombre}: acero metrado`);
  }
});

test('la zapata aislada que toca la corrida pasa a ser parte de ella (nunca una sobre otra)', () => {
  // Placa recta junto a la columna A/1: con 9 pisos la zapata de A/1 llega a la corrida.
  const placa = placaEn(pts([[0, 0], [3, 0], [3, 0.25], [0, 0.25]]), 'rectangular', 0.25);
  placa.contorno = placa.contorno.map((p) => ({x: p.x - 2.3, y: p.y}));
  placa.x -= 2.3;
  const p = plano(placa, [], {pisos: 9});
  const z = p.corridas[0];
  assert.ok(z.absorbidas.length >= 1, 'absorbió la zapata vecina');
  assert.ok(z.columnas.some((c) => c.eje === 'A/1'));
  assert.ok(z.area >= areaNecesaria(z, 15) - 1e-9, 'el área alcanza con la carga sumada');
});

// Cisterna de edificio9: interior 4.65 x 2.77 (LxAxH 4.65x2.77x1.65 del corte A-A).
const cisterna = (x0, y0, b, h, texto = 'CISTERNA') => [{tipo: 'poli', capa: 'A-MURO', cerrada: true, puntos: pts([[x0, y0], [x0 + b, y0], [x0 + b, y0 + h], [x0, y0 + h]])},
  {tipo: 'texto', capa: 'TEXTO', texto, centro: {x: x0 + b / 2, y: y0 + h / 2}, alto: 0.11}];

test('cisterna rotulada: losa de fondo dentro de su contorno, e y malla del despacho comprobadas con la E.060', () => {
  const placa = placaEn(pts([[0, 0], [3, 0], [3, 0.25], [0, 0.25]]), 'rectangular', 0.25);
  const items = [...cisterna(6.2, 0.7, 2.77, 4.65), {tipo: 'texto', capa: 'TEXTO', texto: 'Cto. de Cisterna', centro: {x: 1.5, y: 3}, alto: 0.12}];
  const p = plano(placa, items);
  assert.equal(p.cisternas.length, 1, 'una cisterna; «Cto. de Cisterna» es el cuarto de bombas');
  const c = p.cisternas[0];
  cerca(c.area, 4.65 * 2.77, 1e-6);
  assert.equal(c.espesor, CRITERIOS.cisterna.espesor);
  assert.equal(c.fc, 280, "E.060 Tabla 4.2: baja permeabilidad → f'c ≥ 28 MPa");
  assert.ok(c.asColocado >= c.asMin && c.acero.sep <= c.sepMax, 'malla ≥ 0.0018·b·h y s ≤ 3e, 400 mm');
  assert.ok(c.cumple, c.avisos.join());
  const met = metradoEstructuras({cimentacion: {tipo: 'zapatas', hz: p.peralte, df: 2, ...p.modelo}});
  cerca(met.partidas.find((q) => q.item === '02.03.20.01').total, 4.65 * 2.77 * 0.2, 1e-4, 'concreto de la losa de fondo');
  assert.ok(met.partidas.find((q) => q.item === '02.03.20.03').total > 0, 'acero de la losa de fondo');
  // VINCHOS 15: el rótulo sin un contorno cerrado → aviso, no se inventa la losa.
  const sin = plano(placa, [{tipo: 'texto', capa: 'TEXTO', texto: 'CISTERNA', centro: {x: 7.5, y: 3}, alto: 0.11}]);
  assert.equal(sin.cisternas.length, 0);
  assert.ok(sin.avisos.some((a) => /CISTERNA/.test(a) && /contorno/.test(a)));
  // Con platea la cisterna apoya en ella (VINCHOS 15: «LOSA DE CIMENTACION» bajo sus muros).
  const conPlatea = plano(placa, items, {tipo: 'platea'});
  assert.equal(conPlatea.cisternas.length, 0);
  assert.ok(conPlatea.avisos.some((a) => /apoya en la platea/.test(a)));
});

test('lectura de la cisterna: no toma el marco del texto ni la planta entera', () => {
  const huella = pts([[0, 0], [10, 0], [10, 6], [0, 6]]);
  const items = [...cisterna(1, 1, 3, 2), {tipo: 'poli', capa: '0', cerrada: true, puntos: pts([[2.2, 1.9], [2.8, 1.9], [2.8, 2.1], [2.2, 2.1]])},
    {tipo: 'poli', capa: '0', cerrada: true, puntos: pts([[-0.1, -0.1], [10.1, -0.1], [10.1, 6.1], [-0.1, 6.1]])}];
  const [c] = cisternasEnPlanta(items, {x0: -2, y0: -2, x1: 12, y1: 8}, 1, huella);
  cerca(Math.abs(c.contorno.reduce((s, p, i, P) => s + p.x * P[(i + 1) % 4].y - P[(i + 1) % 4].x * p.y, 0)) / 2, 6, 1e-9, 'el contorno es el de 3 x 2');
  assert.equal(losaFondoCisterna(c.contorno, {espesor: 0.15}).cumple, false, 'e = 0.15 no aloja dos capas con sus recubrimientos (7.7.1)');
});
