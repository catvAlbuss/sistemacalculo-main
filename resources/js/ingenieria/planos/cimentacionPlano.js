// Arquitectura → estructuras: plano de cimentación generado desde la planta de
// arquitectura leída (ejes con nombre, columnas en sus cruces y muros). Decide
// zapatas aisladas o platea, pone cimiento corrido bajo los muros que corren sobre
// los ejes y vigas de cimentación donde no hay muro. Devuelve el contenido del
// plano en coordenadas de la planta; laminaEstructuras.js lo ubica en la lámina.

import {contornosDeColumna, escaleraDePlantaHermana} from "../lectura/plantasSinEjes.js";
import {lecturasPorBloque} from "../lectura/bloques.js";
import {aplicarAZapatas} from "../agente/cambiosElementos.js";
import {conAgregadas} from "../agente/columnetasAgregadas.js";
import {anotaMuroDeConcreto, espesorDeConcreto} from "../lectura/murosConcreto.js";
import {dibujarParasoles, bordesDeParasoles} from "./parasolesPlano.js";
import {L, line, pline, circle, text, cota, hatch, escalonarCadena} from "../cad/primitives.js";
import {predimensionarZapatas, CARGAS_POR_DEFECTO, espesorDeApoyo} from "../diseno/estructura.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {altoCimientoCorrido} from "../criterios/porCimentacion.js";
import {combinarTraslapadas, uniformizarZapatas, cajaColumna, cajaDeCalculo, disenarZapata} from "../diseno/zapata.js";
import {predimensionarCorrida, disenarZapataCorrida, voladoMinimoCorrida, mallaMasPesada, seTocan, largoDePlaca} from "../diseno/zapataCorrida.js";
import {losaFondoCisterna} from "../diseno/cisterna.js";
import {tramosDePlaca} from "../laminas/cuadroColumnas.js";
import {anchoTexto} from "../laminas/rotulo.js";
import {mallaPedida, plateaObraPequena, verificarPlatea} from "../diseno/platea.js";
import {disenarVigaCimentacion} from "../diseno/viga.js";
import {recortar, direccionPrincipal, desplazarPoligono} from "./aligeradoPlano.js";
import {cajasDeTextos, cajaComoVisor} from "../laminas/colocarTextos.js";
import {seEncima} from "../laminas/cajasTexto.js";

export const CAPAS_MURO = /muro|tabique|wall|albañ|alban|ladrillo/i;
const CAPAS_MURO_NO = /bajo|elevaci|corte|proyecc|alfeiz|parapet|cerco|tarraj/i;

export const CIMENTACION_POR_DEFECTO = {
  tipo: "auto",          // auto | zapatas | platea
  df: 1.5,               // m, profundidad de desplante de zapatas
  peralteZapata: 0.6,    // m
  espesorPlatea: CRITERIOS.platea.espesor,  // Hz = 0.70 del expediente
  dfPlatea: CRITERIOS.platea.df,            // NFZ = -2.00 del expediente
  vigaB: 0.25, vigaH: 0.5,
  anchoTributario: 1.5,  // m de losa que carga cada muro portante
  pesoMuro: 1.8 * 0.15,  // t/m² de muro (ladrillo 1.8 t/m³ x 0.15 m)
};

const r2 = (v) => Math.round(v * 100) / 100;
const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y});
const dot = (a, b) => a.x * b.x + a.y * b.y;
const len = (a) => Math.hypot(a.x, a.y);
const pt = (p) => [r2s(p.x), r2s(p.y)];
const r2s = (v) => Math.round(v * 10000) / 10000;

function distSeg(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d) || 1;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / l2));
  return Math.hypot(p.x - a.x - t * d.x, p.y - a.y - t * d.y);
}

// Segmentos de muro (en metros) dentro de la caja de la vista.
export function segmentosMuro(items, caja, k = 1) {
  const pad = 0.5 * k;
  const segs = [];
  for (const it of items) {
    if ((it.tipo !== "poli" && it.tipo !== "linea") || !CAPAS_MURO.test(it.capa) || CAPAS_MURO_NO.test(it.capa)) continue;
    const pts = it.puntos;
    if (!pts.every((p) => p.x >= caja.x0 - pad && p.x <= caja.x1 + pad && p.y >= caja.y0 - pad && p.y <= caja.y1 + pad)) continue;
    const n = pts.length - 1 + (it.cerrada ? 1 : 0);
    for (let i = 0; i < n; i++) segs.push({a: {x: pts[i].x / k, y: pts[i].y / k}, b: {x: pts[(i + 1) % pts.length].x / k, y: pts[(i + 1) % pts.length].y / k}});
  }
  return segs;
}

// Tramos entre columnas consecutivas de un mismo eje, recortados en las caras
// de lo que los limita (columna o zapata).
export function tramosEntreColumnas(columnas, limites = new Map()) {
  const porEje = new Map();
  for (const c of columnas) for (const nombre of c.eje.split("/")) porEje.set(nombre, [...(porEje.get(nombre) ?? []), c]);
  const tramos = [];
  for (const [eje, lista] of porEje) {
    if (lista.length < 2) continue;
    const base = lista[0].nodo, otro = lista.at(-1).nodo;
    const dir0 = sub(otro, base);
    const orden = [...lista].sort((p, q) => dot(sub(p.nodo, base), dir0) - dot(sub(q.nodo, base), dir0));
    for (let i = 0; i < orden.length - 1; i++) {
      const A = orden[i], B = orden[i + 1];
      // El tramo va paralelo al eje. Si las dos columnas van corridas igual a un lado del eje
      // (módulo 14), la viga va por sus centros; si no (una L de 1.50 en la esquina y una T
      // centrada, módulo 1), por el lado menos corrido: nunca una viga inclinada.
      const ejeV = sub(B.nodo, A.nodo), ejeL = len(ejeV);
      if (ejeL < 0.3) continue;
      const de = {x: ejeV.x / ejeL, y: ejeV.y / ejeL}, n = {x: -de.y, y: de.x};
      const oa = dot(sub({x: A.x, y: A.y}, A.nodo), n), ob = dot(sub({x: B.x, y: B.y}, B.nodo), n);
      const off = Math.abs(oa - ob) < 0.05 ? (oa + ob) / 2 : Math.abs(oa) < Math.abs(ob) ? oa : ob;
      const ca = {x: A.nodo.x + n.x * off, y: A.nodo.y + n.y * off}, cb = {x: B.nodo.x + n.x * off, y: B.nodo.y + n.y * off};
      const v = sub(cb, ca), largo = len(v);
      if (largo < 0.3) continue;
      const d = {x: v.x / largo, y: v.y / largo};
      // Cara: lo más lejos que llega el contorno del elemento hacia el otro extremo.
      // Una columna corrida fuera de su eje (ILO 9: 23 cm) tiene su cara antes del nudo: el alcance es negativo.
      const alcance = (c, origen, sentido) => { const P = limites.get(c) ?? c.contorno ?? []; return P.length ? Math.max(-0.6, ...P.map((p) => dot(sub(p, origen), sentido))) : 0; };
      const s0 = alcance(A, ca, d), s1 = alcance(B, cb, {x: -d.x, y: -d.y});
      if (s0 + s1 >= largo - 0.1) continue; // los elementos se tocan: no hay tramo libre
      tramos.push({eje, desde: A, hasta: B, a: {x: ca.x + d.x * s0, y: ca.y + d.y * s0}, b: {x: cb.x - d.x * s1, y: cb.y - d.y * s1}, d, largo: largo - s0 - s1});
    }
  }
  return tramos;
}

// Muro sobre el tramo: fracción cubierta (muestras cada 5 cm, caras paralelas a
// menos de 30 cm) y desplazamiento del eje del muro respecto del tramo, para
// centrar el cimiento corrido bajo el muro y no bajo el eje.
export function coberturaMuro(tramo, muros) {
  const n = Math.max(2, Math.round(tramo.largo / 0.05));
  const normal = {x: -tramo.d.y, y: tramo.d.x};
  const paralelos = muros.filter((m) => {
    const v = sub(m.b, m.a), l = len(v);
    return l > 0.02 && Math.abs(dot(v, tramo.d)) / l > 0.95;
  });
  let cubiertas = 0, suma = 0;
  const direccion = {x: 0, y: 0};
  for (let i = 0; i <= n; i++) {
    const p = {x: tramo.a.x + ((tramo.b.x - tramo.a.x) * i) / n, y: tramo.a.y + ((tramo.b.y - tramo.a.y) * i) / n};
    const cerca = paralelos.filter((m) => distSeg(p, m.a, m.b) <= 0.3);
    if (!cerca.length) continue;
    const caras = cerca.map((m) => dot(sub(m.a, p), normal));
    cubiertas++;
    suma += (Math.min(...caras) + Math.max(...caras)) / 2;
    for (const m of cerca) {
      const v = sub(m.b, m.a), l = len(v), signo = dot(v, tramo.d) < 0 ? -1 : 1;
      direccion.x += (signo * v.x) / l; direccion.y += (signo * v.y) / l;
    }
  }
  const l = len(direccion);
  return {fraccion: cubiertas / (n + 1), desplazamiento: cubiertas ? suma / cubiertas : 0, direccion: l ? {x: direccion.x / l, y: direccion.y / l} : tramo.d};
}

// Medidas de dibujo del expediente (en metros reales; la lámina las dibuja a 1/25):
// burbuja de eje r = 0.24 con su texto del mismo alto, rótulo de columna 0.15,
// textos de cota 0.06, códigos y rótulos de elementos 0.07.
export const MEDIDAS = {burbuja: 0.24, textoBurbuja: 0.22, columna: 0.15, cota: 0.06, rotulo: 0.07};

// Una placa que nace en una columna comparte esa esquina: su nombre caía sobre el relleno de la columna.
// Se busca la primera esquina libre de otras columnas y de sus nombres.
// muros: tramos {a, b, espesor}; el nombre sobre el achurado de un muro no se lee.
function lugarDelTipo(c, columnas, columnetas = [], muros = []) {
  const m = MEDIDAS.columna, cajaDe = (d) => { const xs = d.contorno.map((q) => q.x), ys = d.contorno.map((q) => q.y); return {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)}; };
  const k = cajaDe(c), arriba = k.y1 + m * 0.75, abajo = k.y0 - m * 0.75, izq = k.x0 + m * 0.8, der = k.x1 - m * 0.8;
  const ancho = m * 0.4 * String(c.tipo ?? "").length, alto = m * 0.5;
  const pisa = (p) => columnas.some((d) => { if (d === c) return false; const o = cajaDe(d); return p.x + ancho > o.x0 && p.x - ancho < o.x1 && p.y + alto > o.y0 && p.y - alto < o.y1 + m * 1.25; })
    || columnetas.some((d) => { const o = cajaDe(d); return p.x + ancho > o.x0 && p.x - ancho < o.x1 && p.y + alto > o.y0 && p.y - alto < o.y1; })
    || muros.some((w) => {
      const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, u = {x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l};
      const dx = p.x - w.a.x, dy = p.y - w.a.y, s = dx * u.x + dy * u.y, v = Math.abs(dy * u.x - dx * u.y);
      return s > -(ancho * Math.abs(u.x) + alto * Math.abs(u.y)) && s < l + ancho * Math.abs(u.x) + alto * Math.abs(u.y) && v < (w.espesor ?? 0.15) / 2 + ancho * Math.abs(u.y) + alto * Math.abs(u.x);
    });
  const lugares = [{x: izq, y: arriba}, {x: der, y: arriba}, {x: izq, y: abajo}, {x: der, y: abajo}, {x: k.x1 + ancho + m * 0.4, y: k.y1 - alto}, {x: k.x0 - ancho - m * 0.4, y: k.y1 - alto},
    ...[k.y1 + alto + m * 0.2, k.y0 - alto - m * 0.2].flatMap((y) => [{x: k.x0 - ancho - m * 0.2, y}, {x: k.x1 + ancho + m * 0.2, y}])];
  return lugares.find((p) => !pisa(p)) ?? lugares[0];
}

// Ejes con burbujas y columnas con su tipo: base común de los planos de estructuras.
// achurado: "AR-CONC" (platea, aligerado) o "solido" (cimiento corrido), como el expediente.
// extra: puntos que los ejes también deben pasar (el borde de un volado: las burbujas van afuera).
export function primitivasBase(ejesPlanta, columnas, {achurado = "AR-CONC", extra = [], columnetas = [], muros = []} = {}) {
  const ejes = recortarEjes(ejesPlanta, columnas, 1.0, extra);
  const pts = ejes.flatMap((e) => [e.p, e.q]);
  const marco = {x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y))};
  const rb = MEDIDAS.burbuja;
  const h = rb * 0.8; // unidad de texto de los planos (los demás textos son fracciones de h)
  const prim = [];
  const corridas = corrimientoDeBurbujas(ejes, rb);
  for (const e of ejes) {
    const v = sub(e.q, e.p), l = len(v) || 1, u = {x: v.x / l, y: v.y / l}, n = {x: -u.y, y: u.x}, d = corridas.get(e) ?? 0;
    // Burbujas fuera de la línea: el eje va de borde a borde de los círculos. En una junta sísmica los
    // dos ejes van a 5 cm: cada burbuja se corre a su lado y un quiebre la une con su eje.
    const codo = (c, s) => ({x: c.x + u.x * s * rb * 2, y: c.y + u.y * s * rb * 2});
    const centro = (c) => ({x: c.x + n.x * d, y: c.y + n.y * d});
    if (!d) prim.push(line(L.EJES, pt({x: e.p.x + u.x * rb, y: e.p.y + u.y * rb}), pt({x: e.q.x - u.x * rb, y: e.q.y - u.y * rb})));
    else {
      const p = codo(e.p, 1), q = codo(e.q, -1);
      prim.push(line(L.EJES, pt(p), pt(q)));
      for (const [k, c] of [[p, centro(e.p)], [q, centro(e.q)]]) { const w = sub(k, c), lw = len(w) || 1; prim.push(line(L.EJES, pt({x: c.x + (w.x / lw) * rb, y: c.y + (w.y / lw) * rb}), pt(k))); }
    }
    for (const c of [centro(e.p), centro(e.q)]) prim.push(circle(L.EJES, pt(c), rb), text(L.EJES, pt(c), e.nombre, MEDIDAS.textoBurbuja));
  }
  for (const c of columnas) {
    prim.push(pline(L.COLUMNAS, c.contorno.map(pt), true));
    prim.push(hatch(L.COLUMNAS, c.contorno.map(pt), achurado === "solido" ? {solido: true} : {patron: "AR-CONC", escala: 0.02}));
    // Tipo junto a la esquina superior izquierda de la columna (C1, C2…).
    prim.push(text(L.COLUMNAS_ID, pt(lugarDelTipo(c, columnas, columnetas, muros)), c.tipo, MEDIDAS.columna));
  }
  prim.push(...cotasEntreEjes(ejes, rb, h, columnas));
  const pad = 1.15 * rb;
  return {
    primitivas: prim, rb, h,
    marco: {x0: marco.x0 - pad, y0: marco.y0 - pad, x1: marco.x1 + pad, y1: marco.y1 + pad},
    // Caja de las burbujas: con ella la lámina ubica el plano donde el ingeniero ubicó el suyo.
    ejes: {x0: marco.x0 - rb, y0: marco.y0 - rb, x1: marco.x1 + rb, y1: marco.y1 + rb},
  };
}

// Ejes paralelos tan juntos que sus burbujas se encimarían (los de una junta sísmica): cuánto se corre la
// burbuja de cada uno, hacia su lado (normal izquierda del eje positiva).
export function corrimientoDeBurbujas(ejes, rb) {
  const corridas = new Map();
  for (let i = 0; i < ejes.length; i++) for (let j = i + 1; j < ejes.length; j++) {
    const a = ejes[i], b = ejes[j], va = sub(a.q, a.p), vb = sub(b.q, b.p), la = len(va) || 1, lb = len(vb) || 1;
    const ua = {x: va.x / la, y: va.y / la}, ub = {x: vb.x / lb, y: vb.y / lb};
    if (Math.abs(ua.x * ub.y - ua.y * ub.x) > 0.02) continue;
    const s = dot(sub(b.p, a.p), {x: -ua.y, y: ua.x}), falta = 2.3 * rb - Math.abs(s);
    if (falta <= 0 || Math.abs(s) < 0.005) continue;
    const lado = (s > 0 ? 1 : -1) * (falta / 2), mismo = dot(ua, ub) > 0 ? 1 : -1;
    corridas.set(a, (corridas.get(a) ?? 0) - lado);
    corridas.set(b, (corridas.get(b) ?? 0) + lado * mismo);
  }
  return corridas;
}

// Como en los planos de estructuras, cada eje se dibuja hasta 1.0 m más allá de la
// columna más alejada a lo largo de él (no de burbuja a burbuja de la arquitectura).
export function recortarEjes(ejes, columnas, margen = 1.0, extra = []) {
  const puntos = [...columnas.flatMap((c) => c.contorno), ...extra];
  if (!puntos.length) return ejes;
  return ejes.map((e) => {
    const v = sub(e.q, e.p), l = len(v) || 1, u = {x: v.x / l, y: v.y / l};
    const s = puntos.map((q) => dot(sub(q, e.p), u));
    const s0 = Math.min(...s) - margen, s1 = Math.max(...s) + margen;
    return {...e, p: {x: e.p.x + u.x * s0, y: e.p.y + u.y * s0}, q: {x: e.p.x + u.x * s1, y: e.p.y + u.y * s1}};
  });
}

// Largos en centímetros que suman lo mismo que el total: el centímetro que sobra o falta por redondear va al tramo más
// largo (la luz), nunca al ancho de una columna.
export function cotasQueSuman(largos, total = largos.reduce((a, b) => a + b, 0)) {
  const cm = largos.map((l) => Math.round(l * 100)), orden = largos.map((_, i) => i).sort((a, b) => largos[b] - largos[a]);
  let resto = Math.round(total * 100) - cm.reduce((a, b) => a + b, 0);
  for (let i = 0; resto && orden.length && i < 4 * orden.length; i++) { const s = Math.sign(resto); cm[orden[i % orden.length]] += s; resto -= s; }
  return cm.map((c) => (c / 100).toFixed(2));
}

// Cotas como en el expediente, en las cuatro caras del plano: por cada familia de ejes
// paralelos (±20°) y en cada extremo, afuera el total entre ejes y adentro la cadena
// columna + luz libre + columna medida con las columnas de ese borde (por eso la
// cara inferior de un módulo con eje inclinado da otras medidas que la superior).
// Toda cadena suma su total: si una columna no llega al eje del extremo o lo pasa, el eje también corta la cadena, y la
// junta entre bloques lleva su medida. registro: recibe cada cadena como se dibujó, para comprobarlo.
export function cotasEntreEjes(ejes, rb, h, columnas = [], registro = null) {
  const familias = [];
  for (const e of ejes) {
    const v = sub(e.q, e.p), l = len(v) || 1;
    let u = {x: v.x / l, y: v.y / l};
    const fam = familias.find((f) => Math.abs(dot(f.u, u)) > Math.cos((20 * Math.PI) / 180));
    if (fam) { if (dot(fam.u, u) < 0) u = {x: -u.x, y: -u.y}; fam.ejes.push({...e, u}); } else familias.push({u, ejes: [{...e, u}]});
  }
  const hc = MEDIDAS.cota;
  const prim = [];
  for (const f of familias) {
    if (f.ejes.length < 2) continue;
    const n = {x: -f.u.y, y: f.u.x};
    const extremos = (e) => { const a = dot(e.p, f.u), b = dot(e.q, f.u); return a <= b ? {ini: e.p, fin: e.q} : {ini: e.q, fin: e.p}; };
    const enRef = (e, r) => {
      const p0 = extremos(e).ini, d = e.u;
      const t = (r - dot(p0, f.u)) / (dot(d, f.u) || 1);
      return {x: p0.x + d.x * t, y: p0.y + d.y * t};
    };
    // sentido +1: extremo de inicio de los ejes; -1: extremo final.
    for (const sentido of [1, -1]) {
      const borde = sentido > 0 ? Math.max(...f.ejes.map((e) => dot(extremos(e).ini, f.u))) : Math.min(...f.ejes.map((e) => dot(extremos(e).fin, f.u)));
      const ref = borde + sentido * (rb + 0.1);
      const puntos = f.ejes.map((e) => enRef(e, ref)).sort((a, b) => dot(a, n) - dot(b, n));
      const total = len(sub(puntos.at(-1), puntos[0]));
      if (puntos.length > 2) prim.push(...cota(L.COTAS_E, pt(puntos.at(-1)), pt(puntos[0]), 0, hc));
      // Entre ejes (si hay más de dos ejes) un poco más adentro.
      const refEjes = ref + sentido * (puntos.length > 2 ? 0.19 : 0); // cadenas juntas: la de adentro deja aire al cimiento con la letra a 1.8 mm
      const pe = f.ejes.map((e) => enRef(e, refEjes)).sort((a, b) => dot(a, n) - dot(b, n));
      const cadenaEjes = [];
      const luces = cotasQueSuman(pe.slice(1).map((q, i) => len(sub(q, pe[i]))));
      for (let i = 0; i < pe.length - 1; i++) if (len(sub(pe[i + 1], pe[i])) > 0.005) cadenaEjes.push(cota(L.COTAS_E, pt(pe[i + 1]), pt(pe[i]), 0, hc, luces[i]));
      registro?.push({cadena: "ejes", ejes: f.ejes.map((e) => e.nombre), total: Number(total.toFixed(2)), parciales: luces.map(Number)});
      prim.push(...escalonarCadena(cadenaEjes));
      // Cadena de caras de las columnas de ese borde.
      const refCadena = refEjes + sentido * 0.19;
      const caras = [];
      for (const e of f.ejes) {
        const propias = columnas.filter((c) => c.eje.split("/").includes(e.nombre));
        if (!propias.length) continue;
        const col = propias.reduce((a, c) => (sentido * (dot(c, f.u) - dot(a, f.u)) < 0 ? c : a));
        const sn = col.contorno.map((q) => dot(q, n));
        caras.push(Math.min(...sn), Math.max(...sn));
      }
      caras.sort((a, b) => a - b);
      if (caras.length < 3) continue;
      const base = enRef(f.ejes[0], refCadena), nb = dot(base, n);
      const enCadena = (sN) => ({x: base.x + n.x * (sN - nb), y: base.y + n.y * (sN - nb)});
      // Los ejes de los extremos cortan la cadena donde no coinciden con una cara (columna centrada en su eje).
      const sEjes = f.ejes.map((e) => dot(enRef(e, refCadena), n)).sort((p, q) => p - q), extremosEje = [sEjes[0], sEjes.at(-1)];
      const cortes = [...extremosEje];
      for (const c of caras) if (cortes.every((x) => Math.abs(x - c) > 0.01)) cortes.push(c);
      cortes.sort((p, q) => p - q);
      const [i0, i1] = extremosEje.map((x) => cortes.indexOf(x)), tramosC = cortes.slice(1).map((c, i) => c - cortes[i]);
      const etiquetas = [...tramosC.slice(0, i0).map((l) => l.toFixed(2)), ...cotasQueSuman(tramosC.slice(i0, i1)), ...tramosC.slice(i1).map((l) => l.toFixed(2))];
      registro?.push({cadena: "caras", ejes: f.ejes.map((e) => e.nombre), total: Number((extremosEje[1] - extremosEje[0]).toFixed(2)), parciales: etiquetas.slice(i0, i1).map(Number)});
      const cadena = tramosC.map((_, i) => cota(L.COTAS_E, pt(enCadena(cortes[i + 1])), pt(enCadena(cortes[i])), 0, hc * 0.9, etiquetas[i]));
      prim.push(...escalonarCadena(cadena));
    }
  }
  return prim;
}

// Rótulo de un elemento lineal (viga, cimiento) sobre el tramo más largo de cada eje.
export function rotularTramos(lista, layer, etiqueta, ancho, h) {
  const porEje = new Map();
  for (const t of lista) if (!porEje.has(t.eje) || t.largo > porEje.get(t.eje).largo) porEje.set(t.eje, t);
  // En el borde de la planta, del lado de adentro: por fuera pasan las cadenas de cotas y el rótulo caía entre ellas.
  const xs = lista.flatMap((t) => [t.a.x, t.b.x]), ys = lista.flatMap((t) => [t.a.y, t.b.y]), c = {x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2};
  // Distancia con signo del centro al tramo, según su normal (−d.y, d.x), hacia donde iba siempre el rótulo.
  const afuera = (t) => ((t.a.x + t.b.x) / 2 - c.x) * -t.d.y + ((t.a.y + t.b.y) / 2 - c.y) * t.d.x;
  return [...porEje.values()].map((t) => {
    const s = afuera(t), ultimo = !lista.some((q) => Math.abs(q.d.x * t.d.x + q.d.y * t.d.y) > 0.99 && ((q.a.x - t.a.x) * -t.d.y + (q.a.y - t.a.y) * t.d.x) * Math.sign(s) > ancho);
    const sep = (s > ancho && ultimo ? -1 : 1) * (ancho / 2 + h * 0.5);
    const m = {x: (t.a.x + t.b.x) / 2 - t.d.y * sep, y: (t.a.y + t.b.y) / 2 + t.d.x * sep};
    let ang = (Math.atan2(t.d.y, t.d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    return text(layer, pt(m), etiqueta, h * 0.45, Math.round(ang * 10) / 10);
  });
}

// Banda rectangular de ancho w centrada en el tramo (cimiento o viga).
export const banda = (layer, a, b, w) => {
  const v = sub(b, a), l = len(v) || 1, n = {x: (-v.y / l) * (w / 2), y: (v.x / l) * (w / 2)};
  return pline(layer, [pt({x: a.x + n.x, y: a.y + n.y}), pt({x: b.x + n.x, y: b.y + n.y}), pt({x: b.x - n.x, y: b.y - n.y}), pt({x: a.x - n.x, y: a.y - n.y})], true);
};

// Contorno de la planta desde sus columnas. Con ejes PROPUESTOS (plano sin ejes rotulados) las
// columnas no forman las esquinas de una grilla: el contorno es el rectángulo que las encierra, no
// una envolvente con bordes en diagonal que la arquitectura no tiene.
export function huellaColumnas(columnas = []) {
  const pts = columnas.flatMap((c) => c.contorno ?? []);
  if (!columnas.some((c) => c.grillaPropuesta) || pts.length < 3) return envolvente(pts);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
}

// Corre hacia adentro las zapatas de las columnas del borde: una columna es exterior por un lado
// cuando ninguna otra de su fila (o columna de ejes) queda más allá. Devuelve cuántas movió.
export function excentrizarZapatas(zapatas, columnas, {alargar = true} = {}) {
  const caja = (c) => {
    const pts = c.contorno?.length ? c.contorno : [{x: c.x - (c.b ?? 0) / 2, y: c.y - (c.h ?? 0) / 2}, {x: c.x + (c.b ?? 0) / 2, y: c.y + (c.h ?? 0) / 2}];
    return {x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y))};
  };
  const tol = 0.3, r3 = (v) => Math.round(v * 1000) / 1000;
  let movidas = 0;
  zapatas.forEach((z, i) => {
    const c = columnas[i], k = caja(c);
    // Las columnas del otro lado de una junta sísmica son de otro edificio: aquí es borde.
    const propias = columnas.filter((o) => o !== c && (o.bloque ?? 0) === (c.bloque ?? 0));
    // Por el cruce de ejes, no por su centro: el de una L de esquina está a 0.35 m del eje.
    const N = (o) => o.nodo ?? o, n = N(c);
    const fila = propias.filter((o) => Math.abs(N(o).y - n.y) < tol);
    const col = propias.filter((o) => Math.abs(N(o).x - n.x) < tol);
    const izq = !fila.some((o) => N(o).x < n.x - 0.05), der = !fila.some((o) => N(o).x > n.x + 0.05);
    const abj = !col.some((o) => N(o).y < n.y - 0.05), arr = !col.some((o) => N(o).y > n.y + 0.05);
    let cambio = false;
    // Medianera: más corta hacia adentro y más larga a lo largo del lindero (hasta 1 a 1.6, misma área),
    // para que la excentricidad —y la viga de cimentación que la toma— sea menor. Solo si el largo no
    // se acerca a las vecinas de su línea.
    const enX = izq !== der && fila.length > 0, enY = abj !== arr && col.length > 0;
    if (alargar && enX !== enY) {
      const [perp, par, vecinas, eje] = enX ? ["B", "L", col, "y"] : ["L", "B", fila, "x"], A = z.B * z.L, minimo = (enX ? k.x1 - k.x0 : k.y1 - k.y0) + 0.2;
      const p5 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;
      const corto = Math.max(0.8, minimo, p5(Math.sqrt(A / 1.6))), largo = p5(A / corto);
      const separacion = Math.min(Infinity, ...vecinas.map((o) => Math.abs(o[eje] - c[eje])));
      if (corto < z[perp] - 0.01 && largo < 0.6 * separacion) {
        z[perp] = r3(corto); z[par] = r3(largo);
        if (eje === "y") { z.y0 = r3(c.y - largo / 2); z.y1 = r3(c.y + largo / 2); } else { z.x0 = r3(c.x - largo / 2); z.x1 = r3(c.x + largo / 2); }
      }
    }
    // Exterior por un solo lado (una columna sola en su fila queda centrada).
    if (izq !== der && fila.length) { cambio = true; if (izq) { z.x0 = r3(k.x0); z.x1 = r3(k.x0 + z.B); } else { z.x1 = r3(k.x1); z.x0 = r3(k.x1 - z.B); } }
    if (abj !== arr && col.length) { cambio = true; if (abj) { z.y0 = r3(k.y0); z.y1 = r3(k.y0 + z.L); } else { z.y1 = r3(k.y1); z.y0 = r3(k.y1 - z.L); } }
    if (cambio) { z.excentrica = izq !== der && abj !== arr && fila.length && col.length ? "esquinera" : "medianera"; movidas++; }
  });
  return movidas;
}

