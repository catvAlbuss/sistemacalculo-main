// Exportar a Excel las tablas de un diálogo de resultados (diseño de vigas): lo que se ve es lo que sale.
import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {readFileSync} from 'node:fs';
import {tablaDelDom, nombreDeHoja, libroDeTablas} from '../../resources/js/cad/engine/tablasExcel.js';

// DOM mínimo: lo que usa tablaDelDom (tagName, children, atributos, texto, select/input).
const celda = (tag, texto, {colspan, rowspan, select, input} = {}) => ({tagName: tag, textContent: texto,
  getAttribute: (a) => (a === 'colspan' ? colspan ?? null : a === 'rowspan' ? rowspan ?? null : null),
  querySelector: (s) => (s === 'select' && select ? {selectedIndex: 1, options: [{textContent: 'Ø 0"'}, {textContent: select}], value: '3.98'} : s === 'input' && input !== undefined ? {value: input} : null)});
const tabla = (...filas) => ({querySelectorAll: () => filas.map((children) => ({children}))});

test('la tabla sale como se ve: celdas combinadas, números como números y el acero elegido', () => {
  const t = tablaDelDom(tabla(
    [celda('TH', 'Descripción', {rowspan: 2}), celda('TH', 'TRAMO 1', {colspan: 3})],
    [celda('TH', 'Inicio'), celda('TH', 'Medio'), celda('TH', 'Final')],
    [celda('TD', 'Momento último'), celda('TD', '12.50'), celda('TD', '-3,75'), celda('TD', '—')],
    [celda('TD', 'Acero colocado'), celda('TD', '', {select: '2Ø5/8"'}), celda('TD', '', {input: '4'}), celda('TD', ' OK \n ')]));
  assert.deepEqual(t.filas.map((r) => [...r]), [
    ['Descripción', 'TRAMO 1', null, null],
    [null, 'Inicio', 'Medio', 'Final'],
    ['Momento último', 12.5, -3.75, '—'],
    ['Acero colocado', '2Ø5/8"', 4, 'OK']]);
  assert.deepEqual(t.combinadas, [{f: 0, c: 0, f1: 1, c1: 0}, {f: 0, c: 1, f1: 0, c1: 3}]);
  assert.ok(t.filas[0].encabezados.has(0) && t.filas[1].encabezados.has(3) && !t.filas[2].encabezados.size);
});

test('los nombres de hoja son válidos para Excel y no se repiten', () => {
  const usados = new Set();
  const uno = nombreDeHoja('1.- Diseño por flexión: M(-) [negativo]', usados), dos = nombreDeHoja('1.- Diseño por flexión: M(-) [negativo]', usados);
  assert.equal(uno, '1.- Diseño por flexión M(-) neg'); assert.equal(uno.length, 31);
  assert.ok(dos.endsWith(' 2') && dos.length <= 31 && dos !== uno);
  assert.ok(![uno, dos].some((n) => [...'[]:*?/\\'].some((c) => n.includes(c))));
  assert.equal(nombreDeHoja('', usados), 'Tabla');
});

test('el libro se abre en Excel con una hoja por tabla y sus valores', async () => {
  const hoja = tablaDelDom(tabla([celda('TH', 'Descripción'), celda('TH', 'TRAMO 1', {colspan: 2})], [celda('TD', 'Mu'), celda('TD', '12.5'), celda('TD', '8')]));
  const datos = await libroDeTablas([{titulo: '0.- Datos de entrada', ...hoja}, {titulo: 'Vacía', filas: []}, {titulo: '2.- Cortante', ...hoja}], {ExcelJS});
  const libro = new ExcelJS.Workbook(); await libro.xlsx.load(datos);
  assert.deepEqual(libro.worksheets.map((w) => w.name), ['0.- Datos de entrada', '2.- Cortante']);
  const w = libro.worksheets[0];
  assert.equal(w.getCell('A1').value, '0.- Datos de entrada');
  assert.deepEqual([w.getCell('A4').value, w.getCell('B4').value, w.getCell('C4').value], ['Mu', 12.5, 8]);
  assert.equal(w.getCell('C3').master.address, 'B3'); // TRAMO 1 combinado sobre sus dos columnas
});

test('el diálogo de diseño de vigas tiene el botón y solo se activa con resultados', () => {
  const vista = readFileSync(new URL('../../resources/views/components/cad/modals/viga-design-modal.blade.php', import.meta.url), 'utf8');
  assert.match(vista, /@click="exportar\(\)"\s+:disabled="exportando \|\| !tieneResultados\(\)"/);
  assert.match(vista, /rcBeamDesignExportar\?\.\(this\.\$root\)/);
});
