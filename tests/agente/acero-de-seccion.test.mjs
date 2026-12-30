// Secciones con acero como las dibuja el despacho: estribo doblado de doble línea con sus dos ganchos,
// varillas a su diámetro, VSa con los datos de la planilla y notas que no cruzan el corte de su paño.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aceroDeSeccion, diametro} from '../../resources/js/ingenieria/laminas/aceroDetalle.js';
import {cuadroViguetas, detalleEstribos, detalleVigaCimentacion} from '../../resources/js/ingenieria/laminas/detallesTipicos.js';
import {contenidoEstandar} from '../../resources/js/ingenieria/laminas/detallesEstandar.js';
import {criteriosMetrado} from '../../resources/js/ingenieria/metrado/metrado.js';

const puntos = (p) => p.points ?? (p.a ? [p.a, p.b] : p.c ? [[p.c[0] - p.r, p.c[1] - p.r], [p.c[0] + p.r, p.c[1] + p.r]] : []);

test('sección armada: ganchos, varillas a su diámetro y todo dentro del recubrimiento', () => {
  const {prim, sup, inf} = aceroDeSeccion({b: 0.3, h: 0.4, rec: 0.04, estribo: '3/8"', sup: {n: 3, barra: '5/8"'}, inf: {n: 2, barra: '3/4"'}}, (p) => [p.x, p.y]);
  assert.equal(sup.length, 3); assert.equal(inf.length, 2);
  const radios = prim.filter((p) => p.type === 'circle').map((p) => p.r), esperados = [...Array(3).fill('5/8"'), ...Array(2).fill('3/4"')].map((d) => diametro(d) / 2);
  assert.equal(radios.length, 5);
  radios.forEach((r, i) => assert.ok(Math.abs(r - esperados[i]) < 1e-4, `varilla ${i}: ${r}`));
  assert.equal(prim.filter((p) => p.type === 'pline' && p.closed).length, 2, 'las dos líneas del estribo');
  assert.ok(prim.filter((p) => p.type === 'pline' && !p.closed).length >= 4, 'los dos ganchos');
  for (const [x, y] of prim.flatMap(puntos)) assert.ok(x > 0.0399 && x < 0.2601 && y > 0.0399 && y < 0.3601, `${x},${y}`);
});

test('el cuadro de VSa dice lo mismo que mide la planilla y no se sale del cuadro', () => {
  const vsa = {...criteriosMetrado().vsa, distribucion: '1@0.05, 4@0.10, Rto.@0.20 C/E'}, c = cuadroViguetas(vsa), t = c.primitivas.filter((p) => p.type === 'text').map((p) => p.value);
  assert.ok(t.includes(`${vsa.barras}Ø${vsa.barra}`));
  assert.ok(t.includes(vsa.b.toFixed(2)) && t.includes(vsa.h.toFixed(2)));
  assert.ok(t.includes(`L=${(2 * (vsa.b + vsa.h) - 8 * vsa.recubrimiento + vsa.ganchoEstribo).toFixed(2)}`), 'largo del estribo de la planilla');
  for (const [x, y] of c.primitivas.flatMap(puntos)) assert.ok(x >= c.marco.x0 - 1e-6 && x <= c.marco.x1 + 1e-6 && y >= c.marco.y0 - 1e-6 && y <= c.marco.y1 + 1e-6);
});

test('detalle de estribos y viga de cimentación: con curvas de doblez, no rectángulos', () => {
  const curva = (c) => c.primitivas.some((p) => p.type === 'pline' && p.points.length > 20);
  assert.ok(curva(detalleEstribos()));
  assert.ok(curva(detalleVigaCimentacion({b: 0.3, h: 0.6, sup: {n: 3, barra: '5/8"'}, inf: {n: 3, barra: '5/8"'}, estribo: '3/8"', distribucion: '1@0.05'})));
});

test('una nota larga se parte en renglones y no cruza la línea de corte de su paño', () => {
  const nota = 'USAR CONCRETO CON PIEDRAS DE TAMAÑOS MENORES DE Ø1/2", A SU VEZ USAR UNA ADECUADA TÉCNICA DE VIBRACIÓN';
  const v = (x) => ({tipo: 'linea', capa: 'A', puntos: [{x, y: 0}, {x, y: 3}]});
  const pieza = {titulo: 'T', parametros: {factor: 1, clave: 'tabiqueria', caja: {x0: 0, y0: 0, x1: 8, y1: 3}},
    entidades: [v(0), v(4), v(8), {tipo: 'texto', capa: 'T', texto: nota, centro: {x: 0.2, y: 2.5}, alto: 0.09, ancla: 1}]};
  const t = contenidoEstandar(pieza).primitivas.find((p) => p.type === 'text');
  assert.equal(t.value.replace(/\\P/g, ' '), nota);
  const ancho = Math.max(...t.value.split('\\P').map((r) => r.length)) * t.h * 0.6;
  assert.ok(t.value.includes('\\P') && t.at[0] > 0 && t.at[0] + ancho < 4, `${t.at[0]} + ${ancho}`);
});
