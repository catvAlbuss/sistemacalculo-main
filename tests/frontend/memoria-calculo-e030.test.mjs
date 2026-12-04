// Memoria de Cálculo: parámetros E.030 (utils/e030.js) y coherencia del Word
// entre 1.3.1, 1.3.2, 1.3.5, 1.4, 2.2, 3.1.2 y 3.1.5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcularParametros } from '../../resources/js/documentos/memoria_calculo/utils/e030.js';
import { DEFAULT_MC_STRUCTURE, buildContentStructure } from '../../resources/js/documentos/memoria_calculo/content-structure-mc.js';
import { DocumentTransformer } from '../../resources/js/documentos/memoria_calculo/processors/documentTransformer.js';
import { createMemoriaCalculoStore } from '../../resources/js/documentos/memoria_calculo/stores/memoriaCalculoStore.js';

const ubigeo = JSON.parse(
    readFileSync(new URL('../../resources/js/documentos/memoria_calculo/ubigeo.json', import.meta.url), 'utf8'),
);

function exportar(cover) {
    const store = createMemoriaCalculoStore();
    Object.assign(store.cover, cover);
    const exportData = store.getExportData();
    const structure = buildContentStructure({
        cover: exportData.cover,
        sections: exportData.sections,
        document: JSON.parse(JSON.stringify(DEFAULT_MC_STRUCTURE.document)),
    });
    const { log, warn } = console;
    console.log = () => {};
    console.warn = () => {};
    try {
        new DocumentTransformer(exportData, ubigeo).applyAll(structure);
    } finally {
        console.log = log;
        console.warn = warn;
    }
    const resolve = (t) => String(t ?? '').replace(/{{(.*?)}}/g, (m, k) => {
        const v = k.trim().split('.').reduce((o, p) => o?.[p], exportData);
        return v === undefined ? m : v;
    });
    const lines = [];
    const tablas = [];
    for (const s of structure.document.sections) {
        for (const it of s.content || []) {
            if (it.type === 'heading' || it.type === 'paragraph') lines.push(resolve(it.text));
            else if (it.type === 'list') it.items.forEach((x) => lines.push(resolve(typeof x === 'string' ? x : x.text)));
            else if (it.type === 'table') {
                tablas.push(it);
                (it.rows || []).forEach((r) => lines.push(r.map((c) => resolve(c && typeof c === 'object' ? c.text : c)).join(' | ')));
            }
        }
    }
    return { texto: lines.join('\n'), tablas, cover: exportData.cover, sections: exportData.sections };
}

const CASOS = [
    { nombre: 'Huánuco E.030-2018', cover: { normaE030: '2018' }, zona: 2, S: '1.20', Sa: ['0.1071', '0.1071'] },
    // E.030-2026 (versión por defecto): Z2/S2 sin Vs30 toma S = 1.30, igual que espectro-sismico/core.js
    { nombre: 'Huánuco E.030-2026 (por defecto)', cover: {}, zona: 2, S: '1.30', Sa: ['0.1161', '0.1161'] },
    {
        nombre: 'Arequipa A/S3, pórticos X y muros Y, irregular',
        cover: {
            ubigeo: { department: 'AREQUIPA', province: 'LA UNION', district: 'COTAHUASI' },
            buildingCategory: 'A', soilFactor: 'S3',
            sistemaX: 'CA_PORTICOS', r0X: 8, sistemaY: 'CA_MUROS', r0Y: 6,
            irregularidadAltura: 0.75, irregularidadPlanta: 0.9,
        },
        zona: 3, S: '1.20', Sa: ['0.2917', '0.3889'],
    },
    {
        nombre: 'Loreto B/S0, albañilería X y madera Y, Ip vacío',
        cover: {
            ubigeo: { department: 'LORETO', province: 'MARISCAL RAMON CASTILLA', district: 'PEBAS' },
            buildingCategory: 'B', soilFactor: 'S0',
            sistemaX: 'ALBANILERIA', r0X: 3, sistemaY: 'MADERA', r0Y: 7,
            irregularidadAltura: 0.9, irregularidadPlanta: '',
        },
        zona: 1, S: '0.80', Sa: ['0.0963', '0.0413'],
    },
    {
        nombre: 'Cusco D/S1, R0 inválidos',
        cover: {
            ubigeo: { department: 'CUSCO', province: 'CALCA', district: 'CALCA' },
            buildingCategory: 'D', soilFactor: 'S1',
            sistemaX: 'CA_MDL', r0X: '', sistemaY: 'AC_SMF', r0Y: 0,
        },
        zona: 2, S: '1.00', Sa: null,
    },
];

