// Las columnas del modelo de análisis quedan en planta como en la arquitectura. La referencia es el
// contorno dibujado: se compara con el de la sección que leerá el motor (sectionPolygon.js) ya girada.
import test from 'node:test';
import assert from 'node:assert/strict';
import {orientacionColumna} from '../../resources/js/ingenieria/analisis/orientacionColumna.js';
import {dudasDeLectura, lucesPorConfirmar} from '../../resources/js/ingenieria/analisis/fidelidad.js';
import {bloquesDeColumnas, juntasSismicas as juntasDe, lecturasPorBloque} from '../../resources/js/ingenieria/lectura/bloques.js';
import {completarBloques} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {corrimientoDeBurbujas} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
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

test('lee los ejes de una junta sísmica (línea quebrada antes de la burbuja), en líneas o en una polilínea', () => {
  for (const [poli, corta] of [[false, false], [true, false], [false, true], [true, true]]) {
    const items = planta({poli, corta}), [v] = detectarVistas(items);
    const eje = (n) => v.ejes.find((e) => e.nombre === n);
    assert.ok(eje('J') && eje('K'), `poli ${poli}, corta ${corta}`);
    for (const [n, x] of [['J', 6], ['K', 6.05]]) for (const p of [eje(n).p, eje(n).q]) assert.ok(Math.abs(p.x - x) < 1e-6, `${n} pasa por ${x}`);
    assert.deepEqual(ejesSinLeer(items, v), []);
    // Cada cruce cae en su eje: el trazo del gemelo (a 5 cm) no lo tuerce.
    for (const c of v.intersecciones.filter((q) => q.ejes.includes('J') || q.ejes.includes('K'))) assert.ok(Math.abs(c.x - (c.ejes.includes('J') ? 6 : 6.05)) < 0.005, JSON.stringify(c));
  }
  const dudas = dudasDeLectura({columnas: [], ejesNombrados: [], ejesSinLeer: ['J', 'K']});
  assert.match(dudas[0], /los ejes J, K .* faltan sus columnas/);
  assert.equal(estadoDeUso({modelo: {cimentacion: {}}, datos: {}, dudas}).nivel, 'NO_USAR');
});

// Dos bloques: A–J (4 columnas) y K–M (4 columnas), con la junta J/K a 5 cm.
const ejeV = (nombre, x) => ({nombre, p: {x, y: -1}, q: {x, y: 6}}), ejeH = (nombre, y) => ({nombre, p: {x: -1, y}, q: {x: 13, y}});
const colD = (eje, x, y, cx = x, cy = y) => ({tipo: 'C1', eje, nodo: {x, y}, x: cx, y: cy, b: 0.4, h: 0.4, forma: 'rectangular', contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([dx, dy]) => ({x: cx + dx, y: cy + dy}))});
const dosBloques = () => {
  const l = {ejes: [ejeV('A', 0), ejeV('J', 6), ejeV('K', 6.05), ejeV('M', 12), ejeH('1', 0), ejeH('2', 5)],
    columnas: [[0, 'A', 0], [6, 'J', 5.8], [6.05, 'K', 6.25], [12, 'M', 12]].flatMap(([x, n, cx]) => [colD(`1/${n}`, x, 0, cx), colD(`2/${n}`, x, 5, cx)])};
  bloquesDeColumnas(l).forEach((b, i) => { l.columnas[i].bloque = b; });
  return l;
};

test('los bloques de una junta no comparten columnas, ejes propios ni diafragma, y nada los une en el modelo', async () => {
  const l = dosBloques(), partes = lecturasPorBloque(l);
  assert.equal(partes.length, 2);
  assert.deepEqual(partes.map((p) => p.columnas.map((c) => c.eje).sort()), [['1/A', '1/J', '2/A', '2/J'], ['1/K', '1/M', '2/K', '2/M']]);
  assert.deepEqual(partes.map((p) => p.ejes.map((e) => e.nombre).join('')), ['AJ12', 'KM12']);
  const g = modeloE2k({estructura: {escala: 1, columnas: l.columnas, ejesNombrados: l.ejes}, modelo: {niveles: 1, techo: 3, losaTecho: true}, datos: {zona: '3', suelo: 'S2', categoria: 'C'}, nombre: 'x'});
  assert.equal(g.resumen.apoyos, 8); assert.equal(g.resumen.vigas, 8); assert.equal(g.resumen.losas, 2);
  assert.deepEqual([...g.texto.matchAll(/AREAASSIGN .*DIAPH "(D\d)"/g)].map((m) => m[1]).sort(), ['D1', 'D2']);
  assert.equal([...g.texto.matchAll(/ DIAPHRAGM "D\d" /g)].length, 2);
  const m = await leerE2k(g.texto);
  const largo = (f) => Math.hypot(f.node1.x - f.node2.x, f.node1.y - f.node2.y);
  assert.ok((m.model.frames ?? m.model.beams).filter((f) => f.type === 'beam').every((f) => !(largo(f) < 1)), 'sin viga que cruce la junta');
  // Sin junta, un solo bloque aunque haya columnas sueltas.
  const simple = {ejes: [ejeV('A', 0), ejeV('M', 12), ejeH('1', 0)], columnas: [colD('1/A', 0, 0), colD('1/M', 12, 0), colD('9/Z', 30, 30)]};
  assert.deepEqual(bloquesDeColumnas(simple), [0, 0, 0]);
});

