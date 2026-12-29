import {bloquesDeColumnas} from "./bloques.js";
import {quitarTarrajeo} from "./tarrajeo.js";
import {cercanos, centroDe, puntosDeLinea, puntosDeTrazo, puntosPQ} from "./indicePuntos.js";
// Lector "global" de planos de arquitectura: explota bloques anidados, encuentra
// los ejes con su nombre (burbujas 8, 10, Y´, Z´… incluso inclinados), separa las
// vistas del archivo (cada planta con su grilla) y reconoce columnas como los
// contornos cerrados que caen en las intersecciones de ejes, sin depender del
// nombre de la capa. Todo en unidades del dibujo; el escalado lo hace quien llama.

// Capas que nunca son columna aunque tengan contornos chicos en un eje.
export const CAPAS_NO_COLUMNA = /mobil|equip|mueble|puerta|ventana|vano|texto|text|cota|acot|dim|aparato|sanit|indicador|area|piso|achur|hatch|textur|eje|axis|corte|elevaci|proyecc|techo|tabique|muro|wall|cuadro|detalle|vereda|jard|calle|terreno|celosi|junta|niveles?$/i;
const CAPAS_EJE = /eje|axis|grid/i;
const CAPAS_ESTRUCTURA = /col|placa|estruc/i;
// Rótulo de eje: 1-3 caracteres alfanuméricos, con una o dos primas opcionales (Y´, A', Z´´).
const ROTULO_EJE = /^[A-Za-z0-9]{1,3}\s*(?:[´'`’]{1,2}|")?$/;
// Burbuja de eje: círculo en una capa de ejes o dentro de un bloque de eje (módulo 6 de
// VINCHOS: bloque "EJE" insertado en la capa TEXTOS).
const esDeEje = (it) => CAPAS_EJE.test(it.capa) || /(^|\/)[^/]*(eje|axis|grid)[^/]*$/i.test(it.bloque ?? "");
// "05" y "5" son el mismo eje (un arquitecto numera con cero, el ingeniero no).
const nombreDeRotulo = (t) => t.replace(/\s+/g, "").replace(/"/g, "´´").replace(/[`’']/g, "´").replace(/^0+(?=\d)/, "");
const TITULO_VISTA = /nivel|planta|piso|techo|azotea|cimentaci|aligerad|losa|platea|cimiento/i;

const MAX_PROFUNDIDAD = 8;
const IDENTIDAD = [1, 0, 0, 0, 1, 0];

const aplicar = (m, p) => ({x: m[0] * p.x + m[1] * p.y + m[2], y: m[3] * p.x + m[4] * p.y + m[5]});
const componer = (a, b) => [
  a[0] * b[0] + a[1] * b[3], a[0] * b[1] + a[1] * b[4], a[0] * b[2] + a[1] * b[5] + a[2],
  a[3] * b[0] + a[4] * b[3], a[3] * b[1] + a[4] * b[4], a[3] * b[2] + a[4] * b[5] + a[5],
];
const escalaDe = (m) => Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3])) || 1;
// Giro de un texto en grados (con el del bloque que lo inserta): {rot} solo si no es horizontal.
// Y su punto de inserción ({ancla}) para ubicar el texto en su lugar al redibujarlo.
// MTEXT se orienta por su dirección; TEXT y atributos, por su rotación.
function rotacionTexto(entity, m) {
  const d = entity.direction, r = Number(entity.rotation) || 0;
  const [cx, cy] = d && (Math.abs(d.x - 1) > 1e-9 || Math.abs(d.y) > 1e-9) && Math.hypot(d.x, d.y) > 1e-9 ? [d.x, d.y] : [Math.cos(r), Math.sin(r)];
  let g = (Math.atan2(m[3] * cx + m[4] * cy, m[0] * cx + m[1] * cy) * 180) / Math.PI;
  g = Math.round(((g % 360) + 360) % 360 * 10) / 10 % 360;
  // ancla: punto del texto que es "centro" (1 = arriba-izq … 9 = abajo-der, como el MTEXT); el
  // TEXT se apoya en su base izquierda (7). Solo si no es el centro (5).
  const ancla = String(entity.dxfTypeName ?? "").toUpperCase() === "MTEXT" ? Number(entity.attachmentPoint) || 1 : 7;
  return {...(g ? {rot: g} : {}), ...(ancla !== 5 ? {ancla} : {})};
}
// Texto legible de un TEXT/MTEXT. Los caracteres fuera de ASCII llegan como "\U+00D3"
// (el lector DWG del navegador): se decodifican con sus 4 cifras exactas. Si quedaran
// crudos, el visor los lee con 5 ("\U+00D3D" de "MÓDULO") y dibuja "M?ULO" en los
// títulos que el agente copia de la arquitectura.
export const textoPlano = (value) => String(value ?? "")
  .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\P/g, " ").replace(/\\[LlOoKk]/g, "").replace(/\\[A-Za-z][^;\\]*;/g, "").replace(/[{}]/g, "")
  .replace(/%%[cC]/g, "Ø").replace(/%%[dD]/g, "°").replace(/%%[pP]/g, "±").replace(/%%[uUoO]/g, "")
  .replace(/\s+/g, " ").trim();

// Matriz 2D del INSERT del visor (AcGeMatrix3d en orden de columnas) más el
// espejo de la extrusión (0,0,-1), que AutoCAD aplica después.
function matrizInsert(entity) {
  const e = entity.blockTransform?.elements;
  if (!e) return null;
  const m = [e[0], e[4], e[12], e[1], e[5], e[13]];
  return (entity.normal?.z ?? 1) < 0 ? [-m[0], -m[1], -m[2], m[3], m[4], m[5]] : m;
}

const tipoDe = (entity) => String(entity.dxfTypeName ?? "").toUpperCase();

