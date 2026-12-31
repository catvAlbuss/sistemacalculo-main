// Puertas y muros del cimiento corrido, con geometría sintética: qué tramo es puerta, cuál es muro y dónde pasa el cimiento.
import test from 'node:test';
import assert from 'node:assert/strict';
import {murosDelEdificio, umbralesDeCuadro, largosDeCimiento, huecosDeFachada, planoCimientoCorrido, sobrecimientoSobreLosa} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

const caja = (x0, y0, x1, y1) => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
const columna = (x0, y0, x1, y1) => ({x: (x0 + x1) / 2, y: (y0 + y1) / 2, b: x1 - x0, h: y1 - y0, contorno: caja(x0, y0, x1, y1), eje: '', tipo: 'C1'});
const linea = (x0, y0, x1, y1, capa = 'A-WALL', bloque = '') => ({tipo: 'linea', capa, bloque, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const poli = (puntos, capa = 'A-WALL', cerrada = true) => ({tipo: 'poli', capa, bloque: '', cerrada, puntos});
const texto = (t, x, y, alto = 0.1) => ({tipo: 'texto', capa: 'TEXTOS', texto: t, centro: {x, y}, alto});
const cuadro = (codigo, ancho, x, y) => [texto(codigo, x, y), texto('--', x + 0.45, y), texto(ancho, x, y - 0.17)];
const tramo = (x0, y0, x1, y1, espesor = 0.15, mas = {}) => { const l = Math.hypot(x1 - x0, y1 - y0); return {a: {x: x0, y: y0}, b: {x: x1, y: y1}, d: {x: (x1 - x0) / l, y: (y1 - y0) / l}, largo: l, espesor, ...mas}; };
const cerca = (v, esperado, t = 0.06) => assert.ok(Math.abs(v - esperado) <= t, `${v} y no ${esperado}`);

test('un machón con su columneta dentro no es el umbral de la puerta de al lado', () => {
  const machon = tramo(0, 0, 0.86, 0), vanos = [{codigo: 'P-3', x: 0.3, y: 0.4, ancho: 0.9}], hojas = [{x: 0, y: 0}, {x: 0.86, y: 0.1}];
  const columneta = {x: 0.2, y: 0, b: 0.25, h: 0.13, contorno: caja(0.075, -0.065, 0.325, 0.065)};
  assert.equal(umbralesDeCuadro(vanos, [machon], hojas).size, 1);
  assert.equal(umbralesDeCuadro(vanos, [machon], hojas, [columneta]).size, 0);
  // La que queda fuera (la jamba) no lo impide, y la ventana de piso a techo sí puede pasar por delante de una.
  assert.equal(umbralesDeCuadro(vanos, [machon], hojas, [{...columneta, x: -0.13}]).size, 1);
  assert.equal(umbralesDeCuadro([{...vanos[0], codigo: 'V-32'}], [machon], [], [columneta]).size, 1);
});

test('una planta sin puertas mide 1 de sobrecimiento, no «sin dato»', () => {
  const t = [tramo(0, 0, 4, 0, 0.15, {exterior: true})];
  assert.equal(largosDeCimiento({tramos: t, abiertos: t}).fraccionSobrecimiento, 1);
  assert.equal(largosDeCimiento({tramos: [], abiertos: []}).fraccionSobrecimiento, null);
});

test('hueco de fachada: solo entre columnas vecinas, sin muro encima y de hasta 2.50 m', () => {
  const columnas = [columna(0, 0, 1, 0.3), columna(2.2, 0, 3, 0.3), columna(0, 5, 0.3, 6), columna(2.7, 5, 3, 6)], huella = [{x: 0, y: 0}, {x: 3, y: 0}, {x: 3, y: 6}, {x: 0, y: 6}];
  const h = huecosDeFachada({columnas, huella});
  assert.equal(h.length, 2); // abajo 1.20 y arriba 2.40; los lados largos (4.70) son un paño abierto
  cerca(h[0].largo, 1.2); cerca(h[0].a.y, 0.15);
  assert.equal(huecosDeFachada({columnas, huella, tramos: [tramo(1, 0.15, 2.2, 0.15)]}).length, 1);
});

// Caja de escalera: dos muros largos, abajo una puerta entre placas y arriba el hueco que se pida.
const escalera = (arriba = [], abajo = cuadro('P-17', '1.20', 1.4, -0.3)) => ({
  lectura: {columnas: [columna(0, 0, 1, 0.3), columna(2.2, 0, 3, 0.3), columna(0, 5.7, 1.1, 6), columna(1.95, 5.7, 3, 6)], ejes: [], columnetas: []}, k: 1,
  items: [linea(0, 0.3, 0, 5.7), linea(0.15, 0.3, 0.15, 5.7), linea(2.85, 0.3, 2.85, 5.7), linea(3, 0.3, 3, 5.7), ...abajo, ...arriba],
});
const largo = (r) => r.modelo.tramos.reduce((s, t) => s + t.cimiento, 0);

test('suelo blando: el cimiento cruza la puerta que está entre dos placas; el lado abierto no lleva nada', () => {
  const solo = largo(planoCimientoCorrido(escalera([], []), {suelo: 'S3'}));
  const r = planoCimientoCorrido(escalera(), {suelo: 'S3'});
  cerca(largo(r) - solo, 1.2);
  cerca(r.modelo.fraccionSobrecimiento * largo(r), solo, 0.15); // bajo la puerta no hay sobrecimiento
  cerca(largo(planoCimientoCorrido(escalera(), {suelo: 'S1'})), solo); // en suelo firme se corta en la puerta
});

test('un bloque macizo que llena el hueco entre dos placas es muro, con su espesor como supuesto visible', () => {
  const antes = planoCimientoCorrido(escalera([], []), {suelo: 'S3'}), r = planoCimientoCorrido(escalera([poli(caja(1.1, 5.6, 1.95, 6))], []), {suelo: 'S3'});
  cerca(largo(r) - largo(antes), 0.85);
  assert.equal(r.modelo.fraccionSobrecimiento, 1);
  assert.ok(r.avisos.some((a) => /bloque macizo de 0\.85 m.*supuesto/.test(a)));
});

test('muro corto en la capa de pisos entre una columna y el poste de la puerta: es muro', () => {
  const columnas = [columna(0, 0, 0.15, 0.15), columna(0, 2.25, 0.15, 2.4), columna(4, 0, 4.15, 0.15), columna(4, 2.25, 4.15, 2.4)];
  const base = [linea(0.15, 0, 4, 0), linea(0.15, 0.15, 4, 0.15), linea(0.15, 2.25, 4, 2.25), linea(0.15, 2.4, 4, 2.4)];
  const cara = [linea(0, 0.97, 0, 2.25, '01_pisos'), linea(0.15, 0.97, 0.15, 2.25, '01_pisos')], poste = poli(caja(0, 0.97, 0.15, 1.12), 'POSTES');
  const deLado = (items) => murosDelEdificio({columnas, items, cerrarPuertas: false}).tramos.filter((t) => Math.abs(t.d.y) > 0.99 && t.a.x < 1);
  const [t] = deLado([...base, ...cara, poste]);
  cerca(t.largo, 1.28);
  assert.equal(deLado([...base, ...cara]).length, 0); // sin el poste son dos juntas de piso
});

test('el parapeto que sigue en la recta del de la rampa tampoco lleva cimiento', () => {
  const columnas = [columna(0, 0, 0.3, 0.3), columna(7.7, 0, 8, 0.3), columna(0, 7.7, 0.3, 8), columna(7.7, 7.7, 8, 8)];
  const brunas = Array.from({length: 26}, (_, i) => linea(2, 1.33 + i * 0.1, 4, 1.33 + i * 0.1)); // la rampa, sobre el parapeto
  // x0: dónde empieza el paño que sigue al parapeto. Con 0.9 su centro queda a 0.57 m del rayado; con 0.31, a más de 0.8.
  const seguido = (x0) => murosDelEdificio({columnas, items: [...brunas, ...[1.1, 1.23].flatMap((y) => [linea(x0, y, 1.96, y), linea(2, y, 4.2, y)])]}).tramos.filter((t) => Math.abs(t.a.y - 1.165) < 0.03);
  const de = (ts, lado) => ts.filter((t) => Math.sign((t.a.x + t.b.x) / 2 - 1.98) === lado).map((t) => Boolean(t.deRampa));
  assert.deepEqual([de(seguido(0.9), -1), de(seguido(0.9), 1)], [[true], [true]]);
  assert.deepEqual(de(seguido(0.31), -1), [false]); // el muro que se aleja de la rampa sigue siendo muro
});

test('cuarto sobre la cisterna: sobrecimiento sin cimiento corrido, descontando columnas y la puerta del cuadro', () => {
  const columnas = [columna(0, 0, 0.7, 0.3), columna(2.3, 0, 3, 0.3)];
  const filas = sobrecimientoSobreLosa({columnas, tramos: [tramo(0.3, 0.1, 2.7, 0.1), tramo(0.1, 0.3, 0.1, 4), tramo(1, 2, 1.8, 2, 0.1)], vanos: [{codigo: 'P-24', x: 1.5, y: 0.5, ancho: 1.2}]});
  assert.deepEqual(filas.map((f) => f.largo).map((l) => Math.round(l * 10) / 10), [0.4, 3.7]); // la tapa de 0.10 no es muro
  const modelo = {niveles: 1, techo: 3, columnas: [], vigas: [], cimentacion: {tipo: 'platea', huella: [], area: 12, hz: 0.7, df: 1.5}, losa: {}, cimientoCorrido: {ancho: 0.4, alto: 0.8, tramos: [], sobreLosa: filas}};
  const p = metradoEstructuras(modelo).partidas, sc = p.find((q) => /^CONCRETO EN SOBRECIMIENTO/.test(q.descripcion));
  cerca(sc.filas.reduce((s, f) => s + f.largo, 0), 4.1, 0.1);
  assert.ok(!p.some((q) => /^CONCRETO EN CIMIENTO CORRIDO/.test(q.descripcion)));
});

test('la solera se metra como la dibuja el pórtico; la de muros sin pórtico queda por confirmar, sin sumar', async () => {
  const {metradoEstructuras} = await import('../../resources/js/ingenieria/metrado/metrado.js');
  const tramo = (eje, largo) => ({eje, largo, cimiento: largo, espesor: 0.15, conPuerta: false, exterior: false});
  const m = {proyecto: 'X', niveles: 2, entrepisos: [3], techo: 6, losaTecho: true, cimentacion: {tipo: 'platea', hz: 0.5, df: 1.5, ancho: 6, largo: 8}, cimientoCorrido: {tramos: [tramo('1', 5), tramo(null, 4)]},
    columnas: [], refuerzoColumnas: [], columnetas: [], dinteles: [], vigas: [], losa: null, plantas: [], vsa: [{eje: '1', nombre: 'muro', nivel: 1, largo: 4.6}, {eje: '1', nombre: 'muro', nivel: 2, largo: 4.6}]};
  const met = metradoEstructuras(m), p = met.partidas.find((q) => q.item === '02.03.09.01');
  assert.ok(Math.abs(p.total - 2 * 4.6 * 0.13 * 0.2) < 1e-3, `${p.total}`);
  const aparte = p.filas.find((f) => /POR CONFIRMAR/.test(f.descripcion));
  assert.ok(aparte && aparte.parcial === 0 && aparte.largo > 7, 'los 4 m de cada piso se ven y no se suman');
  assert.ok(met.notas.some((n) => /solera/i.test(n) && /confirmar/.test(n)));
});
