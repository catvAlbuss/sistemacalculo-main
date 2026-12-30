// Peralte de vigas aprendido de las plantas del ingeniero (vinchos e ilo): una sección principal
// por planta con la mayor luz entre ejes que carga losa, la secundaria para lo demás y un
// incremento por pisos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {peralteCaseta, seccionVigaDespacho} from '../../resources/js/ingenieria/diseno/estructura.js';

const h = (o) => seccionVigaDespacho(o).h;

test('principal: max(secundaria + Δ pisos, L/12 a 0.05) como el ingeniero', () => {
  assert.equal(h({luzMayor: 7.43, principal: true, pisos: 3, secundaria: 0.4}), 0.6);   // vinchos 1: V(30x60)
  assert.equal(h({luzMayor: 10.49, principal: true, pisos: 2, secundaria: 0.5}), 0.85); // ilo 4: 0.85
  assert.equal(h({luzMayor: 7.9, principal: true, pisos: 2, secundaria: 0.5}), 0.65);
  assert.equal(h({luzMayor: 4.49, principal: true, pisos: 1, secundaria: 0.4}), 0.4);   // 1 piso, luz corta
  assert.equal(h({luzMayor: 4.49, principal: true, pisos: 2, secundaria: 0.4}), 0.5);   // +0.10 por 2 pisos
});

test('las que no cargan o no son principales van con la secundaria; ancho 0.30 por defecto', () => {
  assert.equal(h({luzMayor: 10.49, principal: false, pisos: 2, secundaria: 0.5}), 0.5);
  assert.equal(seccionVigaDespacho({luzMayor: 6, principal: true}).b, 0.3);
});

test('caseta de un nivel: el peralte sale de la luz y de la columna (ILO 9 y 10, VINCHOS 14)', () => {
  assert.equal(peralteCaseta({pisos: 1, luces: [3.75, 1.75], secundaria: 0.5, ladoColumna: 0.25}), 0.25); // ILO 9
  assert.equal(peralteCaseta({pisos: 1, luces: [3.05, 2.25], secundaria: 0.5, ladoColumna: 0.25}), 0.25); // ILO 10
  assert.equal(peralteCaseta({pisos: 1, luces: [3.6, 3], secundaria: 0.4, ladoColumna: 0.51}), 0.4);      // VINCHOS 14
  assert.equal(peralteCaseta({pisos: 2, luces: [3], ladoColumna: 0.25}), null);
  assert.equal(peralteCaseta({pisos: 1, luces: [6, 3], ladoColumna: 0.25}), null);
});
