// Ningún texto tachado por una línea (cajasTexto.js → destacharTextos y planearSeparacion): se corre a un
// sitio libre cercano, o se interrumpe la línea bajo él; nunca se borra, se achica ni cambia de lado una línea.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {destacharTextos, planearSeparacion, cajaTexto} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {cajaComoVisor, segmentoCruzaCaja} from '../../resources/js/ingenieria/laminas/colocarTextos.js';
import {textosTachados} from '../../scripts/agente/calificar-laminas.mjs';
import {readFileSync} from 'node:fs';
import {L, line, pline, rect, text, hatch, cota} from '../../resources/js/ingenieria/cad/primitives.js';

const textoDe = (r, v) => r.primitivas.find((p) => p.type === 'text' && p.value === v);
const tramos = (r) => r.primitivas.flatMap((p) => (p.type === 'line' ? [[p.a, p.b]] : p.type === 'pline' ? [...p.points.slice(1).map((b, i) => [p.points[i], b]), ...(p.closed ? [[p.points.at(-1), p.points[0]]] : [])] : []));
// La franja media de las letras, sin la holgura de la caja: lo mismo que mira la calificación de láminas.
const tachado = (r, v) => {
  const c = cajaComoVisor(textoDe(r, v)), w = c.x1 - c.x0, h = c.y1 - c.y0;
  const m = c.girado ? {x0: c.x0 + 0.35 * w, x1: c.x1 - 0.35 * w, y0: c.y0 + 0.12 * h, y1: c.y1 - 0.12 * h} : {x0: c.x0 + 0.1 * w, x1: c.x1 - 0.1 * w, y0: c.y0 + 0.25 * h, y1: c.y1 - 0.25 * h};
  return tramos(r).some((s) => segmentoCruzaCaja(s, m));
};
const largo = (r, capa) => r.primitivas.filter((p) => p.layer === capa).flatMap((p) => tramos({primitivas: [p]})).reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);

test('«Cimiento corrido» sobre su borde se corre lo justo, sin tocar la línea ni la letra', () => {
  const dada = [line('0', [0, 0], [6, 0]), line('0', [0, 0.6], [6, 0.6]), text('Texto', [3, 0.02], 'Cimiento corrido', 0.07)];
  const copia = structuredClone(dada), r = destacharTextos(dada), t = textoDe(r, 'Cimiento corrido');
  assert.equal(r.tachados, 1);
  assert.equal(r.movidos, 1);
  assert.equal(tachado(r, 'Cimiento corrido'), false);
  assert.equal(t.h, 0.07);
  assert.ok(Math.hypot(t.at[0] - 3, t.at[1] - 0.02) < 2.5 * 0.07);
  assert.equal(largo(r, '0'), 12, 'los bordes siguen enteros');
  assert.deepEqual(dada, copia, 'no toca las primitivas dadas');
});

test('un código entre estribos los interrumpe: siguen a la vista a los dos lados y conservan su estilo', () => {
  const estribos = Array.from({length: 30}, (_, i) => ({...line('Estribo', [0, i * 0.08], [1, i * 0.08]), color: 3}));
  const r = destacharTextos([pline('Columna', [[0, -1], [0, 4]]), pline('Columna', [[1, -1], [1, 4]]), ...estribos, text('Id', [0.5, 1.2], 'C1', 0.2, 90)]);
  assert.equal(r.interrumpidas, 1);
  assert.equal(tachado(r, 'C1'), false);
  assert.deepEqual(textoDe(r, 'C1').at, [0.5, 1.2], 'el código queda centrado en su columna');
  const trozos = r.primitivas.filter((p) => p.layer === 'Estribo');
  assert.ok(trozos.length > 30 && trozos.every((p) => p.color === 3 && p.type === 'line'));
  for (let i = 0; i < 30; i++) assert.ok(trozos.some((p) => Math.abs(p.a[1] - i * 0.08) < 1e-6), 'ningún estribo desaparece');
});

