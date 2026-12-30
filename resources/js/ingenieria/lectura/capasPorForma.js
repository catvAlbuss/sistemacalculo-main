// Reconoce qué dibuja cada capa por su forma, no por su nombre: «CAPA-07» o «LAYER3» de otro
// arquitecto también son ejes, columnas o muros. Rasgos geométricos por capa → red neuronal propia
// (aprendizaje/redCapas.js, entrenada en Rust con entrenador-rust/), sin IA externa ni tokens.
//
// Solo actúa cuando hace falta: si al plano le falta un papel clave (ejes o columnas) entre
// los nombres conocidos. Un plano con capas del despacho se lee exactamente igual que antes.

import {RED_CAPAS} from "../aprendizaje/redCapas.js";
import {contornosDeLineas} from "./contornosDeLineas.js";
import {detectarVistas, leerVista} from "./lectorPlano.js";

export const PAPELES = ["eje", "columna", "muro", "puerta", "ventana", "texto", "cota", "mueble", "piso", "proyeccion", "otro"];
export const PAPELES_CLAVE = ["eje", "columna"];
// Nombre con el que el lector reconoce cada papel.
export const NOMBRE_DE_PAPEL = {eje: "EJES", columna: "COLUMNAS", muro: "MUROS", puerta: "PUERTAS", ventana: "VENTANAS", texto: "TEXTOS",
  cota: "COTAS", mueble: "MOBILIARIO", piso: "PISOS", proyeccion: "PROYECCIONES", otro: "DETALLES"};

// Papel que dice el nombre de la capa (null: el nombre no dice nada).
const POR_NOMBRE = [
  ["eje", /(^|[^a-z])ejes?([^a-z]|$)|axis|(^|[^a-z])grid/i],
  ["otro", /elevaci|corte|secci[oó]n|detalle|cuadro|membr|menbr|rotulo|acero|fierro|estribo|viga|vigueta|zapata|cimient|cimentac|ladrillo|losa|desag|tuber|agua|electr|techo|baranda|escaler|tarraj/i],
  ["cota", /cota|acot|(^|[^a-z])dims?([^a-z]|$)/i],
  ["texto", /te?xt|t[ií]tulo|letra|indicador|nivel|ambiente|iden$/i],
  ["proyeccion", /proy/i],
  ["mueble", /mobil|movil|mueb|amobl|equip|sanit|sanr|aparato|furn|fixt|accesorio/i],
  ["puerta", /puerta|door/i],
  ["ventana", /ventana|glaz|window|mampara/i],
  ["piso", /piso|textur|achur|hatch|patt|cielo|vereda|jard/i],
  ["columna", /col(umn|s?$|s?[^a-z])|placa|estruc/i],
  ["muro", /muro|wall|tabique|alba[ñn]il/i],
];
export function papelPorNombre(capa) {
  const n = String(capa ?? "").trim();
  if (/^(0|defpoints)$/i.test(n)) return null;
  for (const [papel, re] of POR_NOMBRE) if (re.test(n)) return papel;
  return null;
}

// Unidades del dibujo por metro, según la altura habitual de sus textos (0.05–0.5 m en planta).
export function unidadesPorMetro(items) {
  const altos = items.filter((it) => it.tipo === "texto" && it.alto > 0).map((it) => it.alto).sort((a, b) => a - b);
  const m = altos[Math.floor(altos.length / 2)] ?? 0.15;
  return m >= 40 ? 1000 : m >= 3 ? 100 : 1;
}

