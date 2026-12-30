// Lectura de una arquitectura nueva: muros con cimiento, ejes sin burbuja, plano en una sola capa y título de vista.
import {corrimientoAlrededor, escaleraDePlantaHermana} from "../../resources/js/ingenieria/lectura/plantasSinEjes.js";
import {dudasDeLectura} from "../../resources/js/ingenieria/lectura/modeloLectura.js";
import {papelDeTitulo, pisosDeTitulo, papelesDeVistas, cisternasDeArquitectura, gradasDeArquitectura, pisoSobreSemisotano} from '../../resources/js/ingenieria/lectura/plantasEspeciales.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cimientoContinuo, cotasEntreEjes, cotasQueSuman, geometriaDeMuros, gruposDePeldanos, lugarDelRotulo, lugarDeZapata, largosDeCimiento, murosDelEdificio, numerosDePeldano, planoCimientoCorrido, columnetasFuera, puertasEnTramo, sinBordesDePiso, sinMontantes, tramosDeMuro, umbralesDeCuadro, unMuroPorCimiento, vanosDeCuadro} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {CAPAS_NO_COLUMNA, detectarEjesNombrados, detectarVistas, leerVista} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {cumbreraDesdeArquitectura, nivelesDesdeArquitectura} from '../../resources/js/ingenieria/planos/porticoPlano.js';

const linea = (x0, y0, x1, y1, capa = 'MURO') => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const tramo = (x0, y0, x1, y1, espesor = 0.15, extra = {}) => { const largo = Math.hypot(x1 - x0, y1 - y0); return {a: {x: x0, y: y0}, b: {x: x1, y: y1}, d: {x: (x1 - x0) / largo, y: (y1 - y0) / largo}, largo, espesor, ...extra}; };
const col = (x, y, l = 0.4) => ({x, y, b: l, h: l, contorno: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({x: x + a * l / 2, y: y + b * l / 2}))});
const texto = (t, x, y, alto = 0.25, capa = 'TEXTO') => ({tipo: 'texto', capa, texto: t, alto, centro: {x, y}});

test('dos caras de una misma fachada son un solo cimiento; una junta sísmica son dos', () => {
  const uno = unMuroPorCimiento([tramo(0, 0, 5, 0), tramo(1, 0.12, 3, 0.12, 0.1)]);
  assert.equal(uno.length, 1);
  assert.equal(uno[0].largo, 5);
  assert.equal(unMuroPorCimiento([tramo(0, 0, 5, 0), tramo(0, 0.18, 5, 0.18)]).length, 2);
  const resto = unMuroPorCimiento([tramo(0, 0, 5, 0), tramo(4, 0.1, 7, 0.1, 0.1)]);
  assert.ok(Math.abs(resto.reduce((s, t) => s + t.largo, 0) - 7) < 1e-6, 'lo que sobresale del otro muro se conserva');
});

test('el cimiento va de cara a cara de columna; la puerta lo corta solo si no es continuo', () => {
  const columnas = [col(0, 0), col(6, 0)], con = {alto: 0.8, df: 1.5, hz: 0.6, columnas};
  const abiertos = [tramo(0.2, 0, 2, 0), tramo(3, 0, 5.8, 0)];
  const largo = (continuo) => { const t = tramo(0, 0, 6, 0, 0.15, {exterior: true}); largosDeCimiento({...con, tramos: [t], abiertos, continuo}); return t.cimiento; };
  assert.ok(Math.abs(largo(true) - 5.6) < 0.06, `continuo ${largo(true)}`);
  assert.ok(Math.abs(largo(false) - 4.7) < 0.06, `cortado en la puerta de 1 m, menos 5 cm por jamba: ${largo(false)}`);
  const muroConcreto = tramo(0, 0, 6, 0, 0.2, {concreto: true}), parapeto = tramo(1, 3, 5, 3, 0.1, {deRampa: true});
  largosDeCimiento({...con, tramos: [muroConcreto, parapeto], abiertos: [], continuo: true});
  assert.deepEqual([muroConcreto.cimiento, parapeto.cimiento], [0, 0]);
  assert.equal(cimientoContinuo('S3', 'zapatas'), true);
  assert.equal(cimientoContinuo(null, 'zapatas'), false);
});

