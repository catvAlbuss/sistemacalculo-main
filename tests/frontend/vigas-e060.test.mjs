// Diseño de vigas (hoja «Vigas general» y diseño del análisis estructural) según E.060, con el caso
// que reportó un especialista el 16/12/2026: viga 25 × 60 cm, f'c 210, fy 4200, Mu− = 16.32 tonf·m
// de la ENV min. La hoja tomaba la fila CM (carga muerta sin mayorar) y daba As = 2.42 cm²; según
// la E.060 son 8.65 cm². Y en 2h = 120 cm proponía 1@5 + 11@10 (llega a 115 cm).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    aceroRequerido, aceroMinimo, aceroMaximo, peralteEfectivo, momentoUltimo, momentoEnCara,
    momentosDeDisenoTramo, disenoEstribos, cortantePorCapacidad, diametrosEnTexto, momentoResistente,
} from '../../resources/js/vigas/calculators/criteriosE060.js';
import { FlexionCalculator } from '../../resources/js/vigas/calculators/flexionCalculator.js';
import { ShearCalculator } from '../../resources/js/vigas/calculators/shearCalculator.js';
import { CapacidadCalculator } from '../../resources/js/vigas/calculators/capacidadCalculator.js';
import { processBlockPaste } from '../../resources/js/vigas/utils/pasteHandler.js';
import { TABLE_CONFIG } from '../../resources/js/vigas/config/constants.js';

const cerca = (real, esperado, tol, msg) => assert.ok(Math.abs(real - esperado) <= tol, `${msg}: ${real} ≠ ${esperado} ± ${tol}`);
const t3 = (a, b, c) => ({ tramo1: { a, b, c } });

// Tabla como la llenó el especialista: momentos en valor absoluto, ENV max del bloque negativo en 0.
const tablaEspecialista = () => ({
    parametros: { fc: 210, fy: 4200, numTramos: 1, sistema: 'porticos' },
    datos: {
        luz: { tramo1: 5.9 }, base: { tramo1: 25 }, altura: { tramo1: 60 }, apoyos: {},
        capas: { negativo: { tramo1: 1 }, positivo: { tramo1: 1 } },
        fuerzas: {
            negativo: {
                CM: { V3: t3(4.1, 0.2, 4.6), M3: t3(2.520589, 0, 4.839672) },
                CV: { V3: t3(2.0, 0.1, 2.3), M3: t3(1.393385, 0, 2.524036) },
                'ENV max': { V3: t3(0, 0, 0), T: t3(0, 0, 0), M3: t3(0, 0, 0) },
                'ENV min': { V3: t3(7.797674, 2.939793, 1.081908), T: t3(0, 0, 0), M3: t3(16.40522, 3.029651, 16.32) },
            },
            positivo: {
                CM: { V3: t3(0, 0, 0), M3: t3(1.679904, 1.849445, 1.057186) },
                CV: { V3: t3(0, 0, 0), M3: t3(0.948009, 1.048151, 0.627719) },
                'ENV max': { V3: t3(0, 0, 0), T: t3(0, 0, 0), M3: t3(4.2, 6.1, 3.9) },
                'ENV min': { V3: t3(0, 0, 0), T: t3(0, 0, 0), M3: t3(0, 0, 0) },
            },
        },
    },
});

test('acero por flexión del caso del especialista: 8.65 cm² (no 2.42 ni el mínimo)', () => {
    const d = peralteEfectivo({ h: 60 }); // 60 − 4 − Ø3/8" − Ø5/8"/2
    cerca(d, 54.25, 0.01, 'd');
    cerca(aceroRequerido({ Mu: 16.32, b: 25, d: 54, fc: 210, fy: 4200 }).As, 8.65, 0.01, 'As con d = 54');
    const r = new FlexionCalculator(tablaEspecialista()).calculate();
    const neg = r.negativo.data;
    assert.equal(neg.origen[2], 'ENV min');
    cerca(neg.Mu_final[2], 16.32, 1e-9, 'Mu− final');
    cerca(neg.As[2], 8.6, 0.06, 'As− final');
    assert.equal(neg.As_usar[2], neg.As[2]);
    cerca(neg.Mu_final[0], 16.40522, 1e-9, 'Mu− inicio');
    assert.deepEqual(r.avisos, []);
});

