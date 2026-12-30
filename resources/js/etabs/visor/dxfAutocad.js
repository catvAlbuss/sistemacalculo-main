// «Exportar DXF» que AutoCAD acepta.
//
// El DXF que escribe la librería (database.dxfOut) lo abre NovaCad, que es tolerante, pero AutoCAD 2021
// lo rechaza entero («Invalid or incomplete DXF input -- drawing discarded»). Comprobado con
// accoreconsole, en este orden:
//  - sale como R14 (AC1014), que no admite nombres con espacios → se pide AC1021 (2007, texto UTF-8);
//  - CLASSES trae los nombres dañados y no hace falta sin objetos proxy → se quita;
//  - cada capa necesita su estilo de trazado (390) y OBJECTS el diccionario ACAD_PLOTSTYLENAME;
//  - la tabla DIMSTYLE necesita su separador AcDbDimStyleTable;
//  - un sombreado sólido no lleva ángulo, escala ni líneas de patrón; y ninguno es asociativo, porque
//    no se escriben los objetos de su contorno;
//  - el grosor de línea leído de un DWG es su índice interno (29 = PorCapa) y no los 1/100 mm del DXF;
//  - un tipo de línea con dibujos (cercos, tuberías) sale sin el estilo de su dibujo → queda el trazo;
//  - datos extendidos (1001) de programas que no están en la tabla APPID (Revit, bloques dinámicos) → se quitan;
//  - un estilo de letra sin nombre solo vale para archivos de formas (70 = 1);
//  - la librería no escribe los textos vacíos y AutoCAD los exige (nombre de estilo, valor de atributo);
//  - las directrices múltiples salen en un formato propio → se escriben como líneas y su texto;
//  - un bloque con atributos necesita anunciarlos (66 = 1): sin eso AutoCAD se cierra al leerlo;
//  - las cotas traen los puntos con otros códigos (la línea de cota en 15, el centro en 13);
//  - los sombreados con borde curvo traen puntos de ajuste que esa versión no tiene;
//  - el primer contorno de cada sombreado va marcado como exterior;
//  - la definición de una imagen (IMAGEDEF) sale con el alto de su píxel en 12, y va en 21; sin su tamaño
//    no se puede escribir: se omite con las imágenes que la usan;
//  - OBJECTS trae XRECORD sin dueño y diccionarios que apuntan a objetos que no se escribieron.
// Objetos que la librería escribe a medias y nadie usa en el archivo.
const SOBRAN = new Set(["XRECORD", "MLEADERSTYLE"]);

// Códigos de los datos extendidos: textos, puntos, medidas y enteros.
const TEXTO_ROTO = /[\u0000-\u0008\u000b-\u001f\ufffd]|[\u{e000}-\u{f8ff}]|[\u{80000}-\u{10ffff}]/u;
const CODIGO_EXTENDIDO = /^10(0[0-5]|[123][0-3]|4[0-2]|7[01])$/;

export const VERSION_DXF_AUTOCAD = "AC1021";

// Grosor de un DWG (índice) → DXF (1/100 mm; -1 PorCapa, -2 PorBloque, -3 predeterminado).
const GROSORES = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
const grosorDeIndice = (n) => (n < 0 ? n : GROSORES[n] ?? ({29: -1, 30: -2}[n] ?? -3));

const legible = (v) => (v.includes("\\U+") ? v.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => {
  const c = parseInt(h, 16);
  return c < 0x20 || (c >= 0xd800 && c <= 0xdfff) ? m : String.fromCharCode(c);
}) : v);