export function envolvente(puntos) {
  const pts = [...puntos].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
const areaPoligono = (pts) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;

// Agrupa medidas iguales en tipos (Z1, Z2…), las más repetidas primero.
function tiposPor(lista, clave, prefijo) {
  const mapa = new Map();
  for (const el of lista) mapa.set(clave(el), [...(mapa.get(clave(el)) ?? []), el]);
  const orden = [...mapa.entries()].sort((a, b) => b[1].length - a[1].length);
  orden.forEach(([, els], i) => els.forEach((el) => { el.tipo = `${prefijo}${i + 1}`; }));
  return orden.map(([key, els], i) => ({tipo: `${prefijo}${i + 1}`, medida: key, cantidad: els.length}));
}

// Empareja las reacciones del modelo de análisis ({x, y, pd, pl, ps} en t, coordenadas del .e2k) con
// las columnas de la lectura (metros, su propio origen): los dos son el mismo conjunto de columnas,
// así que se alinean por el centroide y cada reacción va a la columna más cercana.
export function asignarReacciones(columnas, reacciones, tolerancia = 0.3) {
  const centro = (ps) => ({x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length});
  const validas = reacciones.filter((r) => Number.isFinite(r.x) && Number.isFinite(r.y) && Number(r.pd) + Number(r.pl) > 0);
  if (!columnas.length || !validas.length) return {columnas, emparejadas: 0};
  const cc = centro(columnas), cr = centro(validas);
  // Pares de menor a mayor distancia, cada columna y cada reacción una sola vez. El modelo pone la
  // columna en el cruce de ejes y la lectura en su centro: en una L de esquina hay ~0.35 m entre ambos,
  // así que la tolerancia crece con la columna (su lado mayor, mínimo `tolerancia`).
  const pares = [];
  validas.forEach((r, k) => {
    const p = {x: r.x - cr.x + cc.x, y: r.y - cr.y + cc.y};
    columnas.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d <= Math.max(tolerancia, Number(c.b) || 0, Number(c.h) || 0)) pares.push({d, i, k});
    });
  });
  pares.sort((a, b) => a.d - b.d);
  const asignadas = new Map(), usadas = new Set();
  for (const {i, k} of pares) {
    if (asignadas.has(i) || usadas.has(k)) continue;
    const r = validas[k];
    usadas.add(k);
    asignadas.set(i, {pd: Number(r.pd), pl: Number(r.pl), ps: Math.abs(Number(r.ps) || 0)});
  }
  return {columnas: columnas.map((c, i) => (asignadas.has(i) ? {...c, reaccion: asignadas.get(i)} : c)), emparejadas: asignadas.size};
}

// Zapatas corridas bajo las placas (clase "placa": rectangular alargada, L, T, U). Cada tramo de la
// placa (tramosDePlaca) lleva la zapata con el mismo volado a los lados y en los extremos; la carga es
// la de su zapata aislada (área tributaria o reacción del análisis) repartida en ese contorno, con el
// criterio de servicio de predimensionarZapatas (diseno/zapataCorrida.js). Las corridas que se tocan
// se unen, y la zapata aislada que se cruza con una corrida pasa a ser parte de ella (su rectángulo,
// su carga y sus columnas), como una combinada: nunca dos zapatas dibujadas una sobre otra.
// aisladas: las de predimensionarZapatas, en el orden de `columnas`; zapatas(): las que quedan fuera
// de las placas, ya combinadas entre sí. Devuelve {corridas, indices (columnas en corridas), sinTramos,
// restantes (las zapatas no absorbidas)}.
export function zapatasCorridas(columnas, aisladas, qadm, {barra = null, combinar = (zs) => zs, marco = () => null} = {}) {
  const corridas = [], indices = new Set(), sinTramos = [];
  columnas.forEach((c, i) => {
    if (c.clase !== "placa" || !(c.contorno?.length >= 4) || !aisladas[i]) return;
    const t = Number(c.espesor) > 0 ? Number(c.espesor) : espesorDeApoyo(c);
    const tramos = t > 0 ? tramosDePlaca(c.contorno, t) : [];
    // Placa inclinada o con un contorno que no se parte en tramos: se queda con su zapata aislada.
    if (!tramos.length || tramos.some((T) => T.inclinado)) { sinTramos.push(c.tipo); return; }
    const z = aisladas[i];
    indices.add(i);
    corridas.push({corrida: true, placas: [c], columnas: [c], tramos, espesor: t, bloque: c.bloque ?? 0, pd: z.pd ?? 0, pl: z.pl ?? 0, ps: z.ps ?? 0, ...(z.fuente ? {fuente: z.fuente} : {}), fijos: [], absorbidas: []});
  });
  const libres = aisladas.map((_, i) => i).filter((i) => !indices.has(i));
  let restantes = combinar(libres.map((i) => aisladas[i]), libres.map((i) => columnas[i]));
  if (!corridas.length) return {corridas, indices, sinTramos, restantes};
  const vMin = voladoMinimoCorrida(barra ?? '5/8"');
  const dimensionar = (z) => Object.assign(z, predimensionarCorrida({tramos: z.tramos, pd: z.pd, pl: z.pl, ps: z.ps, qadm, voladoMinimo: vMin, fijos: z.fijos, marco: marco(z.bloque)}));
  corridas.forEach(dimensionar);
  const tocan = (a, b) => a.rects.some((p) => b.some((q) => seTocan(p, q)));
  // Hasta que nada cambie: corridas que se tocan → una; zapata que toca una corrida → parte de ella.
  for (let cambio = true, vueltas = 0; cambio && vueltas < 200; vueltas++) {
    cambio = false;
    for (let i = 0; i < corridas.length && !cambio; i++) {
      for (let j = i + 1; j < corridas.length && !cambio; j++) {
        const a = corridas[i], b = corridas[j];
        if (a.bloque !== b.bloque || !tocan(a, b.rects)) continue;
        for (const k of ["placas", "columnas", "tramos", "fijos", "absorbidas"]) a[k] = [...a[k], ...b[k]];
        for (const k of ["pd", "pl", "ps"]) a[k] += b[k];
        a.espesor = Math.max(a.espesor, b.espesor);
        corridas.splice(j, 1);
        dimensionar(a);
        cambio = true;
      }
    }
    for (const a of corridas) {
      if (cambio) break;
      const k = restantes.findIndex((z) => (z.columnas?.[0]?.bloque ?? 0) === a.bloque && tocan(a, [z]));
      if (k < 0) continue;
      const z = restantes[k];
      restantes = restantes.filter((_, n) => n !== k);
      a.fijos = [...a.fijos, {x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1}];
      a.absorbidas = [...a.absorbidas, z];
      a.columnas = [...a.columnas, ...(z.columnas ?? [])];
      a.pd += z.pd ?? 0; a.pl += z.pl ?? 0; a.ps += z.ps ?? 0;
      dimensionar(a);
      cambio = true;
    }
  }
  for (const z of corridas) {
    const {caja} = z;
    z.B = r2(z.espesor + 2 * z.volado);
    z.largo = r2(largoDePlaca(z.tramos));
    z.L = r2(z.area / z.B);  // largo equivalente: área / ancho (metrado y cuadro)
    Object.assign(z, {x0: caja.x0, y0: caja.y0, x1: caja.x1, y1: caja.y1, x: (caja.x0 + caja.x1) / 2, y: (caja.y0 + caja.y1) / 2});
  }
  return {corridas, indices, sinTramos, restantes};
}

// Dibujo de la zapata corrida en la planta: su contorno (la unión de sus rectángulos) y el rótulo en
// el volado de un tramo, como el despacho («ZAPATA CORRIDA Hz = 0.70 m»), con el tipo delante. Va en
// el primer volado donde entra sin pisar columnas ni sus rótulos; si en ninguno entra, solo el tipo
// debajo, como las zapatas aisladas.
export function dibujoCorrida(z, h, columnas = []) {
  const prim = z.segmentos.map((s) => line(L.ZAPATAS, pt(s.a), pt(s.b)));
  const ht = h * 0.55, v = z.volado;
  const largo = `${z.tipo} ${CRITERIOS.zapataCorrida.rotulo} Hz = ${(z.hz ?? 0).toFixed(2)} m`;
  // Columnas y, sobre su esquina superior izquierda, su rótulo (primitivasBase).
  // (La placa de esta zapata, por sus tramos: la caja de una L o una U tapa su volado interior.)
  const ocupadas = columnas.flatMap((c) => {
    const k = cajaColumna(c), rotulo = {x0: k.x0 - 0.05, y0: k.y1 - 0.05, x1: k.x0 + 0.6, y1: k.y1 + 0.3};
    const cuerpo = z.placas.includes(c) ? z.tramos : [k];
    return [rotulo, ...cuerpo.map((q) => ({x0: q.x0 - 0.05, y0: q.y0 - 0.05, x1: q.x1 + 0.05, y1: q.y1 + 0.05}))];
  });
  const dentro = (b, R) => b.x0 >= R.x0 + 0.03 && b.x1 <= R.x1 - 0.03 && b.y0 >= R.y0 + 0.02 && b.y1 <= R.y1 - 0.02;
  const tramos = [...z.tramos].sort((p, q) => Math.max(q.x1 - q.x0, q.y1 - q.y0) - Math.max(p.x1 - p.x0, p.y1 - p.y0));
  for (const s of [largo, z.tipo]) {
    const w = anchoTexto(s, ht);
    for (const T of tramos) {
      const enX = T.x1 - T.x0 >= T.y1 - T.y0;
      // Franjas del volado a cada lado del tramo (abajo/arriba o derecha/izquierda).
      const franjas = enX ? [{x0: T.x0 - v, x1: T.x1 + v, y0: T.y0 - v, y1: T.y0}, {x0: T.x0 - v, x1: T.x1 + v, y0: T.y1, y1: T.y1 + v}]
        : [{x0: T.x1, x1: T.x1 + v, y0: T.y0 - v, y1: T.y1 + v}, {x0: T.x0 - v, x1: T.x0, y0: T.y0 - v, y1: T.y1 + v}];
      for (const F of franjas) {
        const c = {x: (F.x0 + F.x1) / 2, y: (F.y0 + F.y1) / 2};
        const b = enX ? {x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - ht / 2, y1: c.y + ht / 2} : {x0: c.x - ht / 2, x1: c.x + ht / 2, y0: c.y - w / 2, y1: c.y + w / 2};
        if (!dentro(b, F) || !z.rects.some((R) => dentro(b, R)) || ocupadas.some((q) => seTocan(q, b, 0))) continue;
        prim.push(text(L.ZAPATAS, pt(c), s, ht, enX ? 0 : 90));
        return prim;
      }
    }
  }
  prim.push(text(L.ZAPATAS, pt({x: (z.x0 + z.x1) / 2, y: z.y0 - h * 0.6}), z.tipo, ht));
  return prim;
}

