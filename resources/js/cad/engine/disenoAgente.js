// engine/disenoAgente.js — del diseño de columnas de Análisis Estructural de vuelta a las láminas del
// agente (NovaCad). Puro: recibe los resultados del diseño (rcColumnDesignResults) y arma, por TIPO
// de columna (C1, C2, PL1… del cuadro de columnas), el armado verificado con su ratio D/C. Lo guarda
// el mixin en localStorage (DISENO_DEL_AGENTE) y lo lee el panel del agente al rehacer las láminas.

export const DISENO_DEL_AGENTE = "novacad:diseno-analisis";
const redondea = (v, d) => Math.round((Number(v) || 0) * 10 ** d) / 10 ** d;

// Varillas de un patrón "R-n2-n3" según la forma (ver ingenieria/diseno/patronColumna.js).
export function totalDePatron({shape, n2, n3}) {
  const s = String(shape || "rect").toLowerCase();
  if (s === "l" || s === "lconc") return 2 * n2 + 2 * n3 - 1;
  if (s === "tee" || s === "t") return 2 * n2 + 2 * n3;
  return 2 * n2 + 2 * n3 - 4;
}

// El menor armado de `opciones` (ordenadas de menos a más acero) con ratio ≤ limite, con pocas
// llamadas al motor (~5 s cada una y, en el servidor, 30 pedidos por minuto): empieza en el que
// pide el acero proporcional al ratio (n·ratio/limite), sube si no cumple y baja mientras cumpla.
// `evaluar(opcion)` devuelve el ratio (o lanza si el motor falla). Devuelve {opcion, ratio, llamadas}
// con opcion = null si ninguna cumple (ratio del mayor probado).
export async function buscarArmado(opciones, evaluar, {nAntes, ratioAntes, limite = 1} = {}) {
  if (!opciones.length) return {opcion: null, ratio: ratioAntes, llamadas: 0};
  const meta = (nAntes * ratioAntes) / limite;
  let i = opciones.findIndex((o) => o.total >= meta);
  if (i < 0) i = opciones.length - 1;
  const ratios = new Map();
  let llamadas = 0;
  const ratioEn = async (k) => {
    if (!ratios.has(k)) { ratios.set(k, await evaluar(opciones[k])); llamadas++; }
    return ratios.get(k);
  };
  if (await ratioEn(i) > limite) {
    // Primero el mayor (4 % de cuantía): si ni ese cumple, no hay armado — una llamada, no recorrer
    // todos (VINCHOS 3: C1 con ratio 3.46 subía de dos en dos varillas y tardaba minutos).
    const ultimo = opciones.length - 1;
    if (await ratioEn(ultimo) > limite) return {opcion: null, ratio: ratios.get(ultimo), mayor: opciones[ultimo], llamadas};
    // Bisección entre el que no cumple (i) y el que sí (ultimo): el ratio baja con más acero.
    let lo = i, hi = ultimo;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (await ratioEn(m) <= limite) hi = m; else lo = m; }
    i = hi;
  }
  while (i > 0 && await ratioEn(i - 1) <= limite) i--;
  return {opcion: opciones[i], ratio: ratios.get(i), llamadas};
}

// Ratio D/C gobernante de una columna diseñada (base o cabeza).
export const ratioDe = (c) => Math.max(Number(c?.check?.base?.ratio) || 0, Number(c?.check?.top?.ratio) || 0);

// Tipo del cuadro desde el nombre de la sección del agente ("C1-43X43" → "C1", "PL1-126X170X27" → "PL1").
export const tipoDeSeccion = (nombre) => {
  const m = /^([A-Za-z]+\d*)-\d+X\d+/i.exec(String(nombre || ""));
  return m ? m[1].toUpperCase() : null;
};

// Por tipo: el armado (varillas) que cumple en TODAS sus columnas y el peor ratio. Si alguna columna
// necesitó más acero (propuesta), el tipo entero lo lleva: el cuadro dibuja un armado por tipo.
export function disenoPorTipo(columnas) {
  const tipos = {};
  for (const c of columnas || []) {
    const tipo = tipoDeSeccion(c.sectionName);
    if (!tipo) continue;
    const t = (tipos[tipo] ??= {tipo, secciones: [], columnas: 0, n: 0, ratio: 0, ratioOriginal: 0, aumentado: false, sinDiseno: 0, sinSolucion: []});
    if (!t.secciones.includes(c.sectionName)) t.secciones.push(c.sectionName);
    t.columnas++;
    if (c.unsupported || !c.geometry) { t.sinDiseno++; continue; }
    const original = totalDePatron(c.geometry);
    const p = c.propuesta;
    const n = p && !p.sinSolucion ? p.n : original;
    const ratio = p && !p.sinSolucion ? p.ratio : ratioDe(c);
    t.n = Math.max(t.n, n);
    t.nOriginal = Math.max(t.nOriginal ?? 0, original);
    t.ratio = Math.max(t.ratio, ratio);
    t.ratioOriginal = Math.max(t.ratioOriginal, ratioDe(c));
    if (p && !p.sinSolucion) t.aumentado = true;
    if (p?.sinSolucion) t.sinSolucion.push(c.label);
    t.barra = c.barra ?? t.barra ?? '5/8"';
    t.cuantia = Math.max(t.cuantia ?? 0, p && !p.sinSolucion ? p.cuantia : 0);
  }
  for (const t of Object.values(tipos)) {
    t.ratio = Math.round(t.ratio * 100) / 100;
    t.ratioOriginal = Math.round(t.ratioOriginal * 100) / 100;
    t.cumple = t.n > 0 && t.ratio <= 1 && !t.sinSolucion.length;
  }
  return tipos;
}