test('contornos y barras longitudinales no se interrumpen: se mueve el texto o se pone directriz', () => {
  // Rodeado de contornos de columna y de una barra larga, sin serie a la que pertenezcan.
  const dada = [rect('COLUMNAS Y PLACAS', 0, 0, 0.4, 3), line('E-ACERO-LONG', [0.1, 0], [0.1, 3]), line('E-ACERO-LONG', [0.3, 0], [0.3, 3]), text('Id', [0.2, 1.5], 'PL1', 0.2)];
  const r = destacharTextos(dada);
  assert.equal(tachado(r, 'PL1'), false);
  assert.equal(r.interrumpidas, 0);
  assert.deepEqual(r.primitivas.filter((p) => ['COLUMNAS Y PLACAS', 'E-ACERO-LONG'].includes(p.layer)), dada.slice(0, 3));
});

test('un rótulo no se acerca al elemento de otro de su clase', () => {
  const r = destacharTextos([line('A', [-1, 0], [1, 0]), line('A', [-1, 0.3], [1, 0.3]), text('Id', [0, 0.02], 'pa', 0.1), text('Id', [0.35, 0.15], 'pa', 0.1)]);
  const p = r.primitivas.filter((q) => q.type === 'text')[0];
  assert.ok(Math.hypot(p.at[0], p.at[1] - 0.02) < Math.hypot(p.at[0] - 0.35, p.at[1] - 0.15));
});

test('repetirlo no degrada la lámina: la segunda pasada no cambia nada', () => {
  const estribos = Array.from({length: 30}, (_, i) => line('Estribo', [0, i * 0.08], [1, i * 0.08]));
  const una = destacharTextos([...estribos, line('B', [-3, 5], [3, 5]), text('Id', [0.5, 1.2], 'C1', 0.2, 90), text('Id', [0, 5.02], 'V-101', 0.1)]), otra = destacharTextos(una.primitivas);
  assert.equal(otra.tachados, 0);
  assert.deepEqual(otra.primitivas, una.primitivas);
});

test('el flujo que genera las láminas llama a la función antes de dibujar', () => {
  // Quedó escrita y probada pero sin conectar: las láminas salían con los mismos 3 154 textos tachados.
  const s = readFileSync(new URL('../../resources/js/ingenieria/agente/skills/estructuraPlano.js', import.meta.url), 'utf8');
  assert.match(s, /import \{[^}]*destacharTextos[^}]*\} from "\.\.\/\.\.\/laminas\/cajasTexto\.js"/);
  const llama = s.indexOf('r.primitivas = destacharTextos(r.primitivas).primitivas;'), dibuja = s.indexOf('ctx.draw(r.primitivas, `Agente: láminas');
  assert.ok(llama > 0 && llama < dibuja && dibuja - llama < 200, 'va justo antes de ctx.draw');
  assert.doesNotMatch(s, /planearSeparacion\(textosAgente\(\)\)/, 'el separador recibe también las líneas');
});

test('una cota va sobre su línea: no se toca; si la extensión de otra cadena atraviesa su número, se corta esa', () => {
  const sola = cota('Cotas', [0, 0], [3, 0], 0.5, 0.1), igual = destacharTextos(sola);
  assert.equal(igual.tachados, 0);
  assert.deepEqual(igual.primitivas, sola);
  const r = destacharTextos([...sola, ...cota('Cotas', [1.5, 0], [4.5, 0], 1, 0.1, 'B')]);
  assert.equal(tachado(r, '3.00'), false);
  const m = sola.find((p) => p.type === 'text').at, n = textoDe(r, '3.00').at;
  assert.ok(Math.hypot(m[0] - n[0], m[1] - n[1]) <= 0.2, 'el número no se va de su tramo');
  assert.equal(r.primitivas.filter((p) => p.layer === 'Cotas' && p.type === 'line').length, 11, 'diez líneas de cota y solo la extensión, en dos trozos');
});

test('no salta a otro ambiente ni se sale de su casilla, y un cuadro no se corta', () => {
  // Pared a 0.12 del texto: al otro lado hay sitio de sobra, pero sería otro paño.
  const r = destacharTextos([line('A', [0, 0], [6, 0]), line('B', [0, 0.35], [6, 0.35]), text('Texto', [3, 0.05], 'pa', 0.1)]);
  assert.ok(textoDe(r, 'pa').at[1] < 0.35);
  const lleno = [rect('Cuadros', 0, 0, 0.5, 0.12), text('Texto', [0.5, 0.06], '1Ø5/8"', 0.1)], q = destacharTextos(lleno);
  assert.deepEqual(q.primitivas.filter((p) => p.layer === 'Cuadros'), [lleno[0]]);
  assert.equal(q.primitivas.filter((p) => p.type === 'text').length, 1);
});

