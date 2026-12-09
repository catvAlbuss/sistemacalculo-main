// Observación del ingeniero (08/12): acero de zapatas y platea dibujado, y cortes de vigas con su acero.
import {test} from "node:test";
import assert from "node:assert/strict";
import {detalleZapata, detallePlatea, leerAcero} from "../../resources/js/ingenieria/laminas/detallesTipicos.js";
import {cortesVigas, numeracionCortes} from "../../resources/js/ingenieria/laminas/cuadroColumnas.js";
import {L} from "../../resources/js/ingenieria/cad/primitives.js";

const textos = (c) => c.primitivas.filter((p) => p.type === "text").map((p) => p.value);
const Z1 = {tipo: "Z1", B: 1.8, L: 1.6, h: 0.6, x: 'Ø5/8" @0.20', y: 'Ø1/2" @0.15'};

test("leerAcero entiende el texto del cuadro de zapatas", () => {
  assert.deepEqual(leerAcero('Ø5/8" @0.20'), {barra: '5/8"', db: 0.01588, sep: 0.2});
  assert.equal(leerAcero("—"), null);
});

test("detalle de zapata: corte y planta con la barra y separación del diseño", () => {
  const d = detalleZapata({hz: 0.6, df: 1.8, tipo: Z1, columna: {b: 0.3, h: 0.5}});
  assert.match(d.titulo, /^DETALLE DE ZAPATA Z1 \(1\.80x1\.60, h=0\.60\)$/);
  const t = textos(d);
  assert.ok(t.some((x) => /Ø5\/8" @0\.20 EN B/.test(x)), "acero en B");
  assert.ok(t.some((x) => /Ø1\/2" @0\.15 EN L/.test(x)), "acero en L");
  assert.ok(t.includes("CORTE A-A") && t.includes("PLANTA Z1"));
  assert.ok(t.some((x) => /N\.F\.Z\. -1\.80/.test(x)));
  // En planta: barras en B a 0.20 dentro de L = 1.60 (menos recubrimientos) y en L a 0.15 dentro de B.
  const malla = d.primitivas.filter((p) => p.type === "line" && p.layer === L.ESTRIBOS);
  const horizontales = malla.filter((p) => Math.abs(p.a[1] - p.b[1]) < 1e-9 && Math.abs(p.b[0] - p.a[0]) > 1).length;
  const verticales = malla.filter((p) => Math.abs(p.a[0] - p.b[0]) < 1e-9 && Math.abs(p.b[1] - p.a[1]) > 1).length;
  assert.equal(horizontales, Math.floor((1.6 - 0.15) / 0.2) + 1);
  assert.equal(verticales, Math.floor((1.8 - 0.15) / 0.15) + 1);
});

test("detalle de zapata con acero superior lo rotula", () => {
  const d = detalleZapata({tipo: {...Z1, superior: 'Ø5/8" @0.25 en x'}});
  assert.ok(textos(d).some((x) => /Ø5\/8" @0\.25 SUPERIOR/.test(x)));
});

test("zapata grande: la planta dibuja una franja, no cientos de barras", () => {
  const d = detalleZapata({tipo: {tipo: "Z5", B: 5.05, L: 4.6, h: 0.7, x: 'Ø5/8" @0.10', y: 'Ø5/8" @0.10'}});
  const lineas = d.primitivas.filter((p) => p.type === "line" && p.layer === L.ESTRIBOS).length;
  assert.ok(lineas < 40, `${lineas} barras dibujadas`);
});

test("sin tipo queda el corte típico de siempre", () => {
  assert.equal(detalleZapata({hz: 0.6, df: 1.5}).titulo, "DETALLE TÍPICO DE ZAPATA");
});

test("detalle de platea: malla superior e inferior con la barra pedida", () => {
  const d = detallePlatea({hz: 0.8, df: 2, malla: {barra: '3/4"', sep: 0.15}});
  assert.match(d.titulo, /PLATEA Hz=0\.80 m/);
  const t = textos(d);
  assert.ok(t.some((x) => /Ø3\/4" @0\.15 SUPERIOR/.test(x)) && t.some((x) => /Ø3\/4" @0\.15 INFERIOR/.test(x)));
});

test("cortes de vigas: 1-1 en el apoyo con bastones superiores y 2-2 al centro con los inferiores", () => {
  const g = (n, barra = '5/8"', largo = 1.2) => ({n, barra, As: n * 1.99, largo});
  const armado = {corridas: {n: 2, barra: '5/8"'}, sup: {izq: g(2), der: g(1)}, inf: {izq: g(0), med: g(1, '1/2"'), der: g(0)}};
  const r = cortesVigas([{b: 0.3, h: 0.6, tipo: "V-101", armado}], {diseno: {"0.30x0.60": {estribo: '3/8"', distribucion: "1@0.05, 10@0.10, Rto.@0.25 C/E"}}});
  assert.ok(r);
  assert.equal(r.contenido.titulo, "CORTES DE VIGAS");
  assert.deepEqual(r.filas[0].cortes, ['1-1: sup 2Ø5/8" + 2Ø5/8", inf 2Ø5/8"', '2-2: sup 2Ø5/8", inf 2Ø5/8" + 1Ø1/2"']);
  const t = textos(r.contenido);
  assert.ok(t.includes("CORTE 1-1") && t.includes("CORTE 2-2"));
});

// Ingeniero del cliente (09/12): toda viga lleva su corte; si el acero no cambia a lo largo del tramo, es un
// solo corte para todo el tramo y las marcas del pórtico son «1 · 1 · 1»; si cambia, «1 · 2 · 1».
test("cortes de vigas: sin bastones, un solo corte para todo el tramo; con bastones, apoyo y centro", () => {
  const g0 = {n: 0, barra: '5/8"', As: 0, largo: 0};
  const sin = {corridas: {n: 2, barra: '5/8"'}, sup: {izq: g0, der: g0}, inf: {izq: g0, med: g0, der: g0}};
  const bast = {n: 2, barra: '3/4"', As: 5.7, largo: 1.5};
  const con = {corridas: {n: 2, barra: '5/8"'}, sup: {izq: bast, der: g0}, inf: {izq: g0, med: bast, der: g0}};
  const r = numeracionCortes([{b: 0.3, h: 0.6, armado: con}, {b: 0.25, h: 0.4, armado: sin}]);
  assert.deepEqual(r.porSeccion.get("0.30x0.60"), {apoyo: "1", centro: "2"});
  assert.deepEqual(r.porSeccion.get("0.25x0.40"), {apoyo: "3", centro: "3"});
  const textos = cortesVigas([{b: 0.25, h: 0.4, armado: sin}]).contenido.primitivas.map((p) => p.text ?? p.texto ?? p.value);
  assert.ok(textos.includes("CORTE 1-1") && textos.includes("TODO EL TRAMO") && !textos.includes("CORTE 2-2"));
});
