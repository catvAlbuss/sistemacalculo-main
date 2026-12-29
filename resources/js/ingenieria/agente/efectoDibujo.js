// Qué cambió DE VERDAD en el dibujo con un pedido. Redibujar no es cambiar: si las láminas se borran y
// salen idénticas, el efecto es ninguno. Se compara una foto del dibujo antes y después (contenido de cada
// entidad, no su id) y se dice en qué plano, qué textos pasaron de un valor a otro y dónde mirar. Sin IA.
//
// foto = {firmas: Map<firma, [{seccion, texto, caja, id}]>, secciones}
// efecto = {cambio, soloRotulo, entidades, zonas: [{titulo, lamina, entidades, textos: [{antes, ahora}], caja, ids}]}
// caja en unidades del dibujo.

import {marcaDe} from "../cad/drawingContext.js";

const n3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const ARQUITECTURA = {titulo: "Plano de arquitectura", lamina: null, clase: "arquitectura"};
const ROTULO = {titulo: "Rótulo y marco", lamina: null, clase: "rotulo"};
const limpio = (t) => String(t ?? "").replace(/\\P/g, " ").replace(/\{?\\[A-Za-z][^;\\{}]*;/g, "").replace(/[{}]/g, "").replace(/%%[uUoO]/g, "").replace(/%%[cC]/g, "Ø").replace(/\s+/g, " ").trim();

function cajaDe(e) {
  try {
    const g = e.geometricExtents;
    if (g?.min && Number.isFinite(g.min.x) && Number.isFinite(g.max?.x) && g.min.x <= g.max.x) return {x0: g.min.x, y0: g.min.y, x1: g.max.x, y1: g.max.y};
  } catch { /* sin caja: se usa su punto */ }
  const p = e.location ?? e.position ?? e.startPoint ?? e.center;
  return p ? {x0: p.x, y0: p.y, x1: p.x, y1: p.y} : null;
}
const unir = (a, b) => (!a ? b && {...b} : !b ? a : {x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1)});

function seccionDe(c, secciones) {
  if (!c) return null;
  const x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2;
  let mejor = null, area = Infinity;
  for (const s of secciones) {
    const k = s.caja, a = (k.x1 - k.x0) * (k.y1 - k.y0), h = 0.01 * Math.max(k.x1 - k.x0, k.y1 - k.y0);
    if (x >= k.x0 - h && x <= k.x1 + h && y >= k.y0 - h && y <= k.y1 + h && a < area) { mejor = s; area = a; }
  }
  return mejor;
}

export function fotoDelDibujo(ctx) {
  if (typeof ctx?.entidadesDelAgente !== "function") return null;
  const guardada = ctx.memoria?.fotoDibujo;
  if (guardada && guardada.revision === ctx.revisionDibujo) return guardada.foto;
  const secciones = (ctx.memoria?.seccionesDibujo ?? []).filter((s) => s.caja);
  const firmas = new Map();
  const mirar = (e, seccion, c) => {
    const crudo = e.textString ?? e.contents, texto = typeof crudo === "string" ? limpio(crudo) : null;
    // Dentro de un plano la posición se toma respecto de su origen: si la lámina entera se corre porque
    // otra creció, su contenido sigue siendo el mismo.
    const o = seccion?.origen, s = seccion?.escala || 1, x = (v) => n3(o ? (v - o.x) / s : v), y = (v) => n3(o ? (v - o.y) / s : v);
    const firma = [seccion ? `${seccion.titulo}` : "", e.dxfTypeName ?? e.constructor?.name, e.layer, e.color?.colorIndex ?? "", texto ?? e.blockName ?? "",
      c ? `${x(c.x0)},${y(c.y0)},${x(c.x1)},${y(c.y1)}` : "", n3(e.rotation), n3(e.startAngle), n3(e.startPoint?.x > e.endPoint?.x ? 1 : 0) ^ n3(e.startPoint?.y > e.endPoint?.y ? 1 : 0)].join("|");
    const v = {seccion, texto, caja: c, id: e.objectId};
    const lista = firmas.get(firma);
    if (lista) lista.push(v); else firmas.set(firma, [v]);
  };
  for (const e of ctx.entidadesDelAgente() ?? []) { const c = cajaDe(e); mirar(e, seccionDe(c, secciones) ?? {...ROTULO, anotado: /\|/.test(marcaDe(e) ?? "")}, c); }
  const foto = {firmas, usuario: ctx.revisionUsuario ?? 0};
  if (ctx.memoria && typeof ctx.revisionDibujo === "number") ctx.memoria.fotoDibujo = {revision: ctx.revisionDibujo, foto};
  return foto;
}

