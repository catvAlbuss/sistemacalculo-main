// ¿Qué tan bien se lee un plano dibujado con OTRA costumbre? Toma las arquitecturas de entrenamiento y
// las vuelve a leer "ensuciadas" (capas con otro nombre, todo en una capa, polilíneas explotadas en
// líneas, centímetros, planta girada, ejes sin burbuja) por la misma ruta que usa el agente, y compara
// las columnas con las del ingeniero. La diferencia contra "igual" es lo que se pierde por la forma de
// dibujar, no por el proyecto. Sin IA.
//
//   node scripts/agente/robustez-lectura.mjs [--solo=lineas,giro17] [--detalle]
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {execFile} from 'node:child_process';
import {cpus} from 'node:os';
import {PLANOS} from './planos.mjs';
import {leerCache} from './volcar-planos.mjs';
import {paresDelManifiesto} from './pares-entrenamiento.mjs';
import {compararPar, compararColumnasF1, lecturasDe, plantaArquitectura} from './evaluar-lectura.mjs';
import {papelesDeCapas, traducirCapas, unidadesPorMetro} from '../../resources/js/ingenieria/lectura/capasPorForma.js';

const mover = (items, f, escala = 1) => items.map((it) => ({...it, ...(it.puntos ? {puntos: it.puntos.map(f)} : {}), ...(it.centro ? {centro: f(it.centro)} : {}),
  ...(it.radio ? {radio: it.radio * escala} : {}), ...(it.alto ? {alto: it.alto * escala} : {})}));
const girar = (grados) => (items) => { const a = grados * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return mover(items, (p) => ({x: p.x * c - p.y * s, y: p.x * s + p.y * c})); };
const metros = (items) => unidadesPorMetro(items);
const GIRO = {giro90: 90, giro17: 17};
export const VARIANTES = {
  igual: (items) => items,
  capas: (items) => { const n = new Map(); return items.map((it) => { if (!n.has(it.capa)) n.set(it.capa, `CAPA-${n.size + 1}`); return {...it, capa: n.get(it.capa)}; }); },
  unacapa: (items) => items.map((it) => ({...it, capa: '0'})),
  lineas: (items) => items.flatMap((it) => (it.tipo !== 'poli' ? [it] : it.puntos.map((p, i) => [p, it.puntos[i + 1] ?? (it.cerrada ? it.puntos[0] : null)])
    .filter(([, q]) => q).map((par, i) => ({tipo: 'linea', capa: it.capa, bloque: it.bloque, id: `${it.id}#${i}`, puntos: par})))),
  centimetros: (items) => { const f = 100 / metros(items); return mover(items, (p) => ({x: p.x * f, y: p.y * f}), f); },
  milimetros: (items) => { const f = 1000 / metros(items); return mover(items, (p) => ({x: p.x * f, y: p.y * f}), f); },
  giro90: girar(90),
  giro17: girar(17),
  sinburbuja: (items) => items.filter((it) => it.tipo !== 'circulo'),
};

const args = process.argv.slice(2), op = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const solo = op('solo')?.split(',') ?? Object.keys(VARIANTES);
const BASE = join(PLANOS, 'estructuras'), GUARDADAS = join(PLANOS, 'cache', 'lectura-ingeniero-7');

if (op('hijo')) {
  const par = JSON.parse(op('hijo')), ca = leerCache(par.rutaArquitectura), guardada = join(GUARDADAS, `${par.grupo}-${par.id}.json`);
  if (!existsSync(guardada)) { // la planta del ingeniero no cambia con las variantes: se lee una vez
    const r = compararPar(ca.items, leerCache(par.rutaEstructura).items);
    mkdirSync(dirname(guardada), {recursive: true}); writeFileSync(guardada, JSON.stringify(r?.pe.lectura ?? null));
  }
  const est = JSON.parse(readFileSync(guardada, 'utf8')), out = {};
  if (est) for (const v of solo) {
    try {
      const sucio = VARIANTES[v](ca.items), items = traducirCapas(sucio, papelesDeCapas(sucio));
      // Un archivo con dos módulos (Inicial) tiene dos primeros niveles, y cuál sale primero depende del giro: se
      // compara el del módulo del ingeniero, el que comparte más ejes con su planta.
      const todas = lecturasDe(items), primera = plantaArquitectura(todas), suyos = new Set(est.ejes.map((e) => e.nombre));
      const comparte = (l) => new Set(l.lectura.ejes.map((e) => e.nombre).filter((n) => suyos.has(n))).size;
      const pa = todas.filter((l) => /1er|primer|1°/i.test(l.vista.titulo) && !/techo|azotea/i.test(l.vista.titulo)).reduce((m, l) => (comparte(l) > comparte(m) ? l : m), primera);
      // La planta del ingeniero no está girada: los ejes leídos se enderezan solo para compararlos con ella.
      const g = GIRO[v]; if (g && pa) pa.lectura.ejes = pa.lectura.ejes.map((e) => { const [t] = girar(-g)([{puntos: [e.p, e.q]}]); return {...e, p: t.puntos[0], q: t.puntos[1]}; });
      const r = compararColumnasF1(pa?.lectura, est);
      out[v] = {f1: r.f1, misma: r.misma, est: r.est, arq: r.arq, ejes: pa?.lectura.ejes.length ?? 0, faltan: r.faltan, distintas: r.distintas, sobran: r.sobran};
    } catch (e) { out[v] = {f1: 0, misma: 0, est: est.columnas.length, arq: 0, ejes: 0, error: e.message}; }
  }
  process.stdout.write(JSON.stringify(out));
} else if (process.argv[1]?.endsWith('robustez-lectura.mjs')) {
  const pares = paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync).filter((p) => p.rutaArquitectura && p.rutaEstructura);
  const res = {}, cola = [...pares];
  await Promise.all(Array.from({length: Math.max(2, Math.min(6, Math.floor(cpus().length / 2)))}, async () => {
    for (let p; (p = cola.shift());) await new Promise((ok) => execFile(process.execPath, ['--max-old-space-size=6000', process.argv[1], `--hijo=${JSON.stringify(p)}`, `--solo=${solo}`],
      {maxBuffer: 1 << 28}, (e, so) => { try { res[`${p.grupo}-${p.id}`] = JSON.parse(so); } catch { console.log(`${p.id}: ${e?.message.slice(-200)}`); } ok(); }));
  }));
  const ids = pares.map((p) => `${p.grupo}-${p.id}`).filter((i) => res[i] && Object.keys(res[i]).length);
  console.log('variante       F1 columnas   misma sección   módulos con F1 < 80 %');
  for (const v of solo) {
    const f = ids.map((i) => [i, res[i][v]]), est = f.reduce((s, [, r]) => s + r.est, 0);
    console.log(`${v.padEnd(14)} ${(100 * f.reduce((s, [, r]) => s + r.f1, 0) / f.length).toFixed(1).padStart(6)} %      ${(100 * f.reduce((s, [, r]) => s + r.misma, 0) / est).toFixed(1).padStart(6)} %       ${f.filter(([, r]) => r.f1 < 0.8).map(([i, r]) => `${i.replace('modulo-', '')}:${Math.round(r.f1 * 100)}`).join(' ') || '—'}`);
    if (args.includes('--detalle')) for (const [i, r] of f) if (r.error || r.faltan?.length || r.distintas?.length) console.log(`   ${i} ejes ${r.ejes} arq ${r.arq}/${r.est} ${r.error ?? ''} faltan: ${r.faltan?.join('; ')} | distintas: ${r.distintas?.join('; ')}`.slice(0, 400));
  }
}
