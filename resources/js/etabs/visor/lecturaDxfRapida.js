// Reabrir un DXF exportado o la copia de recuperación de un plano grande tardaba más de un minuto: al
// enlazar los diccionarios, la librería (@mlightcad/data-model 1.7.6) recorre TODOS los objetos ya guardados
// por cada entrada, para no repetirlos (44 888 registros: miles de millones de comparaciones). Aquí se apartan
// antes las entradas cuyo objeto ya está guardado, que son justo las que ella descarta: el resultado es el mismo.
const DICCIONARIOS = {ACAD_LAYOUT: "layout", ACAD_GROUP: "group", ACAD_SORTENTS: "sortentsTable", ACAD_MLEADERSTYLE: "mleaderStyle",
  ACAD_MLINESTYLE: "mlineStyle", ACAD_SCALELIST: "scale", ISM_RASTER_IMAGE_DICT: "imageDefinition", MLIGHT_XRECORD: "xrecord"};
const handle = (h) => (h ? String(h).trim().toUpperCase() : "");

export function instalarLecturaDxfRapida(AcDbDxfObjectsReader) {
  const p = AcDbDxfObjectsReader?.prototype, original = p?.finishNamedObjectDictionaries;
  if (typeof original !== "function" || original.novacadRapida) return;
  const enlazar = function (...args) {
    const apartados = [];
    try {
      const dics = this._dictionaries, objetos = this._db?.objects;
      const raiz = dics && [...dics.values()].find((d) => !d.ownerObjectId || d.ownerObjectId === "0");
      for (const [clave, h] of Object.entries(raiz?.entries ?? {})) {
        const guardado = objetos?.[DICCIONARIOS[clave.toUpperCase()]], hijo = dics.get(handle(h));
        if (!guardado?.entries || !hijo?.entries) continue;
        const ya = new Set();
        for (const [, o] of guardado.entries()) ya.add(handle(o.objectId));
        apartados.push([hijo, hijo.entries]);
        hijo.entries = Object.fromEntries(Object.entries(hijo.entries).filter(([, v]) => !ya.has(handle(v))));
      }
      return original.apply(this, args);
    } finally {
      for (const [hijo, entradas] of apartados) hijo.entries = entradas;
    }
  };
  enlazar.novacadRapida = true;
  p.finishNamedObjectDictionaries = enlazar;
}
