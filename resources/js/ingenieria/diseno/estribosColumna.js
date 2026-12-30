// Estribos de una columna de pórtico o de dual tipo II (E.060 21.6.4), calculados con SU sección, SUS varillas y SU
// altura libre. No hay valor fijo: sale separación en Lo (21.6.4.2), longitud Lo (21.6.4.4), cantidad Ash
// (21.6.4.1 b, con la excepción d solo si el análisis la demuestra), ramas a 350 mm (21.6.4.3), resto (21.6.4.5),
// nudo (21.7.3.1), zona de empalme (21.6.3.2) y cortante por capacidad (21.6.5.1, cortanteColumna.js). Vale para rectangulares, giradas, L, T y trapecios: cada ala es un
// núcleo confinado y las ramas se cuentan cortando el dibujo, así el número es el de lo que se dibuja.
// Puro: recibe las piezas ya armadas de cada alternativa (laminas/cuadroColumnas.js) y elige la más construible.

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {resistenciaCortante, resumenCortante, separacionPorCortante} from "./cortanteColumna.js";

const DIAMETRO = {"6mm": 0.006, "8mm": 0.008, '1/4"': 0.00635, '3/8"': 0.009525, '1/2"': 0.0127, '5/8"': 0.015875, '3/4"': 0.01905, '1"': 0.0254};
const diam = (b) => DIAMETRO[b] ?? DIAMETRO['3/8"'];
const r3 = (v) => Math.round(v * 1000) / 1000;
/** 0.1 → "0.10", 0.075 → "0.075" */
export const textoSeparacion = (v) => v.toFixed(Math.round(v * 1000) % 10 ? 3 : 2);
/** La medida de obra que no pasa de `v`; null si ni la menor entra. */
export const aMedidaDeObra = (v, medidas = CRITERIOS.columnas.separacionesDeObra) => medidas.find((m) => m <= v + 1e-6) ?? null;
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y}), largo = (v) => Math.hypot(v.x, v.y);
const areaDe = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - p.y * q.x; }, 0)) / 2;

// Menor dimensión de un polígono convexo: la distancia entre sus dos rectas de apoyo más cercanas.
function menorAncho(pts) {
  return Math.min(...pts.map((a, i) => {
    const d = sub(pts[(i + 1) % pts.length], a), L = largo(d);
    return L < 1e-6 ? Infinity : Math.max(...pts.map((p) => Math.abs((p.x - a.x) * d.y - (p.y - a.y) * d.x) / L));
  }));
}

// Ramas que cruzan el corte a→b (por el medio del ala): cada tramo de estribo o gancho aporta su área por el seno del
// ángulo con el corte (la rama inclinada cuenta as·cosα, figura 21.6.4.1). Devuelve {ramas, hx}.
function ramasEnCorte(a, b, piezas) {
  const d = sub(b, a), L = largo(d), u = {x: d.x / L, y: d.y / L}, en = [];
  for (const p of piezas) {
    const n = p.eje.length;
    for (let i = 0; i < (n > 2 ? n : 1); i++) {
      const p0 = p.eje[i], p1 = p.eje[(i + 1) % n], v = sub(p1, p0), Lv = largo(v), c = u.x * v.y - u.y * v.x;
      if (Lv < 1e-6 || Math.abs(c) < 1e-6 * Lv) continue;
      const w = sub(p0, a), t = (w.x * v.y - w.y * v.x) / c, k = (w.x * u.y - w.y * u.x) / c;
      if (k > -1e-6 && k < 1 - 1e-6 && t > -0.02 && t < L + 0.02) en.push({t, aporte: Math.abs(c) / Lv});
    }
  }
  en.sort((p, q) => p.t - q.t);
  return {ramas: en.reduce((s, x) => s + x.aporte, 0), hx: Math.max(0, ...en.slice(1).map((x, i) => x.t - en[i].t))};
}