test('no crea encimados ni mete un texto en un relleno sólido o en un achurado', () => {
  const r = destacharTextos([line('A', [0, 0], [6, 0]), text('Texto', [3, 0.02], 'C1', 0.1), text('Texto', [3, 0.2], 'PL1', 0.1),
    hatch('S', [[2, -1], [4, -1], [4, -0.03], [2, -0.03]], {solido: true})]);
  const a = cajaComoVisor(textoDe(r, 'C1')), b = cajaComoVisor(textoDe(r, 'PL1'));
  assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
  assert.ok(a.y0 > -0.05 || a.x1 < 2.05 || a.x0 > 3.95);
});

test('una lámina sin tachados sale igual, y una grande no tarda', () => {
  const limpia = [line('A', [0, 0], [6, 0]), text('Texto', [3, 0.5], 'C1', 0.1)];
  assert.deepEqual(destacharTextos(limpia).primitivas, limpia);
  assert.deepEqual(destacharTextos([]).primitivas, []);
  const grande = [];
  for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) grande.push(line('A', [i, j], [i + 0.9, j]), line('A', [i, j], [i, j + 0.9]), ...(i % 5 || j % 5 ? [] : [text('Texto', [i + 0.4, j + 0.02], `C${i}`, 0.1)]));
  const t0 = performance.now(), r = destacharTextos(grande);
  assert.equal(r.quedan, 0);
  assert.ok(performance.now() - t0 < 5000);
});

test('planearSeparacion: con las líneas del dibujo en la lista, el rótulo tachado se corre; sin ellas, como siempre', () => {
  const linea = {dxfTypeName: 'LINE', layer: '0', startPoint: {x: -5, y: 0.02}, endPoint: {x: 5, y: 0.02}};
  const rotulo = {dxfTypeName: 'MTEXT', layer: 'Texto', contents: 'C1', height: 0.2, width: 0, rotation: 0, attachmentPoint: 5, location: {x: 0, y: 0}, objectId: 1};
  assert.equal(planearSeparacion([rotulo]).moves.length, 0);
  const {moves} = planearSeparacion([linea, rotulo]);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].entidad, rotulo);
  const c = cajaTexto({...rotulo, location: {x: moves[0].dx, y: moves[0].dy}});
  assert.ok(c.y0 > 0.02 - 0.01 || c.y1 < 0.02 + 0.01, 'a lo más un roce');
});

test('una nota larga que no cabe en un renglón se parte por el punto medio, entera y con su misma letra', () => {
  const lados = [pline('Columna', [[0, -3], [0, 3]]), pline('Columna', [[1.7, -3], [1.7, 3]])], r = destacharTextos([...lados, text('Id', [0.85, 0], 'V-101 (0.30x0.60) · LOSA E=25CM', 0.12)]);
  const t = r.primitivas.find((p) => p.type === 'text');
  assert.equal(t.value, 'V-101 (0.30x0.60)\\PLOSA E=25CM');
  assert.equal(t.h, 0.12);
  assert.equal(r.quedan, 0);
  assert.deepEqual(r.primitivas.filter((p) => p.type === 'pline'), lados, 'los contornos no se tocan');
});

test('un código que cae sobre la trama abre el achurado a su alrededor y no pierde área de más', () => {
  const muro = {type: 'hatch', layer: 'Muro', points: [[0.05, -2], [3, -2], [3, 2], [0.05, 2]], patron: 'AR-BRSTD', escala: 0.02, angulo: 0, solido: false};
  const r = destacharTextos([pline('Columna', [[0, -3], [0, 3]]), pline('Columna', [[-0.1, -3], [-0.1, 3]]), muro, text('Id', [0.02, 0], 'VCUMBRERA', 0.12)]);
  const area = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const total = r.primitivas.filter((p) => p.type === 'hatch').reduce((s, p) => s + area(p.points), 0);
  assert.equal(r.quedan, 0);
  assert.ok(total > area(muro.points) - 0.35 && total <= area(muro.points) + 1e-6, `área ${total}`);
});

