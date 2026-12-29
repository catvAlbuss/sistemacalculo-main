// Causas de error encontradas al comparar el metrado con las planillas del despacho (28/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {quitarTarrajeo, dibujadasConTarrajeo} from '../../resources/js/ingenieria/lectura/tarrajeo.js';
import {zapatasDeCubierta, sinPeldanos, quitarTexturas} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {cimentacionRecomendada, esCubiertaLiviana} from '../../resources/js/ingenieria/agente/consultas.js';

const rect = (x, y, b, h) => ({tipo: 'C1', x, y, b, h, area: b * h, contorno: [{x: x - b / 2, y: y - h / 2}, {x: x + b / 2, y: y - h / 2}, {x: x + b / 2, y: y + h / 2}, {x: x - b / 2, y: y + h / 2}]});

test('tarrajeo: columnas de 0.43 en todo el plano son de 0.40; una L conserva su forma', () => {
  const L = [[0, 0], [1.03, 0], [1.03, 0.33], [0.33, 0.33], [0.33, 0.63], [0, 0.63]].map(([x, y]) => ({x, y}));
  const cols = [rect(5, 0, 0.43, 0.43), rect(10, 0, 0.33, 0.63), rect(15, 0, 0.43, 0.43), {b: 1.03, h: 0.63, contorno: L}, {b: 1.03, h: 0.63, contorno: [...L].reverse()}];
  assert.equal(quitarTarrajeo(cols), 5);
  assert.deepEqual([cols[0].b, cols[0].h, cols[0].area], [0.4, 0.4, 0.16]);
  assert.deepEqual([cols[1].b, cols[1].h], [0.3, 0.6]);
  for (const c of cols.slice(3)) assert.deepEqual([c.b, c.h, c.area], [1, 0.6, 0.39]); // en los dos sentidos del trazo
});

test('tarrajeo: medidas estructurales, mezcladas o pocas columnas no se tocan', () => {
  const buenas = [rect(0, 0, 0.4, 0.4), rect(5, 0, 0.3, 0.6), rect(9, 0, 0.25, 0.25)];
  assert.equal(quitarTarrajeo(buenas), 0);
  assert.equal(buenas[0].b, 0.4);
  assert.equal(dibujadasConTarrajeo([rect(0, 0, 0.43, 0.43), rect(5, 0, 0.4, 0.4), rect(9, 0, 0.3, 0.6)]), false);
  assert.equal(dibujadasConTarrajeo([rect(0, 0, 0.43, 0.43)]), false);
});

test('cubierta de gran luz: una zapata corrida de 3.00 m por línea de columnas, al ras de afuera', () => {
  // Medidas del módulo 12: 13.48 x 5.99 entre caras; el ingeniero, 2 zapatas de 5.99 x 3.00.
  const cols = [rect(0.3, 0.3, 0.6, 0.6), rect(13.18, 0.3, 0.6, 0.6), rect(0.3, 5.69, 0.6, 0.6), rect(13.18, 5.69, 0.6, 0.6)];
  const r = zapatasDeCubierta(cols, cols.map(() => ({pd: 5, pl: 2, ps: 0})), 15);
  assert.equal(r.zapatas.length, 2);
  for (const z of r.zapatas) assert.deepEqual([z.B, z.L, z.columnas.length], [3, 5.99, 2]);
  assert.ok(Math.abs(r.zapatas[0].x0) < 1e-9 && Math.abs(r.zapatas[1].x1 - 13.48) < 1e-9);
  assert.equal(r.zapatas[0].pd, 10);
  // Con carga grande el ancho crece; con luz corta no aplica.
  assert.ok(zapatasDeCubierta(cols, cols.map(() => ({pd: 200, pl: 50, ps: 0})), 15).ancho > 3);
  assert.equal(zapatasDeCubierta([rect(0, 0, 0.3, 0.3), rect(4, 0, 0.3, 0.3), rect(0, 4, 0.3, 0.3), rect(4, 4, 0.3, 0.3)], [], 15), null);
});

test('cubierta liviana: ni en suelo S3 se recomienda platea; un cuarto chico o corregido, sí', () => {
  assert.equal(esCubiertaLiviana({luzMax: 24}, 1, false), true);
  assert.equal(esCubiertaLiviana({luzMax: 4}, 1, false), false);
  assert.equal(esCubiertaLiviana({luzMax: 24}, 2, false), false);
  assert.equal(cimentacionRecomendada(null, 'S3', {techoLiviano: true}).valor, 'zapatas');
  assert.equal(cimentacionRecomendada({valor: 'platea', regla: 'lo corregiste en este mismo plano'}, 'S3', {techoLiviano: true}).valor, 'platea');
});

