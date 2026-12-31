// La nota de las láminas (scripts/agente/calificar-laminas.mjs) con casos inventados: que marque lo que está mal,
// que no invente fallos y que un módulo sin terminar cuente como fallo y no como «no aplica».
import test from 'node:test';
import assert from 'node:assert/strict';
import {calificar, cimentacionDelIngeniero, COMPROBACIONES, imagenIncompleta, largoDePlanilla, marcosDe, nivelesDelIngeniero, nombreEje, peraltesPrincipales, planosPorTitulo, resumir, textosEncimados, textosTachados, tipoDeConstruccion} from '../../scripts/agente/calificar-laminas.mjs';

const texto = (t, x0, y0, x1, y1, capa = 'TEXTO') => ({t, capa, caja: {x0, y0, x1, y1, h: y1 - y0}});
const linea = (x0, y0, x1, y1, capa = 'ACERO') => ({capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const repetir = (n, ...xs) => Array.from({length: n}, () => xs).flat();

test('una línea por el medio del texto lo tacha; la que subraya, la que pasa lejos y la de un eje no', () => {
  const t = [texto('VC 0.40x0.50', 0, 0, 4, 0.4)];
  assert.equal(textosTachados(t, [linea(2, -1, 2, 1)]).length, 1);
  assert.equal(textosTachados(t, [linea(-1, 0.2, 5, 0.2)]).length, 1);
  assert.equal(textosTachados(t, [linea(-1, 0.02, 5, 0.02)]).length, 0, 'un subrayado no tacha');
  // Las puntas y los bordes también son letras: antes se dejaba sin mirar un décimo del largo y un cuarto de la altura.
  assert.equal(textosTachados(t, [linea(0.3, -1, 0.3, 1)]).length, 1);
  assert.equal(textosTachados(t, [linea(-1, 0.08, 5, 0.08)]).length, 1);
  assert.equal(textosTachados(t, [linea(6, -1, 6, 1)]).length, 0);
  assert.equal(textosTachados(t, [linea(2, -1, 2, 1, 'EJES')]).length, 0);
  assert.equal(textosTachados(t, [linea(-900, -900, 900, 905)]).length, 0, 'una diagonal larga no llena la rejilla');
});

test('dos textos en el mismo sitio se enciman y dos separados no', () => {
  assert.equal(textosEncimados([texto('C1', 0, 0, 2, 0.5), texto('PL1', 0.5, 0.1, 2.5, 0.6)]).length, 1);
  assert.equal(textosEncimados([texto('C1', 0, 0, 2, 0.5), texto('PL1', 3, 0, 5, 0.5)]).length, 0);
});

test('las láminas van una al lado de la otra con 3 de separación', () => {
  assert.deepEqual(marcosDe({x0: 0, y0: 0, x1: 23, y1: 7}, 2), [{x0: 0, y0: 0, x1: 10, y1: 7}, {x0: 13, y0: 0, x1: 23, y1: 7}]);
});

test('los títulos dicen qué plantas y pórticos hay, también con rangos de pisos', () => {
  const r = planosPorTitulo(['PLANO DE TABIQUERÍA 2°-4° PISO', 'PLANO- PLANTA DE LOSA ALIGERADA 2° A 3° NIVEL', 'PLANO DE LOSA ALIGERADA TECHO', 'PLANO DE PÓRTICO EJE D´-D´', 'PLANO DE PORTICO EJE 30-30,31-31', 'CUADRO DE COLUMNAS'], 5);
  assert.deepEqual([...r.plantas].sort(), ['losa de piso 2', 'losa de piso 3', 'losa de techo', 'tabiquería de piso 2', 'tabiquería de piso 3', 'tabiquería de piso 4']);
  assert.deepEqual([...r.porticos].sort(), ['30', '31', "D'"]);
  assert.equal(nombreEje('d´'), "D'");
});

test('niveles: el techo en pendiente que cada pórtico corta a otra altura no hace perder el último entrepiso', () => {
  const r = nivelesDelIngeniero([...repetir(8, 'BASE NPN=+3.20m', 'PISO 1 NFP=+6.49m', 'PISO 2 NFP=+9.69m'), 'Techo NFP=+13.41m', 'Techo NFP=+14.77m', 'Techo NFP=+13.98m']);
  assert.deepEqual(r, {techo: 11.57, ultimaLosa: 6.49, entrepisos: [3.29, 6.49]});
});

test('niveles: un pórtico con los números corridos no cambia el nivel de los demás', () => {
  const r = nivelesDelIngeniero([...repetir(4, 'NIVEL 0 NFP=0.00m', 'NIVEL 1 NFP=+3.29m', 'NIVEL 2 NFP=+8.89m'), 'NIVEL 2 NFP=+3.29m']);
  assert.deepEqual(r.entrepisos, [3.29]);
  assert.equal(r.techo, 8.89);
});

test('niveles: el nivel único bajo una cubierta es la losa de techo, y sin rótulos no hay verdad', () => {
  assert.deepEqual(nivelesDelIngeniero(repetir(3, 'BASE NPN=+3.20m', 'NIVEL I NFP=+8.21m', 'TECHO NFP=+11.45m')), {techo: 8.25, ultimaLosa: 5.01, entrepisos: []});
  assert.equal(nivelesDelIngeniero(['BASE NPN= 0.30m', 'N.F.C. = -0.80m']), null);
});

test('peraltes de viga: sin las de cimentación, las chatas ni las soleras', () => {
  assert.deepEqual(peraltesPrincipales([...repetir(8, 'VC(.30X.70)'), ...repetir(6, 'V-101(.30X.50)'), ...repetir(5, 'VCH(.20X.20)'), ...repetir(4, 'V-102 (0.30x0.40)'), 'V-103(.30X.90)']), [40, 50]);
  assert.deepEqual(peraltesPrincipales([]), []);
});

test('cimentación: manda el plano, después el cuadro y al final el rótulo de la platea', () => {
  assert.equal(cimentacionDelIngeniero(['PLANO DE PLATEA DE CIMENTACIÓN', 'CUADRO DE CIMENTACIÓN']), 'platea');
  assert.equal(cimentacionDelIngeniero(['PLANO DE CIMENTACIÓN', 'CUADRO DE ZAPATAS', 'Platea de Cimentación']), 'zapatas');
  assert.equal(cimentacionDelIngeniero(['PLANO DE CIMENTACIÓN', 'CUADRO DE CIMENTACIÓN', 'PLATEA DE CIMENTACIÓN f´c=210 kg/cm2']), 'platea');
  assert.equal(cimentacionDelIngeniero(['PLANO DE CIMENTACIÓN', "f'c=280 Kg/cm², platea de cimentación y placas."]), null);
});

test('planilla: los metros salen de m³ / (ancho x alto), con símiles y veces, y sin títulos ni parasoles', () => {
  const filas = [['MODULO 2', '', '', '', '', '', ''], ['Eje 4 y 13', 'm3', '2', '3.78', '0.24', '0.45', '1', '0.8165'], ['Parasol P.S', 'm3', '1', '9', '0.1', '0.1', '1', '0.09']];
  assert.ok(Math.abs(largoDePlanilla(filas) - 7.56) < 0.01);
});

test('el tipo de construcción sale de los datos del plano', () => {
  const m = (niveles, area, losaTecho = true, tipo = 'platea') => ({modelo: {niveles, losa: {areaBruta: area}, losaTecho, cimentacion: {tipo}}});
  assert.match(tipoDeConstruccion(m(5, 20)), /edificio/);
  assert.match(tipoDeConstruccion(m(1, 20)), /caseta/);
  assert.match(tipoDeConstruccion(m(1, 200, false)), /nave/);
  assert.match(tipoDeConstruccion(m(2, 200, true, 'zapatas')), /zapatas/);
  assert.equal(tipoDeConstruccion({error: 'x'}), 'no terminó');
});

test('un DXF con la imagen a medias se detecta; con su 21, pasa', () => {
  const dxf = (extra) => ['0', 'IMAGEDEF', '5', 'A1', '10', '640', '20', '480', '11', '0.01', ...extra, '280', '1', '0', 'ENDSEC', ''].join('\r\n').replace(/^0/, '\r\n0');
  assert.equal(imagenIncompleta(dxf([])), true);
  assert.equal(imagenIncompleta(dxf(['21', '0.01'])), false);
});

test('un módulo que no termina falla en todo, y el resumen lo pone por debajo del 50 %', () => {
  const notas = calificar({error: 'sin columnas'}, {});
  assert.equal(Object.keys(notas).length, COMPROBACIONES.length);
  assert.ok(Object.values(notas).every((n) => n.pasa === false));
  assert.match(notas.termina.razon, /sin columnas/);
  const r = resumir([{id: 'a/modulo-01', noVisto: false, tipo: 'no terminó', notas, metrado: {}}]);
  assert.equal(r.total.lectura.pct, 0);
  assert.ok(r.menores50.some((q) => q.que === 'módulo (láminas)' && q.nombre === 'a/modulo-01' && q.pct === 0));
  assert.equal(r.causas.length, 10);
});

test('lo que el ingeniero no trae no suma ni resta', () => {
  const nota = {valor: null, pasa: null}, si = {valor: 1, pasa: true};
  const notas = Object.fromEntries(COMPROBACIONES.map(([k], i) => [k, i ? nota : si]));
  const m = resumir([{id: 'a/modulo-01', noVisto: false, tipo: 't', notas, metrado: {}}]).porModulo[0];
  assert.deepEqual(m.total, {pasan: 1, de: 1, pct: 100});
});
