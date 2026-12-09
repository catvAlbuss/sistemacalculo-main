// Recorte del dibujo ORIGINAL de un plano (su caché JSON de entrenamiento) alrededor de un texto,
// para comparar lo que dibujó el ingeniero con lo que genera el agente. Guarda <salida>.svg/.png.
// Los planos y su caché son privados (storage/app/private): las capturas no se suben a Git.
//
//   node scripts/agente/ver-recorte.mjs <cache.json> <regex del texto> <salida> [ancho] [alto] [dx] [dy] [n.º de coincidencia]
//   BOX=x0,y0,x1,y1 fija la ventana en coordenadas del dibujo (ignora ancho/alto).
// node recorte.mjs <cache.json> <regex-titulo> <salida-base> [ancho m] [alto m] [dx] [dy]
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const [ruta, rx, out, W0 = '8', H0 = '6', DX = '0', DY = '0', N = '0'] = process.argv.slice(2);
const j = JSON.parse(readFileSync(ruta, 'utf8'));
const items = j.items;
const re = new RegExp(rx, 'i');
const ts = items.filter((e) => e.tipo === 'texto' && re.test(e.texto ?? ''));
if (!ts.length) { console.log('sin coincidencias'); process.exit(0); }
console.log(ts.slice(0, 10).map((t) => `${t.texto.slice(0, 50)} @ ${t.centro?.x?.toFixed(1)},${t.centro?.y?.toFixed(1)} h=${t.alto}`).join('\n'));
const t = ts[Number(N)]; const h = t.alto || 0.1;
const BOX = process.env.BOX?.split(',').map(Number);
// escala: ancho de la ventana en alturas de título
const w = Number(W0) * h * 10, hh = Number(H0) * h * 10;
const cx = t.centro.x + Number(DX) * h * 10, cy = t.centro.y + Number(DY) * h * 10 + hh / 2 - h * 2;
let x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - hh / 2, y1 = cy + hh / 2;
if (BOX) { [x0, y0, x1, y1] = BOX; }
const dentro = (p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
const W_ = x1 - x0, H_ = y1 - y0; const sx = (x) => ((x - x0) / W_) * 1600, sy = (y) => ((y1 - y) / W_) * 1600;
const H = Math.round(1600 * H_ / W_);
const col = (e) => ['#fff', '#f44', '#ff0', '#0f0', '#0ff', '#44f', '#f0f', '#fff', '#888', '#aaa'][e.color ?? 7] ?? '#ccc';
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="${H}" style="background:#000"><rect width="100%" height="100%" fill="#000"/>`;
for (const e of items) {
  if ((e.tipo === 'poli' || e.tipo === 'linea') && e.puntos?.some(dentro)) s += `<polyline fill="none" stroke="${col(e)}" stroke-width="1" points="${e.puntos.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ')}${e.cerrada ? ' ' + sx(e.puntos[0].x).toFixed(1) + ',' + sy(e.puntos[0].y).toFixed(1) : ''}"/>`;
  else if (e.tipo === 'circulo' && e.centro && dentro(e.centro)) s += `<circle fill="none" stroke="${col(e)}" cx="${sx(e.centro.x)}" cy="${sy(e.centro.y)}" r="${Math.max(1, e.radio / W_ * 1600)}"/>`;
  else if (e.tipo === 'texto' && e.centro && dentro(e.centro)) s += `<text fill="${col(e)}" font-family="Arial" font-size="${Math.max(6, (e.alto ?? 0.1) / W_ * 1600)}" x="${sx(e.centro.x)}" y="${sy(e.centro.y)}" text-anchor="middle" transform="rotate(${-(e.rot ?? e.rotacion ?? 0) * (Math.abs(e.rot ?? e.rotacion ?? 0) > 6.3 ? 1 : 57.3)} ${sx(e.centro.x)} ${sy(e.centro.y)})">${String(e.texto).replace(/[<&>]/g, '')}</text>`;
}
s += '</svg>';
writeFileSync(out + '.svg', s);
const edge = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
execFileSync(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${out}-perfil-${Date.now()}`, `--screenshot=${out}.png`, `--window-size=1600,${H}`, `file:///${(out + '.svg').split(String.fromCharCode(92)).join('/')}`], {stdio: 'ignore', timeout: 60000});
console.log('ok', out + '.png');