// Recorre el espacio modelo con los bloques explotados. Devuelve elementos simples:
// {tipo: "linea"|"poli"|"circulo"|"texto", capa, puntos, cerrada, centro, radio, texto, bloque}.
// Las capas "0" heredan la capa del bloque que las inserta, como en AutoCAD.
// achurados: arreglo donde dejar los HATCH ({tipo: "achurado", capa, puntos (contorno exterior),
// lazos, patron, solido, escala, angulo}); sin él se ignoran (la lectura de la arquitectura no
// los usa). La biblioteca de detalles los necesita: sin ellos los cortes del ingeniero quedan en
// alambre (sin concreto, relleno ni muros achurados).
// cotas: arreglo donde dejar las cotas del arquitecto (DIMENSION alineada o rotada): {capa, a, b,
// direccion, valor (m del dibujo: el texto escrito si lo cambió, si no la medida), texto}. Sirven para
// verificar que el modelo tenga las medidas del plano; sin el arreglo se ignoran como antes.
export function aplanarModelo(entidades, {capasApagadas = new Set(), achurados = null, cotas = null} = {}) {
  const items = [];
  const bloques = new Map();
  // Trazabilidad: id = camino de identificadores del DWG (INSERT/…/entidad) y color propio si lo tiene.
  const agregar = (e, ids, o) => {
    const c = e?.color?.colorIndex;
    items.push({...o, id: ids ? `${ids}/${e?.objectId ?? ""}` : e?.objectId, ...(Number.isInteger(c) && c !== 256 && c !== 0 ? {color: c} : {})});
  };
  const visitar = (lista, m, capaPadre, profundidad, ruta, ids = "") => {
    for (const entity of lista) {
      const capa = entity.layer === "0" && capaPadre ? capaPadre : entity.layer;
      if (capasApagadas.has(capa)) continue;
      const tipo = tipoDe(entity);
      if (tipo === "INSERT") {
        if (profundidad >= MAX_PROFUNDIDAD) continue;
        const local = matrizInsert(entity);
        // El bloque tal como se dibuja: representación dinámica y recorte XCLIP si los hay.
        const registro = entity.drawableBlockTableRecord ?? entity.blockTableRecord;
        if (local && registro) {
          bloques.set(entity.blockName, (bloques.get(entity.blockName) ?? 0) + 1);
          visitar(registro.newIterator().toArray(), componer(m, local), capa, profundidad + 1, ruta ? `${ruta}/${entity.blockName}` : entity.blockName, ids ? `${ids}/${entity.objectId}` : entity.objectId);
        }
        // Los atributos ya están en coordenadas del bloque padre.
        for (const attr of entity.attributeIterator?.() ?? []) {
          if (attr.isInvisible) continue;
          const at = attr.position;
          if (at) agregar(attr, ids, {tipo: "texto", capa: attr.layer === "0" ? capa : attr.layer, centro: aplicar(m, at), texto: textoPlano(attr.textString), alto: (attr.height ?? 0) * escalaDe(m), ...rotacionTexto(attr, m), bloque: ruta});
        }
        continue;
      }
      if (tipo === "LINE" && entity.startPoint && entity.endPoint) {
        agregar(entity, ids, {tipo: "linea", capa, puntos: [aplicar(m, entity.startPoint), aplicar(m, entity.endPoint)], bloque: ruta});
      } else if (Number.isInteger(entity.numberOfVertices) && (entity.getPoint3dAt || entity.getPointAt)) {
        const leer = entity.getPoint3dAt || entity.getPointAt;
        const puntos = Array.from({length: entity.numberOfVertices}, (_, i) => aplicar(m, leer.call(entity, i)));
        agregar(entity, ids, {tipo: "poli", capa, puntos, cerrada: entity.closed === true, bloque: ruta});
      } else if (tipo === "CIRCLE" && entity.center) {
        agregar(entity, ids, {tipo: "circulo", capa, centro: aplicar(m, entity.center), radio: entity.radius * escalaDe(m), bloque: ruta});
      } else if (tipo === "HATCH" && achurados) {
        const lazos = (entity._geo?.loops ?? []).map((lazo) => {
          let pts = [];
          try { pts = lazo.vertices ?? lazo.getPoints?.(48) ?? []; } catch { pts = []; }
          return pts.filter((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y)).map((q) => aplicar(m, q));
        }).filter((l) => l.length >= 3);
        if (lazos.length) {
          const c = entity?.color?.colorIndex;
          achurados.push({tipo: "achurado", capa, puntos: lazos[0], ...(lazos.length > 1 ? {lazos} : {}), solido: Boolean(entity.isSolidFill),
            patron: entity.isSolidFill ? null : entity.patternName || "ANSI31", escala: (Number(entity.patternScale) || 1) * escalaDe(m),
            angulo: Math.round(((Number(entity.patternAngle) || 0) * 180) / Math.PI * 10) / 10, bloque: ruta,
            ...(Number.isInteger(c) && c !== 256 && c !== 0 ? {color: c} : {})});
        }
      } else if (tipo === "DIMENSION" && cotas && entity.xLine1Point && entity.xLine2Point) {
        const a = aplicar(m, entity.xLine1Point), b = aplicar(m, entity.xLine2Point);
        // La medida guardada en el archivo (la rotación de las cotas rotadas no siempre llega): la
        // dirección es la que la reproduce (horizontal, vertical o alineada).
        const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
        const guardada = Number(entity.measurement) * escalaDe(m);
        const opciones = [[Math.abs(dx), {x: 1, y: 0}], [Math.abs(dy), {x: 0, y: 1}], [l, {x: dx / l, y: dy / l}]];
        const [medida, dir] = Number.isFinite(guardada) && guardada > 0 ? [guardada, opciones.sort((p, q) => Math.abs(p[0] - guardada) - Math.abs(q[0] - guardada))[0][1]] : opciones[2];
        const escrito = textoPlano(entity.dimensionText ?? "").replace(/<>/g, "").trim();
        const num = /^\s*(\d+(?:[.,]\d+)?)\s*$/.exec(escrito);
        cotas.push({capa, a, b, direccion: dir, medida, valor: num ? Number(num[1].replace(",", ".")) : medida, texto: escrito || null, bloque: ruta});
      } else if (tipo === "TEXT" || tipo === "MTEXT" || tipo === "ATTDEF") {
        const at = entity.position ?? entity.location;
        if (at && tipo !== "ATTDEF") agregar(entity, ids, {tipo: "texto", capa, centro: aplicar(m, at), texto: textoPlano(entity.textString ?? entity.contents), alto: (entity.height ?? 0) * escalaDe(m), ...rotacionTexto(entity, m), bloque: ruta});
      }
    }
  };
  visitar(entidades, IDENTIDAD, null, 0, "");
  return {items, bloques};
}

// ---------- Ejes ----------

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Burbujas de eje: círculos en capas de ejes con un rótulo corto adentro.
// Burbuja corrida del eje (módulo 9 de VINCHOS): un trazo diagonal corto ("bandera", de 2 a 6 r)
// la une con el eje real. El eje pasa por la punta de la bandera, no por el centro del círculo.
function anclaDeBandera(c, banderas, minimo = 2.5) {
  let mejor = null;
  for (const it of cercanos(banderas, puntosDeTrazo, c.centro, c.radio * 1.6)) {
    const [p, q] = it.puntos;
    const dp = dist(p, c.centro), dq = dist(q, c.centro);
    const cerca = Math.min(dp, dq), lejos = Math.max(dp, dq);
    if (cerca > c.radio * 1.6 || lejos < c.radio * minimo || lejos > c.radio * 6) continue;
    const punta = dp < dq ? q : p;
    const ang = Math.abs(Math.atan2(punta.y - c.centro.y, punta.x - c.centro.x)) % (Math.PI / 2);
    if (Math.min(ang, Math.PI / 2 - ang) < 0.35) continue; // recto: es el eje mismo, no una bandera
    if (!mejor || lejos > mejor.lejos) mejor = {lejos, punta};
  }
  return mejor ? mejor.punta : c.centro;
}

// Eje dibujado como una sola polilínea con su quiebre (I y J de ILO 1: 3 puntos): sus tramos sueltos.
const conQuiebresSueltos = (items) => items.concat(items.filter((it) => it.tipo === "poli" && !it.cerrada && (it.puntos.length === 3 || it.puntos.length === 4) && CAPAS_EJE.test(it.capa))
  .flatMap((it) => it.puntos.slice(1).map((q, i) => ({tipo: "linea", capa: it.capa, bloque: it.bloque, puntos: [it.puntos[i], q]}))));

// quiebres: también las burbujas corridas con un trazo diagonal corto (junta sísmica). Solo para saber
// qué ejes existen y no se leyeron (ejesSinLeer): las láminas aún no dibujan dos ejes a 5 cm.
function burbujas(items, quiebres = false) {
  const textos = items.filter((it) => it.tipo === "texto" && ROTULO_EJE.test(it.texto));
  const circulos = items.filter((it) => it.tipo === "circulo" && esDeEje(it) && it.radio > 0);
  circulos.push(...burbujasPorForma(items, textos, quiebres));
  const banderas = items.filter((it) => (it.tipo === "linea" || (it.tipo === "poli" && it.puntos.length === 2)) && esDeEje(it));
  const resultado = [];
  // Rótulo afuera (módulos 6 y 9: el número va junto a la burbuja, a 3–4 r): solo si ese texto
  // no está más cerca de otra burbuja del mismo tamaño.
  const masCercana = (t, radio) => {
    let mejor = null;
    for (const c of circulos) {
      if (Math.abs(c.radio - radio) > radio * 0.2) continue;
      const d = dist(t.centro, c.centro);
      if (!mejor || d < mejor.d) mejor = {d, c};
    }
    return mejor?.c;
  };
  for (const c of circulos) {
    // El punto de inserción del texto suele estar en la esquina: se toma el más cercano dentro de 1.6 r.
    let mejor = null;
    for (const t of textos) {
      const d = dist(t.centro, c.centro);
      if (d <= c.radio * 1.6 && (!mejor || d < mejor.d)) mejor = {d, t};
    }
    if (!mejor) {
      for (const t of textos) {
        const d = dist(t.centro, c.centro);
        if (d <= c.radio * 4.2 && (!mejor || d < mejor.d) && masCercana(t, c.radio) === c) mejor = {d, t};
      }
    }
    const centro = anclaDeBandera(c, banderas, quiebres ? 1.9 : 2.5);
    if (mejor) resultado.push({centro, ...(centro === c.centro ? {} : {corrida: true}), radio: c.radio, nombre: nombreDeRotulo(mejor.t.texto), capa: c.capa});
  }
  // Círculos duplicados (contorno doble) se quedan una vez.
  return resultado.filter((b, i) => !resultado.slice(0, i).some((o) => o.nombre === b.nombre && dist(o.centro, b.centro) < b.radio * 0.2));
}