// texto: DXF ASCII escrito con VERSION_DXF_AUTOCAD. Devuelve el texto corregido.
export function dxfParaAutocad(texto) {
  if (typeof texto !== "string" || !texto.includes("SECTION")) return texto;
  const l = texto.split(/\r?\n/);
  // Primera pasada: handles usados y objetos que existen de verdad.
  const vivos = new Set(), programas = new Set(), duenos = new Map(); // objeto → diccionario que lo contiene
  let mayor = 0, tipo = "", actual = "", estiloMultilinea = null, conHandle = false, hayProxy = false, trazado = null, grosorEnIndice = false;
  for (let i = 0; i + 1 < l.length; i += 2) {
    const c = l[i].trim();
    if (c === "0") { tipo = l[i + 1].trim(); conHandle = false; if (tipo.startsWith("ACAD_PROXY")) hayProxy = true; continue; }
    if (c === "2" && tipo === "APPID") programas.add(l[i + 1].trim().toUpperCase());
    if (!conHandle && (c === "5" || (c === "105" && tipo === "DIMSTYLE")) && tipo !== "SECTION") {
      const h = l[i + 1].trim().toUpperCase();
      conHandle = true;
      mayor = Math.max(mayor, parseInt(h, 16) || 0);
      actual = h;
      if (tipo === "MLINESTYLE") estiloMultilinea ??= h;
      if (!SOBRAN.has(tipo)) vivos.add(h);
    } else if (tipo === "DICTIONARY" && (c === "350" || c === "360")) duenos.set(l[i + 1].trim().toUpperCase(), actual);
    else if (c === "3" && tipo === "DICTIONARY" && l[i + 1].trim() === "ACAD_PLOTSTYLENAME") trazado = l[i + 3]?.trim().toUpperCase() ?? null;
    // Un solo valor que no existe en DXF (29, 31, 1…) dice que todo el dibujo trae índices.
    else if (c === "370" && !grosorEnIndice) { const n = Number(l[i + 1]); grosorEnIndice = n >= 0 && !GROSORES.includes(n); }
  }
  const semilla = l.findIndex((v, i) => i % 2 === 1 && v.trim() === "$HANDSEED");
  if (semilla > 0) mayor = Math.max(mayor, parseInt(l[semilla + 2], 16) || 0);
  // Imágenes: la definición sin tamaño de píxel no se escribe, ni la imagen que la usa, ni su reactor.
  const rotas = new Set();
  for (const {que, h, pares} of registrosDeImagen(l)) if (que === "IMAGEDEF" && !definicionDeImagen(pares)) rotas.add(h);
  if (rotas.size) for (const {que, h, pares} of registrosDeImagen(l)) {
    if (que !== "IMAGEDEF" && pares.some((p) => p[0] === "340" && rotas.has(p[1].trim().toUpperCase()))) for (const p of [["", h], ...pares.filter((p) => p[0] === "360")]) rotas.add(p[1].trim().toUpperCase());
  }
  for (const h of rotas) vivos.delete(h);
  const nuevo = () => (++mayor).toString(16).toUpperCase();
  // Un DXF reabierto anuncia el diccionario de estilos de trazado, pero la librería no lo vuelve a
  // escribir: solo cuenta si el objeto está; si no, se crea (sin él AutoCAD rechaza las capas).
  const tieneTrazado = trazado !== null && vivos.has(trazado);
  const estilos = tieneTrazado ? null : nuevo(), normal = tieneTrazado ? null : nuevo();

  const out = [];
  const poner = (...pares) => { for (const v of pares) out.push(v); };
  let seccion = "", raiz = null, sinBloque = false;
  for (let i = 0; i + 1 < l.length;) {
    // Un registro: del grupo 0 al siguiente grupo 0.
    let fin = i + 2;
    while (fin + 1 < l.length && l[fin].trim() !== "0") fin += 2;
    const que = l[i + 1].trim();
    const pares = [];
    for (let k = i + 2; k + 1 < fin + 1 && k < fin; k += 2) pares.push([l[k].trim(), legible(l[k + 1])]);
    i = fin;
    if (que === "SECTION") seccion = pares.find((p) => p[0] === "2")?.[1].trim() ?? "";
    if (seccion === "CLASSES" && !hayProxy) continue;
    if (SOBRAN.has(que)) continue;
    if (rotas.size && DE_IMAGEN.has(que) && rotas.has(pares.find((p) => p[0] === "5")?.[1].trim().toUpperCase())) continue;
    if (grosorEnIndice) for (const p of pares) if (p[0] === "370") p[1] = String(grosorDeIndice(Number(p[1])));
    const ajeno = pares.findIndex((p) => p[0] === "1001");
    if (ajeno >= 0) {
      let queda = true;
      const datos = pares.splice(ajeno).filter((p) => { if (p[0] === "1001") queda = programas.has(p[1].trim().toUpperCase()); return queda; });
      // Un código que no existe (1045, 1067…) dice que el lector leyó basura: los datos de ese programa
      // no se escriben (con ellos AutoCAD rechazaba el dibujo entero).
      for (let a = 0; a < datos.length;) {
        let z = a + 1;
        while (z < datos.length && datos[z][0] !== "1001") z++;
        let grupo = datos.slice(a, z);
        // Los del propio AutoCAD empiezan por su nombre (DSTYLE, ACAD_MTEXT…) o, en un sombreado, por su
        // punto de origen. Otra cosa es basura del lector (planos con miles de líneas así).
        if (grupo[0][1].trim().toUpperCase() === "ACAD" && grupo.length > 1) {
          if (que === "HATCH" && grupo[1][0] === "1010") grupo = grupo.slice(0, 4);
          else if (!(grupo[1][0] === "1000" && /^[A-Z][A-Z_]{3,}/.test(grupo[1][1].trim()))) grupo = [];
        }
        if (grupo.every((p) => CODIGO_EXTENDIDO.test(p[0]) && !TEXTO_ROTO.test(p[1]))) pares.push(...grupo);
        a = z;
      }
    }
    const existe = (h) => vivos.has(h.trim().toUpperCase());
    if (seccion === "OBJECTS") {
      // Dueño que no se escribió → el diccionario que lo contiene.
      const d = pares.find((p) => p[0] === "330");
      if (d && d[1].trim() !== "0" && !existe(d[1])) d[1] = duenos.get(pares.find((p) => p[0] === "5")?.[1].trim().toUpperCase()) ?? raiz ?? "0";
    } else {
      // Diccionario de extensión que no se escribió: la entidad va sin él.
      const x = pares.findIndex((p) => p[0] === "360");
      if (x >= 0 && !existe(pares[x][1])) pares.splice(x, 1);
    }
    // Inserción sin nombre de bloque: no dibuja nada y la auditoría la borraba (con sus atributos).
    if (seccion !== "OBJECTS" && ["ATTRIB", "SEQEND"].includes(que) && sinBloque) { if (que === "SEQEND") sinBloque = false; continue; }
    sinBloque = false;
    if (que === "INSERT" && !pares.some((p) => p[0] === "2" && p[1].trim())) { sinBloque = l[fin + 1]?.trim() === "ATTRIB"; continue; }
    if (que === "INSERT" && l[fin + 1]?.trim() === "ATTRIB" && !pares.some((p) => p[0] === "66")) {
      pares.splice(pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbBlockReference") + 1, 0, ["66", "1"]);
    } else if (que === "MLINE" && estiloMultilinea && !pares.some((p) => p[0] === "340")) {
      pares.splice(pares.findIndex((p) => p[0] === "2") + 1, 0, ["340", estiloMultilinea]);
    }
    if (que === "ATTDEF" || que === "ATTRIB") {
      // Entre el texto y los datos del atributo no va el segundo AcDbText de un TEXT suelto.
      const t = pares.findLastIndex((p) => p[0] === "100" && p[1].trim() === "AcDbText");
      if (t > pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbText")) pares.splice(t, pares[t + 1]?.[0] === "73" ? 2 : 1);
      const d = pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbAttributeDefinition");
      if (d >= 0 && !pares.slice(d).some((p) => p[0] === "3")) pares.splice(d + 1, 0, ["3", ""]);
    }
    // Curva de largo cero: AutoCAD no la acepta y no se ve.
    if (que === "SPLINE") {
      const lado = (c) => { const v = pares.filter((p) => p[0] === c).map((p) => Number(p[1])); return v.length ? v.reduce((x, y) => Math.max(x, y)) - v.reduce((x, y) => Math.min(x, y)) : 0; };
      const nudos = lado("40");
      if (nudos < 1e-5 || Math.max(lado("10"), lado("20"), lado("30")) < 1e-5) continue;
    }
    // Tabla que el lector dejó sin filas ni columnas (91, 92): no dibuja nada y la auditoría la borraba.
    if (que === "ACAD_TABLE" && !["91", "92"].some((c) => Number(pares.findLast((p) => p[0] === c)?.[1]) > 0)) continue;
    if (que === "DIMENSION") {
      const e = cota(pares);
      poner("0", e[0]);
      for (const [c, v] of e[1]) out.push(c, v);
      continue;
    }
    let salen = pares;
    if (seccion === "TABLES" && que === "LAYER" && normal && !pares.some((p) => p[0] === "390")) salen = [...pares, ["390", normal]];
    else if (que === "TABLE" && pares.some((p) => p[0] === "2" && p[1].trim() === "DIMSTYLE") && !pares.some((p) => p[1].trim() === "AcDbDimStyleTable")) salen = [...pares, ["100", "AcDbDimStyleTable"], ["71", "0"]];
    else if (que === "LTYPE") salen = tipoDeLinea(pares);
    else if (que === "STYLE" && !pares.some((p) => p[0] === "2" && p[1].trim())) salen = pares.filter((p) => p[0] !== "2").flatMap((p) => (p[0] === "70" ? [["2", ""], ["70", String(Number(p[1]) | 1)]] : [p]));
    else if ((que === "ATTDEF" || que === "ATTRIB" || que === "TEXT") && !pares.some((p) => p[0] === "1")) {
      const t = pares.findIndex((p) => p[0] === "40");
      salen = t < 0 ? pares : [...pares.slice(0, t + 1), ["1", ""], ...pares.slice(t + 1)];
    } else if (que === "MULTILEADER" || que === "MLEADER") {
      for (const e of directriz(pares, nuevo)) { poner("0", e[0]); for (const [c, v] of e[1]) out.push(c, v); }
      continue;
    }
    else if (que === "HATCH") salen = sombreado(pares);
    else if (que === "IMAGEDEF") salen = definicionDeImagen(pares);
    else if (seccion === "OBJECTS" && que === "DICTIONARY") {
      salen = [];
      for (let k = 0; k < pares.length; k++) {
        const apunta = pares[k][0] === "3" && ["350", "360"].includes(pares[k + 1]?.[0]);
        if (apunta && !vivos.has(pares[k + 1][1].trim().toUpperCase())) { k++; continue; }
        salen.push(pares[k]);
      }
      if (raiz === null) {
        raiz = pares.find((p) => p[0] === "5")?.[1].trim() ?? "0";
        if (estilos) salen.push(["3", "ACAD_PLOTSTYLENAME"], ["350", estilos]);
      }
    } else if (seccion === "OBJECTS" && que === "ENDSEC" && estilos && raiz !== null) {
      poner("0", "ACDBDICTIONARYWDFLT", "5", estilos, "330", raiz, "100", "AcDbDictionary", "281", "1", "3", "Normal", "350", normal, "100", "AcDbDictionaryWithDefault", "340", normal,
        "0", "ACDBPLACEHOLDER", "5", normal, "330", estilos);
    }
    poner("0", que);
    for (const [c, v] of salen) out.push(c, v);
  }
  const s = out.findIndex((v, i) => i % 2 === 1 && v.trim() === "$HANDSEED");
  if (s > 0) out[s + 2] = (mayor + 1).toString(16).toUpperCase();
  return `${out.join("\r\n")}\r\n`;
}

const DE_IMAGEN = new Set(["IMAGE", "IMAGEDEF", "IMAGEDEF_REACTOR"]);

// Registros de imagen del DXF: tipo, handle y pares. (Un plano sin imágenes no se vuelve a recorrer entero
// por pares: solo se buscan sus nombres.)
function registrosDeImagen(l) {
  const salen = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    if (l[i].trim() !== "0" || !DE_IMAGEN.has(l[i + 1].trim())) continue;
    const pares = [];
    for (let k = i + 2; k + 1 < l.length && l[k].trim() !== "0"; k += 2) pares.push([l[k].trim(), l[k + 1]]);
    salen.push({que: l[i + 1].trim(), h: (pares.find((p) => p[0] === "5")?.[1] ?? "").trim().toUpperCase(), pares});
  }
  return salen;
}

// Tamaño del píxel de una imagen: ancho en 11 y alto en 21 (la librería escribe el alto en 12). Sin el 21
// AutoCAD descartaba el dibujo entero. Devuelve los pares corregidos, o null si no se conoce el tamaño.
function definicionDeImagen(pares) {
  const i = pares.findIndex((p) => p[0] === "11"), alto = pares.find((p, k) => k > i && (p[0] === "21" || p[0] === "12"));
  if (i < 0 || !alto || !(Number(pares[i][1]) > 0) || !(Number(alto[1]) > 0)) return null;
  const resto = pares.filter((p) => p !== alto);
  return [...resto.slice(0, i + 1), ["21", alto[1]], ...resto.slice(i + 1)];
}

// Tramos con dibujo (74 ≠ 0) sin su estilo (340): se deja el tramo sin el dibujo.
function tipoDeLinea(pares) {
  const salen = [];
  for (let k = 0; k < pares.length;) {
    let fin = k + 1;
    if (pares[k][0] === "49") while (fin < pares.length && pares[fin][0] !== "49") fin++;
    const tramo = pares.slice(k, fin);
    const dibujo = pares[k][0] === "49" && tramo.some((p) => p[0] === "74" && Number(p[1]) !== 0) && !tramo.some((p) => p[0] === "340");
    salen.push(...(dibujo ? [tramo[0], ["74", "0"]] : tramo));
    k = fin;
  }
  return salen;
}

// Datos DSTYLE de una cota: van de a dos, el código de la variable (1070) y su valor. Una variable que
// apunta a otro objeto (342: bloque de la flecha…) sale sin valor si el lector no lo encontró, corre a
// las que siguen y la auditoría borraba la cota: se quita esa variable y manda la del estilo.
function estiloCompleto(datos) {
  const i = datos.findIndex((p) => p[0] === "1000" && p[1].trim() === "DSTYLE");
  if (i < 0) return datos;
  const fin = datos.findIndex((p, k) => k > i && p[0] === "1002" && p[1].trim() === "}");
  if (fin < 0) return datos;
  const salen = datos.slice(0, i + 2);
  for (let k = i + 2; k < fin;) {
    const variable = Number(datos[k][1]), apunta = variable >= 320 && variable < 370;
    if (apunta && datos[k + 1]?.[0] !== "1005") { k++; continue; }
    salen.push(...datos.slice(k, Math.min(k + 2, fin)));
    k += 2;
  }
  return [...salen, ...datos.slice(fin)];
}

// Cota lineal, alineada o de radio con los códigos de AutoCAD. Las demás (angulares, diámetro,
// coordenadas) no traen todos sus puntos: se inserta el bloque con su dibujo, que se ve igual.
function cota(pares) {
  const d = pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbDimension");
  const xd = pares.findIndex((p) => p[0] === "1001");
  const cuerpo = pares.slice(d + 1, xd < 0 ? pares.length : xd), extendidos = xd < 0 ? [] : estiloCompleto(pares.slice(xd));
  const sub = cuerpo.findIndex((p) => p[0] === "100");
  const comun = cuerpo.slice(0, sub < 0 ? cuerpo.length : sub), propio = sub < 0 ? [] : cuerpo.slice(sub + 1);
  const de = (lista, c, si = "0") => lista.find((p) => p[0] === c)?.[1] ?? si;
  const punto = (c, desde) => [[c, de(propio, desde)], [String(Number(c) + 10), de(propio, String(Number(desde) + 10))], [String(Number(c) + 20), de(propio, String(Number(desde) + 20))]];
  const clase = Number(de(comun, "70")) & 7;
  const base = (desde) => [...pares.slice(0, d + 1), ["2", de(comun, "2", "")], ...punto("10", desde),
    // 280 existe recién desde AC1024; 340 (estilo) y 12 no son grupos de una cota: el estilo va en 3.
    ...comun.filter((p) => !["2", "10", "20", "30", "12", "22", "32", "280", "340"].includes(p[0]))];
  const tiene = (c) => propio.some((p) => p[0] === c);
  if ((clase === 0 || clase === 1) && tiene("13") && tiene("14") && tiene("15")) {
    // Cota girada con sus dos puntos en la misma proyección (vertical guardada con ángulo 0): mediría
    // cero y la auditoría la borraba. Mide en la otra dirección.
    const giro = Number(de(propio, "50")), a = (giro * Math.PI) / 180;
    const vx = Number(de(propio, "14")) - Number(de(propio, "13")), vy = Number(de(propio, "24")) - Number(de(propio, "23"));
    const mide = Math.abs(vx * Math.cos(a) + vy * Math.sin(a)), cruzada = Math.abs(vy * Math.cos(a) - vx * Math.sin(a)), medida = Number(de(comun, "42"));
    const enLaOtra = clase === 0 && cruzada > 1e-4 && (mide < 1e-6 || (Math.abs(medida - cruzada) < 1e-4 && Math.abs(medida - mide) > 1e-3));
    return ["DIMENSION", [...base("15"), ["100", "AcDbAlignedDimension"], ...punto("13", "13"), ...punto("14", "14"), ["50", enLaOtra ? String(giro + 90) : de(propio, "50")],
      ...(clase === 0 ? [["100", "AcDbRotatedDimension"]] : []), ...extendidos]];
  }
  if (clase === 4 && tiene("13") && tiene("15")) {
    return ["DIMENSION", [...base("13"), ["100", "AcDbRadialDimension"], ...punto("15", "15"), ["40", de(propio, "40")], ...extendidos]];
  }
  return ["INSERT", [...pares.slice(0, d), ["100", "AcDbBlockReference"], ["2", de(comun, "2", "")], ["10", "0"], ["20", "0"], ["30", "0"]]];
}

// Directriz múltiple → LWPOLYLINE por cada línea y MTEXT con su texto (mismas capa y color).
function directriz(pares, nuevo) {
  const m = pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbMLeader");
  const comun = pares.slice(0, m).filter((p) => ["330", "8", "6", "48", "60", "62", "420", "370"].includes(p[0]));
  const base = (h) => [["5", h], ...comun.filter((p) => p[0] === "330"), ["100", "AcDbEntity"], ...comun.filter((p) => p[0] !== "330")];
  const cuerpo = pares.slice(m + 1), valor = (c) => cuerpo.find((p) => p[0] === c)?.[1];
  const salen = [];
  const i0 = cuerpo.findIndex((p) => p[0] === "171");
  let linea = null;
  const cerrar = () => {
    if (linea?.length > 1) salen.push(["LWPOLYLINE", [...base(nuevo()), ["100", "AcDbPolyline"], ["90", String(linea.length)], ["70", "0"], ...linea.flatMap(([x, y]) => [["10", x], ["20", y]])]]);
    linea = null;
  };
  for (const [c, v] of i0 < 0 ? [] : cuerpo.slice(i0)) {
    if (c === "90") { cerrar(); linea = []; }
    else if (c === "10" && linea) linea.push([v, "0"]);
    else if (c === "20" && linea?.length) linea.at(-1)[1] = v;
  }
  cerrar();
  const texto = valor("1");
  if (texto && valor("12") !== undefined) {
    salen.push(["MTEXT", [...base(nuevo()), ["100", "AcDbMText"], ["10", valor("12")], ["20", valor("22") ?? "0"], ["30", "0"], ["40", valor("40") ?? "0.1"], ["41", valor("42") ?? "0"], ["71", "1"], ["72", "5"], ["1", texto],
      ...(valor("7") ? [["7", valor("7")]] : []), ["50", valor("50") ?? "0"]]]);
  }
  return salen;
}

function sombreado(pares) {
  const m = pares.findIndex((p) => p[0] === "100" && p[1].trim() === "AcDbHatch");
  if (m < 0) return pares;
  const solido = pares.slice(m).find((p) => p[0] === "70")?.[1].trim() === "1";
  const asociativo = pares.findIndex((p, i) => i > m && p[0] === "71");
  const salen = [];
  let primero = true;
  for (let i = 0; i < pares.length; i++) {
    // El primer contorno es el exterior (bit 1): con estilo «exterior» (75 = 1) y sin ninguno marcado,
    // la auditoría de AutoCAD borraba el sombreado.
    if (i > m && pares[i][0] === "92" && primero) { salen.push(["92", String(Number(pares[i][1]) | 1)]); primero = false; continue; }
    salen.push(i === asociativo ? ["71", "0"] : pares[i]);
    // Borde curvo (spline): sus puntos de ajuste (97 y 11/21) existen recién desde AC1024.
    if (i > m && pares[i][0] === "72" && pares[i][1].trim() === "4") {
      while (i + 1 < pares.length && pares[i + 1][0] !== "97") salen.push(pares[++i]);
      i++;
      while (["11", "21"].includes(pares[i + 1]?.[0])) i++;
    }
  }
  if (!solido) return salen;
  // Tras el tipo de patrón (76) sigue el número de puntos semilla (98).
  const tipoPatron = salen.findLastIndex((p) => p[0] === "76");
  const semillas = salen.findIndex((p, i) => i > tipoPatron && p[0] === "98");
  if (tipoPatron >= 0 && semillas > tipoPatron) salen.splice(tipoPatron + 1, semillas - tipoPatron - 1);
  return salen;
}

// Los patrones que la librería genera por nombre (ANSI31, NET, AR-CONC…) guardan el paso entre líneas
// medido desde la propia línea, como en el .pat. El DXF lo pide en ejes del dibujo: sin girarlo, una
// trama vertical tenía el paso paralelo a sí misma. (Los leídos de un DWG ya vienen girados.)
export function lineasDePatronGiradas(lineas, giro = 0) {
  const girar = (p, a) => ({x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a)});
  return lineas.map((q) => ({...q, angle: q.angle + giro, base: girar(q.base, giro), offset: girar(q.offset, q.angle + giro)}));
}