test('cuadro de columnas: ninguna llamada ni cota pisa el borde de su celda, de la sección más chica a la más grande', () => {
  const rect = (tipo, b, h, x) => ({tipo, clase: 'columna', forma: 'rectangular', x, y: 0, b, h, area: b * h, contorno: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({x: x + (i * b) / 2, y: (j * h) / 2}))});
  for (const cols of [[rect('C1', 0.25, 0.25, 0)], [rect('C1', 0.4, 0.4, 0), rect('C2', 0.3, 0.6, 5)], [rect('C1', 0.8, 0.8, 0), rect('C2', 0.3, 1.2, 5), rect('C3', 1.2, 0.3, 9)]]) for (const tipoCimentacion of [null, 'zapatas']) {
    const P = cuadroColumnas(cols, {tipoCimentacion}).contenido.primitivas;
    const bordes = P.filter((p) => p.layer === L.LAMINA && p.type !== 'text').flatMap((p) => (p.type === 'line' ? [[p.a, p.b]] : p.points.map((a, i) => [a, p.points[(i + 1) % p.points.length]])));
    for (const p of P.filter((q) => q.type === 'text')) {
      const c = cajaComoVisor(p), m = c.girado ? 0.25 * p.h : (c.x1 - c.x0) / 12;
      assert.ok(!bordes.some(([a, b]) => Math.max(Math.min(a[0], b[0]), c.x0 + m) <= Math.min(Math.max(a[0], b[0]), c.x1 - m) && Math.max(Math.min(a[1], b[1]), c.y0) <= Math.min(Math.max(a[1], b[1]), c.y1)), `${cols.length} tipos: «${p.value}» pisa un borde`);
    }
  }
});

test('el nombre de una viga sale de la ventana y de la solera y se queda en su paño, entero o en dos renglones', () => {
  // Pórtico G-G de un colegio: bajo la viga, dos soleras y entre ellas el aspa de una ventana; el nombre iba encima de las tres.
  const x0 = 0, x1 = 5, y = 0, sol = (a, b) => rect('Solera', a, y - 0.23, b, y - 0.03), v = (a, b, h) => [rect('Vano', a, y - h, b, y), line('Vano', [a, y - h], [b, y]), line('Vano', [a, y], [b, y - h])];
  const dada = [rect('Viga', x0, y, x1, y + 0.5), line('Muro', [x0, -3], [x0, 0]), line('Muro', [x1, -3], [x1, 0]), ...v(0, 1.3, 1.05), sol(1.3, 2.3), ...v(2.3, 3.5, 2.2), sol(3.5, 5), text('Id', [2.9, -0.28], 'V-101 (0.30x0.50) · LOSA E=20CM', 0.12)];
  const r = destacharTextos(dada), t = r.primitivas.find((p) => p.type === 'text');
  assert.equal(r.quedan, 0);
  assert.equal(tachado(r, t.value), false);
  assert.equal(t.value.replace('\\P', ' · '), 'V-101 (0.30x0.50) · LOSA E=20CM', 'no pierde nada');
  assert.equal(t.h, 0.12);
  assert.ok(t.at[1] < 0.5 + 1.6 && t.at[1] > -1.7 && t.at[0] > x0 && t.at[0] < x1, `sigue junto a su viga: ${t.at}`);
  assert.deepEqual(r.primitivas.filter((p) => p.type !== 'text'), dada.slice(0, -1), 'no se corta nada');
});