// Burbujas en capas que no se llaman "eje" (otro arquitecto las deja en "proyeccion" o en "0"):
// se reconocen por la forma, no por la capa. Círculo con un rótulo de eje adentro (≤ 1.3 r) y un
// trazo (≥ 3 r) que nace en ella y sale en dirección radial: así es una burbuja de eje.
// Las marcas de puerta o ventana en círculo no tienen ese trazo; los muebles, tampoco rótulo.
// Las marcas de corte y elevación (A-A, 1-1) también son círculo + letra + línea: no son ejes.
const CAPAS_NO_BURBUJA = /mobil|mueble|equip|aparato|sanit|puerta|ventana|vano|achur|hatch|textur|piso|jard|corte|secci|elevaci|detalle|nivel|indicad|simbol|cuadro|leyenda/i;
function burbujasPorForma(items, textos, quiebres = false) {
  const candidatos = [], rotulo = new Map();
  for (const c of items) {
    if (c.tipo !== "circulo" || !(c.radio > 0) || esDeEje(c) || CAPAS_NO_BURBUJA.test(c.capa)) continue;
    const enRango = cercanos(textos, centroDe, c.centro, c.radio * 1.3).filter((x) => dist(x.centro, c.centro) <= c.radio * 1.3 && (!x.alto || (x.alto >= c.radio * 0.4 && x.alto <= c.radio * 1.6)));
    const t = enRango.sort((a, b) => dist(a.centro, c.centro) - dist(b.centro, c.centro))[0];
    if (t) { candidatos.push(c); rotulo.set(c, nombreDeRotulo(t.texto)); }
  }
  if (!candidatos.length) return [];
  const radios = candidatos.map((c) => c.radio);
  const rMin = Math.min(...radios), rMax = Math.max(...radios);
  const trazos = items.filter((it) => it.tipo === "linea" || (it.tipo === "poli" && it.puntos.length === 2))
    .map((it) => ({p: it.puntos[0], q: it.puntos.at(-1)})).filter(({p, q}) => dist(p, q) >= rMin * 3);
  // El trazo nace en la burbuja (o entra hasta su centro), se aleja ≥ 3 r y su recta pasa por el
  // centro (± 0.35 r): radial. Un eje punteado se dibuja en tramos cortos: basta el primero.
  const trazoDe = (c) => cercanos(trazos, puntosPQ, c.centro, c.radio * 1.35).find(({p, q}) => {
    const largo = dist(p, q);
    if (largo < c.radio * 3 || largo > c.radio * 2000) return false;
    const [cerca, lejos] = dist(p, c.centro) <= dist(q, c.centro) ? [p, q] : [q, p];
    if (dist(cerca, c.centro) > c.radio * 1.35 || dist(lejos, c.centro) < c.radio * 3) return false;
    const perp = Math.abs((lejos.x - cerca.x) * (c.centro.y - cerca.y) - (lejos.y - cerca.y) * (c.centro.x - cerca.x)) / largo;
    return perp <= c.radio * 0.35;
  });
  if (rMax > rMin * 50) return [];
  // Burbuja corrida: dos ejes a 5 cm (junta sísmica: 17/18 de ILO 7, I/J de ILO 1) se separan con un
  // trazo diagonal corto que sale de cada burbuja y en cuya punta nace el eje, horizontal o vertical.
  const cortos = quiebres ? items.filter((it) => it.tipo === "linea" || (it.tipo === "poli" && it.puntos.length === 2)) : [];
  const porBandera = (c) => {
    const punta = anclaDeBandera(c, cortos, 1.9);
    if (punta === c.centro) return null;
    return cercanos(trazos, puntosPQ, punta, c.radio * 0.15).find(({p, q}) => {
      if (Math.min(dist(p, punta), dist(q, punta)) > c.radio * 0.15) return false;
      const ang = Math.abs(Math.atan2(q.y - p.y, q.x - p.x)) % (Math.PI / 2);
      const [cerca, lejos] = dist(p, punta) <= dist(q, punta) ? [p, q] : [q, p];
      return Math.min(ang, Math.PI / 2 - ang) < 0.035 && dist(lejos, c.centro) > dist(cerca, c.centro) + c.radio * 2;
    }) ?? null;
  };
  const conTrazo = new Map(candidatos.map((c) => [c, trazoDe(c) ?? (quiebres ? porBandera(c) : null)]).filter(([, t]) => t));
  // Burbuja del otro extremo sin trazo propio (ILO 1: el eje 5 del primer nivel solo se dibuja desde
  // la burbuja derecha): vale si una burbuja con el mismo rótulo y radio, con trazo, apunta a ella
  // (su recta pasa a ≤ 0.35 r del centro, del lado al que sale el trazo) en dirección horizontal o
  // vertical (± 2°). Un círculo con rótulo suelto (marca de corte, de puerta) no tiene esa pareja.
  const apuntada = (c) => [...conTrazo].some(([o, {p, q}]) => {
    if (o === c || rotulo.get(o) !== rotulo.get(c) || Math.abs(o.radio - c.radio) > c.radio * 0.2) return false;
    const [cerca, lejos] = dist(p, o.centro) <= dist(q, o.centro) ? [p, q] : [q, p];
    const u = {x: lejos.x - cerca.x, y: lejos.y - cerca.y}, l = Math.hypot(u.x, u.y) || 1;
    const v = {x: c.centro.x - o.centro.x, y: c.centro.y - o.centro.y};
    const adelante = (u.x * v.x + u.y * v.y) / l, perp = Math.abs(u.x * v.y - u.y * v.x) / l;
    const ang = Math.abs(Math.atan2(u.y, u.x)) % (Math.PI / 2);
    return adelante > c.radio * 4 && perp <= c.radio * 0.35 && Math.min(ang, Math.PI / 2 - ang) < 0.035;
  });
  return candidatos.filter((c) => conTrazo.has(c) || apuntada(c));
}

// Dirección del eje que sale de una burbuja suelta: el trazo de eje más largo que nace en ella.
function direccionSuelta(b, items) {
  // Burbuja corrida: su eje nace justo en la punta del quiebre. El de la columna gemela, al otro lado de
  // la junta, nace a 5 cm: tomarlo torcía el cruce.
  if (b.corrida) {
    const punta = cercanos(items, puntosDeLinea, b.centro, 0.05 * b.radio).filter((it) => it.tipo === "linea" && it.puntos.some((p) => dist(p, b.centro) < 0.05 * b.radio));
    const propio = punta.length ? direccionSuelta({...b, corrida: false}, punta) : null;
    if (propio) return propio;
  }
  let mejor = null;
  for (const it of cercanos(items, puntosDeLinea, b.centro, b.radio * 1.6)) {
    if (it.tipo !== "linea" || !(CAPAS_EJE.test(it.capa) || (b.capa && it.capa === b.capa))) continue;
    const [p, q] = it.puntos;
    const dp = dist(p, b.centro), dq = dist(q, b.centro);
    const cerca = Math.min(dp, dq), lejos = Math.max(dp, dq);
    // Menos de 6 r es la "bandera" de la burbuja (trazo diagonal del módulo 9), no el eje.
    if (cerca > b.radio * 1.6 || lejos < b.radio * 2) continue;
    if (!mejor || lejos > mejor.largo) mejor = {largo: lejos, hacia: dp < dq ? q : p};
  }
  return mejor;
}

// Eje con una sola burbuja (el 18´ de ILO 7 solo la tiene a la derecha): se sigue por los trazos de viga,
// columna o eje que continúan en la misma recta, con huecos de hasta una columna (5 radios).
const CAPAS_SIGUEN_EJE = /eje|axis|proy|viga|col|placa|estruc/i;
function prolongarEje(b, q, items) {
  const l = dist(b.centro, q) || 1, u = {x: (q.x - b.centro.x) / l, y: (q.y - b.centro.y) / l};
  const t = (p) => (p.x - b.centro.x) * u.x + (p.y - b.centro.y) * u.y, fuera = (p) => Math.abs((p.x - b.centro.x) * -u.y + (p.y - b.centro.y) * u.x);
  const tramos = [];
  for (const it of items) {
    if ((it.tipo !== "linea" && it.tipo !== "poli") || !CAPAS_SIGUEN_EJE.test(it.capa)) continue;
    const ps = it.cerrada ? [...it.puntos, it.puntos[0]] : it.puntos;
    for (let i = 1; i < ps.length; i++) if (fuera(ps[i - 1]) < 0.1 * b.radio && fuera(ps[i]) < 0.1 * b.radio) tramos.push([t(ps[i - 1]), t(ps[i])].sort((x, y) => x - y));
  }
  let fin = l;
  for (let cambio = true; cambio;) {
    cambio = false;
    for (const [a, z] of tramos) if (a <= fin + 5 * b.radio && z > fin + 0.01 * b.radio) { fin = z; cambio = true; }
  }
  return {x: b.centro.x + u.x * fin, y: b.centro.y + u.y * fin};
}

