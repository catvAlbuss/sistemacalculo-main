// Modelo de dimensionamiento de elementos (corrección de la sección sobre la regla) y resumen de
// pedidos sin resolver. Las pruebas con datos privados se saltan si no están los archivos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {aleatorio} from '../../resources/js/ingenieria/aprendizaje/modelos.js';
import {ENTRENADORES_REGRESION, predecirRegresion} from '../../resources/js/ingenieria/aprendizaje/modelosRegresion.js';
import {parsearRotuloViga, proponerSeccion, corregirMedida, rasgosVigasDePlanta, RASGOS_VIGA, RASGOS_COLUMNA} from '../../resources/js/ingenieria/aprendizaje/dimensionesElementos.js';
import {MODELO_DIMENSIONES} from '../../resources/js/ingenieria/aprendizaje/modeloDimensiones.js';
import {resumirPedidos, temaDe, leerPedidos} from '../../scripts/agente/resumir-pedidos.mjs';

test('rótulos del ingeniero → sección en metros', () => {
  assert.deepEqual(parsearRotuloViga('V(30x60cm)'), {tipo: 'viga', b: 0.3, h: 0.6});
  assert.deepEqual(parsearRotuloViga('V (30 X 70)'), {tipo: 'viga', b: 0.3, h: 0.7});
  assert.deepEqual(parsearRotuloViga('V(0.30x0.85)'), {tipo: 'viga', b: 0.3, h: 0.85});
  assert.deepEqual(parsearRotuloViga('VIGA (24X60cm)'), {tipo: 'viga', b: 0.24, h: 0.6});
  assert.deepEqual(parsearRotuloViga('V 101 (25 X 60)'), {tipo: 'viga', b: 0.25, h: 0.6});
  assert.deepEqual(parsearRotuloViga('VC 101 (0.40x0.70)'), {tipo: 'viga_cimentacion', b: 0.4, h: 0.7});
  assert.deepEqual(parsearRotuloViga('VC40x90cm'), {tipo: 'viga_cimentacion', b: 0.4, h: 0.9});
  assert.equal(parsearRotuloViga('VCH(20x20cm)').tipo, 'chata');
  assert.equal(parsearRotuloViga('LOSA ALIGERADA E=20CM'), null);
  assert.equal(parsearRotuloViga('VER DETALLE 30x60'), null);
});

test('corrección menor a 2.5 cm deja la regla; si no, medida comercial', () => {
  assert.equal(corregirMedida(0.43, 0.01), 0.43);
  assert.equal(corregirMedida(0.4, 0.11), 0.5);
  assert.equal(corregirMedida(0.4, 0.07), 0.45);
  assert.equal(corregirMedida(0.4, -0.5, 0.2, 1.2), 0.2);
});

const rnd = aleatorio(21);
const datos = (n, f) => Array.from({length: n}, () => { const x = [rnd() * 8, rnd() * 3, rnd()]; return {x, y: f(x)}; });
const mae = (modelo, lista) => lista.reduce((s, d) => s + Math.abs(predecirRegresion(modelo, d.x) - d.y), 0) / lista.length;

test('regresión: boosting y red profunda aprenden un escalón y una curva; el sesgo no', () => {
  // Δh = +0.10 si luz > 5 m y 3 pisos o más (escalón como los del despacho) + algo suave.
  const f = (x) => (x[0] > 5 && x[1] > 2 ? 0.1 : 0) + 0.02 * Math.sin(x[0]);
  const ent = datos(500, f), prueba = datos(200, f);
  const X = ent.map((d) => d.x), y = ent.map((d) => d.y), R = ['luz', 'pisos', 'ruido'];
  const sesgo = mae(ENTRENADORES_REGRESION.sesgo(X, y, R), prueba);
  const boost = mae(ENTRENADORES_REGRESION.boosting(X, y, R), prueba);
  const red = mae(ENTRENADORES_REGRESION.red2(X, y, R, {epocas: 150}), prueba);
  assert.ok(boost < 0.4 * sesgo, `boosting ${boost} vs sesgo ${sesgo}`);
  assert.ok(red < 0.6 * sesgo, `red ${red} vs sesgo ${sesgo}`);
});