// Cisterna rotulada en la planta: el texto que empieza con «CISTERNA» (no «Cto. de cisterna» ni
// «Cuarto de cisterna», que son el cuarto de bombas) y la polilínea cerrada más chica que lo
// encierra, dentro del edificio. Criterio de lectura (no de ingeniería): el contorno no es el marco de
// un texto (lado menor de al menos 4 alturas del rótulo) ni la planta entera (menos de la mitad de la
// huella). Sin un contorno así devuelve contorno: null y el plano lo dice en un aviso.
export const ROTULO_CISTERNA = /^\s*CISTERNA\b/i;
export function cisternasEnPlanta(items, caja, k = 1, huella = []) {
  const pad = 0.5 * k;
  const enCaja = (p) => p && p.x >= caja.x0 - pad && p.x <= caja.x1 + pad && p.y >= caja.y0 - pad && p.y <= caja.y1 + pad;
  const rotulos = items.filter((it) => it.tipo === "texto" && ROTULO_CISTERNA.test(it.texto ?? "") && enCaja(it.centro));
  if (!rotulos.length) return [];
  const areaHuella = huella.length >= 3 ? areaPoligono(huella) : Infinity;
  const enEdificio = (P) => huella.length < 3 || P.every((p) => dentroPoligono(p, huella) || distanciaAlBorde(p, huella) < 0.5);
  const cerradas = items.filter((it) => it.tipo === "poli" && it.cerrada && it.puntos?.length >= 3 && it.puntos.every(enCaja));
  const vistos = new Set(), cisternas = [];
  for (const t of rotulos) {
    const h = (t.alto ?? 0.1 * k) / k, c = {x: t.centro.x / k, y: t.centro.y / k};
    const candidatos = cerradas.map((e) => e.puntos.map((p) => ({x: p.x / k, y: p.y / k}))).filter((P) => {
      if (!dentroPoligono(c, P)) return false;
      const xs = P.map((p) => p.x), ys = P.map((p) => p.y), a = areaPoligono(P);
      return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) >= 4 * h && a < 0.5 * areaHuella && enEdificio(P);
    }).sort((p, q) => areaPoligono(p) - areaPoligono(q));
    const P = candidatos[0] ?? null;
    const clave = P ? P.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(";") : `t${c.x.toFixed(2)},${c.y.toFixed(2)}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    cisternas.push({rotulo: String(t.texto).trim(), centro: c, contorno: P});
  }
  return cisternas;
}

// Zapatas corridas de una cubierta de gran luz (criterios: zapataCubierta): una por línea de columnas,
// perpendicular a la luz. La de borde va al ras de la cara exterior y crece hacia adentro. Null si no hay
// dos líneas separadas por la luz mínima. El ancho crece si la carga lo pide.
export function zapatasDeCubierta(columnas, aisladas, qadm) {
  const {ancho, luzMinima} = CRITERIOS.zapataCubierta;
  if (columnas.length < 4 || new Set(columnas.map((c) => c.bloque ?? 0)).size > 1) return null;
  const lineasEn = (e) => {
    const lista = [];
    for (const c of [...columnas].sort((a, b) => a[e] - b[e])) { const u = lista.at(-1); if (u && c[e] - u.at(-1)[e] < 0.6) u.push(c); else lista.push([c]); }
    const s = lista.map((l) => l.reduce((t, c) => t + c[e], 0) / l.length);
    return {lista, luz: Math.max(0, ...s.slice(1).map((v, i) => v - s[i]))};
  };
  const porX = lineasEn("x"), porY = lineasEn("y"), enX = porX.luz >= porY.luz;
  const {lista, luz} = enX ? porX : porY;
  if (luz < luzMinima || lista.length < 2 || lista.some((l) => l.length < 2)) return null;
  const zapatas = lista.map((cols, i) => {
    const cajas = cols.map(cajaColumna), suma = (k) => cols.reduce((s, c) => s + (aisladas[columnas.indexOf(c)]?.[k] ?? 0), 0);
    const [a0, a1, t0, t1] = enX ? ["y0", "y1", "x0", "x1"] : ["x0", "x1", "y0", "y1"];
    const l0 = Math.min(...cajas.map((q) => q[a0])), l1 = Math.max(...cajas.map((q) => q[a1]));
    const c0 = Math.min(...cajas.map((q) => q[t0])), c1 = Math.max(...cajas.map((q) => q[t1]));
    const w = Math.max(ancho, Math.ceil((1.1 * (suma("pd") + suma("pl"))) / qadm / (l1 - l0) / 0.05) * 0.05);
    const w0 = i === 0 ? c0 : i === lista.length - 1 ? c1 - w : (c0 + c1) / 2 - w / 2;
    const r = enX ? {x0: w0, x1: w0 + w, y0: l0, y1: l1} : {x0: l0, x1: l1, y0: w0, y1: w0 + w};
    const m = (v) => Math.round(v * 1000) / 1000;
    return {...r, B: m(r.x1 - r.x0), L: m(r.y1 - r.y0), x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, pd: suma("pd"), pl: suma("pl"), ps: suma("ps"), columnas: cols, combinada: true, excentrica: null, ancho: w};
  });
  return {zapatas, luz, ancho: Math.max(...zapatas.map((z) => z.ancho))};
}

// Lado desde el que las llamadas del acero de la platea caben sin tocar su rótulo central (letra de 0.15).
const PLATEA_CHICA = 4.5;
// Nombre de la zapata dentro de ella, donde no lo tapen sus columnas ni las vigas de cimentación que salen de ellas (como
// lo escribe el ingeniero); solo si no hay sitio va debajo.
export function lugarDeZapata(z, columnas, h, vigas = []) {
  const ht = h * 0.55, w = anchoTexto(z.tipo, ht) / 2 + 0.05, a = ht / 2 + 0.05, m = 0.03;
  const estorba = [...columnas.flatMap((c) => { const k = cajaColumna(c); return [{x0: k.x0 - 0.03, x1: k.x1 + 0.03, y0: k.y0 - 0.03, y1: k.y1 + 0.03}, {x0: k.x0 - 0.05, y0: k.y1 - 0.05, x1: k.x0 + 0.6, y1: k.y1 + 0.3}]; }), ...vigas];
  const fx = [0.5, 0.75, 0.25, 0.85, 0.15], sitios = fx.flatMap((q) => fx.map((p) => ({x: z.x0 + (z.x1 - z.x0) * p, y: z.y0 + (z.y1 - z.y0) * q, d: Math.abs(p - 0.5) + Math.abs(q - 0.5)}))).sort((p, q) => p.d - q.d);
  return sitios.find((c) => c.x - w >= z.x0 + m && c.x + w <= z.x1 - m && c.y - a >= z.y0 + m && c.y + a <= z.y1 - m && !estorba.some((k) => k.x0 < c.x + w && c.x - w < k.x1 && k.y0 < c.y + a && c.y - a < k.y1)) ?? {x: (z.x0 + z.x1) / 2, y: z.y0 - h * 0.6};
}

/**
 * Acero de cada tipo de zapata escrito una vez dentro de ella, con el mismo texto del cuadro (así lo lee quien arma en obra
 * sin ir y volver). `estorbos(z)`: cajas que no puede tocar. Va en la zapata del tipo donde haya más sitio cerca del
 * centro; si en ninguna entra sin encimar, no se pone: el cuadro lo trae. Devuelve primitivas en metros sin pasar por pt.
 */
export function rotulosAceroZapata(zapatas, tipos, {alto, estorbos}) {
  const puestos = [];
  for (const t of tipos) {
    const lineas = t.x === "—" || t.y === "—" ? null : [...(t.x === t.y ? [t.x, "X e Y"] : [`X: ${t.x}`, `Y: ${t.y}`]), ...(t.superior ? ["+ MALLA SUP."] : [])];
    if (!lineas) continue;
    // Se reserva y se separa con la letra impresa: 1.8 mm a 1/75 son 0.135 m, y las letras se agrandan hasta ahí.
    const hi = Math.max(alto, 0.135), paso = hi * 1.4, w = (Math.max(...lineas.map((s) => anchoTexto(s, hi))) * 1.15) / 2 + 0.04, a = (lineas.length * paso) / 2 + 0.03;
    let mejor = null;
    for (const z of zapatas.filter((q) => q.tipo === t.tipo)) {
      const cajas = estorbos(z), cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2;
      for (let x = z.x0 + w + 0.03; x <= z.x1 - w - 0.03 + 1e-9; x += 0.05) for (let y = z.y0 + a + 0.03; y <= z.y1 - a - 0.03 + 1e-9; y += 0.05) {
        if (cajas.some((k) => k.x0 < x + w && x - w < k.x1 && k.y0 < y + a && y - a < k.y1)) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (!mejor || d < mejor.d - 1e-6) mejor = {x, y, d};
      }
    }
    if (mejor) lineas.forEach((s, i) => puestos.push({x: mejor.x, y: mejor.y + ((lineas.length - 1) / 2 - i) * paso, texto: s, alto, tipo: t.tipo}));
  }
  return puestos;
}

// Lugar libre de columnas (y de su código, arriba a la izquierda) más cercano al centro para el rótulo de la platea.
export function lugarDelRotulo({centro, u, v, huella, columnas, ancho, alto}) {
  const cajas = columnas.map((c) => { const s = c.contorno.map((p) => dot(sub(p, centro), u)), t = c.contorno.map((p) => dot(sub(p, centro), v)); return {s0: Math.min(...s) - 0.1, s1: Math.max(Math.max(...s), Math.min(...s) + 0.6) + 0.1, t0: Math.min(...t) - 0.1, t1: Math.max(...t) + 0.35}; });
  const en = (s, t) => ({x: centro.x + u.x * s + v.x * t, y: centro.y + u.y * s + v.y * t}), a = ancho / 2, b = alto / 2, sitios = [];
  for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) sitios.push({s: i * 0.25, t: j * 0.25});
  const q = sitios.sort((m, n) => Math.hypot(m.s, m.t) - Math.hypot(n.s, n.t)).find(({s, t}) => !cajas.some((c) => c.s0 < s + a && s - a < c.s1 && c.t0 < t + b && t - b < c.t1)
    && (!(s || t) || [[-a, -b], [a, -b], [a, b], [-a, b]].every(([x, y]) => dentroPoligono(en(s + x, t + y), huella))));
  return q ? en(q.s, q.t) : centro;
}

// lectura: resultado de leerVista (en metros) con columnas que ya traen área tributaria (at).
export function planoCimentacion({lectura, items, caja, k = 1, titulo = ""}, opciones = {}) {
  const o = {...CARGAS_POR_DEFECTO, ...CIMENTACION_POR_DEFECTO, ...Object.fromEntries(Object.entries(opciones).filter(([, v]) => v !== undefined && v !== null && v !== ""))};
  const avisos = [];
  // Reacciones del análisis (Análisis Estructural ▸ Enviar diseño al agente): reemplazan al área
  // tributaria en las columnas que se pudieron emparejar.
  const conReacciones = o.reacciones?.length ? asignarReacciones(lectura.columnas, o.reacciones) : null;
  const columnas = conReacciones?.columnas ?? lectura.columnas;
  const {zapatas: aisladas, traslapes, opciones: cargas} = predimensionarZapatas(columnas, {pisos: o.pisos, qadm: o.qadm, cargaMuerta: o.cargaMuerta, cargaViva: o.cargaViva});
  if (conReacciones) {
    const n = conReacciones.emparejadas, total = lectura.columnas.length;
    avisos.push(`Zapatas con las reacciones del análisis (${n} de ${total} columnas; CM + CV en servicio y CM + CV + 0.8·sismo ≤ 1.3·qadm, E.060 15.2), qadm = ${(cargas.qadm / 10).toFixed(2)} kg/cm²${o.qadmDelEms ? " del EMS" : " ASUMIDO: indícalo en ▤ Datos del proyecto"}. Sin excentricidad por momentos: verifícalas en Calcular zapatas.`);
    if (n < total) avisos.push(`${total - n} columna(s) sin reacción del análisis: se dimensionaron por área tributaria.`);
  } else if (!o.qadmDelEms && String(o.tipo).toLowerCase() === "zapatas") {
    avisos.push(`Zapatas con qadm = ${(cargas.qadm / 10).toFixed(2)} kg/cm² ASUMIDO y cargas por área tributaria: indica el qadm del EMS en ▤ Datos del proyecto o aplica el diseño de Análisis Estructural.`);
  }
  const nodos = columnas.flatMap((c) => c.contorno);
  // Con junta sísmica hay una huella (y una platea) por bloque.
  const bloques = lecturasPorBloque({columnas, ejes: lectura.ejes});
  const huellas = bloques.map((b) => huellaColumnas(b.columnas));
  const huella = huellas[0];
  const areaHuella = huellas.reduce((s, q) => s + areaPoligono(q), 0);
  const areaZapatas = aisladas.reduce((s, z) => s + z.B * z.L, 0);
  let tipo = String(o.tipo).toLowerCase();
  // "zapatas_si_caben": zapatas recomendadas, no pedidas por el ingeniero. Se diseñan (combinadas y
  // corridas incluidas) y, si ocupan más de media planta o no alcanzan el área, la cimentación es platea
  // (observación del especialista del 09/12/2026).
  const siCaben = tipo === "zapatas_si_caben";
  if (siCaben) tipo = "zapatas";
  // Cubierta liviana de gran luz: zapata corrida por línea de columnas, salvo que se haya pedido platea.
  const deCubierta = o.techoLiviano && tipo !== "platea" ? zapatasDeCubierta(columnas, aisladas, cargas.qadm) : null;
  if (deCubierta) {
    tipo = "zapatas";
    avisos.push(`Cubierta liviana de ${deCubierta.luz.toFixed(1)} m de luz: ${deCubierta.zapatas.length} zapatas corridas de ${deCubierta.ancho.toFixed(2)} m, una por línea de columnas (criterio del despacho en sus cubiertas autoportantes). Verifica el volteo por viento (E.020).`);
  }
  if (tipo !== "zapatas" && tipo !== "platea") {
    // Módulos chicos (casetas, SS.HH., guardianías): platea, como en el expediente de referencia.
    const chico = areaHuella < 30;
    // Con placas (muros de concreto) la cimentación es corrida: platea, como en los módulos 3 y 09.
    const placas = columnas.filter((c) => c.clase === "placa").map((c) => c.tipo);
    // Criterio del despacho (3 de 3 expedientes en suelo S3): platea, salvo que se pidan zapatas. Solo en
    // suelo blando (S3/S4), de donde sale: en los demás se busca primero zapata aislada (observación del
    // especialista del 09/12/2026) y la platea queda si las zapatas se traslapan o cubren media planta.
    const preferida = CRITERIOS.platea.preferida && /^S[34]$/i.test(String(o.suelo ?? "").trim());
    tipo = traslapes.length || areaZapatas > 0.5 * areaHuella || chico || placas.length || preferida ? "platea" : "zapatas";
    if (tipo === "platea") avisos.push(traslapes.length ? `Las zapatas se traslapan (${traslapes.slice(0, 4).join(", ")}): se propone platea.`
      : chico ? `Módulo de ${areaHuella.toFixed(1)} m²: se propone platea (pide "con zapatas" si prefieres zapatas aisladas).`
      : placas.length ? `Hay placas (${[...new Set(placas)].join(", ")}): se propone platea (pide "con zapatas" si prefieres zapatas aisladas).`
      : preferida && areaZapatas <= 0.5 * areaHuella ? `Criterio del despacho: platea (pide "con zapatas" si prefieres zapatas aisladas).`
      : `Las zapatas ocupan ${Math.round((100 * areaZapatas) / areaHuella)} % de la planta: se propone platea.`);
  }

  // Zapatas del perímetro: excéntricas (medianeras y esquineras), con la cara exterior al ras de la
  // cara de la columna y creciendo hacia adentro, como las dibuja el despacho. La excentricidad la
  // toma la viga de cimentación que las une con las interiores.
  const ZU = CRITERIOS.zapatasUniformes, uniformes = tipo === "zapatas" && !deCubierta && o.zapatasUniformes !== false;
  if (uniformes) {
    uniformizarZapatas(aisladas, columnas, {pisos: o.pisos, criterio: ZU});
    avisos.push(`Zapatas aisladas en pocos tipos (mínimo ${(o.pisos > 1 ? ZU.minimo : ZU.minimoUnPiso).toFixed(2)} m, criterio del despacho), siempre con al menos el área que pide la carga.`);
  }
  if (tipo === "zapatas" && !deCubierta && o.zapatasExcentricas !== false) {
    const excentricas = excentrizarZapatas(aisladas, columnas, {alargar: !uniformes});
    if (excentricas) avisos.push(`${excentricas} zapata(s) del perímetro excéntricas (medianeras/esquineras): la viga de cimentación toma el momento por excentricidad; verifícalas en Calcular zapatas.`);
  }

  // Medidas que fijó el ingeniero en zapatas puntuales y en las vigas de cimentación.
  if (tipo === "zapatas" && o.cambios?.length) aplicarAZapatas(aisladas, columnas, o.cambios);
  const vcFija = (o.cambios ?? []).findLast((c) => c.elemento === "viga_cimentacion") ?? null;
  if (vcFija) { o.vigaB = vcFija.b; o.vigaH = vcFija.h; }

  // Zapatas que se traslapan: una combinada (nunca dos zapatas dibujadas una sobre otra), y cada una
  // con su acero y sus verificaciones por resistencia (diseno/zapata.js).
  // Placas: zapata corrida a lo largo de cada tramo en lugar de una aislada cuadrada (o.zapataCorrida
  // === false la apaga). Las aisladas que la tocan pasan a ser parte de ella.
  let corridas = [];
  let zapatas = deCubierta?.zapatas ?? aisladas;
  if (tipo === "zapatas" && !deCubierta) {
    const combinar = (zs, cs) => combinarTraslapadas(zs, cs, {luz: uniformes ? ZU.luzMinima : 0});
    const r = o.zapataCorrida === false ? {corridas: [], sinTramos: [], restantes: combinar(aisladas, columnas)}
      : zapatasCorridas(columnas, aisladas, cargas.qadm, {barra: o.acero?.barra ?? null, combinar,
        marco: (n) => { const q = huellas[n] ?? huella; return q?.length >= 3 ? {x0: Math.min(...q.map((p) => p.x)), y0: Math.min(...q.map((p) => p.y)), x1: Math.max(...q.map((p) => p.x)), y1: Math.max(...q.map((p) => p.y))} : null; }});
    corridas = r.corridas; zapatas = r.restantes;
    if (r.sinTramos.length) avisos.push(`Placa(s) ${[...new Set(r.sinTramos)].join(", ")} sin tramos rectos (inclinadas o de contorno irregular): quedaron con zapata aislada; revísalas.`);
    if (corridas.length) {
      const absorbidas = corridas.reduce((s, z) => s + z.absorbidas.length, 0);
      avisos.push(`Zapata corrida bajo ${corridas.map((z) => z.placas.map((c) => c.tipo).join("+")).join(", ")}: ancho por la carga de la placa repartida en su largo y qadm (E.060 15.2), volado igual a los lados y en los extremos, mínimo ${voladoMinimoCorrida(o.acero?.barra ?? '5/8"').toFixed(2)} m para el gancho del acero transversal (E.060 15.6.3 y 12.5.2)${absorbidas ? `; ${absorbidas} zapata(s) vecina(s) que la tocaban quedaron dentro de ella` : ""}.`);
      const sinArea = corridas.filter((z) => !z.cumpleArea);
      if (sinArea.length) avisos.push(`Zapata corrida de ${sinArea.map((z) => z.placas.map((c) => c.tipo).join("+")).join(", ")}: ni con 4 m de volado alcanza el área; conviene platea.`);
      const lindero = corridas.filter((z) => z.excentrica);
      if (lindero.length) avisos.push(`Zapata corrida de ${lindero.map((z) => z.placas.map((c) => c.tipo).join("+")).join(", ")} en el borde del edificio: no sale del lindero y crece hacia adentro (excéntrica); el momento por excentricidad lo toman la placa y las vigas de cimentación: verifícalo en Calcular zapatas.`);
    }
  }
  if (tipo === "zapatas" && !deCubierta) {
    const combinadas = zapatas.filter((z) => z.combinada);
    if (combinadas.length) avisos.push(`${combinadas.length} zapata(s) combinada(s): las aisladas se traslapaban o quedaban a menos de ${ZU.luzMinima.toFixed(2)} m.`);
    const ocupa = (zapatas.reduce((s, z) => s + z.B * z.L, 0) + corridas.reduce((s, z) => s + z.area, 0)) / (areaHuella || 1);
    // Más de la mitad de la planta: conviene platea (mismo criterio del despacho que el modo automático).
    const sinArea = corridas.filter((z) => !z.cumpleArea);
    if (siCaben && (ocupa > 0.5 || sinArea.length)) {
      const motivo = ocupa > 0.5 ? `Las zapatas ocuparían el ${Math.round(100 * ocupa)} % de la planta` : `La zapata corrida de ${sinArea.map((z) => z.placas.map((c) => c.tipo).join("+")).join(", ")} no alcanza el área que necesita`;
      const p = planoCimentacion({lectura, items, caja, k, titulo}, {...opciones, tipo: "platea"});
      p.avisos.unshift(`${motivo}: usé platea${o.qadmDelEms ? "" : ` (con qadm = ${(cargas.qadm / 10).toFixed(2)} kg/cm² ASUMIDO: confírmalo con el EMS)`}. Pide "con zapatas" si las prefieres.`);
      return p;
    }
    if (ocupa > 0.5) avisos.push(`Las zapatas ocupan el ${Math.round(100 * ocupa)} % de la planta: conviene una platea${o.qadmDelEms ? "" : ", o confirma el qadm del EMS (con 1.50 kg/cm² asumido salen grandes)"}. Pide "con platea" para cambiarla.`);
  }

  // Acero de la cimentación que pidió el ingeniero (corregir_estructura → aceroCimentacion): {barra, sep?}.
  let malla = mallaPedida(o.acero), pequena = null;
  if (tipo === "platea" && malla.pedido) {
    avisos.push(`Acero de la platea: Ø${malla.barra} @${malla.sep.toFixed(2)}${malla.equivalente ? ' (al menos la misma área por metro que el Ø3/4" @0.15 del despacho)' : ""}.`);
    if (malla.falta) avisos.push(`Con Ø${malla.barra} ni a 0.10 m se llega al área de la malla del despacho: ${malla.falta.puesto.toFixed(1)} de ${malla.falta.base.toFixed(1)} cm²/m por cara. Revisa la verificación de la platea.`);
  }
  // Platea: verificación con las cargas de sus columnas. Si el ingeniero no fijó Hz, se sube hasta cumplir.
  let platea = null;
  if (tipo === "platea") {
    const verificarBloque = (n, hz, m = malla) => {
      const xs = huellas[n].map((q) => q.x), ys = huellas[n].map((q) => q.y);
      const caja = {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), area: areaPoligono(huellas[n])};
      const cols = aisladas.map((z, i) => ({...cajaDeCalculo(columnas[i]), bloque: columnas[i].bloque ?? 0, x: columnas[i].x, y: columnas[i].y, pd: z.pd, pl: z.pl, ps: z.ps ?? 0})).filter((c) => huellas.length < 2 || c.bloque === n);
      return verificarPlatea({columnas: cols, huella: caja, h: hz, qadm: cargas.qadm, malla: {barra: m.barra, sep: m.sep}, df: o.dfPlatea, fc: CRITERIOS.concreto.cimentacion});
    };
    // Cada bloque tiene que cumplir con el mismo peralte; se informa el más exigido.
    const mayor = (a, b) => ((b?.As ?? 0) > (a?.As ?? 0) ? b : a);
    const verificar = (hz, m = malla) => {
      const rs = huellas.map((_, n) => verificarBloque(n, hz, m));
      return rs.length < 2 ? rs[0] : {...(rs.find((r) => !r.cumple) ?? rs[0]), cumple: rs.every((r) => r.cumple), x: rs.map((r) => r.x).reduce(mayor), y: rs.map((r) => r.y).reduce(mayor), avisos: rs.flatMap((r, n) => r.avisos.map((a) => `bloque ${n + 1}: ${a}`))};
    };
    // Un nivel y poca área: espesor y malla calculados, no los del edificio del despacho.
    pequena = o.hzFijo || malla.pedido ? null : plateaObraPequena({pisos: cargas.pisos, area: areaHuella, verificar});
    if (pequena) {
      o.espesorPlatea = pequena.h; malla = {...malla, ...pequena.malla};
      avisos.push(`Platea de obra pequeña: Hz = ${pequena.h.toFixed(2)} m, manda ${pequena.manda.espesor}; malla Ø${malla.barra} @${malla.sep.toFixed(2)} por cara, manda ${pequena.manda.malla}. Calculado; confírmalo.`);
    }
    platea = verificar(o.espesorPlatea);
    if (!platea.cumple && !o.hzFijo) {
      const desde = o.espesorPlatea;
      // Lo que sí depende del peralte: punzonamiento, cortante y flexión (no la presión del suelo).
      const porResistencia = (r) => r.avisos.filter((a) => !/presión neta/.test(a)).length;
      let mejor = {hz: desde, r: platea};
      for (let hz = Math.round((desde + 0.05) * 100) / 100; hz <= 1.2 + 1e-9 && !platea.cumple; hz = Math.round((hz + 0.05) * 100) / 100) {
        const prueba = verificar(hz);
        if (!prueba.cumple) {
          if (porResistencia(prueba) < porResistencia(mejor.r)) mejor = {hz, r: prueba};
          continue;
        }
        platea = prueba; o.espesorPlatea = hz;
        avisos.push(`Subí Hz de la platea de ${desde.toFixed(2)} a ${hz.toFixed(2)} m para que cumpla flexión, cortante y punzonamiento: confírmalo.`);
      }
      // Ninguno cumple todo (la presión del suelo no baja con más peralte): queda el menor
      // con menos fallas de resistencia, y lo que falta se dice en el aviso de abajo.
      if (!platea.cumple && mejor.hz !== desde) {
        platea = mejor.r; o.espesorPlatea = mejor.hz;
        avisos.push(`Subí Hz de la platea de ${desde.toFixed(2)} a ${mejor.hz.toFixed(2)} m: es el menor con menos fallas de resistencia; ninguno hasta 1.20 m cumple todo.`);
      }
    }
    if (!platea.cumple) avisos.push(`La platea NO cumple con Hz = ${o.espesorPlatea.toFixed(2)} m: ${platea.avisos.join("; ")}.`);
    // Separación pedida por el ingeniero: máximo de E.060 9.7.3 (3h y 400 mm) y mínimo constructivo
    // del despacho (0.10 m, el mismo de armadoPorMetro en el diseño de zapatas).
    if (malla.pedido) {
      const tope = Math.min(3 * o.espesorPlatea, 0.4);
      if (malla.sep > tope + 1e-9) avisos.push(`Ø${malla.barra} @${malla.sep.toFixed(2)}: la separación pasa ${tope.toFixed(2)} m, el máximo de E.060 9.7.3 (tres veces el espesor y 400 mm). Corrígela.`);
      if (malla.sep < 0.1 - 1e-9) avisos.push(`Ø${malla.barra} @${malla.sep.toFixed(2)}: separación menor que la mínima constructiva del despacho (0.10 m): difícil de vaciar y vibrar. Usa una barra mayor.`);
    }
  }

  // Límites de cada tramo: la zapata (si hay) o la columna.
  const limites = new Map();
  if (tipo === "zapatas") for (const z of zapatas) for (const c of z.columnas) limites.set(c, [{x: z.x0, y: z.y0}, {x: z.x1, y: z.y0}, {x: z.x1, y: z.y1}, {x: z.x0, y: z.y1}]);
  // Zapata corrida: hasta donde llegan sus rectángulos en la franja de la columna (en x o en y), por donde
  // sale la viga; los de un brazo que no está en esa franja no la cortan.
  for (const z of corridas) for (const c of z.columnas) {
    const k = cajaColumna(c), propios = z.rects.filter((q) => (q.y0 < k.y1 && k.y0 < q.y1) || (q.x0 < k.x1 && k.x0 < q.x1));
    limites.set(c, (propios.length ? propios : z.rects).flatMap((q) => [{x: q.x0, y: q.y0}, {x: q.x1, y: q.y0}, {x: q.x1, y: q.y1}, {x: q.x0, y: q.y1}]));
  }
  // Entre las zapatas de una cubierta de gran luz no va viga de cimentación si el tramo libre pasa la luz
  // mínima de esa regla: el despacho la pone en 7.48 y 8.01 m (VINCHOS 12 y 13) y no en 18.9 m (VINCHOS 7).
  const tramos = tramosEntreColumnas(columnas, limites).filter((t) => !deCubierta || t.largo < CRITERIOS.zapataCubierta.luzMinima);
  const muros = segmentosMuro(items, caja, k);
  // Los muros son tabiques del pórtico: cada piso los cuelga de sus vigas; el cimiento no suma pisos.
  const qLinea = (o.pisosMuro ?? cargas.pisos) * ((cargas.cargaMuerta + cargas.cargaViva) * o.anchoTributario + o.pesoMuro * cargas.alturaPiso);
  const anchoCimiento = Math.max(0.4, Math.ceil(((1.1 * qLinea) / cargas.qadm) / 0.05) * 0.05);
  for (const t of tramos) {
    const muro = coberturaMuro(t, muros);
    // Momento por la excentricidad de la zapata en cada extremo (Pu·e): lo toma una viga de cimentación,
    // nunca un cimiento corrido de concreto ciclópeo.
    const enExtremo = (col, sentido) => {
      const z = tipo === "zapatas" ? zapatas.find((q) => q.columnas.includes(col)) : null;
      if (!z || z.combinada) return {M: 0, Pu: 0};
      const c = cajaColumna(col), e = (((z.x0 + z.x1) / 2 - (c.x0 + c.x1) / 2) * t.d.x + ((z.y0 + z.y1) / 2 - (c.y0 + c.y1) / 2) * t.d.y) * sentido;
      const Pu = Math.max(1.4 * z.pd + 1.7 * z.pl, 1.25 * (z.pd + z.pl) + (z.ps ?? 0));
      return {M: e > 0.03 ? Pu * e : 0, Pu, z};
    };
    t.extremos = [enExtremo(t.desde, 1), enExtremo(t.hasta, -1)];
    t.elemento = tipo === "zapatas" && muro.fraccion >= 0.5 && !t.extremos.some((x) => x.M > 0) ? "cimiento" : "viga";
    t.conMuro = muro.fraccion >= 0.5;
    if (t.elemento === "cimiento") {
      // Eje del muro: pasa por el centro del tramo desplazado y sigue la dirección del muro.
      const s = Math.max(-0.3, Math.min(0.3, muro.desplazamiento));
      const centro = {x: (t.a.x + t.b.x) / 2 - t.d.y * s, y: (t.a.y + t.b.y) / 2 + t.d.x * s};
      const w = muro.direccion;
      const proyectar = (p) => { const q = dot(sub(p, centro), w); return {x: centro.x + w.x * q, y: centro.y + w.y * q}; };
      t.a = proyectar(t.a); t.b = proyectar(t.b); t.d = w;
    }
  }
  const cimientos = tramos.filter((t) => t.elemento === "cimiento");
  const vigas = tramos.filter((t) => t.elemento === "viga");
  // Viga de cimentación bajo el muro que corre sobre ella, no en el eje: con el muro corrido al
  // borde de la columna (perímetro de VINCHOS 12 y 13) el ingeniero la dibuja entre las caras del
  // muro. Se usan los muros leídos por su geometría (los de segmentosMuro dependen del nombre de la
  // capa): paralelos, a ≤ 0.35 m del tramo y cubriendo al menos la mitad de su largo.
  if (tipo !== "platea" && vigas.length) {
    const {tramos: murosTramo} = murosDelEdificio({columnas, items, k});
    for (const t of vigas) {
      const n = {x: -t.d.y, y: t.d.x};
      const bajo = murosTramo.filter((m) => Math.abs(dot(m.d, t.d)) > 0.99 && Math.abs(dot(sub(m.a, t.a), n)) <= 0.35).map((m) => {
        const s0 = dot(sub(m.a, t.a), t.d), s1 = dot(sub(m.b, t.a), t.d);
        return {solape: Math.max(0, Math.min(t.largo, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1))), off: dot(sub(m.a, t.a), n)};
      }).filter((x) => x.solape > 0);
      const total = bajo.reduce((s, x) => s + x.solape, 0);
      if (total < 0.5 * t.largo) continue;
      const off = bajo.reduce((s, x) => s + x.off * x.solape, 0) / total;
      t.a = {x: t.a.x + n.x * off, y: t.a.y + n.y * off};
      t.b = {x: t.b.x + n.x * off, y: t.b.y + n.y * off};
    }
  }
  if (!muros.length) avisos.push("No encontré capas de muros (MURO, TABIQUE): entre columnas puse vigas de cimentación.");

  // ---- Contenido del plano (coordenadas de la planta, en metros) ----
  const base = primitivasBase(lectura.ejes, columnas, {extra: bordesDeParasoles(o.parasoles)});
  const {h} = base;
  const prim = dibujarParasoles(o.parasoles);
  let candidatosDibujo = [];
  // Muros del primer nivel sobre la cimentación y columnetas con aspa, como el ingeniero los dibuja
  // en su planta de cimentación (o.muros === false los quita).
  if (o.muros !== false) {
    // Candidatos con sus rasgos: decide el modelo aprendido (o.decidirMuro) o la regla de siempre.
    const candidatos = candidatosMuro({lectura, items, k, tipo, niveles: o.pisosMuro ?? o.pisos ?? 1});
    if (globalThis.__capturaMurosCimentacion) globalThis.__capturaMurosCimentacion.push({lectura, tipo, candidatos: candidatos.map(({a, b, rasgos, regla}) => ({a, b, rasgos, regla}))});
    const clave = (a, b) => `${a.x},${a.y},${b.x},${b.y}`;
    const decision = new Map(candidatos.map((c) => [clave(c.a, c.b), o.todosLosMuros === true || (o.decidirMuro ? o.decidirMuro(c.rasgos, c.regla) : c.regla)]));
    // Tramos repetidos (mismas coordenadas en dos geometrías): cada aparición con su propio número,
    // en el orden en que se generaron los candidatos (el mismo del dibujo).
    const indice = new Map();
    candidatos.forEach((c, i) => { const k = clave(c.a, c.b); (indice.get(k) ?? indice.set(k, []).get(k)).push(i); });
    const usados = new Map();
    const siguiente = (a, b) => { const k = clave(a, b), lista = indice.get(k); if (!lista) return null; const n = usados.get(k) ?? 0; usados.set(k, n + 1); return lista[Math.min(n, lista.length - 1)]; };
    candidatosDibujo = candidatos.map((c, i) => ({i, a: c.a, b: c.b, rasgos: c.rasgos, regla: c.regla, dibujado: decision.get(clave(c.a, c.b))}));
    const {geometria: leida, tramos: murosLeidos, huella: borde} = murosDelEdificio({columnas, items, k}), geometria = geometriaDeMuros(leida, murosLeidos);
    // Solo los muros que llevan cimiento: los del perímetro y los que van sobre un eje estructural.
    // Los tabiques interiores fuera de los ejes (cubículos de SS.HH., divisiones) se apoyan en el
    // falso piso: el ingeniero no los dibuja en la cimentación (módulos 12 y 13 de VINCHOS).
    const ejes = (lectura.ejes ?? []).map((e) => { const v = sub(e.q, e.p), l = len(v) || 1; return {p: e.p, u: {x: v.x / l, y: v.y / l}}; });
    const llevaCimiento = muroConCimiento({ejes, borde, muros: murosLeidos});
    // Con platea el muro no lleva cimiento propio (lo recibe la platea): el ingeniero dibuja solo el
    // borde del edificio, sin la cara interior de los muros del perímetro ni los muros sobre los ejes
    // interiores (VINCHOS 1, 2, 4, 5, 6: las dibujadas por el agente quedaban sin contraparte). Con
    // zapatas los muros siguen: el ingeniero dibuja bajo ellos la viga o el cimiento (VINCHOS 12, 13, ilo).
    const enBorde = (a, b) => borde.length >= 3 && distanciaAlBorde({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, borde) < 0.08;
    const dibujar = (a, b) => decision.get(`${a.x},${a.y},${b.x},${b.y}`) ?? (tipo === "platea" && o.todosLosMuros !== true ? enBorde(a, b) : o.todosLosMuros === true || llevaCimiento(a, b));
    for (const g of geometria) {
      const segs = g.pts.slice(1).map((q, i) => [g.pts[i], q]);
      if (g.cerrada && g.pts.length > 2) segs.push([g.pts.at(-1), g.pts[0]]);
      // Cada muro con su marca de pieza ("muro-cim:i"): al corregir la lámina, el agente sabe qué
      // tramo dejó o borró el ingeniero (aprender_correcciones). Sin candidato, como antes.
      const conPieza = segs.some(([a, b]) => indice.has(clave(a, b)));
      // En la planta de cimentación lo que va bajo el muro es el elemento de cimentación: el borde de
      // la platea o la viga/cimiento bajo el muro (así lo dibuja el ingeniero; como "muro" no tenía
      // contraparte en 19 de 23 módulos).
      // Con platea, el borde ya es el contorno de la platea (dibujado abajo): las caras del muro no
      // van (medido: ningún módulo con platea baja y la clase "muro" deja de quedar sin contraparte).
      // Con zapatas siguen (en ILO 3, VINCHOS 7 y el colegio coinciden con lo del ingeniero), y también
      // si el criterio aprendido de un cliente decide muro por muro.
      if (tipo === "platea" && o.murosCaras !== true) continue;
      // Con zapatas, bajo el muro va la viga de cimentación (en ILO del ancho del muro): se dibuja como
      // tal, no como muro (la clase "muro" no tenía contraparte en 16 plantas).
      const capa = o.murosCaras === true ? L.MUROS_E : L.VIGAS_CIM;
      if (!conPieza && segs.every(([a, b]) => dibujar(a, b))) prim.push(pline(capa, g.pts.map(pt), g.cerrada === true));
      else for (const [a, b] of segs) {
        const i = siguiente(a, b);
        if (dibujar(a, b)) prim.push({...line(capa, pt(a), pt(b)), ...(i !== null ? {pieza: `muro-cim:${i}`} : {})});
      }
    }
  }
  // Las columnetas van en la planta de cimiento corrido, no en la de cimentación (el ingeniero las
  // dibuja aquí en 3 de 23 módulos); solo si se pide expresamente.
  for (const c of o.columnetasEnCimentacion === true ? lectura.columnetas ?? [] : []) {
    if (!(c.contorno?.length >= 3)) continue;
    // Con platea, sin los muros interiores tampoco van sus columnetas: solo las del perímetro.
    const cc = c.contorno.reduce((q, p) => ({x: q.x + p.x / c.contorno.length, y: q.y + p.y / c.contorno.length}), {x: 0, y: 0});
    if (tipo === "platea" && o.todosLosMuros !== true && huella.length >= 3 && dentroConvexo(cc, huella) && distanciaAlBorde(cc, huella) > 0.5) continue;
    prim.push(pline(L.COLUMNETAS, c.contorno.map(pt), true));
    const xs = c.contorno.map((q) => q.x), ys = c.contorno.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    prim.push(line(L.COLUMNETAS, pt({x: x0, y: y0}), pt({x: x1, y: y1})), line(L.COLUMNETAS, pt({x: x0, y: y1}), pt({x: x1, y: y0})));
  }
  if (tipo === "platea") {
    for (const q of huellas) prim.push(pline(L.PLATEA, q.map(pt), true));
    // Dos estilos del ingeniero (decisión mallaCimentacion): malla completa (módulos 4, 6, 8) o solo
    // dos bastones de acero, uno a lo largo y otro a lo ancho, con su llamada (módulos 1, 2, 10).
    const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
    const mallaPlatea = [], desdeTextos = prim.length;
    if (o.malla === true) {
      for (const [dir, rep] of [[u, v], [v, u]]) {
        const s = huella.map((p) => dot(p, rep));
        for (let t = Math.min(...s) + CRITERIOS.platea.malla; t < Math.max(...s) - 0.02; t += CRITERIOS.platea.malla) {
          const tramo = recortar({x: rep.x * t, y: rep.y * t}, dir, huella);
          // La malla de la platea es acero de refuerzo (el ingeniero la dibuja en su capa de acero,
          // VINCHOS 4 y 6); la de la losa maciza sigue en la capa de malla.
          if (tramo) mallaPlatea.push(tramo);
        }
      }
    }
    const su = huella.map((p) => dot(p, u)), sv = huella.map((p) => dot(p, v));
    const [bu0, bu1, bv0, bv1] = [Math.min(...su), Math.max(...su), Math.min(...sv), Math.max(...sv)];
    const P = (a, b) => ({x: u.x * a + v.x * b, y: u.y * a + v.y * b});
    const baston = (a0, a1, b, enU) => {
      // Franja de 0.10 m con ganchos en las puntas (como el bastón del expediente).
      const w = 0.05, g = 0.06, Q = (a, bb) => (enU ? P(a, bb) : P(bb, a));
      return pline(L.ACERO_LONG, [Q(a0 + g, b - w - g), Q(a0, b - w), Q(a0, b + w), Q(a1, b + w), Q(a1, b - w), Q(a1 - g, b - w - g)].map(pt));
    };
    const m = 0.12;
    // Medido en los planos del ingeniero (VINCHOS 1, 2, 3, 5, 15): sin malla, la platea no lleva
    // barras dibujadas; el acero va solo en las llamadas SUPERIOR / INFERIOR. Los bastones se
    // dibujan si se piden (o.bastones === true).
    if (o.malla !== true && o.bastones === true) prim.push(baston(bu0 + m, bu1 - m, bv0 + (bv1 - bv0) * 0.75, true));
    if (o.malla !== true && o.bastones === true) prim.push(baston(bv0 + m, bv1 - m, bu0 + (bu1 - bu0) * 0.12, false));
    // Rótulo al centro, en tres renglones: "PLATEA DE CIMENTACIÓN / Hz / Df" (módulos 1, 2 y 10 de
    // VINCHOS; solo el módulo 14 decía "ZAPATA CORRIDA").
    const centro = huella.reduce((acc, p) => ({x: acc.x + p.x / huella.length, y: acc.y + p.y / huella.length}), {x: 0, y: 0});
    const giro = Math.round((Math.atan2(u.y, u.x) * 1800) / Math.PI) / 10;
    // 0.15, como el rótulo del expediente. En una platea chica (caseta) el nombre va en dos renglones y, si aún no cabe,
    // más chico: siempre dentro de la platea.
    const cabe = (t, h) => t.length * h * 0.75 <= bu1 - bu0 - 0.2, nombre = cabe("PLATEA DE CIMENTACIÓN", MEDIDAS.columna) ? ["PLATEA DE CIMENTACIÓN"] : ["PLATEA DE", "CIMENTACIÓN"];
    // En la chica tampoco caben las llamadas con flecha del acero (se montaban sobre estos renglones): va en dos más.
    const chica = Math.min(bu1 - bu0, bv1 - bv0) < PLATEA_CHICA, aceroTxt = `Ø${malla.barra}@${Math.round(malla.sep * 100)}cm`;
    const renglones = [...nombre, `Hz = ${o.espesorPlatea.toFixed(2)} m`, `Df = -${o.dfPlatea.toFixed(2)} m`, ...(chica ? [`SUPERIOR ${aceroTxt}`, `INFERIOR ${aceroTxt}`] : [])];
    const hr = !chica && renglones.every((t) => cabe(t, MEDIDAS.columna)) ? MEDIDAS.columna : MEDIDAS.rotulo;
    const c = lugarDelRotulo({centro, u, v, huella, columnas, ancho: Math.max(...renglones.map((t) => anchoTexto(t, hr))), alto: renglones.length * hr * 1.5});
    renglones.forEach((t, i) => {
      const s = (i - (renglones.length - 1) / 2) * hr * 1.5;
      prim.push(text(L.PLATEA, pt({x: c.x - v.x * s, y: c.y - v.y * s}), t, hr, giro));
    });
    // Llamadas del acero de la platea con su flecha, como el expediente:
    // Ø3/4"@15cm SUPERIOR (malla de arriba) e INFERIOR (malla de abajo).
    const [v0, v1] = [Math.min(...huella.map((p) => dot(p, v))), Math.max(...huella.map((p) => dot(p, v)))];
    const [u0, u1] = [Math.min(...huella.map((p) => dot(p, u))), Math.max(...huella.map((p) => dot(p, u)))];
    const enPlatea = (fu, fv) => ({x: u.x * (u0 + (u1 - u0) * fu) + v.x * (v0 + (v1 - v0) * fv), y: u.y * (u0 + (u1 - u0) * fu) + v.y * (v0 + (v1 - v0) * fv)});
    // Los dos renglones se separan por la letra que se imprime (1.8 mm a 1/75 son 0.135 m), no por la del dibujo.
    const hl = MEDIDAS.rotulo, sl = Math.max(hl, 0.135) * 0.85;
    // Cada llamada, donde el ingeniero la pone; si ahí pisa el rótulo de la platea, una columna o la otra llamada, en el
    // sitio libre más cercano (en una platea angosta «INFERIOR» y su flecha caían sobre «PLATEA DE CIMENTACIÓN»).
    const enUV = (p) => ({a: dot(p, u), b: dot(p, v)}), cajaUV = (ps, m = 0) => { const q = ps.map(enUV); return {a0: Math.min(...q.map((x) => x.a)) - m, a1: Math.max(...q.map((x) => x.a)) + m, b0: Math.min(...q.map((x) => x.b)) - m, b1: Math.max(...q.map((x) => x.b)) + m}; };
    const wr = Math.max(...renglones.map((t) => anchoTexto(t, hr))) * 0.6, q0 = enUV(c), hrT = renglones.length * hr * 0.75 + 0.06;
    const ocupadas = [{a0: q0.a - wr, a1: q0.a + wr, b0: q0.b - hrT, b1: q0.b + hrT}, ...columnas.map((x) => cajaUV(x.contorno, 0.05))];
    const anchoL = anchoTexto(`Ø${malla.barra}@${Math.round(malla.sep * 100)}cm`, Math.max(hl, 0.135)) * 1.15 + 0.2, du = 0.12 * (u1 - u0), dv = 0.08 * (v1 - v0);
    const lugarLlamada = (fu, fv) => {
      const cajas = (x, y) => [{a0: x, a1: x + du, b0: y, b1: y + dv}, {a0: x + du, a1: x + du + 0.15 + anchoL, b0: y + dv - sl * 1.8, b1: y + dv + sl * 1.8}];
      const libre = ([x, y]) => cajas(x, y).every((k) => k.a1 < u1 - 0.05 && k.b1 < v1 - 0.05 && k.b0 > v0 + 0.05 && !ocupadas.some((o) => k.a0 < o.a1 && k.a1 > o.a0 && k.b0 < o.b1 && k.b1 > o.b0));
      const x0 = u0 + (u1 - u0) * fu, y0 = v0 + (v1 - v0) * fv, sitios = [];
      for (let i = 1; i <= 19; i++) for (let j = 1; j <= 19; j++) sitios.push([u0 + ((u1 - u0) * i) / 20, v0 + ((v1 - v0) * j) / 20]);
      sitios.sort((m, n) => Math.hypot(m[0] - x0, m[1] - y0) - Math.hypot(n[0] - x0, n[1] - y0));
      const [x, y] = [[x0, y0], ...sitios].find(libre) ?? [x0, y0];
      ocupadas.push(...cajas(x, y));
      return [(x - u0) / (u1 - u0), (y - v0) / (v1 - v0)];
    };
    for (const [nombre, fu0, fv0] of chica ? [] : [["SUPERIOR", 0.42, 0.8], ["INFERIOR", 0.3, 0.62]]) {
      const [fu, fv] = lugarLlamada(fu0, fv0), punta = enPlatea(fu, fv), codo = enPlatea(fu + 0.12, fv + 0.08);
      const fin = {x: codo.x + u.x * 0.15, y: codo.y + u.y * 0.15};
      prim.push(pline(L.ESTRIBOS, [pt(punta), pt(codo), pt(fin)]));
      // (Los textos de la llamada van en la capa de la platea: en la de estribos salían azul oscuro sobre la malla.)
      // Flecha rellena en la punta.
      const d = sub(codo, punta), ld = len(d) || 1, a = {x: d.x / ld, y: d.y / ld}, nn = {x: -a.y, y: a.x};
      prim.push(hatch(L.ESTRIBOS, [pt(punta), pt({x: punta.x + a.x * 0.08 + nn.x * 0.02, y: punta.y + a.y * 0.08 + nn.y * 0.02}), pt({x: punta.x + a.x * 0.08 - nn.x * 0.02, y: punta.y + a.y * 0.08 - nn.y * 0.02})], {solido: true}));
      prim.push(text(L.PLATEA, pt({x: fin.x + u.x * 0.04 + v.x * sl, y: fin.y + u.y * 0.04 + v.y * sl}), `Ø${malla.barra}@${Math.round(malla.sep * 100)}cm`, hl, giro, "izq"));
      prim.push(text(L.PLATEA, pt({x: fin.x + u.x * 0.04 - v.x * sl, y: fin.y + u.y * 0.04 - v.y * sl}), nombre, hl * 0.8, giro, "izq"));
    }
    // La malla se interrumpe en las columnas y detrás de los rótulos (tipo de columna, «PLATEA DE
    // CIMENTACIÓN», llamadas del acero): tapados por la retícula no se leían en la lámina.
    if (mallaPlatea.length) {
      const zonas = [...columnas.map((c) => c.contorno),
        ...cajasDeTextos(Math.abs(giro) < 0.5 ? [...base.primitivas, ...prim.slice(desdeTextos)] : []).map((c) => {
          // El hueco, a la letra que se imprime (sl): con la del dibujo la malla cruzaba «SUPERIOR» e «INFERIOR».
          const f = Math.max(1, 0.135 / c.h), m = c.h * f * 0.35, dx = ((c.x1 - c.x0) * (f - 1)), dy = ((c.y1 - c.y0) * (f - 1)) / 2;
          return [{x: c.x0 - m, y: c.y0 - dy - m}, {x: c.x1 + dx + m, y: c.y0 - dy - m}, {x: c.x1 + dx + m, y: c.y1 + dy + m}, {x: c.x0 - m, y: c.y1 + dy + m}];
        })];
      for (const [a, b] of mallaPlatea) for (const [p, q] of tramosFuera(a, b, zonas)) prim.push(line(L.ACERO_LONG, pt(p), pt(q)));
    }
  } else {
    zapatas.forEach((z) => { z.medida = `${z.B.toFixed(2)}x${z.L.toFixed(2)}`; });
  }
  // Diseño de cada zapata; las de la misma medida comparten tipo si llevan el mismo acero.
  const disenarTodas = (hz) => zapatas.map((z) => disenarZapata(z, z.columnas.map(cajaDeCalculo), {h: hz, fc: CRITERIOS.concreto.cimentacion, barra: o.acero?.barra ?? null}));
  if (tipo === "zapatas") {
    let disenos = disenarTodas(o.peralteZapata);
    // Si el ingeniero no fijó Hz, cada zapata que no cumple sube SU peralte hasta cumplir (hasta 1.20 m); las
    // demás se quedan con el de partida. Observación del ingeniero del cliente (09/12): «las zapatas no
    // siempre son máximas» — en sus planos cada zapata lleva su H (0.40, 0.45, 0.50, 1.05 m en edificio9),
    // no todas el peralte de la más cargada.
    if (!o.hzFijo && disenos.some((d) => !d.cumple)) {
      const desde = o.peralteZapata, subidas = [];
      zapatas.forEach((z, i) => {
        if (disenos[i].cumple) return;
        for (let hz = Math.round((desde + 0.05) * 100) / 100; hz <= 1.2 + 1e-9; hz = Math.round((hz + 0.05) * 100) / 100) {
          const d = disenarZapata(z, z.columnas.map(cajaDeCalculo), {h: hz, fc: CRITERIOS.concreto.cimentacion, barra: o.acero?.barra ?? null});
          if (!d.cumple) continue;
          disenos[i] = d; z.hz = hz; subidas.push(z);
          break;
        }
      });
      if (subidas.length) {
        const por = [...new Set(subidas.map((z) => z.hz))].sort((a, b) => a - b).map((hz) => `${subidas.filter((z) => z.hz === hz).length} a ${hz.toFixed(2)} m`).join(", ");
        avisos.push(`Subí Hz solo en las zapatas que lo necesitan para cumplir flexión, cortante y punzonamiento (${por}); las demás quedan con ${desde.toFixed(2)} m: confírmalo.`);
      }
    }
    zapatas.forEach((z, i) => { z.diseno = disenos[i]; z.hz ??= o.peralteZapata; });
    // Zapatas corridas: por metro lineal como zapata de muro (diseno/zapataCorrida.js); la zona de una
    // zapata absorbida, como aislada con su columna, y una sola malla (la más pesada) para toda la corrida.
    const fcC = CRITERIOS.concreto.cimentacion, barraC = o.acero?.barra ?? null;
    const disenarCorridas = (hz) => corridas.map((z) => {
      const propio = disenarZapataCorrida(z, {h: hz, fc: fcC, barra: barraC});
      const anexos = z.absorbidas.map((a) => ({a, d: disenarZapata(a, a.columnas.map(cajaDeCalculo), {h: hz, fc: fcC, barra: barraC})}));
      const nombres = (a) => a.columnas.map((c) => c.tipo).join("+");
      const avisosC = [...propio.avisos, ...anexos.flatMap(({a, d}) => d.avisos.map((t) => `zona de ${nombres(a)}: ${t}`))];
      const inferiores = anexos.flatMap(({d}) => [d.x.inferior, d.y.inferior]);
      const superior = mallaMasPesada(...anexos.flatMap(({d}) => [d.x.superior, d.y.superior]));
      return {...propio, avisos: avisosC, cumple: !avisosC.length, otraBarra: propio.otraBarra || anexos.some(({d}) => d.otraBarra),
        corte: Math.max(propio.corte, ...anexos.map(({d}) => d.corte)), punzonamiento: Math.max(0, ...anexos.map(({d}) => d.punzonamiento)),
        x: {...propio.x, inferior: mallaMasPesada(propio.x.inferior, ...inferiores), superior},
        y: {...propio.y, inferior: mallaMasPesada(propio.y.inferior, ...inferiores), superior: null}};
    });
    o.peralteCorrida = o.peralteZapata;
    let disenosC = disenarCorridas(o.peralteCorrida);
    if (!o.hzFijo && disenosC.some((d) => !d.cumple)) {
      const desde = o.peralteCorrida;
      for (let hz = Math.round((desde + 0.05) * 100) / 100; hz <= 1.2 + 1e-9; hz = Math.round((hz + 0.05) * 100) / 100) {
        const prueba = disenarCorridas(hz);
        if (!prueba.every((d) => d.cumple)) continue;
        o.peralteCorrida = hz; disenosC = prueba;
        avisos.push(`Subí Hz de la zapata corrida de ${desde.toFixed(2)} a ${hz.toFixed(2)} m para que cumpla flexión y cortante: confírmalo.`);
        break;
      }
    }
    corridas.forEach((z, i) => { z.diseno = disenosC[i]; z.hz = o.peralteCorrida; });
    if (o.acero?.barra) {
      const otras = disenos.filter((d) => d.otraBarra).length;
      avisos.push(`Acero de las zapatas con Ø${o.acero.barra}${otras ? `, salvo ${otras} zapata(s) donde a 0.10 m no alcanza el área y fue una barra mayor` : ""} (separación por diseño de cada zapata${o.acero.sep ? `; no usé la @${Number(o.acero.sep).toFixed(2)} pedida porque cada zapata necesita la suya` : ""}).`);
    }
  }
  const aceroDe = (a) => (a ? `Ø${a.barra} @${a.sep.toFixed(2)}` : "—");
  const armado = (z) => ({x: aceroDe(z.diseno.x.inferior), y: aceroDe(z.diseno.y.inferior), superior: z.diseno.x.superior || z.diseno.y.superior ? [z.diseno.x.superior && `${aceroDe(z.diseno.x.superior)} en x`, z.diseno.y.superior && `${aceroDe(z.diseno.y.superior)} en y`].filter(Boolean).join(" · ") : null});
  const tiposZapata = tipo === "zapatas" ? tiposPor(zapatas, (z) => `${z.medida}|${(z.hz ?? o.peralteZapata).toFixed(2)}|${Object.values(armado(z)).join("|")}`, "Z").map((t) => {
    const z = zapatas.find((q) => q.tipo === t.tipo);
    return {...t, medida: z.medida, B: z.B, L: z.L, h: z.hz ?? o.peralteZapata, combinada: Boolean(z.combinada),
      // Todas sus columnas, medidas desde el centro de la zapata, para el detalle.
      ...(z.combinada ? {apoyos: z.columnas.map((c) => { const q = cajaColumna(c), x = (z.x0 + z.x1) / 2, y = (z.y0 + z.y1) / 2; return {x0: q.x0 - x, x1: q.x1 - x, y0: q.y0 - y, y1: q.y1 - y}; })} : {}), ...armado(z)};
  }) : [];
  // Corridas: su propio tipo (ZC1, ZC2…); B = ancho, L = largo equivalente (área / ancho).
  corridas.forEach((z) => { z.medida = `${z.B.toFixed(2)}x${z.L.toFixed(2)}`; });
  const P_ZC = CRITERIOS.zapataCorrida;
  const tiposCorrida = tiposPor(corridas, (z) => `${z.medida}|${Object.values(armado(z)).join("|")}`, P_ZC.prefijo).map((t) => {
    const z = corridas.find((q) => q.tipo === t.tipo);
    return {...t, medida: z.medida, B: z.B, L: z.L, h: o.peralteCorrida, corrida: true, placas: z.placas.map((c) => c.tipo), espesorPlaca: z.espesor, volado: z.volado, ...armado(z)};
  });
  tiposZapata.push(...tiposCorrida);
  const noCumplen = tipo === "zapatas" ? [...new Set([...zapatas, ...corridas].filter((z) => !z.diseno.cumple).map((z) => `${z.tipo}: ${z.diseno.avisos.join(", ")}`))] : [];
  if (noCumplen.length) avisos.push(`Zapatas que NO cumplen con h = ${o.peralteZapata.toFixed(2)} m${corridas.length && o.peralteCorrida !== o.peralteZapata ? ` (corridas ${o.peralteCorrida.toFixed(2)} m)` : ""} → ${noCumplen.slice(0, 5).join("; ")}${noCumplen.length > 5 ? `; y ${noCumplen.length - 5} tipo(s) más` : ""}. Corrige Hz o la zapata antes de usarla.`);
  if (tipo === "zapatas") {
    const nombres = new Map(), franjasDe = new Map();
    for (const z of zapatas) {
      prim.push(pline(L.ZAPATAS, [{x: z.x0, y: z.y0}, {x: z.x1, y: z.y0}, {x: z.x1, y: z.y1}, {x: z.x0, y: z.y1}].map(pt), true));
      // Franja de cada viga de cimentación que sale de sus columnas (la viga llega hasta el borde de la zapata).
      const franjas = tramos.filter((t) => z.columnas.includes(t.desde) || z.columnas.includes(t.hasta)).map((t) => { const e = o.vigaB / 2 + 0.02; return {x0: Math.min(t.a.x, t.b.x) - e, x1: Math.max(t.a.x, t.b.x) + e, y0: Math.min(t.a.y, t.b.y) - e, y1: Math.max(t.a.y, t.b.y) + e}; });
      const sitio = lugarDeZapata(z, columnas, h, franjas);
      nombres.set(z, sitio); franjasDe.set(z, franjas);
      prim.push(text(L.ZAPATAS, pt(sitio), z.tipo, h * 0.55));
    }
    // Acero de cada tipo, una vez, lejos de columnas y su código, vigas, sobrecimientos, otras zapatas y los nombres.
    const enX = (z) => [
      ...columnas.flatMap((c) => { const q = cajaColumna(c); return [{x0: q.x0 - 0.05, x1: q.x1 + 0.05, y0: q.y0 - 0.05, y1: q.y1 + 0.05}, {x0: q.x0 - 0.05, y0: q.y1 - 0.05, x1: q.x0 + 0.65, y1: q.y1 + 0.35}]; }),
      ...[...franjasDe.values()].flat(), ...cimientos.map((t) => ({x0: Math.min(t.a.x, t.b.x) - anchoCimiento / 2, x1: Math.max(t.a.x, t.b.x) + anchoCimiento / 2, y0: Math.min(t.a.y, t.b.y) - anchoCimiento / 2, y1: Math.max(t.a.y, t.b.y) + anchoCimiento / 2})),
      ...[...nombres].map(([q, s]) => { const w = anchoTexto(q.tipo, h * 0.55) * 0.6 + 0.05; return {x0: s.x - w, x1: s.x + w, y0: s.y - h * 0.4, y1: s.y + h * 0.4}; }),
      ...zapatas.filter((q) => q !== z), ...corridas.flatMap((q) => q.tramos ?? []).filter((q) => Number.isFinite(q.x0)),
    ];
    // Un solo texto por tipo: suelto, un renglón podía correrse sin el otro y quedar fuera de su zapata.
    const acero = rotulosAceroZapata(zapatas, tiposZapata.filter((t) => !t.corrida), {alto: Math.max(h * 0.3, 0.0885), estorbos: enX});
    for (const tipoZ of new Set(acero.map((r) => r.tipo))) {
      const g = acero.filter((r) => r.tipo === tipoZ);
      prim.push(text(L.ZAPATAS, pt({x: g[0].x, y: g.reduce((m, r) => m + r.y, 0) / g.length}), g.map((r) => r.texto).join("\\P"), g[0].alto));
    }
    for (const z of corridas) prim.push(...dibujoCorrida(z, h, columnas));
  }
  // Con platea, el cimiento corrido va en su propio plano (el ingeniero no lo repite aquí).
  if (tipo !== "platea") for (const t of cimientos) prim.push(banda(L.CIMIENTO, t.a, t.b, anchoCimiento));
  // Con platea no hay vigas de cimentación (la platea las reemplaza), como en el expediente.
  if (tipo === "platea") vigas.length = 0;
  // Diseño de las vigas de cimentación: una sección para todas; si no alcanza, se agranda y se avisa.
  if (tipo === "zapatas" && vigas.length) {
    const entre = (t) => Math.hypot(t.hasta.nodo.x - t.desde.nodo.x, t.hasta.nodo.y - t.desde.nodo.y);
    const todas = (b, hv) => vigas.map((t) => disenarVigaCimentacion({b, h: hv, libre: t.largo, entreColumnas: entre(t), M0: t.extremos[0].M, M1: t.extremos[1].M, Pu: Math.max(t.extremos[0].Pu, t.extremos[1].Pu),
      wu: 1.4 * (2.4 * b * hv + (t.conMuro ? o.pesoMuro * cargas.alturaPiso : 0)), fc: CRITERIOS.concreto.cimentacion}));
    const desde = `${o.vigaB.toFixed(2)}x${o.vigaH.toFixed(2)}`;
    let disenos = todas(o.vigaB, o.vigaH);
    for (let i = 0; i < 24 && !vcFija && disenos.some((x) => !x.cumple); i++) {
      if (Math.max(...disenos.map((x) => x.minima)) > o.vigaB + 1e-6 || o.vigaH >= 3 * o.vigaB - 1e-6) o.vigaB = Math.round((o.vigaB + 0.05) * 100) / 100; else o.vigaH = Math.round((o.vigaH + 0.05) * 100) / 100;
      if (o.vigaB > 0.5 || o.vigaH > 1.2) break;
      disenos = todas(o.vigaB, o.vigaH);
    }
    vigas.forEach((t, i) => { t.armado = disenos[i]; });
    if (desde !== `${o.vigaB.toFixed(2)}x${o.vigaH.toFixed(2)}`) avisos.push(`Vigas de cimentación de ${desde} a ${o.vigaB.toFixed(2)}x${o.vigaH.toFixed(2)} m para tomar la excentricidad de las zapatas: confírmalo.`);
    const mal = vigas.filter((t) => !t.armado.cumple);
    if (mal.length) avisos.push(`${mal.length} viga(s) de cimentación NO cumplen (ejes ${[...new Set(mal.map((t) => t.eje))].join(", ")}): ${mal[0].armado.avisos.join(", ")}.`);
  }
  // Zapata excéntrica sin viga que tome su momento en esa dirección.
  const sinViga = tipo !== "zapatas" ? [] : zapatas.filter((z) => z.excentrica && !z.combinada && ["x", "y"].some((k) => {
    const c = cajaColumna(z.columnas[0]), e = Math.abs((z[`${k}0`] + z[`${k}1`]) / 2 - (c[`${k}0`] + c[`${k}1`]) / 2);
    return e > 0.1 && !vigas.some((t) => Math.abs(t.d[k]) > 0.7 && t.extremos.some((x) => x.z === z && x.M > 0));
  }));
  if (sinViga.length) avisos.push(`Zapatas excéntricas sin viga de cimentación que tome su momento: ${[...new Set(sinViga.map((z) => z.tipo))].join(", ")}. Agrega la viga o céntralas.`);
  for (const z of sinViga) { z.diseno.cumple = false; z.diseno.avisos.push("excéntrica sin viga de cimentación"); }
  const VCmax = vigas.filter((t) => t.armado?.sup && t.armado?.inf).sort((p, q) => q.armado.sup.As + q.armado.inf.As - p.armado.sup.As - p.armado.inf.As)[0]?.armado ?? null;
  if (VCmax) for (const t of vigas) if (t.armado?.cumple) Object.assign(t.armado, {sup: VCmax.sup, inf: VCmax.inf, distribucion: vigas.filter((q) => q.armado?.cumple).map((q) => q.armado.distribucion).sort((p, q) => Number(/Rto\.@([\d.]+)/.exec(p)[1]) - Number(/Rto\.@([\d.]+)/.exec(q)[1]))[0]});
  for (const t of vigas) prim.push(banda(L.VIGAS_CIM, t.a, t.b, o.vigaB));
  if (tipo !== "platea") prim.push(...rotularTramos(cimientos, L.CIMIENTO, `CC ${anchoCimiento.toFixed(2)}`, anchoCimiento, h));
  prim.push(...rotularTramos(vigas, L.VIGAS_CIM, `VC ${o.vigaB.toFixed(2)}x${o.vigaH.toFixed(2)}`, o.vigaB, h));

  // Cisterna rotulada en la planta: con zapatas, su losa de fondo (losa maciza de cimentación dentro
  // de su contorno, diseno/cisterna.js); con platea la cisterna apoya en ella, como en VINCHOS 15
  // («LOSA DE CIMENTACION» bajo los muros de la cisterna en su corte).
  const cisternas = o.cisterna === false ? [] : cisternasEnPlanta(items, caja, k, huella);
  if (cisternas.length) {
    for (const c of cisternas) {
      if (!c.contorno) { avisos.push(`La planta rotula «${c.rotulo}» pero no encontré un contorno cerrado que la encierre: no generé su losa de fondo. Dibuja su contorno con una polilínea cerrada o dime sus medidas.`); continue; }
      const dentroC = columnas.filter((col) => dentroPoligono({x: col.x, y: col.y}, c.contorno)).map((col) => col.tipo);
      if (tipo === "platea") { avisos.push(`La cisterna (${areaPoligono(c.contorno).toFixed(2)} m²) apoya en la platea: su fondo es la platea, como en el expediente de referencia; verifica el nivel de fondo con instalaciones sanitarias.`); continue; }
      c.losa = losaFondoCisterna(c.contorno, {columnasDentro: dentroC});
      const L0 = c.losa;
      prim.push(pline(L.PLATEA, c.contorno.map(pt), true));
      // Rótulo en dos renglones al centro, del alto del de la platea si entra; si no, más chico.
      const lineas = [`LOSA DE FONDO DE CISTERNA e = ${L0.espesor.toFixed(2)} m`, `Ø${L0.acero.barra} @${L0.acero.sep.toFixed(2)} (${L0.acero.capas} capas) f'c=${L0.fc}`];
      const anchoC = L0.caja.x1 - L0.caja.x0, altoC = L0.caja.y1 - L0.caja.y0;
      const hr = [MEDIDAS.columna, MEDIDAS.rotulo].find((a) => Math.max(...lineas.map((t) => anchoTexto(t, a))) <= 0.9 * anchoC && 3.2 * a <= altoC);
      const centro = {x: (L0.caja.x0 + L0.caja.x1) / 2, y: (L0.caja.y0 + L0.caja.y1) / 2};
      if (hr) lineas.forEach((t, i) => prim.push(text(L.PLATEA, pt({x: centro.x, y: centro.y + (0.5 - i) * hr * 1.5}), t, hr)));
      else prim.push(text(L.PLATEA, pt(centro), "CISTERNA", Math.min(MEDIDAS.rotulo, altoC / 3)));
      if (!L0.cumple) avisos.push(`Losa de fondo de la cisterna: ${L0.avisos.join("; ")}.`);
      const pisa = [...zapatas.map((z) => [`${z.tipo}`, [z]]), ...corridas.map((z) => [z.tipo, z.rects])].filter(([, rs]) => rs.some((q) => seTocan(q, L0.caja))).map(([t]) => t);
      if (pisa.length) avisos.push(`La cisterna queda bajo ${[...new Set(pisa)].join(", ")}: la zapata no puede apoyar sobre ella; baja su nivel de fondo o muévela.`);
      avisos.push(`Losa de fondo de la cisterna (${L0.area.toFixed(2)} m²): e = ${L0.espesor.toFixed(2)} m, f'c = ${L0.fc} kg/cm², Ø${L0.acero.barra} @${L0.acero.sep.toFixed(2)} en ${L0.acero.capas} capas (criterio del despacho; E.060 Tabla 4.2, 9.7.2 y 9.7.3). Falta la altura de agua y el nivel de fondo (instalaciones sanitarias) para verificar los muros y la excavación.`);
    }
  } else if (o.cisterna !== false && items.some((it) => it.tipo === "texto" && ROTULO_CISTERNA.test(it.texto ?? ""))) {
    avisos.push("El plano rotula CISTERNA fuera de esta planta (sótano, otra vista o un detalle): no generé su losa de fondo. Si va bajo este edificio, lee esa planta o dime su contorno.");
  }

  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const notas = [
    ...(tipo === "platea" ? [`PLATEA e=${o.espesorPlatea.toFixed(2)} m bajo ${columnas.length} columnas`, ...(pequena ? [`Hz: manda ${pequena.manda.espesor}. Malla: manda ${pequena.manda.malla}.`] : [])] : tiposZapata.map((t) => (t.corrida
      ? `${t.tipo}: zapata corrida B=${t.B.toFixed(2)} m bajo ${t.placas.join("+")}, h=${t.h.toFixed(2)} m (${t.cantidad})`
      : `${t.tipo}: ${t.medida} m, h=${t.h.toFixed(2)} m (${t.cantidad})`))),
    ...cisternas.filter((c) => c.losa).map((c) => `Losa de fondo de cisterna e=${c.losa.espesor.toFixed(2)} m, f'c=${c.losa.fc} kg/cm², Ø${c.losa.acero.barra} @${c.losa.acero.sep.toFixed(2)} en ${c.losa.acero.capas} capas`),
    ...(cimientos.length ? [`CC: cimiento corrido ${anchoCimiento.toFixed(2)} m (${plural(cimientos.length, "tramo", "tramos")})`] : []),
    ...(vigas.length ? [`VC: viga de cimentación ${o.vigaB.toFixed(2)}x${o.vigaH.toFixed(2)} m (${plural(vigas.length, "tramo", "tramos")})`] : []),
    `Df = -${(tipo === "platea" ? o.dfPlatea : o.df).toFixed(2)} m · f'c = ${CRITERIOS.concreto.cimentacion} kg/cm²`,
    "Predimensionamiento: verificar con el estudio de suelos (EMS).",
  ];

  return {
    tipo, avisos, zapatas: [...zapatas, ...corridas], corridas, cisternas: cisternas.filter((c) => c.losa).map((c) => c.losa), peralteCorrida: corridas.length ? o.peralteCorrida : null, tiposZapata, vigaCimentacion: VCmax && tipo === "zapatas" ? {b: o.vigaB, h: o.vigaH, sup: VCmax.sup, inf: VCmax.inf, estribo: VCmax.estribo, distribucion: vigas.find((t) => t.armado?.cumple)?.armado.distribucion ?? VCmax.distribucion} : null, huella, anchoCimiento, candidatosMuro: candidatosDibujo,
    // Para el metrado: la platea (huella de las columnas) o las zapatas, y las vigas de cimentación.
    modelo: {huella, area: areaHuella, qadm: cargas.qadm, qadmDelEms: Boolean(o.qadmDelEms), ...(platea ? {platea: {qsismo: platea.qsismo, qu: platea.qu, d: platea.d, puesto: platea.puesto, x: platea.x, y: platea.y, cumple: platea.cumple, avisos: platea.avisos, qneta: platea.qneta, punzonamiento: platea.punzonamiento, acero: {barra: malla.barra, sep: malla.sep}, ...(pequena ? {manda: pequena.manda} : {})}} : {}), zapatas: tipo === "zapatas" ? [...zapatas, ...corridas].map((z) => ({tipo: z.tipo, B: z.B, L: z.L, ejes: z.columnas.map((c) => c.eje), avisos: z.diseno.avisos, acero: {x: z.diseno.x.inferior, y: z.diseno.y.inferior, supX: z.diseno.x.superior, supY: z.diseno.y.superior}, cumple: z.diseno.cumple, calculo: {pd: z.pd ?? 0, pl: z.pl ?? 0, ps: z.ps ?? 0, Pu: z.diseno.Pu, qu: z.diseno.qu, d: z.diseno.d, asMin: z.diseno.asMin, x: {volado: z.diseno.x.volado, mu: z.diseno.x.mu, req: z.diseno.x.req}, y: {volado: z.diseno.y.volado, mu: z.diseno.y.mu, req: z.diseno.y.req}, corte: z.diseno.corte, punzonamiento: z.diseno.punzonamiento}, ...(z.fuente ? {fuente: z.fuente, pd: z.pd, pl: z.pl, ps: z.ps} : {}),
        // Zapata corrida: B = ancho, L = área / ancho (largo equivalente), su Hz y su área real.
        ...(z.corrida ? {corrida: true, area: z.area, hz: z.hz, placas: z.placas.map((c) => c.tipo), largoPlaca: z.largo, volado: z.volado, rects: z.rects} : {hz: z.hz ?? o.peralteZapata})})) : [],
      cisternas: cisternas.filter((c) => c.losa).map((c) => ({area: c.losa.area, espesor: c.losa.espesor, fc: c.losa.fc, acero: c.losa.acero, caja: c.losa.caja, cumple: c.losa.cumple})), vigas: vigas.map((t) => ({eje: t.eje, largo: t.largo, b: o.vigaB, h: o.vigaH, ...(t.armado ? {armado: t.armado} : {})})), pisos: cargas.pisos,
      ...(conReacciones ? {reacciones: {emparejadas: conReacciones.emparejadas, total: lectura.columnas.length, qadm: cargas.qadm, qadmDelEms: Boolean(o.qadmDelEms)}} : {})},
    df: tipo === "platea" ? o.dfPlatea : o.df, peralte: tipo === "platea" ? o.espesorPlatea : o.peralteZapata,
    // Zapatas con Hz distintos: las especificaciones remiten al cuadro en vez de dar un solo Hz.
    // Los Hz que de verdad se dibujaron (cada zapata lleva el suyo).
    peraltes: tipo === "platea" ? [o.espesorPlatea] : [...new Set(tiposZapata.map((t) => Number(t.h.toFixed(2))))].sort((a, b) => a - b),
    hzVariable: tipo === "zapatas" && new Set(zapatas.map((z) => (z.hz ?? o.peralteZapata).toFixed(2))).size > 1,
    cimientos: cimientos.length, vigas: vigas.length, muros: muros.length,
    contenido: {titulo: "PLANO DE CIMENTACIÓN", primitivas: [...base.primitivas, ...prim], marco: base.marco, ejes: base.ejes, h, notas},
  };
}

