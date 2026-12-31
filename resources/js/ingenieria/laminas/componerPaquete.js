// Composición por contenido: sin número fijo de láminas ni datos de otro módulo.
//
// Reparte los planos del proyecto actual en láminas del formato del despacho como lo hace el
// ingeniero (formatoDespacho.js → repartoDespacho): cimentación y cimiento corrido, tabiquería,
// losas, pórticos con la escalera… Cada familia empieza lámina nueva salvo que quepa entera en
// el espacio libre de la anterior (módulos chicos: todo en dos láminas, como el módulo XIV).
// Dentro de la lámina cada plano ocupa un rectángulo libre (arriba a la izquierda primero),
// con su título debajo, y nada pisa el rótulo de la esquina inferior derecha.
//
// Escalas estándar (1/25, 1/30, 1/40, 1/50…): todas las plantas del paquete con la misma
// escala y todos los pórticos con la misma, la mayor que entra en la lámina.

import {formatoDespacho, repartoDespacho, nombrePlanoLamina, rotuloDespacho} from "./formatoDespacho.js";
import {anchoArial, anchoTexto} from "./rotulo.js";
import {HOLGURA} from "./cajasTexto.js";

const DENOMINADORES = [10, 20, 25, 30, 35, 40, 50, 75, 100, 125, 150, 200, 250, 300];
const AUXILIARES = /^(cuadro|notas$|corte$|detalle)/;
const PLANTAS = new Set(["cimentacion", "cimiento", "tabiqueria", "losa", "losaTecho"]);
// La mayor escala estándar (50/den: x2 = 1/25, x1 = 1/50) ≤ nominal con la que entra el contenido.
// Título de un dibujo en la lámina: "MÓDULO XIV - PLANO DE CIMENTACIÓN" cuando el proyecto nombra la parte
// de la obra (módulo, bloque…), como en los expedientes del despacho. El nombre de una vista o de un nivel
// ("PLANTA", "1ER NIVEL", "PLANTA TÍPICA", "PLANO- TABIQUERIA 1° NIVEL" de un expediente) no dice nada en
// el título: el título va solo.
const NOMBRE_DE_VISTA = /^(PLANTA|PRIMER|SEGUNDO|TERCER|CUARTO|QUINTO|SEXTO|\d+\s*(°|ER|DO|RO|TO|VO|NO|MO)?\s*(NIVEL|PISO)|NIVEL|PISO|TECHO|AZOTEA|ARQUITECTURA|DISTRIBUCI[OÓ]N|PROYECTO|S[OÓ]TANO|SEMIS[OÓ]TANO|MODEL|LAYOUT|PLANOS?|TABIQUER[IÍ]A|CIMENTACI[OÓ]N|ESTRUCTURAS?)\b/i;
export const prefijoDeTitulo = (proyecto) => { const p = String(proyecto ?? "").trim(); return p && !NOMBRE_DE_VISTA.test(p) ? p : ""; };
export const tituloDeLamina = (proyecto, titulo) => (prefijoDeTitulo(proyecto) ? `${prefijoDeTitulo(proyecto)} - ${titulo}` : titulo);

export function escalaEstandar(nominal, maxima) {
  const den = DENOMINADORES.find((d) => 50 / d <= Math.min(nominal, maxima) + 1e-9);
  return den ? 50 / den : Math.min(nominal, maxima);
}

