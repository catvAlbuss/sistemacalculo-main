// Tribunas (graderías) que la arquitectura dibuja: planta con sus gradas y niveles, y el detalle de la losa inclinada que las
// lleva, como el «DETALLE DE GRADERÍA» del despacho (losa con las gradas encima, apoyada en un cimiento al frente y en
// una viga entre columnas atrás). La losa y su viga se diseñan como un tramo de escalera (diseno/escalera.js) con:
//   - carga viva de graderías y tribunas 500 kg/m² (E.020 Tabla 1, edición 2006; cotejada en una copia, POR CONFIRMAR);
//   - garganta ≥ ln/20 (E.060 Tabla 9.1, losa maciza simplemente apoyada), que sube si el acero o el cortante no cumplen.

import {L, line, pline, text} from "../cad/primitives.js";
import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {disenarEscalera, disenarVigaEscalera} from "../diseno/escalera.js";
import {detalleTramoEscalera, partesDeEscalera} from "./escaleraPlano.js";
import {primitivasBase} from "./cimentacionPlano.js";

export const CARGA_VIVA_TRIBUNA = 500; // kg/m²
const r3 = (v) => Math.round(v * 1000) / 1000, P = (x, y) => [r3(x), r3(y)];
// Línea de filo oculto, a trazos.
const trazos = (a, b) => Array.from({length: Math.max(1, Math.floor((b - a) / 0.35))}, (_, i) => [a + i * 0.35, Math.min(b, a + i * 0.35 + 0.22)]);
const cajaDe = (Q) => ({x0: Math.min(...Q.map((p) => p.x)), x1: Math.max(...Q.map((p) => p.x)), y0: Math.min(...Q.map((p) => p.y)), y1: Math.max(...Q.map((p) => p.y))});

