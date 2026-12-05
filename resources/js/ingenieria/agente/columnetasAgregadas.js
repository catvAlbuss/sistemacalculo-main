// Columnetas que agrega el ingeniero (la arquitectura no las trae o le faltan). Puro: ubicar, proponer y
// sumar a la lectura; la herramienta del chat está en skills/columnetas.js.
//
// Coordenadas en metros, en el marco de la lectura de la planta (unidades del dibujo ÷ k), igual que las
// columnetas leídas (lectura/lectorPlano.js → columnetasEnVista). Columneta: {x, y, b, h, contorno}, con b
// la medida en X y h en Y; el lado largo va a lo largo del muro donde está.

const r3 = (v) => Math.round(v * 1000) / 1000;

// Lista guardada con el proyecto (sobrevive a recargar la página) y en la memoria de la sesión.
export function columnetasAgregadasDe(ctx) {
  const v = ctx?.memoria?.columnetasAgregadas ?? ctx?.datosProyecto?.()?.columnetasAgregadas;
  return Array.isArray(v) ? v : [];
}
export function guardarColumnetasAgregadas(ctx, lista) {
  ctx.memoria.columnetasAgregadas = lista;
  try { ctx.guardarDatosProyecto?.({columnetasAgregadas: lista}); } catch { /* vale para esta sesión */ }
}
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const dot = (a, b) => a.x * b.x + a.y * b.y;
const len = (a) => Math.hypot(a.x, a.y);

// Punto más cercano del eje de un tramo de muro ({a, b}) y su distancia.
function proyeccion(p, t) {
  const ab = sub(t.b, t.a), l2 = dot(ab, ab) || 1;
  const u = Math.max(0, Math.min(1, dot(sub(p, t.a), ab) / l2));
  const q = {x: t.a.x + ab.x * u, y: t.a.y + ab.y * u};
  return {q, d: len(sub(p, q)), u};
}

// Medida típica de las columnetas del plano (la que más se repite): [corto, largo] en metros, o null.
export function medidaTipica(columnetas = []) {
  const cuenta = new Map();
  for (const c of columnetas) {
    if (!(c.b > 0 && c.h > 0)) continue;
    const k = [Math.min(c.b, c.h), Math.max(c.b, c.h)].map((v) => Math.round(v * 100) / 100).join("x");
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  const mejor = [...cuenta].sort((p, q) => q[1] - p[1])[0];
  return mejor ? mejor[0].split("x").map(Number) : null;
}

// Rectángulo de la columneta con el lado largo a lo largo de la dirección d (unitaria).
export function columnetaEn(centro, [corto, largo], d = {x: 1, y: 0}) {
  const u = len(d) > 0 ? {x: d.x / len(d), y: d.y / len(d)} : {x: 1, y: 0}, n = {x: -u.y, y: u.x};
  const esq = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({
    x: r3(centro.x + u.x * (largo / 2) * i + n.x * (corto / 2) * j), y: r3(centro.y + u.y * (largo / 2) * i + n.y * (corto / 2) * j),
  }));
  const xs = esq.map((p) => p.x), ys = esq.map((p) => p.y);
  return {x: r3(centro.x), y: r3(centro.y), b: r3(Math.max(...xs) - Math.min(...xs)), h: r3(Math.max(...ys) - Math.min(...ys)), contorno: esq, agregada: true};
}

// El punto pedido, llevado al eje del muro más cercano (a lo sumo `tolerancia` m): la columneta queda
// centrada en el muro y orientada con él. Sin muro cerca: {error}.
export function ubicarEnMuro(p, tramos = [], tolerancia = 0.6) {
  let mejor = null;
  for (const t of tramos) {
    const pr = proyeccion(p, t);
    if (pr.d <= Math.max(tolerancia, (t.espesor ?? 0.15) / 2 + 0.1) && (!mejor || pr.d < mejor.d)) mejor = {...pr, t};
  }
  if (!mejor) return {error: "no hay un muro a menos de 0.60 m de ese punto"};
  return {centro: mejor.q, d: mejor.t.d ?? sub(mejor.t.b, mejor.t.a), muro: mejor.t};
}

