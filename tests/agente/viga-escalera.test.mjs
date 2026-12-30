// La viga que recibe la escalera, el pórtico sin sótanos y la estructura liviana sin pórticos que comparar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {conEscalera, efectosDeCargaParcial, vigasDeLlegada} from '../../resources/js/ingenieria/diseno/vigaEscalera.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';

const cerca = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);

test('carga en todo el tramo: wL²/8 al centro, wL²/12 en los apoyos y wL/2 de cortante', () => {
  const e = efectosDeCargaParcial({q: 2, s0: 0, s1: 6, L: 6});
  cerca(e.pos, 9); cerca(e.neg[0], 6); cerca(e.neg[1], 6); cerca(e.V[0], 6); cerca(e.V[1], 6);
});

test('carga parcial: las reacciones suman la carga y el apoyo cercano toma más', () => {
  const e = efectosDeCargaParcial({q: 3, s0: 0.5, s1: 2.9, L: 6});
  cerca(e.V[0] + e.V[1], 7.2); assert.ok(e.V[0] > e.V[1]); assert.ok(e.neg[0] > e.neg[1]);
  const espejo = efectosDeCargaParcial({q: 3, s0: 3.1, s1: 5.5, L: 6});
  cerca(espejo.neg[1], e.neg[0]); cerca(espejo.pos, e.pos);
  const d = conEscalera({neg: [1, 0, 1], pos: [0, 2, 0], V: [3, 3]}, e);
  cerca(d.pos[1], 2 + e.pos); cerca(d.V[0], 3 + e.V[0]);
});

test('carga la viga del lado por el que llega; si no se sabe, las dos', () => {
  const caja = {u0: 1, u1: 5, v0: 0.3, v1: 2.8, marchaU: true}, vigas = [
    {s0: 0, s1: 3, pos: 0.9, paraleloAMarcha: false}, {s0: 0, s1: 3, pos: 5.1, paraleloAMarcha: false},
    {s0: 0, s1: 6, pos: 2, paraleloAMarcha: true}, {s0: 3, s1: 6, pos: 5.1, paraleloAMarcha: false}];
  assert.deepEqual(vigasDeLlegada({...caja, llegada: 1}, vigas).map((r) => r.i), [1]);
  assert.deepEqual(vigasDeLlegada({...caja, llegada: null}, vigas).map((r) => r.i), [0, 1]);
  cerca(vigasDeLlegada({...caja, llegada: 1}, vigas)[0].hasta, 2.8);
});

const base = {cimentacion: {tipo: 'zapatas', hz: 0.5, df: 1.5, zapatas: []}, refuerzoColumnas: []};
const viga = (escalera) => ({eje: '2', entre: ['A', 'B'], b: 0.3, h: 0.4, armado: {cumple: escalera.cumple}, sismoAproximado: true, cumpleGravedad: true, escalera});

test('si la viga de la escalera no cumple, «no cumple» con su propuesta y sin sello', () => {
  const e = estadoDeUso({modelo: {...base, vigas: [viga({cumple: false, propuesta: {b: 0.3, h: 0.5}})]}});
  const p = e.partes.find((x) => x.elemento === 'Viga que recibe la escalera');
  assert.equal(p.estado, 'no cumple'); assert.match(p.accion, /0\.30x0\.50/); assert.equal(e.nivel, 'NO_USAR');
  const bien = estadoDeUso({modelo: {...base, vigas: [viga({cumple: true})]}}).partes.find((x) => x.elemento === 'Viga que recibe la escalera');
  assert.equal(bien.estado, 'calculado');
});

test('un pórtico que no muestra sus sótanos no se puede sellar', () => {
  const e = estadoDeUso({modelo: {...base, porticosSinSotano: {niveles: [{nombre: 'SÓTANO', cota: -5}, {nombre: 'SEMISÓTANO', cota: -1.6}], pisoElevado: 1.67}}});
  const p = e.partes.find((x) => x.elemento === 'Pórticos bajo tierra');
  assert.equal(p.estado, 'falta'); assert.match(p.detalle, /sótano, semisótano, el piso \+1\.67/); assert.equal(e.nivel, 'NO_USAR');
});

test('el cuadro de columnas nombra los niveles bajo tierra', () => {
  const c = {tipo: 'C1', b: 0.4, h: 0.4, area: 0.16, forma: 'rectangular', clase: 'columna', contorno: [{x: 0, y: 0}, {x: 0.4, y: 0}, {x: 0.4, y: 0.4}, {x: 0, y: 0.4}]};
  const textos = cuadroColumnas([c], {niveles: 2, nivelesBajo: ['Sótano', 'Semisótano']}).contenido.primitivas.filter((p) => p.type === 'text').map((p) => p.value).join(' ');
  for (const n of ['Sótano', 'Semisótano', '1° Piso', '2° Piso']) assert.ok(textos.includes(n), n);
});
