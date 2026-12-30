import test from 'node:test';
import assert from 'node:assert/strict';
import {cuadroColumnas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';
import {sistemaDeColumnas, posicionesColumna, posicionesNudo, avisoEstribado} from '../../resources/js/ingenieria/diseno/estribosColumna.js';
import {axialMaxima, momentoNominalColumna, nucleoResiste, seccionDeColumna} from '../../resources/js/ingenieria/diseno/interaccionColumna.js';
import {revisarNudos, avisoNudos} from '../../resources/js/ingenieria/diseno/columnaFuerte.js';
import {conMateriales, materialesDelProyecto} from '../../resources/js/ingenieria/criterios/materiales.js';
import {leerDistribucion} from '../../resources/js/ingenieria/criterios/justificacion.js';
import {estadoDeUso} from '../../resources/js/ingenieria/agente/estadoDeUso.js';
import {orientacionColumna, rectanguloEquivalente} from '../../resources/js/ingenieria/analisis/orientacionColumna.js';
import {seccionCritica} from '../../resources/js/ingenieria/diseno/zapata.js';
import {rotulosAceroZapata} from '../../resources/js/ingenieria/planos/cimentacionPlano.js';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';

const puntos = (q) => q.map(([x, y]) => ({x, y}));
const rect = (b, h, grados = 0, x = 0, y = 0) => { const a = (grados * Math.PI) / 180; return puntos([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [x + (s * b * Math.cos(a) - t * h * Math.sin(a)) / 2, y + (s * b * Math.sin(a) + t * h * Math.cos(a)) / 2])); };
const columna = (tipo, contorno, forma = 'rectangular', extra = {}) => {
  const xs = contorno.map((p) => p.x), ys = contorno.map((p) => p.y);
  return {tipo, contorno, forma, clase: 'columna', b: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2,
    area: Math.abs(contorno.reduce((s, p, i) => { const q = contorno[(i + 1) % contorno.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2, ...extra};
};
const L = columna('C1', puntos([[0, 0], [0.4, 0], [0.4, 0.2], [0.2, 0.2], [0.2, 0.4], [0, 0.4]]), 'L');
const T = columna('CT1', puntos([[0, 0.3], [0.35, 0.3], [0.35, 0], [0.65, 0], [0.65, 0.3], [1, 0.3], [1, 0.6], [0, 0.6]]), 'T');
const fila = (c, op = {}) => cuadroColumnas([c], {alturaLibre: 2.6, ...op}).filas[0];

test('pórticos: cada columna cumple separación, Lo, acero, ramas y resto de E.060 21.6.4', () => {
  for (const [c, menor, mayor] of [[columna('C1', rect(0.25, 0.25)), 0.25, 0.25], [columna('C1', rect(0.3, 0.3)), 0.3, 0.3], [columna('C1', rect(0.4, 0.4)), 0.4, 0.4], [L, 0.2, 0.4], [T, 0.3, 1], [columna('C1', rect(0.7, 0.5)), 0.5, 0.7]]) {
    // Con las vigas de sus nudos (15 t·m), que son las que ponen el tope al cortante por capacidad (21.6.5.1).
    const f = fila(c, {tramosCortante: () => [{ln: 2.6, arriba: 15, abajo: Infinity}]}), e = f.estribado, d = leerDistribucion(f.distribucion);
    assert.equal(e.cumple, true, f.distribucion);
    assert.ok(d.s <= Math.min(menor / 3, 6 * 0.015875, 0.1) + 1e-9, `${f.medida ?? c.tipo} s ${d.s}`);
    assert.ok(d.s <= e.sAsh + 1e-9 && e.hx <= 0.35);
    assert.ok(d.primero + d.n * d.s >= Math.max(mayor, 2.6 / 6, 0.5) - 1e-9, 'Lo');
    assert.ok(d.resto <= Math.min(10 * 0.015875, 0.25) + 1e-9);
    assert.ok(CRITERIOS.columnas.separacionesDeObra.includes(d.s));
    assert.ok(f.estribos.includes(f.estribo) && f.estribos.includes(f.distribucion.split(',')[0]));
  }
});

test('la 0.25x0.25 con 4 varillas pide estribo mayor y lo dice (con 3/8" saldría a 0.05); Ash contado a mano', () => {
  const f = fila(columna('C1', rect(0.25, 0.25)));
  assert.equal(f.estribo, '1/2"'); assert.match(f.estribado.cambio, /1\/2".*0\.05/); assert.match(avisoEstribado([f]).join(' '), /C1/);
  // bc = 25 − 8 − 1.27 = 15.73 cm; Ag/Ach = 625/289; Ash/s = 0.3·15.73·(210/4200)·(1.163) = 0.2743 cm²/cm; 2 ramas = 2.53 cm²
  assert.ok(Math.abs(f.estribado.sAsh - 2.534 / 0.2743 / 100) < 0.001);
});

test('girada en planta: el mismo estribado que sin girar', () => {
  const recta = fila(columna('C1', rect(0.3, 0.3))), girada = fila(columna('C1', rect(0.3, 0.3, 30), 'rectangular', {lados: {b: 0.3, h: 0.3, giro: 30}}));
  assert.equal(girada.estribos, recta.estribos);
});

test('con placas rige 21.4.5 y queda la distribución del despacho; dual tipo II pasa a 21.6.4', () => {
  const c = columna('C1', rect(0.4, 0.4));
  assert.equal(fila(c, {conPlacas: true}).estribado, undefined);
  assert.equal(fila(c, {conPlacas: true}).distribucion, CRITERIOS.columnas.distribucionPorSeccion({...c, alturaLibre: 2.6}));
  assert.equal(sistemaDeColumnas({conPlacas: true, cortanteEnPlacas: 0.5}).norma, '21.6.4');
  assert.equal(sistemaDeColumnas({conPlacas: true, cortanteEnPlacas: 0.7}).norma, '21.4.5');
  assert.equal(fila(c, {conPlacas: true, cortanteEnPlacas: 0.5}).estribado.cumple, true);
});

test('la costumbre anterior solo la pone el ingeniero: se respeta, avisa y no deja emitir', () => {
  const m = {...materialesDelProyecto({}), estribos: {barra: '3/8"', distribucion: '1@0.05, 9@0.10, Rto.@0.20 C/E'}}, c = columna('C1', rect(0.3, 0.3));
  const f = conMateriales(m, () => fila(c));
  assert.equal(f.distribucion, '1@0.05, 9@0.10, Rto.@0.20 C/E');
  assert.equal(f.estribado.cumple, false); assert.equal(f.estribado.fuente, 'ingeniero'); assert.match(f.estribado.fallas.join(), /21\.6\.4\.2.*21\.6\.4\.5/);
  assert.match(avisoEstribado([f]).join(' '), /NO cumplen.*no se puede emitir/);
  const uso = estadoDeUso({modelo: {columnas: [c], refuerzoColumnas: [{tipo: 'C1', refuerzo: f.refuerzo, estribado: f.estribado}], cimentacion: {}}});
  assert.equal(uso.partes.find((p) => p.elemento === 'Estribos de columnas').estado, 'no cumple');
  assert.equal(fila(c).estribado.cumple, true); // fuera del proyecto, la norma
});

test('empalme y nudo a la separación de confinamiento', () => {
  const xs = posicionesColumna([0.05, 0.14, 0.23, 1.3, 2.4, 2.55], 2.6, {traslape: 0.9, s: 0.09});
  const zona = xs.filter((x) => x >= 0.85 - 1e-9 && x <= 1.75 + 1e-9);
  assert.ok(zona.length >= 11 && zona.slice(1).every((x, i) => x - zona[i] <= 0.09 + 1e-9));
  const nudo = posicionesNudo(0.4, 0.08); assert.equal(nudo.length, 4); assert.ok(nudo[0] <= 0.08 + 1e-9 && 0.4 - nudo.at(-1) <= 0.08 + 1e-9);
});

test('trapecio: rectángulo de igual área e inercias al análisis; punzonamiento con el perímetro real', () => {
  const t = puntos([[0, 0], [0.43, 0], [0.43, 0.61], [0, 0.43]]), o = orientacionColumna({b: 0.43, h: 0.61, forma: 'trapecio', contorno: t}); // ILO 8
  assert.ok(Math.abs(o.D * o.B - 0.2236) < 1e-3 && Math.abs(rectanguloEquivalente(t).desvio) < 0.02);
  assert.deepEqual(orientacionColumna({b: 0.4, h: 0.3, forma: 'rectangular', contorno: rect(0.4, 0.3)}), {D: 0.4, B: 0.3, ang: 0, segura: true});
  // L 0.40x0.40x0.20: envolvente 0.4·2 + 0.2·2 + 0.2·√2, corrida 0.25 con esquinas en arco.
  const q = seccionCritica(L.contorno, 0.25), a = 1.2 + 0.2 * Math.SQRT2;
  assert.ok(Math.abs(q.bo - (a + 2 * Math.PI * 0.25)) < 0.02 && q.bo < 4 * 0.9);
  assert.equal(seccionCritica(L.contorno, 0.25, {x0: 0, x1: 0.4, y0: 0, y1: 0.4})?.bo ?? 0, 0);
  // VINCHOS 14, C3 0.38x0.25
  assert.equal(orientacionColumna({b: 0.25, h: 0.38, forma: 'trapecio', contorno: puntos([[0, 0], [0.25, 0], [0.25, 0.38], [0, 0.3]])}).equivalente, true);
});

test('acero de la zapata en planta: el texto del cuadro, una vez por tipo y sin tocar nada', () => {
  const zs = [{tipo: 'Z1', x0: 0, x1: 2, y0: 0, y1: 2}, {tipo: 'Z1', x0: 4, x1: 6, y0: 0, y1: 2}, {tipo: 'Z2', x0: 8, x1: 8.5, y0: 0, y1: 0.5}], col = {x0: 0.8, x1: 1.2, y0: 0.8, y1: 1.2};
  const r = rotulosAceroZapata(zs, [{tipo: 'Z1', x: 'Ø5/8" @0.15', y: 'Ø5/8" @0.15'}, {tipo: 'Z2', x: 'Ø5/8" @0.15', y: 'Ø5/8" @0.20'}], {alto: 0.09, estorbos: () => [col]});
  assert.deepEqual(r.map((x) => x.texto), ['Ø5/8" @0.15', 'X e Y']); // en la Z2 no entra: queda en el cuadro
});

const seis = [[-0.14, -0.14], [0.14, -0.14], [0.14, 0.14], [-0.14, 0.14], [0, 0.14], [0, -0.14], [0.14, 0], [-0.14, 0]];
test('momento nominal: contra el cálculo a mano y sin depender de las coordenadas de obra ni del giro', () => {
  const S = seccionDeColumna(rect(0.4, 0.4), seis.map(([x, y]) => ({x, y, As: 1.98})));
  assert.ok(Math.abs(axialMaxima(S) - (0.85 * 210 * (1600 - 15.84) + 4200 * 15.84) / 1000) < 0.01);
  // P = 0: tracción de 3 varillas con d = 34 cm (As·fy·(d − a/2) ≈ 7.5 t·m) más las del medio y la compresión de arriba.
  const M0 = momentoNominalColumna(S, 0, {x: 1, y: 0}); assert.ok(M0 > 9.5 && M0 < 11.5, M0);
  assert.ok(momentoNominalColumna(S, 80, {x: 1, y: 0}) > M0);
  assert.equal(momentoNominalColumna(S, 400, {x: 1, y: 0}), 0);
  const lejos = seccionDeColumna(rect(0.4, 0.4, 0, 250000, 8500000), seis.map(([x, y]) => ({x: x + 250000, y: y + 8500000, As: 1.98})));
  assert.ok(Math.abs(momentoNominalColumna(lejos, 40, {x: 1, y: 0}) - momentoNominalColumna(S, 40, {x: 1, y: 0})) < 0.01);
});

test('excepción del núcleo (21.6.4.1 d): solo con el ratio del análisis y si el núcleo alcanza', () => {
  const q = {contorno: rect(0.4, 0.4), nucleo: rect(0.32, 0.32), varillas: seis.map(([x, y]) => ({x, y})), porBarra: [{n: 8, barra: '5/8"'}]};
  assert.equal(nucleoResiste({...q, ratio: 0}), false);
  assert.equal(nucleoResiste({...q, ratio: 0.95}), false);
  assert.equal(nucleoResiste({...q, ratio: 0.3}), true);
});

const viga = (a, b, largo, h, As, wcm) => ({eje: '1', entre: [a, b], largo, b: 0.3, h, armado: {corridas: {n: 3, barra: '5/8"'}, sup: {izq: {As}, der: {As}}, inf: {izq: {As: As / 2}, med: {As}, der: {As: As / 2}}}, calculo: {wcm, wcv: wcm / 3}});
const portico = (lado, As, wcm, pisos = 2) => revisarNudos({
  columnas: [0, 5].map((x, i) => columna('C1', rect(lado, lado, 0, x, 0), 'rectangular', {eje: `1/${'AB'[i]}`, x, y: 0})),
  niveles: Array.from({length: pisos}, () => ({vigas: [viga('1/A', '1/B', 5, 0.5, As, wcm)], losa: null})), altos: Array(pisos).fill(3),
  varillasDe: (c) => { const r = lado / 2 - 0.06; return {varillas: [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => ({x: c.x + x, y: c.y + y})), porBarra: [{n: 4, barra: '5/8"'}]}; }});

test('columna fuerte – viga débil: no cumple con columna chica cargada, propone y no exige con poca carga', () => {
  const mal = portico(0.3, 15, 6);
  assert.equal(mal.total, 4); assert.ok(mal.malos.length > 0);
  assert.ok(mal.malos.every((x) => x.Pu > x.limite && x.razon < 1.2));
  assert.ok(mal.propuestas[0].seccion || mal.propuestas[0].acero); assert.match(avisoNudos(mal), /NO cumple.*21\.6\.2.*No cambié ninguna sección/s);
  const uso = estadoDeUso({modelo: {columnas: [{}], refuerzoColumnas: [], cimentacion: {}, nudos: mal}});
  assert.equal(uso.partes.find((p) => /Columna fuerte/.test(p.elemento)).estado, 'no cumple');
  const poca = portico(0.3, 15, 1);
  assert.equal(poca.malos.length, 0); assert.ok(poca.debiles > 0); assert.match(avisoNudos(poca), /21\.6\.2\.1/);
  assert.equal(avisoNudos(portico(0.8, 6, 6)), null);
});
