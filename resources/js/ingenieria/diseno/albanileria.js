// Verificación de albañilería confinada según la NTE E.070 «Albañilería» (RM 011-2006-VIVIENDA), con la
// demanda sísmica de la E.030-2018 (tablas en criterios/datosProyecto.js). Texto de las dos normas en
// storage/app/private/normas/{e070-2006,e030-2018} (privado); cada fórmula cita su artículo.
//
// Unidades: t, m (esfuerzos en t/m²; 1 kg/cm² = 10 t/m²).
//
// Simplificaciones (se informan siempre; las confirma el ingeniero):
// - Planta típica: los muros del nivel leído rigen todos los pisos (como 19.2b).
// - Muro en voladizo (24.5) con su sección transformada y alas (24.6) para la rigidez; el corte, con la
//   sección rectangular (como pide 25b para el diseño a corte).
// - L = longitud total con las columnas de confinamiento (19.1b, 19.2b, 26.3): Lt.

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {materialCorregido} from "../criterios/materiales.js";

// E.070 Tabla 9 (pilas y muretes, mortero 1:4), unidades de arcilla: f'm y v'm en kg/cm².
export const UNIDADES = {
  artesanal: {nombre: "King Kong artesanal (arcilla)", fm: 35, vm: 5.1},
  industrial: {nombre: "King Kong industrial (arcilla)", fm: 65, vm: 8.1},
  rejilla: {nombre: "Rejilla industrial (arcilla)", fm: 85, vm: 9.2},
};
const GAMMA_MURO = 1.8;     // t/m³, el mismo criterio de pesoMuro (planos/cimentacionPlano.js)
const GAMMA_CONCRETO = 2.4; // t/m³, el mismo criterio del peso de columnas (diseno/estructura.js)
const R_SEVERO = 3;         // E.070 22a: sismo severo con R = 3; 22b: moderado = la mitad
const CT_ALBANILERIA = 60;  // E.030 4.5.4: CT = 60 en edificios de albañilería

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r5 = (v) => Math.round(v * 1e5) / 1e5; // densidades (≈ 0.01–0.03)

// E.030 2.5: factor de amplificación sísmica.
export function factorC(T, {Tp, TL}) {
  return T < Tp ? 2.5 : T < TL ? 2.5 * (Tp / T) : 2.5 * ((Tp * TL) / (T * T));
}

// E.070 24.7 (arcilla: Em = 500 f'm; Gm = 0.4 Em) y E.060 8-3 (Ec = 15000 √f'c), en t/m².
export const moduloAlbanileria = (fm) => 500 * fm * 10;
export const moduloConcreto = (fc) => 15000 * Math.sqrt(fc) * 10;

// Rigidez lateral de un muro en voladizo de altura h: flexión + corte con Gm = 0.4 Em y factor de forma
// 1.2 de la sección rectangular: K = Em·t / [4 (h/L)³ + 3 (h/L)].
export const rigidezMuro = (Em, t, L, h) => (Em * t) / (4 * (h / L) ** 3 + 3 * (h / L));

// Muros del plano con lo que la norma usa de cada uno. tramos: los de murosDelEdificio (metros);
// confinantes: columnas y columnetas ({x, y, b, h, contorno}); ladrillo(e): espesor efectivo (3.13).
// Esquinas de una columna o columneta (contorno leído o rectángulo b × h).
const esquinasDe = (c) => (c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}, {x: c.x - c.b / 2, y: c.y + c.h / 2}]);
// Lo que ocupa un elemento a lo largo del eje de un muro (s desde a) y su ancho a través del muro.
const sobreEje = (c, a, u) => {
  const pts = esquinasDe(c), s = pts.map((p) => (p.x - a.x) * u.x + (p.y - a.y) * u.y), n = pts.map((p) => -(p.x - a.x) * u.y + (p.y - a.y) * u.x);
  return {s0: Math.min(...s), s1: Math.max(...s), ancho: Math.max(...n) - Math.min(...n)};
};
const areaSeccion = (c) => c.area ?? (c.b ?? 0.25) * (c.h ?? 0.25);

export function murosDeAlbanileria(tramos, {confinantes = [], ladrillo = (e) => e, espesorFijo = null} = {}) {
  const cerca = (p, c, holgura) => {
    const pts = esquinasDe(c), xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return p.x >= Math.min(...xs) - holgura && p.x <= Math.max(...xs) + holgura && p.y >= Math.min(...ys) - holgura && p.y <= Math.max(...ys) + holgura;
  };
  return tramos.map((t, i) => {
    const e = espesorFijo ?? t.espesor ?? 0.15;
    const direccion = Math.abs(t.d.x) >= Math.abs(t.d.y) ? "X" : "Y";
    // Un extremo está confinado si llega a una columna o columneta (a ≤ 0.30 m, por el tarrajeo y la junta).
    const finales = [t.a, t.b].map((p) => confinantes.filter((c) => cerca(p, c, 0.3)).sort((c1, c2) => Math.hypot(c1.x - p.x, c1.y - p.y) - Math.hypot(c2.x - p.x, c2.y - p.y))[0] ?? null);
    // L total con las columnas (19.1b, 19.2b, 26.3): lo que la columna de cada extremo pasa del tramo leído
    // (el arquitecto corta el muro en la cara de la columna o lo pasa por encima: las dos se leen igual).
    const ext = finales.map((c, j) => { if (!c) return 0; const {s0, s1} = sobreEje(c, t.a, t.d); return j === 0 ? Math.max(0, -s0) : Math.max(0, s1 - t.largo); });
    return {
      id: `M-${i + 1}`, a: t.a, b: t.b, d: t.d, direccion, L: r3(t.largo), t: r3(ladrillo(e)), espesorLeido: r3(e),
      Lt: r3(t.largo + ext[0] + ext[1]), inicio: r3(-ext[0]),
      centro: {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2},
      // 17c: solo los de 1.20 m o más contribuyen ante fuerzas horizontales.
      contribuye: t.largo >= 1.2 - 1e-9,
      confinado: Boolean(finales[0] && finales[1]),
    };
  });
}

