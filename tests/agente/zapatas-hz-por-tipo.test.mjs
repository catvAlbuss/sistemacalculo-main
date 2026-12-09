// «Las zapatas no siempre son máximas» (ingeniero del cliente, 09/12): solo la zapata que no cumple sube su
// Hz; las demás se quedan con el de partida (en sus planos cada zapata lleva su H).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('el Hz sube por zapata, no para todas (código y especificaciones)', async () => {
  const src = readFileSync('resources/js/ingenieria/planos/cimentacionPlano.js', 'utf8');
  assert.match(src, /Subí Hz solo en las zapatas que lo necesitan/);
  assert.doesNotMatch(src, /para que todas las zapatas cumplan/);
  const {notasTecnicas} = await import('../../resources/js/ingenieria/laminas/formatoDespacho.js');
  const textos = (o) => notasTecnicas(o).primitivas.map((p) => p.text ?? p.texto ?? p.value).join('\n');
  assert.match(textos({cimentacion: 'zapatas', hz: null}), /peralte Hz según el cuadro de zapatas/);
  assert.match(textos({cimentacion: 'zapatas', hz: 0.6}), /peralte Hz=0\.60 m/);
});