const ROTULO_CORTO = /^[A-Za-z0-9]{1,3}\s*(?:[´'`’]{1,2}|")?$/;
const NUMERO = /^\s*[±+-]?\d+[.,]\d+\s*m?$/;
const cuantil = (orden, q) => orden.length ? orden[Math.min(orden.length - 1, Math.floor(q * orden.length))] : 0;
const lg = (v) => Math.log10(Math.max(1e-3, v));

// Reparte hasta `max` elementos a lo largo de la lista (siempre los mismos).
const muestra = (lista, max) => lista.length <= max ? lista : Array.from({length: max}, (_, i) => lista[Math.floor((i * lista.length) / max)]);

export const RASGOS = ["cantidad", "lineas", "polis", "circulos", "textos", "enBloque", "largo10", "largo50", "largo90", "ortogonal", "seg01", "seg05", "seg2", "seg5",
  "segMas", "cerradas", "cajaColumna", "cajaChica", "cajaGrande", "compacta", "vertices", "radio", "radioBurbuja", "burbuja", "tocaBurbuja", "rotulos", "numeros",
  "palabras", "altoTexto", "paralelo", "paralelo10", "rejilla", "alineadas", "largoTotal"];

// Rasgos de cada capa: Map capa → vector (en el orden de RASGOS).
export function rasgosDeCapas(items, k = unidadesPorMetro(items)) {
  const porCapa = new Map();
  for (const it of items) { const l = porCapa.get(it.capa); if (l) l.push(it); else porCapa.set(it.capa, [it]); }
  // Burbujas de eje por su forma: círculo con un rótulo corto adentro (en la capa que sea).
  const celda = 1.0 * k, llave = (x, y) => `${Math.floor(x / celda)},${Math.floor(y / celda)}`;
  const rotulos = new Map();
  for (const it of items) {
    if (it.tipo !== "texto" || !it.centro || !ROTULO_CORTO.test(it.texto ?? "")) continue;
    const c = llave(it.centro.x, it.centro.y); const l = rotulos.get(c); if (l) l.push(it.centro); else rotulos.set(c, [it.centro]);
  }
  const vecinas = (mapa, x, y) => {
    const cx = Math.floor(x / celda), cy = Math.floor(y / celda), out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = mapa.get(`${cx + i},${cy + j}`); if (l) out.push(...l); }
    return out;
  };
  const burbujas = new Map(), esBurbuja = new Set();
  for (const it of items) {
    if (it.tipo !== "circulo" || !it.centro || it.radio < 0.1 * k || it.radio > 0.8 * k) continue;
    if (!vecinas(rotulos, it.centro.x, it.centro.y).some((c) => Math.hypot(c.x - it.centro.x, c.y - it.centro.y) <= it.radio * 1.2)) continue;
    esBurbuja.add(it);
    const c = llave(it.centro.x, it.centro.y), o = {x: it.centro.x, y: it.centro.y, r: it.radio}; const l = burbujas.get(c); if (l) l.push(o); else burbujas.set(c, [o]);
  }
  const salida = new Map();
  for (const [capa, lista] of porCapa) {
    const n = lista.length, largos = [], segs = [];
    let lineas = 0, polis = 0, circulos = 0, textos = 0, bloque = 0, cerradas = 0, columna = 0, chica = 0, grande = 0, compacta = 0, verts = 0, burb = 0, rot = 0, num = 0, pal = 0;
    const radios = [], altos = [];
    for (const it of lista) {
      if (it.bloque) bloque++;
      if (it.tipo === "texto") {
        textos++; altos.push((it.alto || 0) / k); const t = it.texto ?? "";
        if (ROTULO_CORTO.test(t)) rot++; if (NUMERO.test(t)) num++; if (/[A-Za-zÁÉÍÓÚÑáéíóúñ]{4,}/.test(t)) pal++;
        continue;
      }
      if (it.tipo === "circulo") { circulos++; radios.push(it.radio / k); if (esBurbuja.has(it)) burb++; continue; }
      const p = it.puntos ?? []; if (p.length < 2) continue;
      if (it.tipo === "linea") lineas++; else { polis++; verts += p.length; }
      const ult = p.at(-1), cerr = it.cerrada || (p.length > 3 && Math.hypot(p[0].x - ult.x, p[0].y - ult.y) < 0.01 * k);
      for (let i = 1; i < p.length + (it.cerrada ? 1 : 0); i++) {
        const a = p[i - 1], b = p[i % p.length], l = Math.hypot(b.x - a.x, b.y - a.y) / k; if (l > 1e-4) { largos.push(l); segs.push({a, b, l}); }
      }
      if (cerr) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
        p.forEach((q, i) => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); const r = p[(i + 1) % p.length]; area += (q.x * r.y - r.x * q.y); });
        const w = (x1 - x0) / k, h = (y1 - y0) / k, mn = Math.min(w, h), mx = Math.max(w, h);
        cerradas++;
        if (mn >= 0.2 && mx <= 1.6) columna++; else if (mx < 0.2) chica++; else if (mx > 3) grande++;
        if (p.length <= 9 && w * h > 0 && Math.abs(area) / 2 / k / k / (w * h) > 0.45) compacta++;
      }
    }
    largos.sort((a, b) => a - b); radios.sort((a, b) => a - b); altos.sort((a, b) => a - b);
    const ns = segs.length || 1, trazos = lineas + polis || 1, fr = (f) => segs.reduce((s, x) => s + (f(x) ? 1 : 0), 0) / ns;
    // Dos caras paralelas a la distancia de un muro (0.10–0.30 m), y a menos de 0.10 m (vidrios, marcos).
    let par = 0, par10 = 0, rej = 0, alin = 0, toca = 0;
    const orto = segs.filter((s) => s.l >= 0.4 && (Math.abs(s.a.x - s.b.x) < 0.02 * s.l * k || Math.abs(s.a.y - s.b.y) < 0.02 * s.l * k))
      .map((s) => { const v = Math.abs(s.a.x - s.b.x) < Math.abs(s.a.y - s.b.y); return {v, pos: (v ? (s.a.x + s.b.x) : (s.a.y + s.b.y)) / 2 / k, d0: Math.min(v ? s.a.y : s.a.x, v ? s.b.y : s.b.x) / k, d1: Math.max(v ? s.a.y : s.a.x, v ? s.b.y : s.b.x) / k}; });
    const dir = [orto.filter((s) => s.v), orto.filter((s) => !s.v)].map((l) => l.sort((a, b) => a.pos - b.pos));
    let mirados = 0;
    for (const l of dir) {
      for (const s of muestra(l, 150)) {
        mirados++;
        let i = l.indexOf(s), hay = false, hay10 = false, veces = 0, linea = false;
        for (let j = i + 1; j < l.length && l[j].pos - s.pos <= 1.6; j++) {
          const o = l[j], d = o.pos - s.pos, sol = Math.min(o.d1, s.d1) - Math.max(o.d0, s.d0);
          if (d < 0.004 && sol < 0) linea = true;
          if (sol < 0.5 * Math.min(o.d1 - o.d0, s.d1 - s.d0)) continue;
          if (d >= 0.09 && d <= 0.31) hay = true; else if (d >= 0.01 && d < 0.09) hay10 = true;
          if (d > 0.09) veces++;
        }
        if (hay) par++; if (hay10) par10++; if (veces >= 4) rej++; if (linea) alin++;
      }
    }
    const largas = muestra(segs.filter((s) => s.l >= 1), 200);
    for (const s of largas) if ([s.a, s.b].some((q) => vecinas(burbujas, q.x, q.y).some((b) => Math.hypot(b.x - q.x, b.y - q.y) <= b.r * 1.3))) toca++;
    const m = mirados || 1, t = textos || 1;
    salida.set(capa, [lg(n), lineas / n, polis / n, circulos / n, textos / n, bloque / n, lg(cuantil(largos, 0.1)), lg(cuantil(largos, 0.5)), lg(cuantil(largos, 0.9)),
      fr((s) => Math.min(Math.abs(s.a.x - s.b.x), Math.abs(s.a.y - s.b.y)) < 0.02 * s.l * k), fr((s) => s.l < 0.1), fr((s) => s.l >= 0.1 && s.l < 0.5), fr((s) => s.l >= 0.5 && s.l < 2),
      fr((s) => s.l >= 2 && s.l < 5), fr((s) => s.l >= 5), cerradas / trazos, columna / trazos, chica / trazos, grande / trazos, compacta / trazos, lg(polis ? verts / polis : 1),
      cuantil(radios, 0.5), radios.filter((r) => r >= 0.1 && r <= 0.6).length / (circulos || 1), circulos ? burb / circulos : 0, largas.length ? toca / largas.length : 0,
      textos ? rot / t : 0, textos ? num / t : 0, textos ? pal / t : 0, cuantil(altos, 0.5), par / m, par10 / m, rej / m, alin / m, lg(largos.reduce((s, v) => s + v, 0))]
      .map((v) => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : 0)));
  }
  return salida;
}

