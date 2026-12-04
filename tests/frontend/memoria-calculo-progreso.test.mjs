// Avance de la Memoria de Cálculo (utils/progreso.js): el núcleo que cuenta.
// La parte que recorre el formulario se prueba en el navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resumirProgreso, SECCIONES } from '../../resources/js/documentos/memoria_calculo/utils/progreso.js';

const item = (seccion, lleno, extra = {}) => ({ seccion, lleno, ...extra });

test('100 % solo cuando todo lo que cuenta está lleno (redondea hacia abajo)', () => {
    const items = Array.from({ length: 300 }, (_, i) => item('section-info-general', i > 0));
    const r = resumirProgreso(items);
    assert.equal(r.porcentaje, 99); // 299/300 = 99.67 → 99, nunca 100 con algo pendiente
    assert.equal(r.faltan, 1);
    items[0].lleno = true;
    assert.equal(resumirProgreso(items).porcentaje, 100);
    assert.equal(resumirProgreso(items).faltan, 0);
});

test('por sección, y las secciones sin nada que llenar quedan en null', () => {
    const r = resumirProgreso([
        item('section-ubicacion', true), item('section-ubicacion', false),
        item('section-analisis-sismico', true),
    ]);
    assert.deepEqual(r.secciones['section-ubicacion'], { llenos: 1, total: 2, porcentaje: 50 });
    assert.equal(r.secciones['section-analisis-sismico'].porcentaje, 100);
    assert.equal(r.secciones['section-diseno-estructura'].porcentaje, null);
    assert.deepEqual(Object.keys(r.secciones), SECCIONES.map(([id]) => id));
    assert.equal(r.porcentaje, 66);
});

test('bloque opcional: no cuenta hasta subir una imagen; desde ahí cuenta entero', () => {
    const escalera = {};
    const base = [item('section-diseno-elementos', true)];
    const bloque = [
        item('section-diseno-elementos', true, { opcional: escalera, iniciado: false }), // texto de ejemplo ya escrito
        item('section-diseno-elementos', false, { opcional: escalera }), // imagen vacía
        item('section-diseno-elementos', false, { opcional: escalera }),
    ];
    assert.equal(resumirProgreso([...base, ...bloque]).porcentaje, 100); // sin empezar: no pesa
    bloque[1].lleno = true; // subió una imagen
    const r = resumirProgreso([...base, ...bloque]);
    assert.equal(r.total, 4);
    assert.equal(r.porcentaje, 75);
    bloque[2].lleno = true;
    assert.equal(resumirProgreso([...base, ...bloque]).porcentaje, 100);
});

test('formulario vacío: 0 %; sin nada que contar no divide entre cero', () => {
    assert.equal(resumirProgreso([item('section-info-general', false)]).porcentaje, 0);
    assert.equal(resumirProgreso([]).porcentaje, 0);
});
