// Los rótulos a 90° (vigas y canaletas a lo largo de un eje vertical) también se miden: antes la revisión
// no los veía y reportaba «0 encimados» con textos girados uno sobre otro.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cajaTexto, seEncima} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {cajaTexto as cajaPrimitiva, separarTextos} from '../../resources/js/ingenieria/laminas/separarTextos.js';
import {L, text} from '../../resources/js/ingenieria/cad/primitives.js';

const mtext = (contenido, x, y, giro = 0, h = 0.2) => ({dxfTypeName: 'MTEXT', contents: contenido, height: h, location: {x, y}, attachmentPoint: 5, rotation: giro});

test('un texto a 90° ocupa lo mismo que derecho, girado sobre su punto', () => {
  const derecho = cajaTexto(mtext('CANALETA', 10, 5)), girado = cajaTexto(mtext('CANALETA', 10, 5, Math.PI / 2)), alReves = cajaTexto(mtext('CANALETA', 10, 5, -Math.PI / 2));
  const ancho = derecho.x1 - derecho.x0, alto = derecho.y1 - derecho.y0;
  assert.ok(Math.abs((girado.y1 - girado.y0) - ancho) < 1e-9, 'su largo queda en vertical');
  assert.ok(Math.abs((girado.x1 - girado.x0) - (alto + 0.5 * 0.2)) < 1e-9, 'con aire a los lados para lo que sobresale de la letra');
  assert.ok(Math.abs((girado.x0 + girado.x1) / 2 - 10) < 1e-9 && Math.abs((girado.y0 + girado.y1) / 2 - 5) < 1e-9);
  assert.deepEqual([alReves.x0, alReves.x1, alReves.y0, alReves.y1].map((v) => Math.round(v * 1e6)), [girado.x0, girado.x1, girado.y0, girado.y1].map((v) => Math.round(v * 1e6)));
  // Inclinado: no se mide (su caja alineada a los ejes daría encimados falsos).
  assert.equal(cajaTexto(mtext('V(0.25x0.40)', 10, 5, -0.35)), null);
});

test('dos rótulos verticales pegados cuentan como encimados; separados, no', () => {
  const a = cajaTexto(mtext('CANALETA', 10, 5, Math.PI / 2)), b = cajaTexto(mtext('V(0.25x0.40)', 10.1, 5, Math.PI / 2)), c = cajaTexto(mtext('V(0.25x0.40)', 10.6, 5, Math.PI / 2));
  assert.equal(seEncima(a, b), true); assert.equal(seEncima(a, c), false);
  // Y un vertical contra uno horizontal que lo cruza.
  assert.equal(seEncima(a, cajaTexto(mtext('C2', 10, 5.2))), true);
});

test('al separar, un rótulo girado deja aire a sus lados', () => {
  const prims = [text(L.LETRAS, [0, 0], 'CANALETA', 0.124, 90), text(L.VIGAS, [0.14, 0], 'V(0.25x0.40)', 0.1, 90)];
  const antes = prims[1].at[0];
  assert.equal(separarTextos(prims).movidos, 1);
  const [k, v] = prims.map(cajaPrimitiva);
  assert.ok(prims[1].at[0] !== antes || prims[1].at[1] !== 0);
  assert.ok(v.x0 >= k.x1 || v.x1 <= k.x0 || v.y0 >= k.y1 || v.y1 <= k.y0, 'ya no se pisan');
});
