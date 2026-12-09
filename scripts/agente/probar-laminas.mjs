// Prueba de generalización completa: corre la herramienta plano_estructuras (la misma
// que usa el chat) sobre una arquitectura cualquiera, con la plantilla del despacho, y
// guarda una vista previa SVG de las láminas generadas para compararlas con el
// expediente del ingeniero.
//
//   node scripts/agente/probar-laminas.mjs "<arquitectura.dwg>" "<vista>" [salida.svg] [platea|zapatas|auto]
//
// AGENTE_DXF=ruta.dxf guarda además el dibujo completo (arquitectura + láminas) para verlo
// en el visor real: node scripts/agente/ver-en-visor.mjs ruta.dxf
//
// Datos del proyecto (los del panel ▤) en AGENTE_DATOS, como JSON:
//   AGENTE_DATOS='{"hz":"0.60","df":"2.50","zona":"2","suelo":"S3","categoria":"A2"}'
//
// AGENTE_BIBLIOTECA=<proyecto a excluir|todo>: pórticos adaptados desde la biblioteca privada de
// detalles (storage/app/private/entrenamiento/biblioteca/portico); "p-xxxx" deja fuera las
// piezas de ese proyecto (para ver lo que saldría en un proyecto nuevo); "p-xxxx/modulo-NN" solo
// las de ese módulo.

import {readFileSync, writeFileSync} from 'node:fs';
import * as dm from '@mlightcad/data-model';
import {createDrawingContext} from '../../resources/js/ingenieria/cad/drawingContext.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {aplanarModelo} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {dxfParaVisor} from '../../resources/js/etabs/composables/useDrawingRecovery.js';
import {instalarRecorteXclip} from '../../resources/js/etabs/visor/recorteXclip.js';
import {cargarPlantillaAdaptativa} from './plantilla.mjs';

const [ruta, vista, salida, cimentacion] = process.argv.slice(2);
if (!ruta || !vista) { console.error('Uso: node scripts/agente/probar-laminas.mjs <arquitectura.dwg> <vista> [salida.svg] [cimentacion]'); process.exit(1); }

const {AcDbLibreDwgMainThreadConverter} = await import('@mlightcad/libredwg-converter/node');
dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
// Bloques recortados (XCLIP): se lee lo que AutoCAD muestra, como en el visor.
instalarRecorteXclip({AcDbLibreDwgConverter: (await import('@mlightcad/libredwg-converter')).AcDbLibreDwgConverter, AcDbBlockReference: dm.AcDbBlockReference});
const leer = async (archivo, tipo) => {
  const db = new dm.AcDbDatabase();
  const b = readFileSync(archivo);
  await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, tipo);
  return db;
};
const db = await leer(ruta, dm.AcDbFileType.DWG);
const cargarPlantilla = cargarPlantillaAdaptativa;

