// Mide cuántos pedidos del chat se entienden sin IA (prueba ciega) y cuáles salen mal.
//   node --loader ./tests/alias-loader.mjs scripts/agente/medir-intencion.mjs   (o como corren las pruebas)
import {readFileSync} from 'node:fs';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {cambioDelTexto} from '../../resources/js/ingenieria/agente/cambiosElementos.js';
for (const f of ['frases-prueba.json', 'frases-prueba-2.json']) {
  const {frases} = JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
  const c = {bien: 0, ia_debida: 0, ia_de_mas: 0, mal: 0}, detalle = [];
  for (const [t, e] of frases) {
    const d = cambioDelTexto(t) ? {tool: 'cambiar_elemento'} : rutaDirecta(t);
    const r = d?.tool ?? (d?.respuesta ? (/▤/.test(d.respuesta) ? 'datos_proyecto' : 'charla') : null);
    if (r === e) c[e === null ? 'ia_debida' : 'bien']++;
    else if (r === null) { c.ia_de_mas++; detalle.push(`  a la IA: ${t} (${e})`); }
    else { c.mal++; detalle.push(`  MAL: ${t}: ${e} → ${r}`); }
  }
  console.log(f, frases.length, JSON.stringify(c)); console.log(detalle.join('\n'));
}