// ---- 24.6: muros transversales, alas y sección transformada ----
const cruz = (p, q) => p.x * q.y - p.y * q.x;
const largoTotal = (m) => m.Lt ?? m.L;
// Muros que concurren ortogonalmente a cada muro: dónde (s a lo largo del muro, desde a), cuántos brazos
// salen del encuentro (uno en una esquina en L, dos si el transversal sigue a los dos lados) y el ala que
// aporta (24.6): el 25 % de su longitud o 6 veces su espesor, lo que sea mayor; si el transversal concurre
// a dos muros, no más de la mitad de su longitud (y nunca más que su longitud). Map(id → [{muro, s, brazos, ala}]).
export function murosTransversales(muros) {
  const encuentros = new Map(muros.map((m) => [m.id, []]));
  for (const m of muros) {
    const x0 = m.inicio ?? 0, x1 = x0 + largoTotal(m);
    for (const w of muros) {
      if (w === m || Math.abs(m.d.x * w.d.x + m.d.y * w.d.y) > 0.3) continue;
      const D = cruz(m.d, w.d), ab = {x: w.a.x - m.a.x, y: w.a.y - m.a.y};
      const s = cruz(ab, w.d) / D, r = cruz(ab, m.d) / D, tol = 0.3 + Math.max(m.t, w.t) / 2;
      if (s < x0 - tol || s > x1 + tol || r < -tol - Math.max(0, -(w.inicio ?? 0)) || r > w.L + tol + Math.max(0, largoTotal(w) - w.L + (w.inicio ?? 0))) continue;
      const rc = Math.max(0, Math.min(w.L, r));
      encuentros.get(m.id).push({muro: w, s: r3(Math.max(x0, Math.min(x1, s))), brazos: (rc > 0.3 ? 1 : 0) + (w.L - rc > 0.3 ? 1 : 0)});
    }
  }
  // A cuántos muros concurre cada transversal (para el tope de la mitad de su longitud).
  const concurre = new Map(muros.map((w) => [w.id, 0]));
  for (const lista of encuentros.values()) for (const e of lista) concurre.set(e.muro.id, concurre.get(e.muro.id) + 1);
  for (const lista of encuentros.values()) for (const e of lista) {
    const w = e.muro, tope = concurre.get(w.id) >= 2 ? w.L / 2 : w.L;
    e.ala = r3(Math.min(Math.max(0.25 * w.L, 6 * w.t), tope));
  }
  return encuentros;
}

// Sección transformada de un muro para su rigidez (24.6): el paño de albañilería con su espesor t, el
// concreto de cada columna de confinamiento con su espesor real × Ec/Em centrado en la columna, y las alas
// de los muros transversales. Devuelve el momento de inercia I (m⁴) y el área de corte (t × Lt).
export function seccionDeMuro(m, {confinantes = [], encuentros = [], relacion = 1} = {}) {
  const x0 = m.inicio ?? 0, x1 = x0 + largoTotal(m);
  const piezas = [];
  // Columnas sobre el eje del muro, recortadas al largo total y sin encimarse.
  const cols = confinantes.map((c) => {
    const n = Math.abs(-(c.x - m.a.x) * m.d.y + (c.y - m.a.y) * m.d.x);
    if (n > Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2 + 0.15) return null;
    const {s0, s1, ancho} = sobreEje(c, m.a, m.d);
    const a = Math.max(x0, s0), b = Math.min(x1, s1);
    return b - a > 0.01 ? {a, b, ancho} : null;
  }).filter(Boolean).sort((p, q) => p.a - q.a);
  let x = x0;
  for (const c of cols) {
    const a = Math.max(c.a, x);
    if (a > x + 1e-6) piezas.push({x: (x + a) / 2, largo: a - x, espesor: m.t});
    if (c.b > a) { piezas.push({x: (a + c.b) / 2, largo: c.b - a, espesor: c.ancho * relacion}); x = c.b; }
  }
  if (x1 > x + 1e-6) piezas.push({x: (x + x1) / 2, largo: x1 - x, espesor: m.t});
  // Alas: un rectángulo de ala × espesor del transversal, cruzado al muro, en el encuentro.
  for (const e of encuentros) piezas.push({x: e.s, largo: e.muro.t, espesor: e.ala});
  const A = piezas.reduce((s, p) => s + p.largo * p.espesor, 0);
  const xc = piezas.reduce((s, p) => s + p.largo * p.espesor * p.x, 0) / A;
  const I = piezas.reduce((s, p) => s + (p.espesor * p.largo ** 3) / 12 + p.largo * p.espesor * (p.x - xc) ** 2, 0);
  return {I, Acorte: m.t * (x1 - x0), A, alas: encuentros.length};
}
// Voladizo: K = 1 / [h³ / (3 Em I) + 1.2 h / (Gm A)], Gm = 0.4 Em (24.7). Con la sección rectangular t × L da
// lo mismo que rigidezMuro.
export const rigidezSeccion = (Em, {I, Acorte}, h) => 1 / (h ** 3 / (3 * Em * I) + (1.2 * h) / (0.4 * Em * Acorte));

// E.070 20.1b: entre columnas de confinamiento, a lo sumo dos veces la distancia entre los elementos
// horizontales de refuerzo y no más de 5 m. Devuelve los tramos que la pasan y dónde agregar columnetas.
export function separacionDeConfinamiento(muros, confinantes, {alturaEntreSoleras}) {
  const limite = Math.min(2 * alturaEntreSoleras, 5);
  const fuera = [];
  for (const m of muros) {
    if (!m.contribuye) continue;
    const u = m.d, L = m.L;
    // Posición (a lo largo del muro) de cada elemento que lo confina: sobre su eje, entre sus extremos.
    const pos = confinantes.map((c) => {
      const v = {x: c.x - m.a.x, y: c.y - m.a.y}, s = v.x * u.x + v.y * u.y, n = Math.abs(-v.x * u.y + v.y * u.x);
      return n <= Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2 + 0.15 && s >= -0.4 && s <= L + 0.4 ? Math.max(0, Math.min(L, s)) : null;
    }).filter((s) => s !== null);
    const puntos = [...new Set([0, ...pos, L].map((s) => r2(s)))].sort((p, q) => p - q);
    for (let i = 1; i < puntos.length; i++) {
      const largo = puntos[i] - puntos[i - 1];
      if (largo <= limite + 1e-9) continue;
      // Columnetas intermedias repartidas para que ningún paño pase el límite.
      const n = Math.ceil(largo / limite) - 1, paso = largo / (n + 1);
      const nuevas = Array.from({length: n}, (_, k) => { const s = puntos[i - 1] + paso * (k + 1); return {x: r3(m.a.x + u.x * s), y: r3(m.a.y + u.y * s), d: u}; });
      fuera.push({muro: m.id, largo: r2(largo), limite: r2(limite), nuevas});
    }
  }
  return {limite: r2(limite), fuera};
}