// Plano de cimiento corrido: cimiento bajo cada tramo de muro sobre los ejes, con su
// rótulo, además de ejes, columnas y cotas.
export function planoCimientoCorrido({lectura, items, caja, k = 1}, opciones = {}) {
  const o = {...CARGAS_POR_DEFECTO, ...CIMENTACION_POR_DEFECTO, ...opciones};
  // Espesor de muro que fijó el ingeniero (corregir_estructura → espesorMuro): manda sobre el leído en los
  // cortes, en el metrado y en el peso del muro (1.8 t/m³ × espesor, el mismo criterio de pesoMuro).
  const espesorFijo = Number(opciones.espesorMuro) > 0 ? Number(opciones.espesorMuro) : null;
  if (espesorFijo && opciones.pesoMuro === undefined) o.pesoMuro = 1.8 * espesorFijo;
  const muros = murosDelEdificio({columnas: lectura.columnas, items, k});
  const qLinea = o.pisos * ((o.cargaMuerta + o.cargaViva) * o.anchoTributario + o.pesoMuro * o.alturaPiso);
  // El expediente usa 0.60 x 0.80 como mínimo constructivo; si la carga pide más, más.
  const ancho = Math.max(CRITERIOS.cimientoCorrido.ancho, Math.ceil(((1.1 * qLinea) / o.qadm) / 0.05) * 0.05);
  // El cimiento sobresale de las columnas de borde: los ejes y sus cotas empiezan pasado ese filo, que rozaba la
  // letra de la cadena de adentro (VINCHOS 7, «4.05»).
  const filoCimiento = muros.tramos.flatMap((t) => { const v = Math.max(ancho, t.espesor + 0.1) / 2; return [t.a, t.b].flatMap((p) => [-v, v].map((d) => ({x: p.x + t.adentro.x * d, y: p.y + t.adentro.y * d}))); });
  const base = primitivasBase(lectura.ejes, lectura.columnas, {achurado: "solido", extra: [...bordesDeParasoles(o.parasoles), ...filoCimiento], muros: muros.tramos}); // columnas rellenas, como el expediente
  const {h} = base;
  const prim = dibujarParasoles(o.parasoles, {cimiento: true});
  const columnas = lectura.columnas;

  // 1-2. Muros de la arquitectura dentro del edificio (el expediente dibuja el cimiento
  //      corrido siguiendo los muros tal como están en la planta) y sus tramos.
  const {geometria, tramos, huella, centroide} = muros;
  // Muros de concreto (contención de un desnivel): anotados en la planta y con espesor que no es de ladrillo.
  if (anotaMuroDeConcreto(items, lectura.ejes, k)) for (const t of tramos) { const e = espesorDeConcreto(t.espesor); if (e && t.largo >= 1) t.concreto = e; }
  const abiertos = murosDelEdificio({columnas, items, k, cerrarPuertas: false}).tramos;
  // Estructura liviana de postes: no lleva zapatas, así que el cimiento corrido que los recibe va entero de poste a poste,
  // también bajo las puertas (planilla firmada de ILO 11: 2 × 25.04 m a lo largo de los puestos).
  const sobrePostes = columnas.length >= 3 && columnas.every((c) => c.desdePoste && Math.min(c.b, c.h) < 0.2);
  if (sobrePostes) tramos.push(...amarresDePostes(columnas, tramos, centroide));
  const continuo = opciones.cimientoContinuo ?? (sobrePostes || cimientoContinuo(o.suelo, o.tipoCimentacion));
  const vanos = vanosDeCuadro(items, k);
  // Fachada que solo es una puerta entre dos placas: no hay muro del que colgar el cimiento, pero también la cruza (VINCHOS 3,
  // ejes A y D). Sin la puerta (su hoja o su cuadro del mismo ancho) es un lado abierto y no lleva nada.
  const conPuerta = (h) => muros.puertas.some((p) => distSeg(p, h.a, h.b) < 0.25) || vanos.some((v) => /^P/i.test(v.codigo) && distSeg(v, h.a, h.b) <= CUADRO_A_MURO && Math.abs(v.ancho - h.largo) <= 0.12);
  if (continuo && !sobrePostes) tramos.push(...huecosDeFachada({columnas, huella, tramos}).filter(conPuerta).map((h) => ({...h, amarre: true, exterior: true, conPuerta: true, corte: 3, adentro: haciaAdentro(h, centroide)})));
  const {piezas, fraccionSobrecimiento} = largosDeCimiento({tramos, abiertos, columnas, columnetas: opciones.columnetas ?? [], zapatas: o.zapatas ?? [],
    continuo, alto: altoCimientoCorrido(o.tipoCimentacion), df: o.df, hz: o.peralteZapata, umbrales: umbralesDeCuadro(vanos, tramos, muros.puertas, opciones.columnetas), huecos: puertasEnTramo(vanos, tramos, muros.puertas, geometria)});
  // El contorno interior del ambiente también viene cerrado: achurado llenaba todo el cuarto (VINCHOS 15).
  const angosto = (P) => 2 * areaPoligono(P) / P.reduce((t, p, i) => t + len(sub(P[(i + 1) % P.length], p)), 0) < 0.4;
  for (const g of geometriaDeMuros(geometria, tramos)) {
    prim.push(pline(L.MUROS_E, g.pts.map(pt), g.cerrada === true));
    // Muros bajos (bajo ventanas: tabiques, alféizares) achurados, como el expediente.
    if (g.cerrada && /tabique|bajo|alfeiz|parapet/i.test(g.capa ?? "") && g.pts.length >= 3 && angosto(g.pts)) prim.push(hatch(L.MUROS_E, g.pts.map(pt), {patron: "ANSI31", escala: 0.02, angulo: 0}));
  }
  // Franja del muro sobre el cimiento achurada (ANSI31, escala 0.02), como el ingeniero en su
  // planta de cimiento corrido (módulo 8: ".N1 muros bajos" en cada tramo de muro).
  // Solo donde hay cimiento (o muro de concreto): en el vano de una puerta que lo corta quedaba una franja suelta.
  for (const {t, a, b} of [...tramos.filter((t) => t.concreto).map((t) => ({t, a: t.a, b: t.b})), ...piezas.filter((z) => !z.t.amarre)]) {
    if (!(len(sub(b, a)) > 0.15 && t.espesor > 0.05)) continue;
    const n = t.adentro, e = t.espesor / 2;
    const q = (p, s) => pt({x: p.x + n.x * s, y: p.y + n.y * s});
    prim.push(hatch(L.MUROS_E, [q(a, -e), q(b, -e), q(b, e), q(a, e)], {patron: "ANSI31", escala: 0.02, angulo: 0}));
  }
  // Contorno del cimiento corrido: sus dos bordes a ±ancho/2 del eje del muro, a lo largo de cada
  // tramo. Es lo que define esta planta (el ingeniero lo dibuja en todos sus módulos; antes el agente
  // solo dibujaba el muro y el cimiento no se veía).
  for (const {t, a, b} of piezas) {
    if (!(len(sub(b, a)) > 0.1)) continue;
    const n = t.adentro, s = Math.max(ancho, t.espesor + 0.1) / 2;
    const q = (p, d) => pt({x: p.x + n.x * d, y: p.y + n.y * d});
    prim.push(line(L.CIMIENTO, q(a, -s), q(b, -s)), line(L.CIMIENTO, q(a, s), q(b, s)));
  }
  // 3. Rótulo "Cimiento corrido" dentro de cada ambiente, junto a su muro, y marcas de corte.
  const hr = MEDIDAS.rotulo;
  // Con menos de 0.30 m de cimiento es el filo de una placa o de una columna: no hay corte que marcar ni que detallar.
  // El muro de concreto tampoco: tiene su propio detalle, y el corte del cimiento muestra concreto ciclópeo.
  const conCorte = (t) => !t.concreto && !t.amarre && !t.sinCimiento && t.cimiento >= 0.3;
  // Dos tramos seguidos del mismo muro (partido por un vano o una columneta) daban dos rótulos montados
  // uno sobre otro: el segundo se corre a lo largo de su tramo y, si ahí el muro ya está rotulado, no se repite.
  const rotulosCimiento = [];
  // Además, por geometría: dos rótulos paralelos a menos de 1.5 letras de distancia y que se cruzan a lo
  // largo (la caja del visor no siempre los separaba con el texto girado: VINCHOS 4 con zapatas).
  const puestos = [], largoRotulo = "Cimiento corrido".length * hr * 0.7;
  const pegadoA = (p) => puestos.some((o) => {
    if (Math.abs(((o.rot - p.rot + 540) % 180) - 0) > 1 && Math.abs(((o.rot - p.rot + 540) % 180) - 180) > 1) return false;
    const a = (p.rot * Math.PI) / 180, d = {x: Math.cos(a), y: Math.sin(a)}, v = {x: p.at[0] - o.at[0], y: p.at[1] - o.at[1]};
    return Math.abs(v.x * d.x + v.y * d.y) < largoRotulo && Math.abs(-v.x * d.y + v.y * d.x) < hr * 1.5;
  });
  for (const t of tramos) {
    let ang = (Math.atan2(t.d.y, t.d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    // Rótulo y marca van sobre el pedazo más largo con cimiento: a la mitad del tramo entero caían en el vano de la puerta.
    const suyas = t.concreto ? [] : piezas.filter((z) => z.t === t), z = suyas.length ? suyas.reduce((m, q) => (len(sub(q.b, q.a)) > len(sub(m.b, m.a)) ? q : m)) : t, largo = len(sub(z.b, z.a));
    if (largo >= 0.9 && (t.concreto || t.cimiento > 0.3)) {
      const sep = t.espesor / 2 + hr * 1.1;
      const en = (f) => text(L.CIMIENTO, pt({x: z.a.x + (z.b.x - z.a.x) * f + t.adentro.x * sep, y: z.a.y + (z.b.y - z.a.y) * f + t.adentro.y * sep}), t.concreto ? `Muro de concreto e=${t.concreto.toFixed(2)}` : "Cimiento corrido", hr, Math.round(ang * 10) / 10);
      const medio = cajaComoVisor(en(0.5)), mitad = medio ? Math.max(medio.x1 - medio.x0, medio.y1 - medio.y0) / 2 : 0;
      const libre = [0.5, 0.65, 0.35, 0.8, 0.2].filter((f) => f === 0.5 || (f * largo >= mitad && (1 - f) * largo >= mitad))
        .map(en).find((p) => { const c = cajaComoVisor(p); return (!c || !rotulosCimiento.some((o) => seEncima(c, o))) && !pegadoA(p); });
      if (libre) { prim.push(libre); const c = cajaComoVisor(libre); if (c) rotulosCimiento.push(c); puestos.push(libre); }
    }
    if (!conCorte(t)) continue; // sin cimiento debajo no hay corte que marcar
    // Marca a un tercio del tramo (el rótulo va al centro): trazo y número a cada lado.
    const p = {x: z.a.x + (z.b.x - z.a.x) * 0.3, y: z.a.y + (z.b.y - z.a.y) * 0.3};
    for (const signo of [-1, 1]) {
      const s0 = signo * (t.espesor / 2 + 0.06), s1 = signo * (t.espesor / 2 + 0.3);
      const q = (s) => pt({x: p.x + t.adentro.x * s, y: p.y + t.adentro.y * s});
      prim.push(line(L.CORTE, q(s0), q(s1)));
      // Flecha rellena de la marca de corte (sentido de la vista), como el expediente.
      const f0 = {x: p.x + t.adentro.x * s1, y: p.y + t.adentro.y * s1}, f1 = {x: p.x + t.adentro.x * (s1 - signo * 0.1), y: p.y + t.adentro.y * (s1 - signo * 0.1)};
      prim.push(hatch(L.CORTE, [pt(f0), pt(f1), pt({x: (f0.x + f1.x) / 2 + t.d.x * 0.08, y: (f0.y + f1.y) / 2 + t.d.y * 0.08})], {solido: true}));
      const qt = {x: p.x + t.adentro.x * (s1 - signo * 0.05) - t.d.x * hr * 0.9, y: p.y + t.adentro.y * (s1 - signo * 0.05) - t.d.y * hr * 0.9};
      prim.push(text(L.CODIGOS, pt(qt), String(t.corte), hr * 1.1));
    }
  }

  // 4. Columnetas de confinamiento: contorno con aspa y su código (pa, pb…) por tamaño.
  // La que queda fuera del edificio y lejos de todo muro es de otra construcción (un parapeto, el cerco): aquí flotaba
  // sobre las burbujas de los ejes (VINCHOS 4).
  const suelta = (c) => !c.agregada && huella.length >= 3 && !dentroConvexo(c, huella) && distanciaAlBorde(c, huella) > 0.5 && !tramos.some((t) => distSeg(c, t.a, t.b) < 0.5);
  const columnetas = (opciones.columnetas ?? []).filter((c) => !suelta(c)), sueltas = (opciones.columnetas ?? []).length - columnetas.length;
  const codigos = new Map();
  // Medidas que difieren 1 cm o menos (ruido del dibujo) son la misma columneta. El
  // ingeniero separa las que difieren 2 cm (módulo 14: pa .13x.20, pc .13x.22, pe .13x.18).
  const medidas = [];
  const medidaDe = (c) => {
    const [m0, m1] = [c.b, c.h].sort((x, y) => x - y);
    const igual = medidas.find((m) => Math.abs(m.m0 - m0) <= 0.012 && Math.abs(m.m1 - m1) <= 0.012);
    if (igual) return igual.clave;
    const clave = `${m0.toFixed(2)}x${m1.toFixed(2)}`;
    medidas.push({m0, m1, clave});
    return clave;
  };
  const lugarCodigo = lugaresDeCodigo({centroide, columnas, columnetas, muros: tramos, hr});
  for (const c of columnetas) {
    const clave = medidaDe(c);
    if (!codigos.has(clave)) codigos.set(clave, `p${String.fromCharCode(97 + codigos.size)}`);
    c.codigo = codigos.get(clave); // los pórticos lo rotulan igual
    prim.push(pline(L.COLUMNETAS, c.contorno.map(pt), true));
    const xs = c.contorno.map((q) => q.x), ys = c.contorno.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    prim.push(line(L.COLUMNETAS, pt({x: x0, y: y0}), pt({x: x1, y: y1})), line(L.COLUMNETAS, pt({x: x0, y: y1}), pt({x: x1, y: y0})));
    prim.push(text(L.CODIGOS, pt(lugarCodigo(c, codigos.get(clave))), codigos.get(clave), hr));
  }
  const avisos = [];
  if (sueltas) avisos.push(`${sueltas} columneta(s) fuera del edificio y sin muro al lado: no las dibujé en este módulo. Si son de un cerco o parapeto de este proyecto, dímelo.`);
  if (muros.descartados.length) avisos.push(`${muros.descartados.length} par(es) de líneas con separación de muro no son muros: ${[...new Set(muros.descartados.map((t) => t.motivo))].join("; ")}. Si alguno sí es un muro, dímelo.`);
  for (const t of tramos.filter((t) => t.supuesto === "espesor")) avisos.push(`Entre dos columnas de la fachada la arquitectura dibuja un bloque macizo de ${t.largo.toFixed(2)} m de largo: lo tomé como muro de ${t.espesor.toFixed(2)} m, el espesor de los otros muros de fachada (supuesto). ¿Es así?`);
  if (!geometria.length) avisos.push("No encontré muros dentro del edificio: el plano de cimiento corrido quedó solo con columnas.");
  else if (tramos.every((t) => t.sinCimiento)) avisos.push("La planta no tiene muros (patio o losa techada): no lleva cimiento corrido.");
  return {
    columnetas: [...codigos].map(([medida, codigo]) => ({codigo, medida})),
    tramos: tramos.length, ancho, avisos,
    // Para el metrado: cada tramo de muro con su largo y espesor, y los vanos de puerta.
    // largo: del muro entre columnas (sin lo que ocupan columnas y placas); cimiento: lo que de verdad se vacía
    // debajo (largosDeCimiento): 0 en un muro de concreto o en el parapeto de una rampa.
    modelo: {fraccionSobrecimiento, tramos: tramos.map((t) => ({largo: largoFuera(t, columnas.map((c) => c.contorno)), cimiento: t.cimiento, espesor: espesorFijo ?? t.espesor, exterior: Boolean(t.exterior), conPuerta: Boolean(t.conPuerta), ...(t.sinCimiento ? {sinCimiento: t.sinCimiento} : {}), ...(t.concreto ? {concreto: t.concreto} : {}), ...(t.amarre ? {amarre: true} : {}), eje: ejeDelTramo(t, lectura.ejes)})).filter((t) => t.largo > 0.1)},
    cortes: [...new Set(tramos.filter(conCorte).map((t) => t.corte))].sort(),
    // Por corte: espesor típico del muro que lleva encima y si es exterior o con puerta (para
    // dibujar su detalle con los datos de este proyecto, laminas/corteCimiento.js).
    cortesDetalle: [...new Set(tramos.filter(conCorte).map((t) => t.corte))].sort().map((numero) => {
      const ts = tramos.filter((t) => conCorte(t) && t.corte === numero).map((t) => t.espesor).filter((e) => e > 0).sort((a, b) => a - b);
      return {numero, espesorMuro: espesorFijo ?? (ts.length ? ts[Math.floor(ts.length / 2)] : null), exterior: numero !== 3, conPuerta: numero === 1};
    }),
    contenido: {
      titulo: "PLANO DE CIMIENTO CORRIDO", primitivas: [...base.primitivas, ...prim], marco: base.marco, ejes: base.ejes, h,
      notas: [`Cimiento corrido ${ancho.toFixed(2)} x ${altoCimientoCorrido(o.tipoCimentacion).toFixed(2)} m bajo todos los muros · ${CRITERIOS.concreto.cimientoCorrido}`],
    },
  };
}

// ¿El cimiento corrido pasa por debajo de las puertas de fachada? Criterio leído en los planos firmados del despacho, no
// de una norma: en suelo blando (VINCHOS, S3) el cimiento de fachada va corrido de columna a columna y amarra la base
// (módulos 2, 5, 9, 10 y 11; el 6 lo corta); en suelo firme (ILO, S1, con zapatas) se corta en cada puerta (4, 6 y 10).
// Sin el dato del suelo decide la cimentación: platea o zapatas corridas piden suelo blando.
export const cimientoContinuo = (suelo, tipo) => (/^S[0-3]$/i.test(suelo ?? "") ? /^S3$/i.test(suelo) : tipo !== "zapatas");

// Largo de cimiento de cada tramo (t.cimiento), las piezas que se dibujan y la fracción que lleva sobrecimiento.
// - Va de cara a cara de columna; un muro de concreto nace en la platea y un parapeto de rampa en la rampa: no llevan.
// - La zapata solo lo corta si su cara de arriba queda por encima del fondo del cimiento (Df − Hz < alto): con Df 1.50 y
//   Hz 0.60 pasa por encima, como lo metran las planillas de ILO (muro sin puertas / planilla: 1, 4, 7 y 8 a ±3 %).
// - En las puertas se corta o sigue, según «continuo»; seguido, también une la fachada hasta la columna de al lado.
// - El sobrecimiento es ese muro sin puertas ni columnetas (la columneta nace en el cimiento).
const VANO_DE_FACHADA = 2.5;
// Vanos sin muro que la arquitectura solo declara en su cuadro junto al muro: el código, a su derecha el alféizar («--» en
// las puertas) y debajo el ancho («P-18 -- / 1.10 3.20», «V-32 0.00 / 1.10 3.20»). Cuentan las puertas y las ventanas de
// piso a techo (alféizar 0): su umbral se dibuja con las dos líneas del muro y se leía como muro. u: sentido del renglón.
export function vanosDeCuadro(items, k = 1) {
  const textos = items.filter((it) => it.tipo === "texto" && it.centro && it.alto > 0).map((it) => ({t: String(it.texto ?? "").trim(), x: it.centro.x / k, y: it.centro.y / k, h: it.alto / k}));
  const numeros = textos.filter((q) => /^(\d{1,2}[.,]\d{1,3}|-+)$/.test(q.t)), vanos = [];
  for (const q of textos) {
    const tipo = q.t.match(/^([PV])-?\s?\d{1,3}\s*[´'`’]?$/i)?.[1].toUpperCase(); if (!tipo) continue;
    // El renglón va horizontal o girado 90°: el de los dos sentidos en que hay un ancho justo debajo del código.
    for (const u of [{x: 1, y: 0}, {x: 0, y: 1}]) {
      const en = (s0, s1, t0, t1) => numeros.find((c) => { const v = {x: c.x - q.x, y: c.y - q.y}, s = dot(v, u) / q.h, t = (-v.x * u.y + v.y * u.x) / q.h; return Math.abs(c.h - q.h) < 0.3 * q.h && s > s0 && s < s1 && t > t0 && t < t1; });
      const ancho = Number(en(-1.2, 1.5, -2.4, -1)?.t.replace(",", ".")) || Number(en(-1.2, 1.5, 1, 2.4)?.t.replace(",", ".")), alfeizar = en(2.5, 7.5, -0.7, 0.7)?.t.replace(",", ".");
      if (!(ancho >= 0.6 && ancho <= 4) || alfeizar === undefined || !(/^-+$/.test(alfeizar) ? tipo === "P" : Number(alfeizar) <= 0.05)) continue;
      vanos.push({codigo: q.t, x: q.x, y: q.y, ancho}); break;
    }
  }
  return vanos;
}

// Tramos que son el umbral de un vano del cuadro: a 1 m o menos de su código y del mismo largo que su ancho (el rótulo no
// gira con el muro, así que no dice en qué sentido va). Donde el plano ya dibuja la hoja, la puerta se leyó por ella; si aun
// así quedó un tramo de jamba a jamba (las dos puntas en la hoja o su marco), son las rayas del umbral.
const CUADRO_A_MURO = 1, HOJA_CERCA = 1.2, JAMBA = 0.2;
// El umbral de una puerta no lleva columneta: si el tramo la tiene entre sus puntas es un machón que mide casi lo mismo que la
// puerta de al lado (0.86 m junto a una de 0.90, ILO 10; también ILO 2 y 7 y VINCHOS 10). La ventana de piso a techo sí puede
// pasar por delante de la columneta (VINCHOS 11).
const columnetaDentro = (t, columnetas) => {
  const l = len(sub(t.b, t.a)), u = {x: (t.b.x - t.a.x) / l, y: (t.b.y - t.a.y) / l};
  return columnetas.some((c) => { const v = sub(c, t.a), s = dot(v, u); return s > 0.05 && s < l - 0.05 && Math.abs(-v.x * u.y + v.y * u.x) <= t.espesor / 2; });
};
export function umbralesDeCuadro(vanos, tramos, puertas = [], columnetas = []) {
  const salen = new Set();
  for (const v of vanos) {
    const esPuerta = /^P/i.test(v.codigo), hoja = esPuerta && puertas.some((p) => len(sub(p, v)) < HOJA_CERCA), enJamba = (q) => puertas.some((p) => len(sub(p, q)) <= JAMBA);
    const [t] = tramos.filter((t) => (!hoja || (enJamba(t.a) && enJamba(t.b))) && !(esPuerta && columnetaDentro(t, columnetas))).map((t) => [t, distSeg(v, t.a, t.b)]).filter(([t, d]) => d <= CUADRO_A_MURO && Math.abs(len(sub(t.b, t.a)) - v.ancho) <= 0.12 && !salen.has(t)).sort((p, q) => p[1] - q[1])[0] ?? [];
    if (t) salen.add(t);
  }
  return salen;
}

// Puerta del cuadro que quedó dentro de un tramo más largo: la ventana alta dibujada encima (alféizar 2.10) tiende sus
// rayas sobre la puerta y el machón de al lado, y las tres cosas se leen como un muro. La puerta va desde la punta del
// tramo donde está su hoja, y solo se cree si a su ancho exacto hay otra jamba (una raya que cruza el muro). → [{t, s0, s1}]
export function puertasEnTramo(vanos, tramos, puertas = [], geometria = []) {
  const rayas = geometria.flatMap((g) => [...g.pts.slice(1).map((q, i) => [g.pts[i], q]), ...(g.cerrada && g.pts.length > 2 ? [[g.pts.at(-1), g.pts[0]]] : [])]).filter(([a, b]) => { const l = len(sub(b, a)); return l > 0.04 && l < 0.35; });
  const huecos = [];
  for (const v of vanos.filter((v) => /^P/i.test(v.codigo))) {
    let mejor = null;
    for (const t of tramos) {
      const l = len(sub(t.b, t.a)), d = distSeg(v, t.a, t.b);
      if (l < v.ancho + 0.12 || d > CUADRO_A_MURO || (mejor && d >= mejor.d) || huecos.some((h) => h.t === t)) continue;
      for (const [e, o] of [[t.a, t.b], [t.b, t.a]]) {
        const u = {x: (o.x - e.x) / l, y: (o.y - e.y) / l};
        if (!puertas.some((p) => len(sub(p, e)) <= JAMBA)) continue;
        const jamba = rayas.some(([a, b]) => Math.abs(dot(sub(b, a), u)) < 0.02 && Math.abs(dot(sub(a, e), u) - v.ancho) <= 0.05 && distSeg(e, {x: a.x - u.x * v.ancho, y: a.y - u.y * v.ancho}, {x: b.x - u.x * v.ancho, y: b.y - u.y * v.ancho}) <= 0.12);
        if (jamba) mejor = {d, hueco: e === t.a ? {t, s0: 0, s1: v.ancho} : {t, s0: l - v.ancho, s1: l}};
      }
    }
    if (mejor) huecos.push(mejor.hueco);
  }
  return huecos;
}

// Estructura liviana de postes: el cimiento corrido une cada poste con el siguiente en las dos direcciones, también donde no
// hay muro (planilla firmada de ILO 11: 12 × 3.24 m a lo ancho y 2 × 25.04 m a lo largo). Devuelve los tramos que faltan.
// Huecos de la fachada de columna a columna (hasta VANO_DE_FACHADA) sin ningún tramo leído encima. El eje va por el
// medio de lo que las dos columnas se enfrentan. → [{a, b, d, largo, espesor}]
const haciaAdentro = (t, centroide) => { const n = {x: -t.d.y, y: t.d.x}; return dot(sub(centroide, {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}), n) >= 0 ? n : {x: -n.x, y: -n.y}; };
export function huecosDeFachada({columnas, huella, tramos = []}) {
  const salida = [], exteriores = tramos.filter((t) => t.exterior && !t.concreto && t.espesor >= 0.12).map((t) => t.espesor).sort((p, q) => p - q), espesor = exteriores[exteriores.length >> 1] ?? 0.15;
  huella.forEach((o, i) => {
    const fin = huella[(i + 1) % huella.length], l = len(sub(fin, o)); if (l < 0.5) return;
    const d = {x: (fin.x - o.x) / l, y: (fin.y - o.y) / l}, n = {x: -d.y, y: d.x};
    const caras = columnas.map((c) => c.contorno.map((p) => ({s: dot(sub(p, o), d), n: dot(sub(p, o), n)}))).filter((P) => P.some((p) => Math.abs(p.n) < 0.05)).map((P) => ({P, s0: Math.min(...P.map((p) => p.s)), s1: Math.max(...P.map((p) => p.s))})).sort((p, q) => p.s0 - q.s0);
    for (let j = 1; j < caras.length; j++) {
      const A = caras[j - 1], B = caras[j], hueco = B.s0 - A.s1; if (hueco < 0.3 || hueco > VANO_DE_FACHADA) continue;
      const cara = (P, s) => { const v = P.filter((p) => Math.abs(p.s - s) < 0.02).map((p) => p.n); return [Math.min(...v), Math.max(...v)]; }, [a0, a1] = cara(A.P, A.s1), [b0, b1] = cara(B.P, B.s0);
      const n0 = Math.max(a0, b0), n1 = Math.min(a1, b1); if (n1 - n0 < 0.1) continue;
      const en = (s) => ({x: o.x + d.x * s + (n.x * (n0 + n1)) / 2, y: o.y + d.y * s + (n.y * (n0 + n1)) / 2}), h = {a: en(A.s1), b: en(B.s0), d, largo: hueco, espesor};
      const pisa = (t) => { if (Math.abs(dot(t.d, d)) < 0.99 || Math.abs(dot(sub(t.a, h.a), n)) > (n1 - n0) / 2 + 0.3) return 0; const s = [dot(sub(t.a, h.a), d), dot(sub(t.b, h.a), d)].sort((p, q) => p - q); return Math.min(s[1], hueco) - Math.max(s[0], 0); };
      if (![...tramos, ...salida].some((t) => pisa(t) > 0.2 * hueco)) salida.push(h);
    }
  });
  return salida;
}

// El hueco entre dos columnas de fachada que un solo contorno cerrado llena de cara a cara es un muro, aunque sea más
// grueso que uno de ladrillo (VINCHOS 3: 0.84 x 0.58 entre las dos placas; el ingeniero pone ahí su muro). Su espesor
// es un supuesto: el del muro de fachada de la planta.
function murosQueLlenanHuecos(geometria, columnas, huella, tramos) {
  const cajas = geometria.map((g) => ({g, cerrado: g.cerrada || (g.pts.length > 4 && len(sub(g.pts[0], g.pts.at(-1))) < 0.01)})).filter(({g, cerrado}) => cerrado && g.pts.length >= 4 && g.pts.length <= 6);
  if (!cajas.length) return [];
  return huecosDeFachada({columnas, huella, tramos}).filter((h) => cajas.some(({g}) => {
    const n = {x: -h.d.y, y: h.d.x}, s = g.pts.map((p) => dot(sub(p, h.a), h.d)), t = g.pts.map((p) => dot(sub(p, h.a), n));
    return Math.abs(Math.min(...s)) < 0.06 && Math.abs(Math.max(...s) - h.largo) < 0.06 && Math.max(...t) - Math.min(...t) >= 0.12 && Math.min(...t) < 0 && Math.max(...t) > 0;
  })).map((h) => ({...h, supuesto: "espesor"}));
}

export function amarresDePostes(postes, tramos, centroide) {
  const salida = [];
  for (const d of [{x: 1, y: 0}, {x: 0, y: 1}]) {
    const n = {x: -d.y, y: d.x};
    for (const p of postes) {
      const q = postes.filter((o) => o !== p && Math.abs(dot(sub(o, p), n)) < 0.15 && dot(sub(o, p), d) > 0.3).sort((r, s) => dot(sub(r, p), d) - dot(sub(s, p), d))[0];
      if (!q) continue;
      const m = {x: (p.x + q.x) / 2, y: (p.y + q.y) / 2};
      if (tramos.some((t) => Math.abs(dot(t.d, d)) > 0.99 && distSeg(m, t.a, t.b) < 0.25)) continue;
      const l = len(sub(q, p)), u = {x: (q.x - p.x) / l, y: (q.y - p.y) / l}, v = {x: -u.y, y: u.x};
      salida.push({a: {x: p.x, y: p.y}, b: {x: q.x, y: q.y}, d: u, largo: l, espesor: 0.15, amarre: true, exterior: false, conPuerta: false, corte: 3, adentro: dot(sub(centroide, m), v) >= 0 ? v : {x: -v.x, y: -v.y}});
    }
  }
  return salida;
}

export function largosDeCimiento({tramos, abiertos, columnas = [], columnetas = [], zapatas = [], continuo = true, alto = 0.8, df = 1.5, hz = 0.6, umbrales = new Set(), huecos = []}) {
  const contornos = columnas.map((c) => c.contorno), PASO = 0.02;
  const altas = zapatas.filter((z) => df - (z.hz ?? hz) < alto - 0.01).flatMap(contornoZapata), nudos = columnetas.map((c) => c.contorno).filter((c) => c?.length >= 3);
  const libre = (p, t, P, corridas) => !corridas.some((d) => { const q = {x: p.x - t.d.y * d, y: p.y + t.d.x * d}; return P.some((c) => dentroPoligono(q, c)); });
  // 5 cm más allá de la punta del muro: la jamba. Con más, la puerta de 1 m se descontaba como si fuera de 0.60.
  const cubre = (p, t, lista) => lista.some((u) => { const l = len(sub(u.b, u.a)), s = dot(sub(p, u.a), sub(u.b, u.a)) / l; return Math.abs(dot(u.d, t.d)) > 0.998 && s > -0.05 && s < l + 0.05 && distSeg(p, u.a, u.b) <= 0.2; });
  const piezas = []; let total = 0, conMuro = 0;
  for (const t of tramos) {
    t.cimiento = 0;
    if (t.concreto || t.deRampa || t.sinCimiento) continue;
    const l = len(sub(t.b, t.a)), n = Math.max(1, Math.round(l / PASO)), paso = l / n, corridas = [0, t.espesor / 2 + 0.04, -t.espesor / 2 - 0.04];
    const en = (s) => ({x: t.a.x + ((t.b.x - t.a.x) * s) / l, y: t.a.y + ((t.b.y - t.a.y) * s) / l});
    let desde = null;
    for (let i = 0; i <= n; i++) {
      const p = i < n ? en((i + 0.5) * paso) : null, s = (i + 0.5) * paso, muro = p && !umbrales.has(t) && !huecos.some((h) => h.t === t && s > h.s0 && s < h.s1) && cubre(p, t, abiertos);
      const va = p && libre(p, t, contornos, corridas) && libre(p, t, altas, [0]) && (muro || t.amarre || (continuo && t.exterior));
      if (va) { t.cimiento += paso; if (muro && libre(p, t, nudos, [0])) conMuro += paso; desde ??= i * paso; }
      else if (desde !== null) { piezas.push({t, a: en(desde), b: en(i * paso)}); desde = null; }
    }
  }
  if (continuo) for (const v of vanosDeFachada(tramos.filter((t) => t.exterior && !t.concreto && !t.sinCimiento), columnas)) { v.t.cimiento += len(sub(v.b, v.a)); piezas.push(v); }
  for (const t of tramos) { t.cimiento = r2s(t.cimiento); total += t.cimiento; }
  const f = total ? conMuro / total : 0;
  // Menos de 0.40 no se cree: la menor de las planillas firmadas es 0.46 (VINCHOS 11: 20.5 m de sobrecimiento sobre 44.8).
  // Sin puertas (0.995 o más) va entero: es una medida, no una falta de dato (VINCHOS 4: 8.88 m de los dos).
  return {piezas, fraccionSobrecimiento: f >= 0.4 ? (f < 0.995 ? Math.round(f * 100) / 100 : 1) : null};
}

// Huecos de la fachada (puerta, mampara, ventana al piso) entre un muro y el siguiente o la columna, sobre la misma línea.
function vanosDeFachada(tramos, columnas) {
  const lineas = [];
  for (const t of [...tramos].sort((p, q) => q.largo - p.largo)) {
    const g = lineas.find((g) => Math.abs(dot(g.d, t.d)) > 0.998 && Math.abs(dot(sub(t.a, g.o), g.n)) < 0.2 && Math.abs(dot(sub(t.b, g.o), g.n)) < 0.2);
    const linea = g ?? {o: t.a, d: t.d, n: {x: -t.d.y, y: t.d.x}, llenos: []}; if (!g) lineas.push(linea);
    const s = [t.a, t.b].map((p) => dot(sub(p, linea.o), linea.d)).sort((p, q) => p - q);
    linea.llenos.push({s0: s[0], s1: s[1], t});
  }
  const vanos = [];
  for (const g of lineas) {
    for (const c of columnas) {
      const n = c.contorno.map((p) => dot(sub(p, g.o), g.n)), s = c.contorno.map((p) => dot(sub(p, g.o), g.d));
      if (Math.min(...n) < 0.12 && Math.max(...n) > -0.12) g.llenos.push({s0: Math.min(...s), s1: Math.max(...s), columna: true});
    }
    g.llenos.sort((p, q) => p.s0 - q.s0);
    let hasta = g.llenos[0];
    for (const x of g.llenos.slice(1)) {
      const hueco = x.s0 - hasta.s1, t = x.t ?? hasta.t, en = (s) => ({x: g.o.x + g.d.x * s, y: g.o.y + g.d.y * s});
      if (hueco > 0.05 && hueco <= VANO_DE_FACHADA && t) vanos.push({t, a: en(hasta.s1), b: en(x.s0)});
      if (x.s1 > hasta.s1) hasta = x;
    }
  }
  return vanos;
}

// Contornos de una zapata: su rectángulo o, la corrida, cada uno de sus rectángulos.
const rectanguloComoContorno = (z) => [{x: z.x0, y: z.y0}, {x: z.x1, y: z.y0}, {x: z.x1, y: z.y1}, {x: z.x0, y: z.y1}];
const contornoZapata = (z) => (z.rects?.length ? z.rects : [z]).map(rectanguloComoContorno);
export function dentroPoligono(p, P) {
  let dentro = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) dentro = !dentro;
  }
  return dentro;
}

// Lugar del código de cada columneta (pa, pb…): hacia el centro del edificio, como el expediente, y si
// ahí quedaría bajo el relleno de una columna, sobre un muro, otra columneta u otro código, al primer
// lado libre. Sin lado libre, el que menos estorba (el relleno de una columna es lo peor).
function lugaresDeCodigo({centroide, columnas, columnetas, muros, hr}) {
  const puestos = [];
  return (c, codigo) => {
    const v = sub(centroide, {x: c.x, y: c.y}), lv = len(v) || 1, sep = Math.max(c.b, c.h) / 2 + hr * 0.9;
    const w = hr * 0.42 * String(codigo).length, t = hr * 0.55;
    const costo = (p) => {
      const caja = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({x: p.x + i * w, y: p.y + j * t})));
      return (columnas.some((d) => caja.some((q) => dentroPoligono(q, d.contorno))) ? 100 : 0)
        + (puestos.some((q) => Math.abs(q.x - p.x) < w + q.w && Math.abs(q.y - p.y) < t + q.t) ? 50 : 0)
        + (columnetas.some((d) => caja.some((q) => dentroPoligono(q, d.contorno))) ? 20 : 0)
        + (muros.some((m) => caja.some((q) => distSeg(q, m.a, m.b) <= (m.espesor ?? 0.15) / 2)) ? 5 : 0);
    };
    const lugares = [{x: c.x + (v.x / lv) * sep, y: c.y + (v.y / lv) * sep}];
    const [sx, sy] = [v.x < 0 ? -1 : 1, v.y < 0 ? -1 : 1], dx = c.b / 2 + w + hr * 0.4, dy = c.h / 2 + t + hr * 0.4;
    for (const [i, j] of [[0, sy], [sx, 0], [sx, sy], [0, -sy], [-sx, 0], [sx, -sy], [-sx, sy], [-sx, -sy]]) lugares.push({x: c.x + i * dx, y: c.y + j * dy});
    let mejor = null;
    for (const p of lugares) { const k = costo(p); if (!mejor || k < mejor.k) mejor = {...p, k}; if (!k) break; }
    puestos.push({x: mejor.x, y: mejor.y, w, t});
    return {x: mejor.x, y: mejor.y};
  };
}

