// Detalles de cimentación que dependen del proyecto, generados con el diseño del agente (no copiados):
//
//  - CUADRO DE VIGA DE CIMENTACIÓN: una columna por tipo de viga de cimentación (sección + acero superior,
//    inferior y lateral + estribaje), como el cuadro del despacho (edificio9 lo trae dos veces: VC101…VC105).
//    El acero es el de diseno/viga.js disenarVigaCimentacion (cimentacionPlano.js → modelo.vigas).
//  - CORTE A-A DE CISTERNA: fondo, muros y techo con su malla y recubrimientos (diseno/cisterna.js
//    cisternaCompleta), niveles y cotas, como el corte del despacho (edificio9).
//
// El cuadro va en unidades de lámina (1 = 1 m a 1/50; la sección a 1/25), como cuadroVigas. El corte, en
// metros a 1/25 (nominal 2), como los demás cortes de cimentación (detallesTipicos.js).

import {L, line, pline, rect, text, circle, hatch} from "../cad/primitives.js";
import {CRITERIOS, textoEstribos} from "../criterios/criteriosEstructurales.js";
import {aceroLateralViga} from "../diseno/viga.js";
import {diametro, estriboDetallado, varilla} from "./aceroDetalle.js";
import {anchoTexto} from "./rotulo.js";

const r4 = (v) => Math.round(v * 10000) / 10000;
const HOLGURA = 1.15; // □, Ø y comillas se dibujan más anchos que la estimación (como cuadroColumnas.js)
const cm = (v) => Math.round(v * 100);

// Renglones centrados en (x, yc), la letra ajustada para que el más largo quepa en `ancho`.
function renglones(lineas, x, yc, ancho, hMax, capa = L.LAMINA) {
  const lista = lineas.filter((l) => String(l).trim());
  const h = Math.min(hMax, ...lista.map((l) => ancho / Math.max(0.1, anchoTexto(l, 1) * 1.2 * HOLGURA)));
  const paso = h * 1.45;
  return lista.map((l, i) => text(capa, [r4(x), r4(yc + ((lista.length - 1) / 2 - i) * paso)], l, r4(h)));
}

// Tipos de viga de cimentación: misma sección, mismo acero y mismo estribaje. Las que no tienen acero (no
// entra en la sección) van aparte, marcadas para revisar: no se dibuja un acero que el diseño no dio.
export function tiposVigaCimentacion(vigas = []) {
  const tipos = [];
  for (const v of vigas ?? []) {
    if (!(v?.b > 0 && v?.h > 0)) continue;
    const a = v.armado ?? {};
    const ok = Boolean(a.sup && a.inf);
    const clave = ok ? [v.b.toFixed(2), v.h.toFixed(2), `${a.sup.n}${a.sup.barra}`, `${a.inf.n}${a.inf.barra}`, a.estribo, a.distribucion, a.cumple !== false].join("|") : `${v.b.toFixed(2)}|${v.h.toFixed(2)}|sin`;
    let t = tipos.find((x) => x.clave === clave);
    if (!t) tipos.push(t = {clave, b: v.b, h: v.h, sup: ok ? a.sup : null, inf: ok ? a.inf : null, estribo: a.estribo ?? CRITERIOS.vigas.estribo, distribucion: a.distribucion ?? null, recubrimiento: a.recubrimiento ?? CRITERIOS.cimentacion.recubrimiento, cumple: ok && a.cumple !== false, avisos: new Set(), ejes: new Set(), cantidad: 0});
    t.cantidad++;
    if (v.eje) t.ejes.add(String(v.eje));
    for (const x of a.avisos ?? []) t.avisos.add(x);
  }
  // Nombre como en la planta («VC 0.45x1.25»); con dos aceros en la misma sección, -1, -2…
  const P = CRITERIOS.vigaCimentacion?.prefijo ?? "VC";
  tipos.sort((p, q) => q.h - p.h || q.b - p.b || Number(q.cumple) - Number(p.cumple));
  for (const t of tipos) {
    const mismos = tipos.filter((x) => Math.abs(x.b - t.b) < 1e-6 && Math.abs(x.h - t.h) < 1e-6);
    t.nombre = `${P} ${t.b.toFixed(2)}x${t.h.toFixed(2)}${mismos.length > 1 ? `-${mismos.indexOf(t) + 1}` : ""}`;
    t.lateral = t.sup ? aceroLateralViga(t.h, {recubrimiento: t.recubrimiento, barraPrincipal: t.sup.barra}) : null;
  }
  return tipos;
}