// ---- Cargas de gravedad por muro (24.1: «cualquier método racional») ----
const dentroPoligono = (p, pts) => {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    if ((pts[i].y > p.y) !== (pts[j].y > p.y) && p.x < ((pts[j].x - pts[i].x) * (p.y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) dentro = !dentro;
  }
  return dentro;
};
const distSeg = (p, a, b) => {
  const ab = {x: b.x - a.x, y: b.y - a.y}, l2 = ab.x ** 2 + ab.y ** 2 || 1;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2));
  return Math.hypot(p.x - a.x - ab.x * u, p.y - a.y - ab.y * u);
};
// Área de influencia de cada muro: cada punto de la losa (malla de `paso` m dentro de la planta) carga al
// muro o la columna más cercana. Devuelve Map(id del muro → m²); porColumna (Map) recibe las de las columnas
// (la «carga vertical directa sobre la columna» de Pc, Tabla 11).
export function areasDeInfluencia(muros, columnas, poligono, paso = 0.25, porColumna = null) {
  const areas = new Map(muros.map((m) => [m.id, 0]));
  if (!poligono?.length) return areas;
  const xs = poligono.map((p) => p.x), ys = poligono.map((p) => p.y);
  for (let x = Math.min(...xs) + paso / 2; x < Math.max(...xs); x += paso) {
    for (let y = Math.min(...ys) + paso / 2; y < Math.max(...ys); y += paso) {
      const p = {x, y};
      if (!dentroPoligono(p, poligono)) continue;
      // El punto equidistante de varios (la bisectriz) se reparte entre todos por igual.
      let empatados = [], d = Infinity;
      const ver = (id, q) => { if (q < d - 1e-9) { d = q; empatados = [id]; } else if (Math.abs(q - d) <= 1e-9) empatados.push(id); };
      for (const m of muros) ver(m.id, distSeg(p, m.a, m.b));
      for (const c of columnas) ver(c, Math.max(0, Math.hypot(c.x - p.x, c.y - p.y) - Math.max(c.b ?? 0, c.h ?? 0) / 2));
      for (const id of empatados) {
        if (typeof id === "string") areas.set(id, areas.get(id) + (paso * paso) / empatados.length);
        else porColumna?.set(id, (porColumna.get(id) ?? 0) + (paso * paso) / empatados.length);
      }
    }
  }
  return areas;
}

// ---- Diseño de los elementos de confinamiento (Art. 27) ----
// Barras para un área de acero (cm²): 4 de la menor que alcance; si ninguna, 6. Áreas nominales.
const BARRAS = [{d: "8mm", a: 0.503}, {d: '3/8"', a: 0.71}, {d: '1/2"', a: 1.29}, {d: '5/8"', a: 1.99}, {d: '3/4"', a: 2.84}];
export function barrasPara(As) {
  for (const n of [4, 6]) { const b = BARRAS.find((x) => n * x.a >= As - 1e-9); if (b) return {n, barra: b.d, area: r2(n * b.a)}; }
  return {n: 6, barra: '3/4"', area: r2(6 * 2.84), insuficiente: true};
}

// Columna de confinamiento (27.3.a / 27.4.b). Vc, T, C en t; t (espesor del muro) en m; fc y fy en kg/cm².
// Devuelve la sección (t × d, cm), el acero y los estribos [] 6 mm (estribos cerrados: φ = 0.7).
// f'c y fy: los del proyecto (criterios/materiales.js), por defecto los del despacho. Recubrimiento (cm): 2, el
// mínimo de E.070 11.10 con muros tarrajeados, salvo que el ingeniero haya fijado otro para el proyecto.
export function disenarColumna({Vc, T, C, t, fc = CRITERIOS.concreto.columnetas, fy = CRITERIOS.acero.fy, delta = 0.8, recubrimiento = (materialCorregido("recubrimientoColumnetas") ?? 0.02) * 100, dMinimo = 15}) {
  const tc = t * 100, mu = 0.8, fi = 0.85;
  const Acf = (Vc * 1000) / (0.2 * fc * fi); // 27.3.3-a.1': corte-fricción
  const Asf = (Vc * 1000) / (fy * mu * fi), Ast = (Math.max(0, T) * 1000) / (fy * fi); // 27.3.a.2
  let d = Math.max(dMinimo, Math.ceil(Math.max(15 * tc, Acf) / tc / 5) * 5); // 20.5: peralte ≥ 15 cm; Ac ≥ 15t y ≥ Acf
  let As = 0, An = 0, Anreq = 0, Ac = 0;
  for (let i = 0; i < 40; i++) {
    Ac = tc * d;
    As = Math.max(Asf + Ast, (0.1 * fc * Ac) / fy, 4 * 0.503); // mínimo 0.1 f'c Ac / fy y 4 φ 8 mm
    const tn = tc - 2 * recubrimiento, dn = d - 2 * recubrimiento;
    An = tn * dn;
    Anreq = As + ((Math.max(0, C) * 1000) / 0.7 - As * fy) / (0.85 * delta * fc); // 27.3-a.1 (compresión)
    if (Anreq <= An + 1e-6) break;
    d += 5;
  }
  const tn = tc - 2 * recubrimiento, Av = 2 * 0.283; // dos ramas de 6 mm
  const s1 = (Av * fy) / (0.3 * tn * fc * Math.max(1e-6, Ac / An - 1)), s2 = (Av * fy) / (0.12 * tn * fc), s3 = Math.max(d / 4, 5), s4 = 10;
  const s = Math.max(5, Math.floor(Math.min(s1, s2, s3, s4) * 2) / 2); // 27.3.a.3 (a medio cm)
  const barras = barrasPara(As);
  return {b: r2(tc), d, Ac: r2(Ac), Acf: r2(Acf), As: r2(As), An: r2(An), barras, s, zona: Math.max(45, 1.5 * d),
    estribos: `[] 6mm 1@5, ${Math.max(4, Math.ceil(Math.max(45, 1.5 * d) / s) - 1)}@${s}, r@25 cm`,
    // Para el cuadro de columnetas y el metrado, en el formato del despacho (metros).
    estribo: "6mm", distribucion: `1@0.05, ${Math.max(4, Math.ceil(Math.max(45, 1.5 * d) / s) - 1)}@${(s / 100).toFixed(3).replace(/0$/, "")}, Rto.@0.25 C/E`};
}

// Viga solera a tracción (27.3.b y 27.4.d): Ts en t; t y espesorLosa en m (viga chata: peralte = losa).
export function disenarSolera({Ts, t, espesorLosa = 0.2, fc = CRITERIOS.concreto.columnetas, fy = CRITERIOS.acero.fy}) {
  const Acs = t * 100 * espesorLosa * 100;
  const As = Math.max((Ts * 1000) / (0.9 * fy), (0.1 * fc * Acs) / fy, 4 * 0.503);
  return {b: r2(t * 100), h: r2(espesorLosa * 100), Ts: r2(Ts), As: r2(As), barras: barrasPara(As), estribos: "[] 6mm 1@5, 4@10, r@25 cm"};
}