test('patio techado: el filo de la losa y su primera bruña no son un muro', () => {
  const columnas = [col(0, 0, 0.6), col(12, 0, 0.6), col(0, 6, 0.6), col(12, 6, 0.6)];
  const brunas = Array.from({length: 11}, (_, i) => linea(1 + i, -0.3, 1 + i, 6.3, '0')), filo = [linea(0.3, -0.3, 11.7, -0.3, '0'), linea(0.3, 0.03, 11.7, 0.03, '0')];
  const {tramos, descartados} = murosDelEdificio({columnas, items: [...filo, ...brunas]});
  assert.equal(tramos.length, 0);
  assert.ok(descartados.length === 1 && /bruñas/.test(descartados[0].motivo), 'lo descartado se dice');
  // El mismo par de caras sin bruñas que lo crucen es un muro, y también si el piso llega solo hasta su cara.
  const m = tramo(0.3, 0, 11.7, 0, 0.3), aGeo = (l) => l.map((i) => ({pts: i.puntos}));
  assert.equal(sinBordesDePiso([m], aGeo(filo)).length, 1);
  assert.equal(sinBordesDePiso([m], aGeo(Array.from({length: 11}, (_, i) => linea(1 + i, 0.15, 1 + i, 6)))).length, 1);
});

// Grilla de 3 x 2 ejes; cada extremo lo dibuja `punta(items, nombre, centro, hacia)`.
function grilla(punta, capa = 'EJES') {
  const items = [texto('PLANTA PRIMER NIVEL', 3, -3.5, 0.3)];
  const eje = (n, a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y), u = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}; punta(items, n, a, u, capa); punta(items, n, b, {x: -u.x, y: -u.y}, capa); };
  [0, 4, 8.5].forEach((x, i) => eje('ABC'[i], {x, y: -2}, {x, y: 7}));
  [0, 5].forEach((y, i) => eje(String(i + 1), {x: -2, y}, {x: 10.5, y}));
  return items;
}

test('ejes sin burbuja: basta la punta de la línea junto a su letra, y la vista lo avisa', () => {
  const corto = grilla((s, n, c, u, capa) => { s.push(texto(n, c.x, c.y), linea(c.x + 0.3 * u.x, c.y + 0.3 * u.y, c.x + 1.2 * u.x, c.y + 1.2 * u.y, capa)); });
  const [v] = detectarVistas(corto);
  assert.deepEqual(v.ejes.map((e) => e.nombre).sort(), ['1', '2', 'A', 'B', 'C']);
  assert.equal(v.sinBurbuja, true);
});

test('todo en una capa: la burbuja se reconoce por su mira en cruz; la marca de elevación, no', () => {
  const R = 0.25;
  const burbuja = (s, n, c, u, capa) => {
    s.push({tipo: 'circulo', capa, centro: c, radio: R}, texto(n, c.x, c.y, 0.25, capa));
    for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) s.push(linea(c.x + 0.7 * R * x, c.y + 0.7 * R * y, c.x + 1.4 * R * x, c.y + 1.4 * R * y, capa));
    s.push(linea(c.x + 1.4 * R * u.x, c.y + 1.4 * R * u.y, c.x + 3.4 * R * u.x, c.y + 3.4 * R * u.y, capa)); // eje cortado: solo la punta
  };
  const items = grilla(burbuja, '0');
  // Marca de elevación sobre la planta: círculo con letra y solo dos rayitas.
  items.push({tipo: 'circulo', capa: '0', centro: {x: 2, y: 2}, radio: R}, texto('Z', 2, 2, 0.25, '0'), linea(2, 2.25, 2, 2.4, '0'), linea(2, 1.75, 2, 1.6, '0'));
  const nombres = new Set(detectarEjesNombrados(items).map((e) => e.nombre));
  assert.deepEqual([...nombres].sort(), ['1', '2', 'A', 'B', 'C']);
});

test('título: el acabado de un ambiente no lo es si debajo está el nombre de la obra', () => {
  const burbuja = (s, n, c, u, capa) => { s.push({tipo: 'circulo', capa, centro: c, radio: 0.25}, texto(n, c.x, c.y, 0.25, capa), linea(c.x + 0.25 * u.x, c.y + 0.25 * u.y, c.x + 3 * u.x, c.y + 3 * u.y, capa)); };
  const base = grilla(burbuja).filter((i) => !/PLANTA/.test(i.texto ?? ''));
  const piso = texto('PISO: PISO DE CEMENTO PULIDO', 1, 0.5, 0.1);
  assert.equal(detectarVistas([...base, piso, texto('Tanque Cisterna - Módulo XV', 2, -3.5, 0.4)])[0].titulo, 'Tanque Cisterna - Módulo XV');
  assert.match(detectarVistas([...base, piso])[0].titulo, /PISO/, 'sin otro texto se conserva lo que hay');
});