// Largo del tramo que no cae dentro de ninguno de los contornos (columnas, placas, zapatas).
export function largoFuera(t, contornos) {
  const P = contornos.filter((c) => c?.length >= 3);
  const total = len(sub(t.b, t.a));
  if (!(total > 0)) return t.largo ?? 0;
  const n = Math.max(1, Math.round(total / 0.02));
  let fuera = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n, p = {x: t.a.x + (t.b.x - t.a.x) * s, y: t.a.y + (t.b.y - t.a.y) * s};
    if (!P.some((c) => dentroPoligono(p, c))) fuera++;
  }
  return r2s((total * fuera) / n);
}

// Una columneta gruesa (0.17 m o más por lado) va dentro del muro. Pegada por fuera es un montante de tubería
// (0.20x0.20 de VINCHOS 3, 5, 8, 9 y 14: el ingeniero no la pone en su plano ni en su planilla). Lejos de todo muro
// leído no se decide: el muro pudo no leerse.
// Sin ningún muro en la planta (patio techado) no hay nada que confinar: la pegada a una columna es la bajada pluvial.
export function sinMontantes(columnetas, tramos, columnas = [], {vecinas = true} = {}) {
  if (!tramos?.some((t) => t.sinCimiento !== "pedazo suelto")) {
    const contornos = columnas.map((c) => c.contorno).filter((P) => P?.length >= 3);
    const pegada = (c) => contornos.some((P) => P.some((p, i) => distSeg(c, p, P[(i + 1) % P.length]) < Math.max(c.b, c.h) / 2 + 0.05));
    return (columnetas ?? []).filter((c) => c.agregada || Math.min(c.b, c.h) < 0.17 || !pegada(c));
  }
  const ajenas = new Set(vecinas ? columnetasFuera(columnetas, tramos, columnas) : []);
  return (columnetas ?? []).filter((c) => {
    if (ajenas.has(c)) return false;
    const lado = Math.min(c.b, c.h);
    if (lado < 0.17 || c.agregada) return true;
    const fuera = Math.min(...tramos.map((t) => distSeg(c, t.a, t.b) - (t.espesor ?? 0.15) / 2 - lado / 2));
    return fuera < -0.04 || fuera > 0.5;
  });
}