// Columnas de confinamiento a lo largo de un muro: posiciones (m, desde a) de las que lo confinan,
// Nc y el paño mayor Lm (Tabla 11: Lm = paño mayor o 0.5 L, lo que sea mayor; un paño: Lm = L).
// posiciones: cada columna (s desde a, y los elementos que la forman) de un extremo al otro. Elementos a
// menos de 0.30 m (una columna y una columneta pegadas) confinan juntos: son una sola posición, sin un «paño»
// de centímetros entre ellos.
export function columnasDelMuro(m, confinantes) {
  const u = m.d;
  const sobre = confinantes.map((c) => {
    const v = {x: c.x - m.a.x, y: c.y - m.a.y}, s = v.x * u.x + v.y * u.y, n = Math.abs(-v.x * u.y + v.y * u.x);
    return n <= Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2 + 0.15 && s >= -0.4 && s <= m.L + 0.4 ? {s: Math.max(0, Math.min(m.L, s)), c} : null;
  }).filter(Boolean).sort((p, q) => p.s - q.s);
  const grupos = [{s: 0, columnas: []}];
  for (const x of sobre) {
    const g = grupos.at(-1);
    if (x.s - (g.hasta ?? g.s) <= 0.3) { g.columnas.push(x.c); g.hasta = x.s; } else grupos.push({s: x.s, hasta: x.s, columnas: [x.c]});
  }
  const ultimo = grupos.at(-1);
  if (m.L - (ultimo.hasta ?? ultimo.s) <= 0.3 && grupos.length > 1) ultimo.s = m.L; else if (grupos.length === 1 || m.L - (ultimo.hasta ?? ultimo.s) > 0.3) grupos.push({s: m.L, columnas: []});
  const posiciones = grupos.map((g) => ({s: Math.round(g.s * 100) / 100, columnas: g.columnas, columna: g.columnas[0] ?? null}));
  const panos = posiciones.slice(1).map((p, i) => p.s - posiciones[i].s);
  const Nc = Math.max(2, panos.length + 1);
  return {Nc, Lm: panos.length <= 1 ? m.L : Math.max(...panos, 0.5 * m.L), panos, posiciones};
}

// Envolvente de dos diseños de columna: la sección (y sus estribos) del de mayor peralte y el acero del de
// mayor área (elegir solo por acero perdía la columna más peraltada que pide la compresión).
export function combinar(a, b) {
  const base = b.d > a.d || (b.d === a.d && b.As > a.As) ? b : a, otro = base === a ? b : a;
  return otro.As > base.As + 1e-9 ? {...base, As: otro.As, barras: otro.barras} : base;
}