test('peldaños: franjas de 0.10 muy juntas no son muros; los tabiques de baño sí', () => {
  const franja = (y, largo = 1.56) => ({a: {x: 0, y}, b: {x: largo, y}, d: {x: 1, y: 0}, largo, espesor: 0.1016});
  assert.equal(sinPeldanos(Array.from({length: 9}, (_, i) => franja(i * 0.3))).length, 0);
  assert.equal(sinPeldanos(Array.from({length: 6}, (_, i) => franja(i * 0.95))).length, 6);
  assert.equal(sinPeldanos([franja(0), franja(0.3), franja(0.6)]).length, 3);
});

test('texturas de piso: rayado de rampa y juntas de losetas no son muros; los muros quedan', () => {
  const l = (x0, y0, x1, y1) => ({pts: [{x: x0, y: y0}, {x: x1, y: y1}]});
  const muros = [l(0, 0, 5, 0), l(0, 0.15, 5, 0.15), l(0, 0, 0, 4), l(0.15, 0, 0.15, 4)];
  // Seis cubículos iguales: dos caras a 0.10, cada 0.95 m.
  const tabiques = Array.from({length: 6}, (_, i) => [l(1 + i * 0.95, 2, 1 + i * 0.95, 3.2), l(1.1 + i * 0.95, 2, 1.1 + i * 0.95, 3.2)]).flat();
  const rampa = Array.from({length: 40}, (_, i) => l(10 + i * 0.1016, 0, 10 + i * 0.1016, 1.27));
  const losetas = Array.from({length: 48}, (_, i) => l(20 + (i % 8), Math.floor(i / 8), 20.99 + (i % 8), Math.floor(i / 8)));
  const juntas = Array.from({length: 6}, (_, i) => [l(40 + i, 0, 40 + i, 5), l(40.01 + i, 0, 40.01 + i, 5)]).flat();
  const g = [...muros, ...tabiques, ...rampa, ...losetas, ...juntas];
  assert.equal(quitarTexturas(g), 100);
  assert.deepEqual(g, [...muros, ...tabiques]);
});

test("planta sin su nivel: de dos «Tercer nivel», la que está junto al primero es la del 2°", async () => {
  const {nivelesDeVistas} = await import("../../resources/js/ingenieria/agente/skills/estructuraPlano.js");
  const v = (titulo, x0) => ({titulo, caja: {x0, y0: 0, x1: x0 + 25, y1: 13}});
  const [a, b, c] = [v("Modulo V Primer nivel", 0), v("Modulo V Tercer nivel", 34), v("Modulo V Tercer nivel", 65)];
  const r = nivelesDeVistas([a, c, b], 3);
  assert.deepEqual([r.rangos.get(b).desde, r.rangos.get(c).desde], [2, 3]);
  assert.equal(r.renombradas.length, 1);
  // Con todos los niveles rotulados no se toca nada.
  assert.equal(nivelesDeVistas([a, v("Segundo nivel", 34), c], 3).renombradas.length, 0);
});

const cuadro = (x, y, b = 0.5, h = 0.5) => ({eje: "", contorno: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({x: x + (i * b) / 2, y: y + (j * h) / 2}))});
const eje = (nombre, p, q, inclinado = false) => ({nombre, p: {x: p[0], y: p[1]}, q: {x: q[0], y: q[1]}, inclinado});

test("planta de arriba: el murete del pasillo sale, vuelve la columna que tapaba y el eje torcido se endereza", async () => {
  const {completarPlanta} = await import("../../resources/js/ingenieria/laminas/laminasPlantilla.js");
  const ejes = [eje("1", [0, -2], [0, 9]), eje("2", [5, -2], [5, 9]), eje("3", [10, -2], [10, 9]), eje("A", [-2, 0], [12, 0]), eje("B", [-2, 7], [12, 7])];
  const columnas = [0, 5, 10].flatMap((x) => [cuadro(x, 0), cuadro(x, 7)]);
  const base = {ejes, columnas};
  const arriba = {ejes: ejes.map((e) => (e.nombre === "2" ? {...e, inclinado: true} : e)), columnas: [...columnas.slice(1), cuadro(0, -1.25, 0.16, 2.5)]};
  const r = completarPlanta(arriba, base);
  assert.equal(r.columnas.length, 6);
  assert.ok(Math.min(...r.columnas.flatMap((c) => c.contorno.map((p) => p.y))) > -0.3);
  assert.deepEqual(r.ejes.filter((e) => !e.inclinado).map((e) => e.nombre).sort(), ["1", "2", "3", "A", "B"]);
});

test("los renglones pegados de un corte del despacho quedan separados", async () => {
  const {separarRenglones} = await import("../../resources/js/ingenieria/laminas/detalleBiblioteca.js");
  const t = [{type: "text", value: "N.T.N. = +0.00m", at: [2.324, 0.269], h: 0.05}, {type: "text", value: "Nivel de terreno Nivelado", at: [2.286, 0.323], h: 0.038}];
  separarRenglones(t);
  assert.ok(t[1].at[1] - t[0].at[1] >= 0.044 + 0.024);
  const antes = JSON.stringify(t); separarRenglones(t); assert.equal(JSON.stringify(t), antes);
});