// Cruce de dos ejes con nombre ({nombre, p, q}) o null si son paralelos.
function cruce(e1, e2) {
  const d1 = sub(e1.q, e1.p), d2 = sub(e2.q, e2.p), den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-9) return null;
  const s = ((e2.p.x - e1.p.x) * d2.y - (e2.p.y - e1.p.y) * d2.x) / den;
  return {x: e1.p.x + d1.x * s, y: e1.p.y + d1.y * s};
}
const mismoEje = (a, b) => String(a ?? "").trim().toUpperCase().replace(/^0+(?=\d)/, "") === String(b ?? "").trim().toUpperCase().replace(/^0+(?=\d)/, "");

// Dónde está, dicho como lo dice el ingeniero: el cruce de ejes más cercano y a cuánto ("cerca de A/2, a 1.20 m").
export function dondeEsta(p, ejes = []) {
  let mejor = null;
  for (let i = 0; i < ejes.length; i++) {
    for (let j = i + 1; j < ejes.length; j++) {
      const a = sub(ejes[i].q, ejes[i].p), b = sub(ejes[j].q, ejes[j].p);
      if (Math.abs(dot(a, b)) / ((len(a) * len(b)) || 1) > 0.87) continue; // casi paralelos
      const x = cruce(ejes[i], ejes[j]);
      const d = x ? len(sub(p, x)) : Infinity;
      if (!mejor || d < mejor.d) mejor = {d, nombre: `${ejes[i].nombre}/${ejes[j].nombre}`};
    }
  }
  return mejor ? `cerca de ${mejor.nombre}${mejor.d >= 0.05 ? `, a ${mejor.d.toFixed(2)} m` : ""}` : `en (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`;
}

// «En el eje 2 entre A y B» (al medio, o a `distancia` m desde el primero): punto sobre el eje 2.
export function puntoEntreEjes(ejes = [], eje, entre = [], distancia = null) {
  const e = ejes.find((x) => mismoEje(x.nombre, eje));
  if (!e) return {error: `No encuentro el eje «${eje}». Los ejes son: ${ejes.map((x) => x.nombre).join(", ")}.`};
  if (entre.length !== 2) return {error: "Dime entre qué dos ejes va (ej. en el eje 2 entre A y B)."};
  const lim = entre.map((n) => ejes.find((x) => mismoEje(x.nombre, n)));
  if (lim.some((x) => !x)) return {error: `No encuentro el eje «${entre[lim.findIndex((x) => !x)]}». Los ejes son: ${ejes.map((x) => x.nombre).join(", ")}.`};
  const [p1, p2] = lim.map((x) => cruce(e, x));
  if (!p1 || !p2) return {error: `El eje ${eje} no cruza a ${entre.join(" y ")}: elige ejes que lo corten.`};
  const v = sub(p2, p1), l = len(v);
  if (distancia !== null && !(distancia > 0 && distancia < l)) return {error: `Entre ${entre.join(" y ")} hay ${l.toFixed(2)} m: la distancia debe estar dentro de ese tramo.`};
  const t = distancia === null ? 0.5 : distancia / l;
  return {punto: {x: p1.x + v.x * t, y: p1.y + v.y * t}, d: {x: v.x / l, y: v.y / l}};
}

// ¿Ya hay una columna o columneta ahí? (para no duplicar ni proponer encima)
export function ocupado(p, {columnas = [], columnetas = []}, margen = 0.3) {
  const enCaja = (c) => {
    const pts = c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}];
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return p.x >= Math.min(...xs) - margen && p.x <= Math.max(...xs) + margen && p.y >= Math.min(...ys) - margen && p.y <= Math.max(...ys) + margen;
  };
  return columnas.some(enCaja) || columnetas.some(enCaja);
}