// Ejes con nombre: dos burbujas con el mismo rótulo definen el eje (aunque esté
// inclinado). Se emparejan por cercanía para no mezclar vistas del mismo archivo.
export function detectarEjesNombrados(items, {quiebres = true} = {}) {
  if (quiebres) items = conQuiebresSueltos(items);
  const lista = burbujas(items, quiebres);
  const trazos = lista.map((b) => direccionSuelta(b, items));
  // El trazo que sale de cada burbuja debe apuntar hacia la otra (±15°).
  const apunta = (i, j) => {
    const t = trazos[i];
    if (!t) return true;
    const a = lista[i].centro, b = lista[j].centro;
    const u = {x: t.hacia.x - a.x, y: t.hacia.y - a.y}, v = {x: b.x - a.x, y: b.y - a.y};
    return (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1) > 0.966;
  };
  // Las dos burbujas de un eje son de un tamaño parecido (razón < 1.5, como las de una misma grilla;
  // un dibujante mezcla 0.19 y 0.15 en ILO 8): un "11" de r 0.40 y otro de r 0.25 a 226 m (ILO 5,
  // estructuras: dos láminas a distinta escala) no son el mismo eje.
  const mismoTamano = (i, j) => Math.max(lista[i].radio, lista[j].radio) < Math.min(lista[i].radio, lista[j].radio) * 1.5;
  const usados = new Set();
  const ejes = [];
  const pares = [];
  lista.forEach((a, i) => lista.forEach((b, j) => {
    if (j > i && a.nombre === b.nombre && dist(a.centro, b.centro) > a.radio * 4 && mismoTamano(i, j) && apunta(i, j) && apunta(j, i)) pares.push({i, j, d: dist(a.centro, b.centro)});
  }));
  // Sin trazo dibujado (módulos 6 y 9: solo burbujas), la burbuja derecha de una planta queda más
  // cerca de la izquierda de la planta vecina. Un eje de verdad lo cruza al menos otro eje: los
  // pares que nadie cruza (el hueco entre dos plantas) se descartan.
  const seCortan = (p, q) => {
    const a = lista[p.i].centro, b = lista[p.j].centro, c = lista[q.i].centro, d = lista[q.j].centro;
    const r = {x: b.x - a.x, y: b.y - a.y}, s = {x: d.x - c.x, y: d.y - c.y};
    const den = r.x * s.y - r.y * s.x;
    if (Math.abs(den) < 0.3 * Math.hypot(r.x, r.y) * Math.hypot(s.x, s.y)) return false;
    const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den, u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
    return t > 0 && t < 1 && u > 0 && u < 1;
  };
  // Sin trazo, el eje va horizontal o vertical (±2°): un par diagonal es un rótulo de otra vista.
  // Se depura en rondas: los pares falsos no deben sostenerse entre sí.
  const sinTrazo = (p) => !trazos[p.i] || !trazos[p.j];
  const recto = (p) => {
    const a = lista[p.i].centro, b = lista[p.j].centro;
    const ang = Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) % (Math.PI / 2);
    return Math.min(ang, Math.PI / 2 - ang) < 0.035;
  };
  // Ni atraviesa otra burbuja: dos "21" de plantas vecinas alineados en la fila de burbujas no
  // son un eje (pasan por encima de las demás burbujas de esa fila).
  const atraviesa = (p) => {
    const a = lista[p.i].centro, b = lista[p.j].centro, l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    return lista.some((o, k) => {
      if (k === p.i || k === p.j) return false;
      const t = ((o.centro.x - a.x) * (b.x - a.x) + (o.centro.y - a.y) * (b.y - a.y)) / l2;
      if (t <= 0 || t >= 1) return false;
      return Math.hypot(o.centro.x - a.x - t * (b.x - a.x), o.centro.y - a.y - t * (b.y - a.y)) < o.radio * 1.2;
    });
  };
  let validos = pares.filter((p) => !sinTrazo(p) || (recto(p) && !atraviesa(p)));
  for (let ronda = 0; ronda < 10; ronda++) {
    const siguen = validos.filter((p) => !sinTrazo(p) || validos.some((q) => q !== p && lista[q.i].nombre !== lista[p.i].nombre && seCortan(p, q)));
    if (siguen.length === validos.length) break;
    validos = siguen;
  }
  pares.length = 0;
  pares.push(...validos);
  pares.sort((p, q) => p.d - q.d);
  // Dirección local junto a cada burbuja: el trazo dibujado o, si no hay, la cuerda.
  const unitario = (a, b) => { const l = dist(a, b) || 1; return {x: (b.x - a.x) / l, y: (b.y - a.y) / l}; };
  for (const {i, j} of pares) {
    if (usados.has(i) || usados.has(j)) continue;
    usados.add(i); usados.add(j);
    const p = lista[i].centro, q = lista[j].centro;
    ejes.push({
      nombre: lista[i].nombre, p, q, radio: lista[i].radio,
      dp: trazos[i] ? unitario(p, trazos[i].hacia) : unitario(p, q),
      dq: trazos[j] ? unitario(q, trazos[j].hacia) : unitario(q, p),
    });
  }
  lista.forEach((b, i) => {
    if (usados.has(i)) return;
    const dir = trazos[i];
    if (dir) ejes.push({nombre: b.nombre, p: b.centro, q: prolongarEje(b, dir.hacia, items), radio: b.radio, suelto: true});
  });
  return ejes;
}

// Intersección de las rectas de dos ejes, si cae dentro del tramo de ambos (con holgura).
function cruce(a, b) {
  const d1 = {x: a.q.x - a.p.x, y: a.q.y - a.p.y}, d2 = {x: b.q.x - b.p.x, y: b.q.y - b.p.y};
  const den = d1.x * d2.y - d1.y * d2.x;
  const l1 = Math.hypot(d1.x, d1.y), l2 = Math.hypot(d2.x, d2.y);
  if (Math.abs(den) < 0.3 * l1 * l2) return null; // casi paralelos (< ~17°)
  const t = ((b.p.x - a.p.x) * d2.y - (b.p.y - a.p.y) * d2.x) / den;
  const u = ((b.p.x - a.p.x) * d1.y - (b.p.y - a.p.y) * d1.x) / den;
  const h1 = a.suelto ? 0.05 : -0.02, h2 = b.suelto ? 0.05 : -0.02;
  // Un eje suelto solo conoce su trazo: se prolonga un poco (30 %), no sin límite;
  // si no, los ejes de cortes y elevaciones cruzan las plantas vecinas de la hoja.
  const fuera = (s, suelto, h) => (suelto ? s < h || s > 1.3 : s < -h || s > 1 + h);
  if (fuera(t, a.suelto, h1) || fuera(u, b.suelto, h2)) return null;
  const aprox = {x: a.p.x + t * d1.x, y: a.p.y + t * d1.y};
  // Ejes quebrados (Z´ del módulo 14): cerca de cada extremo manda el trazo de
  // esa burbuja, no la cuerda. Se corta con los tramos del extremo más cercano.
  const tramo = (e, s) => (!e.dp ? {o: e.p, d: unitario2(e.p, e.q)} : s <= 0.5 ? {o: e.p, d: e.dp} : {o: e.q, d: e.dq});
  const ra = tramo(a, t), rb = tramo(b, u);
  const den2 = ra.d.x * rb.d.y - ra.d.y * rb.d.x;
  if (Math.abs(den2) < 0.25) return {...aprox, alternos: []};
  const s = ((rb.o.x - ra.o.x) * rb.d.y - (rb.o.y - ra.o.y) * rb.d.x) / den2;
  const fino = {x: ra.o.x + s * ra.d.x, y: ra.o.y + s * ra.d.y};
  return dist(fino, aprox) < 0.25 * Math.min(l1, l2) ? {...fino, alternos: [aprox]} : {...aprox, alternos: []};
}
const unitario2 = (a, b) => { const l = dist(a, b) || 1; return {x: (b.x - a.x) / l, y: (b.y - a.y) / l}; };

// Dos ejes paralelos distintos con el mismo nombre (ILO módulo 7 trae dos «14»): todo lo que agrupa por
// nombre unía columnas de los dos y dibujaba vigas en diagonal. El más cercano al resto de ejes de su
// dirección conserva el nombre; los demás pasan a «14A», «14B». Devuelve [{nombre, nuevos}].
export function distinguirRepetidos(ejes) {
  const dir = (e) => { const x = e.q.x - e.p.x, y = e.q.y - e.p.y, l = Math.hypot(x, y) || 1; return {x: x / l, y: y / l}; };
  const medio = (e) => ({x: (e.p.x + e.q.x) / 2, y: (e.p.y + e.q.y) / 2});
  const paralelos = (a, b) => Math.abs(dir(a).x * dir(b).y - dir(a).y * dir(b).x) < 0.1;
  const separacion = (a, b) => { const d = dir(a), m = medio(a), n = medio(b); return Math.abs((n.x - m.x) * -d.y + (n.y - m.y) * d.x); };
  const cambios = [];
  for (const nombre of new Set(ejes.map((e) => e.nombre))) {
    const iguales = ejes.filter((e) => e.nombre === nombre);
    const distintos = iguales.filter((e, i) => !iguales.slice(0, i).some((o) => paralelos(o, e) && separacion(o, e) < 2 * e.radio));
    if (distintos.length < 2 || !distintos.slice(1).every((e) => paralelos(distintos[0], e))) continue;
    const otros = ejes.filter((e) => e.nombre !== nombre && paralelos(e, distintos[0]));
    const lejos = (e) => otros.reduce((t, o) => t + separacion(o, e), 0);
    const orden = [...distintos].sort((a, b) => lejos(a) - lejos(b));
    const nuevos = orden.slice(1).map((e, i) => {
      const letra = String.fromCharCode(65 + i), nuevo = ejes.some((q) => q.nombre === `${nombre}${letra}`) ? `${nombre}-${letra}` : `${nombre}${letra}`; // «14A» cabe en la burbuja
      for (const x of iguales) if (x !== orden[0] && paralelos(x, e) && separacion(x, e) < 2 * e.radio) x.nombre = nuevo;
      return nuevo;
    });
    cambios.push({nombre, nuevos});
  }
  return cambios;
}