test('momento negativo con signo (como lo da ETABS o el análisis) o en valor absoluto: mismo resultado', () => {
    const conSigno = tablaEspecialista();
    const n = conSigno.datos.fuerzas.negativo;
    n['ENV min'].M3 = t3(-16.40522, 2.1, -16.32); // al centro el ENV min es positivo (no es momento negativo)
    n['ENV max'].M3 = t3(-3.2, 6.1, -2.9);
    const neg = new FlexionCalculator(conSigno).calculate().negativo.data;
    cerca(neg.Mu_eje[0], 16.40522, 1e-9, 'inicio');
    cerca(neg.Mu_eje[2], 16.32, 1e-9, 'final');
    assert.equal(neg.Mu_eje[1], 0); // en el centro no hay momento negativo
});

test('sin envolvente se diseña con 1.4 CM + 1.7 CV y se avisa (nunca con CM sola)', () => {
    const t = tablaEspecialista();
    for (const b of ['negativo', 'positivo']) for (const g of ['ENV max', 'ENV min']) t.datos.fuerzas[b][g].M3 = t3(0, 0, 0);
    const r = new FlexionCalculator(t).calculate();
    cerca(r.negativo.data.Mu_eje[2], 1.4 * 4.839672 + 1.7 * 2.524036, 1e-9, '1.4CM+1.7CV');
    assert.match(r.avisos[0], /1,4 CM \+ 1,7 CV/);
});

test('acero mínimo y máximo de la E.060: 10.5.2 / 10.5.1 y 0.75 Asb / ρ ≤ 0.025', () => {
    const m = aceroMinimo({ b: 25, h: 60, d: 54, fc: 210, fy: 4200 });
    cerca(m.As, 3.26, 0.01, 'As mín 10.5.2');
    assert.match(m.gobierna, /10\.5\.2/);
    const max = aceroMaximo({ b: 25, d: 54, fc: 210, fy: 4200, sistema: 'porticos' });
    cerca(max.Asb, 28.69, 0.01, 'Asb');
    cerca(max.As, 21.52, 0.01, 'As máx');
    // Con f'c alto gobierna la cuantía 0.025 en pórticos (21.5.2.1), no en muros.
    assert.match(aceroMaximo({ b: 25, d: 54, fc: 420, fy: 4200, sistema: 'porticos' }).gobierna, /21\.5\.2\.1/);
    assert.match(aceroMaximo({ b: 25, d: 54, fc: 420, fy: 4200, sistema: 'muros' }).gobierna, /10\.3\.4/);
});

test('sección insuficiente cuando el acero supera el máximo', () => {
    const t = tablaEspecialista();
    t.datos.fuerzas.negativo['ENV min'].M3 = t3(45, 3, 16.32);
    const neg = new FlexionCalculator(t).calculate().negativo.data;
    assert.match(neg.estado[0], /Sección insuficiente/);
    assert.equal(neg.meta[0].insuficiente, true);
    assert.equal(neg.estado[2], '');
});

test('momento positivo mínimo en las caras: 1/2 del negativo en pórticos, 1/3 en muros, y 1/4 en todo el tramo', () => {
    const p = momentosDeDisenoTramo({ neg: [16, 4, 20], pos: [2, 6, 1], sistema: 'porticos' });
    assert.deepEqual(p.pos, [8, 6, 10]);
    assert.match(p.motivoPos[0], /1\/2 M− \(E\.060 21\.5\.2\.2\)/);
    assert.deepEqual(p.neg, [16, 5, 20]); // al centro, 1/4 de 20
    const m = momentosDeDisenoTramo({ neg: [16, 4, 20], pos: [2, 6, 1], sistema: 'muros' });
    cerca(m.pos[0], 16 / 3, 1e-9, '1/3 inicio');
    cerca(m.pos[2], 20 / 3, 1e-9, '1/3 final');
});

