// Arquitectura → estructuras: plano de losa aligerada sobre la misma planta.
// Vigas en los ejes entre columnas, un paño de losa con las viguetas en la
// dirección de la luz corta (cada 0.40 m: vigueta 0.10 + ladrillo 0.30) y su
// símbolo de dirección. Devuelve el contenido en coordenadas de la planta.

import {ladosDe} from "../analisis/orientacionColumna.js";
import {lecturasPorBloque} from "../lectura/bloques.js";
import {cambioDeViga} from "../agente/cambiosElementos.js";
import {L, line, pline, text, hatch} from "../cad/primitives.js";
import {vaciosConAspa} from "../lectura/vaciosConAspa.js";
import {primitivasBase, tramosEntreColumnas, envolvente, huellaColumnas, banda, murosDelEdificio, escalerasEnPlanta, tramosFuera, dentroPoligono, fachadasEnVolado} from "./cimentacionPlano.js";
import {CRITERIOS, espesorPorLuz} from "../criterios/criteriosEstructurales.js";
import {ubicarSinEncimar, ubicarGirado, cajasDeTextos, segmentosDeLineas} from "../laminas/colocarTextos.js";
import {receta} from "../aprendizaje/recetas.js";
import {disenarVigueta, textoBarras, areaBarras} from "../diseno/vigueta.js";
import {disenarMaciza} from "../diseno/platea.js";
import {demandaAnalisis, demandaGravedad, disenarSecundaria, disenarVigas, momentoSismoPortal, conSismo} from "../diseno/viga.js";
import {conEscalera, efectosDeCargaParcial, vigasDeLlegada} from "../diseno/vigaEscalera.js";
import {disenarEscalera} from "../diseno/escalera.js";
import {esEscalera, predimensionarEscalera} from "./escaleraPlano.js";
import {peralteCaseta, seccionVigaPorLuz, seccionVigaDespacho} from "../diseno/estructura.js";
import {cumbreraSobreVigas} from "../diseno/cumbrera.js";
import {verificarAleroSinViga, voladizoDeViga} from "../diseno/bordeAlero.js";
import {vigasCanal, disenarAlas, REACCION_CUBIERTA} from "../diseno/vigaCanal.js";
import {REGLAS_DESPACHO, reglasPara} from "../metrado/reglasDespacho.js";

const SEPARACION_VIGUETAS = 0.4;
const pt = (p) => [Math.round(p.x * 10000) / 10000, Math.round(p.y * 10000) / 10000];
const ceil05 = (v) => Math.ceil(v / 0.05 - 1e-9) * 0.05;

// Espesor de aligerado por la luz entre ejes (criterios: luz libre, mínimo 0.20 m).
export const espesorAligerado = (luz) => espesorPorLuz(luz);
// Sección de viga por su luz libre (diseno/estructura.js con las reglas del despacho; sin
// ellas, 0.25 x L/12 con mínimo 0.40). opciones: {cargaLosa, apoyos, peralteMinimo}.
// opciones.reglas: las de un tipo de cimentación (reglasPara); por defecto, las de todos los módulos.
export const seccionViga = (luz, {reglas = REGLAS_DESPACHO.vigas, ...opciones} = {}) => seccionVigaPorLuz({luz, ...opciones}, reglas, CRITERIOS.vigas);

// Dirección de las viguetas en la planta: salvan la luz corta de la grilla de ejes (la mayor
// separación entre ejes paralelos consecutivos, en cada dirección). null si no hay grilla.
export function direccionViguetas(ejes = [], u = direccionPrincipal(ejes)) {
  const proy = (p, e) => p.x * e.x + p.y * e.y;
  const separaciones = (eje) => {
    const pos = [...new Set(ejes.filter((e) => !e.inclinado).map((e) => {
      const d = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(d.x, d.y) || 1;
      return Math.abs(proy(d, eje) / l) < 0.26 ? Math.round(proy({x: (e.p.x + e.q.x) / 2, y: (e.p.y + e.q.y) / 2}, eje) * 100) / 100 : null;
    }).filter((x) => x !== null))].sort((a, b) => a - b);
    return pos.slice(1).map((x, i) => x - pos[i]).filter((d) => d > 0.3);
  };
  const v = {x: -u.y, y: u.x};
  const [su, sv] = [separaciones(u), separaciones(v)];
  if (!su.length || !sv.length) return null;
  return Math.max(...su) <= Math.max(...sv) ? u : v;
}

// Recorta la recta p + t·d con un polígono convexo; devuelve el tramo interior o null.
export function recortar(p, d, poligono) {
  let t0 = -Infinity, t1 = Infinity;
  const n = poligono.length;
  // Orientación del polígono para saber hacia dónde queda el interior.
  const area2 = poligono.reduce((s, a, i) => s + a.x * poligono[(i + 1) % n].y - poligono[(i + 1) % n].x * a.y, 0);
  const signo = area2 >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = poligono[i], b = poligono[(i + 1) % n];
    const normal = {x: -(b.y - a.y) * signo, y: (b.x - a.x) * signo}; // apunta hacia adentro
    const num = normal.x * (p.x - a.x) + normal.y * (p.y - a.y);
    const den = normal.x * d.x + normal.y * d.y;
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 > t0 ? [{x: p.x + d.x * t0, y: p.y + d.y * t0}, {x: p.x + d.x * t1, y: p.y + d.y * t1}] : null;
}

// Polígono convexo desplazado hacia afuera una distancia d (aleros). distanciaDe(dirección del
// lado) da un desplazamiento por lado (alero solo en los lados que reciben el agua).
export function desplazarPoligono(original, d, distanciaDe = null) {
  // Sin vértices casi alineados (< 4°): sus bordes desplazados se cortan muy lejos.
  const poligono = original.filter((b, i) => {
    const a = original[(i - 1 + original.length) % original.length], c = original[(i + 1) % original.length];
    const u = {x: b.x - a.x, y: b.y - a.y}, v = {x: c.x - b.x, y: c.y - b.y};
    const lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
    if (lu < 1e-6 || lv < 1e-6) return false;
    return Math.abs((u.x * v.y - u.y * v.x) / (lu * lv)) > Math.sin((4 * Math.PI) / 180);
  });
  if (poligono.length < 3) return original;
  const n = poligono.length;
  const area2 = poligono.reduce((acc, a, i) => acc + a.x * poligono[(i + 1) % n].y - poligono[(i + 1) % n].x * a.y, 0);
  const signo = area2 >= 0 ? 1 : -1;
  const lineas = poligono.map((a, i) => {
    const b = poligono[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nrm = {x: ((b.y - a.y) / l) * signo, y: (-(b.x - a.x) / l) * signo}; // hacia afuera
    const dir = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, dd = distanciaDe ? distanciaDe(dir, nrm, a) : d;
    return {p: {x: a.x + nrm.x * dd, y: a.y + nrm.y * dd}, d: dir};
  });
  return lineas.map((l1, i) => {
    const l0 = lineas[(i - 1 + n) % n];
    const den = l0.d.x * l1.d.y - l0.d.y * l1.d.x;
    if (Math.abs(den) < 1e-9) return l1.p;
    const t = ((l1.p.x - l0.p.x) * l1.d.y - (l1.p.y - l0.p.y) * l1.d.x) / den;
    const q = {x: l0.p.x + l0.d.x * t, y: l0.p.y + l0.d.y * t};
    // Esquinas muy agudas: se limita la punta a 3 veces la distancia.
    return Math.hypot(q.x - poligono[i].x, q.y - poligono[i].y) > 3 * Math.abs(d) ? l1.p : q;
  });
}

// Rango de un polígono proyectado sobre una dirección.
const rango = (P, eje) => { const s = P.map((p) => p.x * eje.x + p.y * eje.y); return [Math.min(...s), Math.max(...s)]; };
const areaDe = (P) => Math.abs(P.reduce((acc, a, i) => acc + a.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * a.y, 0)) / 2;
// Parte de un polígono convexo del lado dot(q - p, n) >= 0.
function cortarSemiplano(P, p, n) {
  const f = (q) => (q.x - p.x) * n.x + (q.y - p.y) * n.y;
  const out = [];
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t}); }
  });
  return out;
}

// Intersección de dos polígonos convexos (P recortado por cada lado de Q).
function interseccionConvexa(P, Q) {
  const s = Math.sign(Q.reduce((acc, a, i) => acc + a.x * Q[(i + 1) % Q.length].y - Q[(i + 1) % Q.length].x * a.y, 0)) || 1;
  let out = P;
  Q.forEach((a, i) => {
    const b = Q[(i + 1) % Q.length];
    if (out.length >= 3) out = cortarSemiplano(out, a, {x: -(b.y - a.y) * s, y: (b.x - a.x) * s});
  });
  return out.length >= 3 ? out : P;
}

// Dirección principal de la grilla: la del eje recto más largo (módulo 90°);
// los ejes inclinados (Z´ del módulo 14) no mandan sobre la orientación.
export function direccionPrincipal(ejes) {
  const largo = (e) => Math.hypot(e.q.x - e.p.x, e.q.y - e.p.y);
  const rectos = ejes.filter((e) => !e.inclinado);
  const e = [...(rectos.length ? rectos : ejes)].sort((a, b) => largo(b) - largo(a))[0];
  let ang = Math.atan2(e.q.y - e.p.y, e.q.x - e.p.x);
  ang = ((ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  return {x: Math.cos(ang), y: Math.sin(ang)};
}

// Luz de la losa entre vigas de ejes: en cada dirección, la mayor separación entre ejes
// paralelos consecutivos; la losa trabaja en la menor de las dos (su luz corta).
export function luzEntreEjes(ejes, u = direccionPrincipal(ejes)) {
  const v = {x: -u.y, y: u.x};
  const separaciones = (normal) => {
    const pos = ejes.filter((e) => {
      const d = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(d.x, d.y) || 1;
      return Math.abs((d.x * normal.x + d.y * normal.y) / l) < 0.26; // eje perpendicular a la normal (±15°)
    }).map((e) => ((e.p.x + e.q.x) / 2) * normal.x + ((e.p.y + e.q.y) / 2) * normal.y).sort((a, b) => a - b);
    return pos.slice(1).reduce((m, p, i) => Math.max(m, p - pos[i]), 0);
  };
  const su = separaciones(u), sv = separaciones(v);
  return su && sv ? Math.min(su, sv) : Math.max(su, sv);
}

// Punto dentro de un polígono convexo (cualquier orientación).
function dentroDe(p, P) {
  let signo = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-12) continue;
    if (signo === 0) signo = Math.sign(c); else if (Math.sign(c) !== signo) return false;
  }
  return true;
}

// Uso de un ambiente para la losa, por los textos de la arquitectura dentro de la celda.
// "Descanso" solo no basta (módulo 4: seis rótulos sin escalera): texto "escalera" o peldaños dibujados.
const ESCALERA = /escaler/i;
const HUMEDO = /ss\.?\s*hh|s\.s\.h\.h|ba[ñn]o|servicios?\s+higi|ducha|vestidor|lavander|inodoro/i;
// Un pasillo o hall que sirve a los baños ("PASILLO SS.HH") es circulación seca, no ambiente húmedo.
const CIRCULACION = /^\s*(pasillo|hall|circulaci|corredor|vest[ií]bulo)\b/i;
const esHumedo = (t) => HUMEDO.test(t) && !CIRCULACION.test(t);
// Agua almacenada (cisterna, tanque, cuarto de bombas): losa maciza, como el módulo 15.
const AGUA = /cisterna|tanque|reservorio|cuarto de bombas/i;
// Ducto o caja del ascensor: la losa no pasa (vacío), aunque el paño tenga otros ambientes (hall, baños).
const DUCTO = /\bductos?\b|asc?ensor|montacarga/i;

const APOYO_MIN = 1.2, LUZ_MAX_VIGUETA = 7;
// Celdas de la grilla entre ejes con vigas (paños del ingeniero). null si hay una sola celda.
// Cada celda: {P (polígono con alero en los bordes), tipo: "aligerada" | "maciza" | "abertura", motivo,
// dir: "u" | "v" | null (dirección de las viguetas que fija la grilla; null = la luz corta de cada paño)}.
// losaMaciza: solo true si el ingeniero la pidió (criterio del despacho, 08/12/2026: «aligerado siempre
// aligerado»); por defecto baños y tanques quedan aligerados.
export function celdasDeGrilla({lectura, tramos, losa, u, v, items = [], k = 1, volados = [], muros = [], losaMaciza = false, panosMacizos = null}) {
  const clavePano = (ejes) => [...ejes].map((e) => String(e).replace(/\s+/g, "")).sort().join("|");
  const pedidos = new Set((losaMaciza === true ? panosMacizos ?? [] : []).map(clavePano));
  const conViga = new Set(tramos.map((t) => t.eje));
  const proy = (p, e) => p.x * e.x + p.y * e.y;
  const cortes = {u: [], v: []};
  for (const e of lectura.ejes) {
    if (e.inclinado || !conViga.has(e.nombre)) continue;
    const d = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(d.x, d.y) || 1;
    const m = {x: (e.p.x + e.q.x) / 2, y: (e.p.y + e.q.y) / 2};
    // Eje paralelo a v: corta la dirección u en su posición (y al revés).
    if (Math.abs(proy(d, u) / l) < 0.26) cortes.u.push({p: proy(m, u), n: e.nombre}); else if (Math.abs(proy(d, v) / l) < 0.26) cortes.v.push({p: proy(m, v), n: e.nombre});
  }
  const unicos = (xs) => xs.sort((a, b) => a.p - b.p).filter((x, i, a) => i === 0 || x.p - a[i - 1].p > 0.3);
  let nu = unicos(cortes.u), nv = unicos(cortes.v);
  const cortesDeVigas = {u: nu.slice(1, -1).map((x) => x.p), v: nv.slice(1, -1).map((x) => x.p)}; // solo los interiores: el borde lleva el alero
  // Un paño entre apoyos puede juntar varios vanos: cada pieza entre vigas se nombra por sus propios ejes
  // ("C–E / 10–8"), para que la losa maciza pedida vaya en ese vano y no en toda la franja (ILO 7: 20 m).
  const ejesU = nu, ejesV = nv;
  const entreEjes = (lista, P, e) => { const [a, b] = rango(P, e), m = (a + b) / 2, i = Math.max(0, Math.min(lista.length - 2, lista.findLastIndex((x) => x.p <= m))); return `${lista[i]?.n}–${lista[i + 1]?.n}`; };
  const nombrePieza = (P) => [entreEjes(ejesU, P, u), entreEjes(ejesV, P, v)];
  const pedida = (P) => pedidos.has(clavePano(nombrePieza(P)));
  let dir = null;
  // Paños como los dibuja el ingeniero (VINCHOS 4 y 8, ILO 4): solo los apoyos de las viguetas
  // (vigas perpendiculares a ellas) parten la losa; un eje paralelo a las viguetas no corta el
  // paño, y de dos apoyos a menos de 1.2 m queda el que lleva más viga.
  if (nu.length >= 2 && nv.length >= 2) {
    const brecha = (xs) => Math.max(0, ...xs.slice(1).map((x, i) => x.p - xs[i].p));
    const largoViga = (n) => tramos.filter((t) => t.eje === n).reduce((acc, t) => acc + (t.largo ?? 0), 0);
    const apoyosDe = (lista) => {
      const a = [...lista];
      for (let i = a.length - 1; i > 0; i--) {
        if (a[i].p - a[i - 1].p < APOYO_MIN) a.splice(largoViga(a[i].n) >= largoViga(a[i - 1].n) ? i - 1 : i, 1);
      }
      return a;
    };
    // Dirección válida: al menos 3 apoyos, luz media ≥ 2 m (no paños de pasillo) y ninguna luz que
    // un aligerado no salve (> 7 m: faltan vigas leídas, ILO módulo 1).
    const valida = (a) => a.length >= 3 && (a.at(-1).p - a[0].p) / (a.length - 1) >= 2 && brecha(a) <= LUZ_MAX_VIGUETA;
    // Primero los apoyos más juntos (la luz corta de la grilla). Si quedan demasiado juntos (ejes
    // cada 1.6 m: VINCHOS módulo 4), el ingeniero hace trabajar la losa en la otra dirección
    // —vigas de luz más corta, viguetas de 2 a 4 m— y esos ejes no parten los paños.
    const preferida = brecha(nu) <= brecha(nv);
    const elegida = [preferida, !preferida].find((enU) => valida(apoyosDe(enU ? nu : nv)));
    // Las viguetas de todos los paños salvan la luz entre esos apoyos (también los restos junto a
    // la escalera y el volado): VINCHOS 1 y 5. Sin dirección válida, si los ejes de una dirección
    // quedan demasiado juntos para recibir viguetas (luz media < 2 m), la losa trabaja en la otra
    // aunque alguna crujía pase de 7 m (VINCHOS 4, techo: ejes cada 1.6 m → viguetas en la otra).
    const recibe = (a) => a.length >= 3 && (a.at(-1).p - a[0].p) / (a.length - 1) >= 2;
    const [ru, rv] = [recibe(apoyosDe(nu)), recibe(apoyosDe(nv))];
    dir = elegida !== undefined ? (elegida ? "u" : "v") : ru !== rv ? (ru ? "u" : "v") : null;
    if (elegida !== undefined) {
      const apoyos = apoyosDe(elegida ? nu : nv), paralelos = elegida ? nv : nu;
      const borde = [paralelos[0], paralelos.at(-1)];
      if (elegida) { nu = apoyos; nv = borde; } else { nv = apoyos; nu = borde; }
    }
  }
  // Volado (pasillo pasado el último eje): una fila más de celdas entre ese eje y el borde.
  for (const vo of volados) {
    const lista = vo.lado[0] === "u" ? nu : nv;
    if (lista.length < 2) continue;
    if (vo.lado[1] === "1") lista.push({p: lista.at(-1).p + vo.ancho, n: "volado", volado: true});
    else lista.unshift({p: lista[0].p - vo.ancho, n: "volado", volado: true});
  }
  const cu = nu.map((x) => x.p), cv = nv.map((x) => x.p);
  if (cu.length < 2 || cv.length < 2 || (cu.length - 1) * (cv.length - 1) < 2) return null;
  // Textos de la planta, en metros.
  const textos = items.filter((it) => it.tipo === "texto" && it.texto && it.centro).map((it) => ({t: it.texto, p: {x: it.centro.x / k, y: it.centro.y / k}}));
  const celdas = [];
  for (let i = 0; i < cu.length - 1; i++) {
    for (let j = 0; j < cv.length - 1; j++) {
      // Las celdas del borde se extienden hasta el borde de la losa (alero).
      const u0 = i === 0 ? -Infinity : cu[i], u1 = i === cu.length - 2 ? Infinity : cu[i + 1];
      const v0 = j === 0 ? -Infinity : cv[j], v1 = j === cv.length - 2 ? Infinity : cv[j + 1];
      let P = losa;
      if (Number.isFinite(u0)) P = cortarSemiplano(P, {x: u.x * u0, y: u.y * u0}, u);
      if (P.length >= 3 && Number.isFinite(u1)) P = cortarSemiplano(P, {x: u.x * u1, y: u.y * u1}, {x: -u.x, y: -u.y});
      if (P.length >= 3 && Number.isFinite(v0)) P = cortarSemiplano(P, {x: v.x * v0, y: v.y * v0}, v);
      if (P.length >= 3 && Number.isFinite(v1)) P = cortarSemiplano(P, {x: v.x * v1, y: v.y * v1}, {x: -v.x, y: -v.y});
      if (P.length < 3 || areaDe(P) < 0.5) continue;
      const dentro = textos.filter((x) => { const a = proy(x.p, u), b = proy(x.p, v); return a > cu[i] && a < cu[i + 1] && b > cv[j] && b < cv[j + 1]; }).map((x) => x.t);
      // Por el texto; si no lo rotulan, la detectan sus peldaños (partirEscaleras).
      const escalera = dentro.some((t) => ESCALERA.test(t));
      // En una grilla de varios paños la cisterna rotulada en la planta está enterrada bajo el
      // piso: el paño de encima sigue aligerado (ILO módulo 3). Solo el agua elevada pide maciza.
      const agua = dentro.some((t) => AGUA.test(t) && !/cisterna|bombas/i.test(t));
      // Sin losa maciza en los baños (decisión del ingeniero), el paño queda entero y aligerado:
      // partirlo al ambiente dejaba franjas de 0.5 m con sus propias viguetas (VINCHOS módulo 8).
      const pedido = cortarEn(P, cortesDeVigas.u, u).flatMap((Q) => cortarEn(Q, cortesDeVigas.v, v)).some(pedida) || pedidos.has(clavePano([`${nu[i].n}–${nu[i + 1].n}`, `${nv[j].n}–${nv[j + 1].n}`]));
      const humedo = pedido || (losaMaciza === true && (agua || dentro.some(esHumedo)));
      const volado = nu[i].volado || nu[i + 1].volado || nv[j].volado || nv[j + 1].volado;
      if (volado) { celdas.push({P, tipo: "aligerada", motivo: "volado", dir, ejes: [`${nu[i].n}–${nu[i + 1].n}`, `${nv[j].n}–${nv[j + 1].n}`]}); continue; }
      // Solo si el paño no tiene el rótulo de otro ambiente (la franja entre apoyos puede juntar varios).
      const vacio = !escalera && dentro.some((t) => DOBLE_ALTURA.test(t)) && !dentro.some((t) => AMBIENTE.test(t) && !NO_AMBIENTE.test(t) && !DOBLE_ALTURA.test(t));
      celdas.push({P, tipo: escalera || vacio ? "abertura" : humedo ? "maciza" : "aligerada", motivo: escalera ? "escalera" : vacio ? "vacío" : agua ? "cisterna" : humedo ? "baños" : null, ij: [i, j], dir,
        conAmbiente: dentro.some((t) => AMBIENTE.test(t) && !NO_AMBIENTE.test(t)),
        rotulos: textos.filter((x) => { const a = proy(x.p, u), b = proy(x.p, v); return a > cu[i] && a < cu[i + 1] && b > cv[j] && b < cv[j + 1] && AMBIENTE.test(x.t) && !NO_AMBIENTE.test(x.t); }).map((x) => x.p),
        ejes: [`${nu[i].n}–${nu[i + 1].n}`, `${nv[j].n}–${nv[j + 1].n}`]});
    }
  }
  // El vacío de doble altura (SUM, auditorio) ocupa también los paños vecinos sin rótulo propio
  // (solo vanos y proyecciones de viga): ILO módulo 5, SUM de tres paños rotulado en uno.
  for (let cambio = true; cambio;) {
    cambio = false;
    for (const c of celdas) {
      if (c.tipo !== "aligerada" || c.motivo || c.conAmbiente) continue;
      if (celdas.some((o) => o.motivo === "vacío" && Math.abs(o.ij[0] - c.ij[0]) + Math.abs(o.ij[1] - c.ij[1]) === 1)) { c.tipo = "abertura"; c.motivo = "vacío"; cambio = true; }
    }
  }
  // Toda la planta puede ser maciza (módulo 6: vestidores y duchas en sus dos paños).
  if (celdas.length < 2) return null;
  // La losa maciza va en el paño entre vigas que tiene el baño, entero: no se mezcla aligerado y maciza
  // en un mismo paño (especialista, 09/12/2026: «losa aligerada y dentro losa maciza, eso no es norma»).
  // Se parte solo en las vigas que cruzan la franja; ya no se recorta a los muros del baño.
  const ajustadas = celdas.flatMap((c) => (c.tipo === "maciza" && c.motivo === "baños" ? separarBanos(c, textos, cortesDeVigas, u, v, pedida, nombrePieza) : [c]));
  const conNucleos = quitarNucleos(ajustadas, lectura.columnas ?? [], u, v);
  if (!muros.length) return conNucleos;
  // Ductos y caja del ascensor: el ambiente entre sus muros queda como vacío (el ingeniero lo dibuja con
  // aspa y le pone vigas chatas alrededor). Si los muros no lo cierran (el «ambiente» saldría de medio paño
  // o más), no se inventa el vacío.
  return conNucleos.flatMap((c) => {
    if (c.tipo === "abertura" || c.motivo === "volado" || !textos.some((x) => DUCTO.test(x.t) && dentroDe(x.p, c.P))) return [c];
    const [hueco, ...resto] = ajustarAlAmbiente(c, textos, muros, u, v, {es: (t) => DUCTO.test(t), MIN: 0.6});
    if (!resto.length || areaDe(hueco.P) > Math.min(12, 0.5 * areaDe(c.P))) return [c];
    return [{...hueco, tipo: "abertura", motivo: "ducto"}, ...resto.map((r) => ({...r, tipo: c.tipo, motivo: c.motivo}))];
  });
}

