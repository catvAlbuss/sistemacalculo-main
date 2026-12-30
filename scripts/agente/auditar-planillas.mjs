// Audita las planillas firmadas (metrado/auditoria.js): qué filas se contradicen y cuánto pesan.
//   node scripts/agente/auditar-planillas.mjs <ingeniero.json> [--corregido=<salida.json>]
// ingeniero.json lo deja metrado-rapido.mjs. Con --corregido guarda los totales sin esas erratas (para medir al
// agente contra lo que el ingeniero quiso poner); la planilla original no se toca.
import {readFileSync, writeFileSync} from 'node:fs';
import {auditarMetrado, filasDePlanilla} from '../../resources/js/ingenieria/metrado/auditoria.js';

const [ruta] = process.argv.slice(2).filter((a) => !a.startsWith('--')), salida = process.argv.find((a) => a.startsWith('--corregido='))?.slice(12), lista = process.argv.find((a) => a.startsWith('--json='))?.slice(7);
const ing = JSON.parse(readFileSync(ruta, 'utf8'));
let n = 0; const todos = [];
for (const [m, v] of Object.entries(ing)) {
  const filas = Object.fromEntries(Object.entries(v.filas).map(([c, t]) => [c, filasDePlanilla(t, {acero: /: acero$/.test(c)})]));
  const avisos = auditarMetrado(filas);
  n += avisos.length; todos.push(...avisos.map((a) => ({modulo: m, ...a})));
  if (avisos.length) console.log(`\n${m}`);
  for (const a of avisos) {
    console.log(`  [${a.nivel}] ${a.categoria} · ${a.fila}: ${a.problema}${a.efecto ? ` → ${a.efecto}` : ''}`);
    if (a.correccion && v.totales[a.categoria]) v.totales[a.categoria] += a.correccion;
  }
}
console.log(`\n${n} avisos en ${Object.keys(ing).length} módulos`);
if (salida) writeFileSync(salida, JSON.stringify(ing));
if (lista) writeFileSync(lista, JSON.stringify(todos));