// Columnetas que no son de este edificio: a más de 2.50 m (más que cualquier volado, fachadasEnVolado) por fuera de la caja de sus columnas y sin
// ningún muro leído a 0.30 m (las del cerco o del módulo de al lado, que la planta dibuja junto a él: ILO 2, a 3.3 m del último eje). Las de
// dentro sin muro se quedan: ahí el muro pudo no leerse.
export function columnetasFuera(columnetas, tramos, columnas = []) {
  const ps = columnas.flatMap((c) => c.contorno ?? []);
  if (!ps.length) return [];
  const [x0, x1, y0, y1] = [Math.min(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.y))];
  return (columnetas ?? []).filter((c) => !c.agregada && Math.max(x0 - c.x, c.x - x1, y0 - c.y, c.y - y1) > 2.5 && !(tramos ?? []).some((t) => distSeg(c, t.a, t.b) <= 0.3));
}

// Código de cada columneta por su medida (pa, pb…), como el cuadro de columnetas: las que difieren
// 1 cm o menos son la misma. previos: [{codigo, medida "0.13x0.20"}] de otro plano (los mismos
// códigos en el cimiento corrido y en la tabiquería de cada nivel).
export function codificarColumnetas(columnetas, previos = []) {
  const medidas = previos.map(({codigo, medida}) => { const [m0, m1] = medida.split("x").map(Number); return {m0, m1, codigo}; });
  let siguiente = medidas.length;
  for (const c of columnetas) {
    const [m0, m1] = [c.b, c.h].sort((x, y) => x - y);
    let m = medidas.find((x) => Math.abs(x.m0 - m0) <= 0.012 && Math.abs(x.m1 - m1) <= 0.012);
    if (!m) { m = {m0, m1, codigo: `p${String.fromCharCode(97 + siguiente++)}`}; medidas.push(m); }
    c.codigo = m.codigo;
  }
  return medidas.map((m) => ({codigo: m.codigo, medida: `${m.m0.toFixed(2)}x${m.m1.toFixed(2)}`}));
}

// Lo que lleva sobrecimiento cuando el piso nace sobre una losa (el cuarto de bombas sobre la cisterna, VINCHOS 15): el muro
// de ladrillo (0.12 o más: la tapa de la cisterna son dos rayas a 0.10) sin columnas ni columnetas, menos la puerta que su
// cuadro pone junto a él.
export function sobrecimientoSobreLosa({tramos, columnas = [], columnetas = [], ejes = [], vanos = []}) {
  const muros = tramos.filter((t) => !t.sinCimiento && !t.concreto && !t.deRampa && t.espesor >= 0.115), puerta = new Map();
  for (const v of vanos.filter((v) => /^P/i.test(v.codigo))) {
    const [t] = muros.map((t) => [t, distSeg(v, t.a, t.b)]).filter(([t, d]) => d <= CUADRO_A_MURO && len(sub(t.b, t.a)) >= v.ancho).sort((p, q) => p[1] - q[1])[0] ?? [];
    if (t) puerta.set(t, (puerta.get(t) ?? 0) + v.ancho);
  }
  return muros.map((t) => ({largo: r2(largoFuera(t, [...columnas, ...columnetas].map((c) => c.contorno)) - (puerta.get(t) ?? 0)), espesor: t.espesor, eje: ejeDelTramo(t, ejes)})).filter((t) => t.largo > 0.1);
}

