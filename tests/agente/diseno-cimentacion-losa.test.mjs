// Diseño de zapatas y viguetas, estado de uso y metrado del mismo acero que se dibuja. Las referencias
// son independientes del código: fórmulas cerradas de resistencia de materiales y cuentas a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aceroFlexion, armadoPorMetro, disenarZapata, combinarTraslapadas, VARILLAS} from '../../resources/js/ingenieria/diseno/zapata.js';
import {COMBINACIONES, disenarVigueta, envolvente, minimosVigueta, momentosApoyos} from '../../resources/js/ingenieria/diseno/vigueta.js';
import {estadoDeUso, textoEstadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {largoFuera, sinPeldanos} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {laminasConPlantilla} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {revisarContraNorma} from '../../resources/js/ingenieria/laminas/revisorNorma.js';

const cerca = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m ?? ''} ${a} ≠ ${b} ± ${tol}`);
const areaDe = (d) => VARILLAS.find((v) => v.d === d).area;

test('flexión: el acero hallado resiste exactamente el momento pedido (bloque de Whitney a mano)', () => {
  for (const [Mu, b, d, fc] of [[3, 1, 0.5, 210], [12, 1, 0.5, 210], [0.8, 0.1, 0.17, 210], [5, 0.3, 0.44, 280]]) {
    const as = aceroFlexion(Mu, b, d, {fc}), a = (as * 4200) / (0.85 * fc * b * 100);
    cerca((0.9 * as * 4200 * (d * 100 - a / 2)) / 1e5, Mu, 1e-9 * 1e3, 'φMn');
  }
  assert.equal(aceroFlexion(500, 0.1, 0.17), null, 'sección insuficiente');
});

test('zapata de 2.00x2.00 comparada con la cuenta a mano', () => {
  const z = {B: 2, L: 2, x0: -1, y0: -1, x1: 1, y1: 1, pd: 30, pl: 12, ps: 0}, col = [{x0: -0.2, y0: -0.2, x1: 0.2, y1: 0.2}];
  const r = disenarZapata(z, col, {h: 0.6});
  const Pu = 1.4 * 30 + 1.7 * 12, qu = Pu / 4, d = 0.6 - 0.075 - 0.016; // 62.4 t, 15.6 t/m², 0.509 m
  cerca(r.Pu, Pu, 1e-9); cerca(r.x.mu, (qu * 0.8 ** 2) / 2, 1e-9, 'Mu en la cara');
  // As min = 0.0018·100·60 = 10.8 cm²/m → Ø5/8" @ 0.15 (13.3 cm²/m), como lo metra el despacho.
  assert.deepEqual([r.x.inferior.barra, r.x.inferior.sep], ['5/8"', 0.15]);
  const raiz = Math.sqrt(210 * 0.0980665); // MPa
  cerca(r.x.corte, (qu * (0.8 - d)) / (0.85 * 0.17 * raiz * 101.97162 * d), 1e-9, 'cortante');
  const bo = 4 * (0.4 + d), vu = Pu - qu * (0.4 + d) ** 2;
  cerca(r.punzonamiento, vu / (0.85 * 0.33 * raiz * 101.97162 * bo * d), 1e-9, 'punzonamiento');
  assert.ok(r.cumple);
});

test('una zapata con poco peralte o mucha carga NO cumple y dice por qué', () => {
  const z = {B: 2, L: 2, x0: -1, y0: -1, x1: 1, y1: 1, pd: 150, pl: 60, ps: 0}, col = [{x0: -0.15, y0: -0.15, x1: 0.15, y1: 0.15}];
  const r = disenarZapata(z, col, {h: 0.35});
  assert.equal(r.cumple, false);
  assert.match(r.avisos.join(' '), /punzonamiento/);
  assert.match(r.avisos.join(' '), /15\.7/);
  const esquina = disenarZapata({...z, pd: 40, pl: 15}, [{x0: -1, y0: -1, x1: -0.7, y1: -0.7}], {h: 0.5});
  const centro = disenarZapata({...z, pd: 40, pl: 15}, col, {h: 0.5});
  assert.ok(esquina.punzonamiento > centro.punzonamiento, 'en la esquina hay menos perímetro');
});

test('el acero por metro nunca queda por debajo del pedido', () => {
  for (let as = 3; as < 45; as += 0.7) {
    const a = armadoPorMetro(as, 0.6, {minima: '1/2"'});
    if (a) assert.ok(areaDe(a.barra) / a.sep >= as - 1e-6 && a.sep >= 0.1 - 1e-9 && a.sep <= 0.25 + 1e-9, `${as}: ${JSON.stringify(a)}`);
  }
  assert.equal(armadoPorMetro(80, 0.6), null);
});

test('zapatas que se traslapan se combinan (sumando cargas) y las demás no cambian', () => {
  const c = [1, 2, 3].map((i) => ({id: i, x: 0, y: 0, b: 0.3, h: 0.3}));
  const z = [{x0: 0, x1: 2, y0: 0, y1: 2, B: 2, L: 2, pd: 10, pl: 4}, {x0: 1.5, x1: 3.5, y0: 0, y1: 2, B: 2, L: 2, pd: 20, pl: 6}, {x0: 6, x1: 8, y0: 0, y1: 2, B: 2, L: 2, pd: 5, pl: 1}];
  const r = combinarTraslapadas(z, c);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].B, r[0].L, r[0].pd, r[0].pl, r[0].columnas.length, r[0].combinada], [3.5, 2, 30, 10, 2, true]);
  assert.deepEqual([r[1].B, r[1].columnas.length, r[1].combinada], [2, 1, undefined]);
  assert.equal(z[0].pd, 10, 'no toca las originales');
});

test('viga continua: momentos exactos de tablas', () => {
  const [w, l] = [2, 4];
  cerca(momentosApoyos([l, l], [w, w])[1], -(w * l * l) / 8, 1e-9, 'dos tramos');
  const m3 = momentosApoyos([l, l, l], [w, w, w]);
  cerca(m3[1], -(w * l * l) / 10, 1e-9, 'tres tramos'); cerca(m3[2], m3[1], 1e-9);
  cerca(momentosApoyos([l, l], [w, 0])[1], -(w * l * l) / 16, 1e-9, 'un tramo cargado');
  // Desiguales: ecuación de los tres momentos a mano, M = −(w L1³ + w L2³) / (8 (L1 + L2)).
  cerca(momentosApoyos([3, 5], [w, w])[1], -(w * 27 + w * 125) / (8 * 8), 1e-9, 'desiguales');
  cerca(envolvente([l], 1, 1).tramos[0], (2 * l * l) / 8, 1e-9, 'simple');
  // Alternancia en dos tramos: el positivo mayor es con la viva en un solo tramo.
  const e = envolvente([l, l], 0, w), Vi = (w * l) / 2 - (w * l * l) / 16 / l;
  cerca(e.tramos[0], Vi ** 2 / (2 * w), 1e-9, 'positivo con alternancia');
});

test('vigueta: el acero puesto resiste su momento y respeta el mínimo', () => {
  for (const luces of [[4.2], [5.6], [3.24, 3.73], [4.2, 3.7, 4.0], [3, 5.2]]) {
    const r = disenarVigueta(luces.map((luz) => ({luz, libre: luz - 0.3})), {h: 0.2, cm: 0.5, cv: 0.25});
    const d = 0.17;
    const fiMn = (barras, b) => { const as = barras.reduce((s, q) => s + q.n * areaDe(q.d), 0), a = (as * 4200) / (0.85 * 210 * b * 100); return (0.9 * as * 4200 * (d * 100 - a / 2)) / 1e5; };
    r.tramos.forEach((t) => t.inferior && assert.ok(fiMn(t.inferior, 0.4) >= t.Mu - 1e-3, `${luces}: positivo`));
    r.apoyos.forEach((a) => a.barras && assert.ok(fiMn(a.barras, 0.1) >= a.Mu - 1e-3, `${luces}: negativo`));
  }
  // E.060 10.5.2: 0.22·√f'c/fy·bw·d con f'c = 20.6 MPa y fy = 412 MPa → 0.41 cm².
  cerca(minimosVigueta(0.2).pos, ((0.22 * Math.sqrt(20.594)) / 411.88) * 0.1 * 0.17 * 1e4, 1e-3);
  for (let i = 1; i < COMBINACIONES.length; i++) assert.ok(COMBINACIONES[i].area >= COMBINACIONES[i - 1].area);
});

test('vigueta de 5.63 m como la del despacho: 1Ø5/8" + 1Ø3/8" abajo (ILO, módulo 4, paño 01)', () => {
  const r = disenarVigueta([{luz: 5.63, libre: 5.33}], {h: 0.2, cm: 0.5, cv: 0.2});
  assert.deepEqual(r.tramos[0].inferior, [{n: 1, d: '5/8"'}, {n: 1, d: '3/8"'}]);
});

test('una luz que el espesor no aguanta no recibe un acero inventado', () => {
  const r = disenarVigueta([{luz: 9, libre: 8.7}], {h: 0.2, cm: 0.5, cv: 0.4});
  assert.equal(r.cumple, false);
  assert.equal(r.tramos[0].inferior, null);
});

test('el largo de muro descuenta columnas y zapatas', () => {
  const t = {a: {x: 0, y: 0}, b: {x: 10, y: 0}, largo: 10};
  const caja = (x0, x1) => [{x: x0, y: -0.5}, {x: x1, y: -0.5}, {x: x1, y: 0.5}, {x: x0, y: 0.5}];
  cerca(largoFuera(t, []), 10, 1e-9);
  cerca(largoFuera(t, [caja(0, 1), caja(4, 6)]), 7, 0.05);
  cerca(largoFuera(t, [caja(4, 6), caja(5, 7)]), 7, 0.05, 'traslapadas, una sola vez');
});

test('las gradas no son muros y los muros sí', () => {
  const franja = (x, y, largo, espesor) => ({a: {x: x - largo / 2, y}, b: {x: x + largo / 2, y}, d: {x: 1, y: 0}, largo, espesor});
  const gradas = [0, 0.6, 1.2].map((y) => franja(0, y, 1.7, 0.3)), muro = franja(0, 5, 4, 0.25), dos = [franja(9, 0, 1.7, 0.3), franja(9, 0.6, 1.7, 0.3)];
  assert.deepEqual(sinPeldanos([...gradas, muro, ...dos]), [muro, ...dos]);
});

const modelo = (extra = {}) => ({niveles: 2, techo: 6, columnas: [{tipo: 'C1', area: 0.09, perimetro: 1.2, b: 0.3, h: 0.3, forma: 'rectangular', clase: 'columna'}],
  refuerzoColumnas: [{tipo: 'C1', refuerzo: '8Ø5/8"'}],
  cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, area: 100, zapatas: [{tipo: 'Z1', B: 1.5, L: 2, acero: {x: {barra: '5/8"', sep: 0.15}, y: {barra: '5/8"', sep: 0.15}}, cumple: true}], vigas: [{eje: 'A', largo: 4, b: 0.25, h: 0.5}]},
  cimientoCorrido: {ancho: 0.4, tramos: [{largo: 5, cimiento: 3.5, espesor: 0.13, eje: 'A'}]},
  vigas: [], losa: {espesor: 0.2, areaBruta: 100, areaPanos: 20},
  plantas: [{niveles: 1, losas: 1, vigas: [{tipo: 'V-101', eje: 'A', b: 0.3, h: 0.5, largo: 4}], losa: {espesor: 0.2, areaBruta: 100, areaPanos: 40, panos: [{luz: 4, ancho: 4, viguetas: 10, area: 16, armado: {inferior: [{n: 1, d: '1/2"'}], superior: [{n: 1, d: '3/8"', largo: 1, apoyo: 'inicial'}]}}]}},
    {niveles: 1, losas: 1, vigas: [{tipo: 'V-101', eje: 'A', b: 0.3, h: 0.5, largo: 4}], losa: {espesor: 0.2, areaBruta: 100, areaPanos: 60, panos: []}}], ...extra});
const total = (met, item) => met.partidas.find((p) => p.item === item && !p.titulo)?.total;

test('el metrado trae el acero de zapatas y viguetas que está dibujado, y las vigas de cimentación', () => {
  const met = metradoEstructuras(modelo());
  // Z1 1.50x2.00: en B, (2 − 0.15)/0.15 + 1 = 13 varillas de 1.35 + 0.60 (gancho de 0.30 por extremo); en L, 10 de 1.85 + 0.60.
  cerca(total(met, '02.03.02.02'), (13 * 1.95 + 10 * 2.45) * 1.55, 0.01, 'acero de zapatas');
  cerca(total(met, '02.03.03.01'), 4 * 0.25 * 0.5, 1e-6, 'vigas de cimentación');
  const losa = met.partidas.find((p) => p.item === '02.03.11.03');
  assert.ok(losa.filas.some((f) => f.diametro === '1/2"' && f.varillas === 10 && f.longitud === 4), 'barra corrida del plano');
  assert.ok(losa.filas.some((f) => f.diametro === '3/8"' && f.longitud === 1 && f.varillas === 10), 'bastón del plano');
});

test('cada losa se metra con su propio dibujo y el piso no depende de los paños', () => {
  const met = metradoEstructuras(modelo());
  cerca(total(met, '02.03.11.02'), (40 - 1.2 - 0.09) + (60 - 1.2 - 0.09), 0.01, 'entrepiso + techo');
  cerca(total(met, '02.01.04.01'), 100 - 5 * 0.13 - 0.09, 0.01, 'nivelación: área de la planta');
  cerca(total(met, '02.02.03.01'), 3.5 * 0.4 * 0.7, 1e-6, 'cimiento sin la zapata (con zapatas el despacho usa 0.70 de alto)');
  cerca(total(met, '02.03.09.01'), 2 * 5 * 0.13 * 0.2, 1e-6, 'vigueta de amarre en los dos niveles');
});

test('estado de uso: no deja pasar lo que no cumple ni llama calculado a un supuesto', () => {
  const datos = {zona: 4, suelo: 'S1', categoria: 'C', hz: 0.6, df: 1.5, qadm: 2};
  const panos = [{armado: {}}], revision = {noCumple: 0}, estado = (x) => estadoDeUso({revision, ...x});
  const bueno = {niveles: 1, refuerzoColumnas: [{tipo: 'C1', verificado: {cumple: true}}], plantas: [{losas: 1, losa: {panos}, vigas: [{eje: 'A', armado: {fuente: 'análisis', cumple: true}}]}],
    cimentacion: {tipo: 'zapatas', hz: 0.6, df: 1.5, vigas: [], reacciones: {emparejadas: 4, total: 4}, zapatas: [{tipo: 'Z1', cumple: true, acero: {x: {}, y: {}}}]}};
  assert.equal(estado({modelo: bueno, datos}).nivel, 'REVISAR');
  assert.equal(estado({modelo: null}).nivel, 'NO_USAR');
  for (const campo of Object.keys(datos)) assert.equal(estado({modelo: bueno, datos: {...datos, [campo]: ''}}).nivel, 'BORRADOR', `sin ${campo}`);
  const con = (c) => ({...bueno, cimentacion: {...bueno.cimentacion, ...c}});
  assert.equal(estado({modelo: con({reacciones: null}), datos}).nivel, 'BORRADOR', 'sin reacciones del análisis');
  assert.equal(estado({modelo: con({reacciones: {emparejadas: 3, total: 4}}), datos}).nivel, 'BORRADOR', 'reacciones incompletas');
  assert.equal(estado({modelo: con({zapatas: [{tipo: 'Z1', cumple: false, acero: {x: {}, y: {}}}]}), datos}).nivel, 'NO_USAR', 'zapata que no cumple');
  assert.equal(estado({modelo: con({zapatas: [{tipo: 'Z1', cumple: true, acero: {}}]}), datos}).nivel, 'NO_USAR', 'zapata sin acero');
  assert.equal(estado({modelo: con({tipo: 'platea'}), datos}).nivel, 'BORRADOR', 'platea sin diseño');
  assert.equal(estado({modelo: {...bueno, plantas: [{losas: 1, losa: {panos: [{}]}}]}, datos}).nivel, 'NO_USAR', 'paño sin acero');
  assert.equal(estado({modelo: {...bueno, refuerzoColumnas: [{tipo: 'C1'}]}, datos}).nivel, 'BORRADOR', 'columna sin verificar');
  assert.equal(estado({modelo: {...bueno, refuerzoColumnas: [{tipo: 'C1', verificado: {cumple: false}}]}, datos}).nivel, 'NO_USAR', 'columna que no cumple');
  assert.equal(estado({modelo: bueno, datos, encimados: 1}).nivel, 'NO_USAR');
  assert.equal(estado({modelo: bueno, datos, fueraDeLamina: ['E-01']}).nivel, 'NO_USAR');
  assert.equal(estado({modelo: bueno, datos, coherencia: {faltan: ['Hz']}}).nivel, 'NO_USAR');
  const t = textoEstadoDeUso(estadoDeUso({modelo: modelo(), datos: {}}));
  assert.match(t, /BORRADOR/); assert.match(t, /estudio de suelos/);
  assert.doesNotMatch(textoEstadoDeUso(estado({modelo: bueno, datos})), /construir/i);
});

test('el revisor exige el acero de las zapatas', () => {
  const base = ['PLANO DE CIMENTACIÓN', 'CORTE 1-1', 'CORTE 2-2', 'Df=1.50', 'Z1', 'Z2'];
  const p13 = (t) => revisarContraNorma(t).puntos.find((p) => p.id === 13);
  assert.equal(p13(base).valor, 0.5);
  assert.match(p13(base).falta, /zapatas/);
  assert.equal(p13([...base, 'CUADRO DE ZAPATAS', 'Ø5/8" @0.15']).valor, 1);
  assert.equal(p13(base.filter((t) => !/^Z/.test(t))).valor, 1, 'platea: no lo exige');
});

// Planta de 3x3 columnas de 0.40 a 5 m, sin datos en el formulario: lo que el agente leyó son los niveles.
function plantaDe(niveles, datos = {}) {
  const columnas = [], ejes = [];
  for (let i = 0; i < 3; i++) {
    ejes.push({nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 12}, inclinado: false}, {nombre: String(i + 1), p: {x: -2, y: i * 5}, q: {x: 12, y: i * 5}, inclinado: false});
    for (let j = 0; j < 3; j++) {
      const x = i * 5, y = j * 5;
      columnas.push({tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x, y, b: 0.4, h: 0.4, area: 0.16, at: 25, forma: 'rectangular', clase: 'columna', nodo: {x, y},
        contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: x + a, y: y + b}))});
    }
  }
  return laminasConPlantilla({lectura: {columnas, ejes, columnetas: [], titulo: 'PRIMER NIVEL'}, items: [], caja: {x0: -3, y0: -3, x1: 13, y1: 13}, k: 1, config: {modo: 'adaptativa', laminas: []}, cimentacion: 'zapatas', datos, estructura: {niveles}}).modelo.cimentacion;
}

test('las zapatas cargan los niveles que el agente leyó aunque el formulario esté vacío', () => {
  const area = (c) => c.zapatas.reduce((t, z) => t + z.B * z.L, 0);
  const uno = plantaDe(1), tres = plantaDe(3);
  assert.deepEqual([uno.pisos, tres.pisos], [1, 3]);
  // No llega a 3 veces: con un piso manda el tamaño mínimo constructivo del despacho.
  assert.ok(area(tres) > 2 * area(uno), `${area(tres)} contra ${area(uno)}`);
  assert.equal(plantaDe(3, {niveles: 2}).pisos, 2, 'el dato del ingeniero manda');
  assert.ok(tres.zapatas.every((z) => z.acero.x && z.acero.y));
});