// Un muro puede no llevar cimiento (mampara, muro de concreto, suelo o zapata que lo cortan, pedazo suelto): sigue leído.
test('ninguna regla de cimiento reduce los muros leídos', () => {
  const columnas = [col(0, 0), col(6, 0), col(0, 5), col(6, 5)];
  const caras = (x0, x1, y, e, capa) => [linea(x0, y - e / 2, x1, y - e / 2, capa), linea(x0, y + e / 2, x1, y + e / 2, capa)];
  const hoja = {tipo: 'linea', capa: 'HOJAS', bloque: 'puerta 1.00', puntos: [{x: 2, y: 5}, {x: 2, y: 4.2}]};
  const casos = {
    'muro y mampara': [...caras(0.2, 5.8, 0, 0.15, 'MURO'), ...caras(0.2, 5.8, 5, 0.08, 'VIDRIO'), hoja],
    'solo pedazos sueltos': [...caras(0.2, 0.9, 0, 0.15, 'MURO')],
  };
  for (const [nombre, items] of Object.entries(casos)) {
    const m = murosDelEdificio({columnas, items}), antes = m.tramos.map((t) => t.largo.toFixed(3)).sort();
    assert.equal(antes.length, nombre === 'muro y mampara' ? 2 : 1, nombre);
    assert.equal(m.tramos.filter((t) => t.sinCimiento).length, 1, nombre);
    for (const suelo of ['S1', 'S3']) for (const tipoCimentacion of ['zapatas', 'platea']) {
      const plano = planoCimientoCorrido({lectura: {ejes: [], columnas}, items, caja: null}, {suelo, tipoCimentacion});
      assert.equal(plano.modelo.tramos.length, antes.length, `${nombre} ${suelo} ${tipoCimentacion}`);
      assert.ok(plano.modelo.tramos.filter((t) => t.sinCimiento).every((t) => t.cimiento === 0));
    }
    largosDeCimiento({tramos: m.tramos, abiertos: [], columnas, continuo: false});
    assert.deepEqual(m.tramos.map((t) => t.largo.toFixed(3)).sort(), antes, nombre);
  }
});

test('sin muros en la planta, la caja de 0.20 pegada a la columna es una bajada pluvial y no una columneta', () => {
  const columnas = [col(0, 0, 0.6)], caja = {x: 0.4, y: -0.2, b: 0.2, h: 0.2}, lejos = {x: 3, y: 3, b: 0.2, h: 0.2};
  assert.deepEqual(sinMontantes([caja, lejos], [], columnas), [lejos]);
  assert.equal(sinMontantes([{...caja, agregada: true}], [], columnas).length, 1, 'la que agregó el ingeniero queda');
});

test('cuadro de vano: el umbral de una puerta o de una ventana de piso a techo no lleva sobrecimiento', () => {
  const cuadro = (cod, alf, ancho, x, y) => [texto(cod, x, y, 0.08), texto(alf, x + 0.38, y, 0.08), texto(ancho, x, y - 0.13, 0.08), texto('3.20', x + 0.36, y - 0.14, 0.08)];
  const items = [...cuadro('P-18', '--', '1.10', 1.5, 0.4), ...cuadro('V-32', '0.00', '1.10', 4, 0.4), ...cuadro('V-5', '1.20', '1.84', 7, 0.4)];
  const vanos = vanosDeCuadro(items);
  assert.deepEqual(vanos.map((v) => [v.codigo, v.ancho]), [['P-18', 1.1], ['V-32', 1.1]], 'la ventana con alféizar conserva su muro');
  const puerta = tramo(1, 0, 2.1, 0), ventana = tramo(3.5, 0, 4.6, 0), muro = tramo(4.6, 0, 9, 0);
  assert.deepEqual([...umbralesDeCuadro(vanos, [puerta, ventana, muro])], [puerta, ventana]);
  assert.equal(umbralesDeCuadro(vanos, [puerta, muro], [{x: 1.5, y: 0}]).size, 0, 'con la hoja dibujada ya se leyó por ella');
});