// Red de una capa oculta (tanh) y salida softmax; el conjunto promedia varias redes.
export function predecirPapel(rasgos, red = RED_CAPAS) {
  const x = rasgos.map((v, i) => Math.max(-4, Math.min(4, (v - red.media[i]) / red.desvio[i])));
  const p = new Array(red.papeles.length).fill(0);
  for (const {w1, b1, w2, b2} of red.redes) {
    const h = b1.map((b, j) => { let s = b; const f = w1[j]; for (let i = 0; i < x.length; i++) s += f[i] * x[i]; return Math.tanh(s); });
    const z = b2.map((b, j) => { let s = b; const f = w2[j]; for (let i = 0; i < h.length; i++) s += f[i] * h[i]; return s; });
    const mx = Math.max(...z), e = z.map((v) => Math.exp(v - mx)), suma = e.reduce((s, v) => s + v, 0);
    e.forEach((v, i) => { p[i] += v / suma / red.redes.length; });
  }
  return Object.fromEntries(red.papeles.map((c, i) => [c, p[i]]));
}

const MINIMO_EJE = 0.15;  // la red propone; la grilla que se forma decide
const MINIMO_APARTAR = 0.6;
const SE_APARTAN = ["mueble", "piso", "texto", "cota", "ventana"];
const DUDOSO = 0.7;       // por debajo, se muestra al ingeniero como dudosa
const MAX_CAPAS_EJE = 4;