// Verificación completa. datos: {Z, U, S, Tp, TL, zona, niveles, alturaPiso, espesorLosa, area, centro: {x, y},
// ancho: {X, Y} (dimensiones de la planta), cargaMuerta, cargaViva, unidad, fc, placas: [{direccion, L, t, centro}],
// areas (Map id → m² de losa), areasColumnas (Map columna → m²), confinamiento (Map id → columnasDelMuro),
// confinantes (columnas y columnetas, para la sección transformada)}.
export function verificarAlbanileria(muros, datos) {
  const u = UNIDADES[datos.unidad] ?? UNIDADES.industrial;
  const Em = moduloAlbanileria(u.fm), vm = u.vm * 10; // t/m²
  const N = Math.max(1, Math.round(datos.niveles || 1)), hp = datos.alturaPiso, hLibre = Math.max(0.5, hp - (datos.espesorLosa ?? 0.2));
  const avisos = [];
  const resultado = {unidad: u, N, alturaPiso: hp, hLibre: r2(hLibre)};

  // 19.1a: espesor efectivo mínimo (h/20 en zonas 2 y 3; h/25 en zona 1). La E.070-2006 es de la E.030 de
  // tres zonas: la zona 4 actual se trata como la 3 (la más exigente). Lo confirma el ingeniero.
  const divisor = datos.zona === 1 ? 25 : 20;
  const tMin = hLibre / divisor;
  resultado.espesor = {tMin: r3(tMin), divisor, cumple: muros.filter((m) => m.contribuye).every((m) => m.t >= tMin - 1e-6),
    delgados: muros.filter((m) => m.contribuye && m.t < tMin - 1e-6).map((m) => m.id)};

  // 19.2b: densidad mínima de muros reforzados en cada dirección: Σ L·t / Ap ≥ Z·U·S·N / 56.
  const requerida = (datos.Z * datos.U * datos.S * N) / 56;
  const relacion = moduloConcreto(datos.fc ?? CRITERIOS.concreto.columnas) / Em; // placas: t × Ec/Em (19.2b)
  resultado.densidad = {};
  for (const dir of ["X", "Y"]) {
    const reforzados = muros.filter((m) => m.direccion === dir && m.contribuye && m.confinado);
    const todos = muros.filter((m) => m.direccion === dir && m.contribuye);
    const placas = (datos.placas ?? []).filter((p) => p.direccion === dir);
    const suma = (lista) => lista.reduce((s, m) => s + largoTotal(m) * m.t, 0) + placas.reduce((s, p) => s + p.L * p.t * relacion, 0);
    const conMuros = suma(reforzados) / datos.area, siTodos = suma(todos) / datos.area;
    resultado.densidad[dir] = {requerida: r5(requerida), confinados: r5(conMuros), siTodosConfinados: r5(siTodos), cumple: conMuros >= requerida - 1e-9,
      muros: reforzados.length, sinConfinar: todos.length - reforzados.length, placas: placas.length};
  }

  // E.030: período (4.5.4), C (2.5), peso (4.3, categoría C: CM + 25 % CV) y fuerzas por piso (4.5.3).
  const hn = N * hp, T = hn / CT_ALBANILERIA;
  const C = Math.max(factorC(T, datos), 0.11 * R_SEVERO); // C/R ≥ 0.11 (4.5.2)
  const pesoPiso = datos.area * (datos.cargaMuerta + 0.25 * datos.cargaViva);
  const P = pesoPiso * N;
  const Vsevero = (datos.Z * datos.U * C * datos.S * P) / R_SEVERO;
  const k = T <= 0.5 ? 1 : Math.min(0.75 + 0.5 * T, 2);
  const alturas = Array.from({length: N}, (_, i) => (i + 1) * hp);
  const sumaPh = alturas.reduce((s, h) => s + pesoPiso * h ** k, 0);
  const F = alturas.map((h) => (Vsevero * pesoPiso * h ** k) / sumaPh); // sismo severo, por piso
  resultado.sismo = {T: r3(T), C: r3(C), P: r2(P), Vsevero: r2(Vsevero), Vmoderado: r2(Vsevero / 2), k, F: F.map(r2)};

  // 24.6: alas de los muros transversales y concreto de las columnas transformado (Ec/Em) en la rigidez.
  const fcC = datos.fcConfinamiento ?? CRITERIOS.concreto.columnetas, fyC = CRITERIOS.acero.fy;
  const nEc = moduloConcreto(fcC) / Em;
  const encuentros = murosTransversales(muros);
  const rigidez = new Map(muros.map((m) => [m.id, rigidezSeccion(Em, seccionDeMuro(m, {confinantes: datos.confinantes ?? [], encuentros: encuentros.get(m.id), relacion: nEc}), hp)]));
  const Kde = (m) => rigidez.get(m.id);
  resultado.rigidez = {relacionEcEm: r2(nEc), conAlas: muros.filter((m) => m.contribuye && m.confinado && encuentros.get(m.id).length).length};

  // 24.5 + E.030 4.5.5: reparto por rigidez con la torsión real y la accidental (0.05 × dimensión de la planta).
  resultado.pisos = [];
  for (let piso = 1; piso <= N; piso++) {
    const VE = F.slice(piso - 1).reduce((s, f) => s + f, 0); // severo en el entrepiso
    const Me = F.slice(piso - 1).reduce((s, f, j) => s + f * (alturas[piso - 1 + j] - (piso - 1) * hp), 0);
    const hRes = Me / VE; // altura de la resultante sobre la base del entrepiso
    const porDir = {};
    for (const dir of ["X", "Y"]) {
      const lista = muros.filter((m) => m.direccion === dir && m.contribuye && m.confinado);
      const otra = dir === "X" ? "y" : "x";
      const K = lista.map(Kde);
      const sumaK = K.reduce((s, x) => s + x, 0);
      if (!lista.length || !sumaK) { porDir[dir] = {cumple: false, sinMuros: true, VE: r2(VE)}; continue; }
      const cr = lista.reduce((s, m, i) => s + K[i] * m.centro[otra], 0) / sumaK;
      const e = Math.abs((datos.centro?.[otra] ?? cr) - cr) + 0.05 * (datos.ancho?.[otra === "x" ? "X" : "Y"] ?? 0);
      // J alrededor del centro de rigidez con los muros de las dos direcciones.
      const todos = muros.filter((m) => m.contribuye && m.confinado);
      const crX = dir === "Y" ? cr : null, crY = dir === "X" ? cr : null;
      const cx = crX ?? (() => { const l = todos.filter((m) => m.direccion === "Y"), kk = l.map(Kde), s = kk.reduce((a, b) => a + b, 0); return s ? l.reduce((a, m, i) => a + kk[i] * m.centro.x, 0) / s : 0; })();
      const cy = crY ?? (() => { const l = todos.filter((m) => m.direccion === "X"), kk = l.map(Kde), s = kk.reduce((a, b) => a + b, 0); return s ? l.reduce((a, m, i) => a + kk[i] * m.centro.y, 0) / s : 0; })();
      const J = todos.reduce((s, m) => s + Kde(m) * (m.direccion === "X" ? (m.centro.y - cy) ** 2 : (m.centro.x - cx) ** 2), 0);
      const Vmod = VE / 2; // 22b
      const filas = lista.map((m, i) => {
        const d = Math.abs(m.centro[otra] - cr);
        const Ve = Vmod * (K[i] / sumaK) * (1 + (J > 0 ? (e * d * sumaK) / J : 0));
        const Lt = largoTotal(m);
        const alfa = Math.min(1, Math.max(1 / 3, Lt / hRes)); // 26.3: α = Ve·L/Me, Me = Ve·hRes
        // Pg (26.3): servicio con sobrecarga reducida (E.030 4.3, categoría C: 25 % de CV); Pm (19.1b): toda la
        // sobrecarga. Losa: área de influencia del muro × pisos encima; más el peso propio de los muros.
        const pisosEncima = N - piso + 1, propio = GAMMA_MURO * m.t * m.L * hp * pisosEncima;
        const At = datos.areas?.get?.(m.id);
        const Pg = At === undefined ? propio : propio + At * (datos.cargaMuerta + 0.25 * datos.cargaViva) * pisosEncima;
        const Pm = At === undefined ? propio : propio + At * (datos.cargaMuerta + datos.cargaViva) * pisosEncima;
        const Vm = 0.5 * vm * alfa * m.t * Lt + 0.23 * Pg; // 26.3, arcilla (L con las columnas)
        return {id: m.id, L: Lt, t: m.t, Ve: r2(Ve), Me: r2(Ve * hRes), Vm: r2(Vm), Pg: r2(Pg), Pm: r2(Pm), alfa: r2(alfa), relacion: r2(Ve / (0.55 * Vm)), fisura: Ve > 0.55 * Vm + 1e-9}; // 26.2
      });
      const sumaVm = filas.reduce((s, f) => s + f.Vm, 0);
      porDir[dir] = {VE: r2(VE), sumaVm: r2(sumaVm), resistencia: sumaVm >= VE - 1e-9, elastico: sumaVm >= 3 * VE, // 26.4a y 26.4e
        excentricidad: r2(e), fisuran: filas.filter((f) => f.fisura).map((f) => f.id), filas};
      porDir[dir].cumple = porDir[dir].resistencia && !porDir[dir].fisuran.length;
    }
    resultado.pisos.push({piso, ...porDir});
  }
  // 19.1b: esfuerzo axial máximo en el 1er piso con toda la sobrecarga (Pm), para todo muro portante:
  // σm = Pm / (L·t) ≤ 0.2 f'm [1 − (h / 35t)²] ≤ 0.15 f'm (h libre).
  const fm = u.fm * 10;
  const pmDe = (m) => GAMMA_MURO * m.t * m.L * hp * N + (datos.areas?.get?.(m.id) ?? 0) * (datos.cargaMuerta + datos.cargaViva) * N;
  resultado.axial = muros.filter((m) => m.contribuye).map((m) => {
    const sigma = pmDe(m) / (largoTotal(m) * m.t), limite = Math.min(0.2 * fm * (1 - (hLibre / (35 * m.t)) ** 2), 0.15 * fm);
    return {id: m.id, Pm: r2(pmDe(m)), sigma: r2(sigma), limite: r2(limite), cumple: sigma <= limite + 1e-9};
  });
  resultado.axialCumple = resultado.axial.every((a) => a.cumple);
  resultado.conCargas = Boolean(datos.areas);

  // Art. 27: diseño de los confinamientos de cada muro confinado (columnas y soleras).
  const espLosa = datos.espesorLosa ?? 0.2;
  const qServicio = datos.cargaMuerta + 0.25 * datos.cargaViva;
  // Carga de gravedad de servicio por metro de un muro en el piso (peso propio + su losa, los pisos de encima).
  const porMetro = (w, piso) => ((GAMMA_MURO * w.t * w.L * hp + (datos.areas?.get?.(w.id) ?? 0) * qServicio) * (N - piso + 1)) / w.L;
  const mayor = (lista) => lista.filter(Boolean).reduce((a, b) => (!a ? b : combinar(a, b)), null);
  resultado.diseno = [];
  for (const dir of ["X", "Y"]) {
    for (const f1 of resultado.pisos[0]?.[dir]?.filas ?? []) {
      const m = muros.find((x) => x.id === f1.id), Lt = largoTotal(m);
      const conf = datos.confinamiento?.get?.(m.id) ?? {Nc: 2, Lm: m.L, posiciones: [{s: 0, columna: null}, {s: m.L, columna: null}]};
      const {Nc, Lm} = conf;
      const pos = conf.posiciones?.length >= 2 ? conf.posiciones : [{s: 0, columna: null}, {s: m.L, columna: null}];
      // Cada muro transversal carga la columna del encuentro (la más cercana, a ≤ 0.5 m).
      const enColumna = pos.map(() => []);
      for (const e of encuentros.get(m.id)) {
        const i = pos.reduce((b, p, j) => (Math.abs(p.s - e.s) < Math.abs(pos[b].s - e.s) ? j : b), 0);
        if (Math.abs(pos[i].s - e.s) <= 0.5 || i === 0 || i === pos.length - 1) enColumna[i].push(e);
      }
      // Pc (Tabla 11): carga directa sobre la columna (su losa y su peso), la mitad de cada paño vecino y los
      // muros transversales con su longitud tributaria (el ala de 24.6). δ (27.3 a.1): 1 con dos muros
      // transversales, 0.8 sin ellos o con uno (la notación de la norma; la lectura más estricta).
      const pcDe = (i, piso) => {
        const cs = pos[i].columnas ?? (pos[i].columna ? [pos[i].columna] : []), pisos = N - piso + 1;
        const directa = cs.reduce((t, c) => t + ((datos.areasColumnas?.get?.(c) ?? 0) * qServicio + GAMMA_CONCRETO * areaSeccion(c) * hp) * pisos, 0);
        const panos = (i > 0 ? pos[i].s - pos[i - 1].s : 0) + (i < pos.length - 1 ? pos[i + 1].s - pos[i].s : 0);
        const transversal = enColumna[i].reduce((s, e) => s + porMetro(e.muro, piso) * e.ala, 0);
        return directa + (porMetro(m, piso) * panos) / 2 + transversal;
      };
      const deltaDe = (i) => (enColumna[i].reduce((s, e) => s + e.brazos, 0) >= 2 ? 1 : 0.8);
      const factor = Math.min(3, Math.max(2, f1.Vm / f1.Ve)); // 27c: 2 ≤ Vm1/Ve1 ≤ 3
      // Tabla 11 con las fuerzas del piso (Vm, Mu), columna por columna; L es la longitud total del muro.
      const confinamientos = (Vm, Mu, piso) => {
        const M = Mu - 0.5 * Vm * hp, F = M / Lt;
        const columnas = pos.map((p, i) => {
          const extremo = i === 0 || i === pos.length - 1, Pc = pcDe(i, piso), delta = deltaDe(i);
          const dis = extremo
            ? disenarColumna({Vc: (1.5 * Vm * Lm) / (Lt * (Nc + 1)), T: F - Pc, C: Pc + F, t: m.t, fc: fcC, delta})
            : disenarColumna({Vc: (Vm * Lm) / (Lt * (Nc + 1)), T: (Vm * hp) / Lt - Pc, C: Pc - (Vm * hp) / (2 * Lt), t: m.t, fc: fcC, delta});
          return {...dis, s: p.s, extremo, Pc: r2(Pc), delta};
        });
        return {
          F: r2(F), columnas,
          extrema: mayor(columnas.filter((c) => c.extremo)),
          interior: mayor(columnas.filter((c) => !c.extremo)),
          solera: disenarSolera({Ts: (Vm * Lm) / (2 * Lt), t: m.t, espesorLosa: espLosa, fc: fcC}), // 27.3.b
        };
      };
      const sigma1 = resultado.axial.find((a) => a.id === m.id)?.sigma ?? 0;
      // 27.1: refuerzo horizontal si Vu ≥ Vm, si σm ≥ 0.05 f'm, o en el 1er piso de edificios de más de 3 pisos.
      const refuerzoHorizontal = f1.Ve * factor >= f1.Vm || sigma1 >= 0.05 * fm || N > 3;
      const superiores = resultado.pisos.slice(1).map((p) => {
        const fi = p[dir]?.filas.find((x) => x.id === m.id);
        if (!fi) return null;
        const Vui = fi.Ve * factor, Mui = fi.Me * factor;
        if (fi.Vm <= Vui) return {piso: p.piso, agrietado: true, ...confinamientos(fi.Vm, Mui, p.piso)}; // 27.2
        // 27.4: no agrietado. Extremas: T = Mu/L − Pc (φ = 0.9) y núcleo para C = Pc + F; soleras Ts = Vu·Lm/(2L).
        const F = Mui / Lt;
        const extremas = [0, pos.length - 1].map((i) => {
          const Pc = pcDe(i, p.piso), seccion = disenarColumna({Vc: 0, T: 0, C: Pc + F, t: m.t, fc: fcC, delta: deltaDe(i)});
          const As = Math.max((Math.max(0, F - Pc) * 1000) / (0.9 * fyC), (0.1 * fcC * seccion.Ac) / fyC, 4 * 0.503);
          return {...seccion, As: r2(As), barras: barrasPara(As), Pc: r2(Pc)};
        });
        return {piso: p.piso, agrietado: false, F: r2(F), extrema: mayor(extremas),
          solera: disenarSolera({Ts: (Vui * Lm) / (2 * Lt), t: m.t, espesorLosa: espLosa, fc: fcC})};
      }).filter(Boolean);
      resultado.diseno.push({id: m.id, a: m.a, b: m.b, eje: m.d, direccion: dir, L: Lt, t: m.t, Nc, Lm: r2(Lm), factor: r2(factor), refuerzoHorizontal,
        transversales: encuentros.get(m.id).length, piso1: confinamientos(f1.Vm, f1.Me * factor, 1), superiores});
    }
  }

  if (datos.fc && datos.fc < 175) avisos.push(`f'c = ${datos.fc} kg/cm² en los confinamientos: la E.070 20.1f pide al menos 175 kg/cm².`);
  resultado.avisos = avisos;
  resultado.cumple = resultado.espesor.cumple && resultado.axialCumple && ["X", "Y"].every((d) => resultado.densidad[d].cumple) && resultado.pisos.every((p) => p.X?.cumple && p.Y?.cumple);
  return resultado;
}

