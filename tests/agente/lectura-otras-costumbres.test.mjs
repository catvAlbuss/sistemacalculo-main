// El mismo módulo dibujado con otra costumbre debe leerse igual: líneas sueltas en vez de polilíneas,
// planta girada, centímetros y ejes sin círculo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {detectarVistas, leerVista, giroDelDibujo} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {contornosDeLineas} from '../../resources/js/ingenieria/lectura/contornosDeLineas.js';

const linea = (capa, x0, y0, x1, y1) => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const xs = [0, 4, 8.5], ys = [0, 5];
// Grilla 3 x 2 con columnas de 0.30x0.50 y muros que llegan a sus caras.
function modulo({lineas = false, circulos = true} = {}) {
  const items = [{tipo: 'texto', capa: 'TEXTO', texto: 'PLANTA PRIMER NIVEL', alto: 0.3, centro: {x: 3, y: -3.2}}];
  const eje = (nombre, a, b) => {
    items.push(linea('EJES', a.x, a.y, b.x, b.y));
    const l = Math.hypot(b.x - a.x, b.y - a.y), u = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    for (const [p, s] of [[a, -1], [b, 1]]) {
      const c = {x: p.x + s * 0.25 * u.x, y: p.y + s * 0.25 * u.y};
      if (circulos) items.push({tipo: 'circulo', capa: 'EJES', centro: c, radio: 0.25});
      items.push({tipo: 'texto', capa: 'EJES', texto: nombre, alto: 0.25, centro: c});
    }
  };
  xs.forEach((x, i) => eje('ABC'[i], {x, y: -2}, {x, y: 7}));
  ys.forEach((y, i) => eje(String(i + 1), {x: -2, y}, {x: 10.5, y}));
  for (const x of xs) for (const y of ys) {
    const p = [[-0.15, -0.25], [0.15, -0.25], [0.15, 0.25], [-0.15, 0.25]].map(([a, b]) => ({x: x + a, y: y + b}));
    if (lineas) p.forEach((a, i) => items.push(linea('0', a.x, a.y, p[(i + 1) % 4].x, p[(i + 1) % 4].y)));
    else items.push({tipo: 'poli', capa: '0', puntos: p, cerrada: true});
  }
  for (const y of ys) for (let i = 1; i < xs.length; i++) for (const d of [-0.25, -0.1]) items.push(linea('0', xs[i - 1] + 0.15, y + d, xs[i] - 0.15, y + d));
  return items;
}
const mover = (items, f, e = 1) => items.map((it) => ({...it, ...(it.puntos ? {puntos: it.puntos.map(f)} : {}), ...(it.centro ? {centro: f(it.centro)} : {}), ...(it.radio ? {radio: it.radio * e} : {}), ...(it.alto ? {alto: it.alto * e} : {})}));
const leer = (items, k = 1) => { const v = detectarVistas(items); assert.equal(v.length, 1); return leerVista(items, v[0], k); };
const resumen = (l) => l.columnas.map((c) => `${c.eje} ${c.b}x${c.h}`).sort();
const ESPERADO = resumen(leer(modulo()));

test('el módulo de referencia tiene sus 6 columnas', () => {
  assert.equal(ESPERADO.length, 6);
  assert.ok(ESPERADO.every((t) => t.endsWith('0.3x0.5')));
});
test('columnas dibujadas con líneas sueltas, con los muros tocando sus esquinas', () => {
  assert.deepEqual(resumen(leer(modulo({lineas: true}))), ESPERADO);
});
test('planta girada: mismas columnas y secciones, en su sitio del dibujo', () => {
  // Lejos del origen, como las coordenadas UTM: el giro no debe correr la planta.
  for (const grados of [17, -30, 40]) { // a 45° justos no hay un lado "horizontal": b y h pueden salir cambiados
    const a = grados * Math.PI / 180, f = (p) => ({x: (p.x + 150000) * Math.cos(a) - (p.y + 150000) * Math.sin(a), y: (p.x + 150000) * Math.sin(a) + (p.y + 150000) * Math.cos(a)});
    const items = mover(modulo(), f), l = leer(items);
    assert.deepEqual(resumen(l), ESPERADO, `${grados}°`);
    const c = l.columnas.find((x) => x.eje === '1/A'), o = f({x: 0, y: 0});
    assert.ok(Math.hypot(c.x - o.x, c.y - o.y) < 0.01, `${grados}°: columna corrida`);
  }
});
test('una planta derecha no se gira', () => assert.equal(giroDelDibujo(modulo()), 0));
test('ejes rotulados sin círculo', () => {
  assert.deepEqual(resumen(leer(modulo({circulos: false}))), ESPERADO);
});
test('contornos de líneas: cierra el rectángulo y descarta los cabos sueltos', () => {
  const lados = [linea('A', 0, 0, 0.3, 0), linea('A', 0.3, 0, 0.3, 0.5), linea('A', 0.3, 0.5, 0, 0.5), linea('A', 0, 0.501, 0, 0)];
  assert.equal(contornosDeLineas([...lados, linea('A', 0.3, 0, 2, 0), linea('B', 5, 5, 6, 5)]).length, 1);
  assert.equal(contornosDeLineas(lados.slice(0, 3)).length, 0);
});