const con = (items, capas, nombre) => (capas.size ? items.map((it) => (capas.has(it.capa) ? {...it, capa: nombre} : it)) : items);
const cajaDe = (pts) => pts.reduce((c, p) => ({x0: Math.min(c.x0, p.x), y0: Math.min(c.y0, p.y), x1: Math.max(c.x1, p.x), y1: Math.max(c.y1, p.y)}), {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity});

// Qué tan coherente es la grilla que se lee: cuántos cruces tienen columna y qué parte de los cruces
// son. Ejes inventados suman cruces vacíos y bajan la nota.
function leerGrillas(items) {
  let mejor = {nota: 0, columnas: 0, ejes: 0, lecturas: []};
  const lecturas = [];
  for (const v of detectarVistas(items)) {
    try { lecturas.push({v, l: leerVista(items, v, v.radio >= 80 ? 1000 : v.radio >= 4 ? 100 : 1)}); } catch { /* vista ilegible */ }
  }
  let nota = 0;
  for (const {l} of lecturas) {
    const c = l.columnas.filter((x) => !x.fueraDeCruce).length;
    const vert = l.ejes.filter((e) => Math.abs(e.q.y - e.p.y) >= Math.abs(e.q.x - e.p.x)).length, cruces = Math.max(1, vert * (l.ejes.length - vert));
    // Ejes sin columnas todavía valen algo: la capa de columnas puede faltar por reconocer.
    const n = c * Math.sqrt(Math.min(1, c / cruces)) + 0.05 * l.ejes.length;
    nota = Math.max(nota, n);
    if (n >= nota) mejor = {...mejor, columnas: c, ejes: l.ejes.length};
  }
  return {...mejor, nota, lecturas};
}

