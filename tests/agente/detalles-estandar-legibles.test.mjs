// Detalles estándar del despacho legibles en la lámina (observación del ingeniero, 08/12: «falta más
// presentación»; el detalle de tabiquería dejaba 8 pares de textos encimados en el módulo 8).
import test from 'node:test';
import assert from 'node:assert/strict';
import {contenidoEstandar, LETRA_FINAL} from '../../resources/js/ingenieria/laminas/detallesEstandar.js';
import {cajaTexto, seEncima, desencimarTextos} from '../../resources/js/ingenieria/laminas/cajasTexto.js';

const NOTA = 'ANTES DE VACIAR EL CONCRETO LIMPIAR BIEN LOS DIENTES EVITANDO LA FORMACIÓN DE REBABAS Y DE CANGREJERAS';
const MURO = 'MURO DE LADRILLO King Kong APAREJO DE SOGA';
// Pieza sintética como la del ingeniero: tres paños de 1 m con la misma nota larga arriba, un rótulo de
// muro a cada lado del rótulo vertical de la columna, letras de 0.6 mm y un título más ancho que el dibujo.
function pieza() {
  const entidades = [];
  for (let k = 0; k < 3; k++) {
    const x = k * 1.0;
    entidades.push({tipo: 'poli', capa: '0', puntos: [{x, y: 0.2}, {x: x + 0.9, y: 0.2}, {x: x + 0.9, y: 1.2}, {x, y: 1.2}], cerrada: true});
    entidades.push({tipo: 'texto', capa: 'ACOTACIONES', centro: {x: x + 0.05, y: 1.4}, texto: NOTA, alto: 0.015, ancla: 1});
    entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: x + 0.25, y: 0.7}, texto: MURO, alto: 0.014, ancla: 8});
    entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: x + 0.45, y: 0.3}, texto: 'COLUMNA DE AMARRE', alto: 0.016, ancla: 7, rot: 90});
    entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: x + 0.66, y: 0.7}, texto: MURO, alto: 0.014, ancla: 8});
  }
  entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: 0.5, y: 0.1}, texto: 'DETALLE TÍPICO PARA REFUERZO DE TABIQUERÍA ESCALA: 1/25', alto: 0.05, ancla: 1});
  return {titulo: 'DETALLE TÍPICO PARA REFUERZO DE TABIQUERÍA', entidades, parametros: {clave: 'tabiqueria', factor: 2, caja: {x0: 0, y0: 0, x1: 2.9, y1: 1.6}}};
}
// Pares encimados como los mide la revisión de la lámina, con la letra con que quedan.
function pares(c) {
  const letra = LETRA_FINAL / (c.nominal ?? 1);
  const cajas = c.primitivas.filter((p) => p.type === 'text').map((p) => cajaTexto({dxfTypeName: 'MTEXT', contents: p.value, height: Math.max(p.h, letra),
    location: {x: p.at[0], y: p.at[1]}, attachmentPoint: p.ancla ?? 5, rotation: ((p.rot ?? 0) * Math.PI) / 180})).filter(Boolean);
  let n = 0;
  for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) if (seEncima(cajas[i], cajas[j])) n++;
  return n;
}

test('a standard detail comes out with no overlapping text at the sheet letter size, at the smallest scale that allows it', () => {
  const c = contenidoEstandar(pieza(), {});
  assert.ok(c, 'the detail is drawn');
  assert.equal(pares(c), 0);
  assert.ok([1, 1.25, 50 / 35, 50 / 30, 2].includes(c.nominal), `standard scale, got ${c.nominal}`);
  // Los textos ya traen el alto final: la caja que reserva la composición es la real.
  for (const p of c.primitivas.filter((q) => q.type === 'text')) assert.ok(p.h >= LETRA_FINAL / c.nominal - 1e-3, p.value);
  // El título va entero, en uno o más renglones; que no se encime ya lo comprueba pares().
  assert.equal(c.primitivas.find((p) => /^DETALLE/.test(p.value)).value.replace(/\\P/g, ' ').replace(/\s+/g, ' ').trim(), 'DETALLE TÍPICO PARA REFUERZO DE TABIQUERÍA');
  // La nota larga repetida en cada paño también.
  assert.ok(c.primitivas.filter((p) => /^ANTES DE VACIAR/.test(p.value)).every((p) => /\\P/.test(p.value)));
});

test('a label still overlapping after splitting moves aside or up until it is free', () => {
  const p = pieza();
  // Un rótulo repetido en el mismo punto (pasa en los bloques copiados del ingeniero).
  p.entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: 0.25, y: 0.7}, texto: MURO, alto: 0.014, ancla: 8});
  const c = contenidoEstandar(p, {});
  assert.ok(c);
  assert.equal(pares(c), 0);
});

test('the final sheet check splits a long one-line note that overlaps before shrinking any letter', () => {
  const mk = (x, c) => ({dxfTypeName: 'MTEXT', contents: c, height: 0.037, location: {x, y: 1581.3}, attachmentPoint: 8, layer: 'Texto'});
  const es = [mk(3794.7, MURO), mk(3795.55, 'MURO DE LADRILLO King\\PKong APAREJO DE SOGA')];
  assert.ok(seEncima(cajaTexto(es[0]), cajaTexto(es[1])));
  const r = desencimarTextos(es);
  assert.equal(r.quedan, 0);
  assert.match(es[0].contents, /\\P/);
  assert.equal(es[0].height, 0.037, 'split, not shrunk');
});

test('a leftover strip of the neighbouring panel is removed, the title and long notes stay', () => {
  const p = pieza(), textos = (c) => c.primitivas.filter((q) => q.type === 'text' && /^MURO/.test(q.value)).length;
  // Hiladas de ladrillo: el detalle real tiene más de cien trazos.
  for (let k = 0; k < 3; k++) for (let j = 1; j < 14; j++) p.entidades.push({tipo: 'poli', capa: '0', puntos: [{x: k, y: 0.2 + j * 0.07}, {x: k + 0.9, y: 0.2 + j * 0.07}], cerrada: false});
  const antes = contenidoEstandar(p, {}), xs = (c) => Math.max(...c.primitivas.flatMap((q) => (q.points ?? (q.a ? [q.a, q.b] : [])).map((a) => a[0])));
  // Una raya del paño que cortó el recorte y su rótulo repetido, separados del detalle (módulo 14 de Vinchos).
  p.entidades.push({tipo: 'poli', capa: '0', puntos: [{x: 3.02, y: 0.2}, {x: 3.02, y: 1.2}], cerrada: false});
  p.entidades.push({tipo: 'texto', capa: 'TEXTO', centro: {x: 3.1, y: 0.7}, texto: MURO, alto: 0.014, ancla: 8});
  p.parametros.caja = {...p.parametros.caja, x1: Math.max(p.parametros.caja.x1, 3.15)};
  const c = contenidoEstandar(p, {});
  assert.equal(textos(c), textos(antes));
  assert.ok(Math.abs((xs(c) - xs(antes))) < 0.02);
  assert.ok(c.primitivas.some((q) => q.type === 'text' && /^DETALLE/.test(q.value)));
});
