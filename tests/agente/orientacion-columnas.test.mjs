// Las columnas del modelo de análisis quedan en planta como en la arquitectura. La referencia es el
// contorno dibujado: se compara con el de la sección que leerá el motor (sectionPolygon.js) ya girada.
import test from 'node:test';
import assert from 'node:assert/strict';
import {orientacionColumna} from '../../resources/js/ingenieria/analisis/orientacionColumna.js';
import {dudasDeLectura, juntasSismicas, lucesPorConfirmar} from '../../resources/js/ingenieria/analisis/fidelidad.js';
import {modeloE2k} from '../../resources/js/ingenieria/analisis/modeloE2k.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {lSectionVertices, teeSectionVertices} from '../../resources/js/cad/lib/sectionPolygon.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {paqueteParaAgente} from '../../resources/js/cad/engine/disenoAgente.js';
import {detectarVistas, ejesSinLeer} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {leerE2k} from '../../scripts/agente/lectorE2k.mjs';

// Área, inercias y producto de inercia centroidales de un polígono (fórmula de Green).
function inercia(pts) {
  let A = 0, Sx = 0, Sy = 0, Ix = 0, Iy = 0, Ixy = 0;
  pts.forEach(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length], c = x0 * y1 - x1 * y0;
    A += c / 2; Sx += ((y0 + y1) * c) / 6; Sy += ((x0 + x1) * c) / 6;
    Ix += ((y0 * y0 + y0 * y1 + y1 * y1) * c) / 12; Iy += ((x0 * x0 + x0 * x1 + x1 * x1) * c) / 12;
    Ixy += ((x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c) / 24;
  });
  const s = Math.sign(A), X = Sy / A, Y = Sx / A;
  // El centroide respecto al centro de la caja: distingue una L o T de la misma girada 180°.
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), medio = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  return [A * s, Ix * s - A * s * Y * Y, Iy * s - A * s * X * X, Ixy * s - A * s * X * Y, X - medio(xs), Y - medio(ys)];
}
const caja = (p) => ({b: Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), h: Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]))});
const r2 = (v) => Math.round(v * 100) / 100;
const columna = (forma, pts, extra = {}) => ({tipo: 'C1', forma, b: r2(caja(pts).b), h: r2(caja(pts).h), contorno: pts.map(([x, y]) => ({x: 50 + x, y: 30 + y})), ...extra});
// Contornos dibujados a mano (no salen del código que se prueba), en todas las posiciones posibles.
const L = [[0, 0], [1.5, 0], [1.5, 0.3], [0.3, 0.3], [0.3, 1.0], [0, 1.0]]; // esquina abajo-izquierda
const T = [[0, 0], [1.0, 0], [1.0, 0.3], [0.65, 0.3], [0.65, 0.8], [0.35, 0.8], [0.35, 0.3], [0, 0.3]]; // ala abajo
const espejos = {
  igual: (p) => p, x: (p) => p.map(([x, y]) => [-x, y]), y: (p) => p.map(([x, y]) => [x, -y]), xy: (p) => p.map(([x, y]) => [-x, -y]),
  giro: (p) => p.map(([x, y]) => [-y, x]), giro2: (p) => p.map(([x, y]) => [y, -x]), traspuesta: (p) => p.map(([x, y]) => [y, x]), antitraspuesta: (p) => p.map(([x, y]) => [-y, -x]),
};

async function enElMotor(c) {
  const estructura = {
    escala: 1, columnas: [{...c, x: 0, y: 0, nodo: {x: 0, y: 0}, eje: '1/A'}, {tipo: 'C2', b: 0.3, h: 0.3, x: 5, y: 0, nodo: {x: 5, y: 0}, eje: '1/B'}],
    ejesNombrados: [{nombre: '1', p: {x: -1, y: 0}, q: {x: 6, y: 0}}, {nombre: 'A', p: {x: 0, y: -1}, q: {x: 0, y: 1}}, {nombre: 'B', p: {x: 5, y: -1}, q: {x: 5, y: 1}}],
  };
  const m = await leerE2k(modeloE2k({estructura, modelo: {niveles: 1, techo: 3, losaTecho: true}, datos: {zona: '3', suelo: 'S2', categoria: 'C'}, nombre: 'x'}).texto);
  const f = (m.model.frames ?? m.model.beams).find((q) => q.type === 'column' && /^C1-/.test(q.sectionName));
  const s = f.section, n = (v) => (Number(v) > 3 ? Number(v) / 100 : Number(v)), t = ((f.localAxisAngle ?? 0) * Math.PI) / 180;
  const tipo = String(s.type).toLowerCase();
  const base = tipo === 'l' ? lSectionVertices(n(s.h), n(s.b), n(s.lFlangeThick), n(s.lWebThick), s.lMirror2, s.lMirror3)
    : tipo === 'tee' ? teeSectionVertices(n(s.teeDepth), n(s.teeWidth), n(s.teeFlangeThick), n(s.teeWebThick))
      : [[-n(s.h) / 2, -n(s.b) / 2], [n(s.h) / 2, -n(s.b) / 2], [n(s.h) / 2, n(s.b) / 2], [-n(s.h) / 2, n(s.b) / 2]]; // peralte h sobre X
  return base.map(([u, v]) => [u * Math.cos(t) - v * Math.sin(t), u * Math.sin(t) + v * Math.cos(t)]);
}

