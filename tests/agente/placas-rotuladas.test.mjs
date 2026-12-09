// Placas y columnas que el ingeniero rotula fuera de los cruces de ejes (núcleo en U de una escalera,
// placa en L de esquina más larga que una columna, columna junto a la cisterna) y su armado en el
// cuadro: núcleos de 5/8" en extremos y encuentros, alma de 1/2" en dos capas (E.060 21.9.4.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {columnasEnVista, tiposDeColumna} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {armadoDePlaca, tramosDePlaca, cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';

const P = (pts, extra = {}) => ({tipo: 'poli', capa: '0', puntos: pts.map(([x, y]) => ({x, y})), cerrada: false, ...extra});
const T = (texto, x, y) => ({tipo: 'texto', capa: 'TEXTO', texto, centro: {x, y}, alto: 0.15});
const nodo = (x, y, ejes) => ({x, y, ejes});
// Ejes A (x=0), B (x=6) y 1 (y=0), 2 (y=6); vista de 12 x 10 m.
const vista = {caja: {x0: -2, y0: -2, x1: 10, y1: 8}, intersecciones: [nodo(0, 0, ['A', '1']), nodo(6, 0, ['B', '1']), nodo(0, 6, ['A', '2']), nodo(6, 6, ['B', '2'])]};
const columna = (x, y) => P([[x - 0.2, y - 0.3], [x + 0.2, y - 0.3], [x + 0.2, y + 0.3], [x - 0.2, y + 0.3]], {cerrada: true});

test('el rótulo del ingeniero suma la U fuera de los cruces, la L con 0.3 mm de luz y la columna chica', () => {
  const items = [
    columna(0, 0), columna(6, 0), columna(0, 6),
    // U de 2.45 x 3.31 de 0.30 (abierta, la luz es su lado de 0.30): lejos de los cruces.
    P([[2, 3.5], [2, 1], [4.45, 1], [4.45, 4.31], [4.15, 4.31], [4.15, 1.3], [2.3, 1.3], [2.3, 3.5]]), T('PL 1', 3, 1.15),
    // L de 2.50 x 3.30 en el cruce B/2 (vacío), cerrada «a mano» con 0.3 mm de diferencia.
    P([[3.7, 6.15], [6.2, 6.15], [6.2, 2.85], [5.9, 2.85], [5.9, 5.85], [3.7, 5.85], [3.7003, 6.15]]), T('PL2', 4.5, 6),
    // Columna de 0.30 x 0.30 junto a la cisterna, fuera de los cruces.
    P([[1, 4], [1.3, 4], [1.3, 4.3], [1, 4.3]], {cerrada: true}), T('C3', 1.15, 4.15),
    // Una puerta «P1» no es una placa.
    P([[7, 1], [7.9, 1], [7.9, 1.05], [7, 1.05]], {cerrada: true}), T('P1', 7.4, 1.02),
  ];
  const cols = columnasEnVista(items, vista);
  tiposDeColumna(cols);
  const u = cols.find((c) => c.rotulo === 'PL1'), l = cols.find((c) => c.rotulo === 'PL2'), c3 = cols.find((c) => c.rotulo === 'C3');
  assert.equal(u?.forma, 'U');
  assert.equal(u.clase, 'placa');
  assert.equal(u.fueraDeCruce, true);
  assert.ok(Math.abs(u.espesor - 0.3) < 0.011, `espesor ${u.espesor}`);
  assert.equal(l?.forma, 'L');
  assert.equal(l.eje, '2/B');
  assert.equal(l.clase, 'placa');
  assert.equal(c3?.clase, 'columna');
  assert.equal(cols.length, 6, 'tres columnas en sus cruces + U + L + C3, y la puerta no');
  // El tipo lleva el nombre del ingeniero (PL1 = la U, como en su cuadro), no la numeración del agente;
  // las columnas sin rótulo se numeran saltando los nombres ya usados (C3 es del ingeniero).
  assert.equal(u.tipo, 'PL1');
  assert.equal(l.tipo, 'PL2');
  assert.equal(c3.tipo, 'C3');
  const otras = cols.filter((c) => !c.rotulo).map((c) => c.tipo);
  assert.ok(otras.length && !otras.includes('C3') && !otras.some((t) => /^PL/.test(t)), `sin rótulo: ${otras}`);
});

test('un rótulo junto a una columna ya leída no inventa otra', () => {
  const items = [columna(0, 0), P([[0.5, -0.2], [0.8, -0.2], [0.8, 0.1], [0.5, 0.1]], {cerrada: true}), T('C1', 0.35, 0.1)];
  assert.equal(columnasEnVista(items, vista).length, 1);
});

test('armado de placa: núcleos en extremos y encuentros, alma en dos capas a 0.15 m', () => {
  const contorno = [[0, 0], [2.45, 0], [2.45, 3.31], [2.15, 3.31], [2.15, 0.3], [0.3, 0.3], [0.3, 2.46], [0, 2.46]].map(([x, y]) => ({x, y}));
  assert.equal(tramosDePlaca(contorno, 0.3).length, 3, 'una U tiene tres tramos');
  const a = armadoDePlaca({contorno, espesor: 0.3, b: 2.45, h: 3.31}, {recubrimiento: 0.04, estribo: '3/8"'});
  assert.equal(a.nucleos.length, 6, 'dos extremos libres + dos encuentros (un estribo por tramo en cada uno)');
  assert.equal(a.almas.length, 3);
  // Dos capas: en cada alma las varillas van en dos líneas paralelas, a no más de 0.15 m.
  for (const [i, A] of a.almas.entries()) {
    const g = a.porAlma[i], lineas = new Set(g.map((p) => (A.enX ? p.y : p.x).toFixed(3)));
    assert.equal(lineas.size, 2);
    const v = [...new Set(g.map((p) => (A.enX ? p.x : p.y)))].sort((p, q) => p - q);
    assert.ok(v.every((x, j) => j === 0 || x - v[j - 1] <= 0.15 + 1e-6));
  }
  const r = cuadroColumnas([{tipo: 'PL1', ...{b: 2.45, h: 3.31, x: 1.2, y: 1.6, area: 2.29, forma: 'U', clase: 'placa', espesor: 0.3}, contorno}]);
  assert.match(r.filas[0].refuerzo, /^\d+Ø5\/8"\+\d+Ø1\/2"$/);
  assert.equal(r.filas[0].dimensiones, '3.31x2.45x0.30m');
  // Una llamada por grupo (no un abanico a cada varilla): pocas líneas de llamada.
  const llamadas = r.contenido.primitivas.filter((p) => p.type === 'line' && p.layer === 'E-COTAS');
  assert.ok(llamadas.length < 40, `${llamadas.length} líneas de cota y llamada`);
});
