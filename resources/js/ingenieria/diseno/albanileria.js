// Verificación de albañilería confinada según la NTE E.070 «Albañilería» (RM 011-2006-VIVIENDA), con la
// demanda sísmica de la E.030-2018 (tablas en criterios/datosProyecto.js). Texto de las dos normas en
// storage/app/private/normas/{e070-2006,e030-2018} (privado); cada fórmula cita su artículo.
//
// Unidades: t, m (esfuerzos en t/m²; 1 kg/cm² = 10 t/m²).
//
// Simplificaciones (se informan siempre; las confirma el ingeniero):
// - Planta típica: los muros del nivel leído rigen todos los pisos (como 19.2b).
// - Muro en voladizo, sin alas (24.5; 24.6 permitiría sumar alas: sin ellas, del lado seguro en Vm).
// - Pg = solo el peso propio de los muros (lo que cargan las losas aumenta Vm: sin ella, del lado seguro).
// - L sin sumar las columnas de los extremos (del lado seguro en densidad y en Vm).

// E.070 Tabla 9 (pilas y muretes, mortero 1:4), unidades de arcilla: f'm y v'm en kg/cm².
export const UNIDADES = {
  artesanal: {nombre: "King Kong artesanal (arcilla)", fm: 35, vm: 5.1},
  industrial: {nombre: "King Kong industrial (arcilla)", fm: 65, vm: 8.1},
  rejilla: {nombre: "Rejilla industrial (arcilla)", fm: 85, vm: 9.2},
};
const GAMMA_MURO = 1.8;     // t/m³, el mismo criterio de pesoMuro (planos/cimentacionPlano.js)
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
export function murosDeAlbanileria(tramos, {confinantes = [], ladrillo = (e) => e, espesorFijo = null} = {}) {
  const cerca = (p, c, holgura) => {
    const pts = c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}];
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return p.x >= Math.min(...xs) - holgura && p.x <= Math.max(...xs) + holgura && p.y >= Math.min(...ys) - holgura && p.y <= Math.max(...ys) + holgura;
  };
  return tramos.map((t, i) => {
    const e = espesorFijo ?? t.espesor ?? 0.15;
    const direccion = Math.abs(t.d.x) >= Math.abs(t.d.y) ? "X" : "Y";
    // Un extremo está confinado si llega a una columna o columneta (a ≤ 0.30 m, por el tarrajeo y la junta).
    const extremos = [t.a, t.b].map((p) => confinantes.some((c) => cerca(p, c, 0.3)));
    return {
      id: `M-${i + 1}`, a: t.a, b: t.b, d: t.d, direccion, L: r3(t.largo), t: r3(ladrillo(e)), espesorLeido: r3(e),
      centro: {x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2},
      // 17c: solo los de 1.20 m o más contribuyen ante fuerzas horizontales.
      contribuye: t.largo >= 1.2 - 1e-9,
      confinado: extremos[0] && extremos[1],
    };
  });
}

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
// muro o la columna más cercana. Devuelve Map(id del muro → m²).
export function areasDeInfluencia(muros, columnas, poligono, paso = 0.25) {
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
      for (const c of columnas) ver(null, Math.max(0, Math.hypot(c.x - p.x, c.y - p.y) - Math.max(c.b ?? 0, c.h ?? 0) / 2));
      for (const id of empatados) if (id) areas.set(id, areas.get(id) + (paso * paso) / empatados.length);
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
export function disenarColumna({Vc, T, C, t, fc = 175, fy = 4200, delta = 0.8, recubrimiento = 2, dMinimo = 15}) {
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
export function disenarSolera({Ts, t, espesorLosa = 0.2, fc = 175, fy = 4200}) {
  const Acs = t * 100 * espesorLosa * 100;
  const As = Math.max((Ts * 1000) / (0.9 * fy), (0.1 * fc * Acs) / fy, 4 * 0.503);
  return {b: r2(t * 100), h: r2(espesorLosa * 100), Ts: r2(Ts), As: r2(As), barras: barrasPara(As), estribos: "[] 6mm 1@5, 4@10, r@25 cm"};
}

// Columnas de confinamiento a lo largo de un muro: posiciones (m, desde a) de las que lo confinan,
// Nc y el paño mayor Lm (Tabla 11: Lm = paño mayor o 0.5 L, lo que sea mayor; un paño: Lm = L).
export function columnasDelMuro(m, confinantes) {
  const u = m.d;
  const pos = confinantes.map((c) => {
    const v = {x: c.x - m.a.x, y: c.y - m.a.y}, s = v.x * u.x + v.y * u.y, n = Math.abs(-v.x * u.y + v.y * u.x);
    return n <= Math.max(c.b ?? 0.25, c.h ?? 0.25) / 2 + 0.15 && s >= -0.4 && s <= m.L + 0.4 ? Math.max(0, Math.min(m.L, s)) : null;
  }).filter((s) => s !== null);
  const puntos = [...new Set([0, ...pos, m.L].map((s) => Math.round(s * 100) / 100))].sort((p, q) => p - q);
  const panos = puntos.slice(1).map((s, i) => s - puntos[i]).filter((l) => l > 0.05);
  const Nc = Math.max(2, panos.length + 1);
  return {Nc, Lm: panos.length <= 1 ? m.L : Math.max(...panos, 0.5 * m.L), panos};
}

// Verificación completa. datos: {Z, U, S, Tp, TL, zona, niveles, alturaPiso, espesorLosa, area, centro: {x, y},
// ancho: {X, Y} (dimensiones de la planta), cargaMuerta, cargaViva, unidad, fc, placas: [{direccion, L, t, centro}]}.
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
  const relacion = moduloConcreto(datos.fc ?? 210) / Em; // placas: t × Ec/Em (19.2b)
  resultado.densidad = {};
  for (const dir of ["X", "Y"]) {
    const reforzados = muros.filter((m) => m.direccion === dir && m.contribuye && m.confinado);
    const todos = muros.filter((m) => m.direccion === dir && m.contribuye);
    const placas = (datos.placas ?? []).filter((p) => p.direccion === dir);
    const suma = (lista) => lista.reduce((s, m) => s + m.L * m.t, 0) + placas.reduce((s, p) => s + p.L * p.t * relacion, 0);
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
      const K = lista.map((m) => rigidezMuro(Em, m.t, m.L, hp));
      const sumaK = K.reduce((s, x) => s + x, 0);
      if (!lista.length || !sumaK) { porDir[dir] = {cumple: false, sinMuros: true, VE: r2(VE)}; continue; }
      const cr = lista.reduce((s, m, i) => s + K[i] * m.centro[otra], 0) / sumaK;
      const e = Math.abs((datos.centro?.[otra] ?? cr) - cr) + 0.05 * (datos.ancho?.[otra === "x" ? "X" : "Y"] ?? 0);
      // J alrededor del centro de rigidez con los muros de las dos direcciones.
      const todos = muros.filter((m) => m.contribuye && m.confinado);
      const crX = dir === "Y" ? cr : null, crY = dir === "X" ? cr : null;
      const cx = crX ?? (() => { const l = todos.filter((m) => m.direccion === "Y"), kk = l.map((m) => rigidezMuro(Em, m.t, m.L, hp)), s = kk.reduce((a, b) => a + b, 0); return s ? l.reduce((a, m, i) => a + kk[i] * m.centro.x, 0) / s : 0; })();
      const cy = crY ?? (() => { const l = todos.filter((m) => m.direccion === "X"), kk = l.map((m) => rigidezMuro(Em, m.t, m.L, hp)), s = kk.reduce((a, b) => a + b, 0); return s ? l.reduce((a, m, i) => a + kk[i] * m.centro.y, 0) / s : 0; })();
      const J = todos.reduce((s, m) => s + rigidezMuro(Em, m.t, m.L, hp) * (m.direccion === "X" ? (m.centro.y - cy) ** 2 : (m.centro.x - cx) ** 2), 0);
      const Vmod = VE / 2; // 22b
      const filas = lista.map((m, i) => {
        const d = Math.abs(m.centro[otra] - cr);
        const Ve = Vmod * (K[i] / sumaK) * (1 + (J > 0 ? (e * d * sumaK) / J : 0));
        const alfa = Math.min(1, Math.max(1 / 3, m.L / hRes)); // 26.3: α = Ve·L/Me, Me = Ve·hRes
        // Pg (26.3): servicio con sobrecarga reducida (E.030 4.3, categoría C: 25 % de CV); Pm (19.1b): toda la
        // sobrecarga. Losa: área de influencia del muro × pisos encima; más el peso propio de los muros.
        const pisosEncima = N - piso + 1, propio = GAMMA_MURO * m.t * m.L * hp * pisosEncima;
        const At = datos.areas?.get?.(m.id);
        const Pg = At === undefined ? propio : propio + At * (datos.cargaMuerta + 0.25 * datos.cargaViva) * pisosEncima;
        const Pm = At === undefined ? propio : propio + At * (datos.cargaMuerta + datos.cargaViva) * pisosEncima;
        const Vm = 0.5 * vm * alfa * m.t * m.L + 0.23 * Pg; // 26.3, arcilla
        return {id: m.id, L: m.L, t: m.t, Ve: r2(Ve), Me: r2(Ve * hRes), Vm: r2(Vm), Pg: r2(Pg), Pm: r2(Pm), alfa: r2(alfa), relacion: r2(Ve / (0.55 * Vm)), fisura: Ve > 0.55 * Vm + 1e-9}; // 26.2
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
    const sigma = pmDe(m) / (m.L * m.t), limite = Math.min(0.2 * fm * (1 - (hLibre / (35 * m.t)) ** 2), 0.15 * fm);
    return {id: m.id, Pm: r2(pmDe(m)), sigma: r2(sigma), limite: r2(limite), cumple: sigma <= limite + 1e-9};
  });
  resultado.axialCumple = resultado.axial.every((a) => a.cumple);
  resultado.conCargas = Boolean(datos.areas);

  // Art. 27: diseño de los confinamientos de cada muro confinado (columnas y soleras).
  const fcC = datos.fcConfinamiento ?? 175, espLosa = datos.espesorLosa ?? 0.2;
  resultado.diseno = [];
  for (const dir of ["X", "Y"]) {
    for (const f1 of resultado.pisos[0]?.[dir]?.filas ?? []) {
      const m = muros.find((x) => x.id === f1.id);
      const {Nc, Lm} = datos.confinamiento?.get?.(m.id) ?? {Nc: 2, Lm: m.L};
      const factor = Math.min(3, Math.max(2, f1.Vm / f1.Ve)); // 27c: 2 ≤ Vm1/Ve1 ≤ 3
      // Tabla 11 con las fuerzas del piso (Vm, Mu, Pg). Pc: mitad de la carga del paño a cada lado (paños iguales).
      const confinamientos = (Vm, Mu, Pg) => {
        const M = Mu - 0.5 * Vm * hp, F = M / m.L, pcExt = Pg / (2 * (Nc - 1)), pcInt = Pg / (Nc - 1);
        return {
          F: r2(F),
          extrema: disenarColumna({Vc: (1.5 * Vm * Lm) / (m.L * (Nc + 1)), T: F - pcExt, C: pcExt + F, t: m.t, fc: fcC}),
          interior: Nc > 2 ? disenarColumna({Vc: (Vm * Lm) / (m.L * (Nc + 1)), T: (Vm * hp) / m.L - pcInt, C: pcInt - (Vm * hp) / (2 * m.L), t: m.t, fc: fcC}) : null,
          solera: disenarSolera({Ts: (Vm * Lm) / (2 * m.L), t: m.t, espesorLosa: espLosa, fc: fcC}), // 27.3.b
        };
      };
      const sigma1 = resultado.axial.find((a) => a.id === m.id)?.sigma ?? 0;
      // 27.1: refuerzo horizontal si Vu ≥ Vm, si σm ≥ 0.05 f'm, o en el 1er piso de edificios de más de 3 pisos.
      const refuerzoHorizontal = f1.Ve * factor >= f1.Vm || sigma1 >= 0.05 * fm || N > 3;
      const superiores = resultado.pisos.slice(1).map((p) => {
        const fi = p[dir]?.filas.find((x) => x.id === m.id);
        if (!fi) return null;
        const Vui = fi.Ve * factor, Mui = fi.Me * factor;
        if (fi.Vm <= Vui) return {piso: p.piso, agrietado: true, ...confinamientos(fi.Vm, Mui, fi.Pg)}; // 27.2
        // 27.4: no agrietado. Extremas: T = Mu/L − Pc (φ = 0.9) y núcleo para C = Pc + F; soleras Ts = Vu·Lm/(2L).
        const F = Mui / m.L, Pc = fi.Pg / (2 * (Nc - 1)), T = F - Pc;
        const seccion = disenarColumna({Vc: 0, T: 0, C: Pc + F, t: m.t, fc: fcC});
        const As = Math.max((Math.max(0, T) * 1000) / (0.9 * 4200), (0.1 * fcC * seccion.Ac) / 4200, 4 * 0.503);
        return {piso: p.piso, agrietado: false, F: r2(F), extrema: {...seccion, As: r2(As), barras: barrasPara(As)},
          solera: disenarSolera({Ts: (Vui * Lm) / (2 * m.L), t: m.t, espesorLosa: espLosa, fc: fcC})};
      }).filter(Boolean);
      resultado.diseno.push({id: m.id, a: m.a, b: m.b, eje: m.d, direccion: dir, L: m.L, t: m.t, Nc, Lm: r2(Lm), factor: r2(factor), refuerzoHorizontal, piso1: confinamientos(f1.Vm, f1.Me * factor, f1.Pg), superiores});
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
export const envolvente = (a, b) => (!a ? b : !b ? a : (b.As > a.As + 1e-9 || (Math.abs(b.As - a.As) <= 1e-9 && b.d > a.d)) ? {...b, muros: [...a.muros, ...b.muros]} : {...a, muros: [...a.muros, ...b.muros]});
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
        const col = extremo ? piso.extrema : piso.interior;
        if (col?.barras) req = envolvente(req, {As: col.As, barras: col.barras, d: col.d ?? 15, distribucion: col.distribucion, estribo: col.estribo ?? "6mm", muros: [d.id]});
      }
    }
    if (req) out.set(c, req);
  }
  return out;
}