test('niveles: torre con una sola planta, pisos en serie y cumbrera sobre el último piso', () => {
  const rot = (tipo, v, n) => Array.from({length: n}, () => texto(`${tipo}= +${v.toFixed(2)}`, 0, 0, 0.1));
  const torre = nivelesDesdeArquitectura([...rot('NPT', 0.15, 4), ...[3.6, 7.35, 11.15, 14.5, 16.45].flatMap((v) => rot('NTT', v, 3))], 1);
  assert.equal(torre.niveles, 5);
  assert.equal(torre.entrepisos.length, 4);
  const alto = nivelesDesdeArquitectura([...rot('NPT', 0.15, 500), ...[3.05, 5.95, 8.85, 11.75].flatMap((v) => rot('NPT', v, 4))], 4);
  assert.deepEqual(alto.entrepisos, [3.05, 5.95, 8.85]);
  assert.equal(cumbreraDesdeArquitectura([...rot('NPT', 0.15, 5), ...rot('NTT', 4.87, 1)], 7.15, {niveles: 2, desde: 3.45}), 8.32);
});

test('una fila larga de líneas iguales (mesas, butacas) no es una escalera', () => {
  const pasos = (n) => Array.from({length: n}, (_, i) => ({pts: [{x: i * 0.3, y: 0}, {x: i * 0.3, y: 1.2}], cerrada: false}));
  assert.ok(gruposDePeldanos(pasos(12)).length >= 1);
  assert.equal(gruposDePeldanos(pasos(30)).length, 0);
});

test('toda cadena de cotas suma su total, aunque la columna no llegue al eje', () => {
  assert.deepEqual(cotasQueSuman([0.246, 3.504, 0.246], 4), ['0.25', '3.50', '0.25']);
  const caja = (eje, x0, x1, y0, y1) => ({eje, x: (x0 + x1) / 2, y: (y0 + y1) / 2, b: x1 - x0, h: y1 - y0, contorno: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}]});
  const eje = (nombre, p, q) => ({nombre, p, q}), registro = [];
  const ejes = [eje('A', {x: 0, y: -1}, {x: 0, y: 3}), eje('B', {x: 4, y: -1}, {x: 4, y: 3}), eje('1', {x: -1, y: 0}, {x: 5, y: 0}), eje('2', {x: -1, y: 2}, {x: 5, y: 2})];
  const columnas = [caja('A/1', 0.015, 0.265, 0.015, 0.265), caja('B/1', 3.735, 3.985, 0.015, 0.265), caja('A/2', 0.015, 0.265, 1.735, 1.985), caja('B/2', 3.735, 3.985, 1.735, 1.985)];
  cotasEntreEjes(ejes, 0.3, 0.2, columnas, registro);
  assert.ok(registro.length >= 4);
  for (const r of registro) assert.ok(Math.abs(r.parciales.reduce((a, b) => a + Number(b), 0) - Number(r.total)) < 0.005, JSON.stringify(r));
});

test('franja angosta por fuera de la fachada: no es un muro, se dice y no se calca', () => {
  const columnas = [col(0, 0, 0.3), col(6, 0, 0.3), col(0, 5, 0.3), col(6, 5, 0.3)];
  const items = [linea(0.15, 0, 3, 0), linea(0.15, -0.15, 3, -0.15), linea(3.2, -0.17, 5, -0.17), linea(3.2, -0.27, 5, -0.27)];
  const {geometria, tramos, descartados: franja} = murosDelEdificio({columnas, items});
  assert.equal(franja.length, 1);
  assert.equal(tramos.length, 1, 'el muro sigue');
  assert.match(franja[0].motivo, /delante/);
  assert.ok(!geometriaDeMuros(geometria, tramos).some((g) => g.pts.every((p) => p.y < -0.16)));
});

test('rótulos de la cimentación en sitio libre: ni sobre una columna ni fuera de su pieza', () => {
  const columnas = [col(2.5, 2), col(3, 2), col(3.5, 2)], z = {tipo: 'Z1', x0: 0, x1: 2, y0: 0, y1: 2};
  const p = lugarDeZapata(z, [col(1, 1, 0.5)], 0.2);
  assert.ok(p.x > 0 && p.x < 2 && p.y > 0 && p.y < 2 && (Math.abs(p.x - 1) > 0.25 || Math.abs(p.y - 1) > 0.25));
  const huella = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 4}, {x: 0, y: 4}], q = lugarDelRotulo({centro: {x: 3, y: 2}, u: {x: 1, y: 0}, v: {x: 0, y: 1}, huella, columnas, ancho: 2, alto: 0.6});
  assert.ok(Math.abs(q.y - 2) >= 0.5 && q.y - 0.3 > 0 && q.y + 0.3 < 4);
});

