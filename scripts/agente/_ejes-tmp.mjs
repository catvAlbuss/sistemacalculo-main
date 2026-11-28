import {readFileSync} from 'node:fs';
import * as dm from '@mlightcad/data-model';
import {aplanarModelo, detectarVistas, leerVista} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
const {AcDbLibreDwgMainThreadConverter} = await import('@mlightcad/libredwg-converter/node');
dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
const db = new dm.AcDbDatabase(); const b = readFileSync(process.argv[2]);
await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, dm.AcDbFileType.DWG);
const {items} = aplanarModelo(db.tables.blockTable.modelSpace.newIterator().toArray());
const filtro = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
for (const v of detectarVistas(items)) { let l; try { l = leerVista(items, v); } catch { continue; } if (l.columnas.length < 3 || (filtro && !filtro.test(v.titulo))) continue;
  console.log('vista', v.titulo, 'cols', l.columnas.length);
  for (const e of l.ejes) console.log(' eje', e.nombre.padEnd(4), e.inclinado ? 'INCL' : '    ', e.p.x.toFixed(2), e.p.y.toFixed(2), '→', e.q.x.toFixed(2), e.q.y.toFixed(2));
  for (const c of l.columnas.filter((c) => /´|'/.test(c.eje) || true).slice(0, 40)) { const n = c.nodo; const d = l.ejes.filter((e) => String(c.eje).split('/').includes(e.nombre)).map((e) => { const L = Math.hypot(e.q.x - e.p.x, e.q.y - e.p.y); return `${e.nombre}:${(Math.abs((n.x - e.p.x) * (e.q.y - e.p.y) - (n.y - e.p.y) * (e.q.x - e.p.x)) / L).toFixed(2)}`; }); console.log(' col', String(c.eje).padEnd(8), c.tipo, n.x.toFixed(2), n.y.toFixed(2), 'dist a sus ejes', d.join(' ')); }
  break; }
process.exit(0);
