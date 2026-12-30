import test from "node:test";
import assert from "node:assert/strict";
import {unificarNombresDeVigas} from "../../resources/js/ingenieria/planos/aligeradoPlano.js";
import {notasTecnicas} from "../../resources/js/ingenieria/laminas/formatoDespacho.js";

const v = (tipo, b, h) => ({tipo, b, h});

test("dos secciones nunca comparten nombre y una sección no tiene dos (ILO 5)", () => {
  const piso = [v("V-101", 0.3, 0.4), v("VCH", 0.2, 0.2)], techo = [v("V-101", 0.3, 1), v("V-102", 0.3, 0.9), v("V-103", 0.3, 0.4)];
  unificarNombresDeVigas([piso, techo]);
  assert.equal(piso[0].tipo, techo[2].tipo);
  assert.equal(new Set(techo.map((q) => q.tipo)).size, 3);
  assert.equal(piso[1].tipo, "VCH");
});

test("si los nombres ya son únicos no se renumera", () => {
  const piso = [v("V-102", 0.3, 0.5)], techo = [v("V-101", 0.3, 0.6), v("V-102", 0.3, 0.5)];
  unificarNombresDeVigas([piso, techo]);
  assert.deepEqual([...piso, ...techo].map((q) => q.tipo), ["V-102", "V-101", "V-102"]);
});

test("con placas y sin análisis, el Ro de pórticos sale por confirmar", () => {
  assert.match(JSON.stringify(notasTecnicas({conPlacas: true})), /CON PLACAS, POR CONFIRMAR: dual 7, muros 6/);
  assert.doesNotMatch(JSON.stringify(notasTecnicas({})), /CON PLACAS/);
});