test('cumbrera de varios niveles: se cuenta desde el piso del módulo y desde el último piso si cada planta vuelve a cero', () => {
  assert.equal(cumbreraDesdeArquitectura([texto('N.P.T. +0.00', 0, 0), texto('N.T.T. +4.87', 0, 5)], 6.5, {niveles: 2, desde: 3.45}), 8.32);
});

test('el tabique de drywall no es una columna', () => {
  assert.ok(CAPAS_NO_COLUMNA.test('A-DRYWALL') && CAPAS_NO_COLUMNA.test('TABIQUERIA YESO') && !CAPAS_NO_COLUMNA.test('COLUMNAS'));
});

test('muro en la capa de pisos con cuatro líneas: manda el par que mide como los otros muros', () => {
  const caras = (y) => [-0.073, -0.019, 0.02, 0.077].map((d) => ({pts: [{x: 0, y: y + d}, {x: 3.5, y: y + d}]}));
  const [t] = tramosDeMuro(caras(0), [0.15]);
  assert.ok(Math.abs(t.espesor - 0.15) < 0.005);
});

test('postes livianos: el cimiento corrido va entero de poste a poste, también bajo la puerta', () => {
  const postes = [0, 3, 6].flatMap((x) => [0, 4].map((y) => ({...col(x, y, 0.15), desdePoste: true, eje: `${x}/${y}`})));
  const items = [linea(0.1, 0.075, 1, 0.075), linea(0.1, -0.075, 1, -0.075), linea(2, 0.075, 2.9, 0.075), linea(2, -0.075, 2.9, -0.075), linea(0.1, 4.075, 2.9, 4.075), linea(0.1, 3.925, 2.9, 3.925)];
  const r = planoCimientoCorrido({lectura: {columnas: postes, ejes: []}, items, caja: {x0: 0, y0: 0, x1: 6, y1: 4}, k: 1}, {tipoCimentacion: 'zapatas', suelo: 'S1'});
  const metros = r.modelo.tramos.reduce((s, t) => s + t.cimiento, 0);
  assert.ok(metros > 5.4, `cimiento ${metros}`);
});

// ---- Plantas especiales, pasos numerados y ejes sin su capa ----
const letra = (texto, x, y, alto = 0.12, capa = 'TEXTO') => ({tipo: 'texto', capa, texto, alto, centro: {x, y}});
const trazo = (x0, y0, x1, y1, capa = '0') => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const cerrado = (x0, y0, x1, y1, capa = '0') => ({tipo: 'poli', capa, cerrada: true, puntos: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}]});
const vistaDe = (titulo, x0 = 0, y0 = 0, x1 = 10, y1 = 10) => ({titulo, ejes: [], intersecciones: [], radio: 0.25, caja: {x0, y0, x1, y1}});

test('papel de cada vista por su título: azotea, techo, cisterna, losa, sótano y pisos', () => {
  const papeles = {'AZOTEA - MÓDULO 8': 'azotea', 'Planta de techo': 'techo', 'Tanque Cisterna - Módulo XV': 'cisterna', 'Cuarto de bombas': 'cuarto de bombas', 'LOSA DEPORTIVA': 'piso', 'PLANTA DE LOSA ALIGERADA 1° NIVEL': 'losa', 'PLANTA DE SEMISOTANO': 'semisotano', 'PLANO- CIMENTACION': 'cimentacion', 'PRIMER NIVEL': 'piso'};
  for (const [t, p] of Object.entries(papeles)) assert.equal(papelDeTitulo(t), p, t);
  assert.deepEqual(pisosDeTitulo('TABIQUERIA 2° A 8° NIVEL'), {desde: 2, hasta: 8});
  const [v] = papelesDeVistas({items: [letra('N.P.T. = 177.55', 2, 2), letra('NPT= +7.15', 3, 3)], vistas: [vistaDe('AZOTEA')]});
  assert.equal(v.nivel, 7.15, 'la cota sobre el mar no es el nivel');
});

test('cisterna: contorno por el área escrita, muro, fondo y tapa; sin recinto queda sin leer y con motivo', () => {
  const cuba = (dx, papel, npt) => [letra(papel, dx + 2, 2, 0.12), letra('12.00', dx + 2, 1.8), letra(`N.P.T.: ${npt}`, dx + 2, 1.5), cerrado(dx + 1, 1, dx + 4, 5), cerrado(dx + 0.8, 0.8, dx + 4.2, 5.2)];
  const r = cisternasDeArquitectura({items: [...cuba(0, 'TANQUE CISTERNA', '-2.00'), ...cuba(20, 'CUARTO DE BOMBAS', '+0.50')], vistas: [vistaDe('A'), vistaDe('B', 20, 0, 30, 10)]});
  const c = r.find((x) => x.papel === 'cisterna');
  assert.equal(c.area, 12); assert.equal(c.espesorMuro, 0.2); assert.equal(c.nivelFondo, -2); assert.equal(c.nivelTapa, 0.5); assert.equal(c.hz, null);
  const [solo] = cisternasDeArquitectura({items: [letra('CISTERNA', 5, 5)], vistas: [vistaDe('A')]});
  assert.equal(solo.contornoInterior, null); assert.equal(solo.nivelFondo, null); assert.ok(solo.motivo.length >= 2);
});