// Rectángulos libres de una lámina (maxrects): colocar parte los libres que toca.
function ocupar(libres, r) {
  const fuera = [];
  for (const l of libres) {
    if (r.x >= l.x + l.w || r.x + r.w <= l.x || r.y >= l.y + l.h || r.y + r.h <= l.y) { fuera.push(l); continue; }
    if (r.x > l.x) fuera.push({x: l.x, y: l.y, w: r.x - l.x, h: l.h});
    if (r.x + r.w < l.x + l.w) fuera.push({x: r.x + r.w, y: l.y, w: l.x + l.w - r.x - r.w, h: l.h});
    if (r.y > l.y) fuera.push({x: l.x, y: l.y, w: l.w, h: r.y - l.y});
    if (r.y + r.h < l.y + l.h) fuera.push({x: l.x, y: r.y + r.h, w: l.w, h: l.y + l.h - r.y - r.h});
  }
  const utiles = fuera.filter((l) => l.w > 0.05 && l.h > 0.05);
  return utiles.filter((a, i) => !utiles.some((b, j) => j !== i && a.x >= b.x - 1e-9 && a.y >= b.y - 1e-9 && a.x + a.w <= b.x + b.w + 1e-9 && a.y + a.h <= b.y + b.h + 1e-9 && (j < i || a.w * a.h < b.w * b.h)));
}
// Esquina de la lámina que el ingeniero usa para cada tipo de bloque (medido en 168 láminas):
// plantas y pórticos arriba a la izquierda (95 %); notas en la columna derecha, arriba (88 %);
// cuadros y tablas a la derecha, sobre el rótulo; columnetas y viguetas en una banda baja.
// Los detalles de losa y cubierta siguen a los demás dibujos: abajo quedaban solos en medio de un hueco.
const ESQUINA = {notas: "derArriba", cuadroColumnas: "derAbajo", cuadroVigas: "derAbajo", cuadroEmpalmes: "derAbajo", cuadroColumnetas: "izqAbajo"};
// Lugar donde entra un rectángulo w×h (sin la separación), en la esquina preferida de su tipo
// dentro de cada hueco libre; sin preferencia, el más arriba y a la izquierda.
function lugar(libres, w, h, esquina = "izqArriba") {
  let mejor = null;
  for (const l of libres) {
    if (w > l.w + 1e-9 || h > l.h + 1e-9) continue;
    const der = esquina.startsWith("der"), abajo = esquina.endsWith("Abajo");
    const x = der ? l.x + l.w - w : l.x, y = abajo ? l.y : l.y + l.h - h;
    // Puntaje: primero la altura pedida (arriba o abajo), después el lado (izquierda o derecha).
    const pv = abajo ? -y : y + h, ph = der ? x + w : -x;
    if (!mejor || pv > mejor.pv + 0.05 || (Math.abs(pv - mejor.pv) <= 0.05 && ph > mejor.ph)) mejor = {x, y, pv, ph};
  }
  return mejor && {x: mejor.x, y: mejor.y, w, h};
}

const anchoTitulo = (t, h) => Math.max(anchoArial(t, h) * 1.05, anchoTexto(t, h) * HOLGURA);

const r6 = (v) => Math.round(v * 1e6) / 1e6;
// Cuánto se agranda entera una tabla o un detalle sin escala para que su letra más chica llegue al mínimo impreso.
function ampliacion(it, hMin, nominal) {
  if (!hMin || !it.tabla) return 1;
  const h = Math.min(...it.contenido.primitivas.filter((p) => p.type === "text" && p.h > 0).map((p) => p.h * nominal));
  return Number.isFinite(h) && h < hMin ? Math.min(hMin / h, 1.7) : 1;
}

export function componerPaqueteLaminas(datos) {
  // La escala mayor de los pórticos chicos que no agrega una hoja ni deja fuera un detalle que con la escala normal
  // sí entraba (con pórticos a 1/25 se perdían cinco: recubrimientos, ganchos, estribos…). Si ninguna cumple las
  // dos cosas, la que menos detalles pierde sin agregar hoja; si todas la agregan, la mayor.
  const vistas = new Map(), primera = componer(datos, vistas);
  if (!primera.mayores.length) return primera.paquete;
  const base = componer(datos, vistas, primera.nominalPortico), hojas = base.paquete.hojas.length;
  let mejor = null;
  for (const [i, s] of primera.mayores.entries()) {
    const c = i ? componer(datos, vistas, s) : primera;
    if (c.paquete.hojas.length > hojas) continue;
    if (c.fuera.length <= base.fuera.length) return c.paquete;
    if (!mejor || c.fuera.length < mejor.fuera.length) mejor = c;
  }
  return (mejor ?? primera).paquete;
}