/**
 * Una alternativa de estribos comprobada con 21.6.4.
 * alas: [[4 puntos]] concreto de cada estribo; ejes: [[4 puntos]] eje de cada estribo de ala; trabas: [{tipo, eje}];
 * nucleo: contornos al exterior del estribo (Ach); Ag en m²; barras: diámetros longitudinales; `s` fija la separación.
 */
export function revisarConfinamiento({alas, ejes, trabas = [], nucleo, Ag, estribo, barras, alturaLibre = null, fc = 210, fy = 4200, nucleoDemostrado = false, areaNucleo = null, cortante = []}) {
  const as = Math.PI * (diam(estribo) * 50) ** 2, db = Math.min(...barras.map(diam));
  const piezas = [...ejes.map((eje) => ({tipo: "estribo", eje})), ...trabas], Ach = areaNucleo ?? areaDe(nucleo[0]);
  const lado = Math.min(...alas.map(menorAncho));
  const limites = {tercio: lado / 3, seisDb: 6 * db, cien: 0.1}, sLimite = Math.min(...Object.values(limites));
  // Cinco cortes por sentido y se queda el que menos ramas tiene: un estribo interior corto no cruza todo el núcleo.
  const en = (p, q, k) => ({x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k});
  const cortes = ejes.flatMap((q) => (q.length !== 4 ? [] : [[q[0], q[3], q[1], q[2]], [q[0], q[1], q[3], q[2]]].map(([a0, a1, b0, b1]) => [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => {
    const a = en(a0, a1, k), b = en(b0, b1, k), bc = largo(sub(b, a)), {ramas, hx} = ramasEnCorte(a, b, piezas);
    const e3 = 0.3 * bc * (fc / fy) * (Ag / Ach - 1), e4 = 0.09 * bc * (fc / fy), pide = nucleoDemostrado ? e4 : Math.max(e3, e4); // Ash/s, en m
    return {bc, ramas, hx, Ash: ramas * as, pide, sMax: (ramas * as) / 1e4 / pide};
  }).reduce((m, c) => (c.sMax < m.sMax - 1e-9 ? {...c, hx: Math.max(c.hx, m.hx)} : {...m, hx: Math.max(c.hx, m.hx)})))));
  const sAsh = Math.min(...cortes.map((c) => c.sMax)), hx = Math.max(0, ...cortes.map((c) => c.hx));
  // Cortante por capacidad: en cada dirección, las ramas que lo toman son las que cruzan el alma.
  const V = cortante.map((x) => ({...x, Av: Math.min(...x.cortes.map(([a, b]) => ramasEnCorte(a, b, piezas).ramas)) * as})), sCorte = Math.min(Infinity, ...V.map((x) => separacionPorCortante(x, x.Av, fy)));
  const mayor = Math.max(...alas.flatMap((q) => q.map((p, i) => largo(sub(q[(i + 1) % q.length], p)))));
  return {estribo, sLimite, limites, sAsh, sCorte, cortante: V, fy, sMax: Math.min(sLimite, sAsh, sCorte), hx, hxCumple: hx <= 0.35 + 1e-6, cortes, lado, db,
    Lo: Math.max(mayor, (alturaLibre ?? 0) / 6, 0.5), restoMax: Math.min(10 * db, 0.25, sCorte), relacionAreas: Ag / Ach, piezas: piezas.length};
}

/**
 * Elige entre `opciones` ([{estribo, trabas: "minimas"|"todas", ...revisarConfinamiento}]), ordenadas de la más fácil de
 * hacer a la más laboriosa: la primera que no obliga a estribos más juntos que lo cómodo; si ninguna, la más abierta.
 * `fijado` = {barra?, distribucion} que puso el ingeniero: no se cambia, se comprueba y se dice si incumple.
 */
