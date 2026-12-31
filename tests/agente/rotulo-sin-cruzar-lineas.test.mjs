// El rótulo de un paño busca primero un sitio que no cruce líneas del dibujo (bastones, bordes de viga, ejes).
import test from 'node:test';
import assert from 'node:assert/strict';
import {ubicarSinEncimar, ubicarGirado, segmentoCruzaCaja, segmentosDeLineas, cajaPrimitivaTexto} from '../../resources/js/ingenieria/laminas/colocarTextos.js';

const zona = [{x: 0, y: 0}, {x: 4, y: 0}, {x: 4, y: 3}, {x: 0, y: 3}];

test('un segmento cruza la caja solo si pasa por ella', () => {
  const caja = {x0: 1, y0: 1, x1: 2, y1: 2};
  assert.ok(segmentoCruzaCaja([[0, 1.5], [3, 1.5]], caja));
  assert.ok(segmentoCruzaCaja([[0, 0], [3, 3]], caja));
  assert.ok(!segmentoCruzaCaja([[0, 2.5], [3, 2.5]], caja));
  assert.ok(segmentoCruzaCaja([[0, 2.05], [3, 2.05]], caja, 0.1)); // con aire también cuenta
  assert.ok(!segmentoCruzaCaja([[0, 0], [0.5, 0.5]], caja));
});

test('solo se toman las líneas que tocan la zona, con los lados de las polilíneas cerradas', () => {
  const segs = segmentosDeLineas([
    {type: 'line', a: [2, -1], b: [2, 5]},
    {type: 'line', a: [9, 0], b: [9, 3]},
    {type: 'pline', points: [[1, 1], [3, 1], [3, 2]], closed: true},
    {type: 'text', at: [1, 1], value: 'x', h: 0.1},
  ], zona);
  assert.equal(segs.length, 4);
});

test('el rótulo se corre al hueco sin líneas aunque quede lejos del sitio preferido', () => {
  const linea = [[2, 0], [2, 3]];
  const sitio = ubicarSinEncimar({valor: 'Paño 01\\PE=20CM (6 VIG.)', h: 0.12, preferido: {x: 2, y: 1.5}, zona, segmentos: [linea]});
  assert.ok(sitio.libre && sitio.sinCruces);
  const caja = cajaPrimitivaTexto({type: 'text', value: sitio.valor, h: sitio.h, at: [sitio.x, sitio.y]});
  assert.ok(!segmentoCruzaCaja(linea, caja));
});

test('si ningún hueco cabe entero se usa el rótulo en renglones cortos, y sin hueco se coloca como antes', () => {
  // Líneas a una separación entre el ancho del rótulo de dos renglones y el de tres: solo entra el segundo.
  const corto = 'Paño 01\\PE=20CM\\P(6 VIG.)';
  const ancho = (valor) => { const c = cajaPrimitivaTexto({type: 'text', value: valor, h: 0.12, at: [0, 0]}); return c.x1 - c.x0; };
  const paso = (ancho('Paño 01\\PE=20CM (6 VIG.)') + ancho(corto)) / 2 + 0.04;
  const rejas = Array.from({length: Math.ceil(4 / paso) + 1}, (_, i) => [[i * paso, 0], [i * paso, 3]]);
  const sitio = ubicarSinEncimar({valor: 'Paño 01\\PE=20CM (6 VIG.)', variantes: [corto], h: 0.12, preferido: {x: 2, y: 1.5}, zona, segmentos: rejas, escalas: [1]});
  assert.equal(sitio.valor, corto);
  assert.ok(sitio.sinCruces);
  // Líneas cada 0.1 m: no hay hueco; el rótulo completo va en su sitio, libre de otros textos.
  const tupido = Array.from({length: 45}, (_, i) => [[i * 0.1, 0], [i * 0.1, 3]]);
  const forzado = ubicarSinEncimar({valor: 'Paño 01\\PE=20CM (6 VIG.)', variantes: [corto], h: 0.12, preferido: {x: 2, y: 1.5}, zona, segmentos: tupido});
  assert.equal(forzado.valor, 'Paño 01\\PE=20CM (6 VIG.)');
  assert.ok(forzado.libre && forzado.sinCruces === false);
});

test('un paño más largo que ancho lleva su rótulo a 90°, con el número de viguetas, dentro de él y sin tocar nada', () => {
  // ILO 10, paño 01: 1.44 m de ancho con el acero y sus llamadas; derecho solo cabía el nombre.
  const zona = [{x: 10, y: 5}, {x: 11, y: 5}, {x: 11, y: 7.5}, {x: 10, y: 7.5}], segmentos = [[[10.35, 5], [10.35, 7.5]]], ocupadas = [{x0: 10.4, y0: 6, x1: 10.5, y1: 6.5, h: 0.1}];
  const pedido = {valor: 'Paño 01 · E=20CM (3 VIG.)', h: 0.12, preferido: {x: 10.5, y: 6.2}, zona, segmentos, ocupadas}, r = ubicarGirado(pedido);
  assert.equal(ubicarSinEncimar(pedido).libre, false, 'derecho no cabe');
  assert.equal(r.libre, true);
  assert.equal(r.rot, 90);
  const c = cajaPrimitivaTexto({type: 'text', value: r.valor, h: r.h, at: [r.x, r.y], rot: r.rot});
  assert.ok(c.x0 >= 10.35 && c.x1 <= 11 && c.y0 >= 5 && c.y1 <= 7.5, JSON.stringify(c));
  assert.ok(c.x0 >= 10.5 || c.y0 >= 6.5 || c.y1 <= 6);
});