// Doble altura dibujada con aspa (lectura/vaciosConAspa.js): el paño se abre en ese rectángulo y lo que
// queda fuera sigue aligerado. Una franja de menos de 0.60 m no es losa: se suma al vacío.
export function abrirVacios(celdas, vacios, u, v) {
  return vacios.reduce((lista, r) => lista.flatMap((c) => {
    if (c.tipo !== "aligerada" || c.motivo === "volado") return [c];
    const [c0, c1] = rango(c.P, u), [d0, d1] = rango(c.P, v);
    const caja = {ra0: Math.max(r.u0, c0), ra1: Math.min(r.u1, c1), rb0: Math.max(r.v0, d0), rb1: Math.min(r.v1, d1)};
    if (caja.ra1 - caja.ra0 < 0.6 || caja.rb1 - caja.rb0 < 0.6) return [c];
    const [hueco, ...resto] = partirPorCaja(c, caja, u, v, 0.6);
    return [{...hueco, tipo: "abertura", motivo: "vacío"}, ...resto.map((q) => ({...q, motivo: c.motivo}))];
  }), celdas);
}

// Placa en U (caja de ascensor o escalera): la losa no pasa por dentro. Las viguetas llegan hasta su
// cara exterior y el interior queda como vacío. Solo si por dentro cabe una caja (1 m libre por lado).
export function quitarNucleos(celdas, columnas, u, v) {
  const nucleos = columnas.filter((c) => c.forma === "U" && c.contorno?.length >= 8 && Math.min(c.b, c.h) - 2 * (c.espesor ?? 0.3) >= 1);
  return nucleos.reduce((lista, n) => {
    const [a0, a1] = rango(n.contorno, u), [b0, b1] = rango(n.contorno, v);
    return lista.flatMap((c) => {
      if (c.tipo !== "aligerada" || c.motivo === "volado") return [c];
      const [c0, c1] = rango(c.P, u), [d0, d1] = rango(c.P, v);
      const caja = {ra0: Math.max(a0, c0), ra1: Math.min(a1, c1), rb0: Math.max(b0, d0), rb1: Math.min(b1, d1)};
      if (caja.ra1 - caja.ra0 < 0.6 || caja.rb1 - caja.rb0 < 0.6) return [c];
      const [hueco, ...resto] = partirPorCaja(c, caja, u, v, 0.3);
      return [{...hueco, tipo: "abertura", motivo: "núcleo"}, ...resto.map((r) => ({...r, motivo: c.motivo}))];
    });
  }, celdas);
}

// Corta un polígono en las posiciones dadas de un eje.
function cortarEn(P, posiciones, eje) {
  let piezas = [P];
  for (const p of posiciones) {
    piezas = piezas.flatMap((Q) => {
      const [a, b] = rango(Q, eje);
      if (p <= a + 0.3 || p >= b - 0.3) return [Q];
      const lados = [cortarSemiplano(Q, {x: eje.x * p, y: eje.y * p}, eje), cortarSemiplano(Q, {x: eje.x * p, y: eje.y * p}, {x: -eje.x, y: -eje.y})].filter((q) => q.length >= 3 && areaDe(q) > 0.3);
      return lados.length === 2 ? lados : [Q];
    });
  }
  return piezas;
}

// Una franja entre apoyos con un baño no es toda maciza: se parte en las vigas que la cruzan y solo
// queda maciza la pieza que tiene el rótulo del baño (ILO 4 y 7: 239 y 85 m² macizos por un baño).
function separarBanos(c, textos, cortes, u, v, pedida = () => false, nombrePieza = () => c.ejes) {
  const piezas = cortarEn(c.P, cortes.u, u).flatMap((P) => cortarEn(P, cortes.v, v));
  if (piezas.length < 2) return [c];
  // Lo que confirmó el ingeniero manda; si no nombró ninguno de estos vanos, el rótulo del baño.
  const porPedido = piezas.some(pedida), tiene = (P) => (porPedido ? pedida(P) : textos.some((x) => esHumedo(x.t) && dentroDe(x.p, P)));
  if (!piezas.some(tiene)) return [c];
  return piezas.map((P) => (tiene(P) ? {...c, P, partido: true, ejes: nombrePieza(P)} : {...c, P, partido: true, tipo: "aligerada", motivo: null, resto: true}));
}

// Vigas reales que cruzan un paño en la dirección de sus viguetas: el paño se corta ahí (las viguetas
// no atraviesan una viga), como el ingeniero numera sus paños.
function partirEnVigas(celdas, tramos, u, v) {
  return celdas.flatMap((c) => {
    if (c.tipo !== "aligerada" || !c.dir || c.motivo === "volado") return [c];
    const dir = c.dir === "u" ? u : v, rep = c.dir === "u" ? v : u;
    const pr = (p, e) => p.x * e.x + p.y * e.y;
    const [d0, d1] = rango(c.P, dir), [r0, r1] = rango(c.P, rep);
    const lineas = new Map();
    for (const t of tramos) {
      if (Math.abs(pr(t.d, dir)) < 0.99) continue;
      const r = pr(t.a, rep);
      if (r < r0 + APOYO_MIN || r > r1 - APOYO_MIN) continue; // la viga del borde no separa el alero
      const k = Math.round(r * 5) / 5, l = lineas.get(k) ?? {r, cubre: 0};
      l.cubre += Math.max(0, Math.min(d1, Math.max(pr(t.a, dir), pr(t.b, dir))) - Math.max(d0, Math.min(pr(t.a, dir), pr(t.b, dir))));
      lineas.set(k, l);
    }
    const cortes = [...lineas.values()].filter((l) => l.cubre >= 0.6 * (d1 - d0)).map((l) => l.r);
    return cortes.length ? cortarEn(c.P, cortes, rep).map((P) => ({...c, P})) : [c];
  });
}

// Rectángulo del ambiente húmedo dentro de la celda: desde cada rótulo de baño, el muro más
// cercano en las cuatro direcciones (cara interior). Lo que queda del paño y tiene ancho útil
// (≥ 0.60 m) sigue aligerado; las franjas más angostas se suman a la maciza.
export function ajustarAlAmbiente(celda, textos, muros, u, v, {es = esHumedo, MIN = 1.2} = {}) {
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const ext = (e) => [Math.min(...celda.P.map((q) => pr(q, e))), Math.max(...celda.P.map((q) => pr(q, e)))];
  const [cu0, cu1] = ext(u), [cv0, cv1] = ext(v);
  const rotulos = textos.filter((x) => es(x.t)).map((x) => ({a: pr(x.p, u), b: pr(x.p, v)}))
    .filter((r) => r.a > cu0 && r.a < cu1 && r.b > cv0 && r.b < cv1);
  if (!rotulos.length) return [celda];
  // Muros como segmentos en coordenadas (a, b); solo los paralelos a un eje.
  const segs = muros.map(([p, q]) => ({a0: pr(p, u), b0: pr(p, v), a1: pr(q, u), b1: pr(q, v)}))
    .map((m) => ({...m, enA: Math.abs(m.a1 - m.a0) < 0.05, enB: Math.abs(m.b1 - m.b0) < 0.05}))
    .filter((m) => (m.enA || m.enB) && Math.hypot(m.a1 - m.a0, m.b1 - m.b0) >= 0.3);
  let ra0 = Infinity, ra1 = -Infinity, rb0 = Infinity, rb1 = -Infinity;
  for (const r of rotulos) {
    const cruza = (lo, hi, x) => x >= Math.min(lo, hi) - 0.05 && x <= Math.max(lo, hi) + 0.05;
    const enU = segs.filter((m) => m.enA && cruza(m.b0, m.b1, r.b)).map((m) => m.a0);
    const enV = segs.filter((m) => m.enB && cruza(m.a0, m.a1, r.a)).map((m) => m.b0);
    const menor = (xs, x, lim) => Math.max(lim, ...xs.filter((y) => y < x - 0.15));
    const mayor = (xs, x, lim) => Math.min(lim, ...xs.filter((y) => y > x + 0.15));
    ra0 = Math.min(ra0, menor(enU, r.a, cu0)); ra1 = Math.max(ra1, mayor(enU, r.a, cu1));
    rb0 = Math.min(rb0, menor(enV, r.b, cv0)); rb1 = Math.max(rb1, mayor(enV, r.b, cv1));
  }
  // MIN: franja de paño más angosta que se suma al ambiente (en baños 1.2: no hay vigueta de 1 m; en ductos
  // 0.6: una franja de losa más angosta entre el ducto y la viga no se construye).
  return partirPorCaja(celda, {ra0, ra1, rb0, rb1}, u, v, MIN);
}

// La celda partida por una caja (en u y v): [lo que queda dentro, ...franjas aligeradas alrededor].
function partirPorCaja(celda, {ra0, ra1, rb0, rb1}, u, v, MIN) {
  const [cu0, cu1] = rango(celda.P, u), [cv0, cv1] = rango(celda.P, v);
  if (ra0 - cu0 < MIN) ra0 = cu0; if (cu1 - ra1 < MIN) ra1 = cu1;
  if (rb0 - cv0 < MIN) rb0 = cv0; if (cv1 - rb1 < MIN) rb1 = cv1;
  if (ra0 <= cu0 && ra1 >= cu1 && rb0 <= cv0 && rb1 >= cv1) return [celda];
  const corte = (P, a0, a1, b0, b1) => {
    let Q = P;
    if (a0 > cu0) Q = cortarSemiplano(Q, {x: u.x * a0, y: u.y * a0}, u);
    if (Q.length >= 3 && a1 < cu1) Q = cortarSemiplano(Q, {x: u.x * a1, y: u.y * a1}, {x: -u.x, y: -u.y});
    if (Q.length >= 3 && b0 > cv0) Q = cortarSemiplano(Q, {x: v.x * b0, y: v.y * b0}, v);
    if (Q.length >= 3 && b1 < cv1) Q = cortarSemiplano(Q, {x: v.x * b1, y: v.y * b1}, {x: -v.x, y: -v.y});
    return Q.length >= 3 && areaDe(Q) >= 0.3 ? Q : null;
  };
  const aligerada = (P) => (P ? [{...celda, P, tipo: "aligerada", motivo: null, resto: true}] : []);
  return [
    {...celda, P: corte(celda.P, ra0, ra1, rb0, rb1) ?? celda.P},
    // Franjas que quedan del paño: a lo largo de u completas; al medio, arriba y abajo.
    ...aligerada(ra0 > cu0 ? corte(celda.P, cu0, ra0, cv0, cv1) : null),
    ...aligerada(ra1 < cu1 ? corte(celda.P, ra1, cu1, cv0, cv1) : null),
    ...aligerada(rb0 > cv0 ? corte(celda.P, ra0, ra1, cv0, rb0) : null),
    ...aligerada(rb1 < cv1 ? corte(celda.P, ra0, ra1, rb1, cv1) : null),
  ];
}

// Volados (pasillo en voladizo) leídos de la planta del nivel de arriba: sus barandas o muros
// pasan más allá de las columnas (VINCHOS módulos 1, 2 y 3: ~2.40 m por un lado). Devuelve
// [{lado: "u0"|"u1"|"v0"|"v1", ancho}] respecto de la caja de las columnas, en metros.
export function voladosDesdePlanta({lectura, items, k = 1, caja = null}) {
  const pts = (lectura.columnas ?? []).flatMap((c) => c.contorno);
  if (pts.length < 3) return [];
  const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const ext = {u0: Math.min(...pts.map((p) => pr(p, u))), u1: Math.max(...pts.map((p) => pr(p, u))), v0: Math.min(...pts.map((p) => pr(p, v))), v1: Math.max(...pts.map((p) => pr(p, v)))};
  const lejos = {u0: 0, u1: 0, v0: 0, v1: 0};
  for (const it of items) {
    if ((it.tipo !== "linea" && it.tipo !== "poli") || !/barand|parapet/i.test(it.capa ?? "")) continue;
    if (caja && !it.puntos.every((p) => p.x >= caja.x0 && p.x <= caja.x1 && p.y >= caja.y0 && p.y <= caja.y1)) continue;
    for (const q of it.puntos) {
      const p = {x: q.x / k, y: q.y / k}, a = pr(p, u), b = pr(p, v);
      const enV = b > ext.v0 - 1 && b < ext.v1 + 1, enU = a > ext.u0 - 1 && a < ext.u1 + 1;
      if (enV) { lejos.u1 = Math.max(lejos.u1, a - ext.u1); lejos.u0 = Math.max(lejos.u0, ext.u0 - a); }
      if (enU) { lejos.v1 = Math.max(lejos.v1, b - ext.v1); lejos.v0 = Math.max(lejos.v0, ext.v0 - b); }
    }
  }
  // Fachada de ese piso fuera de las columnas: la losa llega hasta su cara exterior.
  for (const f of fachadasEnVolado(lectura)) lejos[f.lado] = Math.max(lejos[f.lado], f.ancho);
  return Object.entries(lejos).filter(([, d]) => d >= 0.8 && d <= 3.5).map(([lado, d]) => ({lado, ancho: Math.round(d * 20) / 20}));
}