const centro = (c) => (c ? {x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2} : {x: 0, y: 0});
const relativo = (v) => { const p = centro(v.caja), o = v.seccion?.origen, s = v.seccion?.escala || 1; return o ? {x: (p.x - o.x) / s, y: (p.y - o.y) / s} : p; };

// Textos que pasaron de un valor a otro: el que se fue con el más cercano que llegó (parecido primero).
function parejas(fuera, dentro) {
  const libres = dentro.map((v) => ({v, p: relativo(v)})), pares = new Map();
  const anotar = (antes, ahora) => { const k = `${antes ?? ""}→${ahora ?? ""}`; const q = pares.get(k); if (q) q.veces++; else pares.set(k, {antes, ahora, veces: 1}); };
  // El mismo texto en otro lugar es un texto movido, no un valor nuevo.
  const quedan = fuera.filter((f) => { const i = libres.findIndex((l) => l.v.texto === f.texto); if (i >= 0) libres.splice(i, 1); return i < 0; });
  const forma = (t) => t.replace(/\d+([.,]\d+)?/g, "#");
  for (const f of quedan) {
    const p = relativo(f);
    let mejor = -1, d = Infinity;
    libres.forEach((l, i) => { const q = Math.hypot(l.p.x - p.x, l.p.y - p.y) + (forma(l.v.texto) === forma(f.texto) ? 0 : 1e5); if (q < d) { d = q; mejor = i; } });
    if (mejor >= 0 && d < 1e5) anotar(f.texto, libres.splice(mejor, 1)[0].v.texto); else anotar(f.texto, null);
  }
  for (const l of libres) anotar(null, l.v.texto);
  // Primero los que cambiaron de valor; después los nuevos y los que se quitaron.
  return [...pares.values()].sort((a, b) => Number(Boolean(b.antes && b.ahora)) - Number(Boolean(a.antes && a.ahora)) || b.veces - a.veces);
}

// Un dibujo cuyo título lleva la medida («PLATEA Hz=0.60 m» → «PLATEA Hz=0.70 m») es el mismo dibujo: se
// compara con el nuevo, no se cuenta como uno que se fue y otro que llegó.
function conTitulosNuevos(antes, despues) {
  const titulos = (firmas) => new Set([...firmas.values()].flatMap((l) => l.map((v) => v.seccion?.titulo)).filter(Boolean));
  const a = titulos(antes), d = titulos(despues), forma = (t) => t.replace(/\d+([.,]\d+)?/g, "#");
  const idos = [...a].filter((t) => !d.has(t)), llegados = [...d].filter((t) => !a.has(t)), cambio = new Map();
  for (const t of idos) {
    const q = llegados.filter((x) => forma(x) === forma(t));
    if (q.length === 1 && idos.filter((x) => forma(x) === forma(t)).length === 1) cambio.set(t, q[0]);
  }
  if (!cambio.size) return antes;
  const out = new Map();
  for (const [k, lista] of antes) {
    const t = lista[0].seccion?.titulo, n = cambio.get(t), clave = n && k.startsWith(`${t}|`) ? n + k.slice(t.length) : k;
    const vs = n ? lista.map((v) => ({...v, seccion: {...v.seccion, titulo: n}})) : lista;
    out.set(clave, (out.get(clave) ?? []).concat(vs));
  }
  return out;
}

