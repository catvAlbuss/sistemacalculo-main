// Datos para la red que reconoce capas por su forma: una fila por capa de cada plano en caché, con el
// papel que dice su nombre como etiqueta. Sale a storage/app/private/entrenamiento/modelos/capas.csv
// (privado). Luego: cargo run --release --manifest-path entrenador-rust/Cargo.toml -- <csv> <salida.js>
//
//   node scripts/agente/dataset-capas.mjs
import {readdirSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {PLANOS} from './planos.mjs';
import {detectarVistas} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {RASGOS, rasgosDeCapas, papelPorNombre, dentroDeVistas, unidadesPorMetro} from '../../resources/js/ingenieria/lectura/capasPorForma.js';

const CACHE = join(PLANOS, 'cache');
// Proyecto del archivo (la validación deja fuera proyectos enteros, no archivos).
export const proyectoDe = (f) => (/VINCHOS/i.test(f) ? 'vinchos' : /INICIAL/i.test(f) ? 'inicial' : /EUCALIPTO/i.test(f) ? 'edificio9' : /^\d+\.\s?MODULO/i.test(f) ? 'ilo' : 'otros');

function filasDe(f) {
  const {items} = JSON.parse(readFileSync(join(CACHE, f), 'utf8'));
  const cuenta = new Map();
  for (const it of items) cuenta.set(it.capa, (cuenta.get(it.capa) ?? 0) + 1);
  const arq = /arquitec|EUCALIPTO/i.test(f) ? 1 : 0;
  // Cada capa entra dos veces: en todo el archivo y solo dentro de las plantas (así se usa para los muros).
  const k = unidadesPorMetro(items), vistas = detectarVistas(items), planta = vistas.length ? dentroDeVistas(items, vistas) : [];
  const enPlanta = new Map(); for (const it of planta) enPlanta.set(it.capa, (enPlanta.get(it.capa) ?? 0) + 1);
  return [...[...rasgosDeCapas(items, k)].filter(([capa]) => cuenta.get(capa) >= 4), ...[...rasgosDeCapas(planta, k)].filter(([capa]) => enPlanta.get(capa) >= 4)].filter(([capa]) => papelPorNombre(capa))
    .map(([capa, r]) => [proyectoDe(f), arq, papelPorNombre(capa), ...r].join(','));
}

if (isMainThread) {
  const archivos = readdirSync(CACHE).filter((f) => f.endsWith('.json')), n = 4;
  const partes = await Promise.all(Array.from({length: n}, (_, i) => new Promise((ok, mal) => {
    const w = new Worker(new URL(import.meta.url), {workerData: archivos.filter((_, j) => j % n === i)});
    w.on('message', ok); w.on('error', mal);
  })));
  const filas = partes.flat().sort();
  mkdirSync(join(PLANOS, 'modelos'), {recursive: true});
  const salida = join(PLANOS, 'modelos', 'capas.csv');
  writeFileSync(salida, `proyecto,arquitectura,papel,${RASGOS.join(',')}\n${filas.join('\n')}\n`);
  const c = {}; for (const f of filas) { const [p, , papel] = f.split(','); (c[p] ??= {})[papel] = (c[p][papel] ?? 0) + 1; }
  console.table(c); console.log(`${filas.length} capas en ${salida}`);
} else parentPort.postMessage(workerData.flatMap(filasDe));