test('gradería: niveles que suben igual y su filo dibujado; los pasos de una escalera no son gradas', () => {
  const fila = (sube) => [0, 1, 2, 3].flatMap((i) => [letra(`NPT= +${(sube * (i + 1)).toFixed(2)}`, 1 + i * 0.8, 5), trazo(1.4 + i * 0.8, 1, 1.4 + i * 0.8, 9)]);
  const [g] = gradasDeArquitectura({items: fila(0.4), vistas: [vistaDe('LOSA DEPORTIVA')]});
  assert.equal(g.gradas.length, 4); assert.equal(g.contrahuella, 0.4); assert.ok(Math.abs(g.ancho - 0.8) < 0.01); assert.equal(g.largo, 8);
  assert.equal(gradasDeArquitectura({items: fila(0.17), vistas: [vistaDe('PLANTA')]}).length, 0);
});

test('piso sobre semisótano: el N.P.T. positivo que se repite, solo si hay un piso enterrado', () => {
  const altos = [1, 2, 3].map((i) => letra('NPT +1.67', i, 1));
  assert.equal(pisoSobreSemisotano([...altos, letra('NPT -1.75', 5, 1)]).cota, 1.67);
  assert.equal(pisoSobreSemisotano(altos), null);
});

test('pasos numerados: cada tramo de la escalera por su fila de números', () => {
  const nums = [...Array.from({length: 7}, (_, i) => letra(String(i + 1), i * 0.28, 0)), ...Array.from({length: 7}, (_, i) => letra(String(i + 8), 1.7 - i * 0.28, 1.5))];
  assert.deepEqual(numerosDePeldano(nums, 1).map((f) => [f.desde, f.hasta]), [[1, 7], [8, 14]]);
  assert.equal(numerosDePeldano([letra('1', 0, 0), letra('2', 5, 0), letra('3', 10, 0)], 1).length, 0);
});

// Grilla de 2 x 3 ejes, todo en la capa 0.
const grillaPlana = (extra = []) => {
  const items = [], eje = (n, x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0), u = {x: (x1 - x0) / l, y: (y1 - y0) / l}, r = 0.25;
    for (const [x, y] of [[x0, y0], [x1, y1]]) items.push({tipo: 'circulo', capa: '0', centro: {x, y}, radio: r}, letra(n, x, y, 0.25, '0'));
    items.push(trazo(x0 + u.x * r, y0 + u.y * r, x1 - u.x * r, y1 - u.y * r)); };
  ['A', 'B', 'C'].forEach((n, i) => eje(n, i * 4, -2, i * 4, 8)); ['1', '2'].forEach((n, i) => eje(n, -2, i * 5, 10, i * 5));
  return [...items, ...extra];
};
const nombres = (items) => [...new Set(detectarEjesNombrados(items).map((e) => e.nombre))].sort().join('');

test('todo en una capa: la marca de corte con su flecha no es un eje, y el eje en polilínea sí', () => {
  const corte = (x, y, s) => [{tipo: 'circulo', capa: '0', centro: {x, y}, radio: 0.33}, letra('D', x, y, 0.26, '0'), trazo(x - 0.66, y, x, y + s * 0.51), trazo(x + 0.66, y, x, y + s * 0.51)];
  assert.equal(nombres(grillaPlana([...corte(-3, 2.5, 1), ...corte(11, 2.5, 1), trazo(-2.6, 2.5, 10.6, 2.5)])), '12ABC');
  const poli = grillaPlana().map((it) => (it.tipo === 'linea' ? {tipo: 'poli', capa: '0', cerrada: false, puntos: [it.puntos[0], {x: (it.puntos[0].x + it.puntos[1].x) / 2, y: (it.puntos[0].y + it.puntos[1].y) / 2}, it.puntos[1]]} : it));
  assert.equal(nombres(poli), '12ABC');
});