test('momento en la cara del apoyo: M − V·c/2, solo con ancho de apoyo', () => {
    cerca(momentoEnCara({ M: 16.32, V: 10, anchoApoyo: 40 }), 14.32, 1e-9, 'cara');
    assert.equal(momentoEnCara({ M: 16.32, V: 10, anchoApoyo: 0 }), 16.32);
    assert.equal(momentoEnCara({ M: 1, V: 10, anchoApoyo: 80 }), 0);
    const t = tablaEspecialista();
    t.datos.apoyos = { tramo1: { a: 40, b: 0, c: 40 } };
    const neg = new FlexionCalculator(t).calculate().negativo.data;
    cerca(neg.Mu_cara[0], 16.40522 - 7.797674 * 0.2, 1e-9, 'cara inicio');
    assert.equal(neg.Mu_cara[1], neg.Mu_eje[1]); // en el centro no se reduce
});

test('estribos del especialista: 2h = 120 cm → 1@5, 12@10 (cubre 125 cm), resto ≤ d/2', () => {
    const e = disenoEstribos({ Vu: 7.8, b: 25, d: 54, h: 60, fc: 210, fy: 4200, sistema: 'porticos' });
    assert.equal(e.Lconf, 120);
    assert.equal(e.sConf, 10);
    assert.equal(e.nConf, 12);
    assert.ok(e.cubre >= 120);
    assert.equal(e.sResto, 25); // d/2 = 27 → 25 cm
    assert.equal(e.texto, '1@5, 12@10, resto@25 cm');
    cerca(e.phiVc, 8.81, 0.01, 'φVc con φ = 0,85');
    assert.equal(e.Vs, 0); // el concreto basta: Vs no puede salir positivo
    // Con barras de 3/8" la separación en confinamiento baja a 8 db = 7.6 → 7.5 cm (21.5.3.2).
    assert.equal(disenoEstribos({ Vu: 7.8, b: 25, d: 54, h: 60, fc: 210, fy: 4200, dbLongMin: 0.953, sistema: 'porticos' }).sConf, 7.5);
    // Cortante alto: Vs > 2.1√f'c bw d → sección insuficiente (11.5.7.9).
    assert.equal(disenoEstribos({ Vu: 60, b: 25, d: 54, h: 60, fc: 210, fy: 4200, sistema: 'porticos' }).insuficiente, true);
});

test('cortante por capacidad: Mpr = 1.25 Mn en pórticos; en muros el menor de (a) y (b) sismo × 2.5', () => {
    const base = { MnNegI: 20, MnNegJ: 22, MnPosI: 10, MnPosJ: 11, ln: 5.5, Vg: 8, VuAnalisis: 9 };
    const p = cortantePorCapacidad({ ...base, sistema: 'porticos' });
    // Gobierna el sentido Mn+ inicio + Mn− final (10 + 22 = 32 > 20 + 11 = 31).
    cerca(p.Va, (1.25 * (10 + 22)) / 5.5 + 8, 1e-9, 'pórticos, sentido que gobierna');
    assert.equal(p.Vb, null);
    const m = cortantePorCapacidad({ ...base, Vsismo: 2, sistema: 'muros' });
    cerca(m.Va, (10 + 22) / 5.5 + 8, 1e-9, '21.4.3 a');
    cerca(m.Vb, 8 + 5, 1e-9, '21.4.3 b');
    assert.equal(m.Vu, 13);
    assert.equal(m.gobierna, '21.4.3 (b)');
    // Nunca menor que el cortante del análisis.
    assert.equal(cortantePorCapacidad({ ...base, VuAnalisis: 40, sistema: 'porticos' }).Vu, 40);
});

test('capacidad sin acero elegido: no inventa estribos', () => {
    const t = tablaEspecialista();
    const cero = { phiMn: [0, 0, 0], asReal: [0, 0, 0], dReal: [0, 0, 0] };
    const r = new CapacidadCalculator(t, { negativo: cero, positivo: cero }).calculate();
    const estribado = r.rows.find((x) => x.name === 'Estribado').values[0].value;
    assert.match(estribado, /elija el acero real/);
    const con = (v) => ({ phiMn: v, asReal: [5, 5, 5], dReal: [54, 54, 54] });
    const r2 = new CapacidadCalculator(t, { negativo: con([10, 0, 11]), positivo: con([5, 6, 5.5]) }).calculate();
    assert.match(r2.rows.find((x) => x.name === 'Estribado').values[0].value, /1@5<br>12@10/);
});

