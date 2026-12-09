// Vista rápida de un contenido de lámina (cuadro, detalle, corte) sin el visor: llama a la función
// exportada con sus argumentos (JSON) y guarda <salida>.svg y <salida>.png (captura con Edge).
// Sirve para revisar encimados y legibilidad de un cuadro antes de generar todo el paquete.
//
//   node scripts/agente/ver-contenido.mjs <ruta absoluta del módulo .js> <función> '<[args JSON]>' <salida sin extensión>
//   ej.: node scripts/agente/ver-contenido.mjs C:/…/resources/js/ingenieria/laminas/detallesTipicos.js detalleZapata '[{"hz":0.7,"df":2}]' C:/tmp/zap
//
// Colores: acero/estribos amarillo, cotas cian, columnas magenta, niveles verde, resto blanco.
import {writeFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const [mod, fn, argsJson, out] = process.argv.slice(2);
const m = await import('file:///' + mod);
let c = m[fn](...JSON.parse(argsJson)); c = c.contenido ?? c;
const P = c.primitivas, xs = [], ys = [];
const pts = (p) => p.type === 'line' ? [p.a, p.b] : p.type === 'pline' || p.type === 'hatch' ? p.points : p.type === 'circle' ? [p.c] : p.type === 'text' ? [p.at] : [];
for (const p of P) for (const q of pts(p)) { xs.push(q[0]); ys.push(q[1]); }
const x0 = Math.min(...xs) - 0.3, x1 = Math.max(...xs) + 1.5, y0 = Math.min(...ys) - 0.3, y1 = Math.max(...ys) + 0.3;
const W = 1600, k = W / (x1 - x0), H = Math.round((y1 - y0) * k);
const X = (x) => ((x - x0) * k).toFixed(1), Y = (y) => ((y1 - y) * k).toFixed(1);
const col = (l) => /ESTRIB|ACERO/.test(l) ? '#ff0' : /COTA/.test(l) ? '#0ff' : /COLUM/.test(l) ? '#f0f' : /NIVEL/.test(l) ? '#0f0' : '#fff';
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#000"/>`;
for (const p of P) {
  const c = col(p.layer ?? '');
  if (p.type === 'line') s += `<line x1="${X(p.a[0])}" y1="${Y(p.a[1])}" x2="${X(p.b[0])}" y2="${Y(p.b[1])}" stroke="${c}"/>`;
  else if (p.type === 'pline') s += `<polyline fill="none" stroke="${c}" points="${p.points.map((q) => X(q[0]) + ',' + Y(q[1])).join(' ')}${p.closed ? ' ' + X(p.points[0][0]) + ',' + Y(p.points[0][1]) : ''}"/>`;
  else if (p.type === 'circle') s += `<circle cx="${X(p.c[0])}" cy="${Y(p.c[1])}" r="${Math.max(1.5, p.r * k)}" fill="none" stroke="${c}"/>`;
  else if (p.type === 'text') { const a = p.align === 'izq' ? 'start' : p.align === 'der' ? 'end' : 'middle'; s += `<text x="${X(p.at[0])}" y="${Y(p.at[1])}" fill="${c}" font-family="Arial" font-size="${(p.h * k).toFixed(1)}" text-anchor="${a}" transform="rotate(${-(p.rot ?? 0)} ${X(p.at[0])} ${Y(p.at[1])})">${String(p.value).replace(/[<&>]/g, '')}</text>`; }
}
writeFileSync(out + '.svg', s + '</svg>');
const edge = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
execFileSync(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${out}-perfil-${Date.now()}`, `--screenshot=${out}.png`, `--window-size=${W},${Math.min(H, 4000)}`, 'file:///' + out + '.svg'], {stdio: 'ignore', timeout: 60000});
console.log(c.titulo ?? '', H);
