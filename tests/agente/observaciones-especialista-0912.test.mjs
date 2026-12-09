// Observaciones del especialista del 09/12/2026 sobre las láminas de un plano nuevo:
// nombre de la viga dentro de la viga y en todos sus tramos, tabiquería lineal sin ventanas,
// zapata aislada antes que platea fuera de suelo blando y cotas del sobrecimiento en los cortes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rotularVigasDentro, planoAligerado} from '../../resources/js/ingenieria/planos/aligeradoPlano.js';
import {murosLineales} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {cimentacionRecomendada} from '../../resources/js/ingenieria/agente/consultas.js';
import {adaptarCorte} from '../../resources/js/ingenieria/laminas/detalleBiblioteca.js';
import {anchoSobrecimiento} from '../../resources/js/ingenieria/laminas/corteCimiento.js';

const col = (x, y, b = 0.3) => ({x, y, contorno: [{x: x - b / 2, y: y - b / 2}, {x: x + b / 2, y: y - b / 2}, {x: x + b / 2, y: y + b / 2}, {x: x - b / 2, y: y + b / 2}]});

test('el nombre de la viga va dentro de la viga, en cada tramo y fuera de la línea del eje', () => {
  const c = [col(0, 0), col(4, 0), col(9, 0)];
  const tramo = (A, B) => ({a: {x: A.x, y: 0}, b: {x: B.x, y: 0}, desde: A, hasta: B, eje: '1'});
  const prims = rotularVigasDentro([tramo(c[0], c[1]), tramo(c[1], c[2])], 'VIGAS', 'V(0.30x0.40)', 0.3, 0.25, [{p: {x: -1, y: 0}, q: {x: 10, y: 0}}]);
  assert.equal(prims.length, 2, 'un rótulo por tramo');
  for (const [i, t] of prims.entries()) {
    const [x, y] = t.at;
    assert.ok(Math.abs(y) < 0.15 - t.h / 2 + 1e-9, 'dentro del ancho de la viga');
    assert.ok(Math.abs(y) >= t.h / 2 - 1e-9, 'la línea del eje no lo tacha');
    assert.ok(x > c[i].x + 0.15 && x < c[i + 1].x - 0.15, 'en la luz libre de su tramo');
  }
});

test('tabiquería lineal: un muro con ventanas y puertas sale continuo, con el espesor del muro', () => {
  const t = (x0, x1, e = 0.15) => ({a: {x: x0, y: 2}, b: {x: x1, y: 2}, d: {x: 1, y: 0}, largo: x1 - x0, espesor: e});
  // Muro de 0 a 10 con una ventana (2.0–3.2) dibujada como tramo de otro espesor y una puerta (6.0–6.9).
  const muros = murosLineales([t(0, 2), t(2, 3.2, 0.1), t(3.2, 6), t(6.9, 10), {...t(0, 3), a: {x: 0, y: 6}, b: {x: 3, y: 6}}]);
  const enY2 = muros.filter((m) => Math.abs(m.a.y - 2) < 0.05);
  assert.equal(enY2.length, 1, 'un solo muro en la recta');
  assert.equal(Math.round(enY2[0].largo * 100), 1000);
  assert.equal(enY2[0].espesor, 0.15, 'el espesor del tramo más largo, no el de la ventana');
  assert.equal(muros.length, 2, 'el muro de otra recta sigue aparte');
  // Un muro dibujado de b a a (al revés) se une igual.
  assert.equal(murosLineales([t(0, 2), {...t(2.5, 5), a: {x: 5, y: 2}, b: {x: 2.5, y: 2}, d: {x: -1, y: 0}}]).length, 1);
});

test('fuera de suelo blando se busca primero zapata aislada; en S3/S4 platea; lo corregido en el plano manda', () => {
  assert.equal(cimentacionRecomendada(null, 'S2').valor, 'zapatas');
  assert.equal(cimentacionRecomendada({valor: 'platea', confianza: 0.7, ingeniero: 'Confianza baja'}, 'S1').valor, 'zapatas');
  assert.equal(cimentacionRecomendada(null, 'S3').valor, 'platea');
  assert.equal(cimentacionRecomendada({valor: 'platea', confianza: 0.95, regla: 'lo corregiste en este mismo plano'}, 'S2').valor, 'platea');
});