// Elementos que caen en alguna planta con grilla (con un margen de 1 m para el muro de borde).
export function dentroDeVistas(items, vistas) {
  if (!vistas.length) return items;
  const cajas = vistas.map((v) => { const m = Math.max(v.radio * 4, 0); return {x0: v.caja.x0 - m, y0: v.caja.y0 - m, x1: v.caja.x1 + m, y1: v.caja.y1 + m}; });
  return items.filter((it) => { const p = it.centro ?? it.puntos?.[0]; return p && cajas.some((c) => p.x >= c.x0 && p.x <= c.x1 && p.y >= c.y0 && p.y <= c.y1); });
}

// Capas cuyos contornos cerrados caen en los cruces de ejes: las columnas, se llamen como se llamen.
// Solo si la capa es sobre todo eso: un achurado de piso también tiene algún contorno en un cruce, y
// tomarlo por columnas inventaría columnetas en el resto de la planta.
function capasEnCruces(items, lecturas, k, cuenta) {
  const cruces = [];
  for (const {l} of lecturas) {
    const uv = (e) => ({p: e.p, d: {x: e.q.x - e.p.x, y: e.q.y - e.p.y}});
    for (const [i, a] of l.ejes.entries()) for (const b of l.ejes.slice(i + 1)) {
      const A = uv(a), B = uv(b), det = A.d.x * B.d.y - A.d.y * B.d.x;
      if (Math.abs(det) < 0.5 * Math.hypot(A.d.x, A.d.y) * Math.hypot(B.d.x, B.d.y)) continue;
      const t = ((B.p.x - A.p.x) * B.d.y - (B.p.y - A.p.y) * B.d.x) / det;
      cruces.push({x: A.p.x + t * A.d.x, y: A.p.y + t * A.d.y});
    }
  }
  if (cruces.length < 2) return [];
  const uso = new Map();
  for (const it of [...items, ...contornosDeLineas(items, k)]) {
    if (it.tipo !== "poli" || (it.puntos?.length ?? 0) < 4) continue;
    const u = it.puntos.at(-1), p = it.puntos;
    if (!it.cerrada && Math.hypot(u.x - p[0].x, u.y - p[0].y) > 0.01 * k) continue;
    const c = cajaDe(p), w = (c.x1 - c.x0) / k, h = (c.y1 - c.y0) / k;
    if (Math.min(w, h) < 0.12 || Math.max(w, h) > 2.5) continue;
    const o = uso.get(it.capa) ?? {total: 0, dentro: 0, en: new Set()}; uso.set(it.capa, o); o.total++;
    let toca = false;
    cruces.forEach((q, i) => { if (q.x >= c.x0 - 0.05 * k && q.x <= c.x1 + 0.05 * k && q.y >= c.y0 - 0.05 * k && q.y <= c.y1 + 0.05 * k) { o.en.add(i); toca = true; } });
    if (toca) o.dentro++;
  }
  return [...uso].map(([capa, o]) => ({capa, cruces: o.en.size, cerradas: o.total, parte: Math.min(1, o.dentro / o.total), de: o.en.size / cruces.length}))
    .filter((o) => o.cruces >= 2 && o.parte >= 0.5 && o.cerradas >= 0.2 * cuenta.get(o.capa)).sort((a, b) => b.cruces - a.cruces);
}

