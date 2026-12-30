import test from "node:test";
import assert from "node:assert/strict";
import {losaTechoParaGeneracion, techoPorConfirmar} from "../../resources/js/ingenieria/agente/skills/estructuraPlano.js";

test("un nivel sin respuesta del ingeniero: el techo sale como supuesto", () => {
  assert.equal(techoPorConfirmar(1, losaTechoParaGeneracion(1, null, true)), true);
  assert.equal(techoPorConfirmar(1, {losaTecho: true, aviso: undefined}), true); // se usó la recomendación
});

test("respondido, corregido en el chat o de varios niveles: ya no es supuesto", () => {
  assert.equal(techoPorConfirmar(1, {losaTecho: true, aviso: null}), false);
  assert.equal(techoPorConfirmar(1, {losaTecho: false, aviso: undefined}, [{clave: "losaDeTecho", valor: false}]), false);
  assert.equal(techoPorConfirmar(2, losaTechoParaGeneracion(2, null, true)), false);
});