// DXF del dibujo para AutoCAD. AcDbHatch: la clase de la librería (para corregir sus patrones).
export function exportarDxfAutocad(database, {AcDbHatch} = {}) {
  const p = AcDbHatch?.prototype, original = p?.dxfOutFields;
  if (original) {
    p.dxfOutFields = function (filer) {
      this.updatePredefinedPatternDefinitionLines?.();
      if (!this._definitionLinesAutoGenerated || !this._definitionLines?.length) return original.call(this, filer);
      const guardadas = this._definitionLines;
      this._definitionLines = lineasDePatronGiradas(guardadas, this.getEffectivePatternAngle?.() ?? 0);
      try { return original.call(this, filer); } finally { this._definitionLines = guardadas; }
    };
  }
  try {
    return dxfParaAutocad(database.dxfOut(undefined, 6, VERSION_DXF_AUTOCAD));
  } finally {
    if (original) p.dxfOutFields = original;
  }
}

// Al abrir un DXF la librería genera las líneas del patrón por su nombre y agrega además las del
// archivo: el achurado quedaba doble (y el girado, con dos direcciones) y al guardar se volvía a
// doblar. Mandan las del archivo, que ya traen su giro.
export function instalarPatronesDeDxf(AcDbHatch) {
  const p = AcDbHatch?.prototype, original = p?.dxfInFields;
  if (typeof original !== "function" || original.novacadPatron) return;
  const leer = function (...args) {
    const r = original.apply(this, args);
    if (this._definitionLinesAutoGenerated && this._definitionLines?.length) {
      const todas = this._definitionLines;
      this._definitionLines = [];
      this._definitionLinesAutoGenerated = false;
      this.updatePredefinedPatternDefinitionLines();
      const propias = todas.slice(this._definitionLines.length);
      if (propias.length) { this._definitionLines = propias; this._definitionLinesAutoGenerated = false; }
    }
    return r;
  };
  leer.novacadPatron = true;
  p.dxfInFields = leer;
}

// «Exportar DXF» del visor: mismo nombre y descarga, con el contenido corregido.
export function instalarDxfAutocad({AcApDxfConvertor, AcApDocManager, AcDbHatch}) {
  const p = AcApDxfConvertor?.prototype;
  if (!p || typeof p.convert !== "function" || p.convert.novacadAutocad) return;
  const convertir = function () {
    const doc = AcApDocManager.instance.curDocument;
    const contenido = exportarDxfAutocad(doc.database, {AcDbHatch});
    this.createFileAndDownloadIt(contenido, `${this.getBaseName(doc.fileName || doc.docTitle)}.dxf`);
  };
  convertir.novacadAutocad = true;
  p.convert = convertir;
}