function componer({contenidos, marco, escalaPlanos = 1, reparto = repartoDespacho(), proyecto = "", letraMinima = null}, vistas, fijada = null) {
  const valido = marco && Number.isFinite(marco.x1 - marco.x0) && Number.isFinite(marco.y1 - marco.y0)
    && marco.x1 - marco.x0 >= 12 && marco.y1 - marco.y0 >= 12;
  const formato = valido ? marco : formatoDespacho();
  const w = formato.x1 - formato.x0, h = formato.y1 - formato.y0;
  const f = Math.min(w / 41, h / 28.7);
  // Banda del título algo más alta y título más separado del bloque: los textos del pie del
  // bloque (N.F.C., niveles) no deben tocarlo.
  const margen = 0.5 * f, sep = 0.6 * f, altoTitulo = 0.25 * f, bandaTitulo = 1.2 * f;
  const rot = rotuloDespacho({x: 0, y: 0, x1: w, y1: h});
  const rotW = rot.caja.x1 - rot.caja.x0, rotH = rot.caja.y1 - rot.caja.y0;
  const utilW = w - 2 * margen, utilH = h - 2 * margen;
  // Lo más grande que entra en una lámina vacía: a lo alto junto al rótulo o a lo ancho sobre él.
  const maxima = (cw, ch, banda) => Math.max(
    Math.min((utilW - rotW - sep) / cw, (utilH - banda) / ch),
    Math.min(utilW / cw, (utilH - rotH - sep - banda) / ch));

  const items = contenidos.filter((c) => c?.contenido && c.caja && c.caja.x1 > c.caja.x0 && c.caja.y1 > c.caja.y0).map((c) => {
    const cw = c.caja.x1 - c.caja.x0, ch = c.caja.y1 - c.caja.y0;
    const conTitulo = Boolean(c.titulado && c.contenido.titulo);
    return {...c, cw, ch, conTitulo, banda: conTitulo ? bandaTitulo : 0, ancho: conTitulo ? anchoTitulo(tituloDeLamina(proyecto, c.contenido.titulo), altoTitulo) : 0};
  });
  // (anchoTitulo: el sitio que la revisión de encimados le cuenta; con menos, partía el título en renglones.)
  // Una escala por grupo: plantas juntas, pórticos juntos; lo demás por separado.
  const grupo = (it) => (PLANTAS.has(it.tipo) ? "plantas" : it.tipo === "portico" ? "porticos" : it.tipo === "corte" && /^corte\d/.test(it.id) ? "cortes" : it.id.replace(/^(detalleZapata).*$/, "$1"));
  // Los cortes van juntos (misma escala, como el ingeniero); el detalle típico de aligerado, que es
  // ancho, va aparte: antes compartían escala y él achicaba los cortes a letra de 0.8 mm impresa. Igual los
  // detalles de zapata, platea y muro: una zapata corrida de 32 m bajaba los cortes 1-1 y 2-2 a 1/75.
  const hMin = letraMinima ? letraMinima(w) : 0;
  // El dibujo como queda a la escala s: su letra chica sube al mínimo impreso y su caja crece con ella.
  const aEscala = (it, s) => {
    if (!hMin || !it.acomodar) return {caja: it.caja, cw: it.cw, ch: it.ch};
    const clave = r6(s), previas = vistas.get(it.contenido) ?? vistas.set(it.contenido, new Map()).get(it.contenido);
    if (!previas.has(clave)) { const v = it.acomodar(it.contenido, s, hMin), caja = v.caja ?? it.caja; previas.set(clave, {...v, caja, cw: caja.x1 - caja.x0, ch: caja.y1 - caja.y0}); }
    return previas.get(clave);
  };
  // Pórticos chicos (caseta de 2 m de luz): a 1/50 sus notas a la letra mínima son más anchas que el vano y pisan las
  // columnas. Van a la mayor escala con que aún entran cuatro en una lámina, hasta 1/25.
  const porticos = items.filter((it) => it.tipo === "portico"), nominalPortico = Math.min(...porticos.map((it) => it.nominal ?? escalaPlanos));
  const entranCuatro = (s) => porticos.every((it) => { const v = aEscala(it, s); return v.cw * s <= utilW / 2 - sep && v.ch * s + it.banda <= utilH / 2 - sep; });
  const mayores = hMin && porticos.length && !fijada ? DENOMINADORES.filter((d) => d >= 25 && 50 / d > nominalPortico).map((d) => 50 / d).filter(entranCuatro) : [];
  const escalaPortico = fijada ?? mayores[0] ?? nominalPortico;
  const escalas = new Map();
  for (const it of items) {
    const g = grupo(it), nominal = it.tipo === "portico" && hMin ? escalaPortico : (it.nominal ?? escalaPlanos) * ampliacion(it, hMin, it.nominal ?? escalaPlanos);
    let s = nominal;
    // Con menos escala la letra ocupa más dentro del dibujo: se vuelve a medir hasta que entre.
    for (let i = 0; i < 6; i++) {
      const v = aEscala(it, s), tope = it.conTitulo && !it.contenido.sinEscala ? escalaEstandar(nominal, maxima(v.cw, v.ch, it.banda)) : Math.min(nominal, maxima(v.cw, v.ch, it.banda));
      if (tope >= s - 1e-9) break;
      s = tope;
    }
    escalas.set(g, Math.min(escalas.get(g) ?? Infinity, s));
  }
  for (const it of items) {
    it.escala = escalas.get(grupo(it));
    const v = aEscala(it, it.escala);
    Object.assign(it, {caja: v.caja, cw: v.cw, ch: v.ch, acomodado: v.primitivas});
    it.w = Math.max(it.cw * it.escala, it.ancho);
    it.h = it.ch * it.escala + it.banda;
  }

  // Familias en el orden del ingeniero; cuadros y especificaciones con la cimentación.
  const familias = reparto.familias.map((tipos) => ({tipos, items: []}));
  const familiaDe = (tipo) => familias.find((fm) => fm.tipos.includes(tipo));
  const deCimentacion = familiaDe("cimentacion") ?? familias[0];
  for (const it of items) {
    if (it.repetible || it.relleno) continue;
    // El cuadro de columnetas, con la tabiquería (donde se ven las columnetas), como el ingeniero en
    // sus expedientes; sin lámina de tabiquería, con la cimentación.
    // con: el dibujo que va en la lámina de otra familia (la cubierta liviana, con sus pórticos: VINCHOS 12).
    const fm = (it.con && familiaDe(it.con)) || (familiaDe(it.tipo) ?? (it.tipo === "corte" ? familiaDe("cimiento") ?? deCimentacion : it.tipo === "detalleLosa" ? familiaDe("losa") ?? deCimentacion : it.tipo === "cuadroVigas" ? familiaDe("portico") ?? deCimentacion
      : it.tipo === "cuadroColumnetas" && contenidos.some((c) => c?.tipo === "tabiqueria" && c.contenido) ? familiaDe("tabiqueria") ?? deCimentacion : /^cuadro|^notas$/.test(it.tipo) ? deCimentacion : null));
    if (fm) fm.items.push(it); else familias.push({tipos: [it.tipo], items: [it]});
  }
  const rango = (it) => { const i = reparto.orden.indexOf(it.tipo); return i < 0 ? reparto.orden.length : i; };
  for (const fm of familias) fm.items.sort((a, b) => rango(a) - rango(b) || items.indexOf(a) - items.indexOf(b));

  const hojas = [];
  const nuevaHoja = () => {
    const ox = hojas.length * (w + 3 * f);
    const hoja = {ox, libres: ocupar([{x: margen, y: margen, w: utilW, h: utilH}], {x: rot.caja.x0 - sep, y: 0, w: rotW + sep, h: rotH + sep}), colocados: [], tipos: new Set(), familia: null};
    hojas.push(hoja);
    return hoja;
  };
  const colocar = (hoja, it) => {
    const r = lugar(hoja.libres, it.w, it.h, ESQUINA[it.tipo]);
    if (!r) return false;
    hoja.libres = ocupar(hoja.libres, {x: r.x - sep / 2, y: r.y - sep / 2, w: r.w + sep, h: r.h + sep});
    hoja.colocados.push({it, r});
    hoja.tipos.add(it.tipo);
    return true;
  };
  const cabeEntera = (hoja, lista) => {
    let libres = hoja.libres;
    for (const it of lista) {
      const r = lugar(libres, it.w, it.h, ESQUINA[it.tipo]);
      if (!r) return false;
      libres = ocupar(libres, {x: r.x - sep / 2, y: r.y - sep / 2, w: r.w + sep, h: r.h + sep});
    }
    return true;
  };
  const ocupacionHoja = (hoja) => hoja.colocados.reduce((acc, {r}) => acc + r.w * r.h, 0) / (utilW * utilH);
  const diferidos = [];
  for (const fm of familias) {
    if (!fm.items.length) continue;
    const ultima = hojas.at(-1);
    const principales = fm.items.filter((it) => !AUXILIARES.test(it.tipo));
    // Cada familia de planos abre su lámina, como el ingeniero (medido en 22 módulos: losa con
    // cimentación 1/22, losa con pórticos 1/22, cimiento con pórticos 0/17). Lo que queda libre lo
    // llenan los cuadros y los detalles estándar. Una familia sin planos (solo cuadros o notas)
    // va en el hueco de la anterior si cabe entera. Excepción del módulo chico: si juntas ocupan
    // menos del 40 % de la lámina van juntas (módulo 14: 34 %, dos láminas; módulo 8: 48 % y
    // módulo 15: 59 %, separadas, como el ingeniero).
    const areaFamilia = principales.reduce((acc, it) => acc + it.w * it.h, 0) / (utilW * utilH);
    // Con las plantas a 1/25 (módulo chico) el ingeniero junta cimentación, cimiento y losa en una lámina.
    // y sus pórticos van con la losa (módulo 14: dos láminas); nunca los pórticos con la cimentación.
    const limite = escalaPlanos > 1 && !(fm.tipos.includes("portico") && ultima?.tipos.has("cimentacion")) ? 0.8 : 0.4;
    const comparte = ultima && cabeEntera(ultima, principales.length ? principales : fm.items) && (!principales.length || ocupacionHoja(ultima) + areaFamilia < limite);
    // Sin un plano propio y sin sitio en la anterior, sus cuadros y detalles esperan a los huecos de las demás: abrir
    // lámina para ellos dejaba una sin ningún plano (la nave con cubierta liviana, que no tiene losa).
    const propias = comparte || !principales.length && ultima ? [ultima] : [nuevaHoja()];
    for (const it of fm.items) {
      // Primero en las láminas de esta familia (rellena huecos); si no entra, lámina nueva.
      if (propias.some((hoja) => colocar(hoja, it))) continue;
      // Cuadros, notas y detalles que no caben con su familia no abren una lámina solos:
      // van al final donde haya espacio (como el ingeniero, que los reparte en los huecos).
      if (AUXILIARES.test(it.tipo)) { diferidos.push(it); continue; }
      const hoja = nuevaHoja();
      propias.push(hoja);
      if (!colocar(hoja, it)) {
        // Más grande que una lámina vacía (no debería pasar): se reduce hasta que entre.
        const k = Math.min((utilW - rotW - sep) / it.w, (utilH) / it.h, 1) * 0.98;
        it.escala *= k; it.w *= k; it.h = (it.h - it.banda) * k + it.banda;
        colocar(hoja, it);
      }
    }
  }
  for (const it of diferidos) {
    if (hojas.some((hoja) => colocar(hoja, it))) continue;
    const hoja = nuevaHoja();
    colocar(hoja, it);
  }
  // Detalles estándar del despacho (relleno): en el hueco que quede, primero en la lámina de su
  // familia (los de columna con la cimentación, los de losa con el aligerado) y si no en la más
  // vacía. Nunca abren una lámina: si no caben, no van (como el ingeniero, que llena lo que sobra).
  // La familia puede ser una lista en orden de preferencia (["tabiqueria", "cimiento"]). Orden de
  // colocación, como en las láminas del ingeniero: primero lo propio de cada plano (detalles de UNA
  // familia: los de losa con el aligerado), después una vez cada tabla general (a la lámina más
  // vacía) y al final los de varias familias; las copias de las generales llenan lo que sobre.
  // (Antes una lámina cargada al 55 % cedía sus detalles a la más vacía para no dejar una casi en
  // blanco; las tablas generales repetidas ya llenan esas láminas y el detalle se queda con su plano.)
  const ocupacion = ocupacionHoja;
  const grupoRelleno = (it) => (it.general ? 1 : typeof it.familia === "string" ? 0 : 2);
  for (const it of items.filter((x) => x.relleno).sort((a, b) => grupoRelleno(a) - grupoRelleno(b))) {
    const fams = [].concat(it.familia ?? []);
    const pref = (hoja) => { const i = fams.findIndex((t) => hoja.tipos.has(t)); return i < 0 ? fams.length : i; };
    const orden = [...hojas].sort((a, b) => pref(a) - pref(b) || ocupacion(a) - ocupacion(b));
    if (orden.some((hoja) => colocar(hoja, it)) || !it.conTitulo || it.contenido.sinEscala) continue;
    // Sin hueco a su escala: a la siguiente estándar, hasta la mitad (la letra no baja del mínimo impreso).
    for (const den of DENOMINADORES.map((d) => 50 / d).filter((e) => e < it.escala - 1e-9 && e >= it.escala / 2 - 1e-9).sort((a, b) => b - a)) {
      const v = aEscala(it, den), menor = {...it, escala: den, caja: v.caja, cw: v.cw, ch: v.ch, acomodado: v.primitivas, w: Math.max(v.cw * den, it.ancho), h: v.ch * den + it.banda};
      if (orden.some((hoja) => colocar(hoja, menor))) break;
    }
  }
  // Cuadros repetidos en las láminas donde el ingeniero también los pone (pórticos), solo si caben: una copia no le
  // quita el sitio a un detalle que va una sola vez.
  for (const it of items.filter((x) => x.repetible)) {
    for (const hoja of hojas) {
      if (!reparto.cuadrosCon.some((t) => hoja.tipos.has(t)) || hoja.tipos.has(it.tipo)) continue;
      if (hoja.tipos.has("cimentacion")) continue;
      const copia = {...it};
      if (lugar(hoja.libres, copia.w, copia.h)) colocar(hoja, copia);
    }
  }
  // Tablas generales (desarrollo, traslapes, ganchos, ubicación de empalmes, desencofrado,
  // encuentros): el ingeniero las repite en cada lámina para que cada una se lea sola en obra
  // (medido en todas las láminas de sus expedientes). Van al final, en el hueco que quede, por
  // prioridad; nunca desplazan otra cosa ni abren lámina. generalEn: solo en las láminas con esos
  // tipos (el cuadro de viguetas, en cada lámina de pórticos).
  const generales = items.filter((x) => x.general && x.relleno).sort((a, b) => a.general - b.general);
  for (const hoja of hojas) {
    for (const it of generales) {
      if (hoja.colocados.some((c) => c.it.id === it.id)) continue;
      if (it.generalEn && !it.generalEn.some((t) => hoja.tipos.has(t))) continue;
      if (lugar(hoja.libres, it.w, it.h)) colocar(hoja, {...it});
    }
  }

  // Lo que no entró en ninguna lámina: nunca en silencio.
  const puestos = new Set(hojas.flatMap((hoja) => hoja.colocados.map((c) => c.it.id)));
  const fuera = items.filter((it) => !puestos.has(it.id)).map((it) => it.contenido.titulo ?? it.id);

  const resultado = hojas.map((hoja, i) => {
    const ox = hoja.ox;
    const espacios = [], planos = {}, tipos = [];
    hoja.colocados.forEach(({it, r}, j) => {
      const id = hoja.colocados.findIndex((c) => c.it.id === it.id) === j ? it.id : `${it.id}#${j}`;
      const dw = it.cw * it.escala, dh = it.ch * it.escala;
      espacios.push({id, tipo: it.tipo, titulado: it.conTitulo, escala: it.escala, extension: it.caja, ...(it.acomodado ? {acomodado: it.acomodado} : {}),
        caja: {x: ox + r.x + (r.w - dw) / 2, y: r.y + it.banda, x1: ox + r.x + (r.w + dw) / 2, y1: r.y + r.h},
        titulo: it.conTitulo ? {x: ox + r.x + Math.max(0, (r.w - Math.max(dw, it.ancho)) / 2), y: r.y + it.banda - 0.6 * f, alto: altoTitulo} : null});
      planos[id] = it.contenido;
      tipos.push(it.tipo);
    });
    const mover = (p) => ({...p, ...(p.a ? {a: [p.a[0] + ox, p.a[1]], b: [p.b[0] + ox, p.b[1]]} : {}), ...(p.at ? {at: [p.at[0] + ox, p.at[1]]} : {})});
    return {
      lamina: {marco: {x: ox, y: 0, x1: ox + w, y1: h}, espacios, titulos: [], plano: nombrePlanoLamina(tipos), tipos: [...new Set(tipos)],
        rotulo: rot.campos.map((c) => ({...c, x: c.x + ox})), rotuloDibujo: [...rot.lineas, ...rot.etiquetas].map(mover)},
      extra: {x: 0, y: 0}, planos, porticos: [], indice: i,
    };
  });
  const paquete = {hojas: resultado, formato: {ancho: w, alto: h, unidades: "metros de dibujo", origen: formato.origen ?? "marco del despacho", referencia: formato.referencia ?? null},
    reparto: {familias: reparto.familias, aprendido: reparto.aprendido, modulos: reparto.modulos},
    avisos: fuera.length ? [`Sin sitio en las láminas (${fuera.length}): ${fuera.join("; ")}. Agrégalos en otra lámina si el proyecto los necesita.`] : []};
  return {paquete, nominalPortico, mayores, fuera};
}
