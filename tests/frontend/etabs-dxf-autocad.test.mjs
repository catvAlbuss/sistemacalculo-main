// «Exportar DXF» en el formato que AutoCAD acepta. Cada caso salió de un rechazo real de AutoCAD 2021
// (accoreconsole) con planos del despacho; aquí se comprueba la forma del archivo sin AutoCAD.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as dm from '@mlightcad/data-model';
import {dxfParaAutocad, exportarDxfAutocad, instalarDxfAutocad, instalarPatronesDeDxf, lineasDePatronGiradas} from '../../resources/js/etabs/visor/dxfAutocad.js';

const registros = (t) => {
  const l = t.split('\r\n'), out = [];
  for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === '0') out.push({que: l[i + 1], p: []}); else out.at(-1).p.push([l[i], l[i + 1]]);
  return out;
};
const dxf = (...grupos) => `${grupos.flat().join('\n')}\n`;
const seccion = (nombre, ...grupos) => ['0', 'SECTION', '2', nombre, ...grupos.flat(), '0', 'ENDSEC'];
const entidad = (...grupos) => registros(dxfParaAutocad(dxf(seccion('ENTITIES', grupos), '0', 'EOF'))).slice(1, -2);
const v = (r, c) => r.p.find((p) => p[0] === c)?.[1];

test('un dibujo real sale en 2007, con estilo de trazado y sin restos', () => {
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  const linea = new dm.AcDbLine({x: 0, y: 0, z: 0}, {x: 1, y: 1, z: 0});
  db.tables.blockTable.modelSpace.appendEntity(linea);
  const r = registros(exportarDxfAutocad(db, {AcDbHatch: dm.AcDbHatch}));
  assert.equal(r[0].p[2][1], 'AC1021');
  assert.ok(r.some((x) => x.que === 'LINE'));
  const estilo = r.find((x) => x.que === 'ACDBPLACEHOLDER');
  assert.ok(estilo);
  for (const capa of r.filter((x) => x.que === 'LAYER')) assert.equal(v(capa, '390'), v(estilo, '5'));
  assert.ok(!r.some((x) => ['XRECORD', 'MLEADERSTYLE', 'CLASS'].includes(x.que)));
  const handles = r.filter((x) => x.que !== 'SECTION').map((x) => v(x, x.que === 'DIMSTYLE' ? '105' : '5')).filter(Boolean);
  assert.equal(new Set(handles).size, handles.length, 'handles sin repetir');
});