export function elegirEstribos(opciones, {fijado = null, leer = null} = {}) {
  const C = CRITERIOS.columnas, texto = (o, s) => `1@0.05, ${Math.max(1, Math.ceil((o.Lo - 0.05) / s - 1e-6))}@${textoSeparacion(s)}, Rto.@${textoSeparacion(aMedidaDeObra(o.restoMax, C.restosDeObra) ?? s)} C/E`;
  const con = opciones.map((o) => ({...o, s: aMedidaDeObra(o.sMax)})).filter((o) => o.s && o.hxCumple);
  const mejor = con.find((o) => o.s >= Math.min(C.separacionComoda, aMedidaDeObra(o.sLimite) ?? 0) - 1e-9) ?? [...con].sort((p, q) => q.s - p.s)[0] ?? null;
  const dato = (o, s, distribucion, extra) => ({norma: "E.060 21.6.4", estribo: o.estribo, distribucion, s, Lo: r3(o.Lo), resto: leer?.(distribucion)?.resto ?? null, nudo: s, empalme: s,
    sLimite: r3(o.sLimite), sAsh: r3(o.sAsh), hx: r3(o.hx), ...(o.cortante?.length ? {sCorte: Number.isFinite(o.sCorte) ? r3(o.sCorte) : null, cortante: resumenCortante(o.cortante, s, leer?.(distribucion)?.resto ?? s, o.fy)} : {}), ramas: o.cortes.map((c) => ({bc: r3(c.bc), n: r3(c.ramas), Ash: r3(c.Ash), pide: r3(c.pide * s * 1e4)})), ...extra});
  if (fijado?.distribucion) {
    const base = opciones.find((o) => o.trabas === "minimas" && o.estribo === (fijado.barra ?? C.estribo)) ?? opciones[0], e = leer?.(fijado.distribucion), fallas = [];
    if (!e) fallas.push("no se entiende la distribución");
    else {
      if (e.s > base.sLimite + 1e-6) fallas.push(`separación ${textoSeparacion(e.s)} m > ${r3(base.sLimite)} m (21.6.4.2)`);
      if (e.s > base.sAsh + 1e-6) fallas.push(`acero de estribos insuficiente: a ${textoSeparacion(e.s)} m pide ramas para ${r3(base.sAsh)} m (21.6.4.1)`);
      if (e.primero + e.n * e.s < base.Lo - 1e-6) fallas.push(`zona de confinamiento ${r3(e.primero + e.n * e.s)} m < Lo = ${r3(base.Lo)} m (21.6.4.4)`);
      if (e.resto > base.restoMax + 1e-6) fallas.push(`resto a ${textoSeparacion(e.resto)} m > ${r3(base.restoMax)} m (21.6.4.5)`);
      for (const x of base.cortante ?? []) if (resistenciaCortante(x, x.Av, Math.max(e.s, e.resto ?? 0), base.fy) < x.Vu - 0.01 || x.Vs > x.VsMax) { fallas.push(`cortante: φVn = ${resistenciaCortante(x, x.Av, Math.max(e.s, e.resto ?? 0), base.fy).toFixed(1)} t < Vu = ${x.Vu.toFixed(1)} t (21.6.5.1)`); break; }
      if (!base.hxCumple) fallas.push(`ramas a ${r3(base.hx)} m > 0.35 m (21.6.4.3)`);
    }
    return {opcion: base, dato: dato(base, e?.s ?? base.sLimite, fijado.distribucion, {fuente: "ingeniero", cumple: !fallas.length, fallas, propuesta: mejor ? `□ ${mejor.estribo}: ${texto(mejor, mejor.s)}` : null})};
  }
  if (!mejor) { // ninguna alcanza: se dibuja la más cerrada y se dice
    const o = [...opciones].sort((p, q) => q.sMax - p.sMax)[0], s = C.separacionesDeObra.at(-1);
    return {opcion: o, dato: dato(o, s, texto(o, s), {fuente: "norma", cumple: false, fallas: [o.sCorte === 0 ? `la sección no resiste el cortante por capacidad ni con estribos juntos (21.6.5.1, 11.5.7.9)` : !o.hxCumple ? `ramas a ${r3(o.hx)} m > 0.35 m (21.6.4.3)` : `pide estribos a ${r3(o.sMax)} m, más juntos de lo que se puede armar`], propuesta: "agranda la columna"})};
  }
  const primera = opciones[0], sPrimera = aMedidaDeObra(primera.sMax);
  const cambio = mejor === opciones[0] || mejor.estribo === primera.estribo && mejor.piezas === primera.piezas ? null
    : `${[mejor.estribo !== primera.estribo ? `estribo de ${mejor.estribo}` : null, mejor.piezas > primera.piezas ? "traba en todas las varillas intermedias" : null].filter(Boolean).join(" y ")}: con ${primera.estribo} solo saldría a ${sPrimera ? textoSeparacion(sPrimera) : `menos de ${textoSeparacion(C.separacionesDeObra.at(-1))}`} m`;
  return {opcion: mejor, dato: dato(mejor, mejor.s, texto(mejor, mejor.s), {fuente: "norma", cumple: true, fallas: [], ...(cambio ? {cambio} : {})})};
}

