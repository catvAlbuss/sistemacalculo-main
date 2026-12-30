// Modelo de la lectura: lo que el agente entendió de la arquitectura ANTES de diseñar (ejes, columnas y
// placas, columnetas, muros con su espesor, vanos y niveles), para que el ingeniero lo confirme sobre su
// propio plano. Un error de lectura se corrige aquí en segundos; después aparece en todas las láminas.
//
// Puro: recibe la lectura y los muros ya leídos (metros) y devuelve datos, dudas, texto y marcas.
import {ladosDe} from "../analisis/orientacionColumna.js";
import {L, circle, line, pline, text} from "../cad/primitives.js";

const r2 = (v) => Math.round(v * 100) / 100;
const largo = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const distSeg = (p, a, b) => {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
};
const dentro = (p, P) => {
  let si = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) si = !si;
  return si;
};
// Un vano entre dos tramos de la misma recta: menos de 0.6 m es ruido del dibujo; más de 3 m, dos muros.
const VANO = {min: 0.6, max: 3.0};
// Espesores de tabique y muro de ladrillo con tarrajeo o sin él; fuera de aquí se pregunta.
const ESPESOR = {min: 0.09, max: 0.3};

// Vanos: huecos entre tramos de muro alineados, sin una columna en medio.
export function vanosDeMuros(muros, columnas = []) {
  const rectas = [];
  for (const m of muros) {
    const l = largo(m.a, m.b);
    if (l < 0.05) continue;
    let d = {x: (m.b.x - m.a.x) / l, y: (m.b.y - m.a.y) / l};
    if (d.x < -1e-6 || (Math.abs(d.x) <= 1e-6 && d.y < 0)) d = {x: -d.x, y: -d.y};
    const c = -m.a.x * d.y + m.a.y * d.x, s = [m.a.x * d.x + m.a.y * d.y, m.b.x * d.x + m.b.y * d.y].sort((x, y) => x - y);
    const g = rectas.find((x) => x.d.x * d.x + x.d.y * d.y > 0.9995 && Math.abs(x.c - c) < 0.08);
    if (g) g.tramos.push(s); else rectas.push({d, c, tramos: [s]});
  }
  const vanos = [];
  for (const g of rectas) {
    g.tramos.sort((p, q) => p[0] - q[0]);
    let fin = null;
    for (const [s0, s1] of g.tramos) {
      const ancho = fin === null ? 0 : s0 - fin;
      if (ancho >= VANO.min && ancho <= VANO.max) {
        const en = (s) => ({x: g.d.x * s - g.d.y * g.c, y: g.d.y * s + g.d.x * g.c}), a = en(fin), b = en(s0);
        if (!columnas.some((k) => distSeg(k, a, b) < Math.max(k.b, k.h) / 2)) vanos.push({a, b, ancho: r2(ancho)});
      }
      fin = fin === null ? s1 : Math.max(fin, s1);
    }
  }
  return vanos;
}

// estructura: leerEstructura (columnas, ejesNombrados, listaColumnetas). muros: tramos de murosDelEdificio.
// plantas: [{nivel, titulo, lectura}] de los pisos de arriba.
export function modeloDeLectura({estructura, muros = [], plantas = [], niveles = 1}) {
  const columnas = (estructura.columnas ?? []).map(({eje, tipo, clase, b, h, x, y, contorno, lados}) => ({eje, tipo, clase: clase ?? "columna", b, h, x, y, contorno, ...(lados ? {lados} : {})}));
  const columnetas = (estructura.listaColumnetas ?? []).map(({x, y, b, h, contorno}) => ({x, y, b, h, contorno}));
  // Las caras de una placa también forman un «muro»: ya está contada como placa.
  const enColumna = (q) => columnas.some((c) => c.contorno && dentro(q, c.contorno));
  const deMuro = muros.filter((m) => largo(m.a, m.b) > 0.05 && !enColumna({x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2})).map((m) => ({a: m.a, b: m.b, espesor: r2(m.espesor ?? 0.15), largo: r2(largo(m.a, m.b))}));
  const modelo = {
    vista: estructura.titulo || estructura.vista || "", niveles,
    ejes: (estructura.ejesNombrados ?? []).map((e) => e.nombre).sort((a, b) => String(a).localeCompare(String(b), "es", {numeric: true})), columnas, columnetas, muros: deMuro, vanos: vanosDeMuros(deMuro, columnas),
    plantas: plantas.map((p) => ({nivel: p.nivel, titulo: p.titulo, columnas: (p.lectura?.columnas ?? []).map(({eje, tipo, b, h}) => ({eje, tipo, b, h}))})),
  };
  return {...modelo, dudas: dudasDeLectura({...modelo, descartadas: estructura.columnasDescartadas ?? []})};
}

