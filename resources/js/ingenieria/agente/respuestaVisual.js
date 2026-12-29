// La respuesta del agente en bloques para leerla de un vistazo: qué no cumple, qué es supuesto, qué está
// calculado, listas y el análisis. Puro: recibe el texto y devuelve datos; el panel los dibuja (como texto,
// nunca como HTML).
//
// Bloque: {tipo: "mal"|"aviso"|"ok"|"titulo"|"lista"|"texto", texto?, items?: [{etiqueta?, texto}]}

const TIPO_DE_MARCA = {"✗": "mal", "⚠": "mal", "◐": "aviso", "✓": "ok"};

// Parte por «; » sin romper lo que va entre paréntesis.
export function partirLista(texto) {
  const partes = [];
  let nivel = 0, actual = "";
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "(") nivel++;
    else if (c === ")") nivel = Math.max(0, nivel - 1);
    if (c === ";" && nivel === 0 && texto[i + 1] === " ") { partes.push(actual); actual = ""; i++; } else actual += c;
  }
  partes.push(actual);
  return partes.map((p) => p.trim().replace(/\.$/, "")).filter(Boolean);
}

const conEtiqueta = (t) => {
  const m = /^\[([^\]]{1,30})\]\s*(.+)$/.exec(t);
  return m ? {etiqueta: m[1], texto: m[2]} : {texto: t};
};

export function bloquesDeRespuesta(respuesta) {
  const bloques = [];
  for (const cruda of String(respuesta ?? "").split("\n")) {
    const linea = cruda.trim();
    if (!linea) continue;
    const estado = /^Estado de uso:\s*(.+)$/.exec(linea);
    if (estado) { bloques.push({tipo: /NO USAR/.test(estado[1]) ? "mal" : /BORRADOR/.test(estado[1]) ? "aviso" : "ok", texto: estado[1].replace(/\.$/, "")}); continue; }
    const tipo = TIPO_DE_MARCA[linea[0]];
    if (tipo) {
      const resto = linea.slice(1).trim(), m = /^([^:()]{3,40}):\s+(.+)$/.exec(resto);
      const items = m ? partirLista(m[2]) : [];
      bloques.push(items.length > 1 ? {tipo, texto: m[1], items: items.map(conEtiqueta)} : {tipo, texto: resto});
      continue;
    }
    const vineta = /^[·•\-–]\s+(.+)$/.exec(linea);
    if (vineta) {
      const previo = bloques.at(-1);
      if (previo?.tipo === "lista") previo.items.push(conEtiqueta(vineta[1])); else bloques.push({tipo: "lista", items: [conEtiqueta(vineta[1])]});
      continue;
    }
    const analisis = /^Análisis:\s*(.*)$/.exec(linea);
    if (analisis) { bloques.push({tipo: "titulo", texto: "Análisis"}); if (analisis[1]) bloques.push({tipo: "texto", texto: analisis[1]}); continue; }
    bloques.push({tipo: "texto", texto: linea});
  }
  return bloques;
}

// Con la tarjeta de «qué cambió» a la vista, la respuesta se acorta: lo primero, lo que no cumple y el análisis
// quedan; el resto va a «Ver detalle».
export function repartirBloques(bloques) {
  const analisis = bloques.findIndex((b) => b.tipo === "titulo" && b.texto === "Análisis");
  const visibles = [], detalle = [];
  bloques.forEach((b, i) => ((i === 0 || b.tipo === "mal" || (analisis >= 0 && i >= analisis)) ? visibles : detalle).push(b));
  return detalle.length > 1 ? {visibles, detalle} : {visibles: bloques, detalle: []};
}
