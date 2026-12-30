// Imagen dentro del plano: AutoCAD descartaba el DXF entero («Invalid or incomplete DXF input») porque la
// librería escribe el alto del píxel del IMAGEDEF en el código 12 y va en 21, tras el 11.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as dm from '@mlightcad/data-model';
import {dxfParaAutocad, exportarDxfAutocad} from '../../resources/js/etabs/visor/dxfAutocad.js';

const registros = (t) => {
  const l = t.split('\r\n'), out = [];
  for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === '0') out.push({que: l[i + 1], p: []}); else out.at(-1).p.push([l[i], l[i + 1]]);
  return out;
};
const dxf = (...definicion) => ['0', 'SECTION', '2', 'ENTITIES', '0', 'IMAGE', '5', 'A1', '100', 'AcDbEntity', '8', '0', '100', 'AcDbRasterImage', '340', 'B1', '360', 'C1', '0', 'LINE', '5', 'A2', '8', '0', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'OBJECTS', '0', 'DICTIONARY', '5', 'C', '330', '0', '3', 'ACAD_IMAGE_DICT', '350', 'D1', '0', 'DICTIONARY', '5', 'D1', '330', 'C', '3', 'foto', '350', 'B1',
  '0', 'IMAGEDEF', '5', 'B1', '330', 'D1', '100', 'AcDbRasterImageDef', '90', '0', '1', 'foto.png', '10', '640', '20', '480', ...definicion, '280', '1', '281', '0',
  '0', 'IMAGEDEF_REACTOR', '5', 'C1', '330', 'A1', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');

test('IMAGEDEF: el ancho del píxel en 11 va seguido de su alto en 21', () => {
  const r = registros(dxfParaAutocad(dxf('11', '0.5', '12', '0.25'))), {p} = r.find((x) => x.que === 'IMAGEDEF'), i = p.findIndex((q) => q[0] === '11');
  assert.deepEqual(p.slice(i, i + 2), [['11', '0.5'], ['21', '0.25']]);
  assert.ok(!p.some((q) => q[0] === '12'));
  assert.ok(r.some((x) => x.que === 'IMAGE') && r.some((x) => x.que === 'IMAGEDEF_REACTOR'));
  const bien = registros(dxfParaAutocad(dxf('11', '0.5', '21', '0.25'))).find((x) => x.que === 'IMAGEDEF').p;
  assert.deepEqual(bien, p, 'el que ya venía bien queda igual');
});

test('sin el tamaño del píxel se omiten la definición, su imagen y sus referencias; lo demás sigue', () => {
  for (const d of [[], ['11', '0.5'], ['11', '0', '12', '0']]) {
    const t = dxfParaAutocad(dxf(...d)), r = registros(t);
    assert.ok(!r.some((x) => /^IMAGE/.test(x.que)));
    assert.ok(r.some((x) => x.que === 'LINE'));
    assert.ok(!r.some((x) => x.p.some((q) => ['340', '350', '360'].includes(q[0]) && ['B1', 'C1'].includes(q[1]))));
  }
});

test('un dibujo de la librería con una imagen sale con su definición entera', () => {
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  const def = new dm.AcDbRasterImageDef();
  def.sourceFileName = 'foto.png';
  def.imageSize = new dm.AcGePoint2d(640, 480);
  def.pixelSize = new dm.AcGePoint2d(0.5, 0.25);
  db.objects.imageDefinition.setAt('foto', def);
  const {p} = registros(exportarDxfAutocad(db, {AcDbHatch: dm.AcDbHatch})).find((x) => x.que === 'IMAGEDEF');
  assert.deepEqual(p.filter((q) => ['11', '12', '21'].includes(q[0])).map(([c, v]) => [c, Number(v)]), [['11', 0.5], ['21', 0.25]]);
});