// Ejes dibujados en la vista que no se leyeron porque su línea quiebra antes de la burbuja (junta sísmica):
// sus columnas tampoco están en la lectura. Se cuentan los que tienen sus dos burbujas en la vista.
export function ejesSinLeer(items, vista) {
  const m = vista.radio * 4, dentroDe = (p) => p.x > vista.caja.x0 - m && p.x < vista.caja.x1 + m && p.y > vista.caja.y0 - m && p.y < vista.caja.y1 + m;
  const leidos = new Set(vista.ejes.map((e) => e.nombre));
  return [...new Set(detectarEjesNombrados(items, {quiebres: true})
    .filter((e) => !e.suelto && !leidos.has(e.nombre) && Math.max(e.radio, vista.radio) < 1.5 * Math.min(e.radio, vista.radio) && dentroDe(e.p) && dentroDe(e.q))
    .map((e) => e.nombre))];
}

// Vistas = grillas: componentes de ejes que se cruzan entre sí. Las elevaciones
// (solo ejes paralelos) quedan fuera. A cada grilla se le busca su título.
export function detectarVistas(items) {
  const ejes = detectarEjesNombrados(items);
  const padre = ejes.map((_, i) => i);
  const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  const cruces = [];
  // Una grilla usa un solo tamaño de burbuja: los planos clave (burbujas diminutas)
  // y las llamadas de corte no se mezclan con la planta.
  const mismaBurbuja = (a, b) => Math.max(a.radio, b.radio) / (Math.min(a.radio, b.radio) || 1e-9) < 1.5;
  for (let i = 0; i < ejes.length; i++) for (let j = i + 1; j < ejes.length; j++) {
    if (!mismaBurbuja(ejes[i], ejes[j])) continue;
    const punto = cruce(ejes[i], ejes[j]);
    if (!punto) continue;
    padre[raiz(i)] = raiz(j);
    cruces.push({i, j, punto});
  }
  const grupos = new Map();
  ejes.forEach((_, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]));
  const titulos = items.filter((it) => it.tipo === "texto" && TITULO_VISTA.test(it.texto) && it.texto.length > 6);
  const vistas = [];
  for (const indices of grupos.values()) {
    const propios = cruces.filter((c) => indices.includes(c.i));
    if (indices.length < 2 || !propios.length) continue;
    const ejesRepetidos = distinguirRepetidos(indices.map((i) => ejes[i]));
    const pts = indices.flatMap((i) => [ejes[i].p, ejes[i].q]);
    const caja = {x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y))};
    const radio = Math.max(...indices.map((i) => ejes[i].radio));
    // Título: el texto de vista más cercano por debajo o dentro de la grilla.
    const ancho = caja.x1 - caja.x0, alto = caja.y1 - caja.y0;
    const candidatos = titulos.filter((t) => t.centro.x > caja.x0 - ancho * 0.3 && t.centro.x < caja.x1 + ancho * 0.3 && t.centro.y > caja.y0 - alto * 0.6 && t.centro.y < caja.y1);
    // El título va debajo de la grilla y es de los textos grandes; los textos dentro
    // de la planta (leyendas de acabados, "piso de porcelanato…") casi nunca lo son.
    const altoMax = Math.max(0, ...candidatos.map((t) => t.alto ?? 0));
    const puntaje = (t) => Math.abs(t.centro.y - caja.y0)
      + (t.centro.y > caja.y0 + radio * 2 ? alto : 0)
      + ((t.alto ?? 0) < altoMax * 0.6 ? alto * 0.5 : 0)
      - (/planta|plano|nivel/i.test(t.texto) ? radio * 4 : 0);
    const titulo = textoPlano(candidatos.sort((a, b) => puntaje(a) - puntaje(b))[0]?.texto ?? "");
    vistas.push({
      titulo,
      ejes: indices.map((i) => ejes[i]),
      intersecciones: propios.map((c) => ({ejes: [ejes[c.i].nombre, ejes[c.j].nombre], ...c.punto})),
      caja, radio, ...(ejesRepetidos.length ? {ejesRepetidos} : {}),
    });
  }
  // Orden de lectura: de arriba hacia abajo y de izquierda a derecha.
  vistas.sort((a, b) => (Math.abs(a.caja.y1 - b.caja.y1) > (a.caja.y1 - a.caja.y0) * 0.5 ? b.caja.y1 - a.caja.y1 : a.caja.x0 - b.caja.x0));
  vistas.forEach((v, i) => { v.indice = i + 1; });
  return vistas;
}

// ---------- Columnas ----------

const area = (pts) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;
const cajaDe = (pts) => ({x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y))});

function distanciaAlContorno(p, pts) {
  let mejor = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    mejor = Math.min(mejor, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return mejor;
}
function dentro(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// Quita vértices repetidos y los que están en medio de un lado recto: una L dibujada
// con un vértice de más no es una sección "irregular".
function sinColineales(pts, k) {
  let out = pts.filter((p, i) => dist(p, pts[(i + 1) % pts.length]) > 1e-4 * k);
  out = out.filter((b, i) => {
    const a = out[(i - 1 + out.length) % out.length], c = out[(i + 1) % out.length];
    const u = {x: b.x - a.x, y: b.y - a.y}, v = {x: c.x - b.x, y: c.y - b.y};
    return Math.abs(u.x * v.y - u.y * v.x) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1) > 0.005; // < 0.3°: mismo lado
  });
  return out.length >= 3 ? out : pts;
}

// Capas de muros: algunos despachos dibujan ahí las columnas y placas (módulo 1 de VINCHOS:
// L 1.50x1.00 en "muros de cercos"). Sus contornos solo cuentan si caen sobre el cruce.
export const CAPAS_MURO = /muro|wall/i;
const CAPAS_NO_COLUMNA_SALVO_MURO = new RegExp(CAPAS_NO_COLUMNA.source.replace("|muro|wall", ""), "i");

// Espesor de una sección delgada doblada (L, T, U, C): área A = t·(P/2 − t), con P el perímetro.
// En una L o T de lados b x h, P/2 = b + h; en una U o C el perímetro cuenta también el hueco.
const perimetro = (pts) => pts.reduce((s, p, i) => s + dist(p, pts[(i + 1) % pts.length]), 0);
function espesorDeContorno(pts, k, corto) {
  const a = area(pts) / k ** 2, s = perimetro(pts) / 2 / k, disc = s * s - 4 * a;
  return disc > 0 ? (s - Math.sqrt(disc)) / 2 : corto;
}

// Una sección de concreto: rectangular de lado corto ≤ 1.0 m (un cuadrado de 2.3x2.2 es un
// ambiente o un mueble), o L/T/U de alma ≤ 0.6 m.
function esSeccionPosible(pts, caja, k) {
  const b = (caja.x1 - caja.x0) / k, h = (caja.y1 - caja.y0) / k;
  const corto = Math.min(b, h);
  if (pts.length <= 5) return corto <= 1.0 + 1e-6;
  return espesorDeContorno(pts, k, corto) <= 0.6 + 1e-6;
}

// Forma de un contorno ortogonal por sus vértices: 6 → L; 8 → U si las dos esquinas entrantes
// son vecinas (el fondo del hueco), T si no. Un escalón menor que medio espesor (el encuentro con
// la columna vecina, 10 cm en una placa de 0.30) no hace T a una L.
function formaDeContorno(pts) {
  if (pts.length === 6) return "L";
  if (pts.length !== 8) return "irregular";
  const t = espesorDeContorno(pts, 1, 1);
  if (pts.some((p, i) => dist(p, pts[(i + 1) % 8]) < 0.5 * t)) return "L";
  const giro = (i) => { const a = pts[(i + 7) % 8], b = pts[i], c = pts[(i + 1) % 8]; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x); };
  const sentido = Math.sign(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % 8].y - pts[(i + 1) % 8].x * p.y, 0));
  const entrantes = pts.map((_, i) => i).filter((i) => Math.sign(giro(i)) === -sentido);
  return entrantes.length === 2 && (Math.abs(entrantes[0] - entrantes[1]) === 1 || Math.abs(entrantes[0] - entrantes[1]) === 7) ? "U" : "T";
}

