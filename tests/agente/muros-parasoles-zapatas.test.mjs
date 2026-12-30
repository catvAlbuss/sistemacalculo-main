import test from 'node:test';
import assert from 'node:assert/strict';
import {parasolesEnVista} from '../../resources/js/ingenieria/lectura/parasoles.js';
import {anotaMuroDeConcreto, espesorDeConcreto} from '../../resources/js/ingenieria/lectura/murosConcreto.js';
import {murosDelEdificio, sinAislados} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {detectarEjesNombrados} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {combinarTraslapadas, uniformizarZapatas} from '../../resources/js/ingenieria/diseno/zapata.js';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';
import {armadoDePlaca, medidasDeSeccion, tramosDePlaca} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {espesorDeSeccion} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';

const rect = (x, y, b, h, a = 0, capa = '0') => { const c = Math.cos(a), s = Math.sin(a); return {tipo: 'poli', capa, cerrada: true, puntos: [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]].map(([u, v]) => ({x: x + u * c - v * s, y: y + u * s + v * c}))}; };
const col = (x, y, l = 0.4) => ({x, y, b: l, h: l, contorno: rect(x, y, l, l).puntos});
const linea = (x0, y0, x1, y1, capa) => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const vista = {caja: {x0: 0, y0: 0, x1: 10, y1: 10}};

test('parasoles: láminas de concreto con su acabado, en fila; sin acabado o sueltas no cuentan', () => {
  const fila = Array.from({length: 6}, (_, i) => [rect(-1, 1 + 1.27 * i, 1.07, 0.17, 0.5), rect(-1, 1 + 1.27 * i, 1.1, 0.2, 0.5)]).flat();
  const p = parasolesEnVista(fila, vista);
  assert.equal(p.length, 6);
  assert.deepEqual([p[0].b, p[0].h, p[0].area, p[0].perimetro], [1.07, 0.17, 0.182, 2.48]);
  assert.equal(parasolesEnVista(fila.filter((_, i) => i % 2 === 0), vista).length, 0, 'sin acabado: aluminio');
  assert.equal(parasolesEnVista(fila.slice(0, 4), vista).length, 0, 'dos sueltos no son una fachada');
});

test('muro de concreto: hace falta la nota en la planta y un espesor que no es de ladrillo', () => {
  assert.deepEqual([0.13, 0.16, 0.24, 0.27, 0.2, 0.215, 0.255].map(espesorDeConcreto), [null, null, null, null, 0.2, 0.2, 0.24]);
  const ejes = [{p: {x: 0, y: 0}, q: {x: 10, y: 0}}, {p: {x: 0, y: 0}, q: {x: 0, y: 10}}];
  const nota = (x) => [{tipo: 'texto', texto: 'MURO DE CONTENCION A=0.20M', centro: {x, y: 5}}];
  assert.equal(anotaMuroDeConcreto(nota(5), ejes), true);
  assert.equal(anotaMuroDeConcreto(nota(60), ejes), false, 'la nota está en otra vista');
});

test('la proyección de una viga no es un muro, pero une los tramos de un muro con vanos', () => {
  const columnas = [col(0, 0), col(6, 0), col(0, 5), col(6, 5)];
  const viga = (y) => [linea(0.2, y - 0.15, 5.8, y - 0.15, 'LINEA PROY.'), linea(0.2, y + 0.15, 5.8, y + 0.15, 'LINEA PROY.')];
  const muro = (y, x0, x1) => [linea(x0, y - 0.075, x1, y - 0.075, 'MURO'), linea(x0, y + 0.075, x1, y + 0.075, 'MURO')];
  assert.equal(murosDelEdificio({columnas, items: [...viga(0), ...viga(5)]}).tramos.length, 0);
  const {tramos} = murosDelEdificio({columnas, items: [...viga(0), ...muro(0, 0.2, 2.2), ...muro(0, 4.4, 5.8)]});
  assert.equal(tramos.length, 1);
  assert.ok(Math.abs(tramos[0].largo - 5.6) < 0.05 && Math.abs(tramos[0].espesor - 0.15) < 0.01, JSON.stringify(tramos[0]));
});

test('un mueble suelto no es muro; las oficinas dentro de una nave sí', () => {
  const t = (x0, y0, x1, y1) => ({a: {x: x0, y: y0}, b: {x: x1, y: y1}, largo: Math.hypot(x1 - x0, y1 - y0)});
  const columnas = [col(0, 0), col(20, 0)], fachada = t(0.2, 0, 19.8, 0);
  assert.equal(sinAislados([fachada, t(5, 4, 9, 4), t(5, 5, 9, 5)], columnas).length, 1);
  assert.equal(sinAislados([fachada, t(5, 4, 11, 4), t(5, 4, 5, 9), t(11, 4, 11, 9)], columnas).length, 4);
});

test('un eje dibujado como polilínea abierta también se lee', () => {
  const b = (n, x, y) => [{tipo: 'circulo', capa: 'EJES', centro: {x, y}, radio: 0.25}, {tipo: 'texto', capa: 'EJES', texto: n, alto: 0.2, centro: {x, y}}];
  const items = [...b('1', 0, 5), ...b('1', 20, 5), ...b('A', 5, 0), ...b('A', 5, 20), linea(5, 0.25, 5, 19.75, 'EJES'),
    {tipo: 'poli', capa: 'EJES', cerrada: false, puntos: [{x: 19.75, y: 5}, {x: 19.25, y: 5}, {x: 6, y: 5}]}];
  assert.deepEqual(detectarEjesNombrados(items).map((e) => e.nombre).sort(), ['1', 'A']);
});

