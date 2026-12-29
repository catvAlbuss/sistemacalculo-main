// La calculadora del agente: cuentas exactas y los mismos módulos que diseñan las láminas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CALCULO_SKILLS, operacion} from '../../resources/js/ingenieria/agente/skills/calculo.js';
import {aceroFlexion} from '../../resources/js/ingenieria/diseno/zapata.js';

const calc = (a) => CALCULO_SKILLS[0].run(a);

test('operacion: precedencia, potencias, funciones y coma decimal; nada que no sea aritmética', () => {
  const casos = {'1.4*0.45+1.7*0.2': 0.97, '-2^2': -4, '2^3^2': 512, 'raiz(16)+3²': 13, 'sen(30)*2': 1, '(1,5+0,5)/4': 0.5, '10-3-2': 5, '2*pi': 2 * Math.PI, '1e2/4': 25, '2^-1': 0.5};
  for (const [t, v] of Object.entries(casos)) assert.ok(Math.abs(operacion(t) - v) < 1e-9, `${t} = ${operacion(t)}`);
  for (const t of ['', '1/0', '2+', '(1', 'alert(1)', 'constructor(1)', 'raiz(-1)', '1;2', '1 2']) assert.equal(operacion(t), null, t);
});

test('viga: el acero pedido y su capacidad se corresponden', async () => {
  const r = await calc({tipo: 'viga', b: 0.25, h: 0.5, mu: 12, vu: 10});
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.valor - aceroFlexion(12, 0.25, 0.44)) < 1e-6);
  // A mano: a = As·fy/(0.85·f'c·b); φMn = 0.9·As·fy·(d − a/2)
  const a = (r.valor * 4200) / (0.85 * 210 * 25), Mn = (0.9 * r.valor * 4200 * (44 - a / 2)) / 1e5;
  assert.ok(Math.abs(Mn - 12) < 0.02, `φMn ${Mn}`);
  const c = await calc({tipo: 'capacidad_viga', b: 0.25, h: 0.5, n: 4, barra: '5/8'});
  assert.ok(c.valor > 12 && c.cumple, c.mensaje);
});

test('no supone datos, avisa de unidades y dice cuando no cumple', async () => {
  assert.match((await calc({tipo: 'viga', b: 0.25, h: 0.5})).error, /falta: mu/);
  assert.match((await calc({tipo: 'viga', b: 25, h: 50, mu: 12})).error, /unidades/);
  assert.match((await calc({tipo: 'capacidad_viga', b: 0.25, h: 0.5, n: 2, barra: '9/8'})).error, /no conozco la barra/);
  assert.equal((await calc({tipo: 'viga', b: 0.25, h: 0.4, mu: 60})).cumple, false);
  assert.equal((await calc({tipo: 'constructor'})).ok, false);
  for (const a of [{tipo: 'anclaje', barra: '5/8"'}, {tipo: 'losa_maciza', luz: 3, largo: 5, h: 0.15, cm: 0.45, cv: 0.2}, {tipo: 'vigueta', luz: 4, h: 0.2, cm: 0.4, cv: 0.2}]) {
    const r = await calc(a);
    assert.equal(r.ok, true);
    assert.doesNotMatch(r.mensaje, /undefined|NaN|null/);
  }
});
