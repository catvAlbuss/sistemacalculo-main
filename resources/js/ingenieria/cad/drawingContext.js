// Acceso del agente al dibujo abierto: dibujar primitivas y leer resúmenes
// compactos. Recibe el documento y el módulo de datos para poder probarse en Node.

import {drawPrimitives, ensureLayers, unitsPerMeter} from "./cadExecutor.js";
import {segmentosDesdeEntidades} from "../diseno/estructura.js";
import {aplanarModelo, detectarVistas} from "../lectura/lectorPlano.js";
import {papelesDeCapas as papelesPorForma, traducirCapas} from "../lectura/capasPorForma.js";
import {capasConfirmadas} from "../agente/skills/capas.js";
import {copiarDesdePlantilla} from "./copiarPlantilla.js";
import {polylineToNodes} from "../../etabs/composables/polygonGeometry.js";

const UNIT_NAMES = {0: "sin unidades", 1: "pulgadas", 2: "pies", 4: "milímetros", 5: "centímetros", 6: "metros", 14: "decímetros"};

const entityText = (entity) => entity.contents ?? entity.textString ?? entity.text ?? "";
// Quita códigos de formato de MTEXT (\P, \f...; {...}) para mostrar texto limpio.
const plainText = (value) => String(value).replace(/\\P/g, " ").replace(/\\[A-Za-z][^;\\]*;/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

// onFoundation recibe columnas y zapatas detectadas para Cimentación 2.0.
// loadTemplate(): {db, config} de la plantilla de láminas (fetch en el navegador,
// lectura de disco en las pruebas); sin ella el agente usa la lámina simple.
// getProjectData(): datos del rótulo que el ingeniero llenó en el panel (proyecto, entidad,
// especialista, ubicación, códigos).
// Un punto representativo de una entidad (inserción, inicio, centro o primer vértice).
function puntoDeReferencia(e) {
  const p = e.position ?? e.location ?? e.startPoint ?? e.center ?? (Number.isInteger(e.numberOfVertices) && e.numberOfVertices > 0 ? (e.getPoint3dAt ?? e.getPointAt)?.call(e, 0) : null);
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
  const ext = e.geometricExtents;
  return ext?.min && Number.isFinite(ext.min.x) ? {x: (ext.min.x + ext.max.x) / 2, y: (ext.min.y + ext.max.y) / 2} : null;
}

// Marca del agente en las entidades que dibuja (XData, como las aplicaciones de AutoCAD):
// viaja con el dibujo en DXF/DWG y en la copia de recuperación.
export const APP_AGENTE = "NOVACAD_AGENTE";
export function marcaDe(e) {
  try {
    const rb = e.getXData?.(APP_AGENTE);
    if (!rb) return null;
    const valor = [...rb].find((v) => v.code === 1000);
    return valor ? String(valor.value) : "";
  } catch { return null; }
}
// Lo agregado a mano sobre una lámina (anotaciones: cotas, notas) lleva la marca "<clave>|<id>":
// es de esa lámina (se quita y se revisa con ella) pero se puede quitar sola.
export const deLaLamina = (marca, clave) => marca !== null && (clave === null || marca === clave || marca.startsWith(`${clave}|`));
export function marcarEntidades(database, entidades, clave, dm) {
  if (!entidades.length) return 0;
  const apps = database.tables.appIdTable;
  if (!apps.has(APP_AGENTE)) apps.add(new dm.AcDbRegAppTableRecord(APP_AGENTE));
  for (const e of entidades) {
    e.setXData(new dm.AcDbResultBuffer([{code: dm.AcDbDxfCode.ExtendedDataRegAppName, value: APP_AGENTE}, {code: dm.AcDbDxfCode.ExtendedDataAsciiString, value: clave}]));
  }
  return entidades.length;
}

export function createDrawingContext({getDatabase, dm, edit, afterDraw, onFoundation, loadTemplate, getProjectData, setProjectData, resetProjectData, onErase}) {
  let plantilla = null;
  const entities = () => getDatabase().tables.blockTable.modelSpace.newIterator().toArray();
  return {
    // Resultados de lecturas previas (p. ej. la estructura detectada) entre pedidos.
    memoria: {},
    // Cuántas veces cambió el dibujo: el ejecutor comprueba con esto que un pedido de cambio se dibujó.
    revisionDibujo: 0,
    // Cuántas veces se tocó algo que no dibujó el agente (la arquitectura): agente/efectoDibujo.js.
    revisionUsuario: 0,
    // Gancho: se llama antes de la primera modificación de un pedido (para guardar cómo estaba).
    antesDeCambiar: null,
    tocar(ids = null) {
      try { this.antesDeCambiar?.(); } catch { /* la foto no impide dibujar */ }
      // Lo recién dibujado en esta generación aún no lleva la marca (se pone al cerrarla), pero es del agente.
      const previas = this.memoria.antes?.ids;
      if (ids?.length) { const s = new Set(ids); if (entities().some((e) => s.has(e.objectId) && marcaDe(e) === null && (!previas || previas.has(e.objectId)))) this.revisionUsuario++; }
    },
    draw(primitivas, label, opciones = {}) {
      this.tocar();
      this.revisionDibujo++;
      if (!this.memoria.antes) this.revisionUsuario++; // fuera de una lámina del agente: no lleva su marca
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      const result = drawPrimitives(database, primitivas, {dm, edit, label, ...opciones});
      delete this.memoria.lectura;
      // zoom: caja {x0, y0, x1, y1} en unidades del dibujo para encuadrar lo nuevo.
      afterDraw?.(opciones.zoom ?? null);
      return result;
    },
    summarize() {
      const database = getDatabase();
      const porCapa = new Map(), porTipo = new Map(), bloques = new Map();
      for (const entity of entities()) {
        porCapa.set(entity.layer, (porCapa.get(entity.layer) || 0) + 1);
        // dxfTypeName sobrevive a la minificación del bundle; el nombre de clase no.
        const tipo = entity.dxfTypeName || entity.constructor?.name?.replace(/^AcDb|\d+$/g, "") || "?";
        porTipo.set(tipo, (porTipo.get(tipo) || 0) + 1);
        if (entity.blockName) bloques.set(entity.blockName, (bloques.get(entity.blockName) || 0) + 1);
      }
      const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}:${v}`).join(", ");
      return {
        unidades: UNIT_NAMES[database.insunits] ?? `INSUNITS ${database.insunits}`,
        unidadesPorMetro: unitsPerMeter(database),
        objetos: [...porCapa.values()].reduce((a, b) => a + b, 0),
        capas: `${porCapa.size} con objetos: ${top(porCapa, 15)}`,
        tipos: top(porTipo, 10),
        bloques: top(bloques, 8) || "ninguno",
      };
    },
    // Plano con bloques explotados y sus vistas (grillas de ejes con nombre).
    // Se guarda hasta el próximo dibujo para no recorrer el modelo en cada skill.
    readPlan() {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      if (this.memoria.lectura?.database === database) return this.memoria.lectura;
      const capasApagadas = new Set();
      for (const capa of database.tables.layerTable.newIterator?.().toArray?.() ?? []) {
        if (capa.isOff || capa.isFrozen) capasApagadas.add(capa.name);
      }
      // Las láminas que dibujó el agente (marcadas) no son arquitectura: no forman vistas
      // ni aportan columnas; sí cuentan como ocupadas al ubicar láminas nuevas.
      const todas = entities();
      const propias = todas.filter((e) => marcaDe(e) !== null);
      const arquitectura = propias.length ? todas.filter((e) => marcaDe(e) === null) : todas;
      const cotas = [];
      const {items: leidos, bloques} = aplanarModelo(arquitectura, {capasApagadas, cotas});
      // Capas con nombres de otro despacho: se reconocen por su forma o por lo que confirmó el ingeniero.
      let papelesDeCapas = [];
      try { papelesDeCapas = papelesPorForma(leidos, {confirmados: capasConfirmadas()}); } catch (error) { console.error("capas:", error); }
      const itemsArq = traducirCapas(leidos, papelesDeCapas);
      const items = propias.length ? [...itemsArq, ...aplanarModelo(propias, {capasApagadas}).items] : itemsArq;
      // Textos de capas apagadas o congeladas: solo a pedido (p. ej. los NPT de los niveles
      // superiores que el arquitecto dejó en una capa congelada); no se leen en cada skill.
      let ocultos = null;
      const clave = (it) => `${it.texto}@${Math.round(it.centro?.x ?? 0)},${Math.round(it.centro?.y ?? 0)}`;
      const textosOcultos = () => {
        if (ocultos) return ocultos;
        const visibles = new Set(itemsArq.filter((it) => it.tipo === "texto").map(clave));
        ocultos = capasApagadas.size ? aplanarModelo(arquitectura).items.filter((it) => it.tipo === "texto" && !visibles.has(clave(it))) : [];
        return ocultos;
      };
      this.memoria.lectura = {database, items, itemsArquitectura: itemsArq, bloques, cotas, vistas: detectarVistas(itemsArq), textosOcultos, papelesDeCapas};
      return this.memoria.lectura;
    },
    datosProyecto() {
      let panel = {};
      try { panel = getProjectData?.() ?? {}; } catch { /* sin panel */ }
      return {...panel, ...this.memoria.datosChat};
    },
    // Guarda datos del proyecto dictados en el chat (Hz, Df, zona…) en el panel ▤.
    guardarDatosProyecto(datos) {
      this.memoria.datosChat = {...this.memoria.datosChat, ...datos};
      try { setProjectData?.(datos); } catch { /* el panel no los guardó: valen para esta sesión */ }
      return Boolean(setProjectData);
    },
    // Los datos guardados eran de otro plano (identidadPlano.js): se empieza de cero.
    reiniciarDatosProyecto() {
      for (const k of ["datosChat", "cambiosElementos", "columnetasAgregadas", "columnetasPropuestas", "decisionesSesion", "respuestasFormulario"]) delete this.memoria[k];
      try { resetProjectData?.(); } catch { /* sin panel */ }
    },
    // Lo que dibujó un pedido (láminas, plantilla), para rehacerlo en su lugar sin apilar
    // copias: iniciar antes de dibujar, cerrar después. Cerrar MARCA cada entidad nueva en
    // el propio dibujo (XData NOVACAD_AGENTE = clave), así el agente la reconoce aunque se
    // recargue la página, se reabra el plano recuperado o se guarde y abra otro día.
    iniciarGeneracion(clave) {
      this.memoria.antes = {clave, ids: new Set(entities().map((e) => e.objectId))};
    },
    // Lo dibujado en la generación abierta (aún sin marcar): el control de calidad de la lámina
    // corre antes de cerrarla y con entidadesDelAgente() no veía ningún texto nuevo.
    entidadesNuevas() {
      const antes = this.memoria.antes;
      if (!antes || !getDatabase()) return [];
      return entities().filter((e) => !antes.ids.has(e.objectId));
    },
    cerrarGeneracion(clave) {
      const antes = this.memoria.antes;
      if (antes?.clave !== clave) return 0;
      const database = getDatabase();
      const nuevas = entities().filter((e) => !antes.ids.has(e.objectId));
      const marcar = () => marcarEntidades(database, nuevas, clave, dm);
      if (edit) edit(database, "Agente: marcar láminas", marcar, {entidades: nuevas.length, sinDeshacerSiGrande: true}); else marcar();
      delete this.memoria.antes;
      // Marcadas, ya cuentan como del agente: la foto anterior del dibujo no sirve.
      if (nuevas.length) this.revisionDibujo++;
      return nuevas.length;
    },
    // Quita las entidades marcadas con esa clave (todas las láminas del agente si clave es
    // null). Un solo paso de deshacer; limpia la selección (si el usuario tenía algo de
    // esas láminas seleccionado, "Borrar" ya no falla con "lookupObject not found").
    borrarGeneracion(clave) {
      const database = getDatabase();
      if (!database) return 0;
      const modelSpace = database.tables.blockTable.modelSpace;
      const ids = entities().filter((e) => deLaLamina(marcaDe(e), clave)).map((e) => e.objectId);
      if (!ids.length) return 0;
      this.tocar();
      this.revisionDibujo++;
      const borrar = () => { modelSpace.removeEntity(ids); };
      if (edit) edit(database, "Agente: quitar láminas anteriores", borrar, {entidades: ids.length, sinDeshacerSiGrande: true}); else borrar();
      try { onErase?.(); } catch { /* sin visor */ }
      delete this.memoria.lectura;
      return ids.length;
    },
    // Entidades de las láminas del agente (las marcadas), de una clave o de todas.
    // Entidades que NO dibujó el agente (la arquitectura y lo que el ingeniero agregó al corregir).
    entidadesDelUsuario() {
      if (!getDatabase()) return [];
      return entities().filter((e) => marcaDe(e) === null);
    },
    entidadesDelAgente(clave = null) {
      if (!getDatabase()) return [];
      return entities().filter((e) => deLaLamina(marcaDe(e), clave));
    },
    // Modifica entidades existentes en un paso de deshacer: se abren para escritura en la
    // transacción (así el visor las redibuja y "deshacer" las revierte). fn recibe las abiertas.
    modificar(label, ids, fn) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      let resultado;
      this.tocar(ids);
      const hacer = () => {
        const tr = database.transactionManager?.currentTransaction?.();
        const modelSpace = database.tables.blockTable.modelSpace;
        const abiertas = ids.map((id) => (tr ? tr.getObject(id, dm.AcDbOpenMode.kForWrite) : modelSpace.getIdAt(id))).filter(Boolean);
        resultado = fn(abiertas);
      };
      if (edit) edit(database, label, hacer); else hacer();
      this.revisionDibujo++;
      delete this.memoria.lectura;
      return resultado;
    },
    // Mueve (traslada) entidades existentes en un solo paso de deshacer; el visor las redibuja.
    // movimientos: [{id, dx, dy}] en metros de dibujo. Devuelve cuántas movió. Igual que
    // modificar pero con la traslación hecha aquí (usa la misma matriz que copiarPlantilla).
    moverEntidades(label, movimientos) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      const movs = (movimientos ?? []).filter((m) => m && (m.dx || m.dy));
      if (!movs.length) return 0;
      this.tocar(movs.map((m) => m.id));
      const hacer = () => {
        const tr = database.transactionManager?.currentTransaction?.();
        const modelSpace = database.tables.blockTable.modelSpace;
        for (const {id, dx, dy} of movs) {
          const e = tr ? tr.getObject(id, dm.AcDbOpenMode.kForWrite) : modelSpace.getIdAt(id);
          e?.transformBy?.(dm.AcGeMatrix3d.makeTranslation(dx, dy, 0));
        }
      };
      if (edit) edit(database, label, hacer); else hacer();
      this.revisionDibujo++;
      delete this.memoria.lectura;
      return movs.length;
    },
    // Borra entidades por id en un solo paso de deshacer. Devuelve cuántas borró.
    borrarEntidades(label, ids) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      const presentes = new Set(entities().map((e) => e.objectId)), lista = (ids ?? []).filter((id) => presentes.has(id));
      if (!lista.length) return 0;
      this.tocar(lista);
      const borrar = () => { database.tables.blockTable.modelSpace.removeEntity(lista); };
      if (edit) edit(database, label, borrar, {entidades: lista.length, sinDeshacerSiGrande: true}); else borrar();
      try { onErase?.(); } catch { /* sin visor */ }
      this.revisionDibujo++;
      delete this.memoria.lectura;
      return lista.length;
    },
    // Copia entidades desplazadas (dx, dy en unidades del dibujo), n veces en serie (como COPY
    // con matriz): la copia conserva la marca del agente, así se edita y se quita con su lámina.
    // Un paso de deshacer. Devuelve los ids nuevos.
    copiarEntidades(label, ids, dx, dy, veces = 1) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      const nuevos = [];
      this.tocar(ids);
      const hacer = () => {
        const tr = database.transactionManager?.currentTransaction?.();
        const modelSpace = database.tables.blockTable.modelSpace;
        for (const id of ids ?? []) {
          const e = tr ? tr.getObject(id, dm.AcDbOpenMode.kForRead) : modelSpace.getIdAt(id);
          for (let i = 1; e && i <= veces; i++) {
            const c = e.clone?.();
            if (!c) continue;
            c.transformBy(dm.AcGeMatrix3d.makeTranslation(dx * i, dy * i, 0));
            modelSpace.appendEntity(c);
            nuevos.push(c.objectId);
          }
        }
      };
      if (edit) edit(database, label, hacer, {entidades: (ids?.length ?? 0) * veces, sinDeshacerSiGrande: true}); else hacer();
      this.revisionDibujo++;
      delete this.memoria.lectura;
      return nuevos;
    },
    // Gira (grados, antihorario) o escala (factor) entidades alrededor de un punto del dibujo.
    // Los textos giran y crecen con su dibujo (altura incluida). Un paso de deshacer.
    transformarEntidades(label, ids, {centro, grados = 0, factor = 1}) {
      const c = centro ?? {x: 0, y: 0};
      const ida = dm.AcGeMatrix3d.makeTranslation(-c.x, -c.y, 0), vuelta = dm.AcGeMatrix3d.makeTranslation(c.x, c.y, 0);
      const giro = new dm.AcGeMatrix3d().makeRotationZ((grados * Math.PI) / 180), escala = new dm.AcGeMatrix3d().makeScale(factor, factor, 1);
      return this.modificar(label, ids, (abiertas) => {
        let n = 0;
        for (const e of abiertas) {
          if (!e?.transformBy) continue;
          e.transformBy(ida);
          if (factor !== 1) e.transformBy(escala);
          if (grados) e.transformBy(giro);
          e.transformBy(vuelta);
          n++;
        }
        return n;
      });
    },
    // Cambia la capa (la crea si no existe) y/o el color ACI propio de las entidades (256 = por capa).
    estiloEntidades(label, ids, {capa = null, color = null} = {}) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      const nombre = capa ? (database.tables.layerTable.getAt?.(capa)?.name ?? capa) : null;
      return this.modificar(label, ids, (abiertas) => {
        if (nombre) ensureLayers(database, [nombre], dm);
        let n = 0;
        for (const e of abiertas) {
          if (!e) continue;
          if (nombre) e.layer = nombre;
          if (Number.isInteger(color)) { const k = new dm.AcCmColor(); k.colorIndex = color; e.color = k; }
          n++;
        }
        return n;
      });
    },
    // Claves de las láminas del agente presentes en el dibujo, con su cantidad de entidades.
    generaciones() {
      const cuenta = new Map();
      // Las anotaciones ("<clave>|<id>") cuentan con su lámina.
      for (const e of entities()) { const m = marcaDe(e)?.split("|")[0] ?? null; if (m !== null) cuenta.set(m, (cuenta.get(m) ?? 0) + 1); }
      return Object.fromEntries(cuenta);
    },
    async loadTemplate() {
      if (!loadTemplate) return null;
      plantilla ??= loadTemplate().catch((error) => { plantilla = null; throw error; });
      return plantilla;
    },
    // Copia el espacio modelo de la plantilla al dibujo abierto (un solo paso de deshacer).
    // Con `marco` (coordenadas de la plantilla) copia solo esa lámina: hojas extra de pórticos.
    // `textos`: función texto → texto para los datos del proyecto (parámetros sísmicos).
    // excluir: zonas de la plantilla que no se copian (símbolos de títulos sin plano).
    insertTemplate(origen, desplazamiento, escala = 1, marco = null, textos = null, excluir = []) {
      const database = getDatabase();
      if (!database) throw new Error("No hay un dibujo abierto.");
      let entidades = origen.tables.blockTable.modelSpace.newIterator().toArray();
      if (marco) entidades = entidades.filter((e) => {
        const p = puntoDeReferencia(e);
        return p && p.x >= marco.x && p.x <= marco.x1 && p.y >= marco.y && p.y <= marco.y1;
      });
      if (excluir?.length) entidades = entidades.filter((e) => {
        const p = puntoDeReferencia(e);
        return !p || !excluir.some((z) => p.x >= z.x && p.x <= z.x1 && p.y >= z.y && p.y <= z.y1);
      });
      const copiar = () => copiarDesdePlantilla({origen, destino: database, entidades, desplazamiento, escala, dm, textos});
      const resultado = edit ? edit(database, "Agente: plantilla de láminas de estructuras", copiar, {entidades: entidades.length, sinDeshacerSiGrande: true}) ?? null : copiar();
      delete this.memoria.lectura;
      return resultado;
    },
    structuralSegments(capas) {
      if (!getDatabase()) throw new Error("No hay un dibujo abierto.");
      // Sin lo que dibujó el agente (láminas, marcas de propuesta o verificación): sus columnas
      // están en capas estructurales y, en un plano sin ejes rotulados, se leían como arquitectura
      // al rehacer las láminas (columnas de 700 varillas, la caja de la vista hasta las láminas).
      return segmentosDesdeEntidades(entities().filter((e) => marcaDe(e) === null), capas, polylineToNodes);
    },
    sendToFoundation(payload) {
      if (!onFoundation) return false;
      onFoundation(payload);
      return true;
    },
    findTexts(query, limit) {
      const needle = query.trim().toLowerCase();
      const k = unitsPerMeter(getDatabase());
      const matches = entities().filter((entity) => {
        const value = entityText(entity);
        return value && plainText(value).toLowerCase().includes(needle);
      });
      return {
        total: matches.length,
        items: matches.slice(0, limit).map((entity) => {
          const at = entity.location ?? entity.position ?? {x: 0, y: 0};
          return {texto: plainText(entityText(entity)).slice(0, 40), x: Math.round((at.x / k) * 100) / 100, y: Math.round((at.y / k) * 100) / 100, capa: entity.layer};
        }),
      };
    },
  };
}