// Contornos cerrados (o casi: las copias de tarrajeo suelen quedar abiertas).
// Son los mismos para todas las vistas del plano: se calculan una vez por lectura (en un edificio se
// recorrían 340 000 elementos por cada vista). Quien llama filtra o recorre; no los modifica.
const contornosLeidos = new WeakMap();
function contornos(items, k, {largoMax = null} = {}) {
  let r = contornosLeidos.get(items);
  if (!r || r.n !== items.length) contornosLeidos.set(items, r = {n: items.length, listas: new Map()});
  const clave = `${k}|${largoMax}`;
  if (!r.listas.has(clave)) r.listas.set(clave, calcularContornos(items, k, largoMax));
  return r.listas.get(clave);
}
function calcularContornos(items, k, largoMax) {
  const lista = [];
  for (const it of items) {
    if (it.tipo !== "poli" || it.puntos.length < 3 || CAPAS_NO_COLUMNA_SALVO_MURO.test(it.capa)) continue;
    let pts = it.puntos;
    // Cerrada "a mano": el último vértice repite el primero (placa del módulo 3).
    // Hasta 5 mm de luz entre el primer y el último vértice cuenta como cerrada (placa PL2 de un
    // edificio de 9 pisos: 0.3 mm). La abertura se mide antes de quitar los vértices alineados.
    const abertura = dist(pts[0], pts.at(-1));
    const cerrada = it.cerrada || (pts.length > 3 && abertura < 0.005 * k);
    if (pts.length > 3 && abertura < 0.005 * k) pts = pts.slice(0, -1);
    pts = sinColineales(pts, k);
    const c = cajaDe(pts);
    const lado = Math.max(c.x1 - c.x0, c.y1 - c.y0), corto = Math.min(c.x1 - c.x0, c.y1 - c.y0);
    // Hasta 2.5 m: las placas en L o T (1.50x1.00 en el módulo 3) también son candidatas; en
    // capas de placas o columnas, hasta 3.5 m (VINCHOS módulo 3: placa en L de 2.69 x 0.50).
    if (corto < 0.12 * k || lado > (largoMax ?? (CAPAS_ESTRUCTURA.test(it.capa) ? 3.5 : 2.5)) * k) continue;
    if (!cerrada && abertura > lado * 0.75) continue;
    if (!esSeccionPosible(pts, c, k)) continue;
    lista.push({pts, caja: c, area: area(pts), capa: it.capa, muro: CAPAS_MURO.test(it.capa)});
  }
  return lista;
}

// Cajas que no se enciman (comparten a lo más 2 cm): dos columnas, no una columna y su tarrajeo.
const separadas = (a, b, k) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) < 0.02 * k || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < 0.02 * k;

// Sección de concreto limpia: rectángulo, L, T o U de lados a escuadra (no un trapecio ni un
// contorno de escalera o de achurado).
function esOrtogonal(c) {
  const n = c.pts.length;
  if (![4, 6, 8].includes(n)) return false;
  const u = (i) => { const a = c.pts[i], b = c.pts[(i + 1) % n], l = dist(a, b) || 1; return {x: (b.x - a.x) / l, y: (b.y - a.y) / l}; };
  return c.pts.every((_, i) => { const a = u(i), b = u((i + 1) % n); return Math.abs(a.x * b.x + a.y * b.y) < 0.02; });
}

// Dos contornos se enciman si alguno tiene un vértice (corrido 1 cm hacia su centro) dentro del otro;
// las cajas no bastan en una U, cuyo hueco puede alojar una columna vecina.
function seEnciman(a, b, k) {
  if (separadas(a.caja, b.caja, k)) return false;
  const adentro = (p, q) => q.pts.some((v) => {
    const cx = (q.caja.x0 + q.caja.x1) / 2, cy = (q.caja.y0 + q.caja.y1) / 2, d = Math.hypot(cx - v.x, cy - v.y) || 1;
    return dentro({x: v.x + ((cx - v.x) / d) * 0.01 * k, y: v.y + ((cy - v.y) / d) * 0.01 * k}, p.pts);
  });
  return adentro(a, b) || adentro(b, a);
}