const datos = process.env.AGENTE_DATOS ? JSON.parse(process.env.AGENTE_DATOS) : {};
let zona = null;
const ctx = createDrawingContext({getDatabase: () => db, dm, loadTemplate: cargarPlantilla, getProjectData: () => datos, afterDraw: (z) => { if (z) zona = z; }});
// Como el panel en producción: detalles estándar y cortes del despacho publicados
// (AGENTE_SIN_ESTANDAR=1 para probar sin ellos).
{
  const {cargarDetallesEstandar, cargarCortesDespacho} = await import('./plantilla.mjs');
  const estandar = cargarDetallesEstandar(), cortes = cargarCortesDespacho();
  if (estandar?.length) ctx.detallesEstandar = estandar;
  if (cortes) ctx.bibliotecaDetalles = cortes;
}
if (process.env.AGENTE_BIBLIOTECA) {
  const {readdirSync} = await import('node:fs');
  const BIB = 'storage/app/private/entrenamiento/biblioteca/portico';
  const piezas = readdirSync(BIB).filter((f) => f.endsWith('.json')).map((f) => ({...JSON.parse(readFileSync(`${BIB}/${f}`, 'utf8')), archivo: f}));
  // "p-xxxx/modulo-03": sin las piezas de ese módulo (las del resto del proyecto sí).
  const [proyecto, modulo] = process.env.AGENTE_BIBLIOTECA.split('/');
  const excluir = proyecto === 'todo' ? null : {proyecto, ...(modulo ? {modulo} : {})};
  ctx.bibliotecaPorticos = {piezas, excluir};
}
// AGENTE_DECISIONES='[{"clave":"losa","valor":"maciza en los baños"}]': correcciones de la sesión,
// como las deja el chat (p. ej. para ver los detalles de losa maciza).
if (process.env.AGENTE_DECISIONES) ctx.memoria.decisionesSesion = JSON.parse(process.env.AGENTE_DECISIONES);
const antes = db.tables.blockTable.modelSpace.newIterator().toArray().length;
const t0 = Date.now();
// AGENTE_ARGS='{"columnas_en_cruces":"0.25x0.25"}': argumentos extra del pedido, como los daría el chat.
const r = await SKILLS.find((s) => s.name === 'plano_estructuras').run({vista, ...(cimentacion ? {cimentacion} : {}), ...(process.env.AGENTE_ARGS ? JSON.parse(process.env.AGENTE_ARGS) : {})}, ctx);
console.log(`(${Date.now() - t0} ms)`, JSON.stringify(r, null, 1));
// AGENTE_SECCIONES=1: qué va en cada lámina (planos, cuadros y detalles), para compararlo con el expediente.
if (process.env.AGENTE_SECCIONES) {
  const porLamina = new Map();
  for (const s of ctx.memoria.paqueteLaminas?.secciones ?? []) (porLamina.get(s.lamina) ?? porLamina.set(s.lamina, []).get(s.lamina)).push(s.titulo ?? s.tipo);
  for (const [l, ts] of porLamina) console.log(`${l}: ${ts.join(' · ')}`);
}
if (process.env.AGENTE_DXF) {
  // Dibujo completo y la zona de las láminas (unidades del dibujo) para ver-en-visor.mjs.
  // Como lo guarda la copia de recuperación del visor: letras en Windows-1252, no "\U+00D3".
  writeFileSync(process.env.AGENTE_DXF, dxfParaVisor(db.dxfOut(undefined, 6)));
  writeFileSync(`${process.env.AGENTE_DXF}.json`, JSON.stringify({zona, laminas: r.laminas}, null, 1));
  console.log(`Dibujo para el visor real: ${process.env.AGENTE_DXF} (zona de láminas ${JSON.stringify(zona)})`);
}

if (salida && r.ok) {
  const nuevas = db.tables.blockTable.modelSpace.newIterator().toArray().slice(antes);
  const {items} = aplanarModelo(nuevas);
  const pts = items.flatMap((it) => it.puntos ?? [it.centro]).filter((p) => p && Number.isFinite(p.x));
  const xs = pts.map((p) => p.x).sort((a, b) => a - b), ys = pts.map((p) => p.y).sort((a, b) => a - b);
  const x0 = xs[0], x1 = xs.at(-1), y0 = ys[0], y1 = ys.at(-1);
  const W = 4000, f = W / (x1 - x0), H = Math.ceil((y1 - y0) * f);
  const X = (x) => ((x - x0) * f).toFixed(1), Y = (y) => ((y1 - y) * f).toFixed(1);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const partes = items.map((it) => {
    if (it.tipo === 'linea' || it.tipo === 'poli') return `<polyline points="${it.puntos.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')}${it.cerrada ? ` ${X(it.puntos[0].x)},${Y(it.puntos[0].y)}` : ''}"/>`;
    if (it.tipo === 'circulo') return `<circle cx="${X(it.centro.x)}" cy="${Y(it.centro.y)}" r="${(it.radio * f).toFixed(1)}"/>`;
    // Con su giro y su punto de inserción (ancla del MTEXT: 1 arriba-izq … 5 centro … 9 abajo-der; TEXT: 7).
    if (it.tipo === 'texto' && it.texto) {
      const a = it.ancla ?? 5, h = ['start', 'middle', 'end'][(a - 1) % 3], v = ['hanging', 'central', 'alphabetic'][Math.floor((a - 1) / 3)];
      return `<text x="${X(it.centro.x)}" y="${Y(it.centro.y)}" font-size="${Math.max(1, it.alto * f).toFixed(1)}" text-anchor="${h}" dominant-baseline="${v}"${it.rot ? ` transform="rotate(${-it.rot} ${X(it.centro.x)} ${Y(it.centro.y)})"` : ''}>${esc(it.texto)}</text>`;
    }
    return '';
  });
  writeFileSync(salida, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#fff"/><g fill="none" stroke="#000" stroke-width="0.6">${partes.filter((p) => !p.startsWith('<text')).join('')}</g><g font-family="Arial" fill="#000">${partes.filter((p) => p.startsWith('<text')).join('')}</g></svg>`);
  console.log(`Vista previa: ${salida} (${items.length} elementos)`);
}
