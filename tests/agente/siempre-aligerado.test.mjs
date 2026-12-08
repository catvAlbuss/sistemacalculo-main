// Observación del ingeniero (08/12/2026): «aligerado siempre aligerado». En producción el agente
// dibujó aligerado y maciza aunque el cliente pidió «solo aligerado»: la frase nombraba la maciza
// («sin losa maciza») y se leía «aligerada y maciza», y en edificios de 2+ pisos la maciza en baños
// era el valor por defecto.
import test from 'node:test';
import assert from 'node:assert/strict';
import {correccionesDeSesion, ESTRUCTURA_SKILLS} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {consultasDelPlano} from '../../resources/js/ingenieria/agente/consultas.js';

const corregir = ESTRUCTURA_SKILLS.find((s) => s.name === 'corregir_estructura');
const losaDicha = async (valor) => {
  const ctx = {memoria: {propuesta: {propuesta: {decisiones: {}}, rasgos: {}}}, registrarAprendizaje: async () => ({ok: true})};
  const r = await corregir.run({decision: 'losa', valor}, ctx);
  assert.equal(r.ok, true, `${valor}: ${r.error ?? ''}`);
  return correccionesDeSesion(ctx.memoria.decisionesSesion).losaMaciza;
};

test('«solo aligerado» (aunque nombre la maciza) apaga la losa maciza', async () => {
  for (const frase of ['solo aligerado', 'Sólo losa aligerada', 'solo aligerado, sin losa maciza', 'no quiero losa maciza', 'todo aligerado', 'no va maciza en baños, todo aligerado']) {
    assert.equal(await losaDicha(frase), false, frase);
  }
});

test('la maciza solo cuando el ingeniero la pide', async () => {
  assert.equal(await losaDicha('losa maciza en los baños'), true);
  assert.equal(await losaDicha('aligerado y maciza en baños'), true);
});

test('el agente ya no pregunta por la maciza en baños: informa que queda aligerado', () => {
  const {consultas, informes} = consultasDelPlano({rasgos: {niveles: 3, luzLosa: 4}, propuesta: {decisiones: {cimentacion: {valor: 'platea', confianza: 0.95}}},
    ambientes: [{tipo: 'maciza', motivo: 'baños', ejes: ['1–2', 'A–B'], area: 12}], niveles: 3});
  assert.ok(!consultas.some((c) => c.clave === 'losaMaciza'), 'three levels: still not asked');
  assert.ok(informes.some((t) => /aligerada en toda la planta.*siempre aligerado/i.test(t)));
});
