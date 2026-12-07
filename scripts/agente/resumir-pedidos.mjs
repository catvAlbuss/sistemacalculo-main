// Resume los pedidos de dibujo que el agente NO supo hacer (AgentePedidosController →
// storage/app/private/aprendizaje/pedidos.jsonl) agrupados por tema, para priorizar qué herramienta
// construir. Local y sin red: solo lee el archivo que se le pasa.
//
//   node scripts/agente/resumir-pedidos.mjs [ruta/pedidos.jsonl] [--json] [--ejemplos=3]
//
// Cada pedido va a UN tema (el de más palabras clave; a igualdad, el primero de la lista). Por tema:
// cuántos, %, herramientas que el modelo intentó, errores más repetidos y ejemplos.
import {readFileSync, existsSync} from 'node:fs';
import {resolve, dirname, basename} from 'node:path';
import {fileURLToPath} from 'node:url';

// Temas en orden de prioridad (a igualdad de coincidencias gana el primero). Palabras sin tildes.
export const TEMAS = [
  {tema: 'cotas', claves: [/\bcota/, /\bacot/, /dimension/, /\bmedidas? (?:en|de|del) (?:el )?plano/, /\bdistancias?\b/]},
  {tema: 'despiece y acero', claves: [/despiece/, /\bacero/, /\barmad/, /\bvarilla/, /\bbarras?\b/, /estribo/, /\bfierro/, /\bbaston/, /traslape|empalme/, /ø|\b(?:1\/4|3\/8|1\/2|5\/8|3\/4)\b/]},
  {tema: 'cortes y detalles', claves: [/\bcortes?\b/, /\bsecci[o]n(?:es)? (?:de|transversal|tipica)/, /\bdetalles?\b/, /\belevaci/]},
  {tema: 'escaleras', claves: [/escaler/, /\bpasos?\b/, /contrapaso/, /\bdescanso/, /\bgarganta/]},
  {tema: 'textos y rótulos', claves: [/\btextos?\b/, /\bletras?\b/, /\btitulos?\b/, /\brotul/, /\bmembrete/, /\bcajetin/, /\bnotas?\b/, /\bleyenda/, /\bescribe|\bescribir|\bpon(?:er)? (?:el )?nombre/]},
  {tema: 'vigas', claves: [/\bvigas?\b/, /\bperalte/, /\bv-?\d{3}/]},
  {tema: 'columnas y placas', claves: [/\bcolumna/, /\bplacas?\b/, /\bmuros? de corte/, /\bc-?\d\b/]},
  {tema: 'losas', claves: [/\blosa/, /aligerad/, /vigueta/, /\bmaciza/]},
  {tema: 'cimentación', claves: [/ciment/, /zapata/, /\bplatea/, /cimiento/, /sobrecimiento/]},
  {tema: 'ejes y grilla', claves: [/\bejes?\b/, /\bgrilla/, /\bburbuja/]},
  {tema: 'láminas y presentación', claves: [/\blamina/, /\bplantilla/, /\bescala/, /\bimprim/, /\bpdf\b/, /\bmarco/, /\bhoja\b/]},
  {tema: 'editar, mover o borrar', claves: [/\bmueve|\bmover|\bdesplaz/, /\bborra|\belimina|\bquita/, /\bcopia|\bduplica/, /\bgira|\brota/, /\bcambia de lugar/]},
  {tema: 'capas, colores y estilo', claves: [/\bcapas?\b/, /\bcolor/, /\bgrosor/, /\blinea (?:discontinua|punteada|gruesa)/, /\bachur|\bhatch/]},
  {tema: 'metrado', claves: [/metrad/, /\bplanilla/, /\bpresupuest/]},
];

const plano = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function temaDe(texto) {
  const t = plano(texto);
  let mejor = null;
  for (const {tema, claves} of TEMAS) {
    const n = claves.filter((re) => re.test(t)).length;
    if (n && (!mejor || n > mejor.n)) mejor = {tema, n};
  }
  return mejor?.tema ?? 'otros';
}

// Pedidos (objetos de pedidos.jsonl) → [{tema, n, pct, herramientas, errores, ejemplos}] por n.
export function resumirPedidos(pedidos, {ejemplos = 3} = {}) {
  const validos = pedidos.filter((p) => p && typeof p.texto === 'string' && p.texto.trim());
  const grupos = new Map();
  for (const p of validos) {
    const tema = temaDe(p.texto);
    const g = grupos.get(tema) ?? {tema, n: 0, herramientas: new Map(), errores: new Map(), ejemplos: [], vistos: new Set()};
    g.n++;
    for (const h of Array.isArray(p.herramientas) ? p.herramientas : []) g.herramientas.set(h, (g.herramientas.get(h) ?? 0) + 1);
    for (const e of Array.isArray(p.errores) ? p.errores : []) { const k = String(e).slice(0, 120); g.errores.set(k, (g.errores.get(k) ?? 0) + 1); }
    const clave = plano(p.texto).replace(/\s+/g, ' ').trim();
    if (g.ejemplos.length < ejemplos && !g.vistos.has(clave)) { g.vistos.add(clave); g.ejemplos.push(p.texto.trim().replace(/\s+/g, ' ').slice(0, 160)); }
    grupos.set(tema, g);
  }
  const orden = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => ({nombre: k, n}));
  return [...grupos.values()].sort((a, b) => b.n - a.n || a.tema.localeCompare(b.tema)).map((g) => ({
    tema: g.tema, n: g.n, pct: Math.round((1000 * g.n) / (validos.length || 1)) / 10,
    herramientas: orden(g.herramientas), errores: orden(g.errores), ejemplos: g.ejemplos,
  }));
}

export function leerPedidos(ruta) {
  return readFileSync(ruta, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

function main() {
  const args = process.argv.slice(2);
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const ruta = resolve(args.find((a) => !a.startsWith('--')) ?? resolve(raiz, 'storage/app/private/aprendizaje/pedidos.jsonl'));
  const ejemplos = Number(args.find((a) => a.startsWith('--ejemplos='))?.slice(10)) || 3;
  if (!existsSync(ruta)) { console.error(`No existe ${ruta}: aún no hay pedidos registrados.`); process.exit(1); }
  const pedidos = leerPedidos(ruta);
  const resumen = resumirPedidos(pedidos, {ejemplos});
  if (args.includes('--json')) { console.log(JSON.stringify({total: pedidos.length, temas: resumen}, null, 1)); return; }
  console.log(`${pedidos.length} pedidos sin resolver en ${basename(ruta)}, por tema (lo de arriba es lo que más falta):\n`);
  for (const g of resumen) {
    console.log(`${String(g.n).padStart(4)}  ${String(g.pct).padStart(5)} %  ${g.tema}`);
    if (g.herramientas.length) console.log(`        intentó: ${g.herramientas.map((h) => `${h.nombre} (${h.n})`).join(', ')}`);
    if (g.errores.length) console.log(`        errores: ${g.errores.slice(0, 3).map((e) => `«${e.nombre}» (${e.n})`).join('; ')}`);
    for (const e of g.ejemplos) console.log(`        · ${e}`);
  }
}

if (process.argv[1] && basename(process.argv[1]) === basename(fileURLToPath(import.meta.url))) main();