export function efectoEntre(antes, despues) {
  if (!antes || !despues) return null;
  const previas = conTitulosNuevos(antes.firmas, despues.firmas);
  const zonas = new Map();
  const zona = (v) => {
    const s = v.seccion ?? ROTULO, k = `${s.titulo}`;
    if (!zonas.has(k)) zonas.set(k, {titulo: s.titulo, lamina: s.lamina ?? null, clase: s.clase ?? "plano", anotado: false, fuera: [], dentro: []});
    const z = zonas.get(k);
    z.lamina = s.lamina ?? z.lamina;
    z.anotado ||= Boolean(s.anotado);
    return z;
  };
  const sobra = (a, b, campo) => { for (const [k, lista] of a) { const m = b.get(k)?.length ?? 0; for (const v of lista.slice(m)) zona(v)[campo].push(v); } };
  sobra(previas, despues.firmas, "fuera");
  sobra(despues.firmas, previas, "dentro");
  const arquitectura = antes.usuario !== despues.usuario ? [{...ARQUITECTURA, anotado: false, entidades: Math.abs(despues.usuario - antes.usuario), textos: [], caja: null, ids: []}] : [];
  const lista = arquitectura.concat([...zonas.values()].map((z) => {
    const deTexto = (vs) => vs.filter((v) => v.texto);
    const vistos = z.dentro.length ? z.dentro : z.fuera;
    return {titulo: z.titulo, lamina: z.lamina, clase: z.clase, anotado: z.anotado, entidades: Math.max(z.dentro.length, z.fuera.length),
      textos: parejas(deTexto(z.fuera), deTexto(z.dentro)), caja: vistos.reduce((c, v) => unir(c, v.caja), null), ids: z.dentro.map((v) => v.id)};
  }));
  const peso = (z) => (z.clase === "plano" ? 2 : z.clase === "arquitectura" ? 1 : 0) * 1e6 + z.textos.filter((t) => t.antes && t.ahora).length * 1e3 + Math.min(z.entidades, 999);
  lista.sort((a, b) => peso(b) - peso(a));
  return {cambio: lista.length > 0, soloRotulo: lista.length > 0 && lista.every((z) => z.clase === "rotulo" && !z.anotado), entidades: lista.reduce((s, z) => s + z.entidades, 0), zonas: lista};
}

const comillas = (t) => `«${t.length > 60 ? `${t.slice(0, 57)}…` : t}»`;
// Una línea por plano para el chat y para la IA.
export function textoDelEfecto(efecto, max = 4) {
  if (!efecto?.cambio) return "";
  const lineas = efecto.zonas.slice(0, max).map((z) => {
    const valores = z.textos.filter((t) => t.antes && t.ahora).slice(0, 2).map((t) => `${comillas(t.antes)} → ${comillas(t.ahora)}`);
    return `${z.titulo}${z.lamina ? ` (${z.lamina})` : ""}: ${valores.length ? valores.join("; ") : `${z.entidades} elemento(s) distinto(s)`}`;
  });
  return `${lineas.join(". ")}${efecto.zonas.length > max ? `. Y ${efecto.zonas.length - max} plano(s) más` : ""}.`;
}

// Las medidas que el ingeniero escribió en el pedido (30x60, 5/8"), con la prueba de si un texto las muestra.
function medidasDelPedido(texto) {
  const t = String(texto ?? "").replace(/,/g, "."), pedidos = [];
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:cm|m)?\s*(?:x|×|por)\s*(\d+(?:\.\d+)?)/gi)) {
    const v = [Number(m[1]), Number(m[2])], k = v.some((q) => q > 5) ? 100 : 1;
    pedidos.push({texto: m[0], prueba: (s) => { const q = [...s.replace(/,/g, ".").matchAll(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/gi)]; return q.some((r) => { const w = [Number(r[1]), Number(r[2])], j = w.some((z) => z > 5) ? 100 : 1; const a = v.map((z) => z / k), b = w.map((z) => z / j); return (Math.abs(a[0] - b[0]) < 0.006 && Math.abs(a[1] - b[1]) < 0.006) || (Math.abs(a[0] - b[1]) < 0.006 && Math.abs(a[1] - b[0]) < 0.006); }); }});
  }
  for (const m of t.matchAll(/(?<![\d/])([1357]\/[248])(?![\d/])/g)) pedidos.push({texto: `Ø${m[1]}"`, prueba: (s) => s.includes(m[1])});
  return pedidos;
}
// Lo que pidió y no aparece en lo nuevo del dibujo.
export function pedidoSinVerse(texto, efecto) {
  const pedidos = medidasDelPedido(texto);
  if (!pedidos.length || !efecto?.cambio) return [];
  const nuevos = efecto.zonas.flatMap((z) => z.textos.map((q) => q.ahora).filter(Boolean));
  return pedidos.filter((p) => !nuevos.some(p.prueba)).map((p) => p.texto);
}