// ---- Del diseño por muro a cada columneta del plano ----
// Cada columneta toma el diseño del muro que confina: el de columna extrema si está en un extremo del
// muro, el de interior si está en medio; si confina varios muros (esquina, T), el mayor. También cuentan
// los pisos superiores que se agrietan (27.2). Devuelve Map(columneta → {As, barras, d, distribucion, muros}).
export const envolvente = (a, b) => (!a ? b : !b ? a : {...combinar(a, b), muros: [...a.muros, ...b.muros]});
export function refuerzoDeColumnetas(diseno = [], columnetas = []) {
  const out = new Map();
  for (const c of columnetas) {
    let req = null;
    for (const d of diseno) {
      if (!d.a || !d.eje) continue;
      const v = {x: c.x - d.a.x, y: c.y - d.a.y}, s = v.x * d.eje.x + v.y * d.eje.y, n = Math.abs(-v.x * d.eje.y + v.y * d.eje.x);
      if (n > Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2 + 0.15 || s < -0.4 || s > d.L + 0.4) continue;
      const extremo = s < 0.4 || s > d.L - 0.4;
      for (const piso of [d.piso1, ...d.superiores.filter((x) => x.agrietado)]) {
        // Con el diseño columna por columna (Pc y δ propios), la de esa posición; si no, extrema o interior.
        const col = piso.columnas?.length ? piso.columnas.reduce((b, c) => (Math.abs(c.s - s) < Math.abs(b.s - s) ? c : b)) : extremo ? piso.extrema : piso.interior;
        if (col?.barras) req = envolvente(req, {As: col.As, barras: col.barras, d: col.d ?? 15, distribucion: col.distribucion, estribo: col.estribo ?? "6mm", muros: [d.id]});
      }
    }
    if (req) out.set(c, req);
  }
  return out;
}