// Propuesta para que el ingeniero confirme: donde los muros se encuentran (L, T, cruz) y en los extremos
// libres de muros de 1 m o más, si allí no hay ya una columna o columneta. Es el lugar habitual de los
// elementos de confinamiento de la albañilería; NO reemplaza el criterio del ingeniero ni la E.070.
export function proponerColumnetas({tramos = [], columnas = [], columnetas = []}, {medida = [0.15, 0.25]} = {}) {
  const candidatos = [];
  tramos.forEach((t, i) => {
    for (const [extremo, otro] of [[t.a, t.b], [t.b, t.a]]) {
      let lugar = null;
      for (let j = 0; j < tramos.length && !lugar; j++) {
        if (j === i) continue;
        const o = tramos[j], holgura = Math.max(t.espesor ?? 0.15, o.espesor ?? 0.15) / 2 + 0.15;
        const pr = proyeccion(extremo, o);
        if (pr.d > holgura) continue;
        const paralelos = Math.abs(dot(t.d, o.d)) > 0.95;
        if (paralelos) continue; // el mismo muro partido por un vano: no es un encuentro
        // Encuentro: en el eje del muro que sigue (T) o en la esquina (L), orientada con el más largo.
        lugar = {punto: pr.q, d: (pr.u > 0.02 && pr.u < 0.98) || o.largo >= t.largo ? o.d : t.d, tipo: pr.u > 0.02 && pr.u < 0.98 ? "encuentro en T" : "esquina"};
      }
      if (!lugar && t.largo >= 1) {
        // Extremo libre: la columneta ocupa el final del muro.
        const haciaDentro = sub(otro, extremo), l = len(haciaDentro) || 1;
        lugar = {punto: {x: extremo.x + (haciaDentro.x / l) * (medida[1] / 2), y: extremo.y + (haciaDentro.y / l) * (medida[1] / 2)}, d: t.d, tipo: "extremo libre"};
      }
      if (lugar && !ocupado(lugar.punto, {columnas, columnetas})) candidatos.push(lugar);
    }
  });
  // Un mismo encuentro se ve desde cada muro que llega: uno solo por lugar.
  const unicos = [];
  for (const c of candidatos) if (!unicos.some((u) => len(sub(u.punto, c.punto)) < 0.35)) unicos.push(c);
  return unicos.map((c, i) => ({numero: i + 1, tipo: c.tipo, ...columnetaEn(c.punto, medida, c.d)}));
}

// Columnetas de la lectura con las agregadas por el ingeniero (sin duplicar una que ya esté ahí).
export function conAgregadas(columnetas = [], agregadas = []) {
  const extra = agregadas.filter((a) => !columnetas.some((c) => Math.hypot(c.x - a.x, c.y - a.y) < 0.1));
  return extra.length ? [...columnetas, ...extra.map((a) => ({...a, contorno: a.contorno.map((p) => ({...p}))}))] : columnetas;
}

// Punto de lo seleccionado (unidades del dibujo) → metros de la planta. Sobre la arquitectura: ÷ k.
// Sobre una lámina del agente: se deshace su colocación (x' = x·s + origen) si es de la misma planta.
export function puntoDePlanta(p, {k = 1, ubicaciones = []} = {}) {
  const enLamina = ubicaciones.find((u) => u.caja && p.x >= u.caja.x0 && p.x <= u.caja.x1 && p.y >= u.caja.y0 && p.y <= u.caja.y1);
  if (!enLamina) return {punto: {x: p.x / k, y: p.y / k}, donde: "arquitectura"};
  if (!enLamina.origen || !/^PLANO DE (TABIQUER[IÍ]A|CIMIENTO CORRIDO|CIMENTACI[OÓ]N)$/i.test(String(enLamina.titulo ?? "").trim())) {
    return {error: `Lo seleccionado está en «${enLamina.titulo ?? "otra lámina"}». Marca el lugar en la planta de arquitectura o en el plano de tabiquería, cimiento corrido o cimentación del nivel principal.`};
  }
  const s = enLamina.escala || 1;
  return {punto: {x: (p.x / k - enLamina.origen.x) / s, y: (p.y / k - enLamina.origen.y) / s}, donde: enLamina.titulo};
}
