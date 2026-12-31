// Paquete de detalles genéricos del despacho (losa maciza, ganchos) y su composición como la del
// ingeniero: cada detalle en la lámina de su familia y las tablas generales repetidas en cada lámina.
import test from 'node:test';
import assert from 'node:assert/strict';
import {contenidoEstandar, detallesEstandar, FAMILIA_ESTANDAR, GENERAL_ESTANDAR} from '../../resources/js/ingenieria/laminas/detallesEstandar.js';
import {componerPaqueteLaminas} from '../../resources/js/ingenieria/laminas/componerPaquete.js';
import {claveEstandar} from '../../scripts/agente/extraer-biblioteca.mjs';

const linea = (x0, y0, x1, y1) => ({tipo: 'linea', capa: 'T', puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const texto = (x, y, t, alto = 0.05) => ({tipo: 'texto', capa: 'T', centro: {x, y}, alto, texto: t});
const pieza = (clave, titulo, textos = [], {w = 4, h = 2, factor = 2} = {}) => ({
  tipo: 'estandar', titulo, parametros: {clave, factor, caja: {x0: 0, y0: 0, x1: w, y1: h}},
  entidades: [...Array.from({length: 12}, (_, i) => linea(0, (i * h) / 12, w, (i * h) / 12)), ...textos],
});

test('la biblioteca reconoce los detalles de losa maciza y las tablas de ganchos por su título', () => {
  assert.equal(claveEstandar('DETALLE ISOMÉTRICO DE LOSA MACIZA H=0.25'), 'isometrico_maciza');
  assert.equal(claveEstandar('DETALLE DE RECUBRIMIENTOS EN ENCUENTRO VIGA LOSA MACIZA'), 'recubrimientos_maciza');
  assert.equal(claveEstandar('DETALLE DE RECUBRIMIENTOS EN ENCUENTRO VIGA LOSA'), 'recubrimientos');
  assert.equal(claveEstandar('GANCHOS A 180º'), 'ganchos');
  assert.equal(claveEstandar('GANCHOS A 90º'), null); // la pieza es una: se reconoce por la primera tabla
  for (const c of ['isometrico_maciza', 'recubrimientos_maciza']) assert.equal(FAMILIA_ESTANDAR[c], 'losa');
  assert.ok(GENERAL_ESTANDAR.ganchos > 0);
});

test('los de losa maciza solo van si la planta la lleva, con el espesor de la maciza', () => {
  const p = pieza('isometrico_maciza', 'DETALLE ISOMÉTRICO DE LOSA MACIZA H=0.20', [texto(2, 0.3, 'DETALLE ISOMÉTRICO DE LOSA MACIZA H=0.20')]);
  assert.equal(detallesEstandar([p], {espesor: 0.2}).length, 0);
  const [d] = detallesEstandar([p], {espesor: 0.2, espesorMaciza: 0.25}, {conMaciza: true});
  assert.equal(d.familia, 'losa');
  assert.match(d.contenido.primitivas.find((x) => x.type === 'text').value, /H=0\.25/);
  // El espesor con la unidad pegada ("h=0.20m") también se reescribe.
  const a = pieza('aligerado', 'DETALLE TIPICO ALIGERADO h=0.20m', [texto(2, 0.3, 'DETALLE TIPICO ALIGERADO h=0.20m')]);
  assert.match(contenidoEstandar(a, {espesor: 0.25}).primitivas.find((x) => x.type === 'text').value, /h=0\.25m/);
});

test('el pie ajeno del bloque de ganchos ("LONGITUDES DE DESARROLLO") se cambia por su nombre', () => {
  const p = pieza('ganchos', 'GANCHOS A 180º', [
    texto(0.5, 1.9, 'GANCHOS A 180º'), texto(1.6, 1.9, 'GANCHOS A 90º'), texto(2.7, 1.9, 'GANCHOS A 135º'),
    texto(2, 0.45, 'LONGITUDES DE DESARROLLO'), texto(2, 0.3, 'PARA BARRAS CORRUGADAS A TRACCIÓN'), texto(2, 0.12, 'SIN ESCALA', 0.03),
  ]);
  const t = contenidoEstandar(p).primitivas.filter((x) => x.type === 'text').map((x) => x.value);
  assert.ok(t.includes('DETALLE DE GANCHOS ESTÁNDAR'));
  assert.ok(!t.some((v) => /DESARROLLO|CORRUGADAS/.test(v)));
  // La tabla de longitudes de desarrollo del despacho conserva su título.
  const ld = pieza('otro', 'LONGITUDES DE DESARROLLO', [texto(2, 0.45, 'LONGITUDES DE DESARROLLO')]);
  assert.ok(contenidoEstandar(ld).primitivas.some((x) => x.value === 'LONGITUDES DE DESARROLLO'));
});

test('una burbuja de eje que quedó en el detalle (círculo con letra y marcas) no se copia', () => {
  const p = pieza('encuentros', 'DETALLE DE Ø EN CASO DE ENCUENTROS EN PLANTA', [
    texto(2, 0.3, 'DETALLE DE Ø EN CASO DE ENCUENTROS EN PLANTA'),
    texto(3.5, 1.5, 'V', 0.1), {tipo: 'circulo', capa: 'E', centro: {x: 3.52, y: 1.52}, radio: 0.1}, linea(3.52, 1.64, 3.52, 1.68),
  ]);
  const prim = contenidoEstandar(p).primitivas;
  assert.ok(!prim.some((x) => x.type === 'text' && x.value === 'V'));
  assert.ok(!prim.some((x) => x.type === 'circle'));
  assert.ok(prim.some((x) => x.type === 'text' && /ENCUENTROS/.test(x.value)));
});

test('composición: familia por preferencia y tablas generales repetidas en cada lámina con hueco', () => {
  const caja = (w, h) => ({x0: 0, y0: 0, x1: w, y1: h});
  const plano = (id, tipo, w, h) => ({id, tipo, titulado: true, contenido: {titulo: id.toUpperCase(), primitivas: []}, caja: caja(w, h)});
  const r = componerPaqueteLaminas({contenidos: [
    plano('cimentacion', 'cimentacion', 24, 20), plano('tabiqueria', 'tabiqueria', 24, 20), plano('portico1', 'portico', 24, 12),
    {id: 'leyenda', tipo: 'estandar', familia: ['tabiqueria', 'cimiento'], relleno: true, nominal: 1, contenido: {primitivas: []}, caja: caja(3, 3)},
    {id: 'ganchos', tipo: 'estandar', familia: ['portico'], relleno: true, general: 2, nominal: 1, contenido: {primitivas: []}, caja: caja(6, 3)},
    {id: 'desarrollo', tipo: 'cuadroEmpalmes', relleno: true, general: 1, nominal: 1, contenido: {primitivas: []}, caja: caja(5, 3)},
  ]});
  assert.equal(r.hojas.length, 3); // las copias nunca abren lámina
  const ids = r.hojas.map((h) => h.lamina.espacios.map((e) => e.id.replace(/#\d+$/, '')));
  assert.ok(ids[1].includes('leyenda')); // con la tabiquería, no con la cimentación
  assert.ok(!ids[0].includes('leyenda'));
  for (const l of ids) for (const g of ['ganchos', 'desarrollo']) assert.equal(l.filter((x) => x === g).length, 1, `${g} una vez por lámina`);
  // Nada encima de nada en ninguna lámina.
  for (const h of r.hojas) {
    const cs = h.lamina.espacios.map((e) => e.caja);
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      assert.ok(a.x1 <= b.x + 1e-6 || b.x1 <= a.x + 1e-6 || a.y1 <= b.y + 1e-6 || b.y1 <= a.y + 1e-6, 'cajas encimadas');
    }
  }
});

test('con toda la losa maciza no van los detalles de la aligerada; el ladrillo (de muros) se queda', () => {
  const p = [['aligerado', 'DETALLE TIPICO ALIGERADO h=0.20m'], ['isometrico_maciza', 'DETALLE ISOMÉTRICO DE LOSA MACIZA H=0.20'], ['ladrillo', 'DETALLE DE LADRILLO']].map(([c, t]) => pieza(c, t, [texto(2, 0.3, t)]));
  assert.deepEqual(detallesEstandar(p, {espesor: 0.2}, {conMaciza: true, conAligerada: false}).map((d) => d.clave).sort(), ['isometrico_maciza', 'ladrillo']);
});

test('una copia del cuadro no le quita el sitio a un detalle que va una vez, y lo que no entra se avisa', () => {
  const caja = (w, h) => ({x0: 0, y0: 0, x1: w, y1: h});
  const r = componerPaqueteLaminas({contenidos: [
    {id: 'cimentacion', tipo: 'cimentacion', titulado: true, contenido: {titulo: 'CIMENTACION', primitivas: []}, caja: caja(24, 20)},
    {id: 'portico1', tipo: 'portico', titulado: true, contenido: {titulo: 'PORTICO', primitivas: []}, caja: caja(36, 16)},
    {id: 'cuadroColumnas', tipo: 'cuadroColumnas', nominal: 1, repetible: true, contenido: {primitivas: []}, caja: caja(20, 7)},
    {id: 'recubrimientos', tipo: 'estandar', familia: 'portico', relleno: true, nominal: 1, contenido: {titulo: 'RECUBRIMIENTOS', primitivas: []}, caja: caja(20, 7)},
    {id: 'enorme', tipo: 'estandar', familia: 'portico', relleno: true, nominal: 1, contenido: {titulo: 'DETALLE ENORME', primitivas: []}, caja: caja(60, 60)},
  ]});
  const ids = r.hojas.flatMap((h) => h.lamina.espacios.map((e) => e.id));
  assert.ok(ids.includes('recubrimientos'));
  assert.ok(!ids.includes('enorme'));
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0], /DETALLE ENORME/);
  assert.doesNotMatch(r.avisos[0], /RECUBRIMIENTOS/);
});
