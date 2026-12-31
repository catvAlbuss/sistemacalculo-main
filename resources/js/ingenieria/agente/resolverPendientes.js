// De las advertencias del estado de uso (estadoDeUso.js) a lo que las resuelve. Puro y sin IA: cada una cae en
//   auto      un solo arreglo que la norma fija (más peralte, la columneta que falta): el agente lo hace;
//   decision  dos arreglos válidos (más acero o más sección): el ingeniero elige con un botón;
//   dato      algo que solo él tiene (estudio de suelos, zona, uso): se dice cuál y cómo darlo;
//   analisis  lo cierra el análisis sísmico;
//   abierto   el agente no sabe resolverlo: se dice, no se disimula.
// Nada se da por resuelto aquí: skills/resolver.js redibuja, vuelve a evaluar y compara.
import {disenarSecundaria} from "../diseno/viga.js";
import {nombreEje} from "./cambiosElementos.js";

const r2 = (v) => Math.round(v * 100) / 100;
const CUBRE = 1.02; // margen al agrandar: el peso propio de la pieza más grande
const maximo = (xs) => Math.max(0, ...(xs ?? []).map((v) => Math.abs(Number(v) || 0)));

// Menor peralte (de 5 en 5 cm) con que esa viga pasa flexión y cortante con sus fuerzas; null si no lo hay hasta la
// luz / 6. Con el sismo aparte: lo confirma el rediseño al redibujar.
export function peralteQueCumple(v, {fc = 210, fy = 4200} = {}) {
  const q = v?.calculo;
  if (!q || !(v.b > 0 && v.h > 0)) return null;
  const Msup = maximo(q.neg) * CUBRE, Minf = maximo(q.pos) * CUBRE, Vu = Math.max(maximo(q.V), Number(v.armado?.Vu) || 0) * CUBRE;
  for (let h = r2(v.h + 0.05); h <= Math.max(v.h + 0.05, (v.largo ?? 6) / 6) + 1e-9; h = r2(h + 0.05)) if (disenarSecundaria({b: v.b, h, Msup, Minf, Vu, fc, fy}).cumple) return h;
  return null;
}
// Sección que toma la carga axial con la misma cuantía: crece de 5 en 5 cm por el lado corto hasta emparejarlo.
export function seccionPorAxial({b, h}, razon) {
  if (!(b > 0 && h > 0 && razon > 0)) return null;
  const meta = b * h * razon * CUBRE, s = {b, h};
  while (s.b * s.h < meta) { const k = s.b <= s.h ? "b" : "h"; s[k] = r2(s[k] + 0.05); if (Math.max(s.b, s.h) > 2) return null; }
  return s;
}

const plantasDe = (m) => (m?.plantas?.length ? m.plantas : [{vigas: m?.vigas ?? []}]);
function cambioDeTramo(v, planta, h, b = v.b) {
  const entre = (v.entre ?? []).map((c) => String(c).split("/").find((n) => nombreEje(n) !== nombreEje(v.eje)));
  return {elemento: "viga", eje: v.eje, ...(entre.length === 2 && entre.every(Boolean) ? {entre} : {}), ...(planta ? {planta} : {}), b: r2(b), h: r2(h)};
}
const lugar = (v) => `eje ${v.eje}${v.entre ? ` ${v.entre.map((c) => String(c).split("/").find((n) => nombreEje(n) !== nombreEje(v.eje)) ?? c).join("–")}` : ""}`;