// T, cortante basal dinámico y deriva inelástica por dirección, leídos de la revisión E.030
// (revisionE030.js): "T = 0.197 s (modo 1)", "V dinámico 8.56 tonf; …", deriva numérica.
export function resultadosSismicos(revision) {
  const vs = revision?.verificaciones || [];
  const de = (dir, re) => vs.find((v) => v.grupo === `Sismo ${dir}` && re.test(v.titulo));
  const num = (s, re) => { const m = re.exec(String(s ?? "")); return m ? Number(m[1]) : null; };
  const out = {limite: revision?.parametros?.limiteDeriva ?? null};
  for (const d of ["X", "Y"]) {
    out[`T${d.toLowerCase()}`] = num(de(d, /Periodo fundamental/)?.valor, /T\s*=\s*([\d.]+)/);
    out[`V${d.toLowerCase()}`] = num(de(d, /Cortante din/)?.detalle, /V din[aá]mico\s*([\d.]+)/);
    out[`deriva${d}`] = Number.isFinite(Number(de(d, /Deriva inel/)?.valor)) ? Number(de(d, /Deriva inel/).valor) : null;
  }
  return out.Tx || out.Ty ? out : null;
}

// Cortante de diseño de las columnas por tipo y por piso (envolvente ± sismo, el mayor de V2 y V3 en t),
// para que el agente abra el resto de estribos solo donde el análisis lo permite (E.060 21.4.5.4 / 21.6.4.5).
// resultados: frameForceResults (kN); seccionDe(barra): {b, h} en m. Sin envolvente, la columna no cuenta.
export function cortantesColumnasParaAgente({shapes, resultados, seccionDe}) {
  const T = 1 / 9.80665, env = new Map();
  for (const f of resultados?.frameForces ?? []) {
    const cual = /^env\s*max$/i.test(String(f.comboId ?? "")) ? "max" : /^env\s*min$/i.test(String(f.comboId ?? "")) ? "min" : null;
    if (!cual) continue;
    const k = String(f.frameId ?? f.id);
    (env.get(k) ?? env.set(k, {}).get(k))[cual] = f;
  }
  const porTipo = {};
  for (const f of shapes ?? []) {
    const a = f?.node1?.position, b = f?.node2?.position;
    if (!a || !b) continue;
    const horizontal = Math.hypot(b.x - a.x, b.y - a.y);
    if (Math.abs(b.z - a.z) <= 1.2 * horizontal) continue; // solo verticales
    const tipo = tipoDeSeccion(f.frameSection?.name || f.sectionName);
    const e = env.get(String(f.id)), sec = seccionDe?.(f);
    if (!tipo || !e?.max || !e?.min || !(sec?.b > 0 && sec?.h > 0)) continue;
    // V2 actúa a lo largo del peralte h (eje local 2) y V3 a lo largo del ancho b, como en ETABS.
    const maxDe = (c) => Math.max(...[e.max, e.min].flatMap((r) => (r.stations ?? []).map((x) => Math.abs(Number(x[c]) || 0)))) * T;
    const V2 = maxDe("V2"), V3 = maxDe("V3");
    if (!Number.isFinite(V2) || !Number.isFinite(V3)) continue;
    const z = redondea(Math.min(a.z, b.z), 2), lista = (porTipo[tipo] ??= []);
    const piso = lista.find((p) => Math.abs(p.z - z) < 0.3);
    if (piso) { piso.V2 = Math.max(piso.V2, redondea(V2, 2)); piso.V3 = Math.max(piso.V3, redondea(V3, 2)); piso.Vu = Math.max(piso.V2, piso.V3); piso.b = Math.min(piso.b, sec.b); piso.h = Math.min(piso.h, sec.h); }
    else lista.push({z, V2: redondea(V2, 2), V3: redondea(V3, 2), Vu: redondea(Math.max(V2, V3), 2), b: redondea(sec.b, 3), h: redondea(sec.h, 3)});
  }
  for (const l of Object.values(porTipo)) l.sort((p, q) => p.z - q.z);
  return porTipo;
}

