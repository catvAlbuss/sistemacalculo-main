// Piezas de la biblioteca del despacho (detalles estándar, cortes de cimiento) que pide el panel.
// Un fallo NO se recuerda: antes una caída de red al primer intento dejaba toda la sesión con láminas
// sin detalles. `falta()` dice qué no se pudo cargar, para avisarlo en el resultado.
const NOMBRES = {estandar: "los detalles típicos (estribos, empalmes, nudos)", corte_cimiento: "los cortes de cimiento del despacho"};

export function crearCargadorDetalles({activo, pedir = (...a) => fetch(...a)}) {
  const cargas = new Map();
  const fallidos = new Set();
  const pedirPiezas = async (tipo) => {
    try {
      const r = await pedir(`/software/etabs/agente/biblioteca/${tipo}`, {headers: {Accept: "application/json"}, credentials: "same-origin"});
      const piezas = r.status === 200 ? (await r.json())?.piezas : null;
      return Array.isArray(piezas) && piezas.length ? piezas : null;
    } catch {
      return null;
    }
  };
  const cargar = (tipo) => {
    if (!activo()) return Promise.resolve(null);
    if (!cargas.has(tipo)) {
      cargas.set(tipo, pedirPiezas(tipo).then((piezas) => {
        if (piezas) fallidos.delete(tipo);
        else { cargas.delete(tipo); fallidos.add(tipo); }
        return piezas;
      }));
    }
    return cargas.get(tipo);
  };
  // Aviso para las láminas; null si se cargó todo o si este usuario no usa la biblioteca.
  const falta = () => (activo() && fallidos.size
    ? `No pude cargar ${[...fallidos].map((t) => NOMBRES[t] ?? t).join(" ni ")}: las láminas salieron sin ellos. Vuelve a generarlas; si se repite, avisa al administrador.`
    : null);
  return {cargar, falta};
}