for (const caso of CASOS) {
    test(`Word coherente y sin marcadores: ${caso.nombre}`, () => {
        const { texto, tablas, sections } = exportar(caso.cover);
        assert.doesNotMatch(texto, /undefined|NaN|Infinity|{{|}}/);

        // 1.3.1 y 2.2 dicen la misma zona; 1.3.2 y 2.2 el mismo S
        assert.match(texto, new RegExp(`zona sísmica ${caso.zona}, correspondiéndole`));
        assert.equal((texto.match(new RegExp(`Zona sísmica: ${caso.zona} \\(`, 'g')) || []).length, 2);
        assert.match(texto, new RegExp(`el factor de suelo correspondiente es ${caso.S.replace('.', '\\.')}`));
        assert.equal((texto.match(new RegExp(`\\(S = ${caso.S.replace('.', '\\.')},`, 'g')) || []).length, 2);

        // 2.2: Sa máximo por dirección (o sin cuantificar en categoría D)
        if (caso.Sa) {
            caso.Sa.forEach((sa) => assert.match(texto, new RegExp(`Sa = ${sa.replace('.', '\\.')} g`)));
        } else {
            assert.doesNotMatch(texto, /ordenada máxima de Sa =/);
            assert.match(texto, /categoría D el factor U queda a criterio/);
        }

        // 1.4 y 3.1.2: el sistema de cada dirección es el de Parámetros Sísmicos
        const p = calcularParametros(exportar(caso.cover).cover, ubigeo);
        const { structuralSystemX, structuralSystemY } = sections.generalidades.structuralDetails;
        assert.equal(structuralSystemX, p.x.sistema.nombre);
        assert.equal(structuralSystemY, p.y.sistema.nombre);
        const tabla7 = tablas.find((t) => String(t.title || '').startsWith('Tabla N° 7'));
        const resaltadas = tabla7.rows.filter((r) => r[0]?.fill).map((r) => String(r[0].text).trim());
        assert.deepEqual(new Set(resaltadas), new Set([p.x.sistema.tabla7, p.y.sistema.tabla7]));

        // 3.1.5 repite el R de la 2.2
        for (const [d, eje] of [[p.x, 'X'], [p.y, 'Y']]) {
            assert.match(texto, new RegExp(`Dirección ${eje} \\(${d.sistema.nombre.replace(/[()]/g, '\\$&')}\\): R = .* = ${d.R.toFixed(2).replace('.', '\\.')}`));
        }
    });
}

test('Ia e Ip mayores que 1 no suben R (lado inseguro)', () => {
    const p = calcularParametros({ irregularidadAltura: 1.5, irregularidadPlanta: '1,2' }, ubigeo);
    assert.equal(p.Ia, 1);
    assert.equal(p.Ip, 1);
    assert.equal(p.x.R, 7);
});

test('categoría o suelo inválidos caen en C y S2, sin romper', () => {
    const p = calcularParametros({ buildingCategory: 'E', soilFactor: 'S5', sistemaX: 'NO_EXISTE' }, undefined);
    assert.equal(p.categoria, 'C');
    assert.equal(p.suelo, 'S2');
    assert.equal(p.zona, 2);
    assert.equal(p.x.sistema.id, 'CA_DUAL');
    assert.equal(p.x.SaMax.toFixed(4), '0.1071');
});

test('E.030-2026: tablas, factor C con rampa y espectro citan la versión; la 2018 no cambia', () => {
    const v26 = exportar({}).texto;
    assert.match(v26, /norma E\.030-2026/);
    assert.match(v26, /T < 0\.2·Tp: {2}C = 1 \+ 7\.5·\(T\/Tp\)/);
    assert.match(v26, /desde T = 0\.2·Tp = 0\.12 s hasta T = Tp = 0\.60 s/);
    assert.match(v26, /mayor valor del intervalo de S/);
    const v18 = exportar({ normaE030: '2018' }).texto;
    assert.match(v18, /norma E\.030-2018/);
    assert.doesNotMatch(v18, /0\.2·Tp|E\.030-2026/);
});

test('categorías A1/A2 ("A" antiguo = A2) y avisos de la Tabla N°10', () => {
    const lima = { department: 'LIMA', province: 'LIMA', district: 'MIRAFLORES' };
    const huanuco = { department: 'HUANUCO', province: 'HUANUCO', district: 'HUANUCO' };
    const p = (cover) => calcularParametros({ normaE030: '2026', ...cover }, ubigeo);
    assert.equal(p({ buildingCategory: 'A', ubigeo: lima }).categoria, 'A2');
    assert.equal(p({ buildingCategory: 'A1', ubigeo: lima }).permitidos.aislamiento, true);
    assert.equal(p({ buildingCategory: 'A1', ubigeo: huanuco, sistemaX: 'CA_PORTICOS' }).x.permitido, false);
    assert.equal(p({ buildingCategory: 'A1', ubigeo: lima }).U, 1.5);
    assert.match(p({ buildingCategory: 'A2', ubigeo: huanuco, irregularidadPlanta: 0.75 }).avisoIrregularidad, /no se permiten irregularidades/);
    assert.match(p({ buildingCategory: 'B', ubigeo: lima, irregularidadAltura: 0.5 }).avisoIrregularidad, /extremas/);
    assert.equal(p({ buildingCategory: 'C', ubigeo: lima, irregularidadAltura: 0.75 }).avisoIrregularidad, null);
    const { texto } = exportar({ buildingCategory: 'A1', ubigeo: huanuco });
    assert.match(texto, /A1 - Edificaciones Esenciales \| Establecimientos de salud/);
});