// Cuadro de viga de cimentación (uno por cada `porCuadro` tipos, como el despacho que parte el cuadro en dos).
export function cuadroVigaCimentacion(vigas, {fc = CRITERIOS.concreto.cimentacion, porCuadro = 4} = {}) {
  const tipos = tiposVigaCimentacion(vigas);
  if (!tipos.length) return [];
  const grupos = [];
  for (let i = 0; i < tipos.length; i += porCuadro) grupos.push(tipos.slice(i, i + porCuadro));
  return grupos.map((g, k) => ({filas: g.map(resumenTipo), contenido: dibujarCuadro(g, {fc, parte: grupos.length > 1 ? k + 1 : null})}));
}

const textoAcero = (t) => (t.sup ? `${t.sup.n}Ø${t.sup.barra} SUP. + ${t.inf.n}Ø${t.inf.barra} INF.${t.lateral ? ` + ${t.lateral.n}Ø${t.lateral.barra} LAT.` : ""}` : null);
const cmTexto = (v) => String(Math.round(v * 1000) / 10).replace(/\.0$/, "");
function resumenTipo(t) {
  return {tipo: t.nombre, seccion: `${cm(t.b)}x${cm(t.h)}`, cantidad: t.cantidad, ejes: [...t.ejes], acero: textoAcero(t), estribos: t.distribucion ? textoEstribos(t.estribo, t.distribucion) : null, cumple: t.cumple, avisos: [...t.avisos]};
}