// Papel de cada capa sin nombre útil: [{capa, papel, confianza, dudosa, elementos}]. Vacío si los
// nombres del plano ya dicen dónde están los ejes y las columnas.
// confirmados: {capa: papel} que el ingeniero ya dijo (mandan sobre la red).
export function papelesDeCapas(items, {confirmados = {}, red = RED_CAPAS} = {}) {
  const cuenta = new Map();
  for (const it of items) cuenta.set(it.capa, (cuenta.get(it.capa) ?? 0) + 1);
  const conNombre = new Set([...cuenta.keys()].map(papelPorNombre).filter(Boolean));
  const out = [...cuenta.keys()].filter((c) => confirmados[c]).map((c) => ({capa: c, papel: confirmados[c], confianza: 1, dudosa: false, elementos: cuenta.get(c)}));
  for (const o of out) conNombre.add(o.papel);
  const faltan = new Set(PAPELES_CLAVE.filter((p) => !conNombre.has(p)));
  if (!faltan.size || !red) return out;
  const agregar = (capa, papel, confianza) => out.push({capa, papel, confianza: Math.round(confianza * 100) / 100, dudosa: confianza < DUDOSO, elementos: cuenta.get(capa)});
  const libres = new Set([...cuenta].filter(([c, n]) => n >= 4 && !confirmados[c] && !papelPorNombre(c)).map(([c]) => c));
  const p = new Map([...rasgosDeCapas(items)].filter(([c]) => libres.has(c)).map(([c, r]) => [c, predecirPapel(r, red)]));
  let base = traducirCapas(items, out), grilla = null;

  if (faltan.has("eje")) {
    const candidatas = [...p].map(([capa, q]) => ({capa, p: q.eje})).filter((c) => c.p >= MINIMO_EJE).sort((a, b) => b.p - a.p).slice(0, MAX_CAPAS_EJE);
    grilla = leerGrillas(base);
    let elegidas = new Set();
    // Se suma una capa solo si la grilla mejora de verdad (también se prueba no tocar nada).
    let mejorP = 0;
    for (const c of candidatas) {
      // Una segunda capa mucho menos probable que la ya elegida (marcas de corte) solo mete cruces falsos.
      if (c.p < mejorP / 2) continue;
      const prueba = new Set([...elegidas, c.capa]), g = leerGrillas(con(base, prueba, NOMBRE_DE_PAPEL.eje));
      if (g.nota > grilla.nota * 1.02 + 0.01) { elegidas = prueba; grilla = g; mejorP = Math.max(mejorP, c.p); }
    }
    for (const c of candidatas) if (elegidas.has(c.capa)) { agregar(c.capa, "eje", c.p); libres.delete(c.capa); }
    base = con(base, elegidas, NOMBRE_DE_PAPEL.eje);
  }
  if (faltan.has("columna")) {
    grilla ??= leerGrillas(base);
    for (const c of capasEnCruces(base, grilla.lecturas, unidadesPorMetro(items), cuenta)) {
      if (!libres.has(c.capa)) continue;
      const g = leerGrillas(con(base, new Set([c.capa]), NOMBRE_DE_PAPEL.columna));
      if (g.columnas < grilla.columnas) continue;
      agregar(c.capa, "columna", Math.min(0.95, 0.5 + c.parte / 2)); libres.delete(c.capa);
      base = con(base, new Set([c.capa]), NOMBRE_DE_PAPEL.columna); grilla = g;
    }
  }
  // Los muros se leen por su forma (murosDelEdificio): solo hace falta apartar lo que no lo es. La red
  // aparta muebles, pisos y rótulos cuando está segura; lo que quede lo dice el ingeniero.
  if (faltan.has("eje")) for (const [capa, q] of p) {
    if (!libres.has(capa) || capa === "0") continue;
    const [papel, confianza] = Object.entries(q).sort((a, b) => b[1] - a[1])[0];
    if (SE_APARTAN.includes(papel) && confianza >= MINIMO_APARTAR) agregar(capa, papel, confianza);
  }
  return out;
}

// Items con la capa que el lector entiende; la original queda en capaOriginal.
export function traducirCapas(items, papeles) {
  if (!papeles?.length) return items;
  const a = new Map(papeles.map((p) => [p.capa, NOMBRE_DE_PAPEL[p.papel]]));
  return items.map((it) => (a.has(it.capa) ? {...it, capa: a.get(it.capa), capaOriginal: it.capa} : it));
}
