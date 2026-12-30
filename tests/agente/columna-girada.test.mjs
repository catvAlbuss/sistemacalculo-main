import test from 'node:test';
import assert from 'node:assert/strict';
import {ladosDe, ladosGirados, orientacionColumna} from '../../resources/js/ingenieria/analisis/orientacionColumna.js';
import {claseDeSeccion} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {espesorDeApoyo, predimensionarZapatas} from '../../resources/js/ingenieria/diseno/estructura.js';
import {cajaDeCalculo, disenarZapata} from '../../resources/js/ingenieria/diseno/zapata.js';
import {armadoColumnaE2k, modeloE2k} from '../../resources/js/ingenieria/analisis/modeloE2k.js';
import {medidasDeSeccion} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {medidasDelModelo} from '../../resources/js/ingenieria/agente/skills/normas.js';

// Lo que entrega el lector: b y h son la caja; lados, solo si el contorno es un rectángulo girado.
const columna = (b, h, grados, x = 0, y = 0) => {
  const a = (grados * Math.PI) / 180, contorno = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => ({x: x + (s * b * Math.cos(a) - t * h * Math.sin(a)) / 2, y: y + (s * b * Math.sin(a) + t * h * Math.cos(a)) / 2}));
  const xs = contorno.map((p) => p.x), ys = contorno.map((p) => p.y), r = (v) => Math.round(v * 100) / 100, lados = ladosGirados(contorno);
  return {tipo: 'C3', eje: '1/A', x, y, b: r(Math.max(...xs) - Math.min(...xs)), h: r(Math.max(...ys) - Math.min(...ys)), area: Math.round(b * h * 1e4) / 1e4, forma: lados ? 'trapecio' : 'rectangular', contorno, ...(lados ? {lados} : {})};
};
const recta = columna(0.43, 0.43, 0), girada = columna(0.43, 0.43, 45);

test('0.43x0.43 a 45° (ILO 8, C3): misma sección, área, inercia y acero que sin girar', () => {
  assert.equal(girada.b, 0.61); // la caja se conserva para dibujar
  assert.deepEqual(ladosDe(girada), ladosDe(recta));
  assert.equal(girada.area, recta.area);
  const inercia = (c) => { const o = orientacionColumna(c); return (o.B * o.D ** 3) / 12; };
  assert.equal(inercia(girada), inercia(recta));
  const acero = (c) => { const o = orientacionColumna(c); return armadoColumnaE2k({b: o.B, h: o.D, area: c.area}); };
  assert.deepEqual(acero(girada), acero(recta));
  assert.equal(medidasDeSeccion(girada), medidasDeSeccion(recta));
  assert.deepEqual(claseDeSeccion(girada), claseDeSeccion(recta));
  assert.equal(espesorDeApoyo(girada), espesorDeApoyo(recta));
  assert.deepEqual(medidasDelModelo({columnas: [girada]}, 'columna'), medidasDelModelo({columnas: [recta]}, 'columna'));
});

test('zapata: mismo peso, misma medida y mismo punzonamiento', () => {
  const z = (c) => predimensionarZapatas([{...c, at: 20}], {pisos: 2, alturaPiso: 3, qadm: 15}).zapatas[0], a = z(recta), b = z(girada);
  assert.deepEqual([b.pd, b.B, b.L], [a.pd, a.B, a.L]);
  assert.deepEqual(disenarZapata(b, [cajaDeCalculo(girada)], {h: 0.5}), disenarZapata(a, [cajaDeCalculo(recta)], {h: 0.5}));
});

test('el modelo de análisis lleva los lados reales y el giro', () => {
  const eje = (nombre, p, q) => ({nombre, p, q}), cols = [columna(0.5, 0.3, 30), columna(0.3, 0.3, 0, 5, 0)]; cols[1].eje = '2/A'; cols[1].tipo = 'C1';
  const {texto} = modeloE2k({estructura: {escala: 1, columnas: cols, ejesNombrados: [eje('A', {x: -1, y: 0}, {x: 6, y: 0}), eje('1', {x: 0, y: -1}, {x: 0, y: 1}), eje('2', {x: 5, y: -1}, {x: 5, y: 1})]}, modelo: {niveles: 1, techo: 3}, datos: {}, nombre: 'x'});
  assert.match(texto, /FRAMESECTION\s+"C3-30X50"[^\n]*D 0\.5 B 0\.3/);
  assert.match(texto, /"C3-30X50"[^\n]*ANG 30/);
});

test('un trapecio no se convierte en rectángulo (VINCHOS 14 C3 e ILO 8 C4) y pesa por su área', () => {
  const contorno = [{x: 0, y: 0}, {x: 0.25, y: -0.08}, {x: 0.25, y: 0.3}, {x: 0, y: 0.3}];
  assert.equal(ladosGirados(contorno), null);
  const pd = (area) => predimensionarZapatas([{x: 0, y: 0, b: 0.25, h: 0.38, area, contorno, at: 0}], {pisos: 1, alturaPiso: 3}).zapatas[0].pd;
  assert.ok(pd(0.085) < pd(0.095));
});

test('despiece de estribos: cada pieza queda en su franja y no toca a la vecina', async () => {
  const {cuadroColumnas, FORMATO_CUADRO_COLUMNAS: F} = await import('../../resources/js/ingenieria/laminas/cuadroColumnas.js');
  const {cajaComoVisor} = await import('../../resources/js/ingenieria/laminas/colocarTextos.js');
  const {L} = await import('../../resources/js/ingenieria/cad/primitives.js');
  for (const c of [columna(0.25, 0.25, 0), columna(0.8, 0.8, 0), columna(1.2, 0.3, 0), columna(0.3, 1.2, 0), girada]) {
    const {primitivas, marco} = cuadroColumnas([c]).contenido;
    const enDespiece = primitivas.filter((p) => p.type === 'text' && p.layer === L.COTAS_E && p.at[1] < F.despiece).map((p) => cajaComoVisor(p) ?? {x0: p.at[0] - p.h, x1: p.at[0] + p.h, y0: p.at[1] - p.h, y1: p.at[1] + p.h}); // inclinada: su cuadro
    assert.ok(enDespiece.length >= 2);
    for (const [i, a] of enDespiece.entries()) {
      assert.ok(a.x0 > 0 && a.x1 < marco.x1 && a.y0 > 0, 'dentro de la celda');
      for (const b of enDespiece.slice(i + 1)) assert.ok(a.x1 <= b.x0 + 0.01 || b.x1 <= a.x0 + 0.01 || a.y1 <= b.y0 + 0.01 || b.y1 <= a.y0 + 0.01, `${c.b}x${c.h}: cotas encimadas ${JSON.stringify([a, b])}`);
    }
  }
});
