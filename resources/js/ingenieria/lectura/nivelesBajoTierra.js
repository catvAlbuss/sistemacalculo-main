// Niveles bajo tierra (sótano y semisótano) de una arquitectura: qué vistas son plantas de un nivel
// enterrado, a qué cota está su piso y cuál es su perímetro (donde va el muro de sótano).
//
// Reglas generales, no de un proyecto:
//  - el título dice el nivel: «PLANTA DE SÓTANO», «SEMISÓTANO», «2° SÓTANO», «SÓTANO 2»… (los planos
//    de losa, techo, cimentación, muro o corte de ese nivel no son su planta);
//  - la cota del piso es el N.P.T. negativo escrito en la planta; si la planta no lo trae, el que el
//    plano escribe junto al nombre del nivel (leyendas de cortes y elevaciones: «Sótano / NPT -4.55»);
//    si tampoco, los N.P.T. negativos del plano asignados por orden (el más profundo al nivel más
//    profundo), y entonces la cota queda POR CONFIRMAR;
//  - sin cota legible, null: el agente lo avisa y no metra lo que depende de ella.
// Unidades: las del dibujo en la entrada; metros en la salida (k = unidades por metro).

import {textoPlano} from "./lectorPlano.js";

const sinTilde = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const PALABRAS = {PRIMER: 1, PRIMERO: 1, SEGUNDO: 2, TERCER: 3, TERCERO: 3, CUARTO: 4, QUINTO: 5};
// Lo que no es la planta del nivel aunque lo nombre.
const NO_PLANTA = /\b(LOSA|ALIGERAD|MACIZ|TECHO|CIMENTACI|PLATEA|ENCOFRAD|MURO|CORTE|ELEVACI|DETALLE|CISTERNA|ESCALERA|RAMPA)/;

// Nivel bajo tierra que nombra un título, o null: {tipo: "semisotano" | "sotano", orden} (orden 1 = el
// primer sótano bajo el semisótano o el terreno; «SÓTANO 2» / «2° SÓTANO» = 2).
export function nivelBajoTierraDeTitulo(titulo) {
  const t = sinTilde(textoPlano(String(titulo ?? ""))).toUpperCase();
  if (/SEMI\s*-?\s*SOTANO/.test(t)) return {tipo: "semisotano", orden: 0};
  if (!/\bSOTANOS?\b/.test(t)) return null;
  const marcado = /\b(\d)\s*(?:°|º|ER|DO|RO|TO)?\s*SOTANO/.exec(t) ?? /SOTANO\s*(?:N[°º]?\s*)?-?\s*(\d)\b/.exec(t);
  const palabra = /\b(PRIMERO?|SEGUNDO|TERCERO?|CUARTO|QUINTO)\s+SOTANO/.exec(t);
  const orden = marcado ? Number(marcado[1]) : palabra ? PALABRAS[palabra[1]] : 1;
  return {tipo: "sotano", orden: orden >= 1 && orden <= 6 ? orden : 1};
}

// ¿El título es la planta de un nivel bajo tierra (no su losa, su cimentación ni un detalle)?
export function esPlantaBajoTierra(titulo) {
  const t = sinTilde(textoPlano(String(titulo ?? ""))).toUpperCase();
  return Boolean(nivelBajoTierraDeTitulo(titulo)) && !NO_PLANTA.test(t);
}

// N.P.T. negativo de un texto ("NPT -4.55", "N.P.T: -1.75", "NPT.-4.73"), en m, o null.
const NPT_NEGATIVO = /N\.?\s*P\.?\s*T\.?\s*[=:]?\s*[-−–]\s*(\d+(?:[.,]\d+)?)/i;
export function nptNegativo(texto) {
  const m = NPT_NEGATIVO.exec(String(texto ?? ""));
  if (!m) return null;
  const v = -Math.round(Number(m[1].replace(",", ".")) * 100) / 100;
  return Number.isFinite(v) && v < 0 ? v : null;
}

// Valor más repetido (el piso del nivel; un pozo de cisterna o de ascensor sale una o dos veces). A igual
// cuenta, el más alto: el piso, no el fondo de un pozo.
function masRepetido(valores) {
  const cuenta = new Map();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}

// Rótulo del nombre de un nivel escrito suelto («Sótano», «SEMISOTANO»): texto corto que es solo eso.
const esNombreDe = (texto, nivel) => {
  const t = sinTilde(textoPlano(texto)).toUpperCase().trim();
  if (t.length > 22 || NO_PLANTA.test(t)) return false;
  const n = nivelBajoTierraDeTitulo(t);
  return Boolean(n) && n.tipo === nivel.tipo && n.orden === nivel.orden;
};

