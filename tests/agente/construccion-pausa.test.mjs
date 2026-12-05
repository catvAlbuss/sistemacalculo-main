// Observación del cliente (05/12/2026): con el paso a paso en «¿Cimentación con malla completa o solo
// bastones?», el cliente escribió «para los plano de losas aligeradas» y el agente le volvió a hacer la
// misma pregunta. Ahora el pedido nuevo se atiende y el paso a paso queda en pausa.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pausarConstruccionSiCambiaDeTema} from '../../resources/js/ingenieria/agente/agentRunner.js';

const pendiente = () => ({construccion: {etapa: 1, hechas: [], pendiente: {clave: 'mallaCimentacion', pregunta: '¿Cimentación con malla completa o solo bastones?',
  opciones: [{texto: 'Solo bastones y llamada (más limpio)', valor: false}, {texto: 'Malla completa', valor: true}]}}});

test('otro pedido pausa el paso a paso y lo dice', () => {
  const m = pendiente();
  const aviso = pausarConstruccionSiCambiaDeTema('para los plano de losas aligeradas', null, m);
  assert.match(aviso, /Dejé en pausa el paso a paso \(pregunta: «¿Cimentación con malla completa o solo bastones\?»\)/);
  assert.equal(m.construccion, undefined, 'ya no bloquea al agente');
  assert.equal(m.construccionPausada.pendiente.clave, 'mallaCimentacion', 'se puede retomar');
});

test('las respuestas a la pregunta no la pausan', () => {
  for (const t of ['solo bastones', 'malla completa por favor en todo', 'sí', 'el recomendado', 'la segunda', 'sigue con el paso a paso']) {
    const m = pendiente();
    assert.equal(pausarConstruccionSiCambiaDeTema(t, null, m), null, t);
    assert.ok(m.construccion.pendiente, t);
  }
  const m = pendiente();
  assert.equal(pausarConstruccionSiCambiaDeTema('cambia los muros a 13 cm', {herramienta: 'construir_estructura'}, m), null, 'un botón de la pregunta');
  assert.equal(pausarConstruccionSiCambiaDeTema('cualquier cosa larga sobre otra lámina', null, {}), null, 'sin paso a paso no hace nada');
});
