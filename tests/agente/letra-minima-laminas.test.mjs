// Letra mínima impresa (1.8 mm en A1): sube la letra sin encimar ni pisar su línea, y la composición mide con ella.
import test from 'node:test';
import assert from 'node:assert/strict';
import {letraMinima, cajaDibujo} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {letraMinimaSinEncimar} from '../../resources/js/ingenieria/laminas/colocarTextos.js';
import {componerPaqueteLaminas} from '../../resources/js/ingenieria/laminas/componerPaquete.js';
import {desencimarTextos} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {destacharTextos} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {cuadroColumnetas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {rotularTramos} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {rotuloDespacho} from '../../resources/js/ingenieria/laminas/formatoDespacho.js';
import {textoEnCasilla} from '../../resources/js/ingenieria/laminas/rotulo.js';
import {letraChica, textosDe, textosEncimados, sobreBurbuja, burbujasDe} from '../../scripts/agente/calificar-laminas.mjs';

const hMin = letraMinima(41), linea = (a, b) => ({type: 'line', layer: 'X', a, b}), texto = (at, value, h, mas = {}) => ({type: 'text', layer: 'X', at, value, h, ...mas});

test('el número de una cota que crece se aparta de su línea, del lado en que estaba', () => {
  for (const [lado, rot] of [[-1, 0], [1, 0], [-1, 90], [1, 90]]) {
    const giro = ([x, y]) => (rot ? [-y, x] : [x, y]);
    const {primitivas} = letraMinimaSinEncimar([linea(giro([0, 0]), giro([3, 0])), texto(giro([1.5, lado * 0.045]), '3.00', 0.055, {rot})], hMin);
    const t = primitivas[1], d = rot ? -t.at[0] : t.at[1];
    assert.equal(t.h, hMin);
    assert.ok(d * lado >= hMin / 2 + 0.01, `lado ${lado}, giro ${rot}: queda a ${d}`);
  }
});

test('la composición reserva la caja con la letra ya agrandada y agranda entera la tabla', () => {
  const acomodar = (c, s, h) => { const {primitivas} = letraMinimaSinEncimar(c.primitivas, h / s); return {primitivas, caja: cajaDibujo(primitivas)}; };
  const plano = {titulo: 'PLANO DE CIMENTACIÓN', primitivas: [linea([0, 0], [10, 8]), texto([10, 4], 'NOTA LARGA QUE SALE DEL DIBUJO', 0.05, {align: 'izq'})]};
  const tabla = {titulo: 'TABLA', sinEscala: true, primitivas: [linea([0, 0], [3, 1]), texto([1, 0.5], 'Ø', 0.058)]};
  const it = (id, tipo, contenido, mas) => ({id, tipo, contenido, titulado: true, acomodar, caja: cajaDibujo(contenido.primitivas), nominal: 1, ...mas});
  const {hojas} = componerPaqueteLaminas({letraMinima, contenidos: [it('cimentacion', 'cimentacion', plano), it('empalmes', 'cuadroEmpalmes', tabla, {tabla: true})]});
  const e = hojas.flatMap((h) => h.lamina.espacios), p = e.find((x) => x.id === 'cimentacion'), t = e.find((x) => x.id === 'empalmes');
  assert.ok(p.extension.x1 - p.extension.x0 > cajaDibujo(plano.primitivas).x1 + 0.5);
  assert.ok(Math.abs(t.escala - hMin / 0.058) < 1e-3, `escala ${t.escala}`);
  for (const x of e) for (const q of x.acomodado) if (q.type === 'text') assert.ok(q.h * x.escala >= hMin - 1e-6);
});

test('rótulo: ni las etiquetas ni un proyecto largo bajan de la letra mínima, y todo cabe en su casilla', () => {
  const r = rotuloDespacho({x: 0, y: 0, x1: 41, y1: 28.7});
  for (const e of r.etiquetas) assert.ok(e.h >= hMin - 1e-9);
  const campo = r.campos.find((c) => c.campo === 'proyecto'), abajo = r.campos.find((c) => c.campo === 'ubicacion').y + 0.25;
  const t = textoEnCasilla(campo, 'MEJORAMIENTO DEL SERVICIO DE EDUCACIÓN INICIAL Y PRIMARIA EN LA INSTITUCIÓN EDUCATIVA PÚBLICA DE LA LOCALIDAD, DISTRITO, PROVINCIA Y DEPARTAMENTO QUE CORRESPONDA, ETAPA DE EXPEDIENTE TÉCNICO, COMPONENTE DE INFRAESTRUCTURA · CUI N° 0000000');
  assert.ok(t.length > 2 && t.every((p) => p.h >= hMin - 1e-9 && p.at[1] > abajo));
});

test('separar textos encimados no los achica por debajo de la letra mínima de la lámina', () => {
  const e = (x, h) => ({dxfTypeName: 'MTEXT', contents: 'TRASLAPE 0.95', height: h, width: 0, location: {x, y: 0}, attachmentPoint: 5, rotation: 0});
  const pares = [e(0, 0.15), e(0.6, hMin)];
  desencimarTextos(pares);
  for (const p of pares) assert.ok(p.height >= hMin - 1e-9);
});

test('el calificador cuenta la letra impresa menor de 1.8 mm', () => {
  assert.deepEqual(letraChica([{t: 'A', h: hMin}, {t: 'B', h: 0.055}, {t: ' ', h: 0.01}], 41).map((t) => t.t), ['B']);
});

test('el calificador cuenta como encimados dos renglones que se tocan y un texto inclinado sobre otro', () => {
  const t = (contents, x, y, rotation = 0) => ({dxfTypeName: 'MTEXT', contents, height: 0.1, width: 0, location: {x, y}, attachmentPoint: 5, rotation}), pares = (...e) => textosEncimados(textosDe(e)).length;
  assert.equal(pares(t('Ø3/4"@15cm', 0, 0), t('SUPERIOR', 0, 0.1)), 1);
  assert.equal(pares(t('Ø3/4"@15cm', 0, 0), t('SUPERIOR', 0, 0.2)), 0);
  assert.equal(pares(t('V-101(25x50)', 0, 0, 0.35), t('SUPERIOR', 0.2, 0.05)), 1);
  assert.equal(pares(t('V-101(25x50)', 0, 0, 0.35), t('SUPERIOR', 0, 0.6)), 0);
});

test('un texto derecho se aparta del inclinado que pisa', () => {
  const nota = texto([0, 0], 'TRASLAPE 0.95', 0.1, {rot: 25}), rotulo = texto([0.1, 0.12], 'COBERTURA', 0.1);
  const {primitivas, movidos} = letraMinimaSinEncimar([nota, rotulo], 0);
  assert.equal(movidos, 1);
  assert.equal(textosEncimados(textosDe(primitivas.map((p) => ({dxfTypeName: 'MTEXT', contents: p.value, height: p.h, width: 0, location: {x: p.at[0], y: p.at[1]}, attachmentPoint: 5, rotation: ((p.rot ?? 0) * Math.PI) / 180})))).length, 0);
});

test('el calificador ve el texto que pisa la burbuja de un eje, y no su nombre', () => {
  const t = (contents, x, y) => ({dxfTypeName: 'MTEXT', contents, height: 0.1, width: 0, location: {x, y}, attachmentPoint: 7, rotation: 0});
  const ents = [{dxfTypeName: 'CIRCLE', center: {x: 5, y: 5}, radius: 0.5}, {...t('2', 5, 5), attachmentPoint: 5, height: 0.4}, t('6Ø5/8": 3 sup. + 3 inf. corridos', 3, 5), t('LEJOS', 3, 3)];
  const b = burbujasDe(ents);
  assert.equal(b.length, 1);
  assert.deepEqual(sobreBurbuja(textosDe(ents), b).map((x) => x.t), ['6Ø5/8": 3 sup. + 3 inf. corridos']);
});

test('la trama del muro se abre a la medida del texto que creció', () => {
  const muro = {type: 'hatch', layer: 'M', patron: 'AR-BRSTD', points: [[0, 0], [4, 0], [4, 2], [0, 2]]};
  const {primitivas} = destacharTextos([muro, texto([2, 1], 'Muro de soga', 0.1)]);
  const piezas = primitivas.filter((p) => p.type === 'hatch');
  assert.ok(piezas.length > 1);
  assert.ok(piezas.every((p) => { const X = p.points.map((q) => q[0]), Y = p.points.map((q) => q[1]); return !(Math.min(...X) < 1.9 && Math.max(...X) > 2.1 && Math.min(...Y) < 0.99 && Math.max(...Y) > 1.01); }));
});

test('cuadro de columnetas: ninguna letra bajo la mínima y los renglones de la celda angosta, en orden', () => {
  const c = (codigo, b) => ({codigo, b, h: 0.13, contorno: []});
  const {contenido} = cuadroColumnetas([c('pa', 0.2), c('pb', 0.9)]);
  const celda = contenido.primitivas.filter((p) => p.type === 'text' && /Ø: 1@|^\d+@|^Rto|^\d+Ø/.test(p.value) && p.at[0] < 4 && p.at[1] < 0.6);
  assert.ok(celda.every((p) => p.h >= 0.0995));
  const orden = [...celda].sort((p, q) => q.at[1] - p.at[1]).map((p) => p.value);
  assert.match(orden[0], /^\d+Ø/);
  assert.match(orden.at(-1), /^Rto/);
});

test('el número de la cota total se corre a lo largo de su línea si cae sobre la burbuja de un eje', () => {
  const burbuja = {type: 'circle', layer: 'E-EJES', c: [0.3, 3.1], r: 0.24};
  const {primitivas} = letraMinimaSinEncimar([burbuja, linea([0, 0], [0, 6]), texto([0.1, 3], '12.00', 0.09, {rot: 90, layer: 'E-COTAS'})], 0);
  const t = primitivas[2];
  const e = (at) => textosDe([{dxfTypeName: 'MTEXT', contents: t.value, height: t.h, width: 0, location: {x: at[0], y: at[1]}, attachmentPoint: 5, rotation: Math.PI / 2}]), b = [{x: 0.3, y: 3.1, r: 0.24}];
  assert.equal(sobreBurbuja(e([0.1, 3]), b).length, 1);
  assert.equal(sobreBurbuja(e(t.at), b).length, 0);
});

test('el rótulo de la viga de cimentación del borde va hacia adentro de la planta, no entre las cotas', () => {
  const v = (eje, x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0); return {eje, a: {x: x0, y: y0}, b: {x: x1, y: y1}, d: {x: (x1 - x0) / l, y: (y1 - y0) / l}, largo: l}; };
  const r = rotularTramos([v('A', 0, 0, 8, 0), v('B', 0, 5, 8, 5), v('C', 0, 10, 8, 10)], 'V', 'VC', 0.4, 0.2);
  assert.ok(r[0].at[1] > 0 && r[2].at[1] < 10);
});