test('el corte de cimiento del despacho lleva las cotas del cimiento y del sobrecimiento de ESTE proyecto', () => {
  const linea = (capa, a, b) => ({tipo: 'linea', capa, puntos: [{x: a[0], y: a[1]}, {x: b[0], y: b[1]}]});
  const texto = (x, y, t) => ({tipo: 'texto', capa: '.D1 Texto', centro: {x, y}, texto: t, alto: 0.08});
  const C = '.N1 Cimiento Corrido';
  // Cimiento 0.60 x 0.80 con el muro de 0.13 al borde (como el corte del despacho) y sobrecimiento hasta +0.45.
  const pieza = {
    tipo: 'corte_cimiento', titulo: 'CORTE 2-2', niveles: [{sigla: 'NFC', cota: -0.8, y: -0.8}, {sigla: 'NPT', cota: 0.15, y: 0.15}],
    entidades: [
      linea(C, [0, -0.8], [2.4, -0.8]), linea(C, [1.0, -0.8], [1.0, 0]), linea(C, [1.6, -0.8], [1.6, 0]), linea(C, [1.0, 0], [1.6, 0]),
      linea(C, [1.0, 0.45], [1.13, 0.45]), linea('muro', [1.0, 0], [1.0, 2.0]), linea('muro', [1.13, 0], [1.13, 2.0]),
      texto(2.0, -0.7, 'N.F.C. = -0.80m'), texto(0.5, 0.6, 'INTERIOR'), texto(1.2, -1.4, 'CORTE 2-2'),
    ],
  };
  const {contenido} = adaptarCorte(pieza, {numero: 2, ancho: 0.4, peralte: 0.8, cotaFondo: -0.8, espesorMuro: anchoSobrecimiento(0.25)});
  const t = contenido.primitivas.filter((p) => p.type === 'text').map((p) => p.value);
  for (const v of ['.40', '.80', '.24', '.16', '.45']) assert.ok(t.includes(v), `cota ${v} (hay ${t.join(' | ')})`);
  assert.equal(anchoSobrecimiento(0.15), 0.13, 'muro de soga');
  assert.equal(anchoSobrecimiento(0.3), 0.24, 'muro de cabeza');
});

test('viguetas: el mismo bastón (barra y largo ln/3 de la mayor luz) en todos los apoyos de la fila', () => {
  const ejes = [...[0, 4, 8.5].map((x, i) => ({nombre: 'ABC'[i], p: {x, y: -1}, q: {x, y: 7}})), ...[0, 6].map((y, j) => ({nombre: String(j + 1), p: {x: -1, y}, q: {x: 9.5, y}}))];
  const columnas = [0, 4, 8.5].flatMap((x, i) => [0, 6].map((y, j) => ({...col(x, y, 0.4), id: `${i}${j}`, tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, b: 0.4, h: 0.4, area: 0.16, at: 12, forma: 'rectangular', clase: 'columna', nodo: {x, y}})));
  const p = planoAligerado({lectura: {columnas, ejes, columnetas: []}, alero: 0, cargas: {cm: () => 0.5, cv: 0.2}});
  const sup = p.modelo.losa.panos.flatMap((q) => q.armado?.superior ?? []);
  assert.ok(sup.length >= 4, 'bastones en los dos paños');
  assert.equal(new Set(sup.map((b) => `${b.n}Ø${b.d} ${b.largo}`)).size, 1, `iguales: ${sup.map((b) => `${b.n}Ø${b.d} ${b.largo}`).join(', ')}`);
  const lnMayor = Math.max(...p.modelo.losa.panos.map((q) => q.luz)) - 0.25;
  assert.ok(sup[0].largo >= lnMayor / 3, 'ln/3 de la mayor luz libre, desde la cara');
});
