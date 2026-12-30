// Detalles que dependen del proyecto, generados con el diseño del agente: cuadro de viga de cimentación,
// corte A-A de cisterna y detalle de escalera por tramo (reglas con su artículo de la E.060 o el criterio del
// despacho medido en sus expedientes; ver docs/agentes/criterios-estructuras.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import {CRITERIOS} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';
import {aceroLateralViga, disenarVigaCimentacion} from '../../resources/js/ingenieria/diseno/viga.js';
import {cisternaCompleta} from '../../resources/js/ingenieria/diseno/cisterna.js';
import {disenarEscalera} from '../../resources/js/ingenieria/diseno/escalera.js';
import {cuadroVigaCimentacion, tiposVigaCimentacion, corteCisterna} from '../../resources/js/ingenieria/laminas/detallesCimentacion.js';
import {predimensionarEscalera, detallesEscaleraPorTramo, partesDeEscalera} from '../../resources/js/ingenieria/planos/escaleraPlano.js';

const textos = (c) => c.primitivas.filter((p) => p.type === 'text').map((p) => p.value);

test('acero lateral de viga de cimentación: desde h = 0.90 (despacho) y s ≤ 0.30 (E.060 9.9.6)', () => {
  // edificio9 VC103-VC105 0.40x0.90 «14Ø5/8"+6Ø3/8"»: 3 por cara; VC101 0.40x0.70 «8Ø5/8"»: sin lateral.
  assert.deepEqual((({n, porCara, barra}) => ({n, porCara, barra}))(aceroLateralViga(0.9)), {n: 6, porCara: 3, barra: '3/8"'});
  assert.equal(aceroLateralViga(0.7), null);
  // Plano nuevo (LLANOS): VC 0.45x1.25 → 5 por cara, separación ≤ 0.30.
  const l = aceroLateralViga(1.25);
  assert.equal(l.n, 10);
  assert.ok(l.separacion <= 0.3 && l.separacion <= CRITERIOS.vigaCimentacion.lateral.separacion + 1e-9);
});

test('cuadro de viga de cimentación: un tipo por sección y acero, lo dibujado es lo que dice el texto', () => {
  const a1 = disenarVigaCimentacion({b: 0.4, h: 0.9, libre: 5, entreColumnas: 5.5, M0: 30, M1: 5, Pu: 120, wu: 1.4});
  const a2 = disenarVigaCimentacion({b: 0.4, h: 0.7, libre: 4, entreColumnas: 4.5, M0: 10, M1: 2, Pu: 80, wu: 1.2});
  const vigas = [{eje: '1', b: 0.4, h: 0.9, armado: a1}, {eje: '2', b: 0.4, h: 0.9, armado: a1}, {eje: 'A', b: 0.4, h: 0.7, armado: a2},
    {eje: 'B', b: 0.4, h: 0.7, armado: {sup: null, inf: null, cumple: false, avisos: ['el acero no entra en la sección']}}];
  const tipos = tiposVigaCimentacion(vigas);
  assert.deepEqual(tipos.map((t) => [t.nombre, t.cantidad]), [['VC 0.40x0.90', 2], ['VC 0.40x0.70-1', 1], ['VC 0.40x0.70-2', 1]]);
  const [q] = cuadroVigaCimentacion(vigas);
  const tx = textos(q.contenido);
  assert.ok(tx.includes('CUADRO DE VIGA DE CIMENTACIÓN'));
  assert.ok(tx.some((t) => /LATERAL/.test(t)), 'la de 0.90 lleva lateral');
  assert.ok(tx.includes('SIN DISEÑO: agrandar la sección'), 'la que no tiene acero se marca, no se inventa');
  // Varillas: las de las secciones diseñadas = superior + inferior + lateral.
  const n = tipos.filter((t) => t.sup).reduce((s, t) => s + t.sup.n + t.inf.n + (t.lateral?.n ?? 0), 0);
  const circulos = q.contenido.primitivas.filter((p) => p.type === 'circle').length;
  assert.equal(circulos, n);
  // Con más de 4 tipos, el cuadro se parte (edificio9 lo trae dos veces).
  const muchas = [0.5, 0.55, 0.6, 0.65, 0.7].map((h, i) => ({eje: String(i), b: 0.3, h, armado: disenarVigaCimentacion({b: 0.3, h, libre: 4, entreColumnas: 4.3, M0: 4, Pu: 40, wu: 1})}));
  assert.equal(cuadroVigaCimentacion(muchas).length, 2);
});