// Corre algo que puede tocar el dibujo y mide su efecto. La foto de «antes» se toma sola, justo antes de la
// primera modificación: un pedido que no dibuja no cuesta nada. {resultado, efecto} (efecto null si no se puede medir).
export async function conEfecto(ctx, fn) {
  if (typeof ctx?.entidadesDelAgente !== "function" || typeof ctx.revisionDibujo !== "number" || typeof ctx.tocar !== "function") return {resultado: await fn(() => null), efecto: null};
  // El ingeniero pudo editar a mano desde el último pedido: la foto guardada ya no vale.
  if (ctx.memoria) delete ctx.memoria.fotoDibujo;
  let antes = null;
  const previo = ctx.antesDeCambiar;
  ctx.antesDeCambiar = () => { antes ??= fotoDelDibujo(ctx); };
  const medir = () => (antes ? efectoEntre(antes, fotoDelDibujo(ctx)) : {cambio: false, soloRotulo: false, entidades: 0, zonas: []});
  try {
    const resultado = await fn(medir);
    return {resultado, efecto: medir()};
  } finally { ctx.antesDeCambiar = previo ?? null; if (ctx.memoria) delete ctx.memoria.fotoDibujo; }
}

// Primero lo que pidió: el plano y el texto donde se lee la medida nueva.
// El plano donde el ingeniero busca cada cosa: el Hz se mira en la cimentación, no en un pórtico.
const PLANO_DEL_TEMA = [[/\b(hz|df|platea|zapatas?|ciment|desplante)/i, /CIMENTACI/i], [/\b(sobre)?cimiento/i, /CIMIENTO/i], [/\b(losa|aligerad|maciza|viguetas?)/i, /LOSA|ALIGERADO/i],
  [/\b(columnas?|placas?|estribos?)\b/i, /COLUMNA|PLACA|P[ÓO]RTICO/i], [/\bvigas?\b/i, /P[ÓO]RTICO|VIGA|LOSA/i], [/\b(muros?|tabiqu|columnetas?)/i, /TABIQUER|COLUMNETA/i]];
export function ordenarPorPedido(efecto, texto) {
  if (!efecto?.cambio) return efecto;
  const pedidos = medidasDelPedido(texto), plano = PLANO_DEL_TEMA.find(([re]) => re.test(texto ?? ""))?.[1];
  if (!pedidos.length && !plano) return efecto;
  const pedido = (t) => Boolean(t.ahora && pedidos.some((p) => p.prueba(t.ahora)));
  const zonas = efecto.zonas.map((z) => ({...z, pedido: z.textos.some(pedido), textos: [...z.textos].sort((a, b) => Number(pedido(b)) - Number(pedido(a)))}));
  // Primero donde se lee la medida pedida; entre esos, el plano del tema (PLANO DE… antes que un detalle).
  const puntos = (z) => 4 * Number(z.pedido) + (plano?.test(z.titulo) ? 2 : 0) + (plano?.test(z.titulo) && /^PLANO/i.test(z.titulo) ? 1 : 0);
  return {...efecto, zonas: zonas.sort((a, b) => puntos(b) - puntos(a))};
}