test('regresión: misma semilla, mismo modelo; el JSON predice igual', () => {
  const ent = datos(200, (x) => 0.05 * x[1]);
  const X = ent.map((d) => d.x), y = ent.map((d) => d.y), R = ['a', 'b', 'c'];
  for (const tipo of ['boosting', 'red2']) {
    const a = ENTRENADORES_REGRESION[tipo](X, y, R, {epocas: 20, rondas: 20}), b = ENTRENADORES_REGRESION[tipo](X, y, R, {epocas: 20, rondas: 20});
    assert.deepEqual(a, b);
    const copia = JSON.parse(JSON.stringify(a));
    assert.ok(Math.abs(predecirRegresion(copia, {a: 3, b: 1, c: 0.5}) - predecirRegresion(a, [3, 1, 0.5])) < 1e-12);
  }
});

test('bosque de clases: elige la corrección discreta y se abstiene cuando duda', () => {
  // +0.10 si luz > 5; si no, 0. Un rasgo de puro ruido que no debe mover nada.
  const ent = datos(400, (x) => (x[0] > 5 ? 0.1 : 0)), R = ['luz', 'pisos', 'ruido'];
  const m = ENTRENADORES_REGRESION.bosqueClases(ent.map((d) => d.x), ent.map((d) => d.y), R);
  assert.deepEqual(m.valores, [0, 0.1]);
  assert.equal(predecirRegresion(m, [7, 1, 0.5]), 0.1);
  assert.equal(predecirRegresion(m, [2, 1, 0.5]), 0);
  // Con umbral 1 (unanimidad imposible en la frontera) se abstiene: corrección 0.
  assert.equal(predecirRegresion({...m, umbral: 1.01}, [7, 1, 0.5]), 0);
});

test('un rasgo constante no rompe la red al pasar por JSON (antes daba NaN)', () => {
  // 0.4 repetido: su desviación sale ~1e-17 y, redondeada en el JSON, 0 → división por cero.
  const ent = datos(120, (x) => 0.05 * (x[0] > 4 ? 1 : 0)).map((d) => ({...d, x: [d.x[0], 0.4, d.x[2]]}));
  const m = JSON.parse(JSON.stringify(ENTRENADORES_REGRESION.red2(ent.map((d) => d.x), ent.map((d) => d.y), ['luz', 'sec', 'r'], {epocas: 10})));
  assert.ok(Number.isFinite(predecirRegresion(m, [6, 0.5, 0.2])));
  assert.equal(corregirMedida(0.3, NaN), 0.3);
});

test('sin datos, la red y el boosting empiezan en la regla (corrección 0)', () => {
  const X = [[1, 2, 3], [2, 3, 4]], y = [0, 0];
  assert.equal(predecirRegresion(ENTRENADORES_REGRESION.red2(X, y, ['a', 'b', 'c'], {epocas: 1}), [5, 5, 5]), 0);
  assert.equal(predecirRegresion(ENTRENADORES_REGRESION.boosting(X, y, ['a', 'b', 'c']), [5, 5, 5]), 0);
});

test('inferencia: desactivado → la regla tal cual; activo → regla + corrección comercial', () => {
  const regla = {b: 0.25, h: 0.5};
  assert.deepEqual(proponerSeccion(null, {}, regla), {b: 0.25, h: 0.5, fuente: 'regla', regla});
  assert.equal(proponerSeccion({activo: false, h: {tipo: 'sesgo', rasgos: [], v: 0.2}}, {}, regla).fuente, 'regla');
  const activo = {activo: true, h: {tipo: 'sesgo', rasgos: [], v: 0.12}, b: {tipo: 'sesgo', rasgos: [], v: 0.05}, rangos: {b: [0.2, 0.6], h: [0.2, 1.2]}};
  const p = proponerSeccion(activo, {}, regla);
  assert.equal(p.fuente, 'modelo');
  assert.deepEqual([p.b, p.h], [0.3, 0.6]);
  // Solo el ancho: el peralte queda de la regla.
  const soloB = proponerSeccion({...activo, lados: ['b']}, {}, regla);
  assert.deepEqual([soloB.b, soloB.h], [0.3, 0.5]);
});

test('el paquete generado: por tipo, con validación; activo solo si lo dice su validación', () => {
  for (const tipo of ['viga', 'columna']) {
    const m = MODELO_DIMENSIONES?.[tipo];
    if (!m) continue; // aún no entrenado
    assert.equal(typeof m.activo, 'boolean');
    assert.ok(m.validacion?.proyectoNoVisto?.regla, `${tipo}: sin validación contra la regla`);
    assert.ok(m.lados.length && m.lados.every((k) => m[k]?.rasgos));
    for (const k of m.lados) assert.deepEqual(m[k].rasgos, tipo === 'viga' ? RASGOS_VIGA : RASGOS_COLUMNA);
    // Sin textos ni nombres en el paquete: solo números y nombres de rasgos.
    assert.doesNotMatch(JSON.stringify(m), /vinchos|ilo\b|modulo-|eucalipto/i);
  }
});