/** Posiciones de estribos en una altura libre, con la zona de empalme (largo `traslape` al centro) a la separación de confinamiento. */
export function posicionesColumna(posiciones, largoLibre, {traslape = 0, s = null} = {}) {
  if (!(traslape > 0) || !(s > 0) || traslape > largoLibre / 2) return posiciones;
  const a = (largoLibre - traslape) / 2, b = a + traslape, n = Math.ceil(traslape / s - 1e-6);
  const centro = Array.from({length: n + 1}, (_, i) => a + (i * traslape) / n);
  return [...posiciones.filter((p) => p < a - 0.03 || p > b + 0.03), ...centro].sort((p, q) => p - q);
}

/** Estribos dentro del nudo, entre la cara inferior y la superior de la viga de peralte `h` (21.7.3.1). */
export const posicionesNudo = (h, s) => { const n = Math.max(1, Math.ceil(h / s - 1e-6) - 1); return !(h > 0 && s > 0) ? [] : Array.from({length: n}, (_, i) => ((i + 1) * h) / (n + 1)); };

/**
 * Qué artículo manda: sin placas, pórtico (21.6.4). Con placas, muros o dual tipo I (21.4.5) salvo que el análisis diga
 * que las placas toman menos del 60 % del cortante de la base: dual tipo II (E.060 21.2), que va con 21.6.4.
 */
export function sistemaDeColumnas({conPlacas = false, cortanteEnPlacas = null} = {}) {
  if (!conPlacas) return {nombre: "pórticos", norma: "21.6.4"};
  if (Number.isFinite(cortanteEnPlacas) && cortanteEnPlacas < 0.6) return {nombre: "dual tipo II", norma: "21.6.4"};
  return {nombre: Number.isFinite(cortanteEnPlacas) ? "muros o dual tipo I" : "muros o dual tipo I (por confirmar con el análisis)", norma: "21.4.5"};
}

/** Aviso para el ingeniero: qué estribos salieron distintos de su costumbre y cuáles puso él y no cumplen. */
export function avisoEstribado(filas = []) {
  const con = filas.filter((f) => f.estribado), mal = con.filter((f) => !f.estribado.cumple), cambio = con.filter((f) => f.estribado.cumple && f.estribado.cambio);
  return [
    ...(con.some((f) => f.estribado.fuente === "norma") ? [`Estribos de columnas calculados con E.060 21.6.4 y su cortante por capacidad con 21.6.5 (pórticos): ${con.filter((f) => f.estribado.fuente === "norma").map((f) => `${f.tipo} □ ${f.estribado.estribo} ${f.estribado.distribucion}`).join("; ")}. En el nudo y en el empalme, la misma separación de confinamiento.`] : []),
    ...(cambio.length ? [`Para no juntar tanto los estribos propuse ${cambio.map((f) => `en ${f.tipo} ${f.estribado.cambio}`).join("; ")}.`] : []),
    ...mal.map((f) => `Estribos de ${f.tipo} que NO cumplen E.060 21.6.4${f.estribado.fuente === "ingeniero" ? ", puestos por el ingeniero" : ""}: ${f.estribado.fallas.join("; ")}.${f.estribado.propuesta ? ` Según la norma: ${f.estribado.propuesta}.` : ""} Mientras siga así no se puede emitir para construcción.`),
  ];
}