// Solo lo que se puede comprobar en el plano; cada duda dice dónde.
export function dudasDeLectura({columnas, columnetas, muros, vanos, plantas, niveles, descartadas = []}) {
  const dudas = [], cruce = (e) => String(e ?? "").split("/").sort().join("/");
  for (const d of descartadas) dudas.push({x: d.x, y: d.y, texto: `en ${d.eje} hay un rectángulo de ${d.b.toFixed(2)}x${d.h.toFixed(2)} que tomé por tabique: ¿es una placa delgada?`, grupo: "rectángulos de menos de 0.15 m en un cruce, tomados por tabique"});
  for (const c of columnas) if (Math.min(c.b, c.h) < 0.2) dudas.push({x: c.x, y: c.y, texto: `${c.tipo} en ${c.eje} mide ${c.b.toFixed(2)}x${c.h.toFixed(2)}: ¿es columna o un muro?`});
  const sueltas = columnetas.filter((c) => muros.length && !muros.some((m) => distSeg(c, m.a, m.b) <= m.espesor / 2 + Math.max(c.b, c.h) / 2 + 0.05));
  for (const c of sueltas) dudas.push({x: c.x, y: c.y, texto: "columneta sin muro al lado", grupo: "columnetas sin muro al lado"});
  for (const m of muros) if (m.largo > 1 && (m.espesor < ESPESOR.min || m.espesor > ESPESOR.max)) dudas.push({x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2, texto: `muro de ${m.espesor.toFixed(2)} m de espesor`, grupo: "muros de espesor poco común"});
  // Un edificio con muros y sin ningún vano: el dibujo de las puertas no se entendió.
  if (!vanos.length && muros.reduce((s, m) => s + m.largo, 0) > 15) dudas.push({texto: "no pude leer puertas ni ventanas en los muros"});
  const deBase = new Map(columnas.map((c) => [cruce(c.eje), c]));
  const vistos = new Set();
  for (const p of plantas) {
    if (vistos.has(p.titulo) || !p.columnas.length) continue;
    vistos.add(p.titulo);
    const suyas = new Set(p.columnas.map((c) => cruce(c.eje)));
    const nacen = p.columnas.filter((c) => !deBase.has(cruce(c.eje))), mueren = columnas.filter((c) => !suyas.has(cruce(c.eje)));
    if (nacen.length) dudas.push({texto: `en «${p.titulo}» hay columnas que no están en la planta base: ${nacen.map((c) => c.eje).join(", ")}`});
    if (mueren.length) dudas.push({texto: `en «${p.titulo}» no encontré las columnas de ${mueren.map((c) => c.eje).join(", ")}`});
  }
  const leidos = plantas.reduce((n, p) => Math.max(n, p.nivel), 1);
  if (niveles > leidos) dudas.push({texto: `${niveles} niveles y solo encontré plantas hasta el ${leidos}°: los de arriba usan la última`});
  return dudas;
}

// Identidad de lo leído: si cambia (otro plano, una corrección), hay que volver a confirmar.
export function firmaDeLectura(m) {
  const partes = [m.niveles, m.ejes.join(), m.columnas.map((c) => `${c.eje}:${c.b}x${c.h}`).sort().join(), m.columnetas.length, m.muros.length, r2(m.muros.reduce((s, x) => s + x.largo, 0))];
  let h = 5381;
  for (const c of partes.join("|")) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

const cuenta = (lista, clave) => { const m = new Map(); for (const x of lista) m.set(clave(x), (m.get(clave(x)) ?? 0) + 1); return [...m]; };

const medidaDe = (c) => { const m = ladosDe(c); return `${c.tipo} ${m.b.toFixed(2)}x${m.h.toFixed(2)}`; }; // girada: sus lados

// Texto corto para el chat: qué leyó y qué duda (agrupado; sin listas largas).
export function textoDeLectura(m) {
  const tipos = cuenta(m.columnas, (c) => medidaDe(c)).map(([t, n]) => `${t} (${n})`);
  const metros = new Map();
  for (const x of m.muros) metros.set(x.espesor.toFixed(2), (metros.get(x.espesor.toFixed(2)) ?? 0) + x.largo);
  const espesores = [...metros].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, l]) => `${Math.round(l)} m de ${e}`);
  const lineas = [
    `Ejes: ${m.ejes.join(", ")}.`,
    `Columnas y placas: ${m.columnas.length} — ${tipos.slice(0, 8).join(", ")}${tipos.length > 8 ? "…" : ""}.`,
    m.columnetas.length ? `Columnetas: ${m.columnetas.length}.` : "",
    m.muros.length ? `Muros: ${espesores.join(", ")}${m.vanos.length ? `; ${m.vanos.length} vano(s)` : ""}.` : "No encontré muros.",
  ];
  const sueltas = m.dudas.filter((d) => !d.grupo).map((d) => d.texto), grupos = cuenta(m.dudas.filter((d) => d.grupo), (d) => d.grupo).map(([g, n]) => `${g} (${n})`);
  const dudas = [...sueltas, ...grupos];
  if (dudas.length) lineas.push(`Revisa (en rojo en el plano): ${dudas.slice(0, 5).join("; ")}${dudas.length > 5 ? `; y ${dudas.length - 5} más` : ""}.`);
  return lineas.filter(Boolean).join("\n");
}

// Marcas sobre la arquitectura, en metros: lo leído en verde y lo dudoso en rojo. Se borran al confirmar.
export function marcasDeLectura(m) {
  const p = (q) => [q.x, q.y];
  return [
    ...m.muros.map((w) => line(L.VERIF_OK, p(w.a), p(w.b))),
    ...m.columnetas.filter((c) => c.contorno).map((c) => pline(L.VERIF_OK, c.contorno.map(p), true)),
    ...m.columnas.flatMap((c) => [...(c.contorno ? [pline(L.VERIF_OK, c.contorno.map(p), true)] : []), text(L.VERIF_OK, [c.x + c.b / 2 + 0.2, c.y + c.h / 2 + 0.15], medidaDe(c), 0.15)]),
    ...m.vanos.map((v) => text(L.VERIF_OK, [(v.a.x + v.b.x) / 2, (v.a.y + v.b.y) / 2], v.ancho.toFixed(2), 0.1)),
    ...m.dudas.filter((d) => Number.isFinite(d.x)).map((d) => circle(L.VERIF_NO, [d.x, d.y], 0.4)),
  ];
}
