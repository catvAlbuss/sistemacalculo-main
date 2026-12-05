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
        const Pg = GAMMA_MURO * m.t * m.L * hp * (N - piso + 1); // solo peso propio (del lado seguro)
        const Vm = 0.5 * vm * alfa * m.t * m.L + 0.23 * Pg; // 26.3, arcilla
        return {id: m.id, L: m.L, t: m.t, Ve: r2(Ve), Vm: r2(Vm), alfa: r2(alfa), relacion: r2(Ve / (0.55 * Vm)), fisura: Ve > 0.55 * Vm + 1e-9}; // 26.2
      });
      const sumaVm = filas.reduce((s, f) => s + f.Vm, 0);
      porDir[dir] = {VE: r2(VE), sumaVm: r2(sumaVm), resistencia: sumaVm >= VE - 1e-9, elastico: sumaVm >= 3 * VE, // 26.4a y 26.4e
        excentricidad: r2(e), fisuran: filas.filter((f) => f.fisura).map((f) => f.id), filas};
      porDir[dir].cumple = porDir[dir].resistencia && !porDir[dir].fisuran.length;
    }
    resultado.pisos.push({piso, ...porDir});
  }
  if (datos.fc && datos.fc < 175) avisos.push(`f'c = ${datos.fc} kg/cm² en los confinamientos: la E.070 20.1f pide al menos 175 kg/cm².`);
  resultado.avisos = avisos;
  resultado.cumple = resultado.espesor.cumple && ["X", "Y"].every((d) => resultado.densidad[d].cumple) && resultado.pisos.every((p) => p.X?.cumple && p.Y?.cumple);
  return resultado;
}
