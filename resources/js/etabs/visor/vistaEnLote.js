// Ediciones grandes del agente sin tumbar la pestaña («Out of Memory»).
//
// El visor quita del dibujo cada entidad borrada por separado, y en cada una recompacta el lote
// completo y apila un rango de actualización por geometría movida, que solo se libera al pintar.
// Al rehacer las láminas (~20 000 entidades borradas y otras tantas dibujadas en una sola
// operación) eso crece como N² y Chrome se queda sin memoria al segundo cambio.
//
// Aquí la vista se suspende mientras dura la edición (context.suspend(), API del visor), se anotan
// los eventos del dibujo y al final se sincroniza una sola vez: pocos cambios se repiten tal cual;
// muchos se resuelven con view.clear() + database.regen(), que vuelve a cargar el dibujo en lotes
// (lo mismo que hace el visor al cambiar el grosor de línea).

export const CAMBIOS_PARA_REGENERAR = 500;

const comoLista = (x) => (Array.isArray(x) ? x : [x]);

export function crearVistaEnLote({getManager, limite = CAMBIOS_PARA_REGENERAR, programar = (fn) => setTimeout(fn, 0)}) {
  let lote = null;
  let cola = Promise.resolve();
  // Contextos que suspendimos nosotros (los demás inactivos son documentos que no están en pantalla), y
  // si hay una regeneración en curso: un lote que empieza durante ella regenera todo al final.
  const suspendidos = new WeakSet();
  let regenerando = false;

  const empezar = (db) => {
    const contexto = getManager()?.context;
    if (!contexto?.suspend || contexto.doc?.database !== db || !db?.events) return null;
    // Inactivo y no por nosotros: ese dibujo no se ve; se edita sin tocar la vista.
    if (!contexto.isActive && !suspendidos.has(contexto)) return null;
    const eventos = [];
    const escuchar = [
      ["entityAppended", (e) => eventos.push(["alta", e])],
      ["entityErased", (e) => eventos.push(["baja", e])],
      ["entityModified", (e) => eventos.push(["cambio", e])],
      ["layerAppended", (e) => eventos.push(["capa", e])],
      ["layerModified", (e) => eventos.push(["capaCambio", e])],
    ].filter(([nombre]) => db.events[nombre]?.addEventListener);
    for (const [nombre, fn] of escuchar) db.events[nombre].addEventListener(fn);
    contexto.suspend();
    suspendidos.add(contexto);
    return {db, contexto, eventos, alFinal: [], trasRegen: regenerando, soltar: () => { for (const [nombre, fn] of escuchar) db.events[nombre].removeEventListener(fn); }};
  };

  const cuantas = (eventos) => eventos.reduce((n, [tipo, e]) => n + (tipo === "alta" || tipo === "baja" ? comoLista(e.entity).length : 1), 0);

  const repetir = (view, eventos) => {
    const enVista = (id) => (view.isEntityConvertScheduled?.(id) ?? view.hasEntity(id));
    for (const [tipo, e] of eventos) {
      if (tipo === "capa") view.addLayer?.(e.layer);
      else if (tipo === "capaCambio") view.updateLayer?.(e.layer, e.changes);
      else if (tipo === "cambio") view.updateEntity?.(e.entity);
      else if (tipo === "alta") {
        const nuevas = comoLista(e.entity).filter((x) => !enVista(x.objectId));
        if (nuevas.length) view.addEntity(nuevas.length === 1 ? nuevas[0] : nuevas);
      } else if (tipo === "baja") {
        const fuera = comoLista(e.entity).filter((x) => view.hasEntity(x.objectId));
        if (fuera.length) view.removeEntity(fuera.length === 1 ? fuera[0] : fuera);
      }
    }
  };

  const sincronizar = () => {
    const actual = lote;
    lote = null;
    if (!actual) return cola;
    cola = cola.then(async () => {
      // Se escucha hasta este momento: lo que pasó mientras esperaba su turno (p. ej. los trozos de una
      // regeneración anterior con la vista suspendida) también se repite. Antes se soltaba al programar
      // y esos trozos se perdían: la vista quedaba sin la arquitectura ni las láminas.
      actual.soltar();
      // Si mientras tanto se cambió de documento, el visor reactiva y redibuja el suyo.
      if (getManager()?.context !== actual.contexto) return;
      // Con otra tanda ya en curso, la vista sigue suspendida: esa tanda la reactiva al terminar.
      if (!lote) { actual.contexto.resume(); suspendidos.delete(actual.contexto); }
      const view = actual.contexto.view;
      // Capas nuevas primero: las entidades que se regeneran o se añaden las necesitan.
      if (!actual.trasRegen && cuantas(actual.eventos) < limite) { repetir(view, actual.eventos); return; }
      repetir(view, actual.eventos.filter(([tipo]) => tipo === "capa" || tipo === "capaCambio"));
      view.clear();
      regenerando = true;
      try { await actual.db.regen(); } finally { regenerando = false; }
    }).catch(() => { /* el dibujo sigue en la base; el siguiente regen lo muestra */ })
      .then(() => { for (const fn of actual.alFinal) { try { fn(); } catch { /* encuadre opcional */ } } });
    return cola;
  };

  return {
    /** Corre fn() con la vista suspendida; la vista se pone al día una vez, al terminar la tanda. */
    editar(db, fn) {
      if (!lote) {
        lote = empezar(db);
        if (lote) programar(sincronizar);
      }
      return fn();
    },
    sincronizar,
    /** Corre fn cuando la vista muestre lo editado (al instante si no hay nada pendiente). */
    alTerminar(fn) {
      if (lote) lote.alFinal.push(fn); else fn();
    },
    /** Promesa que se cumple cuando la vista quedó al día. */
    listo: () => (lote ? sincronizar() : cola),
  };
}