test('corte A-A de cisterna: espesores del despacho, malla E.060 y sin altura de agua no se inventa', () => {
  // edificio9: interior 4.65 x 2.77, muros, fondo y techo 0.20, Ø1/2" @0.20 en 2 capas, f'c 280.
  const caja = [{x: 0, y: 0}, {x: 4.65, y: 0}, {x: 4.65, y: 2.77}, {x: 0, y: 2.77}];
  const c = cisternaCompleta(caja, {alturaInterior: 2.1, cotaTecho: -4.73});
  assert.equal(c.cumple, true, c.avisos.join('; '));
  assert.deepEqual([c.L, c.A, c.muro, c.techo, c.espesor, c.fc], [4.65, 2.77, 0.2, 0.2, 0.2, 280]);
  assert.ok(c.minimos.colocado >= c.minimos.muroH, 'ρh ≥ 0.002 (E.060 14.3.3)');
  assert.equal(c.recubrimiento.fondo, CRITERIOS.cimentacion.recubrimiento, '7.7.1 a contra el suelo');
  assert.equal(c.recubrimiento.agua, 0.04, '7.7.1 b: 40 mm con barras de 5/8" y menores');
  assert.ok(c.pendientes.some((a) => /altura de agua/.test(a)));
  const d = corteCisterna(c);
  assert.equal(d.titulo, 'CORTE A-A DE CISTERNA');
  assert.ok(textos(d).includes('VERIFICAR ALTURA DE AGUA'));
  assert.ok(!textos(d).some((t) => /NIVEL MÁX/.test(t)), 'sin dato no se dibuja un nivel de agua');
  assert.ok(textos(d).includes('N.F.C. -7.23'), 'fondo = techo − 0.20 − 2.10 − 0.20');
  // Con la altura de agua de instalaciones sanitarias (edificio9: 1.65 m), su nivel y el volumen útil.
  const c2 = cisternaCompleta(caja, {alturaInterior: 2.1, alturaAgua: 1.65, cotaTecho: -4.73});
  assert.ok(textos(corteCisterna(c2)).some((t) => /NIVEL MÁX\. DE AGUA \(h = 1\.65 m\)/.test(t)));
  // VINCHOS 15 (losa maciza de cisterna E=20, Ø1/2" @0.20) con otra planta: mismas reglas, otras medidas.
  const c3 = cisternaCompleta([{x: 0, y: 0}, {x: 3.2, y: 0}, {x: 3.2, y: 2.4}, {x: 0, y: 2.4}], {alturaInterior: 2.6});
  assert.ok(c3.cumple && c3.L === 3.2 && c3.A === 2.4);
  // Espesor que no aloja las dos capas: no cumple (E.060 7.7.1).
  assert.equal(cisternaCompleta(caja, {alturaInterior: 2, espesor: 0.15}).cumple, false);
});

test('escalera: acero verificado por tramo, cerrado si la garganta lo pide (E.060 9.2.1, 9.7.2-3)', () => {
  // ilo (3 tramos de 7 peldaños, entrepiso 3.50) y un plano nuevo de 2.89 m: la luz va de viga a viga.
  for (const [esc, h] of [[{tramos: [{peldanos: 7, huella: 0.3, ancho: 1.7}]}, 3.5], [{tramos: [{peldanos: 8, huella: 0.25, ancho: 1.2}, {peldanos: 8, huella: 0.25, ancho: 1.2}]}, 2.89]]) {
    const dim = predimensionarEscalera(esc, h);
    const d = disenarEscalera(dim);
    assert.equal(d.cumple, true, d.avisos.join('; '));
    // Entre descansos de 1.70 la luz es 4.90 y el Ø1/2" se cierra a 0.15; en la de 1.20 alcanza el del despacho.
    assert.deepEqual([d.long.barra, d.long.separacion], ['1/2"', dim.Lh > 4 ? 0.15 : 0.2]);
    assert.ok(d.long.As >= Math.max(d.asFlex, d.asMin) - 1e-9);
    assert.ok(d.transv.As >= d.asMin - 1e-9 && d.transv.separacion <= Math.min(3 * dim.garganta, 0.4) + 1e-9);
  }
  // Garganta de 0.25 (Ln 5.40): el mínimo 0.0018·b·t ya no lo da Ø3/8" @0.25 → se cierra a 0.15.
  const d = disenarEscalera({paso: 0.3, cp: 0.173, cpExacto: 0.1733, garganta: 0.25, Lh: 5.4});
  assert.deepEqual([d.long.barra, d.long.separacion, d.transv.separacion], ['5/8"', 0.2, 0.15]);
});

