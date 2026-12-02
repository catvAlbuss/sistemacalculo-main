// Vuelve a comprobar cada cita de criterios/normasPorElemento.js contra el texto de la norma: el
// artículo existe y, a continuación de él, aparecen las frases que respaldan lo que el agente dice.
// Los textos son privados (storage/app/private/normas/, fuera de git): sin ellos no se puede comprobar.
//
//   node scripts/agente/verificar-citas-norma.mjs
import {readFileSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {citasPorComprobar} from '../../resources/js/ingenieria/criterios/normasPorElemento.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'storage', 'app', 'private', 'normas');
// ventana: renglones con texto que se leen después del artículo (el ACI viene con un símbolo por renglón).
export const TEXTOS = {
  e060: {ruta: join(RAIZ, 'e060-2009', 'norma.utf8.txt'), ventana: 45},
  aci: {ruta: join(RAIZ, 'aci318m-14', 'norma.txt'), ventana: 110},
  ec2: {ruta: join(RAIZ, 'ec2-2004', 'norma.txt'), ventana: 80},
};
const RUIDO = /Copyright American|Provided by IHS|Licensee=|Not for Resale|No reproduction|^[-`,]+$/;

export const textosDisponibles = () => Object.values(TEXTOS).every((t) => existsSync(t.ruta));

const cache = new Map();
function renglones(clave) {
  if (!cache.has(clave)) {
    cache.set(clave, readFileSync(TEXTOS[clave].ruta, 'utf8').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !RUIDO.test(l)));
  }
  return cache.get(clave);
}

// {ok, falta: [frases no halladas]} probando cada aparición del ancla (hay índices y referencias cruzadas).
export function comprobarCita(cita) {
  if (!cita.prueba) return {ok: false, falta: ['sin huella']};
  const L = renglones(cita.texto), ancla = new RegExp(cita.prueba.ancla);
  let mejor = null;
  for (let i = 0; i < L.length; i++) {
    if (!ancla.test(L[i])) continue;
    const trozo = L.slice(i, i + TEXTOS[cita.texto].ventana).join(' ');
    const falta = cita.prueba.frases.filter((f) => !new RegExp(f, 'i').test(trozo));
    if (!falta.length) return {ok: true, falta: []};
    if (!mejor || falta.length < mejor.length) mejor = falta;
  }
  return {ok: false, falta: mejor ?? ['no encuentro el artículo']};
}

export function comprobarTodas() {
  return citasPorComprobar().map((c) => ({...c, ...comprobarCita(c)}));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!textosDisponibles()) { console.log('Faltan los textos privados de las normas: no se puede comprobar.'); process.exit(2); }
  const r = comprobarTodas();
  for (const c of r) console.log(`${c.ok ? ' OK ' : 'MAL '} ${c.art}${c.ok ? '' : `  → falta: ${c.falta.join(' | ')}`}`);
  const mal = r.filter((c) => !c.ok).length;
  console.log(`\n${r.length - mal} de ${r.length} citas comprobadas en el texto.`);
  process.exit(mal ? 1 : 0);
}