// Columnas = contornos que tocan una intersección de ejes de la vista. Si hay
// varios (columna + tarrajeo + achurado), se toma el de menor área: el concreto.
export function columnasEnVista(items, vista, k = 1) {
  const tol = 0.06 * k, alcance = 0.3 * k;
  // Una columna mide al menos 0.25 m de lado mayor: los cuadraditos menores en un cruce
  // son columnetas o adornos (0.20x0.20 del módulo 3). Y lo que no llega a 0.30 m de largo con
  // menos de 0.20 m de espesor es una columneta de confinamiento del muro (0.13x0.25 de ILO), no
  // una columna del pórtico (E.060 no admite columnas tan delgadas).
  const candidatos = contornos(items, k).filter((c) => {
    if (c.caja.x0 > vista.caja.x1 || c.caja.x1 < vista.caja.x0 || c.caja.y0 > vista.caja.y1 || c.caja.y1 < vista.caja.y0) return false;
    const lado = Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0), corto = Math.min(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0);
    return lado >= 0.245 * k && !(lado <= 0.305 * k && corto < 0.195 * k);
  });
  const columnas = [];
  for (const nodo of vista.intersecciones) {
    // En ejes quebrados el cruce exacto es incierto: se prueban todos los puntos posibles.
    const puntos = [nodo, ...(nodo.alternos ?? [])];
    const lejania = (c) => Math.min(...puntos.map((p) => (dentro(p, c.pts) ? 0 : distanciaAlContorno(p, c.pts))));
    // Los de capas de muro solo si tocan el cruce (un tramo de muro cercano no es columna).
    const medidos = candidatos.map((c) => ({c, d: lejania(c)})).filter((m) => m.d <= (m.c.muro ? tol : alcance));
    if (!medidos.length) continue;
    // Si varios tocan el cruce (columna + tarrajeo + achurado) manda el de menor área: el concreto.
    // Si alguno está en una capa estructural (columnas, placas), ese manda.
    let tocan = medidos.filter((m) => m.d <= tol);
    if (tocan.some((m) => CAPAS_ESTRUCTURA.test(m.c.capa))) tocan = tocan.filter((m) => CAPAS_ESTRUCTURA.test(m.c.capa));
    // Junta sísmica: la columna que contiene el cruce va antes que la gemela del otro lado (a 5 cm).
    const suyas = tocan.filter((m) => m.d < 0.005 * k);
    if (suyas.length) tocan = tocan.filter((m) => m.d < 0.005 * k || suyas.some((o) => !separadas(m.c.caja, o.c.caja, k)));
    let elegido = (tocan.length ? tocan.sort((a, b) => a.c.area - b.c.area) : medidos.sort((a, b) => a.d - b.d))[0].c;
    // Dos ejes a 5 cm, cada uno con su columna (I/J de ILO 1): si el cruce vecino ya tomó esta y el
    // cruce también toca otra que no se encima con ninguna, esa es la suya.
    if (columnas.some((col) => col.contorno === elegido)) elegido = tocan.find((m) => columnas.every((col) => separadas(col.contorno.caja, m.c.caja, k)))?.c ?? elegido;
    // Una placa larga cubre dos cruces de ejes cercanos (VINCHOS 4: 0.30x1.90 entre C´ y D): se
    // queda con el primero y anota los demás que toca, sin inventar otra columna.
    const ya = columnas.find((col) => col.contorno === elegido);
    const aNodo = lejania(elegido);
    if (ya) {
      if (!tocan.length) continue;
      // En una junta la columna es del eje que la contiene, no del gemelo a 5 cm que se miró primero.
      if (aNodo < ya.d - 0.01 * k) { ya.otros.push(ya.nodo); ya.nodo = nodo; ya.d = aNodo; } else ya.otros.push(nodo);
      continue;
    }
    columnas.push({contorno: elegido, nodo, otros: [], d: aNodo});
  }
  // Elementos que el ingeniero rotuló (PL 1, C3, CT-2) y que no están en un cruce o son más largos
  // que una columna: el núcleo en U de una escalera o ascensor, la placa en L de una esquina o la
  // columna junto a la cisterna. El rótulo manda: se toma el contorno que lo contiene o el más
  // cercano a 0.6 m, de hasta 8 m de largo, y se asocia al cruce más próximo.
  if (vista.intersecciones.length) {
    let largos = null;
    for (const r of rotulosDeElementos(items, vista)) {
      const p = {x: r.centro.x, y: r.centro.y};
      const cerca = (caja, m) => p.x >= caja.x0 - m && p.x <= caja.x1 + m && p.y >= caja.y0 - m && p.y <= caja.y1 + m;
      // El rótulo de una columna ya leída le da su nombre (C2, PL1 como los escribió el ingeniero).
      const yaLeida = columnas.find((col) => cerca(col.contorno.caja, 0.15 * k));
      if (yaLeida) { yaLeida.rotulo ??= r.texto; continue; }
      largos ??= contornos(items, k, {largoMax: 8}).filter((c) => {
        const lado = Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0), corto = Math.min(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0);
        return !c.muro && lado >= 0.245 * k && !(lado <= 0.305 * k && corto < 0.195 * k)
          && c.caja.x0 >= vista.caja.x0 && c.caja.x1 <= vista.caja.x1 && c.caja.y0 >= vista.caja.y0 && c.caja.y1 <= vista.caja.y1;
      });
      const opciones = largos.filter((c) => cerca(c.caja, 0.3 * k) && esOrtogonal(c) && columnas.every((col) => col.contorno !== c && !seEnciman(col.contorno, c, k)))
        .map((c) => ({c, d: dentro(p, c.pts) ? 0 : distanciaAlContorno(p, c.pts)})).filter((o) => o.d <= 0.3 * k)
        .sort((a, b) => a.d - b.d || a.c.area - b.c.area);
      // Una placa es delgada (alma ≤ 0.45 m); una columna rotulada C es corta (≤ 2.5 m).
      // Placa: L/T/U de alma ≤ 0.45 m (hasta 8 m) o rectángulo de lado largo ≥ 4 veces el corto y
      // hasta 2.5 m (más largo, en una planta de losa, es el contorno de una viga). Columna: hasta
      // 1.5 m de lado.
      const opcion = opciones.find((o) => {
        const b = o.c.caja.x1 - o.c.caja.x0, h = o.c.caja.y1 - o.c.caja.y0;
        if (r.prefijo !== "PL") return Math.max(b, h) <= 1.5 * k;
        return o.c.pts.length === 4 ? Math.max(b, h) >= 4 * Math.min(b, h) - 0.01 * k && Math.max(b, h) <= 2.5 * k : espesorDeContorno(o.c.pts, k, 1) <= 0.45;
      });
      if (!opcion) continue;
      // El rótulo es del elemento más cercano: si una columna ya leída está más cerca, es su rótulo
      // (el ingeniero lo pone al lado, con o sin guía) y no el de otro contorno.
      const vecina = columnas.find((col) => (dentro(p, col.contorno.pts) ? 0 : distanciaAlContorno(p, col.contorno.pts)) <= opcion.d + 0.05 * k);
      if (vecina) { vecina.rotulo ??= r.texto; continue; }
      const elegido = opcion.c;
      const lejos = (n) => Math.min(...[n, ...(n.alternos ?? [])].map((q) => (dentro(q, elegido.pts) ? 0 : distanciaAlContorno(q, elegido.pts))));
      const nodo = vista.intersecciones.reduce((a, b) => (lejos(b) < lejos(a) ? b : a));
      const fuera = lejos(nodo) > alcance;
      // En un cruce que ya tiene su columna manda la lectura del cruce: el rótulo solo suma lo que
      // está fuera de los cruces o en un cruce vacío (placa en L más larga que una columna).
      if (!fuera && columnas.some((col) => col.nodo === nodo || col.otros.includes(nodo))) continue;
      columnas.push({contorno: elegido, nodo, otros: [], d: lejos(nodo), rotulo: r.texto, fuera});
    }
  }
  return columnas.map(({contorno, nodo, otros, rotulo, fuera}) => {
    const {caja, pts} = contorno;
    const b = (caja.x1 - caja.x0) / k, h = (caja.y1 - caja.y0) / k;
    const rect = Math.abs(contorno.area / k ** 2 - b * h) < 0.02 * b * h && pts.length === 4;
    return {
      x: (caja.x0 + caja.x1) / 2 / k, y: (caja.y0 + caja.y1) / 2 / k,
      b: Math.round(b * 100) / 100, h: Math.round(h * 100) / 100,
      area: Math.round((contorno.area / k ** 2) * 10000) / 10000,
      forma: rect ? "rectangular" : pts.length === 4 ? "trapecio" : formaDeContorno(pts),
      eje: nodo.ejes.slice().sort().join("/"),
      ...(otros.length ? {tambienEn: otros.map((o) => o.ejes.slice().sort().join("/"))} : {}),
      nodo: {x: nodo.x / k, y: nodo.y / k},
      capas: [contorno.capa],
      // Rotulada por el ingeniero; fuera de un cruce, el eje es el del cruce más cercano.
      ...(rotulo ? {rotulo} : {}), ...(fuera ? {fueraDeCruce: true} : {}),
      contorno: pts.map((p) => ({x: p.x / k, y: p.y / k})),
    };
  });
}

// Rótulos de columnas y placas en la vista: «PL 1», «PL-2», «C3», «CT1» (no «P1», que en
// arquitectura es una puerta).
export function rotulosDeElementos(items, vista) {
  const lista = [];
  for (const it of items) {
    if (it.tipo !== "texto" || !it.centro) continue;
    const m = /^\s*(PL|CT|C)\s*-?\s*(\d{1,2})\s*$/i.exec(it.texto ?? "");
    if (!m) continue;
    const {x, y} = it.centro;
    if (x < vista.caja.x0 || x > vista.caja.x1 || y < vista.caja.y0 || y > vista.caja.y1) continue;
    lista.push({texto: `${m[1].toUpperCase()}${m[2]}`, prefijo: m[1].toUpperCase(), centro: it.centro});
  }
  return lista;
}

// Postes en los cruces: contornos chicos (de 0.12 a 0.24 m) justo en cruces de ejes, en una vista
// sin columnas de concreto (ILO 11: estructura metálica con postes de 0.15x0.15). No son columnas
// del pórtico; se informan como dudosos para que el ingeniero diga qué estructura es.
export function postesEnVista(items, vista, k = 1) {
  const tol = 0.06 * k, lista = [];
  const chicos = contornos(items, k).filter((c) => Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0) < 0.245 * k
    && c.caja.x0 <= vista.caja.x1 && c.caja.x1 >= vista.caja.x0 && c.caja.y0 <= vista.caja.y1 && c.caja.y1 >= vista.caja.y0);
  for (const nodo of vista.intersecciones) {
    const c = chicos.find((x) => dentro(nodo, x.pts) || distanciaAlContorno(nodo, x.pts) <= tol);
    if (!c) continue;
    const eje = nodo.ejes.slice().sort().join("/");
    if (lista.some((p) => p.eje === eje)) continue;
    lista.push({eje, x: (c.caja.x0 + c.caja.x1) / 2 / k, y: (c.caja.y0 + c.caja.y1) / 2 / k,
      b: Math.round(((c.caja.x1 - c.caja.x0) / k) * 100) / 100, h: Math.round(((c.caja.y1 - c.caja.y0) / k) * 100) / 100, capa: c.capa});
  }
  return lista;
}

// Columnetas de confinamiento: contornos chicos en capas estructurales fuera de los
// cruces (sin repetir las copias superpuestas). Devuelve su geometría en metros.
export function columnetasEnVista(items, vista, columnas, k = 1) {
  const lista = [];
  for (const c of contornos(items, k)) {
    if (!CAPAS_ESTRUCTURA.test(c.capa)) continue;
    // Una columneta mide a lo sumo 0.45 m (0.13x0.64 es un tramo de viga o de muro).
    if (Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0) > 0.45 * k) continue;
    if (c.caja.x0 < vista.caja.x0 || c.caja.x1 > vista.caja.x1 || c.caja.y0 < vista.caja.y0 || c.caja.y1 > vista.caja.y1) continue;
    const x = (c.caja.x0 + c.caja.x1) / 2 / k, y = (c.caja.y0 + c.caja.y1) / 2 / k;
    if (columnas.some((col) => Math.abs(col.x - x) < col.b / 2 + 0.02 && Math.abs(col.y - y) < col.h / 2 + 0.02)) continue;
    if (lista.some((o) => Math.abs(o.x - x) < 0.06 && Math.abs(o.y - y) < 0.06)) continue;
    lista.push({
      x, y, b: Math.round(((c.caja.x1 - c.caja.x0) / k) * 100) / 100, h: Math.round(((c.caja.y1 - c.caja.y0) / k) * 100) / 100,
      contorno: c.pts.map((p) => ({x: p.x / k, y: p.y / k})),
    });
  }
  return lista;
}

