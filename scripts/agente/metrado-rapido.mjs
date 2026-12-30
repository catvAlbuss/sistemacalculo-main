// Vuelve a metrar los modelos ya generados (sin releer los DWG) y compara con el ingeniero, en segundos.
// Sirve para afinar metrado.js; lo que cambie la lectura o el dibujo se mide con evaluar-metrado.mjs.
//
//   METRADO_DETALLE=<carpeta> node scripts/agente/evaluar-metrado.mjs --sin-modulo   # una vez: guarda los modelos
//   node scripts/agente/metrado-rapido.mjs <carpeta> [--ver=<categoría>] [--modulo=vinchos-modulo-02]
import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {cpus} from 'node:os';
import ExcelJS from 'exceljs';
import {PLANOS} from './planos.mjs';
import {paresDelManifiesto} from './pares-entrenamiento.mjs';
import {claveModulo} from './aprender-reglas-metrado.mjs';
import {CATEGORIAS, leerPlanillaMetrado, leerHoja, categoriasDelIngeniero, categoriaPorDescripcion, usaCodigoDelDespacho, moduloDeTitulo} from './planilla-metrado.mjs';

const [carpeta, ...resto] = process.argv.slice(2);
const op = (n) => resto.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const txt = (c) => { const v = c?.value; return v && typeof v === 'object' ? String(v.result ?? v.text ?? v.richText?.map((r) => r.text).join('') ?? '') : String(v ?? ''); };

if (op('hijo')) { // un módulo, con las reglas aprendidas sin él
  const {metradoEstructuras} = await import('../../resources/js/ingenieria/metrado/metrado.js');
  const m = metradoEstructuras(JSON.parse(readFileSync(op('hijo'), 'utf8')).modelo);
  process.stdout.write(JSON.stringify(m.partidas.filter((p) => !p.titulo)));
} else {
  const BASE = join(PLANOS, 'estructuras'), cacheIng = join(carpeta, '..', resto.includes('--corregido') ? 'ingeniero-corregido.json' : 'ingeniero.json'); // --corregido: sin las erratas (auditar-planillas.mjs)
  let ing = existsSync(cacheIng) ? JSON.parse(readFileSync(cacheIng, 'utf8')) : null;
  if (!ing) {
    ing = {}; const libros = new Map();
    for (const par of paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync).filter((p) => p.rutaMetrado)) {
      const n = Number(/(\d+)/.exec(par.id)?.[1]);
      if (!libros.has(par.rutaMetrado)) { const l = new ExcelJS.Workbook(); await l.xlsx.readFile(par.rutaMetrado); libros.set(par.rutaMetrado, l); }
      const libro = libros.get(par.rutaMetrado), lec = leerPlanillaMetrado(libro, {modulo: n});
      if (lec.error) continue;
      const porCodigo = usaCodigoDelDespacho(lec.partidas), filas = {}, ws = libro.getWorksheet(lec.hoja), h = leerHoja(ws), c = h.columnas;
      let cat = null, mio = true;
      ws.eachRow((r, i) => {
        if (i <= c.filaEncabezado) return;
        const item = txt(r.getCell(c.item)).replace(/,/g, '.').trim(), d = txt(r.getCell(c.descripcion)).trim();
        if (/^\d\d(\.\d\d)+$/.test(item)) { cat = porCodigo ? CATEGORIAS.find(([, re]) => re.test(item))?.[0] : categoriaPorDescripcion(d, txt(r.getCell(c.unidad ?? 3))); mio = !h.varios; return; }
        const m = h.varios && moduloDeTitulo(d); if (m) { mio = m.numero === n; }
        if (cat && mio && d) (filas[cat] ??= []).push([d, ...Array.from({length: Math.min(14, ws.columnCount) - 2}, (_, j) => txt(r.getCell(j + 3))).map((v) => (v === '' || isNaN(v) ? v : String(Math.round(v * 1000) / 1000)))].join(' | '));
      });
      ing[`${par.grupo}-${par.id}`] = {n, grupo: par.grupo, totales: Object.fromEntries(categoriasDelIngeniero(lec).totales), filas};
    }
    writeFileSync(cacheIng, JSON.stringify(ing));
  }
  const lista = readdirSync(carpeta).map((f) => f.replace('.json', '')).filter((k) => ing[k] && (!op('modulo') || op('modulo').split(',').includes(k)));
  const hijo = (k) => new Promise((ok, mal) => execFile(process.execPath, [process.argv[1], carpeta, `--hijo=${join(carpeta, `${k}.json`)}`], {maxBuffer: 1e9, env: {...process.env, AGENTE_REGLAS_SIN: claveModulo(ing[k].grupo, ing[k].n)}}, (e, o) => (e ? mal(e) : ok(JSON.parse(o)))));
  const res = {}, cola = [...lista];
  await Promise.all(Array.from({length: Math.min(8, cpus().length)}, async () => { while (cola.length) { const k = cola.shift(); res[k] = await hijo(k); } }));
  const dif = {}; let n = 0, a5 = 0, a10 = 0, a15 = 0; const g = {};
  for (const k of lista) for (const [cat, re] of CATEGORIAS) {
    const ps = res[k].filter((p) => re.test(p.item)), i = ing[k].totales[cat];
    if (op('ver') === cat) {
      console.log(`\n#### ${k} · ingeniero ${i?.toFixed(2)} · agente ${ps.reduce((s, p) => s + p.total, 0).toFixed(2)}`);
      for (const f of (ing[k].filas[cat] ?? []).slice(0, Number(op('max') ?? 14))) console.log('  ING', f);
      for (const f of ps.flatMap((p) => p.filas).slice(0, Number(op('max') ?? 14))) console.log('  AGE', ['descripcion', 'simil', 'largo', 'ancho', 'alto', 'gancho', 'varillas', 'veces', 'peso', 'parcial'].map((q) => f[q] ?? '').join(' | '));
    }
    if (!i || !ps.length) continue;
    const e = (ps.reduce((s, p) => s + p.total, 0) - i) / i, b = Math.abs(e);
    n++; a5 += b <= 0.05; a10 += b <= 0.1; a15 += b <= 0.15; (dif[cat] ??= []).push([k.replace('modulo-', '').replace('vinchos', 'v').replace('ilo', 'i'), Math.round(100 * e)]);
    const q = (g[ing[k].grupo] ??= [0, 0, 0, 0]); q[0]++; q[1] += b <= 0.05; q[2] += b <= 0.1; q[3] += b <= 0.15;
  }
  const p = (x, t = n) => `${Math.round((100 * x) / t)} %`;
  if (!op('ver')) for (const [c, v] of Object.entries(dif)) console.log(`${c.padEnd(32)} ${v.filter((x) => Math.abs(x[1]) <= 5).length}/${v.length}  ${v.map((x) => x.join(':')).join(' ')}`);
  console.log(`\n${n} partidas · ±5 % ${p(a5)} · ±10 % ${p(a10)} · ±15 % ${p(a15)} · ${Object.entries(g).map(([k, q]) => `${k} ${p(q[1], q[0])}/${p(q[2], q[0])}/${p(q[3], q[0])}`).join(' · ')}`);
}