test('detalle de escalera por tramo: cotas de paso y contrapaso, anclaje en el cimiento y barras cruzadas', () => {
  const dim = predimensionarEscalera({tramos: [{peldanos: 8, huella: 0.25, ancho: 1.2}, {peldanos: 8, huella: 0.25, ancho: 1.2}]}, 2.89);
  const det = detallesEscaleraPorTramo(dim);
  const [t1, t2] = det.map((x) => x.contenido);
  assert.ok(textos(t1).includes(`P=${dim.paso.toFixed(2)}`) && textos(t1).includes(`CP=${dim.cp.toFixed(3)}`));
  assert.ok(textos(t1).some((t) => /CIMIENTO 0\.40x0\.60: 6Ø1\/2".*ldg=0\.28 \(E\.060 12\.5\)/.test(t)));
  assert.ok(textos(t1).includes('Ø1/2" @0.20 INFERIOR'));
  // Cruce en el quiebre de arriba: la inferior de la losa llega a la cara de arriba del descanso (H − r).
  const H = (dim.contrapasos - Math.floor(dim.contrapasos / 2)) * dim.cpExacto;
  const r = CRITERIOS.escalera.recubrimiento;
  const acero = t1.primitivas.filter((p) => p.type === 'pline' && p.layer === 'E-ACERO-LONG' && !p.closed);
  const hc = CRITERIOS.escalera.cimiento.alto, rc = CRITERIOS.cimentacion.recubrimiento;
  const inferior = acero.find((p) => p.points.some(([, y]) => Math.abs(y - (-hc + rc + 0.03)) < 1e-3) && p.points.some(([, y]) => y > 1));
  assert.ok(inferior, 'la inferior baja al cimiento con gancho y sube por la losa');
  assert.ok(inferior.points.some(([, y]) => Math.abs(y - (H - r)) < 0.01), 'y cruza hasta la cara de arriba del descanso');
  // Tramo II: sin cimiento, nace en el descanso con su viga.
  assert.ok(!textos(t2).some((t) => /CIMIENTO/.test(t)));
});

test('escalera: la viga y el descanso dibujados son los que se calculan y se miden', () => {
  const dim = predimensionarEscalera({tramos: [{peldanos: 10, huella: 0.3, ancho: 1.8}, {peldanos: 10, huella: 0.3, ancho: 1.8}]}, 3.5);
  assert.equal(dim.descanso, 1.8, 'descanso no menor que el ancho del tramo (RNE A.010)');
  const det = detallesEscaleraPorTramo(dim), v = det[0].viga;
  assert.ok(det[0].contenido.primitivas.some((p) => p.type === 'text' && p.value === '1.80'), 'la cota del descanso es la del cálculo');
  // La luz del cálculo es la distancia dibujada entre los apoyos.
  assert.ok(Math.abs(dim.Lh - Math.max(9 * 0.3 + 1.8, 1.8 + 9 * 0.3 + v.b)) < 0.01);
  for (const d of det) {
    assert.ok(textos(d.contenido).some((t) => t.includes(`VIGA ${v.b.toFixed(2)}x${v.h.toFixed(2)}`)));
    assert.ok(textos(d.contenido).includes(`${v.armado.sup.n}Ø${v.armado.sup.barra} SUP. + ${v.armado.inf.n}Ø${v.armado.inf.barra} INF.`));
  }
  assert.ok(v.cumple && v.h >= v.luz / 16 - 1e-9);
  const partes = partesDeEscalera(dim, det, 2), viga = partes.find((p) => /^Viga/.test(p.nombre));
  assert.equal(viga.veces, 4, 'una por tramo y por nivel');
  assert.ok(Math.abs(viga.concreto - v.b * (v.h - dim.garganta) * v.luz) < 1e-9, 'solo lo que cuelga de la losa');
  assert.equal(partes.find((p) => /^Cimiento/.test(p.nombre)).veces, 1);
});