function dibujarCuadro(tipos, {fc, parte}) {
  const den = 25, fs = 50 / den, hT = 0.3, hc = 0.09;
  const hMax = Math.max(...tipos.map((t) => t.h));
  const filas = [0.5, 0.65, Math.max(1.4, hMax * fs + 0.7), 0.95];
  const H = filas.reduce((s, f) => s + f, 0);
  const y = [H]; filas.forEach((f) => y.push(y.at(-1) - f));
  const c0 = 1.5;
  const anchoLlamada = anchoTexto('6Ø3/4"', hc) * HOLGURA;
  const anchos = tipos.map((t) => Math.max(2.3, 0.12 + anchoLlamada + 0.2 + t.b * fs + hc * 4));
  // El título entra a 0.7 del alto de letra del despacho aunque haya un solo tipo.
  const pideTitulo = anchoTexto("CUADRO DE VIGA DE CIMENTACIÓN (1)", hT * 0.7) * 1.2 * HOLGURA / 0.85;
  const suma = anchos.reduce((s, w) => s + w, 0);
  if (suma < pideTitulo) anchos.forEach((w, i) => { anchos[i] = w * pideTitulo / suma; });
  const W = c0 + anchos.reduce((s, w) => s + w, 0);
  const inicios = anchos.map((_, i) => c0 + anchos.slice(0, i).reduce((s, w) => s + w, 0));
  const out = [pline(L.LAMINA, [[0, 0], [W, 0], [W, H], [0, H]], true)];
  for (let i = 1; i < y.length - 1; i++) out.push(line(L.LAMINA, [0, r4(y[i])], [W, r4(y[i])]));
  out.push(line(L.LAMINA, [c0, y[0]], [c0, 0]));
  for (let i = 1; i < tipos.length; i++) out.push(line(L.LAMINA, [r4(inicios[i]), y[1]], [r4(inicios[i]), 0]));
  const titulo = `CUADRO DE VIGA DE CIMENTACIÓN${parte ? ` (${parte})` : ""}`;
  out.push(...renglones(["ESCALA", `1/${den}`], c0 / 2, (y[0] + y[1]) / 2, c0 * 0.8, hT * 0.42));
  out.push(...renglones([titulo], c0 + (W - c0) / 2, (y[0] + y[1]) / 2, (W - c0) * 0.85, hT * 0.85));
  out.push(...renglones(["TIPO"], c0 / 2, (y[1] + y[2]) / 2, c0 * 0.8, hT * 0.5));
  out.push(...renglones(["CONCRETO", "f'c (kg/cm²)", String(fc)], c0 / 2, (y[2] + y[3]) / 2, c0 * 0.84, hT * 0.45));
  out.push(...renglones(["Refuerzo y", "estribaje"], c0 / 2, (y[3] + y[4]) / 2, c0 * 0.84, hT * 0.48));
  tipos.forEach((t, i) => {
    const x0 = inicios[i], w = anchos[i], xm = x0 + w / 2;
    const ejes = [...t.ejes];
    out.push(...renglones([t.nombre, ejes.length ? `EJES ${ejes.slice(0, 4).join(", ")}${ejes.length > 4 ? "…" : ""}` : ""], xm, (y[1] + y[2]) / 2, w * 0.9, hT * 0.5));
    // Sección a 1/25, a la derecha de las llamadas.
    const izq = x0 + 0.12 + anchoLlamada + 0.2;
    const cx = izq + (x0 + w - hc * 3 - izq) / 2, cy = (y[2] + y[3]) / 2;
    const X = (u) => r4(cx + u * fs), Y = (v) => r4(cy + v * fs), SX = (p) => [X(p.x), Y(p.y)];
    const {b, h} = t;
    out.push(pline(L.VIGAS_CIM, [[X(-b / 2), Y(-h / 2)], [X(b / 2), Y(-h / 2)], [X(b / 2), Y(h / 2)], [X(-b / 2), Y(h / 2)]], true));
    out.push(text(L.COTAS_E, [X(0), r4(Y(h / 2) + hc * 0.9)], b.toFixed(2), hc));
    out.push(text(L.COTAS_E, [r4(X(b / 2) + hc * 0.9), Y(0)], h.toFixed(2), hc, 90));
    if (t.sup) {
      const r = t.recubrimiento, de = diametro(t.estribo), dbS = diametro(t.sup.barra), dbI = diametro(t.inf.barra);
      const e = r + de / 2;
      const est = [{x: -b / 2 + e, y: -h / 2 + e}, {x: b / 2 - e, y: -h / 2 + e}, {x: b / 2 - e, y: h / 2 - e}, {x: -b / 2 + e, y: h / 2 - e}];
      out.push(...estriboDetallado([est[2], est[3], est[0], est[1]], SX, {de, db: Math.max(dbS, dbI)}));
      // Barras de cada cara en una capa si entran (separación libre ≥ 2.5 cm, E.060 7.6.1); si no, segunda capa.
      const cara = (g, signo) => {
        const db = diametro(g.barra), libre = b - 2 * (r + de);
        const porCapa = Math.max(2, Math.floor((libre + 0.025) / (db + 0.025) + 1e-9));
        const pts = [];
        for (let j = 0; j < g.n; j++) {
          const capa = Math.floor(j / porCapa), enCapa = Math.min(porCapa, g.n - capa * porCapa), k = j % porCapa;
          const v = r + de + db / 2 + capa * (db + 0.025);
          const xx = enCapa === 1 ? 0 : -b / 2 + r + de + db / 2 + (k * (libre - db)) / (enCapa - 1);
          pts.push({x: xx, y: signo * (h / 2 - v)});
        }
        for (const p of pts) out.push(varilla(p, db, SX, fs));
        return pts;
      };
      const ps = cara(t.sup, 1), pi = cara(t.inf, -1);
      if (t.lateral) for (let j = 1; j <= t.lateral.porCara; j++) for (const s of [-1, 1]) {
        const dl = diametro(t.lateral.barra), yy = -h / 2 + r + de + dbI / 2 + j * t.lateral.separacion;
        out.push(varilla({x: s * (b / 2 - r - de - dl / 2), y: yy}, dl, SX, fs));
      }
      // Llamadas a la izquierda, cada una con su línea a la primera barra de su cara.
      const xFin = r4(x0 + 0.12), xe = r4(xFin + anchoLlamada + hc * 0.3);
      const llamar = (p, et, arriba) => {
        const yT = r4(Y(p.y) + (arriba ? hc * 0.9 : -hc * 0.9));
        out.push(line(L.COTAS_E, SX(p), [xe, yT]), line(L.COTAS_E, [xe, yT], [xFin, yT]), text(L.COTAS_E, [xFin, r4(yT + hc * 0.3)], et, hc, 0, "izq"));
      };
      llamar(ps[0], `${t.sup.n}Ø${t.sup.barra}`, true);
      llamar(pi[0], `${t.inf.n}Ø${t.inf.barra}`, false);
      if (t.lateral) {
        const dl = diametro(t.lateral.barra), yy = -h / 2 + r + de + dbI / 2 + Math.ceil(t.lateral.porCara / 2) * t.lateral.separacion;
        llamar({x: -(b / 2 - r - de - dl / 2), y: yy}, `${t.lateral.n}Ø${t.lateral.barra}`, true);
      }
      const [inicio, resto] = String(t.distribucion).split(", Rto");
      const acero = [`${t.sup.n}Ø${t.sup.barra} SUP. + ${t.inf.n}Ø${t.inf.barra} INF.`, ...(t.lateral ? [`+ ${t.lateral.n}Ø${t.lateral.barra} LATERAL`] : [])];
      // Diseñada pero sin cumplir (p. ej. el cortante pide más sección): el acero va con «REVISAR» y su motivo.
      const revisar = t.cumple ? [] : [`REVISAR: ${[...t.avisos][0] ?? "no cumple"}`];
      out.push(...renglones([`${b.toFixed(2)} x ${h.toFixed(2)} m`, ...acero, `□ ${t.estribo}Ø: ${inicio}${resto ? "," : ""}`, ...(resto ? [`Rto${resto}`] : []), ...revisar], xm, (y[3] + y[4]) / 2, w * 0.9, hT * 0.3));
    } else {
      // Sin acero: el diseño no lo dio (no entra en la sección); se marca para revisar, no se inventa.
      out.push(...renglones(["REVISAR", "SECCIÓN"], X(0), cy, b * fs * 0.8, hT * 0.3));
      out.push(...renglones([`${b.toFixed(2)} x ${h.toFixed(2)} m`, "SIN DISEÑO: agrandar la sección", [...t.avisos][0] ?? ""], xm, (y[3] + y[4]) / 2, w * 0.9, hT * 0.3));
    }
  });
  const nota = `Acero fy=${CRITERIOS.acero.fy} kg/cm², recubrimiento ${cmTexto(tipos[0].recubrimiento)} cm (E.060 7.7.1). Acero corrido anclado en las zapatas (E.060 21.12.3); lateral en vigas de h ≥ 0.90 m (E.060 9.9.6).`;
  out.push(...renglones([nota], W / 2, -0.18, W * 0.98, hc * 0.95));
  return {primitivas: out, marco: {x0: 0, y0: -0.3, x1: r4(W), y1: r4(H)}, h: hT, notas: []};
}