// Lo que cambia en vigas que no pasan: su propio tramo y su propia planta.
function vigasQueNoPasan(modelo, falla, medida) {
  const plantas = plantasDe(modelo), cambios = [], textos = [], sin = [];
  plantas.forEach((p, i) => (p.vigas ?? []).filter((v) => v.eje && !v.canal && falla(v)).forEach((v) => {
    const s = medida(v);
    if (!s) { sin.push(lugar(v)); return; }
    cambios.push(cambioDeTramo(v, plantas.length > 1 ? (i === plantas.length - 1 ? "techo" : "entrepiso") : null, s.h, s.b));
    textos.push(`${lugar(v)}: ${v.b.toFixed(2)}x${v.h.toFixed(2)} → ${r2(s.b).toFixed(2)}x${r2(s.h).toFixed(2)}`);
  }));
  return {cambios, textos: [...new Set(textos)], sin: [...new Set(sin)]};
}
// Acero o sección para los tipos de columna que no pasan. Devuelve los cambios por cada camino, o null si no lo hay.
function caminosDeColumna(modelo, filas) {
  const de = (tipo) => (modelo.columnas ?? []).filter((c) => c.tipo === tipo), acero = [], seccion = [], tA = [], tS = [];
  for (const f of filas) {
    const cs = de(f.tipo), c0 = cs[0], cruces = cs.map((c) => c.eje).filter(Boolean);
    if (!cruces.length) return {acero: null, seccion: null};
    if (f.As > 0) { acero.push({elemento: "acero_columna", cruces, As: r2(f.As)}); tA.push(`${f.tipo} con ${f.As.toFixed(0)} cm²`); }
    const s = f.seccion ?? (c0.forma === "rectangular" && f.razon ? seccionPorAxial(c0, f.razon) : null);
    if (s && c0.forma === "rectangular") {
      // La sección propuesta viene por lado menor y mayor: se respeta hacia dónde mira cada columna.
      for (const c of cs) { const [m, M] = [s.b, s.h].sort((x, y) => x - y); seccion.push({elemento: "columna", cruces: [c.eje], ...(f.seccion ? (c.b > c.h ? {b: M, h: m} : {b: m, h: M}) : seccionPorAxial(c, f.razon))}); }
      tS.push(`${f.tipo} de ${c0.b.toFixed(2)}x${c0.h.toFixed(2)} a ${s.b.toFixed(2)}x${s.h.toFixed(2)}`);
    }
  }
  return {acero: acero.length === filas.length ? {cambios: acero, texto: tA.join(", ")} : null, seccion: tS.length === filas.length ? {cambios: seccion, texto: tS.join(", ")} : null};
}

const COMO_DARLO = {
  "Zona sísmica": "la zona o el distrito («está en Huancayo»)", "Perfil de suelo": "el perfil de suelo («suelo S2»)",
  "Hz y Df": "la profundidad de cimentación («Df 1.80»)", "Capacidad del suelo (q adm)": "la presión admisible («qadm 1.2»)",
};