// Plano de tabiquería de un nivel (como el expediente: "PLANO DE TABIQUERÍA 2° Y 3° PISO"): los
// muros de ese nivel con sus vanos, columnas y columnetas con aspa y su código. lectura es la de
// la planta de ese nivel (sus ejes, sus columnas y sus columnetas).
export function planoTabiqueria({lectura, items, k = 1}, {titulo = "PLANO DE TABIQUERÍA", codigos = [], agregadas = [], parapetos = []} = {}) {
  // La fachada en volado también es del edificio: sin ella sus columnetas salían sueltas, sin muro.
  const enVolado = fachadasEnVolado(lectura).flatMap((f) => f.columnetas);
  // Las burbujas y las cotas de los ejes van fuera de esa fachada.
  const {centroide, tramos: leidos} = murosDelEdificio({columnas: [...lectura.columnas, ...enVolado], items, k, cerrarPuertas: false});
  // Parapetos de la azotea (lectura/parapetos.js): con ellos, de lo leído solo queda lo que no repiten.
  const repite = (t) => parapetos.some((p) => Math.abs(t.d ? t.d.x * p.d.x + t.d.y * p.d.y : 1) > 0.99 && distSeg({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, p.a, p.b) < 0.2);
  const tramos = parapetos.length ? [...parapetos, ...leidos.filter((t) => !repite(t))] : leidos;
  // En la azotea pocas columnas siguen arriba y su caja no es la del edificio: ahí no se descarta por quedar fuera.
  const vecinas = !parapetos.length;
  const base = primitivasBase(lectura.ejes, lectura.columnas, {achurado: "solido", extra: enVolado.flatMap((c) => c.contorno), columnetas: sinMontantes(lectura.columnetas, leidos, lectura.columnas, {vecinas}), muros: tramos});
  const {h} = base;
  const prim = [];
  // Muros lineales y continuos, sin ventanas ni puertas (criterio del especialista, observación del
  // 09/12/2026): no se calca la arquitectura, se dibuja cada muro con sus dos caras.
  const lineales = murosLineales(tramos);
  prim.push(...dibujarMurosLineales(lineales, lectura.columnas));
  // Columnetas que agregó el ingeniero en otra planta: aquí solo donde este nivel tiene muro.
  const conMuro = agregadas.filter((a) => tramos.some((t) => distSeg(a, t.a, t.b) <= (t.espesor ?? 0.15) / 2 + 0.1));
  const columnetas = conAgregadas(sinMontantes(lectura.columnetas, leidos, lectura.columnas, {vecinas}), conMuro).map((c) => ({...c}));
  const fuera = vecinas ? columnetasFuera(lectura.columnetas, leidos, lectura.columnas).length : 0;
  const tabla = codificarColumnetas(columnetas, codigos);
  const hr = MEDIDAS.rotulo;
  const lugarCodigo = lugaresDeCodigo({centroide, columnas: lectura.columnas, columnetas, muros: lineales, hr});
  for (const c of columnetas) {
    prim.push(pline(L.COLUMNETAS, c.contorno.map(pt), true));
    const xs = c.contorno.map((q) => q.x), ys = c.contorno.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    prim.push(line(L.COLUMNETAS, pt({x: x0, y: y0}), pt({x: x1, y: y1})), line(L.COLUMNETAS, pt({x: x0, y: y1}), pt({x: x1, y: y0})));
    prim.push(text(L.CODIGOS, pt(lugarCodigo(c, c.codigo)), c.codigo, hr));
  }
  return {
    columnetas: tabla, columnetasCodificadas: columnetas, muros: lineales.length, tramos: tramos.map((t) => ({largo: r2(len(sub(t.b, t.a))), espesor: t.espesor ?? 0.15})),
    sobrecimiento: sobrecimientoSobreLosa({tramos: leidos, columnas: lectura.columnas, columnetas, ejes: lectura.ejes, vanos: vanosDeCuadro(items, k)}),
    ...(fuera ? {avisos: [`${titulo}: ${fuera} columneta(s) de la arquitectura quedan fuera del edificio y sin muro (cerco o módulo vecino): no las dibujé. ¿Son de este módulo?`]} : {}),
    contenido: {titulo, primitivas: [...base.primitivas, ...prim], marco: base.marco, ejes: base.ejes, h, notas: []},
  };
}

// Muros como bandas continuas: los tramos de muro de una misma recta (ventanas, puertas y vanos de
// hasta HUECO_MURO m entre ellos) se unen en uno solo, con el espesor de su tramo más largo.
const HUECO_MURO = 3.0;
export function murosLineales(tramos) {
  const canon = (d) => (d.x < -1e-9 || (Math.abs(d.x) <= 1e-9 && d.y < 0) ? {x: -d.x, y: -d.y} : d);
  // La dirección se toma de los extremos (no todos los tramos traen d unitario).
  const piezas = tramos.filter((t) => len(sub(t.b, t.a)) > 0.05).map((t) => {
    const l = len(sub(t.b, t.a)), d = canon({x: (t.b.x - t.a.x) / l, y: (t.b.y - t.a.y) / l}), n = {x: -d.y, y: d.x}, sa = dot(t.a, d), sb = dot(t.b, d);
    return {d, n, c: (dot(t.a, n) + dot(t.b, n)) / 2, s0: Math.min(sa, sb), s1: Math.max(sa, sb), e: t.espesor ?? 0.15};
  }).sort((p, q) => (q.s1 - q.s0) - (p.s1 - p.s0));
  const grupos = [];
  for (const p of piezas) {
    const g = grupos.find((x) => dot(x.d, p.d) > 0.999 && Math.abs(x.c - p.c) < Math.max(x.e, p.e) / 2 + 0.02);
    if (g) g.piezas.push(p); else grupos.push({d: p.d, n: p.n, c: p.c, e: p.e, piezas: [p]});
  }
  const muros = [];
  for (const g of grupos) {
    const orden = g.piezas.sort((p, q) => p.s0 - q.s0);
    let actual = null;
    for (const p of orden) {
      if (actual && p.s0 - actual.s1 <= HUECO_MURO) { actual.s1 = Math.max(actual.s1, p.s1); continue; }
      if (actual) muros.push(actual);
      actual = {d: g.d, n: g.n, c: g.c, e: g.e, s0: p.s0, s1: p.s1};
    }
    if (actual) muros.push(actual);
  }
  return muros.map((m) => {
    const P = (s, o = 0) => ({x: m.d.x * s + m.n.x * (m.c + o), y: m.d.y * s + m.n.y * (m.c + o)});
    return {a: P(m.s0), b: P(m.s1), d: m.d, espesor: m.e, largo: m.s1 - m.s0, cara: (s, lado) => P(m.s0 + s, (lado * m.e) / 2)};
  });
}

// Las dos caras de cada muro lineal, fuera de las columnas, y su remate donde no llega a otro muro.
function dibujarMurosLineales(muros, columnas = []) {
  const prim = [];
  const contornos = columnas.map((c) => c.contorno).filter((P) => P?.length >= 3);
  for (const m of muros) {
    for (const lado of [1, -1]) {
      for (const [p, q] of tramosFuera(m.cara(0, lado), m.cara(m.largo, lado), contornos)) prim.push(line(L.MUROS_E, pt(p), pt(q)));
    }
    for (const s of [0, m.largo]) {
      const fin = m.cara(s, 0);
      const llega = muros.some((o) => o !== m && distSeg(fin, o.a, o.b) <= o.espesor / 2 + 0.05);
      if (llega) continue;
      for (const [p, q] of tramosFuera(m.cara(s, 1), m.cara(s, -1), contornos)) prim.push(line(L.MUROS_E, pt(p), pt(q)));
    }
  }
  return prim;
}

// Rasgos de cada tramo de muro (cara) para decidir si el ingeniero lo dibuja en la planta de
// cimentación. Los usa la regla de abajo y el modelo aprendido (aprendizaje/modelos.js, entrenado
// con scripts/agente/dataset-muros.mjs + entrenar-modelos.mjs). Todo en metros.
export const RASGOS_MURO = ["largo", "dBorde", "dEje", "inclinacion", "dColumna", "dExtremoColumna", "dColumneta", "posRelativa", "paralelos", "platea", "niveles", "area"];

// ¿La línea (a, b) es de un muro del perímetro o que sigue un eje? Se decide por el muro y no por la línea: sus dos caras y
// su remate van juntos o no van. El eje que solo lo cruza no cuenta (ILO 7: una cara suelta de 7.6 m en la cimentación).
function muroConCimiento({ejes, borde, muros}) {
  return (a, b) => {
    const m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, l = len(sub(b, a)) || 1;
    const suyos = muros.filter((t) => distSeg(m, t.a, t.b) <= t.espesor / 2 + 0.06);
    const t = suyos.find((x) => Math.abs(dot(sub(b, a), x.d)) / l > 0.98) ?? suyos[0];
    const c = t ? {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2} : m, d = t?.d ?? {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    return (borde.length >= 3 && distanciaAlBorde(c, borde) < 0.5)
      || ejes.some((e) => Math.abs(dot(d, e.u)) > 0.98 && Math.abs(dot(sub(c, e.p), {x: -e.u.y, y: e.u.x})) < 0.35);
  };
}

export function candidatosMuro({lectura, items, k = 1, tipo = "platea", niveles = 1}) {
  const columnas = lectura.columnas ?? [];
  const {geometria, tramos: muros, huella: borde} = murosDelEdificio({columnas, items, k});
  const ejes = (lectura.ejes ?? []).map((e) => { const v = sub(e.q, e.p), l = len(v) || 1; return {p: e.p, u: {x: v.x / l, y: v.y / l}}; });
  const alEje = (m) => Math.min(Infinity, ...ejes.map((e) => Math.abs(dot(sub(m, e.p), {x: -e.u.y, y: e.u.x}))));
  const xs = borde.map((q) => q.x), ys = borde.map((q) => q.y);
  const semiAncho = borde.length >= 3 ? Math.max(0.5, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2) : 1;
  const area = borde.length >= 3 ? Math.abs(borde.reduce((t, a, i) => { const b = borde[(i + 1) % borde.length]; return t + a.x * b.y - b.x * a.y; }, 0)) / 2 : 0;
  const centros = columnas.map((c) => ({x: c.x, y: c.y}));
  const columnetas = (lectura.columnetas ?? []).filter((c) => c.contorno?.length >= 3).map((c) => c.contorno.reduce((q, p) => ({x: q.x + p.x / c.contorno.length, y: q.y + p.y / c.contorno.length}), {x: 0, y: 0}));
  const segs = [];
  for (const g of geometria) {
    const lista = g.pts.slice(1).map((q, i) => [g.pts[i], q]);
    if (g.cerrada && g.pts.length > 2) lista.push([g.pts.at(-1), g.pts[0]]);
    for (const [a, b] of lista) if (len(sub(b, a)) >= 0.05) segs.push({a, b, g});
  }
  const dirs = segs.map(({a, b}) => { const v = sub(b, a), l = len(v) || 1; return {x: v.x / l, y: v.y / l}; });
  const enBordeRegla = (m) => borde.length >= 3 && distanciaAlBorde(m, borde) < 0.08;
  const llevaCimientoRegla = muroConCimiento({ejes, borde, muros});
  return segs.map(({a, b, g}, i) => {
    const m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, d = dirs[i];
    const inclinacion = ejes.length ? Math.min(...ejes.map((e) => Math.abs(e.u.x * d.y - e.u.y * d.x))) : 0;
    const dCol = (q) => (centros.length ? Math.min(...centros.map((c) => len(sub(q, c)))) : 10);
    const paralelos = segs.filter((o, j) => j !== i && Math.abs(dot(dirs[j], d)) > 0.99 && Math.abs(dot(sub(o.a, a), {x: -d.y, y: d.x})) <= 0.3
      && Math.max(dot(sub(o.a, a), d), dot(sub(o.b, a), d)) > 0 && Math.min(dot(sub(o.a, a), d), dot(sub(o.b, a), d)) < len(sub(b, a))).length;
    const dBorde = borde.length >= 3 ? distanciaAlBorde(m, borde) : 0;
    const rasgos = {
      largo: len(sub(b, a)), dBorde, dEje: Math.min(5, alEje(m)), inclinacion,
      dColumna: Math.min(10, dCol(m)), dExtremoColumna: Math.min(10, Math.min(dCol(a), dCol(b))),
      dColumneta: columnetas.length ? Math.min(10, ...columnetas.map((c) => distSeg(c, a, b))) : 10,
      posRelativa: Math.min(1, dBorde / semiAncho), paralelos: Math.min(4, paralelos),
      platea: tipo === "platea" ? 1 : 0, niveles: Number(niveles) || 1, area,
    };
    const regla = tipo === "platea" ? enBordeRegla(m) : llevaCimientoRegla(a, b);
    return {a, b, geometria: g, rasgos, regla};
  });
}

// Fachadas en volado: 3 o más columnetas alineadas fuera de las columnas (0.4 a 2.5 m), repartidas en al
// menos la mitad de ese lado (edificio de 9 niveles, pisos 2 a 8: 13 columnetas a 0.93 m del eje 3; el
// ingeniero lleva la losa hasta ahí). lectura: la de ese piso, con sus columnetas en una lista. Devuelve
// [{lado: "u0"|"u1"|"v0"|"v1", ancho (de la cara de las columnas a la cara exterior del muro), columnetas}].
export function fachadasEnVolado(lectura) {
  const lista = Array.isArray(lectura.columnetas) ? lectura.columnetas.filter((c) => c.contorno?.length >= 3) : [];
  const pts = (lectura.columnas ?? []).flatMap((c) => c.contorno ?? []);
  if (lista.length < 3 || pts.length < 3 || !lectura.ejes?.length) return [];
  const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
  const ext = (P, e) => { const s = P.map((p) => dot(p, e)); return [Math.min(...s), Math.max(...s)]; };
  const salen = [];
  for (const [n, e, t] of [["u", u, v], ["v", v, u]]) {
    const [e0, e1] = ext(pts, e), [t0, t1] = ext(pts, t);
    for (const [lado, fuera] of [["0", (c) => e0 - ext(c.contorno, e)[0]], ["1", (c) => ext(c.contorno, e)[1] - e1]]) {
      const cs = lista.filter((c) => { const d = fuera(c), m = dot(c, t); return d >= 0.4 && d <= 2.5 && m > t0 - 2.5 && m < t1 + 2.5; });
      if (cs.length < 3) continue;
      const ds = cs.map(fuera).sort((a, b) => a - b), medio = ds[ds.length >> 1];
      const fila = cs.filter((c) => Math.abs(fuera(c) - medio) <= 0.15), a = fila.map((c) => dot(c, t));
      if (fila.length < 3 || Math.max(...a) - Math.min(...a) < 0.5 * (t1 - t0)) continue;
      salen.push({lado: `${n}${lado}`, ancho: Math.round(medio * 20) / 20, columnetas: fila});
    }
  }
  return salen;
}

// Muros del edificio leídos de la arquitectura: la geometría de muros dentro de la
// huella de las columnas (sin puertas, muebles, textos ni ejes), los vanos de puerta
// cerrados como en el expediente, y los tramos de muro clasificados en exteriores
// (corte 2-2, o 1-1 si tienen puerta) e interiores (corte 3-3).
export function murosDelEdificio({columnas, items, k = 1, cerrarPuertas = true}) {
  const huella = huellaColumnas(columnas);
  const zona = huella.length >= 3 ? desplazarPoligono(huella, 0.15) : huella;
  const enMetros = (p) => ({x: p.x / k, y: p.y / k});
  const geometria = [], vigas = [], dePiso = [];
  for (const it of items) {
    if (it.tipo !== "linea" && it.tipo !== "poli") continue;
    if (CAPA_DE_PISO.test(it.capa) && it.puntos.length <= 5) { const pts = it.puntos.map(enMetros); if (pts.every((p) => dentroConvexo(p, zona))) dePiso.push({pts, cerrada: it.cerrada, capa: it.capa}); }
    if (CAPAS_NO_MURO_PLANTA.test(it.capa) || BLOQUES_NO_MURO.test(it.bloque ?? "")) continue;
    // Líneas de proyección ("LINEA PROY.": las dos caras de una viga del techo) no son un muro: leídas
    // como tal, ILO 7 y 8 daban el doble del cimiento de la planilla firmada. Van aparte (ver puentes).
    const proyeccion = /proy/i.test(it.capa ?? "");
    if (proyeccion && !cerrarPuertas) continue;
    const pts = it.puntos.map(enMetros);
    if (!pts.every((p) => dentroConvexo(p, zona))) continue;
    (proyeccion ? vigas : geometria).push({pts, cerrada: it.cerrada, capa: it.capa});
  }
  const puertas = items.filter((it) => it.tipo !== "texto" && /puerta|door/i.test(it.bloque ?? "")).flatMap((it) => (it.puntos ?? [it.centro]).map(enMetros)).filter((p) => dentroConvexo(p, zona));
  quitarEscaleras(geometria);
  const rayados = [], conPiso = geometria.slice();
  quitarTexturas(geometria, rayados);
  if (cerrarPuertas) geometria.push(...cerrarVanos(geometria, puertas));
  const leidos = conVanosBajoViga(sinAislados(sinPeldanos(tramosDeMuro(geometria)).filter((t) => t.espesor <= MURO_MAS_GRUESO), columnas), vigas.length ? tramosDeMuro([...geometria, ...vigas]) : [], columnas);
  const conMuros = sinBordesDePiso(leidos, conPiso), franjas = new Set(conMuros.filter((t) => esFranjaDelante(t, conMuros, huella)));
  // La franja delante de la fachada se aparta antes de unir caras: si no, la más larga se quedaba con el sitio del muro.
  const tramos = unMuroPorCimiento([...conMuros.filter((t) => !franjas.has(t)), ...murosEnCapaDePiso(dePiso, leidos, columnas, geometria)], huella);
  tramos.push(...murosQueLlenanHuecos(geometria, columnas, huella, tramos.map((t) => ({...t, exterior: distanciaAlBorde({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, huella) < 0.5}))));
  // Después de unir caras: los dos parapetos de una rampa doble van a 4 cm y son dos.
  const rampas = items.filter((it) => it.tipo === "texto" && /\bRAMPA\b/i.test(it.texto ?? "")).map((it) => enMetros(it.centro)).filter((p) => dentroConvexo(p, zona));
  const parapetos = parapetosDeRampa(geometria, rayados, rampas, tramos);
  // El pasamanos que corre pegado al parapeto (dos rayas a 0.10 m o menos) se leía como otro muro.
  const pasamanos = tramos.filter((t) => t.espesor <= 0.115 && parapetos.some((q) => Math.abs(dot(q.d, t.d)) > 0.99 && distSeg({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, q.a, q.b) < 0.2));
  if (parapetos.length) tramos.splice(0, tramos.length, ...tramos.filter((t) => !pasamanos.includes(t)), ...parapetos);
  // Lo que parecía muro y no lo es, con su motivo: nada desaparece de la lectura sin decirlo.
  const descartados = leidos.filter((t) => !conMuros.includes(t)).map((t) => ({...t, motivo: "junta de piso: las bruñas lo cruzan"})).concat(pasamanos.map((t) => ({...t, motivo: "pasamanos junto al parapeto de una rampa"})), [...franjas].map((t) => ({...t, motivo: "franja de acabado delante de la fachada (alféizar, jardinera o parasol)"})));
  const sospechosos = tramos.filter((t) => t.espesor >= 0.285 && t.espesor <= 0.35 && t.largo <= 2.6 && distanciaAlBorde({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, huella) >= 0.5);
  if (sospechosos.length) {
    // Dos pasos sueltos del tramo corto de una escalera (a 0.30 uno del otro) no son un muro de cabeza. Los peldaños se
    // buscan en todas las capas: suelen estar en una que no es de muros.
    const trazos = items.filter((it) => (it.tipo === "linea" || it.tipo === "poli") && it.puntos.length <= 5).map((it) => ({pts: it.puntos.map(enMetros), cerrada: it.cerrada})).filter((g) => g.pts.every((p) => dentroConvexo(p, zona)));
    const pasos = gruposDePeldanos(trazos).flat();
    for (const t of sospechosos) {
      const m = {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2};
      if (pasos.filter((x) => distSeg(m, x.a, x.b) < 1.6).length >= 4 || enFilaDePasos(t, m, trazos)) descartados.push({...tramos.splice(tramos.indexOf(t), 1)[0], motivo: "pasos de una escalera"});
    }
  }
  const ventanas = items.filter((it) => it.tipo === "texto" && /^\s*V-?\s?\d{1,3}\s*[´'`’]?\s*$/i.test(it.texto ?? "")).map((it) => enMetros(it.centro));
  // sinCimiento: se lee y sigue en el modelo, pero no lleva cimiento corrido. La mampara de vidrio, y en un patio techado
  // (solo pedazos de menos de 1.2 m junto a las columnas: la rejilla de un sumidero, un tablero) lo que quede.
  for (const t of tramos) if (esMampara(t, geometria, puertas, ventanas)) t.sinCimiento = "mampara";
  if (tramos.every((t) => t.largo < 1.2)) for (const t of tramos) t.sinCimiento = "pedazo suelto";
  const centroide = huella.reduce((acc, p) => ({x: acc.x + p.x / huella.length, y: acc.y + p.y / huella.length}), {x: 0, y: 0});
  for (const t of tramos) {
    const m = {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2};
    t.exterior = distanciaAlBorde(m, huella) < 0.5;
    t.conPuerta = puertas.some((p) => distSeg(p, t.a, t.b) < t.espesor / 2 + 0.25);
    t.corte = t.exterior ? (t.conPuerta ? 1 : 2) : 3;
    const n = {x: -t.d.y, y: t.d.x};
    t.adentro = dot(sub(centroide, m), n) >= 0 ? n : {x: -n.x, y: -n.y};
    if (!t.exterior && t.espesor <= 0.16 && rayados.some((r) => juntoARampa(t, r))) t.deRampa = true;
  }
  // El parapeto sigue en la misma recta más allá del rayado (las últimas bruñas del borde no entran en él): es el mismo.
  for (let sigue = true; sigue;) {
    const t = tramos.find((t) => !t.deRampa && !t.exterior && t.espesor <= 0.16 && rayados.some((r) => juntoARampa(t, r, 0.6)) && tramos.some((o) => o.deRampa && enLaMismaRecta(t, o)));
    if (t) t.deRampa = true; else sigue = false;
  }
  return {geometria, tramos, huella, centroide, puertas, descartados};
}

// Geometría de la arquitectura que sí es de un muro leído (sus caras, su remate) o un contorno cerrado de tabique bajo:
// lo demás (una línea suelta de piso, el filo de un equipo) no se calca en los planos de cimentación.
export function geometriaDeMuros(geometria, todos) {
  const tramos = todos.filter((t) => !t.sinCimiento || t.sinCimiento === "mampara");
  const deMuro = (a, b) => { const m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; const v = sub(b, a), l = len(v) || 1; return tramos.some((t) => { const c = Math.abs(dot(v, t.d)) / l; return (c > 0.98 || c < 0.1) && distSeg(m, t.a, t.b) <= t.espesor / 2 + 0.06; }); };
  return geometria.flatMap((g) => {
    const segs = g.pts.slice(1).map((q, i) => [g.pts[i], q]); if (g.cerrada && g.pts.length > 2) segs.push([g.pts.at(-1), g.pts[0]]);
    const si = segs.map(([a, b]) => len(sub(b, a)) < 0.02 || deMuro(a, b));
    // El contorno de un muro sigue por delante de la columna: si casi todo es muro, va entero.
    const largo = (xs) => xs.reduce((t, [a, b]) => t + len(sub(b, a)), 0);
    if (largo(segs.filter((_, i) => si[i])) >= 0.7 * largo(segs)) return [g];
    if (g.cerrada && /tabique|bajo|alfeiz|parapet/i.test(g.capa ?? "")) return [g];
    return segs.filter(([a, b], i) => si[i] && len(sub(b, a)) >= 0.02).map((pts) => ({pts, cerrada: false, capa: g.capa}));
  });
}

// Tramo de escalera cortado por su línea de rotura: los pasos van perdiendo largo y no forman un grupo, pero siguen a
// 0.25–0.32 uno del otro. Cuatro o más paralelos a esa distancia, a los dos lados de las supuestas caras.
function enFilaDePasos(t, m, trazos) {
  const n = {x: -t.d.y, y: t.d.x}, pos = [];
  for (const {pts} of trazos) {
    if (pts.length !== 2) continue;
    const [a, b] = pts, l = len(sub(b, a)); if (l < 0.5 || l > 3.5 || Math.abs(dot(sub(b, a), n)) > 0.02 * l) continue;
    const s = [dot(sub(a, m), t.d), dot(sub(b, m), t.d)].sort((p, q) => p - q), q = dot(sub(a, m), n);
    if (Math.abs(q) < 1.3 && Math.min(s[1], t.largo / 2) - Math.max(s[0], -t.largo / 2) > 0.5 * t.largo && !pos.some((x) => Math.abs(x - q) < 0.02)) pos.push(q);
  }
  pos.sort((p, q) => p - q);
  let fila = 1, mejor = 1;
  for (let i = 1; i < pos.length; i++) { const d = pos[i] - pos[i - 1]; fila = d >= 0.25 && d <= 0.32 ? fila + 1 : 1; mejor = Math.max(mejor, fila); }
  return mejor >= 4;
}

// Franja angosta pegada por fuera a la fachada (alféizar corrido, jardinera, parasol dibujado en planta): sus dos caras
// están a 0.05–0.12, por fuera de las columnas, y detrás va el muro de verdad o la columna. Es un acabado en volado: leída
// como muro daba un segundo cimiento al costado del primero (VINCHOS 11).
function esFranjaDelante(t, tramos, huella) {
  const m = {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, n = {x: -t.d.y, y: t.d.x};
  if (t.espesor > 0.12 || huella.length < 3 || dentroConvexo(m, huella) || distanciaAlBorde(m, huella) > 0.2) return false;
  return tramos.some((o) => { const d = Math.abs(dot(sub(o.a, m), n)); return o !== t && Math.abs(dot(o.d, t.d)) > 0.998 && d > 0.05 && d < 0.3 && o.espesor >= t.espesor - 0.01 && dentroConvexo({x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2}, huella); });
}

// Mampara de vidrio con su puerta (la fachada de una cafetería): sus dos caras están solo en capas de vidrio y se entra
// por ella. No es un muro de ladrillo: no lleva cimiento (los planos firmados de ILO 1 y 3 no lo dibujan ahí). La ventana
// sí se conserva, porque debajo va su alféizar: tiene el espesor del muro (0.13 o más) o su rótulo «V-30».
const CAPA_DE_VIDRIO = /glaz|vidrio|mampara|ventana|window|curt/i;
function esMampara(t, geometria, puertas, ventanas = []) {
  if (t.largo < 1.5 || t.espesor > 0.12 || ventanas.some((p) => distSeg(p, t.a, t.b) < 1) || !puertas.some((p) => distSeg(p, t.a, t.b) < t.espesor / 2 + 0.25)) return false;
  const l = len(sub(t.b, t.a)), d = {x: (t.b.x - t.a.x) / l, y: (t.b.y - t.a.y) / l}, n = {x: -d.y, y: d.x}, partes = {vidrio: [], otra: []};
  for (const g of geometria) {
    const P = g.cerrada ? [...g.pts, g.pts[0]] : g.pts;
    for (let i = 1; i < P.length; i++) {
      const a = sub(P[i - 1], t.a), b = sub(P[i], t.a);
      if (Math.abs(dot(a, n)) > t.espesor / 2 + 0.04 || Math.abs(dot(b, n)) > t.espesor / 2 + 0.04) continue;
      const [x, y] = [dot(a, d), dot(b, d)].sort((p, q) => p - q);
      if (y > 0 && x < l && y - x > 0.02) partes[CAPA_DE_VIDRIO.test(g.capa ?? "") ? "vidrio" : "otra"].push([Math.max(0, x), Math.min(l, y)]);
    }
  }
  const cubre = (lista) => { let h = 0, c = 0; for (const [x, y] of lista.sort((p, q) => p[0] - q[0])) if (y > h) { c += y - Math.max(h, x); h = y; } return c / l; };
  return cubre(partes.vidrio) > 0.7 && cubre(partes.otra) < 0.2;
}

// Borde de un piso con bruñas (patio techado, losa deportiva): el filo de la losa y su primera bruña parecen las dos
// caras de un muro. La diferencia es que las bruñas del otro sentido lo cruzan de lado a lado y siguen por el piso;
// a un muro de verdad el piso llega solo hasta su cara. Tres cruces o más a paso constante (0.50 a 2.50 m), al menos uno cada 3 m.
export function sinBordesDePiso(tramos, geometria) {
  const segs = geometria.flatMap((g) => { const l = g.pts.slice(1).map((q, i) => [g.pts[i], q]); if (g.cerrada && g.pts.length > 2) l.push([g.pts.at(-1), g.pts[0]]); return l; }).filter(([a, b]) => len(sub(b, a)) >= 0.05);
  return tramos.filter((t) => {
    if (t.largo < 3) return true;
    const n = {x: -t.d.y, y: t.d.x}, e = t.espesor / 2 - 0.02, largo = len(sub(t.b, t.a)), signo = dot(sub(t.b, t.a), t.d) < 0 ? -1 : 1, rectas = [];
    for (const [a, b] of segs) {
      if (Math.abs(dot(sub(b, a), t.d)) > 0.02 * len(sub(b, a))) continue;
      const s = dot(sub(a, t.a), t.d) * signo; if (s < 0.2 || s > largo - 0.2) continue;
      const r = [dot(sub(a, t.a), n), dot(sub(b, t.a), n)].sort((p, q) => p - q);
      if (r[1] < -e - 2 || r[0] > e + 2) continue;
      const recta = rectas.find((x) => Math.abs(x.s - s) < 0.02); if (recta) recta.r.push(r); else rectas.push({s, r: [r]});
    }
    // La bruña puede estar partida en cada loseta: sus pedazos seguidos son una sola línea.
    const cruza = ({r}) => {
      let hasta = null; const juntos = [];
      for (const [p, q] of r.sort((x, y) => x[0] - y[0])) { if (hasta && p <= hasta[1] + 0.03) hasta[1] = Math.max(hasta[1], q); else juntos.push(hasta = [p, q]); }
      return juntos.some(([p, q]) => p <= -e && q >= e && (q >= e + 0.6 || p <= -e - 0.6));
    };
    const cruces = rectas.filter(cruza).map((x) => x.s).sort((p, q) => p - q).filter((x, i, l) => !i || x - l[i - 1] > 0.05);
    const pasos = cruces.slice(1).map((x, i) => x - cruces[i]).sort((p, q) => p - q), paso = pasos[pasos.length >> 1];
    return cruces.length < 3 || cruces.length < largo / 3 || paso < 0.5 || paso > 2.5 || pasos.filter((x) => Math.abs(x - paso) < 0.1 * paso).length < 0.7 * pasos.length;
  });
}

// Dos muros paralelos a menos de esto (entre ejes) son el mismo: el parasol o el alféizar pegado a la cara de afuera
// y las dos caras de la ventana (VINCHOS 2, 10 y 11 contaban la fachada dos veces). Dos muros gemelos en una junta
// sísmica no llegan a tanto: 0.13 de ladrillo + 0.05 de junta.
const MISMO_MURO = 0.17;
export function unMuroPorCimiento(tramos, huella = []) {
  const fuera = (t) => Number(huella.length >= 3 && !dentroConvexo({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, huella)), fino = (t) => Number(t.espesor < 0.12);
  const quedan = [];
  for (const t of [...tramos].sort((p, q) => fuera(p) - fuera(q) || fino(p) - fino(q) || q.largo - p.largo)) {
    const n = {x: -t.d.y, y: t.d.x}, s = (p) => dot(sub(p, t.a), t.d), total = len(sub(t.b, t.a)), sentido = s(t.b) < 0 ? -1 : 1;
    let partes = [[0, total]];
    for (const u of quedan) {
      if (Math.abs(dot(u.d, t.d)) < 0.998 || Math.abs(dot(sub(u.a, t.a), n)) > MISMO_MURO || Math.abs(dot(sub(u.b, t.a), n)) > MISMO_MURO) continue;
      const [u0, u1] = [s(u.a) * sentido, s(u.b) * sentido].sort((p, q) => p - q);
      partes = partes.flatMap(([p, q]) => (u1 <= p || u0 >= q ? [[p, q]] : [[p, u0], [u1, q]].filter(([x, y]) => y > x)));
    }
    if (partes.length === 1 && partes[0][1] - partes[0][0] > total - 1e-6) { quedan.push(t); continue; }
    const en = (x) => ({x: t.a.x + t.d.x * x * sentido, y: t.a.y + t.d.y * x * sentido});
    for (const [p, q] of partes) if (q - p >= 0.4) quedan.push({...t, a: en(p), b: en(q), largo: q - p});
  }
  return quedan.sort((p, q) => q.largo - p.largo);
}

// Muro dibujado solo en la capa de pisos (el muro inclinado de ILO 6): la capa no dice que lo sea, pero dos caras a
// distancia de muro que van de una columna a otra, donde no hay otro muro, no son juntas de piso. Con el espesor de otro
// muro de la planta: la franja de piso de 0.22 en el pasillo abierto de ILO 7 no lo tiene.
const CAPA_DE_PISO = /pisos?$/i;
// También el paño corto (0.60 m o más) entre una columna y el poste cuadrado del mismo espesor que hace de jamba de la puerta
// (ILO 11: 1.28 m de muro y 0.80 de puerta en cada puesto; solo se leía la puerta).
const ladosDePoste = ({pts}) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
function murosEnCapaDePiso(dePiso, leidos, columnas, geometria = []) {
  if (!dePiso.length || dePiso.length > 4000 || columnas.length < 2) return [];
  const g = dePiso.slice(); quitarTexturas(g);
  const lados = (c) => c.contorno.map((p, i) => [p, c.contorno[(i + 1) % c.contorno.length]]);
  const llega = (p) => columnas.findIndex((c) => dentroPoligono(p, c.contorno) || lados(c).some(([a, b]) => distSeg(p, a, b) <= 0.3));
  const postes = geometria.filter((q) => (q.cerrada ? q.pts.length === 4 : q.pts.length === 5) && ladosDePoste(q).every((l) => l >= 0.1 && l <= 0.3));
  // Sin otro muro con qué comparar, los espesores del ladrillo en soga y en cabeza, con y sin tarrajeo.
  return tramosDeMuro(g, leidos.length ? leidos.map((u) => u.espesor) : [0.13, 0.15, 0.24, 0.27]).filter((t) => {
    if (t.largo < 0.6 || t.espesor < 0.12 || t.espesor > 0.29 || (leidos.length && !leidos.some((u) => Math.abs(u.espesor - t.espesor) <= 0.02))) return false;
    const i = llega(t.a), j = llega(t.b), alPoste = (p) => postes.some((c) => ladosDePoste(c).every((l) => Math.abs(l - t.espesor) <= 0.02) && Math.hypot(p.x - (c.pts[0].x + c.pts[2].x) / 2, p.y - (c.pts[0].y + c.pts[2].y) / 2) <= t.espesor);
    const deColumnaAColumna = t.largo >= 1.5 && i >= 0 && j >= 0 && i !== j;
    return (deColumnaAColumna || (i >= 0 && alPoste(t.b)) || (j >= 0 && alPoste(t.a))) && !leidos.some((u) => Math.abs(dot(u.d, t.d)) > 0.99 && Math.min(distSeg({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2}, u.a, u.b), distSeg({x: (u.a.x + u.b.x) / 2, y: (u.a.y + u.b.y) / 2}, t.a, t.b)) < 0.4);
  });
}

// Parapeto o pasamanos de una rampa: corre pegado al rayado de la rampa. No es un muro que llegue al terreno
// (VINCHOS 4: el ingeniero solo pone cimiento bajo los muros de fachada).
const enLaMismaRecta = (t, o) => Math.abs(dot(t.d, o.d)) > 0.998 && [o.a, o.b].every((p) => Math.abs(-(p.x - t.a.x) * t.d.y + (p.y - t.a.y) * t.d.x) < 0.06) && Math.min(...[t.a, t.b].flatMap((p) => [o.a, o.b].map((q) => len(sub(p, q))))) < 0.1;
function juntoARampa(t, r, m = 0.35) {
  const dentro = (p) => p.x > r.x0 - m && p.x < r.x1 + m && p.y > r.y0 - m && p.y < r.y1 + m;
  return dentro({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2});
}

// Parapetos dobles de una rampa en zigzag: entre dos rampas vecinas van dos muretes juntos (uno de cada una) con el
// pasamanos por fuera, y las seis u ocho líneas se leían como un solo muro de 0.43 m, que se descarta por grueso
// (VINCHOS 4: 30 parapetos de 4 m en la planilla firmada). Son dos caras largas a 0.09–0.17 m que empiezan o terminan juntas y
// no tienen otra raya en medio; el pasamanos no comparte punta con ellas.
// La rampa se conoce por su rayado o por su rótulo.
function parapetosDeRampa(geometria, rayados, rampas, leidos) {
  if (!rayados.length && !rampas.length) return [];
  const segs = [], salida = [];
  for (const g of geometria) for (let i = 1; i < g.pts.length + (g.cerrada ? 1 : 0); i++) {
    const a = g.pts[i - 1], b = g.pts[i % g.pts.length], l = len(sub(b, a));
    if (l < 1.5) continue;
    const d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, s = d.x < -1e-6 || (Math.abs(d.x) <= 1e-6 && d.y < 0) ? {a: b, b: a, d: {x: -d.x, y: -d.y}, l} : {a, b, d, l};
    if (rayados.some((r) => juntoARampa(s, r)) || rampas.some((q) => distSeg(q, s.a, s.b) < 1.3)) segs.push(s);
  }
  for (const s of segs) for (const o of segs) {
    const n = {x: -s.d.y, y: s.d.x}, e = dot(sub(o.a, s.a), n);
    if (e < 0.09 || e > 0.17 || dot(s.d, o.d) < 0.999) continue;
    const t0 = dot(sub(o.a, s.a), s.d), t1 = dot(sub(o.b, s.a), s.d), a = Math.max(0, t0), b = Math.min(s.l, t1);
    if (Math.min(Math.abs(t0), Math.abs(t1 - s.l)) > 0.05 || b - a < 0.8 * Math.max(s.l, o.l)) continue;
    if (segs.some((x) => { const h = dot(sub(x.a, s.a), n); return Math.abs(dot(x.d, s.d)) > 0.999 && h > 0.015 && h < e - 0.015 && dot(sub(x.b, s.a), s.d) > a && dot(sub(x.a, s.a), s.d) < b; })) continue;
    const p = (t) => ({x: s.a.x + s.d.x * t + n.x * e / 2, y: s.a.y + s.d.y * t + n.y * e / 2}), t = {a: p(a), b: p(b), d: s.d, largo: b - a, espesor: e, deRampa: true}, m = p((a + b) / 2);
    if (![...leidos, ...salida].some((q) => q.espesor > 0.115 && Math.abs(dot(q.d, t.d)) > 0.99 && distSeg(m, q.a, q.b) < 0.06)) salida.push(t);
  }
  return salida;
}

// Un muro de albañilería tarrajeado llega a 0.28–0.33 m (cabeza); dos trazos más separados son otra cosa (los
// pasamanos a los dos lados de una rampa en VINCHOS 4: 32 m de cimiento de más).
const MURO_MAS_GRUESO = 0.36;

// Un muro toca una columna u otro muro (hasta una puerta de por medio). Lo que queda suelto en medio de un
// ambiente es mobiliario o equipo (el vehículo de VINCHOS 9 salía como 7 m de cimiento), salvo que el grupo sume
// 10 m o más: eso ya son ambientes dentro de una nave (las oficinas de ILO 5, 19.5 m, a 4 m de las columnas).
export function sinAislados(tramos, columnas = []) {
  const LUZ = 1.3, segs = tramos.map((t) => [t.a, t.b]);
  const entre = ([a, b], [c, d]) => Math.min(distSeg(a, c, d), distSeg(b, c, d), distSeg(c, a, b), distSeg(d, a, b));
  const cruzan = ([a, b], [c, d]) => { const o = (p, q, r) => Math.sign(cruzZ(p, q, r)); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  const lados = columnas.flatMap((c) => c.contorno.map((p, i) => [p, c.contorno[(i + 1) % c.contorno.length]]));
  if (!lados.length) return tramos;
  const junto = (s, o) => cruzan(s, o) || entre(s, o) <= LUZ;
  const libres = new Set(tramos.map((_, i) => i)), quitar = new Set();
  while (libres.size) {
    const grupo = [libres.values().next().value]; libres.delete(grupo[0]);
    for (let n = 0; n < grupo.length; n++) for (const j of [...libres]) if (junto(segs[grupo[n]], segs[j])) { grupo.push(j); libres.delete(j); }
    if (grupo.reduce((t, i) => t + tramos[i].largo, 0) < 10 && !grupo.some((i) => lados.some((l) => junto(segs[i], l)))) grupo.forEach((i) => quitar.add(i));
  }
  return tramos.filter((_, i) => !quitar.has(i));
}
const cruzZ = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

// Un muro con vanos bajo su viga: el cimiento corre también bajo puertas y ventanas. El tramo que solo se ve
// con las líneas de la viga cuenta si al menos MURO_BAJO_VIGA de su largo es muro dibujado; una viga sin muro
// debajo no lleva cimiento. Conserva el espesor y el eje del muro. La viga sigue por varios paños: en los de los extremos
// (de columna a columna) sin nada de muro no se estira (el pasillo abierto de ILO 7 salía con una franja de cimiento).
const MURO_BAJO_VIGA = 0.3;
export function conVanosBajoViga(muros, conVigas, columnas = []) {
  let salida = muros;
  for (const v of conVigas) {
    const l = len(sub(v.b, v.a)); if (!(l > 0.3)) continue;
    const d = {x: (v.b.x - v.a.x) / l, y: (v.b.y - v.a.y) / l}, n = {x: -d.y, y: d.x};
    const s = (p) => dot(sub(p, v.a), d), t = (p) => Math.abs(dot(sub(p, v.a), n));
    const bajo = salida.filter((m) => Math.abs(dot(m.d, n)) < 0.02 && t(m.a) < 0.3 && t(m.b) < 0.3 && Math.max(s(m.a), s(m.b)) > 0.05 && Math.min(s(m.a), s(m.b)) < l - 0.05);
    if (!bajo.length) continue;
    const partes = bajo.map((m) => [Math.min(s(m.a), s(m.b)), Math.max(s(m.a), s(m.b))]).sort((p, q) => p[0] - q[0]);
    let cubre = 0, hasta = 0;
    for (const [p, q] of partes) { const i = Math.max(p, hasta), f = Math.min(q, l); if (f > i) { cubre += f - i; hasta = f; } }
    if (cubre < MURO_BAJO_VIGA * l || cubre > l - 0.05) continue;
    const guia = bajo.reduce((m, x) => (x.largo > m.largo ? x : m)), muro0 = partes[0][0], muro1 = Math.max(...partes.map((p) => p[1]));
    const cruza = columnas.map((c) => c.contorno ?? []).filter((P) => P.length >= 3 && Math.min(...P.map((p) => dot(sub(p, v.a), n))) < 0.3 && Math.max(...P.map((p) => dot(sub(p, v.a), n))) > -0.3)
      .map((P) => [Math.min(...P.map(s)), Math.max(...P.map(s))]);
    const s0 = Math.max(Math.min(0, muro0), ...cruza.filter((c) => c[1] <= muro0 + 0.3).map((c) => Math.min(c[1], muro0))), s1 = Math.min(Math.max(l, muro1), ...cruza.filter((c) => c[0] >= muro1 - 0.3).map((c) => Math.max(c[0], muro1)));
    const g0 = s(guia.a), signo = dot(guia.d, d) > 0 ? 1 : -1, en = (x) => ({x: guia.a.x + guia.d.x * (x - g0) * signo, y: guia.a.y + guia.d.y * (x - g0) * signo});
    const [a, b] = signo > 0 ? [en(s0), en(s1)] : [en(s1), en(s0)];
    salida = [...salida.filter((m) => !bajo.includes(m)), {...guia, a, b, largo: s1 - s0}];
  }
  return salida;
}

// Huellas de escalera leídas como muros: 3 o más franjas cortas paralelas, del mismo largo y del ancho de
// una huella (0.22–0.35 m), una junto a otra. No llevan cimiento (ILO 4 rotulaba «Cimiento corrido» en ellas).
export function sinPeldanos(tramos) {
  // También las franjas de 0.08–0.12 entre la nariz de un paso y el siguiente (VINCHOS 4: 80 franjas de
  // 0.10 salían como 160 m de cimiento); por ser del espesor de un tabique, hacen falta 5 y muy juntas.
  const delgado = (t) => t.espesor >= 0.08 && t.espesor <= 0.12;
  const es = (t) => (delgado(t) || (t.espesor >= 0.22 && t.espesor <= 0.35)) && t.largo >= 0.8 && t.largo <= 2.6;
  const centro = (t) => ({x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2});
  const juntas = (p, q) => {
    const d = sub(centro(q), centro(p)), n = {x: -p.d.y, y: p.d.x};
    return Math.abs(dot(p.d, q.d)) > 0.999 && Math.abs(p.largo - q.largo) < 0.1 && Math.abs(dot(d, p.d)) < 0.15 && Math.abs(dot(d, n)) > 0.1 && Math.abs(dot(d, n)) < (delgado(p) ? 0.4 : 0.75) && delgado(p) === delgado(q);
  };
  const cand = tramos.filter(es), quitar = new Set();
  for (const t of cand) {
    if (quitar.has(t)) continue;
    const grupo = [t];
    for (let i = 0; i < grupo.length; i++) for (const o of cand) if (!grupo.includes(o) && juntas(grupo[i], o)) grupo.push(o);
    if (grupo.length >= (delgado(t) ? 5 : 3)) grupo.forEach((g) => quitar.add(g));
  }
  return quitar.size ? tramos.filter((t) => !quitar.has(t)) : tramos;
}

// Texturas de piso dibujadas con líneas sueltas (no son muros): el rayado de una rampa (8 o más trazos del
// mismo largo, alineados y a no más de 0.20 m, VINCHOS 4) y las juntas de las losetas (el mismo trazo
// repetido en cuadrícula, 4 filas x 4 columnas o más, o pares de líneas a paso constante, VINCHOS 12). Se quitan de la geometría.
// rayados: arreglo donde dejar la caja de cada rayado de rampa.
export function quitarTexturas(geometria, rayados = null) {
  const grupos = new Map(), quitar = new Set();
  geometria.forEach((g, i) => {
    if (g.pts.length !== 2) return;
    const [a, b] = g.pts, l = len(sub(b, a));
    if (l < 0.2) return;
    let ang = Math.atan2(b.y - a.y, b.x - a.x); if (ang < -1e-3) ang += Math.PI; if (ang > Math.PI - 1e-3) ang -= Math.PI;
    const u = {x: Math.cos(ang), y: Math.sin(ang)}, m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    const clave = `${Math.round(ang * 50)}:${Math.round(l * 50)}`;
    (grupos.get(clave) ?? grupos.set(clave, []).get(clave)).push({i, s: dot(m, u), n: dot(m, {x: -u.y, y: u.x})});
  });
  const distintos = (v) => [...v].sort((p, q) => p - q).filter((x, i, l) => i === 0 || x - l[i - 1] > 0.05).length;
  // Las caras de muros repetidos a paso constante (los puestos iguales de ILO 11) también forman cuadrícula, pero sus líneas
  // van en haces del ancho de un muro (0.08–0.30 m) y separados; las losetas van sueltas o de corrido.
  const sonMuros = (v) => {
    const haces = [];
    for (const n of [...v].sort((p, q) => p - q)) { const u = haces.at(-1); if (u && n - u[1] <= 0.35) u[1] = n; else haces.push([n, n]); }
    return haces.length >= 2 && haces.every(([a, b]) => b - a >= 0.08 && b - a <= 0.3);
  };
  for (const g of grupos.values()) {
    if (g.length < 8 || sonMuros(g.map((x) => x.n))) continue;
    if (g.length >= 24 && distintos(g.map((x) => x.s)) >= 4 && distintos(g.map((x) => x.n)) >= 4) { g.forEach((x) => quitar.add(x.i)); continue; }
    const filas = new Map();
    for (const x of g) { const k = Math.round(x.s / 0.1); (filas.get(k) ?? filas.set(k, []).get(k)).push(x); }
    for (const f of filas.values()) {
      f.sort((p, q) => p.n - q.n);
      // Junta larga: pares de líneas a no más de 3 cm, 5 o más y a paso constante.
      const pares = [];
      for (const x of f) { if (pares.length && x.n - pares.at(-1) <= 0.03) continue; pares.push(x.n); }
      const pasos = pares.slice(1).map((v, i) => v - pares[i]);
      if (pares.length >= 5 && f.length >= 1.6 * pares.length && Math.max(...pasos) - Math.min(...pasos) < 0.05) { f.forEach((x) => quitar.add(x.i)); continue; }
      for (let i = 0; i < f.length;) {
        let j = i + 1;
        while (j < f.length && f[j].n - f[j - 1].n <= 0.2) j++;
        if (j - i >= 8 && f[j - 1].n - f[i].n >= 0.35) {
          f.slice(i, j).forEach((x) => quitar.add(x.i));
          const ps = f.slice(i, j).flatMap((x) => geometria[x.i].pts), xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
          // Una rampa mide al menos 0.90 m de ancho y 1.5 m de largo; menos que eso es un achurado.
          const caja = {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)}, w = caja.x1 - caja.x0, h = caja.y1 - caja.y0;
          if (Math.min(w, h) >= 0.9 && Math.max(w, h) >= 1.5) rayados?.push(caja);
        }
        i = j;
      }
    }
  }
  if (quitar.size) geometria.splice(0, geometria.length, ...geometria.filter((_, i) => !quitar.has(i)));
  return quitar.size;
}

// Peldaños de escalera (no son muros): 5 o más trazos rectos paralelos del mismo largo,
// espaciados con regularidad entre 0.20 y 0.35 m (huella). Se quitan de la geometría.
export function quitarEscaleras(geometria) {
  const quitar = new Set(gruposDePeldanos(geometria).flat().map((x) => x.i));
  const quedan = geometria.filter((_, i) => !quitar.has(i));
  geometria.length = 0;
  geometria.push(...quedan);
  return quitar.size;
}

const MAX_PELDANOS = 18;
const CAPAS_MUEBLE = /mobil|amobl|mueble|equip|sanit|aparato|vegeta|jard/i;
// Grupos de peldaños: cada grupo es un tramo de escalera ([{i, a, b, l, d}]).
export function gruposDePeldanos(geometria) {
  // Un peldaño es un trazo recto o una huella rectangular angosta (0.20–0.35 de fondo), tomada
  // por su eje largo (módulo 1: cada huella es una polilínea de 4 vértices).
  const comoTrazo = (g) => {
    if (g.pts.length === 2 && !g.cerrada) return g.pts;
    let pts = g.pts;
    if (pts.length === 5 && len(sub(pts[0], pts[4])) < 1e-6) pts = pts.slice(0, 4);
    if (pts.length !== 4) return null;
    const l0 = len(sub(pts[1], pts[0])), l1 = len(sub(pts[2], pts[1]));
    const [corto, largoLado] = l0 < l1 ? [l0, 1] : [l1, 0];
    if (corto < 0.2 || corto > 0.35 || Math.abs(dot(sub(pts[1], pts[0]), sub(pts[2], pts[1]))) > 1e-3 * l0 * l1) return null;
    const mid = (p, q) => ({x: (p.x + q.x) / 2, y: (p.y + q.y) / 2});
    return largoLado === 1 ? [mid(pts[0], pts[1]), mid(pts[2], pts[3])] : [mid(pts[1], pts[2]), mid(pts[3], pts[0])];
  };
  const segs = geometria.map((g, i) => ({i, pts: comoTrazo(g)})).filter((x) => x.pts).map(({i, pts}) => {
    const [a, b] = pts, l = len(sub(b, a));
    return {i, a, b, l, d: l ? {x: (b.x - a.x) / l, y: (b.y - a.y) / l} : null};
  }).filter((s) => s.d && s.l >= 0.6 && s.l <= 3.5);
  const usados = new Set(), grupos = [];
  for (const s of segs) {
    if (usados.has(s.i)) continue;
    const n = {x: -s.d.y, y: s.d.x};
    let grupo = segs.filter((o) => !usados.has(o.i) && Math.abs(dot(o.d, s.d)) > 0.999 && Math.abs(o.l - s.l) < 0.05
      && Math.abs(dot(sub({x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2}, {x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2}), s.d)) < 0.1);
    if (grupo.length < 5) continue;
    // Solo la fila seguida de este trazo: otra línea igual a varios metros no es de la misma escalera.
    const en = (o) => dot(sub(o.a, s.a), n), orden = [...grupo].sort((p, q) => en(p) - en(q)), yo = orden.indexOf(s);
    let i0 = yo, i1 = yo; while (i0 > 0 && en(orden[i0]) - en(orden[i0 - 1]) < 1) i0--; while (i1 < orden.length - 1 && en(orden[i1 + 1]) - en(orden[i1]) < 1) i1++;
    grupo = orden.slice(i0, i1 + 1); if (grupo.length < 5) continue;
    const pos = [...new Set(grupo.map((o) => Math.round(dot(sub(o.a, s.a), n) * 1000) / 1000))].sort((x, y) => x - y);
    const pasos = pos.slice(1).map((p, j) => p - pos[j]).filter((x) => x > 0.05);
    const regulares = pasos.filter((x) => x >= 0.2 && x <= 0.35);
    // Más de 17 contrapasos seguidos no es un tramo de escalera (RNE A.010: pide descanso): son filas de mesas o butacas.
    if (pasos.filter((x) => x < 0.6).length + 1 > MAX_PELDANOS) continue;
    if (regulares.length >= 4 && regulares.length >= pasos.length * 0.7) { grupo.forEach((o) => usados.add(o.i)); grupos.push(grupo); }
  }
  return grupos;
}

// Pasos numerados por el arquitecto (1, 2, 3… cada 0.25–0.35 m): cada fila seguida es un tramo. Dicen cuántos tramos y
// pasos hay aunque sus líneas estén cortadas por la rotura o repartidas en capas (ILO 2, 3 y 4: de 3 tramos se veía uno).
export function numerosDePeldano(items, k = 1, zona = null) {
  const n = items.filter((it) => it.tipo === "texto" && /^\s*\d{1,2}\s*$/.test(it.texto ?? "")).map((it) => ({n: Number(it.texto), x: it.centro.x / k, y: it.centro.y / k})).filter((p) => p.n > 0 && (!zona || dentroConvexo(p, zona)));
  const filas = [], usados = new Set();
  for (const p of [...n].sort((a, b) => a.n - b.n)) {
    if (usados.has(p)) continue;
    const fila = [p]; let d = null;
    for (;;) {
      const a = fila.at(-1), sig = n.filter((q) => !usados.has(q) && q.n === a.n + 1).map((q) => ({q, l: len(sub(q, a))})).filter(({q, l}) => l >= 0.18 && l <= 0.42 && (!d || Math.abs(dot(sub(q, a), d)) > 0.9 * l && dot(sub(q, a), d) > 0)).sort((s, t) => s.l - t.l)[0];
      if (!sig) break;
      d ??= {x: (sig.q.x - a.x) / sig.l, y: (sig.q.y - a.y) / sig.l}; fila.push(sig.q);
    }
    if (fila.length < 4) continue;
    fila.forEach((q) => usados.add(q));
    const l = len(sub(fila.at(-1), fila[0])) || 1;
    filas.push({desde: fila[0].n, hasta: fila.at(-1).n, puntos: fila, d: {x: (fila.at(-1).x - fila[0].x) / l, y: (fila.at(-1).y - fila[0].y) / l}, paso: l / (fila.length - 1)});
  }
  return filas;
}

// Caja del tramo numerado: a lo largo, sus números más medio paso; a lo ancho, las líneas de sus pasos (o 1.20 m).
function tramoNumerado(f, geometria, u, v) {
  const n = {x: -f.d.y, y: f.d.x}, p0 = f.puntos[0], largo = f.paso * (f.puntos.length - 1), lados = [];
  for (const {pts} of geometria) for (let i = 1; i < pts.length; i++) {
    const a = sub(pts[i - 1], p0), b = sub(pts[i], p0), l = len(sub(b, a)); if (l < 0.8 || l > 3.5 || Math.abs(dot(sub(b, a), n)) < 0.99 * l) continue;
    const s = dot(a, f.d), t = [dot(a, n), dot(b, n)].sort((x, y) => x - y);
    if (s > -f.paso && s < largo + f.paso && t[0] < 0.15 && t[1] > -0.15) lados.push(t);
  }
  // El ancho que más se repite entre sus pasos.
  const veces = (t) => lados.filter((o) => Math.abs(o[0] - t[0]) < 0.06 && Math.abs(o[1] - t[1]) < 0.06).length, [a, b] = [...lados].sort((x, y) => veces(y) - veces(x))[0] ?? [-0.6, 0.6];
  const ps = [[-f.paso / 2, a], [largo + f.paso / 2, a], [largo + f.paso / 2, b], [-f.paso / 2, b]].map(([s, t]) => ({x: p0.x + f.d.x * s + n.x * t, y: p0.y + f.d.y * s + n.y * t}));
  const us = ps.map((p) => dot(p, u)), vs = ps.map((p) => dot(p, v));
  return {u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), marchaU: Math.abs(dot(f.d, u)) > 0.7,
    tramos: [{peldanos: f.puntos.length - 1, huella: Math.round(f.paso * 100) / 100, ancho: Math.round((b - a) * 100) / 100, desde: f.desde, hasta: f.hasta}], finales: [{desde: f.desde, u: dot(f.puntos.at(-1), u), v: dot(f.puntos.at(-1), v)}]};
}

// Huellas de escalera en la planta (en metros), para dejar su vacío en la losa: cada tramo es
// la caja de sus peldaños; tramos a menos de 1.6 m (escalera en U, ida y vuelta) son una sola
// escalera; el descanso se suma alargando la caja 1.20 m en el sentido de la marcha, hasta
// donde termina la losa. Devuelve [{u0, u1, v0, v1}] en las direcciones u (eje x local) y v.
// hermana: si la planta no la dibuja, buscarla en las plantas sin ejes del mismo edificio; sale con su `supuesto`.
export function escalerasEnPlanta({columnas, items, k = 1, hermana = true}, u = {x: 1, y: 0}) {
  const huella = huellaColumnas(columnas);
  if (huella.length < 3) return [];
  const zona = desplazarPoligono(huella, 0.15);
  const geometria = [];
  for (const it of items) {
    if ((it.tipo !== "linea" && it.tipo !== "poli") || CAPAS_MUEBLE.test(it.capa ?? "") || BLOQUES_NO_MURO.test(it.bloque ?? "")) continue;
    const pts = it.puntos.map((p) => ({x: p.x / k, y: p.y / k}));
    if (pts.length <= 5 && pts.every((p) => dentroConvexo(p, zona))) geometria.push({pts, cerrada: it.cerrada});
  }
  const v = {x: -u.y, y: u.x};
  let numeros = numerosDePeldano(items, k, zona), supuesto = null;
  const caja = (grupo) => {
    const ps = grupo.flatMap((s) => [s.a, s.b]);
    const us = ps.map((p) => dot(p, u)), vs = ps.map((p) => dot(p, v));
    // Sentido de la marcha: perpendicular a los peldaños.
    const marchaU = Math.abs(dot(grupo[0].d, u)) < 0.5;
    // El tramo: peldaños, huella (separación entre peldaños) y ancho (largo del peldaño).
    const n = {x: -grupo[0].d.y, y: grupo[0].d.x};
    const pos = [...new Set(grupo.map((s) => Math.round(dot(s.a, n) * 1000) / 1000))].sort((x, y) => x - y);
    const pasos = pos.slice(1).map((p, j) => p - pos[j]).filter((x) => x >= 0.2 && x <= 0.35).sort((x, y) => x - y);
    const tramo = {peldanos: pos.length, huella: pasos.length ? Math.round(pasos[Math.floor(pasos.length / 2)] * 100) / 100 : 0.3, ancho: Math.round(grupo[0].l * 100) / 100};
    return {u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), marchaU, tramos: [tramo]};
  };
  let cajas = [...numeros.map((f) => tramoNumerado(f, geometria, u, v)), ...gruposDePeldanos(geometria).map(caja)
    // El tramo cuyos pasos están numerados ya se contó con sus números.
    .filter((c) => !numeros.some((f) => f.puntos.filter((p) => { const a = dot(p, u), b = dot(p, v); return a > c.u0 - 0.35 && a < c.u1 + 0.35 && b > c.v0 - 0.35 && b < c.v1 + 0.35; }).length >= 2))];
  // La planta usada no dibuja escalera: se busca en las plantas sin ejes del mismo edificio, puestas encima por sus columnas.
  if (!cajas.length && hermana) {
    const filas = numerosDePeldano(items, k), otra = filas.length ? escaleraDePlantaHermana({filas, columnas, contornos: contornosDeColumna(items, k), dentro: (p) => dentroConvexo(p, zona)}) : null;
    if (otra) {
      const suya = [];
      for (const it of items) {
        if (it.tipo !== "linea" && it.tipo !== "poli" || it.puntos.length > 5) continue;
        const pts = it.puntos.map((p) => ({x: p.x / k - otra.dx, y: p.y / k - otra.dy}));
        if (pts.every((p) => dentroConvexo(p, zona))) suya.push({pts, cerrada: it.cerrada});
      }
      numeros = otra.filas;
      cajas = numeros.map((f) => tramoNumerado(f, suya, u, v));
      supuesto = `SUPUESTO: la planta usada no dibuja la escalera. La tomé de otra planta de la arquitectura sin ejes${otra.veces > 1 ? ` (piso que se repite ${otra.veces} veces)` : ""}, puesta encima por sus columnas: coinciden ${otra.coinciden} de ${otra.de}. Confirma su sitio.`;
    }
  }
  // Tramos vecinos: una sola escalera.
  const cerca = (a, b) => Math.max(a.u0 - b.u1, b.u0 - a.u1, 0) < 1.6 && Math.max(a.v0 - b.v1, b.v0 - a.v1, 0) < 1.6;
  for (let cambio = true; cambio;) {
    cambio = false;
    for (let i = 0; i < cajas.length && !cambio; i++) for (let j = i + 1; j < cajas.length && !cambio; j++) {
      if (!cerca(cajas[i], cajas[j])) continue;
      const a = cajas[i], b = cajas[j];
      cajas[i] = {u0: Math.min(a.u0, b.u0), u1: Math.max(a.u1, b.u1), v0: Math.min(a.v0, b.v0), v1: Math.max(a.v1, b.v1), marchaU: a.marchaU, tramos: [...a.tramos, ...b.tramos], ...(a.finales && b.finales ? {finales: [...a.finales, ...b.finales]} : {})};
      cajas.splice(j, 1);
      cambio = true;
    }
  }
  const [hu0, hu1] = [Math.min(...huella.map((p) => dot(p, u))), Math.max(...huella.map((p) => dot(p, u)))];
  const [hv0, hv1] = [Math.min(...huella.map((p) => dot(p, v))), Math.max(...huella.map((p) => dot(p, v)))];
  // Con los pasos numerados se sabe dónde está el descanso: donde termina cada tramo menos el último. Por el lado en que la
  // escalera llega al piso no hay descanso que sumar (en el edificio de referencia el vacío pasaba por encima de la viga).
  const alarga = ({finales, tramos}, e, a, b) => {
    // Solo en la escalera traída de otra planta: en las de su propia planta el despacho deja libre también la llegada (con el
    // recorte, la losa de VINCHOS 5 se alejaba de su planilla: 494.6 → 511.6 m² contra 460.1).
    if (!supuesto || !finales || tramos.length < 2) return [1.2, 1.2];
    const fin = [...finales].sort((x, y) => x.desde - y.desde).slice(0, -1).map((q) => q[e] - a < b - q[e]);
    return [fin.includes(true) ? 1.2 : 0, fin.includes(false) ? 1.2 : 0];
  };
  return cajas.map((c) => {
    const [a, b] = c.marchaU ? alarga(c, "u", c.u0, c.u1) : alarga(c, "v", c.v0, c.v1), {finales, ...resto} = c,
      // Lado (0 o 1, sobre la marcha) por el que llega al piso: el contrario al del descanso. null si no se sabe.
      eje = c.marchaU ? "u" : "v", m = (c[`${eje}0`] + c[`${eje}1`]) / 2, lados = finales && c.tramos.length > 1 ? [...new Set([...finales].sort((x, y) => x.desde - y.desde).slice(0, -1).map((q) => (q[eje] < m ? 0 : 1)))] : [],
      base = {...resto, llegada: lados.length === 1 ? 1 - lados[0] : null, ...(supuesto ? {supuesto} : {})};
    return c.marchaU ? {...base, u0: Math.max(hu0, c.u0 - a), u1: Math.min(hu1, c.u1 + b)} : {...base, v0: Math.max(hv0, c.v0 - a), v1: Math.min(hv1, c.v1 + b)};
  });
}

// Vanos de puerta: dos caras de muro alineadas con un hueco de 0.5–1.6 m donde hay
// una puerta se unen con una línea (el cimiento corrido pasa por debajo de la puerta).
function cerrarVanos(geometria, puertas) {
  if (!puertas.length) return [];
  const segs = [];
  for (const g of geometria) {
    const n = g.pts.length - 1 + (g.cerrada ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = g.pts[i], b = g.pts[(i + 1) % g.pts.length], l = len(sub(b, a));
      if (l >= 0.1) segs.push({a, b, l, d: {x: (b.x - a.x) / l, y: (b.y - a.y) / l}});
    }
  }
  const nuevas = [];
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], o = segs[j];
      if (Math.abs(dot(s.d, o.d)) < 0.9995) continue;
      const nrm = {x: -s.d.y, y: s.d.x};
      if (Math.abs(dot(sub(o.a, s.a), nrm)) > 0.01) continue;
      // Extremos enfrentados a lo largo de la recta.
      const ts = [dot(sub(s.a, s.a), s.d), s.l].sort((x, y) => x - y);
      const to = [dot(sub(o.a, s.a), s.d), dot(sub(o.b, s.a), s.d)].sort((x, y) => x - y);
      const [g0, g1] = ts[1] <= to[0] ? [ts[1], to[0]] : to[1] <= ts[0] ? [to[1], ts[0]] : [null, null];
      if (g0 === null || g1 - g0 < 0.5 || g1 - g0 > 1.6) continue;
      const P = (t) => ({x: s.a.x + s.d.x * t, y: s.a.y + s.d.y * t});
      const hayPuerta = puertas.some((p) => { const t = dot(sub(p, s.a), s.d); return t > g0 && t < g1 && Math.abs(dot(sub(p, s.a), nrm)) < 0.35; });
      if (!hayPuerta) continue;
      // Que el hueco no esté ya cerrado por otra cara.
      if (segs.some((x) => Math.abs(dot(x.d, s.d)) > 0.9995 && distSeg(P((g0 + g1) / 2), x.a, x.b) < 0.01)) continue;
      if (nuevas.some((x) => distSeg(P((g0 + g1) / 2), x.pts[0], x.pts[1]) < 0.01)) continue;
      nuevas.push({pts: [P(g0), P(g1)], cerrada: false});
    }
  }
  return nuevas;
}

// Capas y bloques que no son muro en una planta de arquitectura.
// También las capas de instalaciones, mobiliario y pisos (nombres AIA: P-SANR-FIXT, Q-SPCQ, A-FLOR-PATT…,
// y de despacho: AMOBLADO, AGUA FRIA): no son muros y, como se calcaban, llenaban la cimentación
// y la tabiquería de aparatos sanitarios y muebles. "LINEA PROY." se queda: medido, marca caras
// del edificio que el ingeniero sí dibuja (quitarla baja la cimentación de ilo 02 y 04).
const CAPAS_NO_MURO_PLANTA = /barand|escaler|grada|pelda|mobil|mobi(-|_|\b)|amobl|equip|mueble|texto|text|cota|acot|dim|eje|axis|grid|corte|proyecc|piso|area|achur|hatch|textur|tablero|indicador|cuadro|fachada|puerta|door|aparato|sanit|vano|col|estruc|nivel|^E-|^[PMQ]-|-(FURN|FIXT|EQPM|PATT)\b|agua|desag|electr|instal|(^|_)pers\b|vegeta|arbol|jard/i;
const BLOQUES_NO_MURO = /puerta|door|ventana|window|mueble|mobil|equip|sanit|aparato|inodoro|lavat/i;

// Partes del segmento a–b que quedan fuera de todos los polígonos (convexos o no).
export function tramosFuera(a, b, poligonos) {
  const d = {x: b.x - a.x, y: b.y - a.y}, ts = [0, 1];
  const dentro = (p, P) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) r = !r; return r; };
  for (const P of poligonos) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], e = {x: q.x - p.x, y: q.y - p.y}, den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p.x - a.x) * e.y - (p.y - a.y) * e.x) / den, s = ((p.x - a.x) * d.y - (p.y - a.y) * d.x) / den;
    if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const en = (t) => ({x: a.x + d.x * t, y: a.y + d.y * t}), out = [];
  for (let i = 1; i < ts.length; i++) {
    if (ts[i] - ts[i - 1] < 1e-6) continue;
    const m = en((ts[i] + ts[i - 1]) / 2);
    if (poligonos.some((P) => dentro(m, P))) continue;
    // Une con el tramo anterior si son contiguos (cruce sin entrar).
    if (out.length && Math.abs(out.at(-1).t1 - ts[i - 1]) < 1e-9) out.at(-1).t1 = ts[i]; else out.push({t0: ts[i - 1], t1: ts[i]});
  }
  return out.map((o) => [en(o.t0), en(o.t1)]);
}

