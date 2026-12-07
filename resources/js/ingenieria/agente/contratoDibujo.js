import {datosTecnicos} from '../criterios/datosProyecto.js';

const normalizar = (texto) => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Capacidades que no existen en el generador: cambiar de modelo no las añade. El despiece de vigas
// (bastones, ganchos y traslapes) ya se dibuja en los pórticos; falta la planilla de acero.
export function limitacionDelPedido(texto, history = [], memoria = {}) {
  const despiece = /\b(planillas? de (?:acero|fierro|barras?)|cuadros? de (?:doblado|despiece))\b/;
  const actual = normalizar(texto);
  const seguimiento = /^(si\b|adelante\b|hazlo\b|rehazlo\b|necesito (eso|ello)\b)/.test(actual);
  const ultimo = history.findLast((m) => m.role === 'user');
  const anterior = memoria.pedidoNoImplementado || (despiece.test(normalizar(ultimo?.content)) ? ultimo.content : null);
  if (!despiece.test(actual) && !(seguimiento && anterior)) {
    delete memoria.pedidoNoImplementado;
    return null;
  }
  memoria.pedidoNoImplementado = despiece.test(actual) ? texto : anterior;
  return 'El despiece de cada viga (bastones con su largo desde la cara, ganchos y traslapes según la E.060) ya va dibujado en los pórticos, pero el generador no implementa todavía la planilla de acero (cuadro con la forma, el número y la longitud de cada barra). No modifiqué ni borré las láminas; regenerar o cambiar de modelo no la añade.';
}

export function datosTecnicosFaltantes(datos) {
  const t = datosTecnicos(datos);
  return ['hz', 'df', 'zona', 'suelo', 'categoria'].filter((k) => t[k] === null);
}

export function firmaDeGeneracion(entradas) {
  const ordenar = (v) => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v;
  return JSON.stringify(ordenar(entradas));
}