test('rasgos de vigas: tramos de una grilla 2x3 con su regla y sin coordenadas', () => {
  const col = (x, y, ex, ey) => ({x, y, b: 0.3, h: 0.3, area: 0.09, forma: 'rectangular', eje: `${ex}/${ey}`, nodo: {x, y}, contorno: [{x: x - 0.15, y: y - 0.15}, {x: x + 0.15, y: y - 0.15}, {x: x + 0.15, y: y + 0.15}, {x: x - 0.15, y: y + 0.15}]});
  const columnas = [], ejes = [];
  [0, 6].forEach((x, i) => { ejes.push({nombre: `${i + 1}`, p: {x, y: -1}, q: {x, y: 9}}); });
  [0, 4, 8].forEach((y, j) => { ejes.push({nombre: 'ABC'[j], p: {x: -1, y}, q: {x: 7, y}}); });
  [0, 6].forEach((x, i) => [0, 4, 8].forEach((y, j) => columnas.push(col(x, y, `${i + 1}`, 'ABC'[j]))));
  const tramos = rasgosVigasDePlanta({lectura: {ejes, columnas}, pisos: 2, secundaria: 0.4});
  assert.equal(tramos.length, 7);
  for (const {rasgos, regla} of tramos) {
    assert.deepEqual(Object.keys(rasgos).sort(), [...RASGOS_VIGA].sort());
    assert.ok(regla.b >= 0.25 && regla.h >= 0.4);
  }
  // Las viguetas salvan la luz corta (4 m, en y): cargan las vigas de 6 m (en x).
  const largas = tramos.filter((t) => t.rasgos.luz === 6);
  assert.ok(largas.every((t) => t.rasgos.cargaLosa === 1));
});

test('pedidos sin resolver: agrupa por tema con conteos y ejemplos (archivo sintético)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pedidos-'));
  const ruta = join(dir, 'pedidos.jsonl');
  const p = (texto, herramientas = [], errores = []) => JSON.stringify({pedido_id: 'x', fecha: '2026-12-07', texto, herramientas, errores});
  writeFileSync(ruta, [
    p('Pon las cotas entre ejes'), p('acota los vanos', ['plano_estructuras']), p('Pon las COTAS entre ejes'),
    p('dibuja el despiece de la viga con bastones de 5/8', [], ['No sé despiezar']), p('agrega el corte 1-1 de la zapata'),
    p('dibuja la escalera'), p('cambia el título de la lámina'), p('hazme un café'), 'no es json', '',
  ].join('\n'));
  const pedidos = leerPedidos(ruta);
  assert.equal(pedidos.length, 8);
  const r = resumirPedidos(pedidos, {ejemplos: 2});
  assert.equal(r[0].tema, 'cotas');
  assert.equal(r[0].n, 3);
  assert.equal(r[0].ejemplos.length, 2); // los repetidos no se cuentan dos veces como ejemplo
  assert.deepEqual(r[0].herramientas, [{nombre: 'plano_estructuras', n: 1}]);
  assert.equal(r.reduce((s, g) => s + g.n, 0), 8);
  assert.equal(temaDe('corte 1-1 de la zapata'), 'cortes y detalles');
  assert.equal(temaDe('despiece de la viga'), 'despiece y acero');
  assert.equal(temaDe('dibuja la escalera'), 'escaleras');
  assert.equal(temaDe('hazme un café'), 'otros');
});

// Con los planos privados: el conjunto de datos tiene vigas de al menos dos proyectos y nada que
// identifique al cliente (solo rasgos numéricos).
const RUTA_DATOS = 'storage/app/private/entrenamiento/modelos/elementos.json';
test('conjunto de datos privado: vigas de ≥ 2 proyectos y solo rasgos numéricos', {skip: !existsSync(RUTA_DATOS) && 'sin datos privados'}, () => {
  const {muestras} = JSON.parse(readFileSync(RUTA_DATOS, 'utf8'));
  const vigas = muestras.filter((m) => m.tipo === 'viga');
  assert.ok(new Set(vigas.map((m) => m.proyecto)).size >= 2);
  for (const m of muestras.slice(0, 300)) for (const v of Object.values(m.rasgos)) assert.equal(typeof v, 'number');
});