// ---- Bloques de la planta: juntas sísmicas (E.030-2018 5.3) y dibujos separados ----
// Cada bloque separado por una junta es una estructura aparte (E.030 5.3: «toda estructura debe estar separada
// de las estructuras vecinas»): se verifica con su propia área, su peso y su centro. Dibujos a más de `enlace`
// m del resto (otra planta puesta al lado) también van aparte, con aviso.
const casco = (pts) => {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
};
export const areaPoligono = (pts) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;
// Recorte de un polígono por otro convexo (Sutherland–Hodgman).
function recortar(poli, convexo) {
  if (convexo.length < 3) return poli;
  const giro = Math.sign(convexo.reduce((s, p, i) => s + p.x * convexo[(i + 1) % convexo.length].y - convexo[(i + 1) % convexo.length].x * p.y, 0)) || 1;
  let out = poli;
  for (let i = 0; i < convexo.length && out.length; i++) {
    const a = convexo[i], b = convexo[(i + 1) % convexo.length];
    const dentro = (p) => giro * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >= -1e-9;
    const corte = (p, q) => { const d1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x), d2 = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x), u = d1 / (d1 - d2); return {x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u}; };
    const entrada = out; out = [];
    for (let j = 0; j < entrada.length; j++) {
      const p = entrada[j], q = entrada[(j + 1) % entrada.length];
      if (dentro(q)) { if (!dentro(p)) out.push(corte(p, q)); out.push(q); } else if (dentro(p)) out.push(corte(p, q));
    }
  }
  return out;
}

// Juntas: una línea que ningún muro ni columna cruza, con al menos dos muros portantes (17c) a cada lado, y a
// lo largo de ella dos muros paralelos con sus caras a 0.5–12 cm, o dos pares de columnas así con un rótulo de
// junta (sísmica o de separación) a menos de 2 m: una fila de columnas compuestas (leídas en piezas) también
// tiene columnas cara a cara y nada que la cruce. «Junta de dilatación» no cuenta: en arquitectura es la del
// piso o la vereda (e = 1/2", menos que los 3 cm de la E.030 5.3). Las columnas cuentan porque el lector de
// muros junta en uno los dos muros de una junta angosta. textos: [{texto, x, y}] en metros.
// Devuelve [{n, c, ancho, a, b, por}] (la línea n·p = c).
const RE_JUNTA = /junta\s+(s[ií]smica|de\s+separaci[oó]n)|\bj\.\s*s\.(?!\w)/i;
export function juntasSismicas(muros, confinantes = [], {textos = []} = {}) {
  const rotulos = textos.filter((t) => RE_JUNTA.test(t.texto ?? ""));
  const esp = (m) => m.espesorLeido ?? m.t;
  const candidatas = [];
  for (let i = 0; i < muros.length; i++) for (let j = i + 1; j < muros.length; j++) {
    const m = muros[i], w = muros[j];
    if (Math.abs(m.d.x * w.d.x + m.d.y * w.d.y) < 0.995) continue;
    const n = {x: -m.d.y, y: m.d.x}, vm = m.a.x * n.x + m.a.y * n.y, vw = w.a.x * n.x + w.a.y * n.y;
    const [lo, hi] = vm < vw ? [[vm, esp(m)], [vw, esp(w)]] : [[vw, esp(w)], [vm, esp(m)]];
    const caraLo = lo[0] + lo[1] / 2, caraHi = hi[0] - hi[1] / 2;
    const pr = (p) => p.x * m.d.x + p.y * m.d.y;
    const s0 = Math.max(Math.min(pr(m.a), pr(m.b)), Math.min(pr(w.a), pr(w.b))), s1 = Math.min(Math.max(pr(m.a), pr(m.b)), Math.max(pr(w.a), pr(w.b)));
    if (s1 - s0 >= 1) candidatas.push({n, u: m.d, caraLo, caraHi, s0, s1, por: "muros"});
  }
  // Columnas cara a cara, en las direcciones de los muros.
  const dirs = [];
  for (const m of muros) if (!dirs.some((u) => Math.abs(u.x * m.d.x + u.y * m.d.y) > 0.995)) dirs.push(m.d);
  for (const u of dirs) for (const n of [{x: -u.y, y: u.x}, u]) {
    const ej = (c) => { const pts = esquinasDe(c), a = pts.map((p) => p.x * n.x + p.y * n.y), b = pts.map((p) => p.x * (-n.y) + p.y * n.x); return {lo: Math.min(...a), hi: Math.max(...a), s0: Math.min(...b), s1: Math.max(...b)}; };
    const cajas = confinantes.map(ej);
    for (let i = 0; i < cajas.length; i++) for (let j = 0; j < cajas.length; j++) {
      const p = cajas[i], q = cajas[j];
      if (i === j || q.lo < p.hi) continue;
      if (Math.min(p.s1, q.s1) - Math.max(p.s0, q.s0) < 0.05) continue;
      candidatas.push({n, u: {x: -n.y, y: n.x}, caraLo: p.hi, caraHi: q.lo, s0: Math.max(p.s0, q.s0), s1: Math.min(p.s1, q.s1), por: "columnas"});
    }
  }
  const juntas = [];
  const portantes = muros.filter((u) => u.contribuye);
  const validas = candidatas.filter((k) => k.caraHi - k.caraLo >= 0.005 && k.caraHi - k.caraLo <= 0.12);
  const misma = (k, o) => Math.abs(k.n.x * o.n.x + k.n.y * o.n.y) > 0.995 && Math.abs((k.caraLo + k.caraHi) / 2 - ((o.caraLo + o.caraHi) / 2) * Math.sign(k.n.x * o.n.x + k.n.y * o.n.y)) < 0.02;
  for (const k of validas) {
    const ancho = k.caraHi - k.caraLo;
    // Una junta corre a lo largo del edificio: dos muros lado a lado (≥ 1 m) o al menos dos pares de columnas.
    if (k.por === "columnas" && validas.filter((o) => o.por === "columnas" && misma(k, o)).length < 2) continue;
    const {n} = k, c = (k.caraLo + k.caraHi) / 2;
    if (juntas.some((x) => Math.abs(x.n.x * n.x + x.n.y * n.y) > 0.995 && Math.abs(x.c - c * Math.sign(x.n.x * n.x + x.n.y * n.y)) < 0.05)) continue;
    const lado = (p) => p.x * n.x + p.y * n.y - c;
    const cruza = muros.some((w) => {
      const da = lado(w.a), db = lado(w.b);
      if (Math.min(da, db) < -0.03 && Math.max(da, db) > 0.03) return true;
      return Math.abs(w.d.x * n.x + w.d.y * n.y) < 0.1 && Math.abs(da) < esp(w) / 2 - 0.002;
    }) || confinantes.some((cc) => { const v = esquinasDe(cc).map(lado); return Math.min(...v) < -0.01 && Math.max(...v) > 0.01; });
    if (cruza) continue;
    // Cada lado se sostiene solo: al menos dos muros portantes en cada dirección. El muro que corre pegado a
    // la junta cuenta a los dos lados (el lector suele dejar uno solo de los dos muros de la junta).
    const pegado = (w) => Math.abs(w.d.x * n.x + w.d.y * n.y) < 0.1 && Math.abs(lado(w.centro)) < esp(w) / 2 + ancho / 2 + 0.05;
    const lados = [-1, 1].map((sg) => portantes.filter((w) => sg * lado(w.centro) > 0 || pegado(w)));
    if (lados.some((l) => ["X", "Y"].some((dd) => l.filter((w) => w.direccion === dd).length < 2))) continue;
    const punto = (s) => ({x: k.u.x * s + n.x * c, y: k.u.y * s + n.y * c});
    if (k.por === "columnas") {
      // El tramo de la línea entre los pares de columnas (más 2 m a cada lado) debe tener un rótulo de junta.
      const pares = validas.filter((o) => o.por === "columnas" && misma(k, o)), s0 = Math.min(...pares.map((o) => o.s0)) - 2, s1 = Math.max(...pares.map((o) => o.s1)) + 2;
      if (!rotulos.some((t) => distSeg(t, punto(s0), punto(s1)) <= 2)) continue;
    }
    juntas.push({n, c, ancho: r3(ancho), a: punto(k.s0), b: punto(k.s1), por: k.por});
  }
  return juntas;
}

