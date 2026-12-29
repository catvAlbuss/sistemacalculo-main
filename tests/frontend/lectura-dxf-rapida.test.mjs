import test from 'node:test';
import assert from 'node:assert/strict';
import * as dm from '@mlightcad/data-model';
import {instalarLecturaDxfRapida} from '../../resources/js/etabs/visor/lecturaDxfRapida.js';

const resumen = (db) => Object.fromEntries(Object.entries(db.objects).filter(([, v]) => v?.entries).map(([k, v]) => [k, [...v.entries()].map(([n, o]) => `${n}|${o.objectId}`).sort()]));
const leer = async (dxf) => { const db = new dm.AcDbDatabase(); await db.read(dxf, {readOnly: true}, dm.AcDbFileType.DXF); return db; };

test('reabrir un DXF con miles de registros: mismo resultado y sin comparar todos contra todos', async () => {
  const db = new dm.AcDbDatabase();
  db.createDefaultData();
  for (let i = 0; i < 6000; i++) { const x = new dm.AcDbXrecord(); db.objects.xrecord.setAt(x.objectId, x); }
  const dxf = db.dxfOut(undefined, 6);
  let t = performance.now();
  const antes = resumen(await leer(dxf)), lento = performance.now() - t;
  assert.ok(antes.xrecord.length >= 6000, 'la prueba lleva los registros');
  instalarLecturaDxfRapida(dm.AcDbDxfObjectsReader);
  instalarLecturaDxfRapida(dm.AcDbDxfObjectsReader); // una sola vez
  t = performance.now();
  const despues = resumen(await leer(dxf)), rapido = performance.now() - t;
  assert.deepEqual(despues, antes);
  assert.ok(rapido < lento, `${Math.round(lento)} ms → ${Math.round(rapido)} ms`);
});
