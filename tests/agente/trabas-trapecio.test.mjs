// Trabas de una columna de cuatro lados que no es rectángulo (ILO 8, C4 0.61 x 0.43 en esquina de lindero): sus barras
// intermedias también se apoyan (E.060 7.10.5.3). La rectangular (ILO 1, 0.40 x 0.40 con 10 barras) no cambia.
import test from 'node:test';
import assert from 'node:assert/strict';
import {trabasDeSeccion} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';

const rec = 0.04, de = 0.0095, db = 0.0159, d = rec + de + db / 2;
const barras = (P, porLado) => {
  // P: esquinas del eje de las barras; porLado[i]: intermedias entre la esquina i y la siguiente.
  const out = [...P];
  P.forEach((p, i) => { const q = P[(i + 1) % 4], n = porLado[i]; for (let k = 1; k <= n; k++) out.push({x: p.x + ((q.x - p.x) * k) / (n + 1), y: p.y + ((q.y - p.y) * k) / (n + 1)}); });
  return out;
};
const rect = (b, h) => [{x: 0, y: 0}, {x: b, y: 0}, {x: b, y: h}, {x: 0, y: h}];
const dentro = (b, h) => [{x: d, y: d}, {x: b - d, y: d}, {x: b - d, y: h - d}, {x: d, y: h - d}];

test('rectángulo de 0.40 x 0.40 con dos barras intermedias en dos caras: un estribo interior', () => {
  const t = trabasDeSeccion([rect(0.4, 0.4)], barras(dentro(0.4, 0.4), [2, 1, 2, 1]), {recubrimiento: rec, de, db});
  assert.ok(t.some((x) => x.tipo === 'estribo'));
});

test('trapecio: la cara inclinada también da sus trabas y ninguna sale de la sección', () => {
  const ala = [{x: 0, y: 0}, {x: 0.61, y: 0}, {x: 0.61, y: 0.43}, {x: 0, y: 0.33}];
  const q = [{x: d, y: d}, {x: 0.61 - d, y: d}, {x: 0.61 - d, y: 0.43 - d - 0.01}, {x: d, y: 0.33 - d}];
  const t = trabasDeSeccion([ala], barras(q, [3, 1, 3, 1]), {recubrimiento: rec, de, db});
  assert.ok(t.length >= 1, 'sin trabas');
  for (const {eje} of t) for (const p of eje) assert.ok(p.x > 0 && p.x < 0.61 && p.y > 0 && p.y < 0.33 + (p.x / 0.61) * 0.1, JSON.stringify(p));
});