for (const [forma, base] of [['L', L], ['T', T]]) {
  for (const [nombre, f] of Object.entries(espejos)) {
    test(`${forma} (${nombre}): el motor la recibe como está dibujada`, async () => {
      const pts = f(base), real = inercia(pts), motor = inercia(await enElMotor(columna(forma, pts, {espesor: 0.3})));
      real.forEach((v, i) => assert.ok(Math.abs(v - motor[i]) < 1e-3 * Math.max(...real.map(Math.abs)), `${['A', 'Ix', 'Iy', 'Ixy', 'ex', 'ey'][i]}: plano ${v.toFixed(4)}, motor ${motor[i].toFixed(4)}`));
    });
  }
}

test('una rectangular 0.30 (X) x 1.50 (Y) es rígida en Y, y una girada 30° conserva su ángulo', async () => {
  const pts = [[0, 0], [0.3, 0], [0.3, 1.5], [0, 1.5]], [, Ix, Iy] = inercia(await enElMotor(columna('rectangular', pts)));
  assert.ok(Math.abs(Ix - (0.3 * 1.5 ** 3) / 12) < 1e-6 && Math.abs(Iy - (1.5 * 0.3 ** 3) / 12) < 1e-6);
  const g = Math.PI / 6, girada = [[0, 0], [1.2, 0], [1.2, 0.3], [0, 0.3]].map(([x, y]) => [x * Math.cos(g) - y * Math.sin(g), x * Math.sin(g) + y * Math.cos(g)]);
  const real = inercia(girada), motor = inercia(await enElMotor(columna('trapecio', girada)));
  real.forEach((v, i) => assert.ok(Math.abs(v - motor[i]) < 1e-3 * real[0], `${i}: ${v} ${motor[i]}`));
  assert.ok(Math.abs(real[3]) > 0.01); // el producto de inercia de la girada se nota
});

test('lo que no se puede orientar se avisa y no se da por bueno', () => {
  const Z = [[0, 0], [0.8, 0], [0.8, 0.3], [0.3, 0.3], [0.3, 0.9], [-0.4, 0.9], [-0.4, 0.6], [0, 0.6]];
  assert.equal(orientacionColumna(columna('T', Z, {espesor: 0.3})).segura, false);
  assert.equal(orientacionColumna({forma: 'L', b: 1, h: 1, espesor: 0.3}).segura, false);
  assert.match(dudasDeLectura({escala: 1, columnas: [{...columna('T', Z), eje: '3/U', x: 0, y: 0}], ejesNombrados: []})[0], /no pude orientar.*3\/U/);
});

// Planta de 3 ejes verticales y 2 horizontales, con dos ejes a 5 cm (J y K) cuyas burbujas se corren con
// un trazo diagonal, como los dibuja el arquitecto en ILO. `poli`: el eje y su quiebre en una polilínea.
function planta({poli = false, quiebres = true, corta = false} = {}) {
  const items = [], linea = (a, b, capa = 'EJES') => items.push({tipo: 'linea', capa, puntos: [a, b]});
  const burbuja = (x, y, texto) => { items.push({tipo: 'circulo', capa: 'proyeccion', centro: {x, y}, radio: 0.25}); items.push({tipo: 'texto', capa: 'proyeccion', centro: {x: x - 0.08, y: y - 0.1}, texto, alto: 0.25}); };
  for (const [n, x] of [['A', 0], ['M', 12]]) { burbuja(x, 22, n); burbuja(x, -2, n); linea({x, y: 21.75}, {x, y: -1.75}); }
  for (const [n, y] of [['1', 0], ['2', 20]]) { burbuja(-3, y, n); burbuja(15, y, n); linea({x: -2.75, y}, {x: 14.75, y}); }
  if (quiebres) {
    for (const [n, x, dx] of [['J', 6, corta ? -0.45 : -0.5], ['K', 6.05, corta ? 0.45 : 0.5]]) {
      burbuja(x + dx, 22, n); burbuja(x + dx, -2, n);
      // corta: el quiebre mide 2.4 radios (ILO 7); si no, 3.6 (ILO 1).
      const p = corta ? [{x: x + dx * 0.6, y: 21.8}, {x, y: 21.6}, {x, y: -1.6}, {x: x + dx * 0.6, y: -1.8}] : [{x: x + dx, y: 21.75}, {x, y: 21.25}, {x, y: -1.25}, {x: x + dx, y: -1.75}];
      if (poli) { items.push({tipo: 'poli', capa: 'EJES', puntos: [p[0], p[1]]}); items.push({tipo: 'poli', capa: 'EJES', puntos: p.slice(1)}); } else { linea(p[0], p[1]); linea(p[1], p[2]); linea(p[2], p[3]); }
    }
  }
  return items;
}