// Pozos (cisterna, cuarto de bombas, foso de ascensor) a menos de esta distancia bajo el piso son parte
// del nivel, no otro nivel. Criterio medido en el proyecto de referencia del despacho (edificio9): piso
// del sótano −4.55 y cisterna −4.73. Un nivel habitable más abajo está a una altura de entrepiso (> 2 m).
const POZO = 1.0;

// Cotas negativas distintas del plano, agrupadas por nivel (los pozos van con su piso), de la más profunda
// a la más alta.
function nivelesNegativos(textos) {
  const vals = textos.map((t) => nptNegativo(t.texto)).filter((v) => v !== null).sort((a, b) => a - b);
  const grupos = [];
  for (const v of vals) {
    const g = grupos.at(-1);
    if (g && v - g.at(-1) <= POZO) g.push(v); else grupos.push([v]);
  }
  return grupos.map(masRepetido);
}

// Planta de cada nivel bajo tierra con su cota. vistas: las de detectarVistas; leer(vista) → lectura en
// metros (leerVista con su escala); k(vista): unidades por metro de esa vista.
// Devuelve [{nombre, tipo, orden, nivel (−1 el más alto), cota, fuenteCota, porConfirmar, titulo, lectura}]
// del más profundo al más alto. Sin plantas bajo tierra, [] (los planos sin sótano no cambian).
export function nivelesBajoTierra({items = [], vistas = [], leer, k = () => 1} = {}) {
  const porNivel = new Map();
  for (const vista of vistas) {
    if (!esPlantaBajoTierra(vista.titulo)) continue;
    const nivel = nivelBajoTierraDeTitulo(vista.titulo);
    const clave = `${nivel.tipo}:${nivel.orden}`;
    let lectura = null;
    try { lectura = leer?.(vista) ?? null; } catch { lectura = null; }
    const peso = (l) => (l?.columnas?.length ?? 0) * 10 + (l?.ejes?.length ?? 0);
    const previa = porNivel.get(clave);
    if (!previa || peso(lectura) > peso(previa.lectura)) porNivel.set(clave, {...nivel, vista, lectura});
  }
  if (!porNivel.size) return [];
  const textos = items.filter((it) => it.tipo === "texto" && it.texto);
  // Más profundo primero: el sótano N bajo el N−1 y todos bajo el semisótano.
  const lista = [...porNivel.values()].sort((a, b) => (a.tipo === b.tipo ? b.orden - a.orden : a.tipo === "semisotano" ? 1 : -1));
  for (const n of lista) {
    // 1) N.P.T. negativo dentro de la planta.
    const c = n.vista.caja, m = (n.vista.radio ?? 0) * 4;
    const dentro = textos.filter((t) => t.centro && t.centro.x > c.x0 - m && t.centro.x < c.x1 + m && t.centro.y > c.y0 - m && t.centro.y < c.y1 + m);
    const propia = masRepetido(dentro.map((t) => nptNegativo(t.texto)).filter((v) => v !== null));
    if (propia !== null) { Object.assign(n, {cota: propia, fuenteCota: `N.P.T. escrito en la planta «${n.vista.titulo}»`}); continue; }
    // 2) N.P.T. junto al nombre del nivel (a menos de 2.5 alturas de texto).
    const junto = [];
    for (const r of textos.filter((t) => t.centro && esNombreDe(t.texto, n))) {
      const lejos = 2.5 * Math.max(r.alto ?? 0, 1e-9);
      for (const t of textos) {
        const v = nptNegativo(t.texto);
        if (v !== null && t.centro && Math.hypot(t.centro.x - r.centro.x, t.centro.y - r.centro.y) <= lejos) junto.push(v);
      }
    }
    const rotulada = masRepetido(junto);
    if (rotulada !== null) Object.assign(n, {cota: rotulada, fuenteCota: `N.P.T. escrito junto al nombre del ${n.tipo === "semisotano" ? "semisótano" : "sótano"} (leyenda de un corte o elevación)`});
  }
  // 3) Los que faltan: los N.P.T. negativos del plano por orden, sin cruzarse con los ya leídos.
  const faltan = lista.filter((n) => n.cota === undefined);
  if (faltan.length) {
    const libres = nivelesNegativos(textos).filter((v) => !lista.some((n) => n.cota !== undefined && Math.abs(n.cota - v) <= POZO));
    if (libres.length === faltan.length) {
      faltan.forEach((n, i) => Object.assign(n, {cota: libres[i], fuenteCota: "N.P.T. negativo del plano asignado por orden de profundidad", porConfirmar: true}));
      // El orden tiene que respetar el de los niveles (más profundo primero); si no, no se asigna nada.
      const cotas = lista.map((n) => n.cota);
      if (cotas.some((v, i) => i && v <= cotas[i - 1])) for (const n of faltan) { n.cota = null; delete n.porConfirmar; n.fuenteCota = null; }
    }
  }
  const total = lista.length;
  return lista.map((n, i) => ({
    nombre: n.tipo === "semisotano" ? "SEMISÓTANO" : n.orden > 1 ? `SÓTANO ${n.orden}` : (lista.filter((x) => x.tipo === "sotano").length > 1 ? "SÓTANO 1" : "SÓTANO"),
    tipo: n.tipo, orden: n.orden, nivel: -(total - i), cota: n.cota ?? null, fuenteCota: n.fuenteCota ?? null,
    ...(n.porConfirmar ? {porConfirmar: true} : {}),
    titulo: n.vista.titulo, caja: n.vista.caja, k: k(n.vista), lectura: n.lectura,
  }));
}