test('la tabla de cortante ya no da Vs positivo cuando el concreto basta, y usa φ = 0.85', () => {
    const r = new ShearCalculator(tablaEspecialista()).calculate();
    const vs = r.rows.find((x) => x.symbol.startsWith('Vs')).values;
    assert.ok(vs.every((c) => c.value === 0));
    const phiVc = r.rows.find((x) => x.symbol === 'φVc').values[0].value;
    cerca(phiVc, 0.85 * 0.53 * Math.sqrt(210) * 25 * peralteEfectivo({ h: 60 }) / 1000, 0.01, 'φVc');
});

test('diámetros de las combinaciones de acero (para el peralte real)', () => {
    assert.deepEqual(diametrosEnTexto('2Ø5/8"+1Ø1/2"').sort(), [1.27, 1.588]);
    assert.deepEqual(diametrosEnTexto('Ø 1" cm²'), [2.54]);
    assert.deepEqual(diametrosEnTexto('1 3/8"'), [3.581]);
    cerca(momentoResistente({ As: 8.65, b: 25, d: 54, fc: 210, fy: 4200 }), 16.32, 0.01, 'ΦMn de 8.65 cm²');
});

test('pegar desde ETABS: la columna V2 va a la fila de cortante y respeta el bloque elegido', () => {
    const filas = [];
    let id = 1;
    for (const bloque of ['negativo', 'positivo']) {
        for (const grupo of ['CM', 'CV', 'ENV max', 'ENV min', 'CS']) {
            for (const concepto of ['V3', 'T', 'M3']) filas.push({ id: id++, _mainGroup: bloque, _grupo: grupo, _concepto: concepto });
        }
    }
    const actualizadas = [];
    const tabla = {
        getData: () => filas,
        updateData: (u) => { actualizadas.push(...u); return Promise.resolve(); },
        modules: { selectRange: { activeRange: { getBounds: () => ({
            start: { column: { getField: () => 'b1_a' }, row: { getData: () => filas.find((f) => f._mainGroup === 'negativo' && f._grupo === 'ENV min') } },
        }) } } },
    };
    // P V2 V3 T M2 M3 (tres estaciones) de la ENV min de ETABS.
    processBlockPaste(tabla, ['0\t-7.8\t0.01\t0.05\t0.2\t-16.41', '0\t-2.9\t0.01\t0.05\t0.2\t3.03', '0\t1.1\t0.01\t0.05\t0.2\t-16.32']);
    const fila = (bloque, grupo, concepto) => actualizadas.find((u) => u.id === filas.find((f) => f._mainGroup === bloque && f._grupo === grupo && f._concepto === concepto).id);
    assert.deepEqual([fila('negativo', 'ENV min', 'V3').b1_a, fila('negativo', 'ENV min', 'V3').b1_c], [-7.8, 1.1]); // V2 de ETABS, no V3
    assert.equal(fila('negativo', 'ENV min', 'M3').b1_c, -16.32);
    assert.equal(actualizadas.some((u) => filas.find((f) => f.id === u.id)._mainGroup === 'positivo'), false); // nada al bloque positivo
});

test('la tabla de entrada trae cortantes de CM y CV, el sismo (CS) y rotula el cortante como V2', () => {
    for (const bloque of ['negativo', 'positivo']) {
        const g = Object.fromEntries(TABLE_CONFIG.GROUPS[bloque].map((x) => [x.grupo, x.conceptos]));
        assert.deepEqual(g.CM, ['V3', 'M3']);
        assert.deepEqual(g.CV, ['V3', 'M3']);
        assert.deepEqual(g.CS, ['V3']);
    }
    assert.equal(TABLE_CONFIG.LABELS.V3, 'V2');
});