test('avisa los ejes que están en la arquitectura y no leyó (línea quebrada antes de la burbuja)', () => {
  for (const [poli, corta] of [[false, false], [true, false], [false, true], [true, true]]) {
    const items = planta({poli, corta}), [v] = detectarVistas(items);
    assert.ok(!v.ejes.some((e) => e.nombre === 'J')); // la lectura de las láminas no cambia
    assert.deepEqual(ejesSinLeer(items, v).sort(), ['J', 'K'], `poli ${poli}, corta ${corta}`);
  }
  const limpio = planta({quiebres: false});
  assert.deepEqual(ejesSinLeer(limpio, detectarVistas(limpio)[0]), []);
  const dudas = dudasDeLectura({columnas: [], ejesNombrados: [], ejesSinLeer: ['J', 'K']});
  assert.match(dudas[0], /los ejes J, K .* faltan sus columnas/);
  assert.equal(estadoDeUso({modelo: {cimentacion: {}}, datos: {}, dudas}).nivel, 'NO_USAR');
});

test('compuerta: luz por confirmar, junta sísmica y columnas sin orientar dejan el módulo en NO USAR', () => {
  const eje = (nombre, x) => ({nombre, p: {x, y: 0}, q: {x, y: 30}}), col = (e, x, y) => ({eje: e, x, y, b: 0.3, h: 0.3, forma: 'rectangular'});
  const E = (ys) => ({escala: 1, ejesNombrados: [eje('F', 0)], columnas: ys.map((y, i) => col(`${i + 1}/F`, 0, y))});
  assert.deepEqual(lucesPorConfirmar(E([0, 7.3, 14])), []);
  assert.deepEqual(lucesPorConfirmar(E([0, 13, 20])), ['13.00 m en el eje F (1/F a 2/F)']);
  assert.deepEqual(dudasDeLectura(E([0, 13, 20])), []); // un aula o un coliseo: se confirma, no se bloquea
  const junta = {escala: 1, ejesNombrados: [eje('I', 5), eje('J', 5.05), eje('M', 10)], columnas: [col('1/I', 4.8, 0), col('1/J', 5.25, 0), col('1/M', 10, 0)]};
  assert.deepEqual(juntasSismicas(junta), [{a: 'I', b: 'J', d: 0.05}]);
  // Un eje auxiliar sin columnas a 5 cm no es una junta; la escala del dibujo (cm) no cambia nada.
  assert.deepEqual(juntasSismicas({...junta, columnas: junta.columnas.filter((c) => c.eje !== '1/J')}), []);
  const enCm = {escala: 100, ejesNombrados: junta.ejesNombrados.map((e) => ({...e, p: {x: e.p.x * 100, y: 0}, q: {x: e.q.x * 100, y: 3000}})), columnas: junta.columnas.map((c) => ({...c, x: c.x * 100, y: c.y * 100}))};
  assert.deepEqual(juntasSismicas(enCm), juntasSismicas(junta));
  const base = {modelo: {cimentacion: {}}, datos: {}};
  assert.notEqual(estadoDeUso(base).nivel, 'NO_USAR');
  assert.equal(estadoDeUso({...base, dudas: dudasDeLectura(junta)}).nivel, 'NO_USAR');
});

test('un diseño del modelo anterior (columnas giradas) no se aplica', async () => {
  const skill = SKILLS.find((s) => s.name === 'aplicar_diseno'), antes = globalThis.localStorage;
  const con = async (p) => {
    globalThis.localStorage = {getItem: () => JSON.stringify(p), setItem() {}};
    try { return await skill.run({}, {memoria: {}}); } finally { globalThis.localStorage = antes; }
  };
  const paquete = paqueteParaAgente({columnas: [{sectionName: 'C1-30X30', label: 'C1', geometry: {shape: 'rect', n2: 3, n3: 3}, check: {base: {ratio: 0.5}, top: {ratio: 0.4}}}]});
  assert.equal(paquete.version, 2);
  const viejo = await con({...paquete, version: 1});
  assert.equal(viejo.ok, false);
  assert.match(viejo.error, /modelo anterior/);
  assert.equal((await con(paquete)).ok, true);
});