test('sombreado: contorno exterior marcado, y el sólido sin datos de patrón', () => {
  const comun = ['0', 'HATCH', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbHatch', '2', 'ANSI31'];
  const contorno = ['71', '1', '91', '1', '92', '2', '72', '0', '73', '1', '93', '0', '97', '0', '75', '1', '76', '1', '52', '0', '41', '1', '77', '0', '78', '0', '98', '0'];
  const [trama] = entidad(...comun, '70', '0', ...contorno), [solido] = entidad(...comun, '70', '1', ...contorno);
  assert.equal(v(trama, '92'), '3');
  assert.equal(v(trama, '71'), '0');
  assert.equal(v(trama, '78'), '0');
  assert.equal(v(solido, '78'), undefined);
  assert.equal(v(solido, '98'), '0');
});

test('el paso del patrón gira con su línea', () => {
  const [l] = lineasDePatronGiradas([{angle: Math.PI / 2, base: {x: 0, y: 0}, offset: {x: 0, y: 1}, dashLengths: []}]);
  assert.ok(Math.abs(l.offset.x + 1) < 1e-9 && Math.abs(l.offset.y) < 1e-9);
});

test('grosor de línea: el índice del DWG pasa a 1/100 mm; el de un DXF no se toca', () => {
  const linea = (g) => ['0', 'LINE', '5', '1', '100', 'AcDbEntity', '8', '0', '370', g];
  assert.deepEqual(entidad(...linea('29'), ...linea('7'), ...linea('31')).map((e) => v(e, '370')), ['-1', '25', '-3']);
  assert.deepEqual(entidad(...linea('25'), ...linea('-1')).map((e) => v(e, '370')), ['25', '-1']);
});

test('bloque con atributos los anuncia y el símbolo ≤ queda legible', () => {
  const r = entidad('0', 'INSERT', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbBlockReference', '2', 'P',
    '0', 'ATTRIB', '5', '2', '100', 'AcDbEntity', '8', '0', '100', 'AcDbText', '40', '1', '1', 'H\\U+22640.30', '100', 'AcDbText', '73', '0', '100', 'AcDbAttribute', '2', 'A',
    '0', 'SEQEND', '5', '3');
  assert.equal(v(r[0], '66'), '1');
  assert.equal(v(r[1], '1'), 'H≤0.30');
  assert.equal(r[1].p.filter((p) => p[1] === 'AcDbText').length, 1);
});

test('cota lineal: la línea de cota va en 10; una angular se inserta como bloque', () => {
  const cota = (clase, sub) => ['0', 'DIMENSION', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbDimension', '2', '*D1', '10', '0', '20', '0', '30', '0', '70', clase, '340', '9', '100', sub, '13', '1', '23', '2', '33', '0', '14', '3', '24', '4', '34', '0', '15', '5', '25', '6', '35', '0'];
  const [lineal] = entidad(...cota('0', 'AcDbAlignedDimension')), [angular] = entidad(...cota('130', 'AcDb3PointAngularDimension'));
  assert.deepEqual([v(lineal, '10'), v(lineal, '20'), v(lineal, '340')], ['5', '6', undefined]);
  assert.equal(lineal.p.at(-1)[1], 'AcDbRotatedDimension');
  assert.equal(angular.que, 'INSERT');
  assert.equal(v(angular, '2'), '*D1');
});

test('directriz múltiple: queda su línea y su texto', () => {
  const r = entidad('0', 'MULTILEADER', '5', '1', '330', '2', '100', 'AcDbEntity', '8', 'COTAS', '100', 'AcDbMLeader', '1', '3Ø5/8"', '12', '9', '22', '8', '32', '0', '40', '0.1', '171', '1', '90', '2', '10', '1', '20', '2', '30', '0', '10', '3', '20', '4', '30', '0');
  assert.deepEqual(r.map((x) => x.que), ['LWPOLYLINE', 'MTEXT']);
  assert.equal(v(r[1], '1'), '3Ø5/8"');
  assert.ok(r.every((x) => v(x, '8') === 'COTAS'));
});

test('«Exportar DXF» conserva el nombre y descarga el archivo corregido', () => {
  let bajado = null;
  class Conv { convert() {} getBaseName(n) { return n.replace(/\.[^.]+$/, ''); } createFileAndDownloadIt(t, n) { bajado = [t, n]; } }
  const doc = {fileName: 'casa.dwg', database: {dxfOut: (a, b, version) => dxf(seccion('HEADER', '9', '$ACADVER', '1', version), '0', 'EOF')}};
  instalarDxfAutocad({AcApDxfConvertor: Conv, AcApDocManager: {instance: {curDocument: doc}}});
  new Conv().convert();
  assert.equal(bajado[1], 'casa.dxf');
  assert.match(bajado[0], /AC1021/);
});

test('inserción sin bloque fuera (con sus atributos); cota vertical guardada con ángulo 0 mide', () => {
  const r = entidad('0', 'INSERT', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbBlockReference', '10', '0', '20', '0', '0', 'ATTRIB', '5', '2', '1', 'X', '0', 'SEQEND', '5', '3', '0', 'POINT', '5', '4');
  assert.deepEqual(r.map((x) => x.que), ['POINT']);
  const cota = (x14, giro) => entidad('0', 'DIMENSION', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbDimension', '2', '*D1', '70', '0', '42', '0.6', '100', 'AcDbRotatedDimension', '13', '1', '23', '2', '14', x14, '24', '1.4', '15', '1.1', '25', '1.4', '50', giro)[0];
  assert.equal(v(cota('1', '0'), '50'), '90');
  assert.equal(v(cota('1', '90'), '50'), '90');
  assert.equal(v(cota('1.6', '0'), '50'), '0', 'la horizontal no se toca');
});

test('cota con una variable de estilo sin valor: sale sin esa variable; tabla vacía fuera', () => {
  const r = registros(dxfParaAutocad(dxf(seccion('TABLES', '0', 'APPID', '2', 'ACAD'), seccion('ENTITIES', '0', 'DIMENSION', '5', '1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbDimension', '2', '*D1', '70', '0', '42', '2', '100', 'AcDbRotatedDimension', '13', '1', '23', '2', '14', '3', '24', '2', '15', '3', '25', '4', '50', '0',
    '1001', 'ACAD', '1000', 'DSTYLE', '1002', '{', '1070', '279', '1070', '1', '1070', '342', '1070', '371', '1070', '5', '1070', '343', '1005', 'A1', '1002', '}'), '0', 'EOF'))).find((x) => x.que === 'DIMENSION');
  assert.deepEqual(r.p.slice(r.p.findIndex((p) => p[0] === '1002')).map((p) => p[1]), ['{', '279', '1', '371', '5', '343', 'A1', '}']);
  const tabla = (filas) => entidad('0', 'ACAD_TABLE', '5', '1', '100', 'AcDbTable', '91', filas, '92', filas, '0', 'POINT', '5', '4').map((x) => x.que);
  assert.deepEqual(tabla('0'), ['POINT']);
  assert.deepEqual(tabla('3'), ['ACAD_TABLE', 'POINT']);
});

test('datos extendidos corruptos fuera; un DXF reabierto recupera su estilo de trazado', () => {
  const t = dxfParaAutocad(dxf(
    seccion('TABLES', '0', 'APPID', '2', 'ACAD', '0', 'APPID', '2', 'OTRO', '0', 'LAYER', '5', '10', '100', 'AcDbLayerTableRecord', '2', '0'),
    seccion('ENTITIES', '0', 'POINT', '5', '1', '1001', 'ACAD', '1010', '0', '1000', '1', '1045', '0', '1001', 'OTRO', '1070', '3',
      '0', 'LINE', '5', '2', '1001', 'ACAD', '1010', '0', '1020', '0', '1030', '0', '1000', '0', '1022', '0'),
    seccion('OBJECTS', '0', 'DICTIONARY', '5', 'C', '330', '0', '3', 'ACAD_PLOTSTYLENAME', '350', 'E'), '0', 'EOF'));
  const r = registros(t), punto = r.find((x) => x.que === 'POINT'), dic = r.find((x) => x.que === 'DICTIONARY');
  assert.deepEqual(punto.p.filter((p) => p[0].length === 4), [['1001', 'OTRO'], ['1070', '3']]);
  assert.ok(!r.find((x) => x.que === 'LINE').p.some((p) => p[0].length === 4));
  const normal = r.find((x) => x.que === 'ACDBPLACEHOLDER'), estilos = r.find((x) => x.que === 'ACDBDICTIONARYWDFLT');
  assert.equal(v(r.find((x) => x.que === 'LAYER'), '390'), v(normal, '5'));
  assert.deepEqual(dic.p.filter((p) => p[0] === '350'), [['350', v(estilos, '5')]]);
});

test('un DXF reabierto conserva sus patrones: ni dobles ni girados dos veces', async () => {
  instalarPatronesDeDxf(dm.AcDbHatch);
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  const h = new dm.AcDbHatch();
  db.tables.blockTable.modelSpace.appendEntity(h);
  h.patternName = 'NET'; h.patternAngle = Math.PI / 6; h.patternScale = 0.02;
  h.add(new dm.AcGePolyline2d([{x: 0, y: 0}, {x: 1, y: 0}, {x: 1, y: 1}, {x: 0, y: 1}], true));
  const angulos = (t) => registros(t).find((r) => r.que === 'HATCH').p.filter((p) => p[0] === '53').map((p) => Math.round(Number(p[1])));
  const uno = exportarDxfAutocad(db, {AcDbHatch: dm.AcDbHatch});
  const otra = new dm.AcDbDatabase();
  await otra.read(new TextEncoder().encode(uno).buffer, {readOnly: true}, dm.AcDbFileType.DXF);
  assert.deepEqual(angulos(uno), [30, 120]);
  assert.deepEqual(angulos(exportarDxfAutocad(otra, {AcDbHatch: dm.AcDbHatch})), [30, 120]);
});