// Columnas de una planta de arriba sin los muretes: uno delgado (≤ 0.20 m) que él solo pasa más de 0.80 m
// del resto no es columna (módulo 2: el cierre lateral del pasillo, 0.16 × 2.49, se leía como placa, tapaba
// el volado y dejaba la losa triangular).
export function sinMuretesDeBorde(columnas, ejes) {
  const u = direccionPrincipal(ejes);
  const v = {x: -u.y, y: u.x};
  const cajas = columnas.map((c) => {
    const a = c.contorno.map((p) => p.x * u.x + p.y * u.y), b = c.contorno.map((p) => p.x * v.x + p.y * v.y);
    return [-Math.min(...a), Math.max(...a), -Math.min(...b), Math.max(...b)];
  });
  return columnas.filter((_, i) => {
    const [a, b, c, d] = cajas[i];
    if (columnas.length < 5 || Math.min(a + b, c + d) > 0.2) return true;
    return !cajas[i].some((x, lado) => x - Math.max(...cajas.filter((_c, j) => j !== i).map((q) => q[lado])) > 0.8);
  });
}

// La losa (envolvente con alero) llega hasta el borde del volado en ese lado.
function extenderLosa(losa, pano, volados, u, v) {
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  let out = losa;
  for (const vo of volados) {
    const e = vo.lado[0] === "u" ? u : v, s = vo.lado[1] === "1" ? 1 : -1;
    const lim = s > 0 ? Math.max(...pano.map((p) => pr(p, e))) : Math.min(...pano.map((p) => pr(p, e)));
    // También los vértices del propio borde (entrepiso sin alero: la losa es el paño y antes no se estiraba).
    out = out.map((p) => { const d = (pr(p, e) - lim) * s; return d > -0.3 ? {x: p.x + e.x * s * (vo.ancho - d), y: p.y + e.y * s * (vo.ancho - d)} : p; });
  }
  return out;
}

const DESCANSO_MAX = 2.2, AMBIENTE_MIN = 3.5;
// Ambiente de doble altura: la losa de entrepiso no lo cubre (queda vacío con su aspa).
const DOBLE_ALTURA = /^\s*S\.?\s?U\.?\s?M\.?\s*$|usos\s+m[uú]ltiples|auditorio|coliseo|gimnasio|doble\s+altura|^\s*vac[ií]o\s*$/i;
// Rótulo de un ambiente (palabra de 4+ letras) que no es de la escalera ni un dato de acabado.
const AMBIENTE = /[A-ZÁÉÍÓÚÑ]{4,}/;
const NO_AMBIENTE = /escaler|descanso|hall|piso|cota|npt|proy|inicio|vac[ií]o|porcelanato|cer[aá]mic|\d/i;
// La celda de la escalera se abre solo en la huella de la escalera (tramos + descanso); el resto
// de la celda es losa maciza (hall o descanso), como el ingeniero en los módulos 1 y 3.
function partirEscaleras(celdas, escaleras, u, v) {
  if (!celdas || !escaleras.length) return celdas;
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const corte = (P, val, eje, signo) => (P.length >= 3 ? cortarSemiplano(P, {x: eje.x * val, y: eje.y * val}, {x: eje.x * signo, y: eje.y * signo}) : []);
  return celdas.flatMap((c) => {
    if (c.motivo === "volado") return [c];
    const [cu0, cu1] = rango(c.P, u), [cv0, cv1] = rango(c.P, v);
    // La celda que tiene la escalera (por texto o por la mitad de sus peldaños dentro).
    const b = escaleras.find((e) => (c.tipo === "abertura" ? Math.min(e.u1, cu1) - Math.max(e.u0, cu0) > 0.5 && Math.min(e.v1, cv1) - Math.max(e.v0, cv0) > 0.5
      : (e.u0 + e.u1) / 2 > cu0 && (e.u0 + e.u1) / 2 < cu1 && (e.v0 + e.v1) / 2 > cv0 && (e.v0 + e.v1) / 2 < cv1));
    if (!b) return [c];
    c = {...c, tipo: "abertura", motivo: "escalera"};
    const fuera = [];
    let resto = c.P;
    fuera.push(corte(resto, b.u0, u, -1)); resto = corte(resto, b.u0, u, 1);
    fuera.push(corte(resto, b.u1, u, 1)); resto = corte(resto, b.u1, u, -1);
    fuera.push(corte(resto, b.v0, v, -1)); resto = corte(resto, b.v0, v, 1);
    fuera.push(corte(resto, b.v1, v, 1)); resto = corte(resto, b.v1, v, -1);
    // El resto de la celda es descanso o hall (maciza), salvo una pieza ancha (> 2.2 m con el
    // rótulo de otro ambiente, o > 3.5 m aunque no lo tenga): es un aula, oficina o depósito
    // junto a la escalera y sigue aligerado (ILO módulos 1, 3 y 7 en el plano del ingeniero;
    // VINCHOS módulo 3 conserva su franja de 3 m maciza junto a la escalera de emergencia).
    const ancho = (P) => Math.min(...[u, v].map((e) => { const [a, b] = rango(P, e); return b - a; }));
    const conAmbiente = (P) => (c.rotulos ?? []).some((p) => dentroDe(p, P));
    // Una pieza de menos de 0.45 m es la viga del eje, no losa. Si el paño ya se partió en sus vigas,
    // la pieza de más de 2.2 m es un paño completo entre la escalera y la viga: aligerado (ILO 4).
    const piezas = fuera.filter((P) => P.length >= 3 && areaDe(P) > 0.3 && ancho(P) >= 0.45)
      .map((P) => ((ancho(P) > DESCANSO_MAX && conAmbiente(P)) || ancho(P) > (c.partido ? DESCANSO_MAX : AMBIENTE_MIN) ? {...c, P, tipo: "aligerada", motivo: null, resto: true} : {...c, P, tipo: "maciza", motivo: "descanso"}));
    return resto.length >= 3 && areaDe(resto) > 0.3 ? [{...c, P: resto}, ...piezas] : [c];
  });
}

// Ambientes que cambian la losa (escalera, baños), sin dibujar nada: para que el agente le
// pregunte al ingeniero antes de generar las láminas.
export function ambientesDeLosa({lectura, items = [], k = 1}) {
  // Los paños se nombran igual que los dibuja planoAligerado: por bloque si hay junta sísmica.
  const partes = lecturasPorBloque(lectura);
  return partes.length < 2 ? ambientesDeBloque({lectura, items, k}) : partes.flatMap((p) => ambientesDeBloque({lectura: p, items, k}));
}
function ambientesDeBloque({lectura, items = [], k = 1}) {
  if ((lectura.columnas?.length ?? 0) < 3) return [];
  const tramos = tramosEntreColumnas(lectura.columnas);
  const pano = huellaColumnas(lectura.columnas);
  const alero = CRITERIOS.aligerado.alero;
  const losa = alero > 0 ? desplazarPoligono(pano, alero) : pano;
  const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
  // Con losaMaciza: true solo para reconocer baños y tanques (el agente los informa; la losa sigue aligerada).
  return (celdasDeGrilla({lectura, tramos, losa, u, v, items, k, losaMaciza: true}) ?? []).filter((c) => c.tipo !== "aligerada")
    .map((c) => ({tipo: c.tipo, motivo: c.motivo, ejes: c.ejes, area: Math.round(areaDe(c.P) * 100) / 100}));
}