// ---------------------------------------------------------------------------------------------------
// CORTE A-A DE CISTERNA (metros, a 1/25). c: el de diseno/cisterna.js cisternaCompleta. Corte a lo largo
// del lado mayor: losa de fondo sobre el solado, muros, techo con la tapa de acceso, la malla en dos capas
// (barras del plano del corte en línea, las perpendiculares en punto a su separación), recubrimientos
// E.060 7.7.1, niveles y cotas. Sin altura de agua: «VERIFICAR ALTURA DE AGUA» en vez de inventarla.
// fondoPlatea: espesor de la platea cuando la cisterna apoya en ella (el fondo es la platea).
export function corteCisterna(c, {nivel = null, solado = 0.1, fondoPlatea = null, alturaDelNivel = true, cotaConocida = true} = {}) {
  if (!c?.H) return null;
  const prim = [], h = 0.05, ht = 0.055;
  const m = c.muro, Lc = c.L, ef = fondoPlatea ?? c.espesor, et = c.techo, H = c.H;
  const recF = c.recubrimiento.fondo, recA = c.recubrimiento.agua;
  const db = diametro(c.acero.barra), s = c.acero.sep, dos = c.acero.capas >= 2;
  const yT = c.cotaTecho, yt = yT - et, yf = yt - H, yb = yf - ef;
  const xa = Math.min(0.2, Math.max(0.1, (Lc - c.tapa) / 2)), xb = xa + c.tapa; // tapa a 0.20 de la cara interior (edificio9)
  // Concreto: un solo contorno (fondo, muros y techo con el hueco de la tapa).
  prim.push(pline(L.ZAPATAS, [[-m, yb], [Lc + m, yb], [Lc + m, yT], [xb, yT], [xb, yt], [Lc, yt], [Lc, yf], [0, yf], [0, yt], [xa, yt], [xa, yT], [-m, yT]].map(([x, yy]) => [r4(x), r4(yy)]), true));
  // Solado bajo el fondo.
  const sol = [[-m - 0.05, yb - solado], [Lc + m + 0.05, yb - solado], [Lc + m + 0.05, yb], [-m - 0.05, yb]].map(([x, yy]) => [r4(x), r4(yy)]);
  prim.push(pline(L.ACHURADO, sol, true), hatch(L.ACHURADO, sol, {patron: "AR-CONC", escala: 0.008}));
  // Malla: capa exterior (contra el suelo) e interior (contra el agua), como dos jaulas cerradas que siguen
  // fondo, muros y techo; en la tapa el techo se corta y las barras terminan con gancho de 90° (12 db, E.060 7.1).
  const g = Math.min(et - 2 * recA - db, Math.ceil((12 * db) / 0.05 - 1e-9) * 0.05);
  const xe0 = -m + recA + db / 2, xe1 = Lc + m - recA - db / 2, yeB = yb + recF + db / 2, yeT = yT - recA - db / 2;
  const xi0 = -recA - db / 2, xi1 = Lc + recA + db / 2, yiB = yf - recA - db / 2, yiT = yt + recA + db / 2;
  const P = (pts) => pts.map(([x, yy]) => [r4(x), r4(yy)]);
  prim.push(pline(L.ESTRIBOS, P([[xa - recA, yeT - g], [xa - recA, yeT], [xe0, yeT], [xe0, yeB], [xe1, yeB], [xe1, yeT], [xb + recA, yeT], [xb + recA, yeT - g]])));
  if (dos) prim.push(pline(L.ESTRIBOS, P([[xa - recA, yiT + g], [xa - recA, yiT], [xi0, yiT], [xi0, yiB], [xi1, yiB], [xi1, yiT], [xb + recA, yiT], [xb + recA, yiT + g]])));
  // Barras perpendiculares (en punto) a su separación, por dentro de las del plano.
  const rp = Math.max(0.006, db / 2), puntos = (a, b, fijo, horizontal, lado) => {
    const n = Math.max(2, Math.floor(Math.abs(b - a) / s + 1e-9) + 1), libre = Math.abs(b - a) - (n - 1) * s;
    for (let i = 0; i < n; i++) {
      const v = Math.min(a, b) + libre / 2 + i * s;
      if (horizontal && v > xa - recA - 0.01 && v < xb + recA + 0.01 && Math.abs(fijo - yeT) < 0.3) continue;
      prim.push(circle(L.ESTRIBOS, horizontal ? [r4(v), r4(fijo + lado * db)] : [r4(fijo + lado * db), r4(v)], rp));
    }
  };
  puntos(xe0 + 0.05, xe1 - 0.05, yeB, true, 1); puntos(xe0 + 0.05, xe1 - 0.05, yeT, true, -1);
  puntos(yeB + 0.05, yeT - 0.05, xe0, false, 1); puntos(yeB + 0.05, yeT - 0.05, xe1, false, -1);
  if (dos) { puntos(xi0 + 0.05, xi1 - 0.05, yiB, true, -1); puntos(xi0 + 0.05, xi1 - 0.05, yiT, true, 1); puntos(yiB + 0.05, yiT - 0.05, xi0, false, -1); puntos(yiB + 0.05, yiT - 0.05, xi1, false, 1); }
  // Agua: con su altura, la línea del nivel máximo; sin ella, el aviso (no se dibuja una altura inventada).
  if (c.alturaAgua) {
    const ya = yf + c.alturaAgua;
    prim.push(line(L.NIVELES, [r4(0.05), r4(ya)], [r4(Lc - 0.05), r4(ya)]), line(L.NIVELES, [r4(Lc / 2 - 0.3), r4(ya - 0.04)], [r4(Lc / 2 + 0.3), r4(ya - 0.04)]));
    prim.push(text(L.TEXTO, [r4(0.15), r4(ya + 0.06)], `NIVEL MÁX. DE AGUA (h = ${c.alturaAgua.toFixed(2)} m)`, ht, 0, "izq"));
  } else {
    prim.push(text(L.TEXTO, [r4(Lc / 2), r4(yf + H * 0.62)], "VERIFICAR ALTURA DE AGUA", ht * 1.3));
    prim.push(text(L.TEXTO, [r4(Lc / 2), r4(yf + H * 0.62 - ht * 2.2)], "(dato de instalaciones sanitarias)", ht));
  }
  prim.push(text(L.TEXTO, [r4(Lc / 2), r4(yf + H * 0.35)], "CISTERNA", ht * 1.6));
  const vol = c.volumenUtil ? ` · ${c.volumenUtil.toFixed(2)} m³ útiles` : "";
  prim.push(text(L.TEXTO, [r4(Lc / 2), r4(yf + H * 0.35 - ht * 2.4)], `L x A x H = ${c.L.toFixed(2)} x ${c.A.toFixed(2)} x ${H.toFixed(2)} m (interior)${vol}`, ht));
  // Cotas y niveles.
  const cotaH = (x0, x1, yy, t) => prim.push(line(L.COTAS_E, [r4(x0), r4(yy)], [r4(x1), r4(yy)]), line(L.COTAS_E, [r4(x0), r4(yy - 0.04)], [r4(x0), r4(yy + 0.04)]), line(L.COTAS_E, [r4(x1), r4(yy - 0.04)], [r4(x1), r4(yy + 0.04)]), text(L.COTAS_E, [r4((x0 + x1) / 2), r4(yy + h * 0.9)], t, h));
  const cotaV = (x, y0, y1, t) => prim.push(line(L.COTAS_E, [r4(x), r4(y0)], [r4(x), r4(y1)]), line(L.COTAS_E, [r4(x - 0.04), r4(y0)], [r4(x + 0.04), r4(y0)]), line(L.COTAS_E, [r4(x - 0.04), r4(y1)], [r4(x + 0.04), r4(y1)]), text(L.COTAS_E, [r4(x - h * 0.9), r4((y0 + y1) / 2)], t, h, 90));
  cotaH(0, Lc, yb - solado - 0.15, `${Lc.toFixed(2)} (interior)`);
  cotaH(-m, 0, yb - solado - 0.15, m.toFixed(2));
  cotaH(xa, xb, yT + 0.12, `TAPA ${c.tapa.toFixed(2)}x${c.tapa.toFixed(2)}`);
  const xc = Lc + m + 0.2;
  cotaV(xc, yf, yt, `H=${H.toFixed(2)}`);
  cotaV(xc, yb, yf, ef.toFixed(2));
  cotaV(xc, yt, yT, et.toFixed(2));
  const nivelTxt = (x, yy, t) => prim.push(line(L.NIVELES, [r4(x - 0.3), r4(yy)], [r4(x + 0.3), r4(yy)]), pline(L.NIVELES, [[r4(x - 0.06), r4(yy + 0.08)], [r4(x + 0.06), r4(yy + 0.08)], [r4(x), r4(yy)]], true), text(L.NIVELES, [r4(x - 0.32), r4(yy + 0.13)], t, h, 0, "izq"));
  const sg = (v) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(2)}`;
  const xi = -m - 0.75;
  // Sin la cota del nivel (sótano sin N.P.T. legible) los niveles van referidos al techo, no se inventan.
  nivelTxt(xi, yT, cotaConocida ? `N.T.C. ${sg(yT)}` : "N.T.C. = N.P.T. DEL NIVEL");
  nivelTxt(xi, yb, cotaConocida ? `N.F.C. ${sg(yb)}` : `N.F.C. = N.T.C. - ${(yT - yb).toFixed(2)}`);
  // Leyendas a la derecha (concreto, acero y recubrimientos con su artículo).
  // Leyendas debajo del corte (a la derecha harían el detalle el doble de ancho).
  const xl = -m;
  const leyendas = [
    `CONCRETO f'c=${c.fc} kg/cm² (E.060 Tabla 4.2, baja permeabilidad)`,
    `MUROS, FONDO Y TECHO: Ø${c.acero.barra} @${s.toFixed(2)}${dos ? " EN 2 CAPAS" : ""}, EN LAS DOS DIRECCIONES`,
    `MUROS e=${m.toFixed(2)} (E.060 14.3.3) · TECHO e=${et.toFixed(2)} · ${fondoPlatea ? `FONDO: PLATEA e=${ef.toFixed(2)}` : `FONDO e=${ef.toFixed(2)}`}`,
    `RECUBRIMIENTO: ${cmTexto(recF)} cm CONTRA EL SUELO (E.060 7.7.1 a), ${cmTexto(recA)} cm CARAS CON AGUA Y SUELO (E.060 7.7.1 b)`,
    `GANCHOS DE 90° CON 12 db EN LA TAPA (E.060 7.1) · SOLADO f'c=100 kg/cm², e=${solado.toFixed(2)}`,
    ...(alturaDelNivel && !c.alturaAgua ? [`H: ALTURA DEL ENTREPISO TÍPICO, VERIFICAR CON LA ALTURA DE AGUA`] : []),
  ];
  const yl = yb - solado - 0.45;
  leyendas.forEach((t, i) => prim.push(text(L.TEXTO, [r4(xl), r4(yl - i * ht * 2.2)], t, ht, 0, "izq")));
  const anchoLey = Math.max(...leyendas.map((t) => anchoTexto(t, ht))) * HOLGURA;
  const titulo = `CORTE A-A DE CISTERNA${nivel ? ` (${String(nivel).toUpperCase()})` : ""}`;
  return {titulo, primitivas: prim, marco: {x0: r4(xi - 0.4), y0: r4(yl - (leyendas.length - 0.5) * ht * 2.2 - 0.1), x1: r4(Math.max(xc + 0.2, xl + anchoLey + 0.1)), y1: r4(yT + 0.35)}};
}