test('zapatas en pocos tipos, nunca con menos área que la que pide la carga; las muy cercanas se combinan', () => {
  const columnas = [col(0, 0), col(5, 0), {...col(10, 0), contorno: rect(10, 0, 0.8, 0.3).puntos}];
  const z = (x, B, L = B) => ({B, L, x0: x - B / 2, x1: x + B / 2, y0: -L / 2, y1: L / 2});
  const zs = [z(0, 0.95), z(5, 1.95), z(10, 1.6)], areas = zs.map((q) => q.B * q.L);
  uniformizarZapatas(zs, columnas, {pisos: 2, criterio: CRITERIOS.zapatasUniformes});
  assert.deepEqual(zs.map((q) => [q.B, q.L]), [[1.5, 1.5], [2.1, 2.1], [2.2, 1.2]]);
  zs.forEach((q, i) => assert.ok(q.B * q.L >= areas[i] - 1e-6));
  const par = [z(0, 1.5), z(1.7, 1.5)], cs = [col(0, 0), col(1.7, 0)];
  assert.equal(combinarTraslapadas(par, cs).length, 2);
  assert.equal(combinarTraslapadas(par, cs, {luz: 0.3}).length, 1);
});

test('metrado: parasoles y muro de concreto van en placas, con su cimiento y sus dos mallas', () => {
  const base = {niveles: 2, entrepisos: [3.4], techo: 6.8, columnas: [], vigas: [], cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, zapatas: []},
    cimientoCorrido: {ancho: 0.4, alto: 0.7, tramos: [{largo: 10, cimiento: 10, espesor: 0.2, concreto: 0.2, eje: 'Z'}, {largo: 5, cimiento: 5, espesor: 0.13, eje: 'A'}]}};
  const m = metradoEstructuras({...base, parasoles: Array.from({length: 4}, () => ({b: 1.07, h: 0.17, area: 0.182, perimetro: 2.48}))});
  const p = (item) => m.partidas.find((q) => q.item === item);
  const alto = 0.9 + 6.8, muro = 0.9 + 3.4;
  assert.ok(Math.abs(p('02.03.05.01.01').total - (4 * 0.182 * alto + 10 * 0.2 * muro)) < 0.02);
  assert.ok(Math.abs(p('02.03.05.01.02').total - (4 * 2.48 * alto + 2 * 10 * muro)) < 0.05);
  assert.ok(p('02.03.05.01.03').filas.some((f) => /C-Z: longitudinal 12Ø5\/8"/.test(f.descripcion)));
  assert.equal(p('02.03.05.01.03').filas.filter((f) => /Muro de concreto eje Z/.test(f.descripcion)).length, 2);
  assert.ok(Math.abs(p('02.02.03.01').total - (15 * 0.4 * 0.7 + 4 * 1.07 * 0.8)) < 0.02);
});

test('placa con un ala inclinada: las dos alas llevan acero, dentro del concreto, y su medida es la de las alas', () => {
  // La PL1 de una fachada en diagonal: ala de 1.20 a 22.6° y ala vertical de 1.20, de 0.30.
  const t = 0.3, a = (-22.6 * Math.PI) / 180, u = {x: Math.cos(a), y: Math.sin(a)}, n = {x: Math.sin(a), y: -Math.cos(a)};
  const B = {x: 0, y: 0}, A = {x: -1.2 * u.x, y: -1.2 * u.y}, A2 = {x: A.x + t * n.x, y: A.y + t * n.y};
  const s = (-t - A2.x) / u.x, I = {x: -t, y: A2.y + s * u.y};
  const contorno = [A, B, {x: 0, y: -1.2}, {x: -t, y: -1.2}, I, A2];
  const area = Math.abs(contorno.reduce((m, p, i) => { const q = contorno[(i + 1) % 6]; return m + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const b = Math.round(-A2.x * 100) / 100, h = Math.round((A.y + 1.2) * 100) / 100;
  const c = {forma: 'L', b, h, area, contorno, clase: 'placa', espesor: espesorDeSeccion({forma: 'L', b, h, area, contorno})};
  assert.equal(c.espesor, 0.3);
  assert.equal(tramosDePlaca(contorno, t).length, 2);
  assert.equal(medidasDeSeccion(c), '1.20x1.20x0.30m');
  const {barrasNucleo, barrasAlma} = armadoDePlaca(c, {recubrimiento: 0.04, estribo: '3/8"'});
  const barras = [...barrasNucleo, ...barrasAlma];
  assert.ok(barras.filter((p) => p.x < -0.45).length >= 8, 'el ala inclinada lleva sus varillas');
  const al = (p, q, r) => { const L = Math.hypot(r.x - q.x, r.y - q.y), k = Math.max(0, Math.min(1, ((p.x - q.x) * (r.x - q.x) + (p.y - q.y) * (r.y - q.y)) / L ** 2)); return Math.hypot(p.x - q.x - k * (r.x - q.x), p.y - q.y - k * (r.y - q.y)); };
  for (const p of barras) contorno.forEach((q, i) => assert.ok(al(p, q, contorno[(i + 1) % 6]) >= 0.04, `varilla a menos de 4 cm de la cara: ${JSON.stringify(p)}`));
});