// Espesor del alma de una sección en L o T de lados b x h y área A: A = t(b + h - t).
export function espesorDeSeccion({forma, b, h, area, contorno}) {
  if (forma === "rectangular" || forma === "trapecio") return Math.min(b, h);
  // U, C o irregular: por el perímetro, que cuenta el hueco (en L y T da lo mismo que b + h).
  if ((forma === "U" || forma === "irregular") && contorno?.length >= 6) return Math.round(espesorDeContorno(contorno, 1, Math.min(b, h)) * 100) / 100;
  const s = b + h, disc = s * s - 4 * area;
  return disc > 0 ? Math.round(((s - Math.sqrt(disc)) / 2) * 100) / 100 : Math.min(b, h);
}

// Placa o columna, como nombra el ingeniero (módulos 3, 09 y 14):
// - placa (PL): cada ala mide al menos 3 veces el espesor (L 0.90x0.90 y 1.50x1.00 de 0.30),
//   o el ala larga 4 veces o más (L 1.50x0.50 de 0.25, módulos 1 y 9 de VINCHOS);
//   en rectangulares, el lado largo es 4 veces el corto o más;
// - columna T (CT): T cuyas alas no llegan a placa (T 1.00x0.60x0.30);
// - columna (C): el resto (L 0.40x0.40 o 0.50x0.60, rectangulares).
export function claseDeSeccion(c) {
  const t = espesorDeSeccion(c);
  const corto = Math.min(c.b, c.h), largo = Math.max(c.b, c.h);
  if (c.forma === "rectangular" || c.forma === "trapecio") return largo >= 4 * corto - 1e-6 ? {clase: "placa", prefijo: "PL", espesor: t} : {clase: "columna", prefijo: "C", espesor: t};
  if (corto >= 3 * t - 0.02) return {clase: "placa", prefijo: "PL", espesor: t};
  // Ala larga de 4 espesores o más también es placa (VINCHOS: L 1.50x0.50 y L 1.00x0.50 de 0.25
  // son PL; la L 1.00x0.60 de 0.30 y la T 1.00x0.60 de 0.30 siguen siendo columnas).
  if (largo >= 4 * t - 0.02) return {clase: "placa", prefijo: "PL", espesor: t};
  if (c.forma === "T") return {clase: "columna", prefijo: "CT", espesor: t};
  return {clase: "columna", prefijo: "C", espesor: t};
}

// Tipos de columna (C1, CT1, PL1…): misma forma y medidas (redondeadas a 1 cm),
// sin importar la orientación ni el espejo. Se numera por clase.
export function tiposDeColumna(columnas) {
  // Medidas al módulo de 5 cm y área al centésimo, como el ingeniero arma su cuadro: una lectura
  // de 0.32x0.30 o una L con 0.004 m² de diferencia no es otro tipo de columna.
  const mod = (v) => (Math.round(v / 0.05) * 0.05).toFixed(2);
  const firma = (c) => `${c.forma}:${[c.b, c.h].sort((p, q) => p - q).map(mod).join("x")}${c.forma === "rectangular" ? "" : `:${c.area.toFixed(2)}`}`;
  const tipos = new Map();
  for (const c of columnas) {
    const key = firma(c);
    Object.assign(c, claseDeSeccion(c));
    if (!tipos.has(key)) tipos.set(key, {forma: c.forma, b: Number(mod(Math.max(c.b, c.h))), h: Number(mod(Math.min(c.b, c.h))), area: c.area, clase: c.clase, prefijo: c.prefijo, espesor: c.espesor, cantidad: 0, ejes: [], x: c.x, y: c.y});
    const t = tipos.get(key);
    t.cantidad++;
    t.ejes.push(c.eje);
    if (c.y > t.y + 0.3 || (Math.abs(c.y - t.y) <= 0.3 && c.x < t.x)) Object.assign(t, {x: c.x, y: c.y});
  }
  // Las más repetidas primero; a igual cantidad, en orden de lectura de la planta
  // (de arriba hacia abajo, de izquierda a derecha), como numera el expediente.
  const lectura = (a, b) => (Math.abs(a.y - b.y) > 0.3 ? b.y - a.y : a.x - b.x);
  const lista = [...tipos.entries()].sort((a, b) => b[1].cantidad - a[1].cantidad || lectura(a[1], b[1]));
  const contador = {};
  // Si el ingeniero rotuló el tipo (PL 1, C2) y el rótulo es de su clase, se respeta su nombre; los demás
  // se numeran sin repetir esos nombres.
  const deSuClase = (r, t) => (t.clase === "placa" ? /^PL\d/.test(r) : /^(C|CT)\d/.test(r));
  const rotuloDe = new Map();
  for (const [key, t] of lista) {
    const rs = new Set(columnas.filter((c) => firma(c) === key && c.rotulo).map((c) => c.rotulo));
    const r = rs.size === 1 ? [...rs][0] : null;
    if (r && deSuClase(r, t) && ![...rotuloDe.values()].includes(r)) rotuloDe.set(key, r);
  }
  const usados = new Set(rotuloDe.values());
  lista.forEach(([key, t]) => {
    if (rotuloDe.has(key)) { t.tipo = rotuloDe.get(key); return; }
    do { contador[t.prefijo] = (contador[t.prefijo] ?? 0) + 1; } while (usados.has(`${t.prefijo}${contador[t.prefijo]}`));
    t.tipo = `${t.prefijo}${contador[t.prefijo]}`;
  });
  const porFirma = new Map(lista);
  columnas.forEach((c) => { c.tipo = porFirma.get(firma(c)).tipo; });
  return lista.map(([, t]) => t);
}

// Postes de una estructura liviana → columnas de concreto con la sección que indicó el ingeniero
// («columnas de 0.25x0.25 en los cruces»): mismas posiciones y ejes, contorno centrado en el poste.
export function columnasDesdePostes(postes = [], {b, h}) {
  const columnas = postes.map((p) => ({
    x: p.x, y: p.y, b, h, area: b * h, forma: "rectangular", eje: p.eje, nodo: {x: p.x, y: p.y}, capas: [p.capa ?? "0"],
    contorno: [{x: p.x - b / 2, y: p.y - h / 2}, {x: p.x + b / 2, y: p.y - h / 2}, {x: p.x + b / 2, y: p.y + h / 2}, {x: p.x - b / 2, y: p.y + h / 2}],
    desdePoste: true,
  }));
  columnas.sort((p, q) => (Math.abs(p.y - q.y) > 0.3 ? p.y - q.y : p.x - q.x));
  columnas.forEach((c, i) => { c.id = `C${i + 1}`; });
  return {columnas, tipos: tiposDeColumna(columnas)};
}

// Lectura completa de una vista: ejes, columnas y tipos.
export function leerVista(items, vista, k = 1) {
  const columnas = columnasEnVista(items, vista, k);
  // Orden de lectura de abajo hacia arriba e izquierda a derecha; id por posición.
  columnas.sort((p, q) => (Math.abs(p.y - q.y) > 0.3 ? p.y - q.y : p.x - q.x));
  columnas.forEach((c, i) => { c.id = `C${i + 1}`; });
  const conTarrajeo = quitarTarrajeo(columnas);
  const tipos = tiposDeColumna(columnas);
  const ejes = vista.ejes.map((e) => ({nombre: e.nombre, p: {x: e.p.x / k, y: e.p.y / k}, q: {x: e.q.x / k, y: e.q.y / k}, inclinado: (() => { const a = Math.abs(Math.atan2(e.q.y - e.p.y, e.q.x - e.p.x)) % (Math.PI / 2); return Math.min(a, Math.PI / 2 - a) > 0.01; })()})); // > 0.6°: un trazo apenas torcido no es eje inclinado
  // Bloque de cada columna: una junta sísmica separa el módulo en edificios distintos.
  bloquesDeColumnas({ejes, columnas}).forEach((b, i) => { columnas[i].bloque = b; });
  return {
    titulo: vista.titulo,
    ejes,
    columnas, tipos,
    ...(conTarrajeo ? {tarrajeo: conTarrajeo} : {}), // columnas dibujadas con su tarrajeo, ya descontado
    listaColumnetas: columnetasEnVista(items, vista, columnas, k),
    get columnetas() { return this.listaColumnetas.length; },
    // Solo sin columnas: lo que hay en los cruces, dudoso (postes de una estructura liviana).
    ...(columnas.length ? {} : {postes: postesEnVista(items, vista, k)}),
  };
}