// Rótulo de la viga dentro de su propia banda y en cada tramo (criterio del especialista, observación
// del 09/12/2026: «el nombre de la viga debe estar en el interior de la propia viga» y «debe ir en todos
// los tramos»). Centrado en la luz libre entre las caras de las columnas, a lo largo de la viga y con
// la altura que entra en su ancho; en un tramo corto la letra se achica para no salir de la luz libre.
// Si la línea del eje pasa por la viga, el rótulo va en la mitad más ancha (el eje no lo tacha).
export function rotularVigasDentro(lista, layer, etiqueta, ancho, h, ejes = []) {
  const prim = [];
  for (const t of lista) {
    const l = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
    if (!(l > 0.1)) continue;
    const d = {x: (t.b.x - t.a.x) / l, y: (t.b.y - t.a.y) / l};
    const s = (p) => (p.x - t.a.x) * d.x + (p.y - t.a.y) * d.y;
    const cara0 = t.desde?.contorno?.length ? Math.max(0, ...t.desde.contorno.map(s)) : 0;
    const cara1 = t.hasta?.contorno?.length ? Math.min(l, ...t.hasta.contorno.map(s)) : l;
    const [s0, s1] = cara1 - cara0 > 0.3 ? [cara0, cara1] : [0, l];
    const m = (s0 + s1) / 2, n = {x: -d.y, y: d.x}, centro = {x: t.a.x + d.x * m, y: t.a.y + d.y * m};
    // Franja libre de la viga a lo ancho: toda, o la mitad más ancha si un eje paralelo la cruza.
    let f0 = -ancho / 2, f1 = ancho / 2;
    for (const e of ejes) {
      const ve = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, le = Math.hypot(ve.x, ve.y) || 1;
      if (Math.abs((ve.x * d.y - ve.y * d.x) / le) > 0.05) continue;
      const o = ((e.p.x - centro.x) * n.x + (e.p.y - centro.y) * n.y);
      if (o <= f0 || o >= f1) continue;
      if (o - f0 >= f1 - o) f1 = o; else f0 = o;
    }
    // Ancho de letra ~0.8 de su altura (la que usa la revisión de encimados, con margen).
    const alto = Math.min(h * 0.45, (f1 - f0) * 0.6, ((s1 - s0) * 0.9) / (0.8 * etiqueta.length));
    if (alto < 0.04) continue;
    const off = (f0 + f1) / 2;
    let ang = (Math.atan2(d.y, d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    prim.push(text(layer, pt({x: centro.x + n.x * off, y: centro.y + n.y * off}), etiqueta, Math.round(alto * 1000) / 1000, Math.round(ang * 10) / 10));
  }
  return prim;
}

// espesorFijo: el que indicó el ingeniero (corrección en el chat); si no, por la luz.
// losaMaciza: true solo si el ingeniero pidió maciza en baños o tanques (por defecto, aligerado en toda la planta).
// conVacios: false en la losa de techo (la escalera no sube: la losa es continua).
// volados: los de voladosDesdePlanta (pasillo en voladizo), en el marco de esta planta.
// alero: m de losa fuera de las columnas; null = el del criterio (techo). Una losa de entrepiso
// termina en la cara de la viga (alero 0), como la dibuja el ingeniero.
// panosMacizos: paños [["33–37´", "H–E´"], …] donde el ingeniero confirmó losa maciza (los que nombró la
// pregunta del agente): van macizos aunque esta planta no rotule el baño.
function aligeradoDeBloque({lectura, items = [], k = 1, espesorFijo = null, losaMaciza = false, todaMaciza = false, panosMacizos = null, conVacios = true, volados = [], alero: aleroPedido = null, tipoCimentacion = null, pisos = 1, vigaSecundaria = null, aleroParaleloA = null, columnetas = false, cargas = null, barrasAnalisis = null, corridasVigas = null, peralteExtra = null, deBloque = null, cambios = [], planta = null, sismoAprox = null, luzSobrePeralte = null, reaccionCubierta = null, alturaEscalera = 3}) {
  const columnas = lectura.columnas;
  // Con volado los ejes pasan su borde (las burbujas quedan fuera de la losa).
  const bordeVolado = (() => {
    if (!volados.length) return [];
    const pn = huellaColumnas(columnas), ud = direccionPrincipal(lectura.ejes);
    return extenderLosa(desplazarPoligono(pn, CRITERIOS.aligerado.alero), pn, volados, ud, {x: -ud.y, y: ud.x});
  })();
  const base = deBloque?.base ?? primitivasBase(lectura.ejes, columnas, {extra: bordeVolado});
  const {h} = base;
  const prim = [];
  // Columnetas en la losa solo si el despacho las dibuja ahí (estilo aprendido de sus planos).
  for (const c of columnetas ? lectura.columnetas ?? [] : []) {
    if (!(c.contorno?.length >= 3)) continue;
    prim.push(pline(L.COLUMNETAS, c.contorno.map(pt), true));
    const xs = c.contorno.map((q) => q.x), ys = c.contorno.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    prim.push(line(L.COLUMNETAS, pt({x: x0, y: y0}), pt({x: x1, y: y1})), line(L.COLUMNETAS, pt({x: x0, y: y1}), pt({x: x1, y: y0})));
  }

  // Vigas en los ejes, entre caras de columnas. Con las reglas del despacho: las que reciben las
  // viguetas (perpendiculares a ellas) con el peralte de la mayor luz libre de esas vigas (el
  // despacho usa una sola sección: módulo 1, luces 4.43 y 6.23 → V(0.30x0.60)); las paralelas a
  // las viguetas, el peralte de las que no cargan losa (0.40); ancho = espesor de la columna o
  // placa donde llegan, hasta 0.30 (módulo 14: columnas de 0.25 → V(0.25x0.40)).
  // Sin reglas: peralte por la luz entre ejes de cada tramo.
  const tramos = partirEnApoyos(tramosEntreColumnas(columnas), columnas);
  // Reglas del tipo de cimentación del proyecto (platea / zapatas): las de su sistema estructural.
  const reglasVigas = (tipoCimentacion ? reglasPara(tipoCimentacion)?.vigas : REGLAS_DESPACHO.vigas) ?? null;
  const conReglas = Boolean(reglasVigas?.luzSobrePeralte);
  const dirViguetas = direccionViguetas(lectura.ejes, direccionPrincipal(lectura.ejes));
  const cargaLosa = (t) => !dirViguetas || Math.abs(t.d.x * dirViguetas.x + t.d.y * dirViguetas.y) < 0.5;
  // Con las reglas del despacho, la sección principal sale de la mayor luz ENTRE EJES que carga
  // losa; una línea que carga pero salva menos de 0.8 de esa luz va con la secundaria (ilo 4:
  // 10.49 m → 0.85, 5.61 m → 0.50), y el peralte crece con los pisos (seccionVigaDespacho).
  const luzEjesDe = (t) => t.luzPropia ?? Math.hypot(t.hasta.nodo.x - t.desde.nodo.x, t.hasta.nodo.y - t.desde.nodo.y);
  const cargan = tramos.filter(cargaLosa);
  const luzMayor = Math.max(0, ...cargan.map(luzEjesDe));
  const lineaMayor = new Map();
  for (const t of cargan) lineaMayor.set(t.eje, Math.max(lineaMayor.get(t.eje) ?? 0, luzEjesDe(t)));
  const hCaseta = luzSobrePeralte ? null : peralteCaseta({pisos, luces: tramos.map(luzEjesDe), secundaria: Number(vigaSecundaria) || CRITERIOS.vigas.peraltaMinimo, ladoColumna: Math.max(0, ...columnas.map((c) => { const m = ladosDe(c); return Math.max(m.b, m.h); }))});
  // Una secundaria que no alcanza sube con su línea, no con todas las de su sección (ILO 2: 0.70 en las de 7.5 a 8 m y
  // 0.50 en las de 5.5 m). Las que suben llevan el mismo peralte, para no pasar de dos secciones.
  const subidaDe = (t) => {
    if (!(peralteExtra?.[t.claveRegla] > 0)) return 0;
    if (!t.claveSeccion) return peralteExtra[t.claveRegla];
    return Math.max(...Object.entries(peralteExtra).filter(([k]) => k.startsWith("eje ") && k.endsWith(` ${t.claveSeccion}`)).map(([, x]) => x));
  };
  for (const t of tramos) {
    t.cargaLosa = cargaLosa(t);
    const principal = t.cargaLosa && (lineaMayor.get(t.eje) ?? 0) >= 0.8 * luzMayor;
    // La regla del despacho vale con platea y con zapatas (se midió en vinchos y en ilo, que es de zapatas).
    // Un tramo mucho más corto que el mayor de su línea lleva el peralte de su propia luz (ILO 3 y 4): la secundaria del
    // proyecto o L/12, lo que mande. Se calcula después con su sección, y si no cumple sube como cualquier otra.
    t.tramoCorto = principal && luzEjesDe(t) < (CRITERIOS.vigas.tramoCorto ?? 0) * lineaMayor.get(t.eje);
    t.seccion = seccionVigaDespacho({luzMayor: t.tramoCorto ? luzEjesDe(t) : luzMayor, principal, pisos: t.tramoCorto ? 1 : pisos, secundaria: vigaSecundaria, apoyos: [t.desde, t.hasta]}, reglasVigas, CRITERIOS.vigas);
    // Con cobertura liviana no carga losa: L/12 es de vigas con losa. Parte de L/16 (E.060 Tabla 9.1, simplemente
    // apoyada) y sube si su cálculo lo pide (laminas/techoLiviano.js).
    if (luzSobrePeralte && principal && !t.tramoCorto) t.seccion = {...t.seccion, h: Math.max(Number(vigaSecundaria) || CRITERIOS.vigas.peraltaMinimo, Math.round(Math.ceil(luzMayor / luzSobrePeralte / 0.05 - 1e-6) * 5) / 100)};
    if (hCaseta) t.seccion = {...t.seccion, h: hCaseta};
    // Peralte que pidió el diseño cuando la sección de la regla no alcanzó (laminasPlantilla).
    const clave = `${t.seccion.b.toFixed(2)}x${t.seccion.h.toFixed(2)}`;
    t.claveSeccion = !principal && !hCaseta && t.eje ? clave : null;
    // También el tramo corto de una secundaria conserva la suya si le alcanza (ILO 2: 0.70 en 8 m y 0.50 en 5.5 m del mismo eje).
    const corta = t.claveSeccion && luzEjesDe(t) < (CRITERIOS.vigas.tramoCorto ?? 0) * Math.max(...tramos.filter((q) => q.eje === t.eje).map(luzEjesDe));
    t.claveRegla = t.claveSeccion ? `eje ${String(t.eje).replace(/x/g, "X")} ${corta ? "tramo corto " : ""}${clave}` : `${t.tramoCorto ? "tramo corto " : ""}${clave}`;
    const subida = subidaDe(t);
    if (subida) t.seccion = {...t.seccion, h: Math.round((t.seccion.h + subida) * 100) / 100};
    // La medida que fijó el ingeniero manda sobre la regla y no se agranda sola.
    const fijo = cambios.length ? cambioDeViga(cambios, {eje: t.eje, desde: t.desde, hasta: t.hasta, columnas, planta}) : null;
    if (fijo) { t.seccion = {...t.seccion, b: fijo.b, h: fijo.h}; t.fija = true; }
    t.medida = `${t.seccion.b.toFixed(2)}x${t.seccion.h.toFixed(2)}`;
  }
  // Doble altura (aspa en la planta): las vigas que la cruzarían por dentro no van en ese entrepiso, solo las
  // de su borde. Así lo dibuja el despacho (ILO 3: ejes 23, 20 y 16 sin viga entre T y V; ILO 5: H, K y N).
  // La sección de las demás no cambia: se calculó con todas.
  const uP = direccionPrincipal(lectura.ejes), vP = {x: -uP.y, y: uP.x};
  const aspas = conVacios === false || planta === "techo" ? [] : vaciosConAspa(items, {puntos: columnas.flatMap((c) => c.contorno), u: uP, v: vP, k});
  const enElVacio = (t) => aspas.some((r) => {
    const s = [t.a, t.b].map((p) => ({u: p.x * uP.x + p.y * uP.y, v: p.x * vP.x + p.y * vP.y}));
    const entre = (e, lo, hi) => { const a = Math.max(Math.min(s[0][e], s[1][e]), lo), b = Math.min(Math.max(s[0][e], s[1][e]), hi); return b - a; };
    const adentro = (e, lo, hi) => Math.min(s[0][e], s[1][e]) > lo + 0.6 && Math.max(s[0][e], s[1][e]) < hi - 0.6;
    return (adentro("v", r.v0, r.v1) && entre("u", r.u0, r.u1) >= 0.8 * t.largo) || (adentro("u", r.u0, r.u1) && entre("v", r.v0, r.v1) >= 0.8 * t.largo);
  });
  const sinViga = tramos.filter(enElVacio).map((t) => ({eje: t.eje, entre: [t.desde.eje, t.hasta.eje]}));
  if (sinViga.length) tramos.splice(0, tramos.length, ...tramos.filter((t) => !enElVacio(t)));
  // Viga canal dibujada en los cortes de la arquitectura: el tramo del eje es su núcleo y lleva además labio y ala.
  const canales = planta === "techo" && items.length ? vigasCanal(items, lectura.ejes ?? [], k) : new Map();
  for (const t of tramos) {
    const f = canales.get(t.eje);
    if (!f) continue;
    if (!t.fija) t.seccion = {...t.seccion, b: f.nucleo.b, h: Math.max(f.nucleo.h, peralteExtra?.[t.claveRegla] ? t.seccion.h : 0)};
    t.medida = `${t.seccion.b.toFixed(2)}x${t.seccion.h.toFixed(2)}`;
    t.canal = {...f, acero: disenarAlas(f, {fc: CRITERIOS.concreto.vigas})};
    // La viga canal recibe la estructura metálica de la cubierta; sin su reacción, el cálculo está incompleto y se dice.
    if (!(reaccionCubierta?.cm >= 0 && reaccionCubierta?.cv >= 0 && reaccionCubierta.cm + reaccionCubierta.cv > 0)) t.pendiente = REACCION_CUBIERTA;
  }
  // Ancho de las vigas interiores (sobre muros, cumbrera): el más usado en los ejes.
  const anchoEjes = (() => { const c = new Map(); for (const t of tramos) c.set(t.seccion.b, (c.get(t.seccion.b) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; })();
  // V-101, V-102… significan la misma sección en todos los bloques.
  const medidasPlano = [...new Set([...(deBloque?.medidas ?? []), ...[...new Set(tramos.map((t) => t.medida))].sort((a, b) => Number(b.split("x")[1]) - Number(a.split("x")[1]))])];
  const medidas = medidasPlano.filter((m) => tramos.some((t) => t.medida === m));
  // Vigas del perímetro al ras de la cara exterior de las columnas, como el ingeniero (VINCHOS 1, 2
  // y 6: columna de 0.50-0.60 y viga de 0.30 con la cara de afuera alineada, no centrada en el eje).
  const caraColumnas = (n) => Math.max(...columnas.flatMap((c) => c.contorno.map((p) => p.x * n.x + p.y * n.y)));
  for (const t of tramos) {
    t.tipo = `V-${101 + medidasPlano.indexOf(t.medida)}`;
    for (const s of [1, -1]) {
      const n = {x: -t.d.y * s, y: t.d.x * s}, pr = (p) => p.x * n.x + p.y * n.y;
      const cara = Math.min(...[t.desde, t.hasta].map((c) => Math.max(...c.contorno.map(pr))));
      if (caraColumnas(n) - cara > 0.05) continue; // no es borde del edificio por ese lado
      const corrimiento = cara - t.seccion.b / 2 - pr(t.a);
      if (corrimiento > 0.02 && corrimiento < 0.5) {
        t.a = {x: t.a.x + n.x * corrimiento, y: t.a.y + n.y * corrimiento};
        t.b = {x: t.b.x + n.x * corrimiento, y: t.b.y + n.y * corrimiento};
      }
      break;
    }
    prim.push(banda(L.VIGAS, t.a, t.b, t.seccion.b));
  }
  // Borde del ala de la viga canal, hacia el lado que muestra el corte, y su nombre una vez por eje.
  for (const eje of canales.keys()) {
    const ts = tramos.filter((t) => t.eje === eje && t.canal);
    if (!ts.length) continue;
    const {d, canal} = ts[0], n = {x: -d.y, y: d.x}, pr = (p) => p.x * n.x + p.y * n.y, ys = columnas.map(pr);
    const lado = Math.sign((Math.min(...ys) + Math.max(...ys)) / 2 - pr(ts[0].a)) * (canal.haciaAdentro ? 1 : -1) || 1;
    const fuera = (p, w) => pt({x: p.x + n.x * lado * w, y: p.y + n.y * lado * w});
    const [a, b] = [ts[0].a, ts.at(-1)], fin = {x: b.a.x + d.x * b.largo, y: b.a.y + d.y * b.largo}, w = canal.nucleo.b / 2 + canal.ancho - canal.nucleo.b;
    prim.push(line(L.VIGAS, fuera(a, w), fuera(fin, w)));
    let ang = (Math.atan2(d.y, d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    const m = ts[Math.floor(ts.length / 2)];
    prim.push(text(L.VIGAS, fuera({x: m.a.x + (d.x * m.largo) / 2, y: m.a.y + (d.y * m.largo) / 2}, (canal.nucleo.b / 2 + w) / 2), `VIGA CANAL (VER SECCIÓN)${ts[0].pendiente ? " - PENDIENTE" : ""}`, h * 0.32, Math.round(ang * 10) / 10));
  }
  for (const medida of medidas) {
    const lista = tramos.filter((t) => t.medida === medida);
    // Como el expediente: "V(0.25x0.40)", dentro de la propia viga y en todos sus tramos (criterio del
    // especialista, observación del 09/12/2026).
    prim.push(...rotularVigasDentro(lista, L.VIGAS, `V(${medida})`, lista[0].seccion.b, h, lectura.ejes ?? []));
  }

  // Losa: la envolvente de las columnas, con alero alrededor.
  const pano = huellaColumnas(columnas);
  const alero = aleroPedido ?? CRITERIOS.aligerado.alero;
  const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
  // Techo inclinado: alero solo en los lados paralelos a la cumbrera (por donde cae el agua); los
  // hastiales terminan en el eje. Medido en los techos del ingeniero: 61 % → 81 % de lados bien.
  const porLado = aleroParaleloA ? (dir) => (Math.abs(dir.x * aleroParaleloA.x + dir.y * aleroParaleloA.y) > 0.7 ? alero : 0) : null;
  // El alero se mide desde el EJE extremo, como el ingeniero (borde a 0.55–0.60 m del eje), no
  // desde la cara de la columna: se descuenta lo que la columna sobresale del eje en ese lado.
  const posEjes = (eje) => (lectura.ejes ?? []).filter((e) => !e.inclinado).map((e) => {
    const d = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(d.x, d.y) || 1;
    return Math.abs((d.x * eje.x + d.y * eje.y) / l) < 0.26 ? ((e.p.x + e.q.x) / 2) * eje.x + ((e.p.y + e.q.y) / 2) * eje.y : null;
  }).filter((x) => x !== null);
  const desdeEje = (dir, nrm, a) => {
    const base = porLado ? porLado(dir) : alero;
    if (!(base > 0) || !nrm) return base;
    const e = Math.abs(nrm.x * u.x + nrm.y * u.y) > 0.7 ? u : Math.abs(nrm.x * v.x + nrm.y * v.y) > 0.7 ? v : null;
    const pos = e ? posEjes(e) : [];
    if (!pos.length) return base;
    const sgn = Math.sign(nrm.x * e.x + nrm.y * e.y);
    const ejeExtremo = sgn > 0 ? Math.max(...pos) : Math.min(...pos);
    const sobresale = sgn * (a.x * e.x + a.y * e.y - ejeExtremo);
    return sobresale > 0 && sobresale < base ? base - sobresale : base;
  };
  const losa = extenderLosa(alero > 0 ? desplazarPoligono(pano, alero, desdeEje) : pano, pano, volados, u, v);
  prim.push(pline(L.ALIGERADO, losa.map(pt), true));
  const proy = (p, eje) => p.x * eje.x + p.y * eje.y;
  // Vigas del volado, como el expediente: las vigas de los ejes que cruzan el volado siguen en
  // voladizo ("V VARIABLE") y una viga chata de borde ("VCH(20x20cm)") cierra la losa.
  const ladosConViga = new Set(), vigaQuitada = new Map();
  const vigasVolado = [], bordesVolado = []; // los bordes se dibujan cuando ya se sabe el espesor de la losa
  // Vigas chatas de borde: se calculan ANTES de dibujarlas, para que el ancho del plano y su rótulo sean los del
  // cálculo. Con parapeto o baranda (0.27 t/m) y una franja de losa de 0.30 m; M = wl²/8 entre dos apoyos (borde
  // de vacío) o wl²/10 si es continua (borde del volado). Si ni con 0.50 de ancho alcanza, deja de ser chata: es
  // una viga peraltada de 0.30 con h ≥ L/16 (E.060 9.6.2.1).
  const PARAPETO = 0.27, uu = (cm, cv) => 1.4 * cm + 1.7 * cv;
  const calcularBorde = (q) => {
    if (!cargas) return q;
    const probar = () => {
      const w = uu(PARAPETO + 2.4 * q.b * q.h + 0.3 * cargas.cm(espesor), 0.3 * cargas.cv), M = (w * q.luz ** 2) / (q.simple ? 8 : 10);
      q.armado = disenarSecundaria({b: q.b, h: q.h, Msup: M, Minf: M, Vu: (w * q.luz) / 2, fc: CRITERIOS.concreto.vigas});
      return q.armado.cumple;
    };
    while (!probar() && q.b < 0.5 - 1e-6) q.b = Math.round((q.b + 0.05) * 100) / 100;
    if (q.armado.cumple) return q;
    Object.assign(q, {tipo: "V", b: 0.3, h: Math.max(0.4, Math.ceil(q.luz / 16 / 0.05 - 1e-9) * 0.05)});
    while (!probar() && q.h < 1.2 - 1e-6) q.h += 0.05;
    q.h = Math.round(q.h * 100) / 100;
    return q;
  };
  // A lo largo del borde que rotula: con los ejes girados (u vertical) el rótulo salía atravesado, sobre las cotas.
  const giroDe = (p, q) => { const g = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI; return Math.round((g > 90.001 ? g - 180 : g <= -89.999 ? g + 180 : g) * 10) / 10; };
  const rotuloBorde = (q) => (q.tipo === "VCH" ? `VCH(${Math.round(q.b * 100)}x${Math.round(q.h * 100)}cm)` : `V(${q.b.toFixed(2)}x${q.h.toFixed(2)})`);
  for (const vo of volados) {
    const e = vo.lado[0] === "u" ? u : v, otra = vo.lado[0] === "u" ? v : u, s = vo.lado[1] === "1" ? 1 : -1;
    const lim = s > 0 ? Math.max(...pano.map((p) => proy(p, e))) : Math.min(...pano.map((p) => proy(p, e)));
    const borde = lim + s * vo.ancho;
    const [o0, o1] = rango(losa, otra);
    const P = (a, b) => ({x: e.x * a + otra.x * b, y: e.y * a + otra.y * b});
    // Ejes perpendiculares al borde (los que cruzan el volado) con viga.
    const cruzan = tramos.filter((t) => Math.abs(proy(t.d, e)) > 0.9).map((t) => proy(t.a, otra));
    // Dos vigas casi en línea (edificio9: tramos con centímetros de quiebre) son una sola viga de volado.
    const posiciones = [...new Set(cruzan.map((x) => Math.round(x * 100) / 100))].sort((m, n) => m - n).filter((x, i, xs) => !i || x - xs[i - 1] > 0.25);
    for (const b of posiciones) {
      prim.push(banda(L.VIGAS, P(lim, b), P(borde - s * 0.1, b), 0.25));
      prim.push(text(L.VIGAS, pt(P(lim + s * vo.ancho * 0.5, b + h * 0.45)), "V VARIABLE", h * 0.32, vo.lado[0] === "u" ? 0 : 90));
      vigasVolado.push({tipo: "V VARIABLE", eje: "", punto: P(lim, b), dir: {x: e.x * s, y: e.y * s}, b: 0.25, h: 0.4, largo: vo.ancho, trib: (() => { const q = [...posiciones].sort((m, n) => m - n), i = q.indexOf(b); return ((q[i + 1] ?? b) - (q[i - 1] ?? b)) / 2; })()});
    }
    bordesVolado.push(() => {
    const vb = calcularBorde({tipo: "VCH", eje: "", b: 0.2, h: espesor, largo: o1 - o0, luz: Math.max(0.5, ...[...posiciones].sort((m, n) => m - n).map((q, i, t) => (i ? q - t[i - 1] : 0)))});
    prim.push(banda(L.VIGAS, P(borde - (s * vb.b) / 2, o0), P(borde - (s * vb.b) / 2, o1), vb.b));
    prim.push(text(L.VIGAS, pt(P(borde + s * h * 0.6, (o0 + o1) / 2)), rotuloBorde(vb), h * 0.32, giroDe(P(borde, o0), P(borde, o1))));
    vigasVolado.push(vb);
    });
  }
  // Viga de borde que cierra la losa en el alero de un techo inclinado: chata, calculada como la del volado, en los
  // lados con alero que no tienen ya la suya (planillas del despacho: 0.20x0.20 en VINCHOS 1, 9 y 11; 0.30x0.25 en
  // el 4). Antes solo se metraba, con una sección fija, y ninguna lámina la dibujaba.
  // Donde los cortes muestran una viga canal, es ella la que cierra el alero; y sin vigas que lleguen al borde no hay
  // de qué apoyarla: no se inventa una luz.
  if (aleroParaleloA && alero > 0.3 && !canales.size) {
    const enU = Math.abs(proy(aleroParaleloA, u)) > 0.7, e = enU ? v : u, otra = enU ? u : v, nombreLado = enU ? "v" : "u";
    const [b0, b1] = rango(losa, e), [o0, o1] = rango(losa, otra), [p0, p1] = rango(pano, e);
    const P = (a, b) => ({x: e.x * a + otra.x * b, y: e.y * a + otra.y * b});
    const apoyos = [...new Set(tramos.filter((t) => Math.abs(proy(t.d, e)) > 0.9).map((t) => Math.round(proy(t.a, otra) * 100) / 100))].sort((m, n) => m - n);
    if (apoyos.length >= 2) for (const [s, borde, sale] of [[-1, b0, p0 - b0], [1, b1, b1 - p1]]) {
      if (sale < 0.3 || volados.some((q) => q.lado === `${nombreLado}${s > 0 ? 1 : 0}`)) continue;
      bordesVolado.push(() => {
        // Solo si la chata trabaja como tal: si entre sus apoyos hace falta una viga peraltada, el borde lo toma la losa
        // en voladizo y no se inventa otra viga principal en el alero (VINCHOS 11: 0.30x0.80 de 11 m).
        // Que la losa lo tome sola se comprueba abajo (bordesSinViga), con su aviso.
        const vb = calcularBorde({tipo: "VCH", eje: "", b: 0.2, h: espesor, largo: o1 - o0, luz: Math.max(0.5, ...apoyos.slice(1).map((q, i) => q - apoyos[i]))});
        if (vb.tipo !== "VCH") { vigaQuitada.set(`${nombreLado}${s > 0 ? 1 : 0}`, vb); return; }
        vb.enAlero = true; // fuera de los paños: el metrado no la resta de ellos
        ladosConViga.add(`${nombreLado}${s > 0 ? 1 : 0}`);
        prim.push(banda(L.VIGAS, P(borde - (s * vb.b) / 2, o0), P(borde - (s * vb.b) / 2, o1), vb.b));
        prim.push(text(L.VIGAS, pt(P(borde + s * h * 0.6, (o0 + o1) / 2)), rotuloBorde(vb), h * 0.32, giroDe(P(borde, o0), P(borde, o1))));
        vigasVolado.push(vb);
      });
    }
  }
  const centroPano = pano.reduce((acc, p) => ({x: acc.x + p.x / pano.length, y: acc.y + p.y / pano.length}), {x: 0, y: 0});

  // Edificio con grilla de varias celdas (módulos 1–13 de VINCHOS): como el ingeniero, un paño
  // por celda entre vigas de ejes; la escalera deja la celda abierta y los baños llevan losa
  // maciza. Con una sola celda (casetas como el módulo 14) se sigue el criterio de muros
  // interiores y viga de cumbrera.
  // Caras de los muros (metros), para limitar la losa maciza al ambiente húmedo.
  const murosLosa = items.length ? murosDelEdificio({columnas, items, k}).geometria.flatMap((g) => g.pts.slice(1).map((q, i) => [g.pts[i], q]).concat(g.cerrada && g.pts.length > 2 ? [[g.pts.at(-1), g.pts[0]]] : [])) : [];
  const grilla = celdasDeGrilla({lectura, tramos, losa, u, v, items, k, volados, muros: murosLosa, losaMaciza, panosMacizos});
  const conAspas = aspas.length ? abrirVacios(grilla ?? [{P: losa, tipo: "aligerada", motivo: null}], aspas, u, v) : grilla;
  const celdasBase = partirEscaleras(conAspas, conVacios ? escalerasEnPlanta({columnas, items, k}, u) : [], u, v)
    ?.map((c) => ((c.tipo === "maciza" && losaMaciza !== true && ["baños", "cisterna"].includes(c.motivo)) || (c.tipo === "abertura" && conVacios === false) ? {...c, tipo: "aligerada", motivo: c.motivo === "vacío" ? null : c.motivo} : c)) ?? null;
  // «La losa que sea maciza» (corrección del ingeniero): todos los paños, no solo los de los baños. Antes se
  // anotaba y el plano salía igual.
  const celdas = todaMaciza ? (celdasBase ?? [{P: losa, tipo: "aligerada", motivo: null}]).map((c) => (c.tipo === "aligerada" ? {...c, tipo: "maciza", motivo: "pedida"} : c))
    : celdasBase ? partirEnVigas(celdasBase, tramos, u, v) : null;
  // Muros interiores largos: la losa se divide en paños con una viga sobre cada uno.
  // La viga central es la de cumbrera (módulo XIV: "VCUMBRERA" sobre el muro central).
  const interiores = !celdas && items.length ? murosDelEdificio({columnas, items, k}).tramos.filter((t) => !t.exterior && t.largo >= 1.0) : [];
  // Los paños se miden sobre la losa con aleros (el expediente cuenta 6 + 6 viguetas).
  // Un solo paño con cisterna o tanque (VINCHOS 15): el ingeniero dibuja este techo aligerado y la
  // losa de la cisterna en su propio plano ("PLANO DE LOSA MACIZA CISTERNA"); aquí la losa sigue
  // aligerada y la maciza de la cisterna solo pasa al modelo (metrado).
  const textosLosa = !celdas ? items.filter((it) => it.tipo === "texto" && it.texto && it.centro && dentroDe({x: it.centro.x / k, y: it.centro.y / k}, losa)).map((it) => it.texto) : [];
  const cisternaUnica = !celdas && textosLosa.some((t) => AGUA.test(t));
  let panos = celdas ? celdas.filter((c) => c.tipo === "aligerada").map((c) => c.P) : [losa];
  const especiales = celdas ? celdas.filter((c) => c.tipo !== "aligerada") : [];
  const vigasInternas = [];
  // Con qué se calcula una cumbrera en esta planta (diseno/cumbrera.js), también la que se agrega después en el centro.
  const espesorCumbrera = espesorFijo ?? espesorAligerado(luzEntreEjes(lectura.ejes, u));
  const datosCumbrera = (dir = dirViguetas) => ({tramos: tramos.map((q) => ({a: q.a, b: {x: q.a.x + q.d.x * q.largo, y: q.a.y + q.d.y * q.largo}, d: q.d})), dirViguetas: dir, b: anchoEjes, cmLosa: cargas ? cargas.cm(espesorCumbrera) : null, cv: cargas?.cv ?? 0,
    secundaria: seccionVigaDespacho({luzMayor: 0, principal: false, secundaria: vigaSecundaria}, reglasVigas, CRITERIOS.vigas).h});
  for (const t of interiores) {
    const tramo = recortar(t.a, t.d, pano);
    if (!tramo) continue;
    const n = {x: -t.d.y, y: t.d.x};
    const nuevos = [];
    for (const P of panos) {
      const lados = [cortarSemiplano(P, t.a, n), cortarSemiplano(P, t.a, {x: -n.x, y: -n.y})].filter((q) => q.length >= 3 && areaDe(q) > 0.5);
      nuevos.push(...(lados.length === 2 ? lados : [P]));
    }
    if (nuevos.length === panos.length) continue;
    const previos = panos;
    panos = nuevos;
    const largoInterior = Math.hypot(tramo[1].x - tramo[0].x, tramo[1].y - tramo[0].y);
    // Sobre un muro no carga como viga de pórtico: peralte de las que no cargan losa.
    // No carga losa: la sección secundaria del proyecto, con el ancho de las vigas de los ejes.
    let sec = {...seccionVigaDespacho({luzMayor: largoInterior, principal: false, secundaria: vigaSecundaria}, reglasVigas, CRITERIOS.vigas), ...(anchoEjes ? {b: anchoEjes} : {})};
    const m = {x: (tramo[0].x + tramo[1].x) / 2, y: (tramo[0].y + tramo[1].y) / 2};
    const [n0, n1] = rango(pano, n);
    const central = Math.abs(proy(m, n) - proy(centroPano, n)) < 0.2 * (n1 - n0);
    // Bajo cobertura liviana no hay losa que apoyar en el muro: solo queda la cumbrera (VINCHOS 13: una «V» de
    // 14 m y 0.40 de peralte salía de una línea leída como muro).
    if (luzSobrePeralte && !central) { panos = previos; continue; }
    let armadoCumbrera = null;
    if (central) {
      // La cumbrera se calcula antes de dibujarla: las viguetas corren paralelas a ella y se apoya en las vigas que cruza.
      const c = cumbreraSobreVigas({a: tramo[0], d: t.d, s0: Math.min(proy(tramo[0], t.d), proy(tramo[1], t.d)), s1: Math.max(proy(tramo[0], t.d), proy(tramo[1], t.d))}, datosCumbrera(t.d));
      sec = {b: c.b, h: c.h};
      armadoCumbrera = c.armado;
    }
    vigasInternas.push({tramo, d: t.d, sec, nombre: central ? "VCUMBRERA" : "V", ...(armadoCumbrera ? {armado: armadoCumbrera} : {})});
    prim.push(banda(L.VIGAS, tramo[0], tramo[1], sec.b));
    let ang = (Math.atan2(t.d.y, t.d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    prim.push(text(L.VIGAS, pt({x: m.x + n.x * (sec.b / 2 + h * 0.4), y: m.y + n.y * (sec.b / 2 + h * 0.4)}), `${central ? "VCUMBRERA" : "V"} (${sec.b.toFixed(2)}x${sec.h.toFixed(2)})`, h * 0.36, Math.round(ang * 10) / 10));
  }

  // Cada paño: viguetas @0.40 en su luz corta, con el símbolo del expediente
  // (bastón 1Ø3/8" a lo largo de la luz, trazos de viguetas junto a los apoyos,
  // flecha de dirección) y su rótulo.
  let viguetas = 0, luz = 0;
  const hp = h * 0.36;
  // Altura legible impresa a 1/50: paños ≥ 2.4 mm (0.12 m) y acero ≥ 1.7 mm (0.085 m); antes salían a ~1.2 mm.
  const hPano = Math.max(hp, 0.12), hAcero = Math.max(hp * 0.72, 0.085);
  // El espesor lo manda la luz entre ejes (vigas), no la de los paños entre muros:
  // módulo 09, ejes a 5.8 y 6.1 m → e=0.25 en toda la losa, como el ingeniero.
  const luzEjes = luzEntreEjes(lectura.ejes, u);
  // Paños numerados de izquierda a derecha (y de arriba hacia abajo), como en el expediente.
  const centroDe = (P) => P.reduce((acc, p) => ({x: acc.x + p.x / P.length, y: acc.y + p.y / P.length}), {x: 0, y: 0});
  panos.sort((a, b) => { const ca = centroDe(a), cb = centroDe(b); return Math.abs(proy(ca, u) - proy(cb, u)) > 0.3 ? proy(ca, u) - proy(cb, u) : proy(cb, v) - proy(ca, v); });
  // Dirección de la planta: las viguetas salvan la luz corta de la grilla de ejes (la mayor
  // separación entre ejes en cada dirección; medido en los planos del ingeniero). Los paños de
  // volado la siguen: medidos con el volado incluido darían la dirección cruzada.
  const separaciones = (eje) => {
    const pos = [...new Set((lectura.ejes ?? []).filter((e) => !e.inclinado).map((e) => {
      const d = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, l = Math.hypot(d.x, d.y) || 1;
      return Math.abs(proy(d, eje) / l) < 0.26 ? Math.round(proy({x: (e.p.x + e.q.x) / 2, y: (e.p.y + e.q.y) / 2}, eje) * 100) / 100 : null;
    }).filter((x) => x !== null))].sort((a, b) => a - b);
    return pos.slice(1).map((x, i) => x - pos[i]).filter((d) => d > 0.3);
  };
  const [su, sv] = [separaciones(u), separaciones(v)];
  const direccionPlanta = su.length && sv.length ? (Math.max(...su) <= Math.max(...sv) ? "u" : "v") : null;
  const panosVolado = new Set((celdas ?? []).filter((c) => c.motivo === "volado").map((c) => c.P));
  // Dirección que fija la grilla (celdasDeGrilla): la de los apoyos de las viguetas, igual en todos los paños.
  const dirDeGrilla = new Map((celdas ?? []).filter((c) => c.dir).map((c) => [c.P, c.dir]));
  const cumbreraP = vigasInternas.find((x) => x.nombre === "VCUMBRERA");
  const espesorLosa = espesorFijo ?? espesorAligerado(Math.max(luzEjes, ...panos.map((P) => {
    const [u0, u1] = rango(P, u), [v0, v1] = rango(P, v);
    return Math.max(0.5, Math.min(u1 - u0, v1 - v0) - 2 * alero);
  })));
  const fichas = panos.map((P) => {
    const [u0, u1] = rango(P, u), [v0, v1] = rango(P, v);
    const corta = cumbreraP ? (Math.abs(proy(cumbreraP.d, u)) >= Math.abs(proy(cumbreraP.d, v)) ? "u" : "v")
      : dirDeGrilla.get(P) ?? (panosVolado.has(P) && direccionPlanta ? direccionPlanta : u1 - u0 <= v1 - v0 ? "u" : "v");
    const Pin = interseccionConvexa(P, pano), Q = Pin?.length >= 3 ? Pin : P;
    const [d0, d1] = rango(Q, corta === "u" ? u : v), [r0, r1] = rango(Q, corta === "u" ? v : u);
    return {corta, d0, d1, r0, r1};
  });
  // Dos paños son continuos si se tocan en el apoyo y comparten al menos la mitad de su ancho.
  const vecino = (i, lado) => fichas.findIndex((g, j) => j !== i && g.corta === fichas[i].corta
    && Math.abs(lado > 0 ? g.d0 - fichas[i].d1 : g.d1 - fichas[i].d0) < 0.4
    && Math.min(g.r1, fichas[i].r1) - Math.max(g.r0, fichas[i].r0) >= 0.5 * Math.min(g.r1 - g.r0, fichas[i].r1 - fichas[i].r0));
  const bApoyo = anchoEjes ?? 0.25;
  const disenos = panos.map((_, i) => {
    if (!cargas) return null;
    const fila = [i];
    for (let j = vecino(i, -1); j >= 0 && !fila.includes(j) && fila.length < 8; j = vecino(j, -1)) fila.unshift(j);
    const pos = fila.length - 1;
    for (let j = vecino(i, 1); j >= 0 && !fila.includes(j) && fila.length < 8; j = vecino(j, 1)) fila.push(j);
    const r = disenarVigueta(fila.map((j) => { const luz = Math.max(0.6, fichas[j].d1 - fichas[j].d0); return {luz, libre: Math.max(0.4, luz - bApoyo)}; }), {h: espesorLosa, cm: cargas.cm(espesorLosa), cv: cargas.cv, fc: CRITERIOS.concreto.losa});
    const t = r.tramos[pos];
    // Bastón de cada apoyo, criterio del especialista (observación del 09/12/2026): un tercio de la luz
    // libre y el mismo largo a los dos lados del apoyo (con la mayor de las dos luces), también en el
    // apoyo extremo. Se dibuja y rotula desde el eje: ln/3 desde la cara + medio apoyo.
    const libreDe = (j) => Math.max(0.4, Math.max(0.6, fichas[j].d1 - fichas[j].d0) - bApoyo);
    const tercio = (...js) => Math.round(Math.ceil((Math.max(...js.map(libreDe)) / 3 + bApoyo / 2) / 0.05 - 1e-6) * 5) / 100;
    // Un solo largo en toda la fila de viguetas (la mayor luz libre): así cada paño lleva el mismo a la
    // izquierda y a la derecha, y la losa típica y la de techo salen iguales.
    const bastonIzq = tercio(...fila), bastonDer = bastonIzq;
    // Mismo bastón en todos los apoyos de la fila de viguetas (especialista, 09/12/2026: «siempre es lo
    // mismo»): el mayor que pide el diseño, también en el apoyo extremo.
    const conBarras = r.apoyos.filter((x) => x.barras);
    const mayor = conBarras.length === r.apoyos.length ? conBarras.reduce((m, x) => (areaBarras(x.barras) > areaBarras(m.barras) ? x : m)) : null;
    return {Mu: t.Mu, vu: t.vu, fiVc: t.fiVc, inferior: t.inferior, izq: mayor ?? r.apoyos[pos], der: mayor ?? r.apoyos[pos + 1], extremoIzq: pos === 0, extremoDer: pos === fila.length - 1, ensanche: t.ensanche, bastonIzq, bastonDer};
  });
  const sinSolucion = [];
  const datosPanos = panos.map((P, i) => {
    // Interior del paño entre vigas (sin aleros): ahí van el bastón y los trazos.
    const Pin = interseccionConvexa(P, pano);
    const [u0, u1] = rango(P, u), [v0, v1] = rango(P, v);
    // Con viga de cumbrera las viguetas corren paralelas a ella y se apoyan en las vigas
    // de los ejes que la cruzan (módulo XIV); con grilla, entre sus apoyos; si no, en la luz corta del paño.
    const cumbrera = vigasInternas.find((x) => x.nombre === "VCUMBRERA");
    const corta = cumbrera ? (Math.abs(proy(cumbrera.d, u)) >= Math.abs(proy(cumbrera.d, v)) ? "u" : "v")
      : dirDeGrilla.get(P) ?? (panosVolado.has(P) && direccionPlanta ? direccionPlanta : u1 - u0 <= v1 - v0 ? "u" : "v");
    const dir = corta === "u" ? u : v, reparto = corta === "u" ? v : u;
    const luzPano = Math.max(0.5, fichas[i].d1 - fichas[i].d0); // luz entre apoyos: solo el paño del borde descuenta su alero
    const [r0, r1] = corta === "u" ? [v0, v1] : [u0, u1];
    const n = Math.max(1, Math.floor((r1 - r0) / SEPARACION_VIGUETAS));
    viguetas += n; luz = Math.max(luz, luzPano);
    const centro = P.reduce((acc, p) => ({x: acc.x + p.x / P.length, y: acc.y + p.y / P.length}), {x: 0, y: 0});
    let cr = proy(centro, reparto); // línea del paño donde va dibujado el acero
    // Acero de la vigueta como el ingeniero: abajo la barra corrida de apoyo a apoyo con sus ganchos;
    // arriba el bastón de cada apoyo con su largo (gancho solo en el apoyo extremo), y el acero de cada uno.
    // Si ahí los rótulos del acero caen sobre otros textos (nombres de viga, columnas), se corre.
    const ocupadas = cajasDeTextos([...base.primitivas, ...prim]);
    const libreEn = (r) => {
      const e = recortar({x: reparto.x * r, y: reparto.y * r}, dir, Pin) ?? recortar({x: reparto.x * r, y: reparto.y * r}, dir, P);
      if (!e) return false;
      const xs = [], ys = [];
      for (const q of e) for (const o of [-0.35, 0.5]) { xs.push(q.x + reparto.x * o); ys.push(q.y + reparto.y * o); }
      const c = {x0: Math.min(...xs) + Math.abs(dir.x) * 0.15, x1: Math.max(...xs) - Math.abs(dir.x) * 0.15, y0: Math.min(...ys) + Math.abs(dir.y) * 0.15, y1: Math.max(...ys) - Math.abs(dir.y) * 0.15};
      return !ocupadas.some((b) => b.x0 < c.x1 && c.x0 < b.x1 && b.y0 < c.y1 && c.y0 < b.y1);
    };
    const anchoP = r1 - r0, opcionesR = [0, 0.12, -0.12, 0.22, -0.22, 0.3, -0.3].map((f) => cr + f * anchoP).filter((r) => r > r0 + 0.5 && r < r1 - 0.65);
    cr = opcionesR.find(libreEn) ?? cr;
    const eje = recortar({x: reparto.x * cr, y: reparto.y * cr}, dir, Pin) ?? recortar({x: reparto.x * cr, y: reparto.y * cr}, dir, P);
    const dz = disenos[i];
    let armado = null;
    if (eje && (!dz || !dz.inferior || !dz.izq.barras || !dz.der.barras)) {
      if (dz) sinSolucion.push(i + 1 + (deBloque?.desde ?? 0));
      const [a, b] = eje;
      prim.push(banda(L.ACERO_LONG, {x: a.x + dir.x * 0.08, y: a.y + dir.y * 0.08}, {x: b.x - dir.x * 0.08, y: b.y - dir.y * 0.08}, 0.03));
      prim.push(text(L.VIGUETAS, pt({x: (a.x + b.x) / 2 + reparto.x * hp, y: (a.y + b.y) / 2 + reparto.y * hp}), dz ? "ACERO POR DEFINIR" : "1Ø3/8\"", hp * 0.8));
    } else if (eje) {
      const [p0, p1] = proy(eje[0], dir) <= proy(eje[1], dir) ? eje : [eje[1], eje[0]];
      const L0 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const en = (s, r) => pt({x: p0.x + dir.x * s + reparto.x * r, y: p0.y + dir.y * s + reparto.y * r});
      const barra = (puntos) => prim.push({type: "pline", layer: L.ACERO_LONG, points: puntos, closed: false});
      const g = 0.16, sep = hAcero * 0.85;
      let giro = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
      if (giro > 90) giro -= 180; else if (giro <= -90) giro += 180;
      giro = Math.round(giro * 10) / 10;
      barra([en(0.06, g), en(0.06, 0), en(L0 - 0.06, 0), en(L0 - 0.06, g)]);
      // ln/3 a cada lado del apoyo (disenos), el mismo largo en toda la fila; si en un paño corto los dos
      // bastones se juntan, el acero de arriba pasa corrido de apoyo a apoyo (como se arma en obra).
      // Corrido si entre los dos bastones quedarían menos de 0.30 m (no se deja un hueco de acero tan corto), con
      // la luz entre ejes (la misma en la losa típica y en la de techo) o lo dibujado si es menor.
      const li = dz.bastonIzq, ld = dz.bastonDer, corrido = li + ld > Math.min(L0, luzPano) - 0.3;
      const ganchoI = dz.extremoIzq ? [en(0.06, g * 2 - 0.1), en(0.06, g * 2)] : [en(0, g * 2)];
      const ganchoD = dz.extremoDer ? [en(L0 - 0.06, g * 2), en(L0 - 0.06, g * 2 - 0.1)] : [en(L0, g * 2)];
      const largoTxt = textoBarras(dz.izq.barras).length;
      const ht = Math.min(hAcero, ((corrido ? L0 / 2 : Math.min(li, ld)) * 0.92) / (largoTxt * 0.75)), rotulo = (s, r, t, alto = ht) => prim.push(text(L.VIGUETAS, en(s, r), t, alto, giro));
      if (corrido) {
        barra([...ganchoI, ...ganchoD]);
        rotulo(L0 / 2, g * 2 + sep, textoBarras(dz.izq.barras));
        rotulo(L0 / 2, g * 2 - sep * 0.9, L0.toFixed(2).replace(/^0/, ""), ht * 0.85);
      } else {
        barra([...ganchoI, en(li, g * 2)]);
        barra([...ganchoD.reverse(), en(L0 - ld, g * 2)]);
        rotulo(li / 2 + 0.05, g * 2 + sep, textoBarras(dz.izq.barras));
        rotulo(L0 - ld / 2 - 0.05, g * 2 + sep, textoBarras(dz.der.barras));
        rotulo(li / 2 + 0.05, g * 2 - sep * 0.9, li.toFixed(2).replace(/^0/, ""), ht * 0.85);
        rotulo(L0 - ld / 2 - 0.05, g * 2 - sep * 0.9, ld.toFixed(2).replace(/^0/, ""), ht * 0.85);
      }
      rotulo(L0 / 2, -sep, textoBarras(dz.inferior), hAcero);
      armado = {inferior: dz.inferior, ensanche: dz.ensanche, calculo: {Mu: dz.Mu, MuIzq: dz.izq.Mu, MuDer: dz.der.Mu, vu: dz.vu, fiVc: dz.fiVc},
        superior: corrido ? dz.izq.barras.map((q) => ({...q, largo: L0, apoyo: "corrido de apoyo a apoyo"}))
          : [...dz.izq.barras.map((q) => ({...q, largo: li, apoyo: "inicial"})), ...dz.der.barras.map((q) => ({...q, largo: ld, apoyo: "final"}))]};
      if (dz.ensanche > 0) rotulo(L0 / 2, -sep * 2.6, `ENSANCHE ALTERNADO ${dz.ensanche.toFixed(2)} m`, hAcero * 0.9);
    }
    // Trazos de viguetas (pares) junto a cada apoyo, @0.40 a lo ancho del paño.
    for (let s = r0 + SEPARACION_VIGUETAS / 2; s < r1 - 0.1; s += SEPARACION_VIGUETAS) {
      // Ni sobre una viga paralela ni sobre el acero y sus rótulos.
      if (armado && s > cr - 0.3 && s < cr + 0.5) continue;
      if (tramos.some((t) => Math.abs(proy(t.d, dir)) > 0.99 && Math.abs(proy(t.a, reparto) - s) < t.seccion.b / 2 + 0.06 && Math.min(proy(t.a, dir), proy(t.b, dir)) < fichas[i].d1 && Math.max(proy(t.a, dir), proy(t.b, dir)) > fichas[i].d0)) continue;
      const tramo = recortar({x: reparto.x * s, y: reparto.y * s}, dir, Pin);
      if (!tramo) continue;
      for (const [p, sg] of [[tramo[0], 1], [tramo[1], -1]]) {
        // Marca de vigueta como el ingeniero (receta medida en sus planos): par de trazos a la
        // separación de la vigueta y del largo que él usa.
        const par = receta("vigueta.separacionPar", 0.05, [0.03, 0.15]) / 2, largoMarca = receta("vigueta.largo", 0.32, [0.2, 0.8]);
        for (const off of [-par, par]) {
          const q0 = {x: p.x + dir.x * sg * 0.1 + reparto.x * off, y: p.y + dir.y * sg * 0.1 + reparto.y * off};
          prim.push(line(L.VIGUETAS, pt(q0), pt({x: q0.x + dir.x * sg * largoMarca, y: q0.y + dir.y * sg * largoMarca})));
        }
      }
    }
    // Flecha de dirección de las viguetas y rótulo del paño.
    const medio = Math.min(0.6, luzPano * 0.25), desp = Math.min((r1 - r0) * 0.25, 0.5);
    // La flecha se aparta del acero del paño y de su llamada de ensanche, que va hasta 2.6 renglones debajo de la barra.
    let rf = proy(centro, reparto) + desp;
    if (armado && rf > cr - hAcero * 3.4 && rf < cr + 0.55) rf = [cr + 0.6, cr - hAcero * 3.4 - 0.1].filter((q) => q > r0 + 0.2 && q < r1 - 0.2).sort((p, q) => Math.abs(p - rf) - Math.abs(q - rf))[0] ?? rf;
    const df = rf - proy(centro, reparto), c2 = {x: centro.x + reparto.x * df, y: centro.y + reparto.y * df};
    const A = {x: c2.x - dir.x * medio, y: c2.y - dir.y * medio}, B = {x: c2.x + dir.x * medio, y: c2.y + dir.y * medio};
    const punta = (p, sentido) => {
      const kk = h * 0.45, atras = {x: p.x - dir.x * kk * sentido, y: p.y - dir.y * kk * sentido};
      return [line(L.LAMINA, pt(p), pt({x: atras.x + reparto.x * kk * 0.5, y: atras.y + reparto.y * kk * 0.5})), line(L.LAMINA, pt(p), pt({x: atras.x - reparto.x * kk * 0.5, y: atras.y - reparto.y * kk * 0.5}))];
    };
    prim.push(line(L.LAMINA, pt(A), pt(B)), ...punta(B, 1), ...punta(A, -1));
    const espesorPano = espesorFijo ?? espesorAligerado(Math.max(luzPano, luzEjes));
    const r = {x: centro.x - reparto.x * desp, y: centro.y - reparto.y * desp};
    const etiqueta = `LOSA ALIGERADA E=${Math.round(espesorPano * 100)}CM\\P(${n} VIGUETAS)`;
    const valor = (panos.length > 1 || deBloque) ? `Paño ${String(i + 1 + (deBloque?.desde ?? 0)).padStart(2, "0")}${r1 - r0 < 1.3 ? ` · E=${Math.round(espesorPano * 100)}CM (${n} VIGUETAS)` : `\\P${etiqueta}`}` : etiqueta; // un volado angosto no da para tres renglones
    // El rótulo busca lugar libre dentro de su paño (en paños chicos chocaba con las llamadas
    // 1Ø3/8" del bastón y con los rótulos de columnas: módulo 09).
    const flecha = {x0: Math.min(A.x, B.x) - h * 0.3, y0: Math.min(A.y, B.y) - h * 0.3, x1: Math.max(A.x, B.x) + h * 0.3, y1: Math.max(A.y, B.y) + h * 0.3, h: hp};
    const corto = `E=${Math.round(espesorPano * 100)}CM (${n} VIG.)`;
    // En un paño angosto el rótulo va en renglones cortos (nombre / espesor / viguetas) antes que perder el espesor.
    const nombrePano = `Paño ${String(i + 1 + (deBloque?.desde ?? 0)).padStart(2, "0")}`;
    const variantes = (panos.length > 1 || deBloque) ? [`Paño ${String(i + 1 + (deBloque?.desde ?? 0)).padStart(2, "0")}\\P${corto}`, `P-${String(i + 1 + (deBloque?.desde ?? 0)).padStart(2, "0")} ${corto}`, `${nombrePano}\\PE=${Math.round(espesorPano * 100)}CM\\P(${n} VIG.)`, `(${n} VIG.)`] : [corto, `E=${Math.round(espesorPano * 100)}CM\\P(${n} VIG.)`, `(${n} VIG.)`];
    const zonaRotulo = Pin?.length >= 3 ? Pin : P;
    // Si no entra libre (paño angosto con el rótulo del volado o de una viga), se prueba con letra menor.
    const ocupadasPano = [...cajasDeTextos([...base.primitivas, ...prim]), flecha], segmentosPano = segmentosDeLineas([...base.primitivas, ...prim], zonaRotulo);
    let sitio = null;
    for (const f of [1, 0.8, 0.65]) {
      const s = ubicarSinEncimar({valor, variantes, h: hPano * f, preferido: r, zona: zonaRotulo, ocupadas: ocupadasPano, segmentos: segmentosPano});
      if (!sitio || sitio.libre === false) sitio = s;
      if (s.libre !== false && s.sinCruces !== false) { sitio = s; break; }
    }
    // Derecho no entra limpio: a 90°, a lo largo del paño, antes que perder el número de viguetas.
    if (sitio.libre === false || sitio.sinCruces === false) {
      const varios = panos.length > 1 || deBloque ? `${nombrePano} · ` : "";
      const s = ubicarGirado({valor: `${varios}${corto}`, variantes: [`${varios}E=${Math.round(espesorPano * 100)}CM\\P(${n} VIG.)`, ...variantes], h: hPano * 0.8, preferido: r, zona: zonaRotulo, ocupadas: ocupadasPano, segmentos: segmentosPano});
      if (s.libre !== false && s.sinCruces !== false) sitio = {...s, h: Math.min(s.h, hPano * 0.65)}; // se busca con una letra mayor: queda con aire a las viguetas
    }
    // Pasillo de 1 m (edificio9): si el rótulo completo cae sobre el acero, queda el nombre; el espesor ya va en los demás paños.
    if ((sitio.libre === false || sitio.sinCruces === false) && (panos.length > 1 || deBloque)) {
      const solo = ubicarSinEncimar({valor: nombrePano, variantes: [`P-${nombrePano.slice(-2)}`], h: hPano * 0.65, preferido: r, zona: zonaRotulo, ocupadas: ocupadasPano, segmentos: segmentosPano});
      if (solo.libre !== false && (solo.sinCruces !== false || sitio.libre === false)) sitio = solo;
    }
    // En un paño angosto donde no cabe (menos de 3 m²) el rótulo se omite: encimado no se lee.
    // Sus viguetas tampoco cuentan en el total rotulado, que es lo que afirma el mensaje del agente.
    if (sitio.libre !== false || areaDe(P) >= 3) prim.push(text(L.TEXTO_LOSA, pt(sitio), sitio.valor, sitio.h, sitio.rot ?? 0));
    else viguetas -= n;
    return {pano: i + 1 + (deBloque?.desde ?? 0), linea: cr, ...(armado ? {armado} : {}), viguetas: n, luz: luzPano, espesor: espesorPano, area: areaDe(Pin?.length >= 3 && areaDe(Pin) > 0.1 * areaDe(P) ? Pin : P), ancho: r1 - r0};
  });
  // (La viga de borde VCH en esos lados se probó: misma semejanza y menos precisión; no va.)
  const espesor = espesorFijo ?? espesorAligerado(Math.max(luz, luzEjes));
  bordesVolado.forEach((dibujar) => dibujar());

  // Losa maciza (baños, SS.HH.) con su malla, y vacío de escalera con aspa, como el expediente.
  const especialesModelo = [];
  for (const c of especiales) {
    const Pin = interseccionConvexa(c.P, pano);
    const centro = Pin.reduce((acc, p) => ({x: acc.x + p.x / Pin.length, y: acc.y + p.y / Pin.length}), {x: 0, y: 0});
    prim.push(pline(L.ALIGERADO, Pin.map(pt), true));
    if (c.tipo === "maciza") {
      // Acero de la losa maciza (diseno/platea.js): abajo y arriba, en las dos direcciones.
      const [mu0, mu1] = rango(Pin, u), [mv0, mv1] = rango(Pin, v);
      c.diseno = cargas?.cmMaciza ? disenarMaciza({ancho: mu1 - mu0, largo: mv1 - mv0, h: espesor, cm: cargas.cmMaciza(espesor), cv: cargas.cv, fc: CRITERIOS.concreto.losa}) : null;
      const acero = c.diseno?.cumple ? `\\PINF. Ø${c.diseno.inferior.barra} @${c.diseno.inferior.sep.toFixed(2)}\\PSUP. Ø${c.diseno.superior.barra} @${c.diseno.superior.sep.toFixed(2)}` : "";
      const valor = `LOSA MACIZA E=${Math.round(espesor * 100)}CM${acero}`;
      const sitio = ubicarSinEncimar({valor, variantes: [`MACIZA E=${Math.round(espesor * 100)}${acero}`, `LOSA MACIZA E=${Math.round(espesor * 100)}CM`, `MACIZA E=${Math.round(espesor * 100)}`], h: Math.max(hp, 0.1), preferido: centro, zona: Pin, ocupadas: cajasDeTextos([...base.primitivas, ...prim])});
      prim.push(text(L.TEXTO_LOSA, pt(sitio), sitio.valor, sitio.h));
      // Malla de la losa maciza con trazos cada 0.25 m en las dos direcciones, como el ingeniero
      // (módulos 1, 3, 6: rejilla dibujada, no un achurado). No cruza vigas, columnas ni textos
      // (especialista: texto no sobrepuesto): se corta en ellos.
      const margen = 0.05;
      const evitar = [
        ...tramos.map((t) => { const l = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) || 1, n = {x: (-(t.b.y - t.a.y) / l) * t.seccion.b / 2, y: ((t.b.x - t.a.x) / l) * t.seccion.b / 2}; return [{x: t.a.x + n.x, y: t.a.y + n.y}, {x: t.b.x + n.x, y: t.b.y + n.y}, {x: t.b.x - n.x, y: t.b.y - n.y}, {x: t.a.x - n.x, y: t.a.y - n.y}]; }),
        ...columnas.map((q) => q.contorno).filter((q) => q?.length >= 3),
        ...cajasDeTextos([...base.primitivas, ...prim]).map((b) => [{x: b.x0 - margen, y: b.y0 - margen}, {x: b.x1 + margen, y: b.y0 - margen}, {x: b.x1 + margen, y: b.y1 + margen}, {x: b.x0 - margen, y: b.y1 + margen}]),
      ];
      for (const [dir, rep] of [[u, v], [v, u]]) {
        const [r0, r1] = rango(Pin, rep);
        const pasoMalla = receta("maciza.pasoMalla", 0.25, [0.1, 0.5]);
        for (let t = r0 + pasoMalla; t < r1 - 0.05; t += pasoMalla) {
          const tramo = recortar({x: rep.x * t, y: rep.y * t}, dir, Pin);
          if (tramo) for (const [p, q] of tramosFuera(tramo[0], tramo[1], evitar)) if (Math.hypot(q.x - p.x, q.y - p.y) > 0.05) prim.push(line(L.MALLA, pt(p), pt(q)));
        }
      }
    } else {
      // El aspa va de esquina a esquina: en un contorno con más vértices, los más cercanos a las de su caja.
      const [cu0, cu1] = rango(Pin, u), [cv0, cv1] = rango(Pin, v);
      const [a, b, c2, d] = [[cu0, cv0], [cu1, cv0], [cu1, cv1], [cu0, cv1]].map(([s, t]) => Pin.reduce((m, p) => { const e = (q) => Math.hypot(proy(q, u) - s, proy(q, v) - t); return e(p) < e(m) ? p : m; }, Pin[0]));
      prim.push(line(L.ALIGERADO, pt(a), pt(c2)), line(L.ALIGERADO, pt(b), pt(d)));
      prim.push(text(L.TEXTO_LOSA, pt({x: centro.x, y: centro.y + hp * 1.5}), c.motivo === "escalera" ? "ESCALERA" : c.motivo === "ducto" ? "DUCTO" : "VACÍO", hp));
    }
    especialesModelo.push({tipo: c.tipo, area: areaDe(Pin), motivo: c.motivo, ...(c.diseno ? {ancho: rango(Pin, u)[1] - rango(Pin, u)[0], largo: rango(Pin, v)[1] - rango(Pin, v)[0], cumple: c.diseno.cumple, inferior: c.diseno.inferior, superior: c.diseno.superior} : {})});
  }

  // Vigas chatas (VCH) en los bordes libres de la losa interior, como el ingeniero (módulos 1–10 y edificio9:
  // «VCH(20x20cm)» al borde del ducto, del vacío y entre el aligerado y la losa maciza): todo borde de un
  // vacío o escalera que no cae sobre una viga de eje ni en el borde del edificio, y el borde de la maciza
  // paralelo a las viguetas del paño vecino (la última vigueta no tiene dónde apoyar su lado libre). Ancho
  // 0.20 (el del despacho) y peralte = espesor de la losa (por eso es chata); se diseña por gravedad abajo.
  const chatas = [];
  for (const c of especiales) {
    const Pin = interseccionConvexa(c.P, pano);
    if (!Pin || Pin.length < 3) continue;
    const cx = Pin.reduce((a, p) => a + p.x / Pin.length, 0), cy = Pin.reduce((a, p) => a + p.y / Pin.length, 0);
    for (let i = 0; i < Pin.length; i++) {
      const p = Pin[i], q = Pin[(i + 1) % Pin.length], largo = Math.hypot(q.x - p.x, q.y - p.y);
      if (largo < 0.6) continue;
      const d = {x: (q.x - p.x) / largo, y: (q.y - p.y) / largo}, m = {x: (p.x + q.x) / 2, y: (p.y + q.y) / 2};
      let n = {x: -d.y, y: d.x};
      if ((m.x - cx) * n.x + (m.y - cy) * n.y < 0) n = {x: -n.x, y: -n.y}; // hacia afuera de la celda
      const afuera = {x: m.x + n.x * 0.15, y: m.y + n.y * 0.15};
      if (!dentroDe(afuera, losa)) continue; // borde del edificio
      const sobreViga = tramos.some((t) => Math.abs(proy(t.d, d)) > 0.98 && Math.abs((m.x - t.a.x) * -t.d.y + (m.y - t.a.y) * t.d.x) < t.seccion.b / 2 + 0.12
        && Math.min(proy(t.a, d), proy(t.b, d)) < Math.max(proy(p, d), proy(q, d)) - 0.3 * largo
        && Math.max(proy(t.a, d), proy(t.b, d)) > Math.min(proy(p, d), proy(q, d)) + 0.3 * largo);
      if (sobreViga) continue;
      // Núcleo: en sus lados cerrados la losa apoya en la propia placa; la viga chata va en el abierto.
      if (c.motivo === "núcleo" && columnas.some((x) => x.clase === "placa" && x.contorno?.length >= 3 && dentroPoligono({x: m.x - n.x * 0.08, y: m.y - n.y * 0.08}, x.contorno))) continue;
      const vecina = especiales.find((o) => o !== c && dentroDe(afuera, o.P));
      if (c.tipo === "maciza") {
        if (vecina) continue; // maciza junto a vacío: la pone el vacío; maciza junto a maciza: es la misma losa
        const iP = panos.findIndex((P) => dentroDe(afuera, P));
        const dirVig = iP >= 0 ? (fichas[iP].corta === "u" ? u : v) : null;
        if (!dirVig || Math.abs(proy(dirVig, d)) < 0.9) continue; // las viguetas llegan de frente: apoyan en la maciza
      } else if (vecina?.tipo === "abertura") continue;
      const clave = `${Math.round(m.x * 10)},${Math.round(m.y * 10)}`;
      if (chatas.some((x) => x.clave === clave)) continue;
      chatas.push({clave, p, q, n, largo, c, Pin});
    }
  }
  const bChata = 0.2;
  for (const x of chatas) {
    const off = (r, t) => ({x: r.x + x.n.x * t, y: r.y + x.n.y * t});
    const vb = calcularBorde({tipo: "VCH", eje: "", b: bChata, h: espesor, largo: x.largo, luz: x.largo, simple: true});
    prim.push(banda(L.VIGAS, off(x.p, vb.b / 2), off(x.q, vb.b / 2), vb.b));
    const rotulo = rotuloBorde(vb);
    // Rótulo a lo largo del borde, dentro del vacío o de la maciza (como el ingeniero: «VCH(20x20cm)» girado
    // junto a la viga); al medio del borde, donde no lo cruza el aspa del vacío.
    const hv = Math.max(hp * 0.8, 0.08), mitad = {x: (x.p.x + x.q.x) / 2, y: (x.p.y + x.q.y) / 2};
    let ang = (Math.atan2(x.q.y - x.p.y, x.q.x - x.p.x) * 180) / Math.PI;
    if (ang > 90.001) ang -= 180; else if (ang <= -89.999) ang += 180;
    const valor = rotulo.length * hv * 0.62 < x.largo * 0.8 ? rotulo : vb.tipo;
    prim.push(text(L.VIGAS, pt(off(mitad, -(0.08 + hv * 0.7))), valor, hv, ang));
    vigasVolado.push(vb);
  }

  // Vigas de los ejes: carga que reciben de sus paños, demanda (análisis o gravedad) y acero.
  let disenoVigas = null, escalerasSinViga = 0;
  if (cargas) {
    const cmLosa = cargas.cm(espesor), normales = fichas.map((f) => ({...f, dir: f.corta === "u" ? u : v, rep: f.corta === "u" ? v : u}));
    const cajasEsp = especiales.filter((c) => c.tipo === "maciza").map((c) => { const [a0, a1] = rango(c.P, u), [b0, b1] = rango(c.P, v); return {a0, a1, b0, b1}; });
    const solape = (p0, p1, q0, q1) => Math.max(0, Math.min(p1, q1) - Math.max(p0, q0));
    const areaDeLosa = (t) => { // m² de losa que carga la viga
      let area = 0;
      for (const f of normales) {
        const perpendicular = Math.abs(proy(t.d, f.dir)) < 0.2;
        const eje = perpendicular ? f.rep : f.dir, otra = perpendicular ? f.dir : f.rep;
        const s0 = Math.min(proy(t.a, eje), proy(t.b, eje)), s1 = Math.max(proy(t.a, eje), proy(t.b, eje)), pos = proy(t.a, otra);
        const [e0, e1, o0, o1] = perpendicular ? [f.r0, f.r1, f.d0, f.d1] : [f.d0, f.d1, f.r0, f.r1];
        const toca = Math.min(Math.abs(pos - o0), Math.abs(pos - o1)) < 0.45 || (pos > o0 && pos < o1);
        // Las que reciben las viguetas cargan media luz; las paralelas, la franja de una vigueta y media.
        if (toca) area += solape(s0, s1, e0, e1) * (perpendicular ? (pos > o0 + 0.45 && pos < o1 - 0.45 ? (o1 - o0) : (o1 - o0) / 2) : 0.6);
      }
      for (const c of cajasEsp) {
        const enU = Math.abs(proy(t.d, u)) > 0.7, [p0, p1, o0, o1] = enU ? [c.a0, c.a1, c.b0, c.b1] : [c.b0, c.b1, c.a0, c.a1];
        const eje = enU ? u : v, otra = enU ? v : u, pos = proy(t.a, otra);
        if (Math.min(Math.abs(pos - o0), Math.abs(pos - o1)) >= 0.45) continue;
        area += solape(Math.min(proy(t.a, eje), proy(t.b, eje)), Math.max(proy(t.a, eje), proy(t.b, eje)), p0, p1) * Math.min(o1 - o0, p1 - p0) / 2;
      }
      return area;
    };
    for (const t of tramos) {
      const conReaccion = t.canal && !t.pendiente, ancho = conReaccion ? 0 : areaDeLosa(t) / Math.max(0.3, t.largo);
      t.wcm = ancho * cmLosa + t.seccion.b * t.seccion.h * 2.4 + (t.canal ? t.canal.acero.areaAlas * 2.4 : 0) + (conReaccion ? reaccionCubierta.cm : 0);
      t.wcv = ancho * cargas.cv + (t.canal ? t.canal.acero.agua : 0) + (conReaccion ? reaccionCubierta.cv : 0); // canal llena de agua: 1 t/m³
    }
    // La escalera se apoya en la viga por la que llega al piso (diseno/vigaEscalera.js).
    if (conVacios) for (const caja of escalerasEnPlanta({columnas, items, k}, u).filter(esEscalera)) {
      const losaE = disenarEscalera(predimensionarEscalera(caja, alturaEscalera)), [ejeS, ejeM] = caja.marchaU ? [v, u] : [u, v];
      const medidos = tramos.map((t) => { const [p, q] = [proy(t.a, ejeS), proy(t.b, ejeS)]; return {s0: Math.min(p, q), s1: Math.max(p, q), pos: (proy(t.a, ejeM) + proy(t.b, ejeM)) / 2, paraleloAMarcha: Math.abs(proy(t.d, ejeM)) > 0.2, alReves: p > q}; });
      const llegan = vigasDeLlegada(caja, medidos);
      if (!llegan.length) escalerasSinViga++;
      for (const r of llegan) {
        const t = tramos[r.i], [s0, s1] = medidos[r.i].alReves ? [t.largo - r.hasta, t.largo - r.desde] : [r.desde, r.hasta];
        t.escalera = {q: losaE.Vu, desde: s0, hasta: s1, efectos: efectosDeCargaParcial({q: losaE.Vu, s0, s1, L: luzEjesDe(t)}), ...(caja.llegada === null ? {ladoSupuesto: true} : {})};
      }
    }
    // Líneas continuas: tramos del mismo eje que comparten columna.
    const lineas = [];
    for (const t of tramos) {
      const l = lineas.find((x) => x.at(-1).eje === t.eje && x.at(-1).hasta === t.desde);
      if (l) l.push(t); else lineas.push([t]);
    }
    // Sin análisis, con varios pisos: sismo aproximado (E.030 estático + portal, diseno/viga.js) para que las
    // vigas de los pórticos lleven el acero de los apoyos que pide el sismo, no solo el de gravedad.
    const sinAnalisis = !barrasAnalisis?.length;
    const Vbasal = sinAnalisis && sismoAprox?.ZUS > 0 && sismoAprox.pisos >= 2 ? ((sismoAprox.ZUS * 2.5) / (sismoAprox.R ?? 8)) * areaDe(losa) * sismoAprox.pisos * (sismoAprox.w ?? 1) : 0;
    const paralelas = (l) => lineas.filter((m) => Math.abs(proy(m[0].d, l[0].d)) > 0.9).length;
    for (const l of lineas) {
      // Donde el peralte cambia, la línea se resuelve con sus columnas: cada lado del apoyo lleva su momento y la
      // columna toma la diferencia. Con peralte constante, viga continua sobre apoyos simples (del lado seguro).
      const escalonada = l.some((t) => t.tramoCorto), hPiso = sismoAprox?.alturaPiso ?? 3, porNudo = planta === "techo" || pisos <= 1 ? 1 : 2;
      const inerciaColumna = (c) => {
        // Girada en planta: la inercia de su rectángulo en la dirección de la viga, no la de la caja que lo envuelve.
        if (c?.lados) { const {b, h: lh, giro} = c.lados, a = Math.atan2(t0.d.y, t0.d.x) - (giro * Math.PI) / 180; return (b * lh * ((b * Math.cos(a)) ** 2 + (lh * Math.sin(a)) ** 2)) / 12; }
        const e = [t0.d, {x: -t0.d.y, y: t0.d.x}].map((dir) => { const q = (c?.contorno ?? []).map((p) => p.x * dir.x + p.y * dir.y); return q.length ? Math.max(...q) - Math.min(...q) : 0; }); return (e[1] * e[0] ** 3) / 12; }, t0 = l[0];
      const columnasK = escalonada ? [l[0].desde, ...l.map((t) => t.hasta)].map((c) => (porNudo * 4 * inerciaColumna(c)) / hPiso) : null;
      const porGravedad = demandaGravedad(l.map((t) => ({luz: luzEjesDe(t), libre: t.largo, wcm: t.wcm, wcv: t.wcv, I: (t.seccion.b * t.seccion.h ** 3) / 12})), {columnas: columnasK});
      const Ms = Vbasal > 0 ? momentoSismoPortal({V: Vbasal, pisos: sismoAprox.pisos, alturaPiso: sismoAprox.alturaPiso ?? 3, porticos: paralelas(l), columnas: l.length + 1}) : 0;
      l.forEach((t, i) => {
        const analisis = barrasAnalisis?.length ? demandaAnalisis({a: t.a, b: t.b, seccion: t.seccion}, barrasAnalisis) : null;
        t.demanda = analisis ?? conSismo(porGravedad[i], {Ms, wcm: t.wcm, wcv: t.wcv, libre: t.largo});
        if (!analisis && Ms > 0) t.demandaGravedad = porGravedad[i];
        // El modelo del análisis no lleva la escalera: su carga se suma igual. La sección no crece sola por ella:
        // sinEscalera decide el peralte de la regla y, si con ella no cumple, se dice y se propone.
        if (t.escalera) { t.sinEscalera = t.demandaGravedad ?? t.demanda; t.demanda = conEscalera(t.demanda, t.escalera.efectos); t.conEscaleraGravedad = conEscalera(t.sinEscalera, t.escalera.efectos); }
      });
      // El acero negativo pasa sobre la columna: los dos lados llevan el mayor.
      if (!escalonada || barrasAnalisis?.length) for (let i = 1; i < l.length; i++) { const M = Math.max(l[i - 1].demanda.neg[2], l[i].demanda.neg[0]); l[i - 1].demanda.neg[2] = M; l[i].demanda.neg[0] = M; }
    }
    disenoVigas = disenarVigas(tramos.map((t) => Object.assign(t, {b: t.seccion.b, h: t.seccion.h, libre: t.largo})), {fc: CRITERIOS.concreto.vigas, ...(corridasVigas ? {base: corridasVigas} : {})});
    tramos.forEach((t, i) => { t.armado = disenoVigas.tramos[i]; });
    if (tramos.some((t) => t.escalera)) {
      const op = {fc: CRITERIOS.concreto.vigas, ...(corridasVigas ? {base: corridasVigas} : {})};
      const con = (demandaDe, mas = 0) => disenarVigas(tramos.map((t) => ({...t, h: t.escalera ? t.h + mas : t.h, demanda: demandaDe(t)})), op).tramos;
      const sola = con((t) => t.sinEscalera ?? t.demandaGravedad ?? t.demanda), pide = (t) => t.conEscaleraGravedad ?? t.demandaGravedad ?? t.demanda, junta = con(pide);
      tramos.forEach((t, i) => {
        if (!t.escalera) return;
        t.escalera.cumple = junta[i].cumple; t.cumpleGravedad = sola[i].cumple;
        if (junta[i].cumple) return;
        const mas = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3].find((x) => con(pide, x)[i].cumple);
        t.escalera.motivos = junta[i].avisos ?? [];
        if (mas) t.escalera.propuesta = {b: t.b, h: Math.round((t.h + mas) * 100) / 100};
      });
    }
    // El sismo aproximado da los bastones y el peralte lo decide la gravedad: el portal exagera y no debe agrandar
    // mucho una viga. Pero si con 5 o 10 cm más la sección ya cumple, se propone esa y se avisa (ILO 6, eje E:
    // 0.30x0.90 de 9.67 m quedaba corta por 0.3 %); si ni así alcanza, se avisa y lo resuelve el análisis.
    if (tramos.some((t) => t.demandaGravedad)) {
      const grav = disenarVigas(tramos.map((t) => ({...t, demanda: t.demandaGravedad ?? t.demanda})), {fc: CRITERIOS.concreto.vigas, ...(corridasVigas ? {base: corridasVigas} : {})});
      tramos.forEach((t, i) => { t.cumpleGravedad = grav.tramos[i].cumple; });
      for (const clave of new Set(tramos.filter((t) => !t.armado.cumple && t.cumpleGravedad && !t.fija).map((t) => t.claveRegla))) {
        const deClave = (t) => t.claveRegla === clave && !t.fija;
        if ([0.05, 0.1].some((mas) => {
          const r = disenarVigas(tramos.map((t) => (deClave(t) ? {...t, h: t.h + mas} : t)), {fc: CRITERIOS.concreto.vigas, ...(corridasVigas ? {base: corridasVigas} : {})});
          return tramos.every((t, i) => !deClave(t) || r.tramos[i].cumple);
        })) for (const t of tramos) if (deClave(t)) t.cumpleGravedad = false;
      }
    }
    // Secundarias: no son del pórtico sismorresistente, se diseñan por gravedad. Parapeto de 0.27 t/m en el borde.
    const fcV = CRITERIOS.concreto.vigas;
    for (const q of vigasVolado) {
      if (q.tipo === "V VARIABLE") {
        const w = uu(q.trib * cmLosa + 2.4 * q.b * q.h, q.trib * cargas.cv), P = 1.4 * q.trib * (PARAPETO + 2.4 * 0.04);
        const disenar = (hv) => disenarSecundaria({b: q.b, h: hv, Msup: (w * q.largo ** 2) / 2 + P * q.largo, Vu: w * q.largo + P, fc: fcV, barras: ['5/8"', '3/4"', '1"']});
        q.armado = disenar(q.h);
        while (!q.armado.cumple && q.h < 0.7 - 1e-6) { q.h = Math.round((q.h + 0.05) * 100) / 100; q.armado = disenar(q.h); }
      }
    }
    for (const q of vigasInternas) {
      const l = Math.max(0.5, Math.hypot(q.tramo[1].x - q.tramo[0].x, q.tramo[1].y - q.tramo[0].y));
      // Apoyada en las vigas que cruza: la luz es la mayor entre ellas (o su largo, si no cruza ninguna).
      const cruces = tramos.filter((t) => Math.abs(proy(t.d, q.d)) < 0.2).map((t) => proy(t.a, q.d)).sort((m, n) => m - n).filter((x, i, t) => i === 0 || x - t[i - 1] > 0.5);
      if (cruces.length < 2 || q.armado) continue; // sobre un muro no se sabe en qué se apoya: queda como supuesto
      const luz = Math.min(l, Math.max(...cruces.slice(1).map((x, i) => x - cruces[i])));
      const franja = Math.max(0.6, areaDeLosa({a: q.tramo[0], b: q.tramo[1], d: q.d}) / l);
      const w = uu(franja * cmLosa + 2.4 * q.sec.b * q.sec.h, franja * cargas.cv), M = (w * luz ** 2) / 8;
      const armado = disenarSecundaria({b: q.sec.b, h: q.sec.h, Msup: M / 2, Minf: M, Vu: (w * luz) / 2, fc: fcV, barras: ['1/2"', '5/8"', '3/4"', '1"']});
      // Peralte bajo L/16 (E.060 9.6.2.1, Tabla 9.1, simplemente apoyada) sin flecha calculada: no se da por bueno.
      if (q.sec.h < luz / 16 - 0.005) Object.assign(armado, {cumple: false, avisos: [...(armado.avisos ?? []), `peralte ${q.sec.h.toFixed(2)} m menor que L/16 = ${(luz / 16).toFixed(2)} m (E.060 Tabla 9.1): falta calcular la flecha`]});
      q.armado = armado; // si no salva esa luz queda como «no cumple» y se ve: que descanse en el muro lo confirma el ingeniero
    }
  }

  // Aleros sin viga en el borde: la losa los toma sola o no cumple; nunca sin decirlo (diseno/bordeAlero.js).
  const bordesSinViga = [];
  if (alero > 0) for (const [lado, e, otra] of [["u", u, v], ["v", v, u]]) for (const s of [-1, 1]) {
    const clave = `${lado}${s > 0 ? 1 : 0}`, limP = rango(pano, e)[s > 0 ? 1 : 0], limL = rango(losa, e)[s > 0 ? 1 : 0], sale = s * (limL - limP);
    if (sale < 0.3 || ladosConViga.has(clave) || volados.some((q) => q.lado === clave)) continue;
    const enBorde = (p) => Math.abs(p - limP) < 0.45, bordeEje = tramos.filter((t) => Math.abs(proy(t.d, otra)) > 0.9 && enBorde(proy(t.a, e)));
    if (bordeEje.some((t) => t.canal)) continue; // la viga canal cierra ese alero
    const eje = bordeEje[0]?.eje ?? null, agua = aleroParaleloA && Math.abs(proy(aleroParaleloA, otra)) > 0.7;
    const wu = cargas ? uu(cargas.cm(espesor), cargas.cv) : null, Pu = agua || planta !== "techo" ? 1.4 * PARAPETO : 0;
    const volado = Math.max(sale, alero - (bordeEje[0]?.seccion.b ?? bApoyo) / 2), casos = [];
    fichas.forEach((f, i) => {
      const perpendicular = f.corta === lado, extremo = perpendicular ? (s > 0 ? f.d1 : f.d0) : (s > 0 ? f.r1 : f.r0);
      if (!enBorde(extremo)) return;
      const dz = disenos[i];
      if (perpendicular) {
        const barras = (s > 0 ? dz?.der : dz?.izq)?.barras ?? null;
        casos.push({i, ...verificarAleroSinViga({tipo: "perpendicular", volado, h: espesor, wu, Pu, superior: barras})});
      } else {
        const luzV = f.d1 - f.d0, r = verificarAleroSinViga({tipo: "paralela", volado, h: espesor, wu, Pu, luz: luzV, superior: dz?.izq.barras, inferior: dz?.inferior, discontinuos: (dz?.extremoIzq ? 1 : 0) + (dz?.extremoDer ? 1 : 0)});
        // Las vigas donde apoya esa vigueta salen en voladizo hasta el borde.
        const reciben = tramos.filter((t) => Math.abs(proy(t.d, e)) > 0.9 && (Math.abs(proy(t.a, otra) - f.d0) < 0.45 || Math.abs(proy(t.a, otra) - f.d1) < 0.45) && (enBorde(proy(t.a, e)) || enBorde(proy(t.b, e))));
        const motivos = cargas ? [...(reciben.length < 2 ? ["la vigueta del borde no tiene dos vigas que lleguen al alero"] : []), ...reciben.map((t) => voladizoDeViga({b: t.seccion.b, h: t.seccion.h, volado, ancho: luzV, wu, Pu, corridas: t.armado?.corridas})).filter(Boolean)] : [];
        casos.push({i, ...r, ...(motivos.length ? {estado: "no cumple", motivos: [...r.motivos, ...new Set(motivos)]} : {})});
      }
    });
    for (const c of especiales.filter((x) => x.tipo === "maciza")) {
      const Pin = interseccionConvexa(c.P, pano), q = rango(Pin?.length >= 3 ? Pin : c.P, e)[s > 0 ? 1 : 0], a = c.diseno?.superior;
      if (enBorde(q)) casos.push(verificarAleroSinViga({tipo: "maciza", volado, h: espesor, wu: cargas?.cmMaciza ? uu(cargas.cmMaciza(espesor), cargas.cv) : null, Pu, superiorPorMetro: a ? areaBarras([{n: 1, d: a.barra}]) / a.sep : null}));
    }
    const orden = {"no cumple": 2, falta: 1, cumple: 0}, peor = casos.reduce((m, c) => (!m || orden[c.estado] > orden[m.estado] ? c : m), null) ?? {estado: "falta", motivos: ["no hay paño de losa que lo sostenga"]};
    const quitada = vigaQuitada.get(clave), {i: _i, ...datosCaso} = peor;
    // El bastón del apoyo sigue hasta el borde del alero: es el acero que lo sostiene, y así se dibuja y se metra.
    for (const c of casos) if (c.tipo === "perpendicular" && c.estado === "cumple" && datosPanos[c.i].armado) {
      const f = fichas[c.i], rep = f.corta === "u" ? v : u, linea = datosPanos[c.i].linea, en = (x, r) => pt({x: e.x * x + rep.x * (linea + r), y: e.y * x + rep.y * (linea + r)});
      prim.push({type: "pline", layer: L.ACERO_LONG, points: [en(limP - s * 0.06, 0.32), en(limL - s * 0.04, 0.32), en(limL - s * 0.04, 0.22)], closed: false});
      for (const b of datosPanos[c.i].armado.superior) if (b.apoyo === (s > 0 ? "final" : "inicial") || /corrido/.test(b.apoyo)) b.largo = Math.round((b.largo + sale) * 100) / 100;
    }
    const caso = {...datosCaso, eje, lado: clave, volado: Math.round(volado * 100) / 100, largo: Math.round((rango(losa, otra)[1] - rango(losa, otra)[0]) * 100) / 100, ...(quitada ? {viga: {b: quitada.b, h: quitada.h, cumple: quitada.armado?.cumple ?? null}} : {})};
    bordesSinViga.push(caso);
    if (caso.estado !== "cumple" && cargas) {
      const m = (rango(losa, otra)[0] + rango(losa, otra)[1]) / 2, x = limL + s * h * 0.6;
      prim.push(text(L.VIGAS, pt({x: e.x * x + otra.x * m, y: e.y * x + otra.y * m}), `ALERO SIN VIGA DE BORDE: ${caso.estado === "falta" ? "FALTA VERIFICAR" : "NO CUMPLE"}`, h * 0.32, lado === "u" ? 90 : 0));
    }
  }

  // Alero y canaletas: con viga de cumbrera, el agua cae a los aleros paralelos a ella.
  if (alero > 0) {
    const centroLosa = losa.reduce((acc, p) => ({x: acc.x + p.x / losa.length, y: acc.y + p.y / losa.length}), {x: 0, y: 0});
    const bordes = pano.map((a, i) => ({a, b: pano[(i + 1) % pano.length]})).map((e) => ({...e, l: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y)}));
    const fuera = (e, d) => {
      const m = {x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2}, f = {x: m.x - centroLosa.x, y: m.y - centroLosa.y}, lf = Math.hypot(f.x, f.y) || 1;
      return pt({x: m.x + (f.x / lf) * d, y: m.y + (f.y / lf) * d});
    };
    const cumbrera = vigasInternas.find((x) => x.nombre === "VCUMBRERA");
    const paralelos = cumbrera ? bordes.filter((e) => e.l > 1 && Math.abs(((e.b.x - e.a.x) * cumbrera.d.x + (e.b.y - e.a.y) * cumbrera.d.y) / e.l) > 0.9) : [];
    for (const e of paralelos) {
      // Canaleta como el expediente: franja del alero achurada y "CANALETA" a lo largo de ella.
      const m = {x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2}, f = {x: m.x - centroLosa.x, y: m.y - centroLosa.y}, lf = Math.hypot(f.x, f.y) || 1;
      const o = {x: (f.x / lf) * alero, y: (f.y / lf) * alero};
      prim.push(hatch(L.ACHURADO, [pt(e.a), pt(e.b), pt({x: e.b.x + o.x, y: e.b.y + o.y}), pt({x: e.a.x + o.x, y: e.a.y + o.y})], {patron: "ANSI31", escala: 0.35, angulo: 0}));
      let ang = (Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x) * 180) / Math.PI;
      if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
      prim.push(text(L.LETRAS, fuera(e, alero * 0.5), "CANALETA", 0.124, Math.round(ang * 10) / 10));
    }
    const largo = bordes.filter((e) => !paralelos.includes(e)).sort((p, q) => q.l - p.l)[0];
    if (largo) { // a lo largo del borde y dentro de su franja, como CANALETA: horizontal tocaba las cotas
      let g = (Math.atan2(largo.b.y - largo.a.y, largo.b.x - largo.a.x) * 180) / Math.PI;
      if (g > 90) g -= 180; else if (g <= -90) g += 180;
      prim.push(text(L.TEXTO, fuera(largo, alero * 0.5), `ALERO ${alero.toFixed(2)}`, h * 0.34, Math.round(g * 10) / 10));
    }
  }

  const notas = [
    `Losa aligerada e=${espesor.toFixed(2)} m en ${datosPanos.length} ${datosPanos.length === 1 ? "paño" : "paños"}, luz corta ${luz.toFixed(2)} m, viguetas @0.40 m, aleros ${alero.toFixed(2)} m`,
    `Acero de temperatura ${CRITERIOS.aligerado.aceroTemperatura}`,
    ...(cargas ? bordesSinViga : []).map((q) => `Alero de ${q.volado.toFixed(2)} m${q.eje ? ` del eje ${q.eje}` : ""} sin viga de borde: ${q.estado === "cumple" ? `lo sostiene la losa (E.060 10, 11 y Tabla 9.1)${q.tipo === "perpendicular" ? ", con el bastón prolongado hasta el borde" : ""}` : `${q.estado === "falta" ? "FALTA VERIFICAR" : "NO CUMPLE"}, ${q.motivos.join("; ")}`}`),
    ...(cargas ? [`Viguetas diseñadas con CM = ${Math.round(cargas.cm(espesor) * 1000)} y CV = ${Math.round(cargas.cv * 1000)} kg/m² (U = 1.4 CM + 1.7 CV); bastones de ln/3 a cada lado del apoyo, rotulados desde su eje`] : []),
    ...(tramos.some((t) => t.pendiente) ? [`Viga canal de los ejes ${[...canales.keys()].join(" y ")}: PENDIENTE, falta la ${REACCION_CUBIERTA}`] : []),
    ...medidas.map((m) => {
      const lista = tramos.filter((t) => t.medida === m);
      return `${lista[0].tipo}: viga ${m} m (${lista.length} ${lista.length === 1 ? "tramo" : "tramos"})`;
    }),
    `${CRITERIOS.aligerado.ladrillo} · f'c = ${CRITERIOS.concreto.losa} kg/cm²`,
  ];
  return {
    noAlcanzan: [...new Set(tramos.filter((t) => t.armado && !(t.cumpleGravedad ?? t.armado.cumple) && !t.fija).map((t) => t.claveRegla))], sinSolucion, tiposArmado: disenoVigas?.tipos ?? null, espesor, luz, viguetas, panos: datosPanos, vigas: tramos.length + vigasInternas.length,
    // Para el metrado: vigas por eje (largo libre entre caras) e internas, y el área de losa.
    modelo: {
      sinViga,
      // Las vigas paralelas a la cumbrera llegan al alero en los dos extremos (módulo 14:
      // eje Y´ 2.93 + 2 x 0.60 = 4.13 en el metrado del ingeniero).
      vigas: [...tramos.map((t) => {
        const cumbrera = vigasInternas.find((x) => x.nombre === "VCUMBRERA");
        const paralela = cumbrera && Math.abs(t.d.x * cumbrera.d.x + t.d.y * cumbrera.d.y) > 0.9;
        return {tipo: t.tipo, eje: t.eje, b: t.seccion.b, h: t.seccion.h, largo: t.largo, alero: paralela ? 2 * alero : 0, entre: [t.desde.eje, t.hasta.eje], ...(t.fija ? {fija: true} : {}), ...(t.canal ? {canal: t.canal} : {}), ...(t.pendiente ? {pendiente: t.pendiente} : {}), ...(t.armado ? {armado: t.armado} : {}), ...(t.demanda ? {calculo: {wcm: t.wcm ?? 0, wcv: t.wcv ?? 0, neg: t.demanda.neg, pos: t.demanda.pos, V: t.demanda.V, fuente: t.demanda.fuente ?? null}} : {}), ...(t.escalera ? {escalera: {q: t.escalera.q, desde: t.escalera.desde, hasta: t.escalera.hasta, cumple: t.escalera.cumple, ...(t.escalera.ladoSupuesto ? {ladoSupuesto: true} : {}), ...(t.escalera.motivos?.length ? {motivos: t.escalera.motivos} : {}), ...(t.escalera.propuesta ? {propuesta: t.escalera.propuesta} : {})}} : {}), ...(t.demandaGravedad ? {sismoAproximado: true, cumpleGravedad: t.cumpleGravedad !== false} : {})};
      }),
        ...vigasInternas.map((v) => ({tipo: v.nombre, eje: "", b: v.sec.b, h: v.sec.h, largo: Math.hypot(v.tramo[1].x - v.tramo[0].x, v.tramo[1].y - v.tramo[0].y), ...(v.armado ? {secundaria: v.armado} : {})})),
        ...vigasVolado.map(({trib, armado, simple, punto, dir, ...q}) => ({...q, ...(armado ? {secundaria: armado} : {})}))],
      losa: {espesor, alero, bordesSinViga, ...(escalerasSinViga ? {escalerasSinViga} : {}), areaBruta: areaDe(losa), areaPiso: areaDe(pano), // sin aleros ni volados: el piso que hay debajo
        areaPanos: datosPanos.reduce((s, p) => s + (p.area ?? 0), 0), panos: datosPanos.map((p) => ({luz: p.luz, viguetas: p.viguetas, area: p.area, ancho: p.ancho, ...(p.armado ? {armado: p.armado} : {})})),
        maciza: especialesModelo.filter((x) => x.tipo === "maciza").reduce((s, x) => s + x.area, 0) + (cisternaUnica ? areaDe(pano) : 0),
        panosMacizos: especialesModelo.filter((x) => x.tipo === "maciza"),
        vacios: especialesModelo.filter((x) => x.tipo === "abertura").reduce((s, x) => s + x.area, 0),
        // Paños macizos dibujados por motivo (baños, descanso de escalera, cisterna): el mensaje
        // del agente los nombra igual que el plano.
        macizas: especialesModelo.filter((x) => x.tipo === "maciza").reduce((acc, x) => ({...acc, [x.motivo ?? "otro"]: (acc[x.motivo ?? "otro"] ?? 0) + 1}), {})},
    },
    apoyosCumbrera: datosCumbrera(),
    // Borde de la losa y vigas en volado: el pórtico los mide de aquí, para que diga lo mismo que la planta.
    bordes: [losa], voladizos: vigasVolado.filter((q) => q.punto).map(({punto, dir, largo, b, h: hv, armado}) => ({punto, dir, largo, b, h: hv, armado: armado ?? null})),
    cumbrera: (({tramo, d} = {}) => (tramo ? {a: tramo[0], b: tramo[1], d} : null))(vigasInternas.find((x) => x.nombre === "VCUMBRERA")), tiposViga: medidas.map((m) => ({tipo: tramos.find((t) => t.medida === m).tipo, medida: m})),
    contenido: {titulo: "PLANO DE ALIGERADO", primitivas: deBloque ? prim : [...base.primitivas, ...prim], marco: base.marco, ejes: base.ejes, h, notas},
  };
}

// Una placa que comparte cruce con una columna y sale al paso de la viga (caja de ascensor o escalera de edificio9, eje 2)
// es otro apoyo: el tramo va de su cara a la columna siguiente, y entre la columna y la placa queda otro tramo corto.
// Así la planta, el metrado y el pórtico cuentan la misma viga.
function partirEnApoyos(tramos, columnas) {
  const out = [];
  for (const t0 of tramos) {
    let t = t0;
    const extras = [];
    for (const [fin, sentido] of [[t0.desde, 1], [t0.hasta, -1]]) {
      const o = sentido > 0 ? t.a : t.b, d = {x: t0.d.x * sentido, y: t0.d.y * sentido}, n = {x: -d.y, y: d.x};
      for (const c of columnas) {
        if (c === fin || c === t0.desde || c === t0.hasta || !c.contorno?.length || !c.eje.split("/").includes(t0.eje) || Math.hypot(c.nodo.x - fin.nodo.x, c.nodo.y - fin.nodo.y) > 0.05) continue;
        // Cruces de la línea de la viga (y de sus bordes) con el contorno, que puede ser en U o en L.
        const s = [0, 0.12, -0.12].flatMap((k) => c.contorno.flatMap((p, i) => {
          const q = c.contorno[(i + 1) % c.contorno.length], h0 = (p.x - o.x) * n.x + (p.y - o.y) * n.y - k, h1 = (q.x - o.x) * n.x + (q.y - o.y) * n.y - k;
          if ((h0 > 0) === (h1 > 0)) return [];
          const f = h0 / (h0 - h1);
          return [(p.x + (q.x - p.x) * f - o.x) * d.x + (p.y + (q.y - p.y) * f - o.y) * d.y];
        })).filter((v) => v > 0.05);
        if (s.length < 2) continue;
        const i0 = Math.min(...s), i1 = Math.max(...s);
        if (i1 < 0.05 || i1 > t.largo - 0.5) continue;
        const en = (v) => ({x: o.x + d.x * v, y: o.y + d.y * v});
        if (i0 > 0.3) extras.push({...t0, ...(sentido > 0 ? {desde: fin, hasta: c, a: o, b: en(i0)} : {desde: c, hasta: fin, a: en(i0), b: o}), largo: i0, luzPropia: i0});
        t = {...t, ...(sentido > 0 ? {a: en(i1)} : {b: en(i1)}), largo: t.largo - i1};
        break;
      }
    }
    out.push(...extras.filter((e) => e.desde === t0.desde), t, ...extras.filter((e) => e.desde !== t0.desde));
  }
  return out;
}

// Plano de losa. Con junta sísmica, cada bloque lleva su losa, sus vigas y sus paños (nada cruza la
// junta) sobre una sola planta con todos los ejes, como la dibuja el ingeniero.
export function planoAligerado(opciones) {
  let r = plantaAligerada(opciones);
  // La viga que no cumple sube de 5 en 5 cm hasta que cumple (o hasta 1.20 m), también cuando el proyecto dio el
  // peralte de las secundarias: ese dato fija solo las secundarias, que aquí suben si la plantilla ya las empezó a
  // subir. peralteExtra es del proyecto: de ahí sale el aviso al ingeniero.
  const extra = opciones.peralteExtra, hs = Number(opciones.vigaSecundaria) || 0;
  for (let vuelta = 0; extra && vuelta < 16; vuelta++) {
    const suben = (r.noAlcanzan ?? []).filter((k) => (Number(k.split("x")[1]) > hs + 1e-6 || extra[k] > 0) && Number(k.split("x")[1]) + (extra[k] ?? 0) < 1.2 - 1e-9);
    if (!suben.length) break;
    // La línea que se suma a las que ya subieron parte del peralte de ellas.
    const delGrupo = (k) => Math.max(0, ...Object.entries(extra).filter(([q]) => /^eje /.test(k) && /^eje /.test(q) && q.split(" ").at(-1) === k.split(" ").at(-1)).map(([, x]) => x), extra[k] ?? 0);
    const nuevos = suben.map((k) => [k, extra[k] > 0 || !/^eje /.test(k) ? Math.round((delGrupo(k) + 0.05) * 100) / 100 : delGrupo(k) || 0.05]);
    for (const [k, x] of nuevos) extra[k] = x;
    r = plantaAligerada(opciones);
  }
  return r;
}

function plantaAligerada(opciones) {
  const partes = lecturasPorBloque(opciones.lectura);
  if (partes.length < 2) return aligeradoDeBloque(opciones);
  const dibujables = partes.filter((p) => p.columnas.length >= 2 && p.ejes.length >= 2);
  const base = primitivasBase(opciones.lectura.ejes, opciones.lectura.columnas);
  const pasada = (espesorFijo) => {
    const rs = [];
    for (const lectura of dibujables) rs.push(aligeradoDeBloque({...opciones, lectura, espesorFijo, deBloque: {base: {...base, primitivas: [...base.primitivas, ...rs.flatMap((r) => r.contenido.primitivas)]},
      desde: rs.reduce((n, r) => n + r.panos.length, 0), medidas: rs.flatMap((r) => r.tiposViga.map((t) => t.medida))}}));
    return rs;
  };
  // Un solo espesor de losa en la planta: el que pide el bloque de mayor luz.
  let rs = pasada(opciones.espesorFijo ?? null);
  const espesor = Math.max(...rs.map((r) => r.espesor));
  if (rs.some((r) => r.espesor !== espesor)) rs = pasada(espesor);
  const suma = (f) => rs.reduce((t, r) => t + (f(r) ?? 0), 0), junta = (f) => rs.flatMap((r) => f(r) ?? []);
  const tipos = new Map();
  for (const t of junta((r) => r.tiposViga)) if (!tipos.has(t.medida)) tipos.set(t.medida, t);
  const losa = (c) => suma((r) => r.modelo.losa[c]);
  return {
    ...rs[0], noAlcanzan: [...new Set(junta((r) => r.noAlcanzan))], sinSolucion: junta((r) => r.sinSolucion), tiposArmado: rs.map((r) => r.tiposArmado).find(Boolean) ?? null,
    espesor, luz: Math.max(...rs.map((r) => r.luz)), viguetas: suma((r) => r.viguetas), panos: junta((r) => r.panos), vigas: suma((r) => r.vigas),
    modelo: {
      vigas: junta((r) => r.modelo.vigas),
      losa: {espesor, alero: Math.max(...rs.map((r) => r.modelo.losa.alero)), bordesSinViga: junta((r) => r.modelo.losa.bordesSinViga), areaBruta: losa("areaBruta"), areaPiso: losa("areaPiso"), areaPanos: losa("areaPanos"), panos: junta((r) => r.modelo.losa.panos), maciza: losa("maciza"), panosMacizos: junta((r) => r.modelo.losa.panosMacizos), vacios: losa("vacios"),
        macizas: rs.reduce((acc, r) => { for (const [k, v] of Object.entries(r.modelo.losa.macizas)) acc[k] = (acc[k] ?? 0) + v; return acc; }, {})},
    },
    apoyosCumbrera: {...rs[0].apoyosCumbrera, tramos: junta((r) => r.apoyosCumbrera.tramos)},
    bordes: junta((r) => r.bordes), voladizos: junta((r) => r.voladizos),
    cumbrera: rs.map((r) => r.cumbrera).find(Boolean) ?? null, tiposViga: [...tipos.values()],
    contenido: {...rs[0].contenido, primitivas: [...base.primitivas, ...junta((r) => r.contenido.primitivas)], marco: base.marco, ejes: base.ejes, notas: [...new Set(junta((r) => r.contenido.notas))]},
  };
}

// V-101, V-102… en todo el juego: la misma sección lleva el mismo nombre en todas las plantas y dos secciones nunca
// lo comparten. plantas: [[vigas de una planta], …]. Lo que no se llama V-n (VCH, V VARIABLE, VCUMBRERA) no se toca.
export function unificarNombresDeVigas(plantas) {
  const nombres = new Map(), propias = plantas.map((vigas) => vigas.filter((v) => /^V-\d+$/.test(v.tipo ?? "") && v.b > 0 && v.h > 0));
  const clave = (v) => `${v.b.toFixed(2)}x${v.h.toFixed(2)}`, numero = (v) => Number(v.tipo.slice(2));
  // Si ya son únicos no se renumera nada.
  const deNombre = new Map(), deSeccion = new Map();
  for (const v of propias.flat()) { (deNombre.get(v.tipo) ?? deNombre.set(v.tipo, new Set()).get(v.tipo)).add(clave(v)); (deSeccion.get(clave(v)) ?? deSeccion.set(clave(v), new Set()).get(clave(v))).add(v.tipo); }
  if ([...deNombre.values(), ...deSeccion.values()].every((q) => q.size === 1)) return nombres;
  for (const vigas of propias) for (const v of [...vigas].sort((a, b) => numero(a) - numero(b))) if (!nombres.has(clave(v))) nombres.set(clave(v), `V-${101 + nombres.size}`);
  for (const v of propias.flat()) v.tipo = nombres.get(clave(v));
  return nombres;
}