// gradas: las de lectura/plantasEspeciales.js gradasDeArquitectura. lectura: la planta base (columnas y ejes, en metros).
export function planoTribunas(leidas = [], lectura) {
  const cols = lectura?.columnas ?? [];
  if (!leidas.length || cols.length < 2) return null;
  const todo = cajaDe(cols.flatMap((c) => c.contorno));
  const T = leidas.map((t) => ({...t, caja: cajaDe(t.contorno), niveles: [...t.gradas].sort((a, b) => a.nivel - b.nivel)}))
    .filter(({caja: c}) => c.x0 > todo.x0 - 1 && c.x1 < todo.x1 + 1 && c.y0 > todo.y0 - 1 && c.y1 < todo.y1 + 1);
  if (!T.length) return null;
  const avisos = [], supuestos = [], modelo = [], criterio = {...CRITERIOS.escalera, cargaViva: CARGA_VIVA_TRIBUNA};
  for (const t of T) {
    // Suben en x o en y: del centro de la grada más baja al de la más alta. La viga va en el borde alto.
    const [a, b] = [cajaDe(t.niveles[0].contorno), cajaDe(t.niveles.at(-1).contorno)], dx = b.x0 - a.x0, dy = b.y0 - a.y0;
    t.enX = Math.abs(dx) > Math.abs(dy); t.signo = Math.sign(t.enX ? dx : dy);
    const c = t.caja, alto = t.enX ? (t.signo > 0 ? c.x1 : c.x0) : (t.signo > 0 ? c.y1 : c.y0), u = t.enX ? "x" : "y", v = t.enX ? "y" : "x", n = t.niveles.length;
    // Columnas que reciben la viga: las que están a menos de 1.5 m del borde alto, a lo largo de la tribuna.
    const apoyos = cols.filter((q) => Math.abs(q[u] - alto) < 1.5 && q[v] > c[`${v}0`] - 1.5 && q[v] < c[`${v}1`] + 1.5).map((q) => q[v]).sort((p, q) => p - q);
    const luces = apoyos.slice(1).map((s, i) => s - apoyos[i]);
    t.luz = luces.length ? r3(Math.max(...luces)) : null;
    t.alto = alto;
    const base = {paso: t.ancho, cp: t.contrahuella, cpExacto: t.contrahuella, contrapasos: n, porTramo: n, nTramos: 1, Lh: r3(n * t.ancho), ancho: t.largo, caja: t.luz ?? t.largo};
    let garganta = Math.max(criterio.gargantaMin, Math.ceil(base.Lh / 20 / 0.05 - 1e-9) * 0.05), d = null;
    for (let i = 0; i < 6; i++, garganta += 0.05) { d = disenarEscalera({...base, garganta: r3(garganta)}, {criterio}); if (d.cumple) break; }
    t.dim = {...base, garganta: r3(Math.min(garganta, base.Lh))}; t.diseno = d; t.viga = disenarVigaEscalera(t.dim, d, {criterio});
    if (!t.luz) avisos.push(`Tribuna de ${t.largo.toFixed(2)} m: no hay dos columnas junto a su borde alto donde apoyar la viga; la diseñé con ${t.largo.toFixed(2)} m de luz. Dime dónde se apoya.`);
    for (const x of [...d.avisos, ...(t.viga?.cumple ? [] : t.viga?.armado?.avisos ?? ["la viga de apoyo no cumple"])]) avisos.push(`Tribuna de ${t.largo.toFixed(2)} m: ${x}.`);
  }
  // Un detalle por sección distinta (gradas, medidas, garganta, acero y viga); el de la viga más cargada de cada una.
  const grupos = new Map();
  for (const t of T) { const k = [t.niveles.length, ...[t.ancho, t.contrahuella, t.dim.garganta].map((v) => v.toFixed(2))].join(); (grupos.get(k) ?? grupos.set(k, []).get(k)).push(t); }
  const detalles = [...grupos.values()].map((g, i) => {
    const m = [...g].sort((p, q) => q.dim.caja - p.dim.caja)[0];
    const largos = g.map((t) => t.largo.toFixed(2)).join(" y ");
    for (const t of g) {
      Object.assign(t, {viga: m.viga, diseno: m.diseno});
      const det = detalleTramoEscalera({...t.dim, graderia: {largos}}, {indice: 0, contrapasos: t.niveles.length, total: 1, diseno: m.diseno, viga: m.viga});
      if (t === m) g.dibujo = det.contenido;
      const {CM, CV, wu} = m.diseno.cargas;
      modelo.push({gradas: t.niveles.map((q) => q.nivel), ancho: t.ancho, contrahuella: t.contrahuella, largo: t.largo, garganta: t.dim.garganta, luz: t.dim.Lh, contorno: t.contorno, cargas: {CM, CV, wu}, long: m.diseno.long, neg: m.diseno.neg, transv: m.diseno.transv,
        viga: {b: m.viga.b, h: m.viga.h, luz: m.viga.luz, sup: m.viga.armado?.sup, inf: m.viga.armado?.inf, estribo: m.viga.armado?.estribo, distribucion: m.viga.armado?.distribucion}, cumple: m.diseno.cumple && m.viga.cumple, porVerificar: true, partes: partesDeEscalera(t.dim, [det], 1)});
    }
    return {...g.dibujo, titulo: `DETALLE DE GRADERÍA${grupos.size > 1 ? ` ${i + 1}` : ""}`, notas: []};
  });
  // Planta: solo las columnas y los ejes de las tribunas.
  const cerca = cols.filter((c) => T.some(({caja: k}) => c.x > k.x0 - 2 && c.x < k.x1 + 2 && c.y > k.y0 - 2 && c.y < k.y1 + 2));
  const pasa = (e) => { const ax = e.q.x - e.p.x, ay = e.q.y - e.p.y, l = Math.hypot(ax, ay) || 1; return cerca.some((c) => Math.abs((c.x - e.p.x) * ay - (c.y - e.p.y) * ax) / l < Math.max(c.b, c.h) / 2 + 0.1); };
  const base = primitivasBase(lectura.ejes.filter(pasa), cerca, {achurado: "solido", extra: T.flatMap((t) => t.contorno)}), prim = [...base.primitivas], h = 0.12;
  T.forEach((t) => {
    for (const g of t.gradas) {
      // En la primera y la última, el nivel se corre del filo oculto del cimiento o de la viga.
      const c = cajaDe(g.contorno), i = t.niveles.indexOf(g), d = t.signo * (i === 0 ? 0.2 : i === t.niveles.length - 1 ? -0.2 : 0);
      prim.push(pline(L.ALIGERADO, g.contorno.map((p) => P(p.x, p.y)), true), text(L.NIVELES, P((c.x0 + c.x1) / 2 + (t.enX ? d : 0), (c.y0 + c.y1) / 2 + (t.enX ? 0 : d)), `N.P.T. +${g.nivel.toFixed(2)}`, h, t.enX ? 90 : 0));
    }
    const c = t.caja, vb = t.viga.b, wc = CRITERIOS.escalera.cimiento.ancho, bajo = t.enX ? (t.signo > 0 ? c.x0 : c.x1) : (t.signo > 0 ? c.y0 : c.y1);
    // Filos ocultos de la viga (borde alto) y del cimiento (borde bajo).
    for (const s of [t.alto - t.signo * vb, bajo + t.signo * wc]) for (const [p, q] of trazos(t.enX ? c.y0 : c.x0, t.enX ? c.y1 : c.x1)) prim.push(t.enX ? line(L.VIGAS, P(s, p), P(s, q)) : line(L.VIGAS, P(p, s), P(q, s)));
    const pie = `LOSA INCLINADA t=${t.dim.garganta.toFixed(2)}, VIGA ${t.viga.b.toFixed(2)}x${t.viga.h.toFixed(2)}`, // en el extremo con más sitio hasta la columna más cercana
      lejos = (y) => Math.min(...cerca.map((q) => Math.abs(q.y - y))), y = [c.y0 - 0.25, c.y1 + 0.25].sort((p, q) => lejos(q) - lejos(p))[0];
    prim.push(text(L.TEXTO, P((c.x0 + c.x1) / 2, y), pie, h));
  });
  supuestos.push(`Tribuna: carga viva ${CARGA_VIVA_TRIBUNA} kg/m² (E.020 Tabla 1, por confirmar); cimiento y viga de apoyo, criterio del despacho.`);
  avisos.push(`Tribuna: ${T.map((t) => `${t.niveles.length} gradas de ${t.ancho.toFixed(2)}x${t.contrahuella.toFixed(2)} m en ${t.largo.toFixed(2)} m`).join(" y ")}, leídas de la arquitectura. La diseñé como losa inclinada con carga viva de ${CARGA_VIVA_TRIBUNA} kg/m² (E.020 Tabla 1: confírmala). La carga que su viga deja en las columnas no está en la cimentación: verifícala.`);
  return {planta: {titulo: "PLANO DE TRIBUNA", primitivas: prim, marco: base.marco, ejes: base.ejes, h: base.h, notas: []}, detalles, modelo, avisos, supuestos};
}
