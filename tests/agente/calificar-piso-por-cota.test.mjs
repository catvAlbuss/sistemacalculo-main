// El último piso del ingeniero se compara con nuestro techo por su cota, no por su número.
import {test} from "node:test";
import assert from "node:assert/strict";
import {pisosDelIngeniero, planosPorTitulo} from "../../scripts/agente/calificar-laminas.mjs";

const niv = {techo: 10.32, ultimaLosa: 10.32, entrepisos: [1.62, 4.52, 7.42]};
const plantas = (n) => planosPorTitulo(["PLANO- PLANTA DE LOSA ALIGERADA 3° NIVEL"], n).plantas;

test("la losa sobre el semisótano no cuenta como piso si el techo es la misma losa", () => {
  assert.equal(pisosDelIngeniero(niv, {niveles: 3, techo: 10.57}), 3);
  assert.deepEqual([...plantas(3)], ["losa de techo"]);
});
test("si las cotas no coinciden no se afloja nada", () => {
  assert.equal(pisosDelIngeniero(niv, {niveles: 2, techo: 7.5}), 4);
  assert.deepEqual([...plantas(4)], ["losa de piso 3"]);
});
test("sin semisótano la cuenta es la de siempre", () => {
  assert.equal(pisosDelIngeniero({ultimaLosa: 6, entrepisos: [3]}, {niveles: 1, techo: 6}), 2);
  assert.equal(pisosDelIngeniero(null, {niveles: 1}), 1);
});
