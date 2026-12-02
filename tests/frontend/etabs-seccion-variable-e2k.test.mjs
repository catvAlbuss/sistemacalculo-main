// Vigas de sección variable de ETABS (SHAPE "Nonprismatic"): antes quedaban sin propiedades y el motor
// las analizaba con una sección por defecto (A = 0.01, I = 1e-4), mucho más blanda que la real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {modeloE2k} from '../../resources/js/ingenieria/analisis/modeloE2k.js';
import {leerE2k} from '../../scripts/agente/lectorE2k.mjs';

const col = (x, y) => ({nodo: {x, y}, x, y, b: 0.3, h: 0.3, tipo: 'C1'});
const eje = (nombre, p, q) => ({nombre, p: {x: p[0], y: p[1]}, q: {x: q[0], y: q[1]}});
const base = modeloE2k({estructura: {escala: 1, columnas: [col(0, 0), col(5, 0), col(0, 4), col(5, 4)], ejesNombrados: [eje('1', [-1, 0], [6, 0]), eje('2', [-1, 4], [6, 4]), eje('A', [0, -1], [0, 5]), eje('B', [5, -1], [5, 5])]},
  modelo: {niveles: 1, techo: 3, vigas: [{eje: '1', b: 0.25, h: 0.4}]}, datos: {}, nombre: 'x'}).texto;

test('una viga variable entra con el ancho y el peralte promedio de sus tramos', async () => {
  const lineas = base.split(/\r?\n/), i = lineas.findIndex((l) => /^\s*FRAMESECTION\s+"V-25X40"/.test(l));
  assert.ok(i > 0, 'el modelo de prueba tiene la viga V-25X40');
  lineas.splice(i + 1, 0,
    '  FRAMESECTION  "V-25X60"  MATERIAL "FC210"  SHAPE "Concrete Rectangular"  D 0.6 B 0.25',
    '  FRAMESECTION  "Viga Variable"  SHAPE "Nonprismatic"',
    '  FRAMESECTION  "Sin Tramos"  SHAPE "Nonprismatic"',
    '  NONPRISMATICSECTION "Viga Variable"  STARTSEC "V-25X40"  ENDSEC "V-25X60"  VLENGTH  1000 VARI3 "PARABOLIC"  VARI2 "LINEAR"');
  const texto = lineas.join('\r\n').replace(/(LINEASSIGN\s+"B1"\s+"[^"]+"\s+SECTION\s+")[^"]+/, '$1Viga Variable');
  const m = await leerE2k(texto), de = (n) => m.definitions.frameSections.find((s) => s.name === n);
  const v = de('Viga Variable');
  assert.equal(v.type, 'rect'); assert.equal(Math.round(v.b), 25); assert.equal(Math.round(v.h), 50);
  assert.ok(Math.abs(v.A - 0.125) < 1e-9 && Math.abs(v.Iz - 0.25 * 0.5 ** 3 / 12) < 1e-9);
  assert.ok(v.Iz > de('V-25X40').Iz && v.Iz < de('V-25X60').Iz);
  // La barra que la usa viaja con esa sección, no con una vacía.
  const barra = (m.model.frames ?? m.model.beams).find((f) => f.sectionName === 'Viga Variable');
  assert.ok(barra && barra.section.A > 0.1);
  // Sin sus tramos no se inventa: queda sin propiedades, como antes, para que el aviso la nombre.
  assert.equal(de('Sin Tramos').A, 0);
});
