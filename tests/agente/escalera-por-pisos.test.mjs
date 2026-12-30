// Un juego de detalles por cada altura de piso; solo el que nace en el terreno lleva cimiento.
import {test} from "node:test";
import assert from "node:assert/strict";
import {notasTecnicas} from "../../resources/js/ingenieria/laminas/formatoDespacho.js";
import {escaleraDelEdificio} from "../../resources/js/ingenieria/planos/escaleraPlano.js";

const esc = {tramos: [{peldanos: 7, ancho: 1.2, huella: 0.28}, {peldanos: 7, ancho: 1.2, huella: 0.28}]};
const textos = (g) => g.tramos.flatMap((t) => t.contenido.primitivas.filter((p) => p.type === "text").map((p) => p.value)).join(" ");
const cimientos = (E) => E.partes.filter((p) => /^Cimiento/.test(p.nombre));

test("primer piso más alto: su propio detalle con cimiento, y el típico en la losa", () => {
  const E = escaleraDelEdificio(esc, [4.57, 7.47, 10.37]);
  assert.equal(E.grupos.length, 2);
  assert.deepEqual(E.tipico.pisos, [2, 3]);
  const primero = E.grupos.find((g) => g.pisos.includes(1));
  assert.ok(Math.abs(primero.dim.contrapasos * primero.dim.cpExacto - 4.57) < 1e-9);
  assert.match(textos(primero), /CIMIENTO|CONCRETO/i);
  assert.match(E.tipico.tramos[0].contenido.titulo, /TÍPICA/);
  assert.equal(cimientos(E).length, 1);
  assert.ok(E.supuestos.some((s) => /4\.57 m de alto/.test(s)));
});

test("todos los pisos iguales: un solo juego", () => {
  const E = escaleraDelEdificio(esc, [2.9, 5.8, 8.7]);
  assert.equal(E.grupos.length, 1);
  assert.equal(cimientos(E).length, 1);
});

test("primer piso sobre semisótano: se mide desde su losa, sin cimiento, y se dice", () => {
  const E = escaleraDelEdificio(esc, [4.57, 7.47, 10.37], {base: 1.67});
  assert.equal(E.grupos.length, 1);
  assert.ok(Math.abs(E.tipico.altura - 2.9) < 1e-9);
  assert.equal(cimientos(E).length, 0);
  assert.ok(E.supuestos.some((s) => /semisótano/.test(s)));
  assert.ok(E.supuestos.some((s) => /16 contrapasos \(0\.181 m\) y se usan/.test(s)));
});

test("con la cota del semisótano, el tramo que sube al primer piso lleva su detalle", () => {
  const E = escaleraDelEdificio(esc, [4.57, 7.47], {base: 1.67, bajo: {nombre: "SEMISÓTANO", cota: -1.75}});
  const g = E.grupos.find((x) => x.nombre);
  assert.ok(Math.abs(g.altura - 3.42) < 1e-9);
  assert.equal(g.dim.nTramos, 2, "otra vuelta dejaría menos de 2.10 m libres");
  assert.match(g.tramos[0].contenido.titulo, /SEMISÓTANO/);
  assert.match(E.tipico.tramos[0].contenido.titulo, /1° Y 2° PISO/);
  assert.match(textos(g), /NPT -1\.75/);
  assert.doesNotMatch(textos(g), /\+-/);
  assert.equal(cimientos(E).length, 0);
});

test("descanso: nunca menor que el ancho del tramo; si la caja no lo da, conflicto escrito; lo que no se lee, se dice", () => {
  const caja = (v1) => ({...esc, marchaU: false, u0: 0, u1: 2.4, v0: 0, v1});
  const bien = escaleraDelEdificio(caja(3.6), [2.9, 5.8]);
  assert.ok(!bien.supuestos.some((s) => /CONFLICTO/.test(s)));
  const mal = escaleraDelEdificio(caja(3.0), [2.9, 5.8]);
  assert.ok(mal.tipico.dim.descanso >= mal.tipico.dim.ancho);
  assert.ok(mal.supuestos.some((s) => /CONFLICTO, escalera/.test(s)));
  const hondo = escaleraDelEdificio(esc, [4.57, 7.47], {base: 1.67, bajo: {nombre: "SEMISÓTANO", cota: -1.75}, masAbajo: [{nombre: "SÓTANO", cota: -4.55}]});
  assert.ok(hondo.supuestos.some((s) => /sótano al semisótano: SIN DIBUJAR/.test(s)));
});

test("la lámina lleva todos los supuestos, con los conflictos primero", () => {
  const n = JSON.stringify(notasTecnicas({supuestos: [...Array.from({length: 10}, (_, i) => `Supuesto número ${i}`), "CONFLICTO: algo"]}));
  for (let i = 0; i < 10; i++) assert.ok(n.includes(`Supuesto número ${i}`));
  assert.ok(n.indexOf("CONFLICTO") < n.indexOf("Supuesto número 0"));
});