// Perímetro de la planta de un nivel bajo tierra, por sus ejes extremos (en metros): el muro de sótano va
// en el borde del edificio, con la cara exterior al ras de la cara exterior de las columnas del borde (así
// el ingeniero en el proyecto de referencia: eje en la cara exterior, muro de 0.25 m entre columnas).
// Devuelve {lados: [{eje, largo, columnas, libre}], perimetro, area, inclinados} o null si no hay grilla
// ortogonal con al menos dos ejes por dirección. libre = largo menos lo que ocupan las columnas y placas
// del borde (el muro va entre ellas; su concreto se metra con las columnas).
export function perimetroBajoTierra(lectura) {
  const ejes = (lectura?.ejes ?? []).filter((e) => e?.p && e?.q);
  const verticales = [], horizontales = [];
  let inclinados = 0;
  for (const e of ejes) {
    if (e.inclinado) { inclinados++; continue; }
    const dx = Math.abs(e.q.x - e.p.x), dy = Math.abs(e.q.y - e.p.y);
    (dy >= dx ? verticales : horizontales).push({nombre: e.nombre, pos: dy >= dx ? (e.p.x + e.q.x) / 2 : (e.p.y + e.q.y) / 2});
  }
  if (verticales.length < 2 || horizontales.length < 2) return null;
  verticales.sort((a, b) => a.pos - b.pos); horizontales.sort((a, b) => a.pos - b.pos);
  const [x0, x1, y0, y1] = [verticales[0].pos, verticales.at(-1).pos, horizontales[0].pos, horizontales.at(-1).pos];
  const columnas = (lectura.columnas ?? []).map((c) => {
    const pts = c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}];
    return {tipo: c.tipo ?? c.rotulo ?? null, cx0: Math.min(...pts.map((p) => p.x)), cx1: Math.max(...pts.map((p) => p.x)), cy0: Math.min(...pts.map((p) => p.y)), cy1: Math.max(...pts.map((p) => p.y))};
  });
  const tol = 0.05;
  const lado = (eje, vertical, pos, a, b) => {
    // Columnas que toca la recta del eje (el eje pasa por ellas o por su cara).
    const toca = columnas.filter((c) => (vertical ? c.cx0 - tol <= pos && c.cx1 + tol >= pos : c.cy0 - tol <= pos && c.cy1 + tol >= pos));
    // Lo que ocupan a lo largo del lado, sin contar dos veces lo que se superpone.
    const tramos = toca.map((c) => (vertical ? [Math.max(a, c.cy0), Math.min(b, c.cy1)] : [Math.max(a, c.cx0), Math.min(b, c.cx1)])).filter(([p, q]) => q > p).sort((p, q) => p[0] - q[0]);
    let ocupado = 0, hasta = -Infinity;
    for (const [p, q] of tramos) { const desde = Math.max(p, hasta); if (q > desde) ocupado += q - desde; hasta = Math.max(hasta, q); }
    const largo = b - a;
    return {eje, largo: Math.round(largo * 100) / 100, columnas: toca.length, libre: Math.round(Math.max(0, largo - ocupado) * 100) / 100};
  };
  const lados = [
    lado(verticales[0].nombre, true, x0, y0, y1), lado(verticales.at(-1).nombre, true, x1, y0, y1),
    lado(horizontales[0].nombre, false, y0, x0, x1), lado(horizontales.at(-1).nombre, false, y1, x0, x1),
  ];
  const r2 = (v) => Math.round(v * 100) / 100;
  return {lados, perimetro: r2(2 * (x1 - x0) + 2 * (y1 - y0)), area: r2((x1 - x0) * (y1 - y0)), largo: r2(Math.max(x1 - x0, y1 - y0)), ancho: r2(Math.min(x1 - x0, y1 - y0)), ...(inclinados ? {inclinados} : {})};
}