test('las burbujas de los dos ejes de la junta se corren a lados opuestos y no se enciman', () => {
  const ejes = [ejeV('J', 6), ejeV('K', 6.05), ejeV('M', 12)], r = corrimientoDeBurbujas(ejes, 0.24);
  // Normal izquierda de un eje que sube: −x. J (a la izquierda) se corre a −x (positivo), K a +x.
  const x = (e) => e.p.x - (r.get(e) ?? 0);
  assert.ok(x(ejes[1]) - x(ejes[0]) >= 2 * 0.24, `${x(ejes[0])} ${x(ejes[1])}`);
  assert.ok(!r.has(ejes[2]));
});

test('la planta de arriba sin todas las columnas de un bloque se completa con las del 1er nivel', () => {
  const base = dosBloques(), mover = (p) => ({x: p.x + 100, y: p.y});
  const arriba = {ejes: base.ejes.map((e) => ({...e, p: mover(e.p), q: mover(e.q)})), columnas: base.columnas.filter((c) => c.eje !== '2/M').map((c) => ({...c, ...mover(c), nodo: mover(c.nodo), contorno: c.contorno.map(mover)}))};
  const r = completarBloques(arriba, base), nueva = r.columnas.find((c) => c.eje === '2/M');
  assert.equal(r.columnas.length, 8); assert.ok(Math.abs(nueva.x - 112) < 1e-9 && nueva.bloque === 1);
  const casiVacia = {...arriba, columnas: arriba.columnas.filter((c) => !/[KM]$/.test(c.eje))};
  assert.equal(completarBloques(casiVacia, base).columnas.length, 4); // el bloque no llega a ese piso: no se inventa
});

test('el modelo mide lo mismo con el dibujo en m, cm o mm (la lectura ya está en metros)', () => {
  const l = dosBloques(), texto = (escala) => modeloE2k({estructura: {escala, columnas: l.columnas, ejesNombrados: l.ejes}, modelo: {niveles: 1, techo: 3}, datos: {}, nombre: 'x'}).texto.match(/POINT "[\s\S]*?\$ LINE/)[0];
  assert.equal(texto(100), texto(1)); assert.equal(texto(1000), texto(1));
});

test('compuerta: luz por confirmar, junta sísmica y columnas sin orientar dejan el módulo en NO USAR', () => {
  const eje = (nombre, x) => ({nombre, p: {x, y: 0}, q: {x, y: 30}}), col = (e, x, y) => ({eje: e, x, y, b: 0.3, h: 0.3, forma: 'rectangular'});
  const E = (ys) => ({escala: 1, ejesNombrados: [eje('F', 0)], columnas: ys.map((y, i) => col(`${i + 1}/F`, 0, y))});
  assert.deepEqual(lucesPorConfirmar(E([0, 7.3, 14])), []);
  assert.deepEqual(lucesPorConfirmar(E([0, 13, 20])), ['13.00 m en el eje F (1/F a 2/F)']);
  assert.deepEqual(dudasDeLectura(E([0, 13, 20])), []); // un aula o un coliseo: se confirma, no se bloquea
  const junta = {escala: 1, ejesNombrados: [eje('I', 5), eje('J', 5.05), eje('M', 10)], columnas: [col('1/I', 4.8, 0), col('1/J', 5.25, 0), col('1/M', 10, 0)]};
  const enLectura = (e) => juntasDe({ejes: e.ejesNombrados, columnas: e.columnas});
  assert.deepEqual(enLectura(junta), [{a: 'I', b: 'J', d: 0.05}]);
  // Un eje auxiliar sin columnas a 5 cm no es una junta.
  assert.deepEqual(enLectura({...junta, columnas: junta.columnas.filter((c) => c.eje !== '1/J')}), []);
  // Un modelo mínimo completo: sin columnas, vigas o Hz el estado ya sería «falta» por sí solo.
  const base = {modelo: {cimentacion: {hz: 0.6, df: 1.5}, refuerzoColumnas: [{tipo: 'C1'}], vigas: [{eje: 'A'}]}, datos: {}};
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
  assert.equal(paquete.version, 3);
  const viejo = await con({...paquete, version: 1});
  assert.equal(viejo.ok, false);
  assert.match(viejo.error, /análisis anterior/);
  assert.equal((await con(paquete)).ok, true);
});