// Envolventes de diseño (E.060, ± sismo) de las vigas, en t y m y coordenadas del modelo, para que el
// agente las diseñe tramo por tramo. resultados: frameForceResults (kN, kN·m). Una viga sin su registro
// de envolvente no se manda: el agente no la da por diseñada.
// seccionDe(barra): {b, h} en metros; el agente solo usa las fuerzas si su viga tiene esa misma sección.
export function vigasParaAgente({shapes, resultados, seccionDe, estaciones = 11}) {
  const T = 1 / 9.80665, env = new Map();
  for (const f of resultados?.frameForces ?? []) {
    const cual = /^env\s*max$/i.test(String(f.comboId ?? "")) ? "max" : /^env\s*min$/i.test(String(f.comboId ?? "")) ? "min" : null;
    if (!cual) continue;
    const k = String(f.frameId ?? f.id);
    (env.get(k) ?? env.set(k, {}).get(k))[cual] = f;
  }
  const valor = (registro, r, comp) => {
    const st = registro?.stations ?? [];
    let mejor = null, dist = Infinity;
    for (const x of st) { const d = Math.abs(Number(x.relativeStation ?? 0) - r); if (d < dist) { dist = d; mejor = x; } }
    return dist <= 0.06 ? Number(mejor[comp]) * T : NaN;
  };
  const vigas = [];
  for (const f of shapes ?? []) {
    const a = f?.node1?.position, b = f?.node2?.position;
    if (!a || !b || /column/i.test(String(f.type || f.elementType || ""))) continue;
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    if (largo < 0.05 || Math.abs(b.z - a.z) > 1.2 * largo) continue; // vertical
    const e = env.get(String(f.id));
    if (!e?.max || !e?.min) continue;
    const r = Array.from({length: estaciones}, (_, i) => i / (estaciones - 1));
    const M = r.map((x) => [redondea(valor(e.max, x, "M3"), 3), redondea(valor(e.min, x, "M3"), 3)]);
    const V = r.map((x) => redondea(Math.max(Math.abs(valor(e.max, x, "V2")), Math.abs(valor(e.min, x, "V2"))), 3));
    const completo = r.every((x) => Number.isFinite(valor(e.max, x, "M3")) && Number.isFinite(valor(e.min, x, "M3")) && Number.isFinite(valor(e.max, x, "V2")));
    const sec = seccionDe?.(f);
    if (!completo || !(sec?.b > 0 && sec?.h > 0)) continue;
    vigas.push({b: redondea(sec.b, 3), h: redondea(sec.h, 3), z: redondea((a.z + b.z) / 2, 3), x1: redondea(a.x, 3), y1: redondea(a.y, 3), x2: redondea(b.x, 3), y2: redondea(b.y, 3), r: r.map((x) => redondea(x, 3)), M, V});
  }
  return vigas;
}

// Lo que viaja al agente: diseño por tipo y el resumen de la revisión E.030 (sin datos del cliente).
// reacciones: [{x, y, pd, pl, ps}] por apoyo, en t y en las coordenadas del modelo (metros).
export function paqueteParaAgente({columnas, revision = null, modelo = "", reacciones = [], vigas = [], cortantesColumnas = null, propuestaRigidez = null, plan = null, fecha = new Date().toISOString()}) {
  const tipos = disenoPorTipo(columnas);
  const r = revision?.resumen;
  return {
    // 2: columnas orientadas como en la planta. El agente no aplica un diseño de la versión 1 (salían giradas).
    // 3: el motor analiza bien las L de lados distintos (antes con los ejes fuerte y débil cambiados).
    version: 3, fecha, modelo,
    columnas: tipos,
    revision: r ? {texto: r.texto, noCumple: r.noCumple ?? 0, acciones: r.acciones ?? [],
      // Para el CUADRO DE IRREGULARIDAD de las láminas (E.030 Tablas 8 y 9): lo que se verificó, tal cual.
      irregularidades: (revision.verificaciones ?? []).filter((x) => x.grupo === "Irregularidad" && x.titulo !== "R con irregularidades")
        .map((x) => ({titulo: x.titulo, estado: x.estado, valor: x.valor ?? null, limite: x.limite ?? null, norma: x.norma ?? null})),
      ...(revision.irregularidad ? {Ia: revision.irregularidad.Ia, Ip: revision.irregularidad.Ip} : {})} : null,
    reacciones: (reacciones || []).map((r) => ({x: redondea(r.x, 3), y: redondea(r.y, 3), pd: redondea(r.pd, 2), pl: redondea(r.pl, 2), ps: redondea(r.ps, 2)})),
    vigas,
    ...(cortantesColumnas && Object.keys(cortantesColumnas).length ? {cortantesColumnas} : {}),
    sismo: resultadosSismicos(revision),
    // De qué plano es (ingenieria/agente/identidadPlano.js): el agente no lo aplica a otro.
    ...(plan ? {plan} : {}),
    // Qué alargar para cumplir la deriva, ya probado con el análisis (engine/propuestaRigidez.js).
    ...(propuestaRigidez ? {propuestaRigidez} : {}),
    derivas: (revision?.verificaciones || []).filter((v) => /deriva/i.test(v.titulo)).map((v) => ({grupo: v.grupo, valor: v.valor, estado: v.estado})),
  };
}
