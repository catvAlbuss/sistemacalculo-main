import {ladosDe, ladosGirados} from "../analisis/orientacionColumna.js";
import {bloquesDeColumnas} from "./bloques.js";
import {quitarTarrajeo} from "./tarrajeo.js";
import {contornosDeLineas} from "./contornosDeLineas.js";
import {cercanos, centroDe, puntosDeEje, puntosDeLinea, puntosDeTrazo, puntosPQ} from "./indicePuntos.js";
// Lector "global" de planos de arquitectura: explota bloques anidados, encuentra
// los ejes con su nombre (burbujas 8, 10, Y´, Z´… incluso inclinados), separa las
// vistas del archivo (cada planta con su grilla) y reconoce columnas como los
// contornos cerrados que caen en las intersecciones de ejes, sin depender del
// nombre de la capa. Todo en unidades del dibujo; el escalado lo hace quien llama.

// Capas que nunca son columna aunque tengan contornos chicos en un eje.
export const CAPAS_NO_COLUMNA = /mobil|equip|mueble|puerta|ventana|vano|texto|text|cota|acot|dim|aparato|sanit|indicador|area|piso|achur|hatch|textur|eje|axis|corte|elevaci|proyecc|techo|tabique|muro|wall|drywall|durlock|yeso|cuadro|detalle|vereda|jard|calle|terreno|celosi|junta|niveles?$/i;
const CAPAS_EJE = /eje|axis|grid/i;
const CAPAS_ESTRUCTURA = /col|placa|estruc/i;
// Rótulo de eje: 1-3 caracteres alfanuméricos, con una o dos primas opcionales (Y´, A', Z´´).
const ROTULO_EJE = /^[A-Za-z0-9]{1,3}\s*(?:[´'`’]{1,2}|")?$/;
// Burbuja de eje: círculo en una capa de ejes o dentro de un bloque de eje (módulo 6 de
// VINCHOS: bloque "EJE" insertado en la capa TEXTOS).
const esDeEje = (it) => CAPAS_EJE.test(it.capa) || /(^|\/)[^/]*(eje|axis|grid)[^/]*$/i.test(it.bloque ?? "");
// "05" y "5" son el mismo eje (un arquitecto numera con cero, el ingeniero no).
const nombreDeRotulo = (t) => t.replace(/\s+/g, "").replace(/"/g, "´´").replace(/[`’']/g, "´").replace(/^0+(?=\d)/, "");
const ACABADO_DE_PISO = /^\s*(base\s+)?pisos?\s*(:|de\s+(cemento|porcel|cer[aá]mic|madera|concreto|granito|loseta|vin[ií]l|adoqu|terrazo)|acabado)|^\s*inicio de piso/i;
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

// Tramos curvos de una entidad como listas de puntos (cada 15° o menos): ARC y ELLIPSE por la curva del visor;
// en una polilínea, cada segmento con abultamiento (bulge = tan(ángulo/4)).
function tramosCurvos(entity, tipo) {
  const validos = (l) => (l ?? []).filter((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y));
  if (tipo === "ARC" || tipo === "ELLIPSE") {
    let pts = [];
    try { pts = validos(entity._geo?.getPoints?.(24)); } catch { pts = []; }
    return pts.length >= 3 ? [pts] : [];
  }
  const vs = entity._geo?.vertices;
  if (!Array.isArray(vs) || !vs.some((v) => Math.abs(v?.bulge ?? 0) > 1e-6)) return [];
  // La polilínea entera con sus curvas: reemplaza a la de tramos rectos (mismo id).
  const pts = [{x: vs[0].x, y: vs[0].y}], n = entity.closed ? vs.length : vs.length - 1;
  for (let i = 0; i < n; i++) {
    const a = vs[i], b = vs[(i + 1) % vs.length], g = a.bulge ?? 0, dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(g) < 1e-6 || Math.hypot(dx, dy) < 1e-9) { pts.push({x: b.x, y: b.y}); continue; }
    const total = 4 * Math.atan(g), h = (1 - g * g) / (4 * g), c = {x: (a.x + b.x) / 2 - dy * h, y: (a.y + b.y) / 2 + dx * h};
    const r = Math.hypot(a.x - c.x, a.y - c.y), a0 = Math.atan2(a.y - c.y, a.x - c.x), k = Math.max(3, Math.ceil(Math.abs(total) / (Math.PI / 12)));
    for (let j = 1; j <= k; j++) pts.push({x: c.x + r * Math.cos(a0 + (total * j) / k), y: c.y + r * Math.sin(a0 + (total * j) / k)});
  }
  return [pts];
}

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
// curvas: arreglo donde dejar los arcos, las elipses y los tramos curvos de las polilíneas, ya muestreados
// ({tipo: "poli", capa, puntos}). La lectura no los usa (son giros de puerta), pero en los detalles son el
// doblez de las varillas: sin ellos un estribo queda en rayas sueltas.
export function aplanarModelo(entidades, {capasApagadas = new Set(), achurados = null, cotas = null, curvas = null} = {}) {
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
      if (curvas) {
        const c = entity?.color?.colorIndex;
        for (const pts of tramosCurvos(entity, tipo)) curvas.push({tipo: "poli", capa, puntos: pts.map((q) => aplicar(m, q)), bloque: ruta, ...(tipo === "ARC" || tipo === "ELLIPSE" ? {} : {completa: true}), id: ids ? `${ids}/${entity.objectId ?? ""}` : entity.objectId, ...(Number.isInteger(c) && c !== 256 && c !== 0 ? {color: c} : {})});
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
  // Si de la burbuja ya sale su eje derecho, apuntando al centro, el trazo diagonal es otra cosa: la flecha de una
  // marca de elevación junto a la burbuja corría el eje 1 de ILO 9 medio metro, con su columna y su ventana.
  const suEje = mejor && cercanos(banderas, puntosDeTrazo, c.centro, c.radio * 1.6).some((it) => {
    const [p, q] = it.puntos, l = dist(p, q); if (l < c.radio * 2 || Math.min(dist(p, c.centro), dist(q, c.centro)) > c.radio * 1.6) return false;
    const ang = Math.abs(Math.atan2(q.y - p.y, q.x - p.x)) % (Math.PI / 2);
    return Math.min(ang, Math.PI / 2 - ang) < 0.035 && Math.abs((q.x - p.x) * (c.centro.y - p.y) - (q.y - p.y) * (c.centro.x - p.x)) / l <= 0.2 * c.radio;
  });
  return mejor && !suEje ? mejor.punta : c.centro;
}

// Eje dibujado como una sola polilínea con su quiebre (I y J de ILO 1: 3 puntos): sus tramos sueltos.
// Si ninguna capa del plano es de ejes (todo en una), vale el quiebre de cualquiera.
const conQuiebresSueltos = (items) => {
  const hayCapa = items.some((it) => CAPAS_EJE.test(it.capa));
  return items.concat(items.filter((it) => it.tipo === "poli" && !it.cerrada && (it.puntos.length === 3 || it.puntos.length === 4) && (!hayCapa || CAPAS_EJE.test(it.capa)))
    .flatMap((it) => it.puntos.slice(1).map((q, i) => ({tipo: "linea", capa: it.capa, bloque: it.bloque, puntos: [it.puntos[i], q]}))));
};

// quiebres: también las burbujas corridas con un trazo diagonal corto (junta sísmica). Solo para saber
// qué ejes existen y no se leyeron (ejesSinLeer): las láminas aún no dibujan dos ejes a 5 cm.
function burbujas(items, quiebres = false) {
  const textos = items.filter((it) => it.tipo === "texto" && ROTULO_EJE.test(it.texto));
  const circulos = items.filter((it) => it.tipo === "circulo" && esDeEje(it) && it.radio > 0);
  circulos.push(...burbujasPorForma(items, textos, quiebres));
  // Ni un círculo de eje en todo el plano: el rótulo va suelto en la punta de la línea.
  // Si hay círculos con su letra que no se reconocieron, son burbujas en una capa de nombre ajeno: las
  // resuelve la red (capasPorForma), que además aparta muebles y pisos.
  if (!circulos.length) return items.some((c) => c.tipo === "circulo" && c.radio > 0 && !CAPAS_NO_BURBUJA.test(c.capa) && cercanos(textos, centroDe, c.centro, c.radio).length) ? [] : rotulosSueltos(items, textos);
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
  const trazos = items.filter((it) => it.tipo === "linea" || (it.tipo === "poli" && (it.puntos.length === 2 || ejeEnPolilinea(it))))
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
  // Símbolo de burbuja con su mira: cuatro rayitas que salen del borde en cruz. El eje empieza en una de ellas con un
  // trazo más corto que el radio pedido (VINCHOS 10 con todo en una capa). La marca de elevación solo tiene dos.
  const rayas = items.filter((it) => (it.tipo === "linea" || it.tipo === "poli") && it.puntos.length === 2).map((it) => ({p: it.puntos[0], q: it.puntos[1]}));
  const conMira = (c) => {
    const lados = new Set();
    for (const {p, q} of cercanos(rayas, puntosPQ, c.centro, c.radio * 1.35)) {
      const [cerca, lejos] = dist(p, c.centro) <= dist(q, c.centro) ? [p, q] : [q, p], d = dist(lejos, c.centro);
      if (dist(cerca, c.centro) < c.radio * 0.5 || d < c.radio * 1.15 || d > c.radio * 2.5) continue;
      const x = lejos.x - c.centro.x, y = lejos.y - c.centro.y, lado = Math.round(Math.atan2(y, x) / (Math.PI / 2));
      if (Math.min(Math.abs(x), Math.abs(y)) < 0.12 * c.radio && Math.min(Math.abs(cerca.x - c.centro.x), Math.abs(cerca.y - c.centro.y)) < 0.12 * c.radio) lados.add((lado + 4) % 4);
    }
    return lados.size === 4;
  };
  // Marca de corte: dos trazos del mismo largo que salen de los costados del círculo y se juntan en una punta fuera de él (la
  // flecha que dice hacia dónde se mira). Su letra no es un eje aunque la línea del corte cruce toda la planta.
  const enCorte = (c) => {
    const lados = cercanos(rayas, puntosPQ, c.centro, c.radio * 2.6).flatMap(({p, q}) => [[p, q], [q, p]]).filter(([punta, pie]) => {
      const d = dist(punta, c.centro), e = dist(pie, c.centro);
      return d > 1.15 * c.radio && d < 2.6 * c.radio && e > 1.15 * c.radio && e < 3 * c.radio && dist(punta, pie) > 1.3 * c.radio;
    });
    return lados.some(([a, p], i) => lados.slice(i + 1).some(([b, q]) => dist(a, b) < 0.08 * c.radio && dist(p, q) > 2 * c.radio && Math.abs(dist(a, p) - dist(b, q)) < 0.15 * dist(a, p)
      && dist({x: (p.x + q.x) / 2, y: (p.y + q.y) / 2}, c.centro) < 0.35 * c.radio));
  };
  return candidatos.filter((c) => (conTrazo.has(c) || apuntada(c) || conMira(c)) && !enCorte(c));
}

// Ejes rotulados sin círculo: la letra o el número va en la prolongación de una línea larga (≥ 8 alturas
// de letra), a no más de 4 alturas de su punta. Una marca suelta junto a un muro también cumple eso: solo
// valen los rótulos que forman fila (3 o más distintos, con líneas paralelas y puntas alineadas).
// Centro aproximado de un texto a partir de su punto de inserción (ancla 1–9 del MTEXT; 7: base izquierda).
function centroDeTexto(t) {
  if (!t.ancla || !(t.alto > 0)) return t.centro;
  const w = 0.7 * t.alto * String(t.texto).trim().length, dx = ((t.ancla - 1) % 3) - 1, dy = Math.floor((t.ancla - 1) / 3) - 1, a = ((t.rot ?? 0) * Math.PI) / 180;
  const x = (-dx * w) / 2, y = (dy * t.alto) / 2;
  return {x: t.centro.x + x * Math.cos(a) - y * Math.sin(a), y: t.centro.y + x * Math.sin(a) + y * Math.cos(a)};
}
// Letra de una marca de corte o de elevación (A-A, B-B): tiene al lado los trazos de su flecha, en una capa de cortes o
// en diagonal. Sin círculos se confundía con un eje y ganaba a los ejes de verdad (VINCHOS 6 y 10).
const CAPAS_CORTE = /corte|secci|elevaci/i;
function letrasDeEje(letras, items, conEje) {
  const flechas = items.filter((it) => (it.tipo === "linea" || it.tipo === "poli") && it.puntos.length <= 5);
  return letras.filter((t) => conEje.has(t) || !cercanos(flechas, puntosDeTrazo, t.centro, 2.5 * t.alto).some((it) => {
    const p = it.puntos[0], q = it.puntos.at(-1), l = dist(p, q);
    if (Math.min(dist(p, t.centro), dist(q, t.centro)) > 2.5 * t.alto) return false;
    if (CAPAS_CORTE.test(it.capa) || CAPAS_CORTE.test(it.bloque ?? "")) return true;
    const a = Math.abs(Math.atan2(q.y - p.y, q.x - p.x)) % (Math.PI / 2);
    return it.puntos.length === 2 && l > t.alto && l < 6 * t.alto && Math.min(a, Math.PI / 2 - a) > 0.5;
  }));
}
// Rótulos con su trazo en la capa de ejes, aunque el trazo sea corto (el arquitecto solo dibuja la punta del eje).
function rotulosConEje(items, letras) {
  const trazos = items.filter((it) => (it.tipo === "linea" || ejeEnPolilinea(it)) && esDeEje(it)).map((it) => ({p: it.puntos[0], q: it.puntos.at(-1), capa: it.capa}));
  const salida = [], banderas = trazos.map((l) => ({puntos: [l.p, l.q]}));
  // La mira de la burbuja sin su círculo: rayitas de eje por los cuatro lados de la letra. Su centro es el de la burbuja.
  const mira = (c, a) => {
    const r = cercanos(trazos, puntosPQ, c, 2 * a).filter((l) => dist(l.p, l.q) < a).map((l) => ({m: {x: (l.p.x + l.q.x) / 2, y: (l.p.y + l.q.y) / 2}, h: Math.abs(l.p.y - l.q.y) < 0.1 * dist(l.p, l.q), v: Math.abs(l.p.x - l.q.x) < 0.1 * dist(l.p, l.q)}));
    const V = r.filter((x) => x.v).map((x) => x.m), H = r.filter((x) => x.h).map((x) => x.m);
    if (V.length < 2 || H.length < 2) return null;
    const medio = (l, e) => (Math.min(...l.map((p) => p[e])) + Math.max(...l.map((p) => p[e]))) / 2, o = {x: medio(V, "x"), y: medio(H, "y")};
    const lados = [V.some((p) => p.y > o.y + 0.5 * a), V.some((p) => p.y < o.y - 0.5 * a), H.some((p) => p.x > o.x + 0.5 * a), H.some((p) => p.x < o.x - 0.5 * a)];
    return lados.every(Boolean) && V.every((p) => Math.abs(p.x - o.x) < 0.3 * a) && H.every((p) => Math.abs(p.y - o.y) < 0.3 * a) ? o : null;
  };
  for (const t of letras) {
    const a = t.alto, c = centroDeTexto(t); let mejor = null;
    const enMira = mira(c, a);
    if (enMira) { salida.push({texto: t, centro: enMira, radio: a, nombre: nombreDeRotulo(t.texto), capa: "eje", sinCirculo: true}); continue; }
    for (const l of cercanos(trazos, puntosPQ, c, 3 * a)) {
      const largo = dist(l.p, l.q); if (largo < 2 * a) continue;
      const [cerca, lejos] = dist(l.p, c) <= dist(l.q, c) ? [l.p, l.q] : [l.q, l.p];
      const u = {x: (lejos.x - cerca.x) / largo, y: (lejos.y - cerca.y) / largo}, v = {x: c.x - cerca.x, y: c.y - cerca.y};
      const atras = -(u.x * v.x + u.y * v.y), perp = Math.abs(u.x * v.y - u.y * v.x);
      if (atras < 0 || atras > 3 * a || perp > 0.9 * a) continue; // sin saber el ancla, el texto se toma por su esquina
      if (!mejor || atras + perp < mejor.nota) mejor = {nota: atras + perp, atras, punta: cerca, u, capa: l.capa};
    }
    if (mejor) salida.push({texto: t, centro: {x: mejor.punta.x - mejor.u.x * mejor.atras, y: mejor.punta.y - mejor.u.y * mejor.atras}, radio: a, nombre: nombreDeRotulo(t.texto), capa: mejor.capa, sinCirculo: true});
    else {
      // Solo la cruz de la burbuja o el quiebre en diagonal que la une con su eje: el rótulo marca el extremo del eje.
      const junto = cercanos(trazos, puntosPQ, c, 2 * a).find((l) => Math.min(dist(l.p, c), dist(l.q, c)) <= 2 * a);
      if (!junto) continue;
      const centro = anclaDeBandera({centro: c, radio: a}, banderas);
      salida.push({texto: t, centro, ...(centro === c ? {} : {corrida: true}), radio: a, nombre: nombreDeRotulo(t.texto), capa: junto.capa, sinCirculo: true, dudoso: true});
    }
  }
  return salida;
}
function rotulosSueltos(items, textos) {
  let letras = textos.filter((t) => t.alto > 0 && /^\s*([A-Za-z]|\d{1,2})\s*(?:[´'`’]{1,2}|")?\s*$/.test(t.texto));
  if (letras.length < 4) return [];
  const todos = rotulosConEje(items, letras), conEje = todos.filter((b) => !b.dudoso);
  // Con 4 rótulos o más en la punta de un trazo de la capa de ejes, esos son los ejes: no hace falta que formen fila.
  if (new Set(conEje.map((b) => b.nombre)).size >= 4) return conEje;
  const enGrilla = rotulosEnGrilla(items, letras, conEje);
  return new Set(enGrilla.map((b) => b.nombre)).size >= 4 || todos.length < 4 ? enGrilla : todos;
}
function rotulosEnGrilla(items, letras, conEje) {
  letras = letrasDeEje(letras, items, new Set(conEje.map((b) => b.texto)));
  if (letras.length < 4) return [];
  const minimo = Math.min(...letras.map((t) => t.alto));
  const lineas = items.filter((it) => it.tipo === "linea" || (it.tipo === "poli" && it.puntos.length === 2)).map((it) => ({p: it.puntos[0], q: it.puntos.at(-1), capa: it.capa, eje: esDeEje(it)}))
    .filter((l) => dist(l.p, l.q) >= (l.eje ? 3 : 8) * minimo);
  const posibles = [];
  for (const t of letras) {
    const a = t.alto; let mejor = null;
    for (const l of cercanos(lineas, puntosPQ, t.centro, 4 * a)) {
      const largo = dist(l.p, l.q); if (largo < (l.eje ? 3 : 8) * a) continue;
      const [cerca, lejos] = dist(l.p, t.centro) <= dist(l.q, t.centro) ? [l.p, l.q] : [l.q, l.p];
      const u = {x: (lejos.x - cerca.x) / largo, y: (lejos.y - cerca.y) / largo}, v = {x: t.centro.x - cerca.x, y: t.centro.y - cerca.y};
      const atras = -(u.x * v.x + u.y * v.y), perp = Math.abs(u.x * v.y - u.y * v.x);
      if (atras < -0.3 * a || atras > 4 * a || perp > 1.2 * a) continue; // el texto se ancla en su esquina
      const nota = atras + perp - (l.eje ? 10 * a : 0);
      if (!mejor || nota < mejor.nota) mejor = {nota, punta: cerca, u, capa: l.capa, texto: t};
    }
    if (mejor) posibles.push({...mejor, nombre: nombreDeRotulo(t.texto), alto: a});
  }
  const fila = (b) => new Set(posibles.filter((o) => Math.abs(o.alto - b.alto) < 0.2 * b.alto && o.u.x * b.u.x + o.u.y * b.u.y > 0.999
    && Math.abs((o.punta.x - b.punta.x) * b.u.x + (o.punta.y - b.punta.y) * b.u.y) < 3 * b.alto).map((o) => o.nombre)).size;
  // Una dirección con 3 ejes o más confirma a la otra, que puede tener solo 2.
  const firmes = posibles.filter((b) => fila(b) >= 3);
  const enFila = posibles.filter((b) => firmes.includes(b) || (fila(b) === 2 && firmes.some((o) => Math.abs(o.u.x * b.u.x + o.u.y * b.u.y) < 0.1 && Math.abs(o.alto - b.alto) < 0.2 * b.alto)));
  const conLinea = new Set(enFila.map((b) => b.texto));
  return rotulosEnfrentados(letras).filter((b) => !conLinea.has(b.texto)).concat(enFila.map((b) => ({centro: {x: b.punta.x - b.u.x * b.alto, y: b.punta.y - b.u.y * b.alto}, radio: b.alto, nombre: b.nombre, capa: b.capa, sinCirculo: true})));
}

// Rótulos sin círculo ni línea: la misma fila de letras repetida en los dos bordes de la planta (A B C D
// arriba y A B C D abajo, cada una frente a la suya). Con 3 parejas o más, o 2 que cruzan a otras 2, es la grilla.
function rotulosEnfrentados(letras) {
  const parejas = [];
  letras.forEach((a, i) => letras.slice(i + 1).forEach((b) => {
    if (nombreDeRotulo(a.texto) !== nombreDeRotulo(b.texto) || Math.abs(a.alto - b.alto) > 0.2 * a.alto) return;
    const dx = Math.abs(a.centro.x - b.centro.x), dy = Math.abs(a.centro.y - b.centro.y), t = 0.6 * a.alto;
    if (Math.max(dx, dy) < 12 * a.alto || Math.min(dx, dy) > t) return;
    const [p, q] = (dx > dy ? a.centro.x < b.centro.x : a.centro.y < b.centro.y) ? [a, b] : [b, a];
    // De las copias de la planta en la misma hoja cuenta la pareja más próxima.
    parejas.push({d: Math.max(dx, dy), p, q, nombre: nombreDeRotulo(a.texto), eje: dx > dy ? "x" : "y"});
  }));
  parejas.sort((a, b) => a.d - b.d);
  const tomado = new Set(), propias = parejas.filter((m) => { const k = [m.p, m.q].map((t) => `${letras.indexOf(t)}${m.eje}`); if (k.some((x) => tomado.has(x))) return false; k.forEach((x) => tomado.add(x)); return true; });
  const valen = new Set(), dudosas = [], firmes = [];
  for (const m of propias) {
    const t = 1.5 * m.p.alto, fila = propias.filter((o) => o.eje === m.eje && Math.abs(o.p.centro[m.eje] - m.p.centro[m.eje]) < t && Math.abs(o.q.centro[m.eje] - m.q.centro[m.eje]) < t);
    const n = new Set(fila.map((o) => o.nombre)).size;
    if (n >= 3) firmes.push(m); else if (n === 2) dudosas.push(m);
  }
  // Con solo 2 ejes en una dirección, valen si cruzan a los de la otra (módulos de 2 x 2 ejes).
  const corta = (a, b) => { const o = b.eje; return a.eje !== o && a.p.centro[o] > b.p.centro[o] && a.p.centro[o] < b.q.centro[o] && b.p.centro[a.eje] > a.p.centro[a.eje] && b.p.centro[a.eje] < a.q.centro[a.eje]; };
  for (const m of [...firmes, ...dudosas.filter((d) => new Set([...firmes, ...dudosas].filter((o) => corta(d, o)).map((o) => o.nombre)).size >= 2)]) { valen.add(m.p); valen.add(m.q); }
  return [...valen].map((t) => ({centro: t.centro, radio: t.alto, nombre: nombreDeRotulo(t.texto), capa: t.capa, sinCirculo: true, texto: t}));
}

// Dirección del eje que sale de una burbuja suelta: el trazo de eje más largo que nace en ella.
const ejeEnPolilinea = (it) => {
  if (it.tipo !== "poli" || it.cerrada || it.puntos.length < 2) return false;
  const a = it.puntos[0], z = it.puntos.at(-1), l = dist(a, z);
  return l > 0 && it.puntos.every((p) => Math.abs((z.x - a.x) * (p.y - a.y) - (z.y - a.y) * (p.x - a.x)) / l < 0.002 * l);
};
function direccionSuelta(b, items) {
  // Burbuja corrida: su eje nace justo en la punta del quiebre. El de la columna gemela, al otro lado de
  // la junta, nace a 5 cm: tomarlo torcía el cruce.
  if (b.corrida) {
    const punta = cercanos(items, puntosDeLinea, b.centro, 0.05 * b.radio).filter((it) => it.tipo === "linea" && it.puntos.some((p) => dist(p, b.centro) < 0.05 * b.radio));
    const propio = punta.length ? direccionSuelta({...b, corrida: false}, punta) : null;
    if (propio) return propio;
  }
  let mejor = null;
  for (const it of cercanos(items, puntosDeEje, b.centro, b.radio * 1.6)) {
    const enEje = CAPAS_EJE.test(it.capa);
    // También la polilínea abierta y recta en una capa de ejes (el eje 09 de ILO 2: sin él se perdía la
    // última crujía, con sus columnas y sus muros).
    if (!(enEje || (b.capa && it.capa === b.capa)) || (it.tipo !== "linea" && !ejeEnPolilinea(it))) continue;
    const p = it.puntos[0], q = it.puntos.at(-1);
    const dp = dist(p, b.centro), dq = dist(q, b.centro);
    const cerca = Math.min(dp, dq), lejos = Math.max(dp, dq);
    // Menos de 6 r es la "bandera" de la burbuja (trazo diagonal del módulo 9), no el eje.
    if (cerca > b.radio * 1.6 || lejos < b.radio * 2) continue;
    // En una capa que no es de ejes (todo el plano en la capa 0) también hay muros junto a la burbuja: el
    // eje es el que apunta a su centro.
    if (!CAPAS_EJE.test(it.capa) && Math.abs((q.x - p.x) * (b.centro.y - p.y) - (q.y - p.y) * (b.centro.x - p.x)) / (dist(p, q) || 1) > 0.35 * b.radio) continue;
    if (!mejor || lejos > mejor.largo) mejor = {largo: lejos, hacia: dp < dq ? q : p};
  }
  // Solo hay un trazo corto y en diagonal (la bandera de un eje explotado en líneas): no dice hacia
  // dónde va el eje; se busca su otra burbuja en horizontal o vertical.
  if (mejor && mejor.largo < b.radio * 8) {
    const a = Math.abs(Math.atan2(mejor.hacia.y - b.centro.y, mejor.hacia.x - b.centro.x)) % (Math.PI / 2);
    if (Math.min(a, Math.PI / 2 - a) > 0.26) return null;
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
  const giro = giroDelDibujo(items);
  if (giro) { const ida = girador(-giro), vuelta = girador(giro); return detectarEjesNombrados(itemsGirados(items, -giro, ida), {quiebres}).map((e) => ejeGirado(e, vuelta)); }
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
      ...(lista[i].sinCirculo ? {sinBurbuja: true} : {}),
    });
  }
  lista.forEach((b, i) => {
    if (usados.has(i)) return;
    const dir = trazos[i];
    if (dir) ejes.push({nombre: b.nombre, p: b.centro, q: prolongarEje(b, dir.hacia, items), radio: b.radio, suelto: true, ...(b.sinCirculo ? {sinBurbuja: true} : {})});
  });
  return ejesDeDosNombres(ejes);
}

// Un eje rotulado distinto en cada punta: dos ejes sueltos sobre la misma recta y uno hacia el otro («A´» arriba y «80»
// abajo, un nombre que quedó de otra lámina). Es un solo eje si uno de los nombres se repite en otro eje paralelo, así que
// no puede ser el suyo, y el otro no; con dos nombres únicos no se adivina y quedan como estaban.
function ejesDeDosNombres(ejes) {
  const sueltos = ejes.filter((e) => e.suelto), u = (e) => unitario2(e.p, e.q), fuera = new Set();
  const lejos = (a, e, d) => Math.abs((a.x - e.p.x) * d.y - (a.y - e.p.y) * d.x);
  for (const a of sueltos) for (const b of sueltos) {
    if (a.nombre === b.nombre || fuera.has(a) || fuera.has(b) || Math.max(a.radio, b.radio) > 1.05 * Math.min(a.radio, b.radio)) continue;
    const da = u(a), db = u(b), l = dist(a.p, b.p);
    if (da.x * db.x + da.y * db.y > -0.999 || lejos(b.p, a, da) > 0.1 * a.radio || (b.p.x - a.p.x) * da.x + (b.p.y - a.p.y) * da.y <= 4 * a.radio) continue;
    const repetido = (e) => sueltos.some((o) => o !== e && o.nombre === e.nombre && Math.abs(u(o).x * da.x + u(o).y * da.y) > 0.999 && lejos(o.p, a, da) > a.radio && dist(o.p, e.p) < l); // más lejos es otra lámina
    if (repetido(a) || !repetido(b)) continue;
    fuera.add(b); delete a.suelto;
    Object.assign(a, {q: b.p, dp: da, dq: db});
  }
  return ejes.filter((e) => !fuera.has(e));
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
  // Hoja girada: se buscan los ejes y los títulos con la planta derecha y se devuelven en su sitio.
  const giro = giroDelDibujo(items);
  if (giro) {
    const ida = girador(-giro), vuelta = girador(giro);
    return detectarVistas(itemsGirados(items, -giro, ida)).map((v) => {
      const ejes = v.ejes.map((e) => ejeGirado(e, vuelta));
      return {...v, ejes, caja: cajaDe(ejes.flatMap((e) => [e.p, e.q])), intersecciones: v.intersecciones.map((n) => ({...n, ...vuelta(n), ...(n.alternos ? {alternos: n.alternos.map(vuelta)} : {})}))};
    });
  }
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
  const sinPalabra = items.filter((it) => it.tipo === "texto" && /m[oó]dulo|tanque|cisterna|caseta|bloque|pabell/i.test(it.texto) && it.texto.length > 6);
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
    const cerca = (t) => t.centro.x > caja.x0 - ancho * 0.3 && t.centro.x < caja.x1 + ancho * 0.3 && t.centro.y > caja.y0 - alto * 0.6 && t.centro.y < caja.y1;
    // «PISO: cemento pulido» es el acabado de un ambiente, no el título. Si debajo no hay otro, vale el rótulo grande
    // que nombra la obra («Tanque Cisterna - Módulo XV»), de letra al menos el doble que la del acabado.
    let candidatos = titulos.filter(cerca);
    if (candidatos.length && candidatos.every((t) => ACABADO_DE_PISO.test(t.texto))) {
      const letra = 2 * Math.max(...candidatos.map((t) => t.alto ?? 0)), grandes = sinPalabra.filter((t) => cerca(t) && t.centro.y < caja.y0 && (t.alto ?? 0) >= letra);
      if (grandes.length) candidatos = grandes;
    }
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
      caja, radio, ...(ejesRepetidos.length ? {ejesRepetidos} : {}), ...(indices.some((i) => ejes[i].sinBurbuja) ? {sinBurbuja: true} : {}),
    });
  }
  // Letras de corte (A-A, B-B) con su línea sobre la misma planta: forman una grilla pobre, con otra
  // burbuja, encima de la verdadera. Queda la de más ejes.
  const encima = (a, b) => {
    const w = Math.min(a.caja.x1, b.caja.x1) - Math.max(a.caja.x0, b.caja.x0), h = Math.min(a.caja.y1, b.caja.y1) - Math.max(a.caja.y0, b.caja.y0);
    return w > 0 && h > 0 && w * h >= 0.6 * (a.caja.x1 - a.caja.x0) * (a.caja.y1 - a.caja.y0);
  };
  for (let i = vistas.length - 1; i >= 0; i--) {
    const v = vistas[i];
    if (vistas.some((o) => o !== v && o.ejes.length >= 2 * v.ejes.length && !mismaBurbuja(o, v) && encima(v, o))) vistas.splice(i, 1);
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
// Capa de textos que de verdad lleva columnas: repite el contorno de tres o más ya leídas (el plano firmado de VINCHOS 10
// dibuja cada columna en su capa y otra vez en «.D1 Texto», y una placa solo en esta). Lo demás que lleve es un marco.
const CAPA_DE_TEXTO = /texto|text(?!ur)/i, SALVO_TEXTO = new RegExp(CAPAS_NO_COLUMNA_SALVO_MURO.source.replace("|texto|text", ""), "i");
const deTextoSolo = (capa) => CAPA_DE_TEXTO.test(capa) && !SALVO_TEXTO.test(capa);
function calcularContornos(items, k, largoMax) {
  const lista = [], enTexto = new Map();
  // Además de las polilíneas, los contornos que forman las líneas sueltas (deLineas).
  for (const it of [...items, ...contornosDeLineas(items, k, {largoMax: largoMax ?? 3.5, omitir: CAPAS_NO_COLUMNA_SALVO_MURO})]) {
    if (it.tipo !== "poli" || it.puntos.length < 3) continue;
    const texto = CAPAS_NO_COLUMNA_SALVO_MURO.test(it.capa);
    if (texto && !deTextoSolo(it.capa)) continue;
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
    // También en cualquier capa si es una L o T a escuadra de alma de placa (0.15 a 0.35 m): esa forma no la tiene un mueble.
    const placa = () => [6, 8].includes(pts.length) && esOrtogonal({pts}) && ((t) => t >= 0.145 && t <= 0.355)(espesorDeContorno(pts, k, 1));
    if (corto < 0.12 * k || (lado > (largoMax ?? (CAPAS_ESTRUCTURA.test(it.capa) ? 3.5 : 2.5)) * k && !(largoMax === null && cerrada && lado <= 3.5 * k && placa()))) continue;
    if (!cerrada && abertura > lado * 0.75) continue;
    if (!esSeccionPosible(pts, c, k)) continue;
    if (texto) { if (cerrada) enTexto.set(it.capa, [...(enTexto.get(it.capa) ?? []), {pts, caja: c, area: area(pts), capa: it.capa, muro: false}]); continue; }
    lista.push({pts, caja: c, area: area(pts), capa: it.capa, muro: CAPAS_MURO.test(it.capa), ...(it.deLineas ? {deLineas: true} : {})});
  }
  const leidos = lista.length, repite = (c) => lista.slice(0, leidos).some((q) => ["x0", "x1", "y0", "y1"].every((i) => Math.abs(q.caja[i] - c.caja[i]) < 0.01 * k));
  for (const suyos of enTexto.values()) {
    const nuevos = suyos.filter((c) => !repite(c));
    if (suyos.length - nuevos.length >= 3) lista.push(...nuevos.filter(esOrtogonal));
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
// descartadas: arreglo donde dejar lo que tocaba un cruce y no se tomó como columna, con su motivo.
export function columnasEnVista(items, vista, k = 1, descartadas = null) {
  const tol = 0.06 * k, alcance = 0.3 * k;
  // Una columna mide al menos 0.25 m de lado mayor: los cuadraditos menores en un cruce
  // son columnetas o adornos (0.20x0.20 del módulo 3). Y lo que no llega a 0.30 m de largo con
  // menos de 0.20 m de espesor es una columneta de confinamiento del muro (0.13x0.25 de ILO), no
  // una columna del pórtico (E.060 no admite columnas tan delgadas).
  const delgados = [];
  const candidatos = contornos(items, k).filter((c) => {
    if (c.caja.x0 > vista.caja.x1 || c.caja.x1 < vista.caja.x0 || c.caja.y0 > vista.caja.y1 || c.caja.y1 < vista.caja.y0) return false;
    const lado = Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0), corto = Math.min(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0);
    if (!(lado >= 0.245 * k && !(lado <= 0.305 * k && corto < 0.195 * k))) return false;
    // Criterio de lectura, no de norma: fuera de una capa de columnas o placas, un rectángulo de menos de 0.15 m se toma por
    // tabique. La E.060 lo respalda a medias: columna de menos de 0.25 m no se admite (21.6.1.2, del sistema sismorresistente
    // de pórticos) y el alma de un muro de corte baja de 0.15 m solo en ductilidad limitada, hasta 0.10 m (21.9.3.2). Por
    // eso lo descartado en un cruce de ejes se avisa (descartadas), no se calla.
    if (corto < 0.145 * k && c.pts.length === 4 && !CAPAS_ESTRUCTURA.test(c.capa)) { if (!c.muro) delgados.push(c); return false; } // en una capa de muros ya lo dice su nombre
    return true;
  });
  const columnas = [];
  for (const nodo of vista.intersecciones) {
    // En ejes quebrados el cruce exacto es incierto: se prueban todos los puntos posibles.
    const puntos = [nodo, ...(nodo.alternos ?? [])];
    const lejania = (c) => Math.min(...puntos.map((p) => (dentro(p, c.pts) ? 0 : distanciaAlContorno(p, c.pts))));
    // Los de capas de muro solo si tocan el cruce (un tramo de muro cercano no es columna).
    let medidos = candidatos.map((c) => ({c, d: lejania(c)})).filter((m) => m.d <= (m.c.muro || m.c.deLineas ? tol : alcance));
    // Un contorno armado con líneas sueltas solo cuenta donde no hay una polilínea dibujada.
    if (medidos.some((m) => !m.c.deLineas)) medidos = medidos.filter((m) => !m.c.deLineas);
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
  columnas.push(...columnasEntreEjes(candidatos, columnas, vista, k));
  // Lo delgado que toca un cruce sin columna: puede ser una placa de ductilidad limitada. Se avisa con su sitio y medida.
  if (descartadas) for (const n of vista.intersecciones) {
    if (columnas.some((col) => col.nodo === n || col.otros.includes(n) || distanciaAlContorno(n, col.contorno.pts) < alcance)) continue;
    const c = delgados.filter((d) => dentro(n, d.pts) || distanciaAlContorno(n, d.pts) <= tol).sort((a, b) => b.area - a.area)[0];
    if (c && !descartadas.some((d) => d.id === c)) descartadas.push({id: c, eje: n.ejes.slice().sort().join("/"), x: (c.caja.x0 + c.caja.x1) / 2 / k, y: (c.caja.y0 + c.caja.y1) / 2 / k, b: Math.round((c.caja.x1 - c.caja.x0) / k * 100) / 100, h: Math.round((c.caja.y1 - c.caja.y0) / k * 100) / 100, motivo: "rectángulo de menos de 0.15 m en un cruce de ejes, fuera de una capa de columnas: lo tomé por tabique"});
  }
  return columnas.map(({contorno, nodo, otros, rotulo, fuera}) => {
    const {caja, pts} = contorno;
    const b = (caja.x1 - caja.x0) / k, h = (caja.y1 - caja.y0) / k;
    const rect = Math.abs(contorno.area / k ** 2 - b * h) < 0.02 * b * h && pts.length === 4;
    const lados = rect ? null : ladosGirados(pts.map((p) => ({x: p.x / k, y: p.y / k})));
    return {
      x: (caja.x0 + caja.x1) / 2 / k, y: (caja.y0 + caja.y1) / 2 / k,
      b: Math.round(b * 100) / 100, h: Math.round(h * 100) / 100, ...(lados ? {lados} : {}),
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

// Columnas intermedias: sobre un eje pero lejos de los cruces y sin rótulo (las dos de 0.24x0.50 a media escalera de
// VINCHOS 3, que el ingeniero sí calcula). Solo rectángulos de tamaño de columna en la misma capa estructural de una
// columna ya leída en un cruce: esa capa ya demostró que en este plano significa columna.
function columnasEntreEjes(candidatos, leidas, vista, k) {
  const capas = new Set(leidas.filter((c) => CAPAS_ESTRUCTURA.test(c.contorno.capa)).map((c) => c.contorno.capa)), nuevas = [];
  if (!capas.size) return nuevas;
  const ejes = vista.ejes.filter((e) => !e.suelto).map((e) => { const l = dist(e.p, e.q) || 1; return {e, l, u: {x: (e.q.x - e.p.x) / l, y: (e.q.y - e.p.y) / l}}; });
  const separacion = ({e, l, u}, c) => {
    const t = c.pts.map((p) => (p.x - e.p.x) * u.y - (p.y - e.p.y) * u.x), s = c.pts.map((p) => (p.x - e.p.x) * u.x + (p.y - e.p.y) * u.y);
    if (Math.max(...s) < 0 || Math.min(...s) > l) return Infinity;
    return Math.min(...t) <= 0 && Math.max(...t) >= 0 ? 0 : Math.min(...t.map(Math.abs));
  };
  // Su nudo es propio: el centro llevado a su eje, y el nombre del otro eje más cercano con prima (17/D´). Con el nudo del
  // cruce vecino había dos columnas con el mismo nombre. Las de una misma fila comparten la prima.
  // La prima va por cercanía al eje, no por el orden en que se leen: así sale igual en todas las plantas.
  const nombres = new Set(vista.ejes.map((e) => e.nombre)), filas = [], halladas = [];
  const nudoPropio = ({e, u}, c) => {
    const q = {x: (c.caja.x0 + c.caja.x1) / 2, y: (c.caja.y0 + c.caja.y1) / 2}, s = (q.x - e.p.x) * u.x + (q.y - e.p.y) * u.y, nodo = {x: e.p.x + u.x * s, y: e.p.y + u.y * s};
    const vecino = vista.intersecciones.filter((n) => n.ejes.includes(e.nombre)).sort((a, b) => dist(a, nodo) - dist(b, nodo))[0]; if (!vecino) return null;
    const otro = vecino.ejes.find((n) => n !== e.nombre), o = ejes.find((x) => x.e.nombre === otro); if (!o) return null;
    const lejos = (nodo.x - o.e.p.x) * o.u.y - (nodo.y - o.e.p.y) * o.u.x;
    let fila = filas.find((f) => f.otro === otro && Math.abs(f.lejos - lejos) < 0.3 * k);
    if (!fila) filas.push(fila = {otro, lejos});
    return {...nodo, ejes: [e.nombre], fila};
  };
  for (const c of candidatos.filter((c) => capas.has(c.capa)).sort((a, b) => a.area - b.area)) {
    const b = c.caja.x1 - c.caja.x0, h = c.caja.y1 - c.caja.y0;
    if (c.pts.length !== 4 || !esOrtogonal(c) || Math.min(b, h) < 0.195 * k || Math.max(b, h) > 1.5 * k ) continue;
    const eje = ejes.map((x) => ({x, d: separacion(x, c)})).filter((m) => m.d <= 0.06 * k).sort((p, q) => p.d - q.d)[0]?.x; if (!eje) continue;
    if ([...leidas, ...nuevas].some((o) => o.contorno === c || !separadas(o.contorno.caja, c.caja, k))) continue;
    const lejos = (n) => Math.min(...[n, ...(n.alternos ?? [])].map((q) => (dentro(q, c.pts) ? 0 : distanciaAlContorno(q, c.pts))));
    if (vista.intersecciones.some((n) => lejos(n) < 0.3 * k)) continue;
    const nodo = nudoPropio(eje, c); if (nodo) { nuevas.push({contorno: c, nodo, otros: [], d: 0, fuera: true}); halladas.push(nodo); }
  }
  for (const f of filas.sort((a, b) => Math.abs(a.lejos) - Math.abs(b.lejos))) { f.nombre = `${f.otro}´`; while (nombres.has(f.nombre)) f.nombre += "´"; nombres.add(f.nombre); }
  for (const n of halladas) { n.ejes.push(n.fila.nombre); delete n.fila; }
  return nuevas;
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
    // Hasta 0.45 m, cualquier forma. Más largas (0.50 a 1.20 m), solo con el espesor del muro de soga: son las
    // «pb… pj» de 0.54x0.13 a 1.09x0.13 de las planillas firmadas (antes se tomaban por tramo de muro).
    const largo = Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0) / k;
    if (largo > 1.2 || (largo > 0.45 && !(espesorDeContorno(c.pts, k, 1) <= 0.145))) continue;
    if (c.caja.x0 < vista.caja.x0 || c.caja.x1 > vista.caja.x1 || c.caja.y0 < vista.caja.y0 || c.caja.y1 > vista.caja.y1) continue;
    const x = (c.caja.x0 + c.caja.x1) / 2 / k, y = (c.caja.y0 + c.caja.y1) / 2 / k;
    if (columnas.some((col) => Math.abs(col.x - x) < col.b / 2 + 0.02 && Math.abs(col.y - y) < col.h / 2 + 0.02)) continue;
    if (lista.some((o) => Math.abs(o.x - x) < 0.06 && Math.abs(o.y - y) < 0.06)) continue;
    lista.push({
      x, y, b: Math.round(((c.caja.x1 - c.caja.x0) / k) * 100) / 100, h: Math.round(((c.caja.y1 - c.caja.y0) / k) * 100) / 100,
      // En L o T la caja no es la sección: el concreto se mide con su área, como la planilla («Area»).
      ...(c.pts.length > 4 && c.area < 0.9 * (c.caja.x1 - c.caja.x0) * (c.caja.y1 - c.caja.y0) && c.area > 0.3 * (c.caja.x1 - c.caja.x0) * (c.caja.y1 - c.caja.y0) /* menos: contorno cruzado */ ? {area: Math.round((c.area / k / k) * 10000) / 10000} : {}),
      contorno: c.pts.map((p) => ({x: p.x / k, y: p.y / k})),
    });
  }
  return lista;
}

// Espesor del alma de una sección en L o T de lados b x h y área A: A = t(b + h - t).
export function espesorDeSeccion({forma, b, h, area, contorno, lados}) {
  if (lados) return Math.min(lados.b, lados.h);
  if (forma === "rectangular" || forma === "trapecio") return Math.min(b, h);
  // U, C o irregular: por el perímetro, que cuenta el hueco (en L y T da lo mismo que b + h).
  if ((forma === "U" || forma === "irregular") && contorno?.length >= 6) return Math.round(espesorDeContorno(contorno, 1, Math.min(b, h)) * 100) / 100;
  // Con un ala inclinada la caja no da los largos de las alas (la PL de 1.20x1.20x0.30 salía de 0.25): por el perímetro.
  if (contorno?.length >= 6 && contorno.some((p, i) => { const q = contorno[(i + 1) % contorno.length], dx = Math.abs(q.x - p.x), dy = Math.abs(q.y - p.y); return Math.min(dx, dy) > 0.05 && Math.hypot(dx, dy) > 0.4; })) return Math.round(espesorDeContorno(contorno, 1, Math.min(b, h)) * 100) / 100;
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
  const m = ladosDe(c), corto = Math.min(m.b, m.h), largo = Math.max(m.b, m.h);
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
  const firma = (c) => `${c.forma}:${[c.b, c.h].sort((p, q) => p - q).map(mod).join("x")}${c.forma === "rectangular" ? "" : `:${c.area.toFixed(2)}`}${c.aceroPedido ? `:As${c.aceroPedido}` : ""}`;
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
  const giro = giroDeVista(vista);
  if (!giro) return leerDerecha(items, vista, k);
  // Planta girada (lote en esquina, plano orientado al norte): se lee enderezada, para que la sección de
  // cada columna salga por sus lados y no por la caja que la encierra, y se devuelve en su sitio.
  const ida = girador(-giro), vuelta = girador(giro);
  const v = {...vista, ejes: vista.ejes.map((e) => ejeGirado(e, ida)),
    intersecciones: vista.intersecciones.map((n) => ({...n, ...ida(n), ...(n.alternos ? {alternos: n.alternos.map(ida)} : {})}))};
  v.caja = cajaDe(v.ejes.flatMap((e) => [e.p, e.q]));
  const l = leerDerecha(itemsGirados(items, -giro, ida), v, k), poner = (c) => ({...c, ...vuelta(c), ...(c.nodo ? {nodo: vuelta(c.nodo)} : {}), ...(c.contorno ? {contorno: c.contorno.map(vuelta)} : {})});
  l.ejes = l.ejes.map((e) => ({...e, p: vuelta(e.p), q: vuelta(e.q)}));
  for (const c of l.columnas) Object.assign(c, poner(c));
  l.listaColumnetas = l.listaColumnetas.map(poner);
  if (l.columnasDescartadas) l.columnasDescartadas = l.columnasDescartadas.map(poner);
  if (l.postes) l.postes = l.postes.map(poner);
  l.giro = Math.round((giro * 180 / Math.PI) * 10) / 10;
  return l;
}

const girador = (a) => { const c = Math.cos(a), s = Math.sin(a); return (p) => ({x: p.x * c - p.y * s, y: p.x * s + p.y * c}); };
const girados = new WeakMap();
function itemsGirados(items, a, f) {
  let m = girados.get(items); if (!m || m.n !== items.length) girados.set(items, m = {n: items.length, por: new Map()});
  const clave = a; // exacto: con coordenadas de 150 000 m, una millonésima de radián ya corre el plano 15 cm
  if (!m.por.has(clave)) m.por.set(clave, items.map((it) => ({...it, ...(it.puntos ? {puntos: it.puntos.map(f)} : {}), ...(it.centro ? {centro: f(it.centro)} : {})})));
  return m.por.get(clave);
}
const ejeGirado = (e, f) => ({...e, p: f(e.p), q: f(e.q), ...(e.dp ? {dp: f(e.dp)} : {}), ...(e.dq ? {dq: f(e.dq)} : {})});
// Giro de todo el dibujo: la dirección (de a 0.25°, módulo 90°) en que va la mayor parte del largo dibujado.
// 0 salvo que mande con claridad: 3 veces lo que va derecho y un cuarto del total.
const girosLeidos = new WeakMap();
export function giroDelDibujo(items) {
  const previo = girosLeidos.get(items);
  if (previo?.n === items.length) return previo.giro;
  const N = 360, cubos = new Float64Array(N), suma = new Float64Array(N); let total = 0;
  for (const it of items) {
    if (it.tipo !== "linea" && it.tipo !== "poli") continue;
    const p = it.puntos;
    for (let i = 1; i < p.length; i++) {
      const dx = p[i].x - p[i - 1].x, dy = p[i].y - p[i - 1].y, l = Math.hypot(dx, dy);
      if (!(l > 0)) continue;
      const a = ((Math.atan2(dy, dx) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), c = Math.round((a / (Math.PI / 2)) * N) % N;
      cubos[c] += l; suma[c] += l * (c === 0 && a > Math.PI / 4 ? a - Math.PI / 2 : a); total += l;
    }
  }
  const peso = (c) => cubos[(c + N - 1) % N] + cubos[c] + cubos[(c + 1) % N], m = cubos.indexOf(Math.max(...cubos));
  let giro = 0;
  if (total > 0 && m > 1 && m < N - 1 && peso(m) > 0.25 * total && peso(m) > 3 * peso(0)) { giro = suma[m] / cubos[m]; if (giro > Math.PI / 4) giro -= Math.PI / 2; }
  girosLeidos.set(items, {n: items.length, giro});
  return giro;
}
// Giro de la grilla en radianes (−45°, 45°]: el de la mayoría de sus ejes (≥ 60 % del largo a ±0.5°). 0 si
// está derecha, a menos de 0.5°, o si cada eje va por su lado.
export function giroDeVista(vista) {
  const ejes = vista.ejes.filter((e) => !e.suelto).map((e) => {
    let a = Math.atan2(e.q.y - e.p.y, e.q.x - e.p.x) % (Math.PI / 2);
    if (a > Math.PI / 4) a -= Math.PI / 2; if (a <= -Math.PI / 4) a += Math.PI / 2;
    return {a, l: dist(e.p, e.q)};
  });
  const total = ejes.reduce((s, e) => s + e.l, 0), lejos = (p, q) => { const d = Math.abs(p - q); return Math.min(d, Math.PI / 2 - d); };
  for (const e of [...ejes].sort((p, q) => q.l - p.l)) {
    const grupo = ejes.filter((o) => lejos(o.a, e.a) < 0.0088), l = grupo.reduce((s, o) => s + o.l, 0);
    if (l < 0.6 * total) continue;
    return Math.abs(e.a) < 0.0088 ? 0 : e.a;
  }
  return 0;
}

// La arquitectura traza el eje por la cara terminada de la columna; el concreto queda a un tarrajeo (1 a 2.5 cm) de él.
// El ingeniero pone la cara del concreto en el eje (los 9 módulos de ILO y VINCHOS 10 que se dibujan así: 0.000 en su plano de
// cimentación). Sin esto las cotas no cierran: 0.25 + 3.47 + 0.25 contra 4.00 entre ejes.
function pegarAlEje(columnas, vista, k) {
  const ejes = new Map(vista.ejes.map((e) => { const l = dist(e.p, e.q) || 1; return [e.nombre, {p: {x: e.p.x / k, y: e.p.y / k}, n: {x: -(e.q.y - e.p.y) / l, y: (e.q.x - e.p.x) / l}}]; }));
  let n = 0;
  for (const c of columnas) {
    let movida = false;
    for (const nombre of c.eje.split("/")) {
      const e = ejes.get(nombre); if (!e || !(c.contorno?.length >= 3)) continue;
      const t = c.contorno.map((p) => (p.x - e.p.x) * e.n.x + (p.y - e.p.y) * e.n.y), a = Math.min(...t), b = Math.max(...t);
      const d = a > 0 ? a : b < 0 ? b : 0; if (Math.abs(d) < 0.004 || Math.abs(d) > 0.025) continue;
      const mover = (p) => ({x: p.x - e.n.x * d, y: p.y - e.n.y * d});
      c.contorno = c.contorno.map(mover); Object.assign(c, mover(c)); movida = true;
    }
    if (movida) n++;
  }
  return n;
}

function leerDerecha(items, vista, k) {
  const descartadas = [], columnas = columnasEnVista(items, vista, k, descartadas);
  // Orden de lectura de abajo hacia arriba e izquierda a derecha; id por posición.
  columnas.sort((p, q) => (Math.abs(p.y - q.y) > 0.3 ? p.y - q.y : p.x - q.x));
  columnas.forEach((c, i) => { c.id = `C${i + 1}`; });
  const conTarrajeo = quitarTarrajeo(columnas);
  const alEje = pegarAlEje(columnas, vista, k);
  const tipos = tiposDeColumna(columnas);
  const ejes = vista.ejes.map((e) => ({nombre: e.nombre, p: {x: e.p.x / k, y: e.p.y / k}, q: {x: e.q.x / k, y: e.q.y / k}, inclinado: (() => { const a = Math.abs(Math.atan2(e.q.y - e.p.y, e.q.x - e.p.x)) % (Math.PI / 2); return Math.min(a, Math.PI / 2 - a) > 0.01; })()})); // > 0.6°: un trazo apenas torcido no es eje inclinado
  // Bloque de cada columna: una junta sísmica separa el módulo en edificios distintos.
  bloquesDeColumnas({ejes, columnas}).forEach((b, i) => { columnas[i].bloque = b; });
  return {
    titulo: vista.titulo,
    ejes,
    columnas, tipos,
    ...(alEje ? {pegadasAlEje: alEje} : {}), // columnas cuya cara terminada estaba en el eje: el concreto se llevó a él
    ...(conTarrajeo ? {tarrajeo: conTarrajeo} : {}), // columnas dibujadas con su tarrajeo, ya descontado
    ...(descartadas.length ? {columnasDescartadas: descartadas.map(({id, ...d}) => d)} : {}), // para avisar
    listaColumnetas: columnetasEnVista(items, vista, columnas, k),
    get columnetas() { return this.listaColumnetas.length; },
    // Solo sin columnas: lo que hay en los cruces, dudoso (postes de una estructura liviana).
    ...(columnas.length ? {} : {postes: postesEnVista(items, vista, k)}),
  };
}
