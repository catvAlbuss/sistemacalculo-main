import test from "node:test";
import assert from "node:assert/strict";
import {estadoDeUso} from "../../resources/js/ingenieria/agente/estadoDeUso.js";

const de = (modelo) => JSON.stringify(estadoDeUso({modelo, datos: {hz: "0.6", df: "2.00"}}));
const base = {cimentacion: {tipo: "zapatas", hz: 0.6, df: 2}};

test("cimentación por encima del piso del sótano: no cumple y lo dice", () => {
  assert.match(de({...base, sotanos: [{nombre: "Sótano", cota: -4.55}]}), /por encima del piso más profundo \(-4\.55 m\)/);
  assert.doesNotMatch(de({...base, cimentacion: {...base.cimentacion, df: 6}, sotanos: [{nombre: "Sótano", cota: -4.55}]}), /por encima del piso más profundo/);
  assert.doesNotMatch(de(base), /por encima del piso|Huecos de las losas/);
});

test("los huecos sobre el sótano siguen por confirmar aunque el muro y los pórticos estén resueltos", () => {
  assert.match(de({...base, muroSotano: {porVerificar: false}, sotanos: [{nombre: "Sótano", cota: -1}]}), /Huecos de las losas sobre sótanos/);
});