/** uso: estadoDeUso(); modelo: el dibujado; categoria: {categoria, porque} propuesta por el uso. */
export function planDeArreglos({uso, modelo, categoria = null, materiales = {}} = {}) {
  const plan = {auto: [], decision: [], dato: [], analisis: [], abierto: []};
  const mal = (uso?.partes ?? []).filter((p) => ["no cumple", "falta", "supuesto"].includes(p.estado));
  for (const p of mal) {
    const e = p.elemento, grave = p.estado !== "supuesto", abierto = (nota = p.accion) => plan.abierto.push({elemento: e, detalle: p.detalle, nota, grave});
    if (e === "Columnetas en muros largos") plan.auto.push({elemento: e, columnetas: true, norma: "E.070 20.1b"});
    else if (e === "Vigas" && grave) {
      const r = vigasQueNoPasan(modelo, (v) => v.armado?.cumple === false && !(v.sismoAproximado && v.cumpleGravedad), (v) => { const h = peralteQueCumple(v, materiales); return h ? {b: v.b, h} : null; });
      if (r.cambios.length) plan.auto.push({elemento: e, cambios: r.cambios, texto: `más peralte en ${r.textos.join("; ")}`, norma: "E.060 cap. 10 y 11"});
      if (r.sin.length || !r.cambios.length) abierto(r.sin.length ? `${r.sin.join(", ")}: no hay peralte razonable que baste; acorta la luz o agrega un apoyo` : p.accion);
    } else if (e === "Viga que recibe la escalera") {
      const r = vigasQueNoPasan(modelo, (v) => v.escalera?.cumple === false, (v) => v.escalera.propuesta ?? null);
      if (r.cambios.length) plan.auto.push({elemento: e, cambios: r.cambios, texto: r.textos.join("; "), norma: "E.060 cap. 10 y 11"});
      if (r.sin.length || !r.cambios.length) abierto();
    } else if ((e === "Carga axial de columnas" || e === "Columna fuerte – viga débil") && (grave || modelo?.nudos?.debiles)) {
      const axial = e.startsWith("Carga");
      if (axial && !grave) { plan.analisis.push({elemento: e}); continue; }
      const filas = axial ? modelo.axialColumnas.filter((x) => !x.cumple).map((x) => ({tipo: x.tipo, As: x.acero?.As, razon: x.razon}))
        : (grave ? modelo.nudos.propuestas : modelo.nudos.sugerencias).map((x) => ({tipo: x.tipo, As: x.acero?.As, seccion: x.seccion}));
      const c = caminosDeColumna(modelo, filas), op = [];
      if (c.acero) op.push({con: "acero", texto: `Más acero: ${c.acero.texto}`, cambios: c.acero.cambios, recomendada: axial});
      if (c.seccion) op.push({con: "seccion", texto: `Más sección: ${c.seccion.texto}`, cambios: c.seccion.cambios, recomendada: !axial || !c.acero});
      if (op.length) plan.decision.push({elemento: e, detalle: p.detalle, grave, opciones: op,
        porque: axial ? "más acero conserva la medida de la arquitectura; más sección la cambia" : "más sección es más dúctil que cargar la columna de acero (E.060 21.6.2)"});
      else abierto();
    } else if (e === "Presentación" && /encimad/.test(p.detalle)) plan.auto.push({elemento: e, ordenar: true, texto: "separar los textos encimados"});
    else if (e === "Categoría de uso") plan.decision.push({elemento: e, detalle: categoria ? `por los ambientes parece ${categoria.categoria}: ${categoria.porque}` : p.detalle, grave, dato: true, porque: "define la sobrecarga y el factor de uso (E.030)",
      opciones: [["A2", "A2 esencial (colegio, salud)"], ["B", "B importante"], ["C", "C común (vivienda, oficina)"]].map(([v, t]) => ({categoria: v, texto: `Categoría ${t}`, recomendada: categoria?.categoria === v}))});
    else if (COMO_DARLO[e]) plan.dato.push({elemento: e, pide: COMO_DARLO[e], detalle: p.detalle});
    else if (e === "Cimentación y sótano" || (e === "Platea" && /qadm|presi[oó]n/.test(p.detalle) && grave)) plan.dato.push({elemento: e, pide: e === "Platea" ? "la presión admisible del estudio de suelos («qadm 1.8»)" : "un Df más hondo que el sótano («Df 5.50»)", detalle: p.detalle, grave});
    else if (/Análisis Estructural/.test(p.accion ?? "") || e === "Análisis sísmico") { if (grave) abierto(); else plan.analisis.push({elemento: e}); }
    // Solo le falta la categoría: se cierra con ella.
    else if ((e === "Viguetas del aligerado" || e === "Losa maciza") && !grave) continue;
    else abierto();
  }
  return plan;
}

/** Qué se resolvió de verdad: compara las partes antes y después de redibujar. */
export function compararUso(antes, despues) {
  const peso = {"no cumple": 2, falta: 2, supuesto: 1}, de = (u) => new Map((u?.partes ?? []).map((p) => [p.elemento, p]));
  const a = de(antes), d = de(despues), n = (p) => peso[p?.estado] ?? 0;
  return {
    resueltas: [...a.values()].filter((p) => n(p) > n(d.get(p.elemento))).map((p) => p.elemento),
    siguen: [...d.values()].filter((p) => n(p) === 2 && n(a.get(p.elemento)) === 2),
    nuevas: [...d.values()].filter((p) => n(p) === 2 && n(a.get(p.elemento)) < 2),
  };
}
