// Lo que la IA recibe de una herramienta. Un resultado se reenvía en cada ronda siguiente del pedido:
// aquí se quita SOLO lo repetido o lo que ya cumple; nunca un pendiente, un aviso ni un error. El panel
// y el resto del código siguen usando el resultado completo.
export function resultadoParaIA(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return r;
  const out = {...r};
  // El permiso para emitir solo lo usa el botón: la IA no declara por el ingeniero (skills/emision.js).
  if (r.opciones?.some?.((o) => o.args?.declaro)) out.opciones = r.opciones.map(({texto}) => ({texto}));
  // ver_metrado: la misma tabla venía en partidas y dentro del mensaje.
  if (typeof r.partidas === "string" && typeof r.mensaje === "string" && r.partidas && r.mensaje.includes(r.partidas)) delete out.partidas;
  // Revisión con la norma: solo los puntos incompletos, con lo que les falta.
  if (Array.isArray(r.revisionNorma?.puntos)) {
    const {puntos, ...resto} = r.revisionNorma;
    const pendientes = puntos.filter((p) => !(p.valor === 1 && !p.falta));
    out.revisionNorma = {...resto, completos: puntos.length - pendientes.length, puntos: pendientes};
  }
  // Estado de uso: el resumen ya lo trae redactado (lo que no cumple, los supuestos y lo calculado).
  if (r.estadoDeUso?.partes && typeof r.resumen === "string" && r.resumen.startsWith("Estado de uso:")) {
    const {partes, ...resto} = r.estadoDeUso;
    out.estadoDeUso = resto;
  }
  // Coherencia: cuántos se comprobaron y cuáles faltan en el dibujo.
  if (Array.isArray(r.coherencia?.verificados)) out.coherencia = {...r.coherencia, verificados: r.coherencia.verificados.length};
  return out;
}