test('burbuja sin su círculo: la mira de cuatro rayitas marca el eje', () => {
  const mira = (n, x, y) => [letra(n, x - 0.12, y - 0.12, 0.24), ...[[0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => trazo(x + a * 0.24, y + b * 0.24, x + a * 0.31, y + b * 0.31, 'eje'))];
  const items = ['A', 'B', 'C'].flatMap((n, i) => [...mira(n, i * 4, -2), ...mira(n, i * 4, 8)]).concat(['1', '2'].flatMap((n, i) => [...mira(n, -2, i * 5), ...mira(n, 10, i * 5)]));
  assert.equal(nombres(items), '12ABC');
});

// ---- Plantas sin ejes, parapetos de rampa y rectángulos delgados ----
test('planta sin ejes: se pone encima por sus columnas, y con una grilla que calza corrida no se adivina', () => {
  const cols = [[0, 0, 0.4, 0.6], [5, 0, 0.6, 0.4], [11, 0, 0.4, 0.4], [0, 6, 0.3, 0.9], [5, 6, 0.5, 0.5], [11, 6, 0.25, 0.7]].map(([x, y, b, h]) => ({x, y, b, h}));
  const copia = cols.map((c) => ({...c, x: c.x + 100.02, y: c.y + 50}));
  const c = corrimientoAlrededor({x: 104, y: 53}, cols, copia);
  assert.ok(Math.abs(c.dx - 100.02) < 0.01 && Math.abs(c.dy - 50) < 0.01); assert.equal(c.coinciden, 6);
  const iguales = [0, 1, 2, 3, 4, 5].flatMap((i) => [0, 1].map((j) => ({x: i * 5, y: j * 5, b: 0.4, h: 0.4})));
  assert.equal(corrimientoAlrededor({x: 112, y: 52}, iguales, iguales.map((q) => ({...q, x: q.x + 100, y: q.y + 50}))), null);
  const fila = {desde: 1, hasta: 8, puntos: [{x: 103, y: 53}, {x: 103.25, y: 53}]};
  const e = escaleraDePlantaHermana({filas: [fila], columnas: cols, contornos: copia, dentro: (p) => p.x > 0 && p.x < 11 && p.y > 0 && p.y < 6});
  assert.ok(Math.abs(e.filas[0].puntos[0].x - 2.98) < 0.01);
});

test('rampa en zigzag: los dos parapetos juntos se leen, sin cimiento, y el pasamanos no es un muro', () => {
  const cols = [[0, 0], [10, 0], [0, 8], [10, 8]].map(([x, y]) => ({...col(x, y), eje: `${x}/${y}`}));
  const items = [texto('RAMPA DE PISO', 5, 3.4), ...[-0.15, -0.02, 0.02, 0.15].map((d) => linea(3, 4 + d, 7, 4 + d)), ...[-0.26, -0.21, 0.21, 0.26].map((d) => linea(1.5, 4 + d, 7.2, 4 + d))];
  const {tramos} = murosDelEdificio({columnas: cols, items, k: 1}), rampa = tramos.filter((t) => t.deRampa);
  assert.equal(rampa.length, 2); assert.equal(tramos.length, 2);
  assert.ok(rampa.every((t) => Math.abs(t.largo - 4) < 0.01 && Math.abs(t.espesor - 0.13) < 0.01));
  const sinRotulo = murosDelEdificio({columnas: cols, items: items.slice(1), k: 1}).tramos;
  assert.ok(!sinRotulo.some((t) => t.deRampa));
});

test('rectángulo de menos de 0.15 m en un cruce: no es columna, pero se avisa', () => {
  const rect = (x, y, b, h) => cerrado(x - b / 2, y - h / 2, x + b / 2, y + h / 2);
  const items = grillaPlana([rect(0, 0, 0.4, 0.4), rect(4, 0, 0.4, 0.4), rect(8, 0, 0.12, 1.2)]), [vista] = detectarVistas(items), l = leerVista(items, vista, 1);
  assert.equal(l.columnas.length, 2);
  assert.deepEqual(l.columnasDescartadas.map((d) => [d.eje, d.b, d.h]), [['1/C', 0.12, 1.2]]);
  assert.match(dudasDeLectura({columnas: [], columnetas: [], muros: [], vanos: [], plantas: [], niveles: 1, descartadas: l.columnasDescartadas})[0].texto, /placa delgada/);
});

test('la puerta del cuadro dentro de un muro con ventana alta encima se descuenta, y sin su otra jamba no', () => {
  const t = tramo(0, 0, 1.5, 0, 0.1, {exterior: true}), vanos = [{codigo: 'P-19', x: 0.5, y: -0.6, ancho: 1}], hoja = [{x: 0.05, y: 0.05}];
  const jamba = {pts: [{x: 1, y: -0.08}, {x: 1, y: 0.08}]};
  assert.deepEqual(puertasEnTramo(vanos, [t], hoja, [jamba]).map((h) => [h.s0, h.s1]), [[0, 1]]);
  assert.equal(puertasEnTramo(vanos, [t], hoja, []).length, 0);
  assert.equal(puertasEnTramo(vanos, [t], [], [jamba]).length, 0, 'sin hoja no hay puerta');
  const huecos = puertasEnTramo(vanos, [t], hoja, [jamba]);
  assert.equal(largosDeCimiento({tramos: [t], abiertos: [t], continuo: true, huecos}).fraccionSobrecimiento, null, '0.33 no se cree');
  assert.equal(t.cimiento, 1.5, 'el cimiento de fachada sigue bajo la puerta');
});

test('pasos numerados en un corte: van de un N.P.T. a otro y cierran con su contrahuella', async () => {
  const {pasosEnCorte} = await import('../../resources/js/ingenieria/lectura/plantasEspeciales.js');
  const T = (texto, x, y) => ({tipo: 'texto', texto, centro: {x, y}});
  const pasos = Array.from({length: 19}, (_, i) => T(String(i + 1).padStart(2, '0'), i < 10 ? 7 : 5.8, 0.1 + 0.18 * i)), cotas = [T('N.P.T: -1.75', 0, 0.1), T('N.P.T: +1.67', 0, 3.52)];
  const [e] = pasosEnCorte([...pasos, ...cotas]);
  assert.deepEqual([e.contrapasos, e.contrahuella, e.cotaInicio, e.cotaFin, e.tramos], [19, 0.18, -1.75, 1.67, [{desde: 1, hasta: 10}, {desde: 11, hasta: 19}]]);
  assert.equal(pasosEnCorte(pasos).length, 0, 'sin N.P.T. que los cierre no se devuelve');
});

test('la columneta del cerco vecino, fuera del edificio y sin muro, no entra; la de dentro o la de un volado con muro sí', () => {
  const col = (x, y) => ({b: 0.4, h: 0.4, contorno: [{x: x - 0.2, y: y - 0.2}, {x: x + 0.2, y: y - 0.2}, {x: x + 0.2, y: y + 0.2}, {x: x - 0.2, y: y + 0.2}]});
  const columnas = [col(0, 0), col(8, 6)], c = (x, y) => ({x, y, b: 0.13, h: 0.25}), cerco = c(11.5, 3), dentroSinMuro = c(4, 3), volado = c(9.5, 3);
  const tramos = [tramo(9.5, 0, 9.5, 6, 0.15)];
  assert.deepEqual(columnetasFuera([cerco, dentroSinMuro, volado], tramos, columnas), [cerco]);
  assert.deepEqual(sinMontantes([cerco, dentroSinMuro, volado], tramos, columnas), [dentroSinMuro, volado]);
});

test('un eje rotulado distinto en cada punta es uno solo si uno de los nombres se repite en otro eje', async () => {
  const {detectarEjesNombrados} = await import('../../resources/js/ingenieria/lectura/lectorPlano.js');
  const linea = (x1, y1, x2, y2) => ({tipo: 'linea', capa: 'EJES', puntos: [{x: x1, y: y1}, {x: x2, y: y2}]});
  const burbuja = (x, y, n) => [{tipo: 'circulo', capa: 'EJES', centro: {x, y}, radio: 0.2, puntos: [{x, y}]}, {tipo: 'texto', capa: 'EJES', texto: n, alto: 0.18, centro: {x, y}}];
  const eje = (x, arriba, abajo) => [...burbuja(x, 8, arriba), ...burbuja(x, 0, abajo), linea(x, 7.8, x, 6), linea(x, 0.2, x, 2)];
  const nombres = (items) => detectarEjesNombrados(items).filter((e) => Math.abs(e.p.x - e.q.x) < 0.01).map((e) => e.nombre).sort();
  assert.deepEqual(nombres([...eje(2, 'A', '80'), ...eje(7, 'B', '80')]), ['A', 'B']);
  assert.deepEqual(nombres([...eje(2, 'A', '80'), ...eje(7, 'B', '81')]), ['80', '81', 'A', 'B'], 'con nombres únicos no se adivina');
});