test('sin sitio libre se abre lo que hay detrás, lo menos posible y a la vista a los dos lados; el nombre con sus estribos no se separa', () => {
  // Ventana de lado a lado del vano: el nombre y sus estribos van sobre el aspa.
  const aspa = [rect('Columna', -0.4, -4, 0, 4), rect('Columna', 3, -4, 3.4, 4), line('Vano', [0, -2], [3, 0]), line('Vano', [0, 0], [3, -2])], dada = [line('Viga', [0, 0], [3, 0]), ...aspa, text('Id', [1.5, -0.3], 'V-101 (0.25x0.40)', 0.2), text('Id', [1.5, -0.6], '□ 3/8"Ø: 1@0.05, Rto.@0.075', 0.13)];
  const r = destacharTextos(dada), [a, b] = r.primitivas.filter((p) => p.type === 'text');
  assert.equal(r.quedan, 0);
  for (const t of [a, b]) assert.equal(tachado(r, t.value), false, t.value);
  assert.ok(a.at[1] - b.at[1] > 0.2 && a.at[1] - b.at[1] < 0.5, 'siguen uno sobre otro');
  assert.ok(largo(r, 'Vano') > 0.6 * 2 * Math.hypot(3, 2), 'el aspa se sigue viendo');
  assert.ok(Math.abs(largo(r, 'Columna') - 33.6) < 1e-6, 'las columnas quedan enteras');
});

test('dos textos lejanos sobre el mismo contorno: el segundo corte no deshace el primero', () => {
  const dada = [pline('Muro', [[0, 0], [0, 20], [1, 20], [1, 0]]), line('A', [-0.5, 2.09], [0.6, 2.09]), line('A', [-0.5, 1.91], [0.6, 1.91]), line('A', [-0.5, 18.09], [0.6, 18.09]), line('A', [-0.5, 17.91], [0.6, 17.91]),
    ...[-0.5, 0.6].flatMap((x) => [line('A', [x, 1.91], [x, 2.09]), line('A', [x, 17.91], [x, 18.09])]), text('Texto', [0, 2], 'NOTA UNO', 0.12), text('Texto', [0, 18], 'NOTA DOS', 0.12)];
  const r = destacharTextos(dada);
  assert.equal(tachado(r, 'NOTA UNO'), false);
  assert.equal(tachado(r, 'NOTA DOS'), false);
});

test('un texto que venía encimado no se queda en su sitio porque otro ya abrió la línea que lo cruzaba', () => {
  const dada = [line('A', [-3, 0.02], [3, 0.02]), text('Texto', [0, 0], 'NIVEL SÓTANO', 0.1), text('Texto', [0.3, 0.06], 'ESTRIBOS', 0.1)], r = destacharTextos(dada);
  const [a, b] = r.primitivas.filter((p) => p.type === 'text').map(cajaComoVisor);
  assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
});

test("una línea que solo pisa la esquina de una celda de la rejilla también se ve", () => {
  // Caso real: la diagonal de una ventana cruzaba la medida «0.80» y no se detectaba.
  const lineas = [{capa: "0", puntos: [{x: 0.6776, y: 4.1357}, {x: 2.8538, y: 2.7857}]}];
  const caja = {x0: 0.7611, x1: 1.0097, y0: 3.8754, y1: 3.9632, h: 0.0878};
  assert.equal(textosTachados([{t: "0.80", capa: "0", caja}], lineas).length, 1);
  const P = [{type: "line", layer: "0", a: [0.6776, 4.1357], b: [2.8538, 2.7857]}, {type: "text", layer: "0", at: [0.8854, 3.9193], value: "0.80", h: 0.0878, rot: 0}];
  const r = destacharTextos(P);
  assert.equal(r.tachados, 1);
  assert.equal(r.quedan, 0);
});

test('el nombre de viga pegado a una medida baja a la letra mínima y deja aire', () => {
  const r = destacharTextos([text('Cotas', [0, 0.145], '0.80', 0.1), text('Vigas', [0.1, 0], 'V-101 (0.30x0.40)', 0.15)]), [m, v] = r.primitivas.filter((p) => p.type === 'text');
  assert.equal(v.h, 0.09);
  assert.ok(m.at[1] - m.h / 2 - (v.at[1] + v.h / 2) > 0.02);
  const lejos = destacharTextos([text('Cotas', [0, 0.6], '0.80', 0.1), text('Vigas', [0.1, 0], 'V-101 (0.30x0.40)', 0.15)]);
  assert.equal(lejos.primitivas.find((p) => /^V-/.test(p.value)).h, 0.15, 'con sitio conserva su letra');
});