function dentroConvexo(p, poligono) {
  if (poligono.length < 3) return true;
  let signo = 0;
  for (let i = 0; i < poligono.length; i++) {
    const a = poligono[i], b = poligono[(i + 1) % poligono.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-9) continue;
    if (!signo) signo = Math.sign(c); else if (Math.sign(c) !== signo) return false;
  }
  return true;
}

const distanciaAlBorde = (p, poligono) => Math.min(...poligono.map((a, i) => distSeg(p, a, poligono[(i + 1) % poligono.length])));

// Tramos de muro a partir de la geometría: dos caras paralelas (±3°) separadas 8–45 cm
// que comparten al menos 40 cm. Devuelve el eje del muro (a, b), su dirección y espesor.
export function tramosDeMuro(geometria, espesores = []) {
  const segs = [];
  for (const g of geometria) {
    const n = g.pts.length - 1 + (g.cerrada ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = g.pts[i], b = g.pts[(i + 1) % g.pts.length], l = len(sub(b, a));
      if (l >= 0.4) segs.push({a, b, l, d: {x: (b.x - a.x) / l, y: (b.y - a.y) / l}});
    }
  }
  const tramos = [];
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i], o = segs[j];
      if (Math.abs(dot(s.d, o.d)) < Math.cos((3 * Math.PI) / 180)) continue;
      const nrm = {x: -s.d.y, y: s.d.x};
      const e = dot(sub(o.a, s.a), nrm);
      if (Math.abs(e) < 0.08 || Math.abs(e) > 0.45) continue;
      const t0 = Math.max(0, Math.min(dot(sub(o.a, s.a), s.d), dot(sub(o.b, s.a), s.d)));
      const t1 = Math.min(s.l, Math.max(dot(sub(o.a, s.a), s.d), dot(sub(o.b, s.a), s.d)));
      if (t1 - t0 < 0.4) continue;
      const base = {x: s.a.x + nrm.x * e / 2, y: s.a.y + nrm.y * e / 2};
      tramos.push({a: {x: base.x + s.d.x * t0, y: base.y + s.d.y * t0}, b: {x: base.x + s.d.x * t1, y: base.y + s.d.y * t1}, d: s.d, largo: t1 - t0, espesor: Math.abs(e)});
    }
  }
  // Un muro se ve varias veces (tarrajeo, caras repetidas): se queda el tramo más largo de cada grupo.
  // Entre dos del mismo largo manda el que tiene espesor de muro (≤ 0.29) y no el que va de la viga a la otra cara.
  const deViga = (t) => Number(t.espesor > 0.29), paso = (t) => Math.round(t.largo * 10);
  // Con cuatro líneas iguales (dos caras y la junta del medio) manda el par que mide como los otros muros de la planta.
  const raro = (t) => Number(espesores.length > 0 && !espesores.some((e) => Math.abs(e - t.espesor) <= 0.02));
  tramos.sort((a, b) => paso(b) - paso(a) || deViga(a) - deViga(b) || raro(a) - raro(b) || b.largo - a.largo);
  const unicos = [];
  for (const t of tramos) {
    const m = {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2};
    const repetido = unicos.some((u) => Math.abs(dot(u.d, t.d)) > 0.99 && distSeg(m, u.a, u.b) < Math.max(u.espesor, t.espesor) * 0.9 + 0.05);
    if (!repetido) unicos.push(t);
  }
  return unicos;
}

// Eje con nombre sobre el que corre un tramo de muro (paralelo y a menos de medio muro + 0.35 m),
// para nombrarlo como el despacho ("Eje Y´"); null si el muro no está sobre un eje.
function ejeDelTramo(t, ejes = []) {
  const m = {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2};
  const lt = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1;
  let mejor = null;
  for (const e of ejes) {
    const dx = e.q.x - e.p.x, dy = e.q.y - e.p.y, le = Math.hypot(dx, dy) || 1;
    const paralelo = Math.abs(((t.b.x - t.a.x) * dy - (t.b.y - t.a.y) * dx) / (lt * le)) < 0.2; // hasta ~11°: el muro sobre un eje inclinado no siempre es exacto (módulo 14, Z´: 7°)
    const d = Math.abs((m.x - e.p.x) * dy - (m.y - e.p.y) * dx) / le;
    if (paralelo && d <= (t.espesor ?? 0.15) / 2 + 0.35 && (!mejor || d < mejor.d)) mejor = {d, nombre: e.nombre};
  }
  return mejor?.nombre ?? null;
}
