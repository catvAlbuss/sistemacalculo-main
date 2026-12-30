// Mide los MUROS que lee el agente contra la planilla firmada: largo de cimiento corrido (o de
// sobrecimiento) por módulo y por eje. Es la verdad más directa que hay de los muros: el ingeniero los
// acotó uno por uno.
//
//   METRADO_DETALLE=<carpeta> node scripts/agente/evaluar-metrado.mjs --sin-modulo   # una vez: los modelos
//   node scripts/agente/medir-muros.mjs <carpeta> <ingeniero.json> [--sobrecimiento] [--modulo=ilo-modulo-07,…]
import {readFileSync, existsSync} from 'node:fs';

const [carpeta, planillas] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const op = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const filtro = op('modulo')?.split(','), sobre = process.argv.includes('--sobrecimiento');
const categoria = sobre ? 'Sobrecimiento: concreto' : 'Cimiento corrido: concreto';
const ing = JSON.parse(readFileSync(planillas, 'utf8'));
const nor = (s) => String(s).toUpperCase().replace(/[´'`’′″"]/g, "'").replace(/\s+/g, '').replace(/^EJES?/, '');

let sumaE = 0, sumaI = 0; const razones = [];
for (const [m, v] of Object.entries(ing)) {
  if (filtro && !filtro.includes(m)) continue;
  const filas = (v.filas ?? v)[categoria], archivo = `${carpeta}/${m}.json`;
  if (!filas || !existsSync(archivo)) continue;
  const ejes = {}, suma = (e, i, l) => { (ejes[e] ??= [0, 0])[i] += l; };
  let total = 0;
  for (const f of filas) {
    const c = (Array.isArray(f) ? f : String(f).split('|')).map((q) => String(q ?? '').trim()), nombre = c[0];
    const n = c.slice(1).filter((q) => /^-?\d+(\.\d+)?$/.test(q)).map(Number);
    if (n.length < 5 || /C ?- ?Z|\bP\.?S\b|parasol/i.test(nombre)) continue; // los parasoles no son muro
    const largo = n.at(-1) / (n[2] * n[3]); // m³ / (ancho × alto): ya trae «simil» y «veces»
    if (!(largo > 0)) continue;
    total += largo;
    const que = nombre.match(/ejes?\s+(.*)$/i)?.[1] ?? nombre, dos = que.split(/\s+y\s+/i);
    for (const e of dos) suma(nor(e).replace(/^(.+)-\1$/, '$1'), 0, largo / dos.length);
  }
  const mod = JSON.parse(readFileSync(archivo, 'utf8')), cc = (mod.modelo ?? mod).cimientoCorrido ?? {};
  let leido = 0;
  for (const t of cc.tramos ?? []) { const l = t.cimiento ?? t.largo; leido += l; suma(nor(t.eje ?? '(sin eje)'), 1, l); }
  if (!(total > 0)) continue;
  sumaI += total; sumaE += Math.abs(leido - total); razones.push(leido / total);
  console.log(`${m.padEnd(18)} planilla ${total.toFixed(1).padStart(6)} m · agente ${leido.toFixed(1).padStart(6)} m · ${Math.round((100 * leido) / total)} %`);
  if (filtro) console.log(`   ${Object.entries(ejes).map(([k, [a, b]]) => `${k}: ${a.toFixed(1)}/${b.toFixed(1)}`).join('  ')}`);
}
const en = (t) => razones.filter((r) => Math.abs(r - 1) <= t).length;
console.log(`${razones.length} módulos · error ${Math.round((100 * sumaE) / sumaI)} % del largo · a ±10 %: ${en(0.1)} · a ±15 %: ${en(0.15)}`);
