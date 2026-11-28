import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {PLANOS} from './planos.mjs';
import {leerCache} from './volcar-planos.mjs';
import {paresDelManifiesto} from './pares-entrenamiento.mjs';
const BASE = join(PLANOS, 'estructuras');
const pares = paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync);
const cuenta = new Map();
const norm = (t) => t.replace(/\d+(\.\d+)?/g, '#').replace(/\s+/g, ' ').trim();
for (const p of pares) {
  const c = leerCache(p.rutaEstructura); if (!c) continue;
  for (const it of c.items) {
    if (it.tipo !== 'texto') continue;
    const t = it.texto.trim();
    if (!/Ø|%%c|φ|ø/i.test(t) || t.length > 40) continue;
    const k = norm(t);
    const v = cuenta.get(k) ?? {n: 0, ej: t, capas: new Set()}; v.n++; v.capas.add(it.capa); cuenta.set(k, v);
  }
}
console.log([...cuenta].sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([k, v]) => `${String(v.n).padStart(4)}× ${v.ej}   [${[...v.capas].slice(0, 2).join(', ')}]`).join('\n'));