// Bloques: muros y columnas enlazados a ≤ `enlace` m que no separa una junta. Los grupos sueltos sin dos
// muros portantes van con el bloque más cercano de su lado de las juntas. Cada bloque trae su polígono (el
// casco de sus elementos dentro de la huella), su área y su centro.
export function bloquesDeLaPlanta(muros, confinantes = [], huella = [], {enlace = 2, textos = []} = {}) {
  const juntas = juntasSismicas(muros, confinantes, {textos});
  const firma = (p) => juntas.map((j) => (p.x * j.n.x + p.y * j.n.y > j.c ? 1 : 0)).join("");
  const el = [
    ...muros.map((m) => ({muro: m, a: m.a, b: m.b, r: (m.espesorLeido ?? m.t) / 2, firma: firma(m.centro)})),
    ...confinantes.map((c) => ({columna: c, a: {x: c.x, y: c.y}, b: {x: c.x, y: c.y}, r: Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2, firma: firma(c)})),
  ];
  const dist = (e, f) => Math.max(0, Math.min(distSeg(e.a, f.a, f.b), distSeg(e.b, f.a, f.b), distSeg(f.a, e.a, e.b), distSeg(f.b, e.a, e.b)) - e.r - f.r);
  const padre = el.map((_, i) => i), raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  for (let i = 0; i < el.length; i++) for (let j = i + 1; j < el.length; j++) {
    if (el[i].firma === el[j].firma && raiz(i) !== raiz(j) && dist(el[i], el[j]) <= enlace) padre[raiz(i)] = raiz(j);
  }
  let grupos = [...el.reduce((g, e, i) => g.set(raiz(i), [...(g.get(raiz(i)) ?? []), e]), new Map()).values()];
  const portantes = (g) => g.filter((e) => e.muro?.contribuye).length;
  const grandes = grupos.filter((g) => portantes(g) >= 2), chicos = grupos.filter((g) => portantes(g) < 2);
  if (!grandes.length) return {juntas, bloques: [{muros, confinantes, poligono: huella, area: areaPoligono(huella), separados: false}]};
  for (const g of chicos) {
    const mismo = grandes.filter((b) => b[0].firma === g[0].firma);
    const destino = (mismo.length ? mismo : grandes).reduce((best, b) => { const d = Math.min(...g.flatMap((e) => b.map((f) => dist(e, f)))); return !best || d < best.d ? {b, d} : best; }, null);
    destino.b.push(...g);
  }
  grupos = grandes;
  const centroDe = (pts) => pts.reduce((s, p) => ({x: s.x + p.x / pts.length, y: s.y + p.y / pts.length}), {x: 0, y: 0});
  const bloques = grupos.map((g) => {
    const pts = g.flatMap((e) => (e.columna ? esquinasDe(e.columna) : [e.a, e.b]));
    const poligono = grupos.length === 1 ? huella : recortar(casco(pts), casco(huella.length >= 3 ? huella : pts));
    // En el orden del plano (los códigos M-n y el reparto de la losa no dependen de cómo se agruparon).
    const enG = new Set(g.map((e) => e.muro ?? e.columna));
    return {muros: muros.filter((m) => enG.has(m)), confinantes: confinantes.filter((c) => enG.has(c)), poligono, area: areaPoligono(poligono),
      separados: false, firma: g[0].firma, centroElementos: centroDe(pts)};
  }).sort((p, q) => p.centroElementos.x - q.centroElementos.x || p.centroElementos.y - q.centroElementos.y);
  // Dos bloques del mismo lado de todas las juntas: no los separa una junta sino la distancia (otro dibujo).
  for (const b of bloques) b.separados = bloques.some((o) => o !== b && o.firma === b.firma);
  return {juntas, bloques};
}
