// Memoria de cálculo desde el MISMO modelo que dibuja las láminas y llena el metrado (observación de ingenieros
// revisores, 29/12/2026: «la memoria trae 30x27 y 30x53 y en el plano la viga es 30x40»). Aquí no se vuelve a
// diseñar nada: se toma la sección y el acero que están dibujados, se recalcula su resistencia y se compara con la
// demanda con la que se diseñó. Puro y sin IA: devuelve bloques; memoriaWord.js los pasa a Word.
//
// Bloque: {t: "h1"|"h2"|"p"|"nota"|"aviso", texto} · {t: "lista", items} · {t: "tabla", titulo, cols, filas, estado?}
//         · {t: "figura", clave, titulo}. En las tablas, `estado` es el índice de la columna Cumple / No cumple.

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {disenarEscalera} from "../diseno/escalera.js";
import {VARILLAS, FI_FLEXION, FI_CORTE} from "../diseno/zapata.js";
import {momentoNominal, peralteEfectivo, barrasPorCapa} from "../diseno/viga.js";
import {VIGUETA, areaBarras, textoBarras} from "../diseno/vigueta.js";
import {VERIFICADAS} from "../criterios/normasVerificadas.js";
import {E030} from "../criterios/datosProyecto.js";

const area = (d) => VARILLAS.find((v) => v.d === d)?.area ?? {'1/4"': 0.32, '6mm': 0.28}[d] ?? 0;
const T_M2 = 101.97162, raizMPa = (fc) => Math.sqrt(fc * 0.0980665);
const TOL = 1.005; // redondeo de la tabla: 0.5 %
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : "—");
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
const dc = (demanda, capacidad) => (capacidad > 0 ? demanda / capacidad : demanda > 0.005 ? Infinity : 0);
const dicen = (ok) => (ok ? "Cumple" : "NO CUMPLE");
const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
const suma = (xs, f) => xs.reduce((s, x) => s + (f(x) || 0), 0);
const seccion = (b, h) => `${f2(b)}x${f2(h)}`;
const unicos = (xs) => [...new Set(xs)];
const varillasDe = (texto) => [...String(texto ?? "").matchAll(/(\d+)\s*[Ø∅]\s*(\d\/\d|\d)"?/g)].map((m) => ({n: Number(m[1]), d: `${m[2]}"`}));

// Plantas con losa o vigas, una por nivel: [{nombre, planta, techo}].
function nivelesDe(modelo) {
  const ps = modelo.plantas?.length ? modelo.plantas : [{niveles: 1, losas: modelo.losaTecho ? 1 : 0, vigas: modelo.vigas ?? [], losa: modelo.losa}];
  const lista = ps.flatMap((p, k) => Array.from({length: Math.max(1, p.niveles ?? 1)}, () => ({planta: p, k})));
  // Las que llevan nombre (sótano, caseta de azotea) no cuentan como pisos del edificio.
  const pisos = lista.filter((x) => !x.planta.nombre);
  return lista.map((x) => { const i = pisos.indexOf(x), techo = i === pisos.length - 1 && i >= 0; return {...x, techo, nombre: i < 0 ? x.planta.nombre : techo ? "techo" : `piso ${i + 2}`}; });
}

/** Identidad de la estructura: láminas, metrado y memoria tienen que llevar la misma. */
export function firmaModelo(modelo) {
  if (!modelo) return null;
  const n = (v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
  const datos = JSON.stringify([modelo.plantas ?? modelo.vigas, modelo.columnas, modelo.refuerzoColumnas, modelo.columnetas, modelo.losa,
    modelo.cimentacion, modelo.cimientoCorrido?.tramos, modelo.escalera, modelo.materiales?.fc, modelo.materiales?.fy, modelo.techo, modelo.entrepisos], (_, v) => n(v));
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < datos.length; i++) { const c = datos.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  return `${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`.toUpperCase();
}

// ---- Resistencias recalculadas con lo dibujado ----

const fiMn = (As, b, d, m) => (As > 0 && b > 0 && d > 0 ? FI_FLEXION * momentoNominal(As, b, d, m) : 0);

// Separación de estribos junto al apoyo: «1@0.05, 10@0.10, Rto.@0.20» → 0.10 («1@0.05, Rto.@0.10» → 0.10).
export const pasoConfinado = (distribucion) => Number([...String(distribucion ?? "").matchAll(/(?:\d+|Rto\.?)\s*@\s*(\d+(?:\.\d+)?)/gi)].map((m) => m[1])[1] ?? NaN);
function cortante({b, d, fc, fy, estribo, distribucion}) {
  const s = pasoConfinado(distribucion), Vc = 0.17 * raizMPa(fc) * T_M2 * b * d;
  const Vs = s > 0 ? (2 * area(estribo) * (fy / 1000) * d) / s : 0;
  return FI_CORTE * (Vc + Math.min(Vs, 0.66 * raizMPa(fc) * T_M2 * b * d));
}

/** Viga de pórtico: cada cara y el centro del tramo, con las barras que están dibujadas. */
export function verificarVigaDibujada(v) {
  const a = v.armado, c = v.calculo, m = {fc: a.materiales?.fc ?? 210, fy: a.materiales?.fy ?? 4200}, rec = a.materiales?.recubrimiento ?? 0.04;
  const corr = a.corridas;
  const de = (q) => {
    const n = corr.n + (q?.n ?? 0), As = corr.n * area(corr.barra) + (q?.n ?? 0) * area(q?.barra ?? corr.barra);
    const gruesa = area(q?.barra) > area(corr.barra) && q?.n ? q.barra : corr.barra;
    return {As, Mn: fiMn(As, v.b, peralteEfectivo(v.h, n > barrasPorCapa(v.b, gruesa, rec) ? 2 : 1, rec), m), barras: `${corr.n}Ø${corr.barra}${q?.n ? ` + ${q.n}Ø${q.barra}` : ""}`};
  };
  const puntos = [["−izq", c.neg?.[0], de(a.sup?.izq)], ["+", c.pos?.[1], de(a.inf?.med)], ["−der", c.neg?.[2], de(a.sup?.der)],
    ["+izq", c.pos?.[0], de(a.inf?.izq)], ["+der", c.pos?.[2], de(a.inf?.der)]].map(([donde, Mu, r]) => ({donde, Mu: Math.max(0, Mu ?? 0), ...r}));
  const Vn = cortante({b: v.b, d: peralteEfectivo(v.h, 1, rec), ...m, estribo: a.estribo, distribucion: a.distribucion});
  const razon = Math.max(...puntos.map((p) => dc(p.Mu, p.Mn))), razonV = dc(a.Vu ?? 0, Vn);
  return {puntos, Vu: a.Vu ?? 0, Vn, razon, razonV, cumple: a.cumple !== false && razon <= TOL && razonV <= TOL};
}

// En paños cortos el negativo va corrido y sirve a los dos apoyos.
const enApoyo = (x, k) => x.apoyo === k || /^corrido/.test(x.apoyo ?? "");

/** Paño de aligerado: vigueta de 0.10 con ala de 0.40 (E.060 8.11). */
export function verificarPano(p, {espesor, fc, fy}) {
  const a = p.armado, c = a?.calculo;
  if (!c || !Number.isFinite(c.Mu)) return null;
  const d = espesor - VIGUETA.recubrimiento, m = {fc, fy};
  const sup = (k) => areaBarras((a.superior ?? []).filter((x) => enApoyo(x, k)).map((x) => ({n: x.n, d: x.d})));
  const pos = fiMn(areaBarras(a.inferior), VIGUETA.bf, d, m), izq = fiMn(sup("inicial"), VIGUETA.bw, d, m), der = fiMn(sup("final"), VIGUETA.bw, d, m);
  // Con ensanche (8.11.8) el alma crece hasta donde el concreto alcanza: ahí manda la sección ensanchada.
  const Vn = a.ensanche > 0 ? c.fiVc * (VIGUETA.bf / VIGUETA.bw) : c.fiVc;
  const razones = [dc(c.Mu, pos), dc(c.MuIzq ?? 0, izq), dc(c.MuDer ?? 0, der), dc(c.vu, Vn)];
  return {pos, izq, der, Vn, razon: Math.max(...razones), cumple: Math.max(...razones) <= TOL};
}

/** Resistencia en compresión pura con estribos: φ 0.70 (9.3.2.2) y 0.80 Po (10.3.6.2). */
export const cargaAxialMaxima = (Ag, As, {fc, fy}) => (0.7 * 0.8 * (0.85 * fc * (Ag * 1e4 - As) + fy * As)) / 1000;

// ---- Sismo estático preliminar (E.030-2018) ----

export function sismoPreliminar(modelo, datos = {}) {
  const s = modelo.sismo, U = E030.categorias[String(datos.categoria || modelo.cargas?.categoria || "").toUpperCase()]?.U, q = modelo.cargas;
  if (!s?.Z || !s?.S || !U || !q) return null;
  const placas = (modelo.columnas ?? []).some((c) => c.clase === "placa"), R = placas ? 6 : 8, CT = placas ? 60 : 35;
  const pisos = nivelesDe(modelo), ent = modelo.entrepisos ?? [], hn = modelo.techo;
  if (!(hn > 0) || !pisos.length) return null;
  const cv = /^[AB]/i.test(String(datos.categoria || q.categoria)) ? 0.5 : 0.25;
  let z = 0;
  const niveles = pisos.map(({planta, nombre, techo}, i) => {
    const h = techo ? hn - z : ent[i] ?? hn / pisos.length;
    z += h;
    const A = planta.losas > 0 ? planta.losa?.areaBruta ?? 0 : 0;
    const losa = (A * (q.pesoLosa + q.acabados + (techo ? 0 : q.tabiqueria))) / 1000, viva = (A * (techo ? 0.25 * q.cvTecho : cv * q.cvEntrepiso)) / 1000;
    const vigas = 2.4 * suma(planta.vigas ?? [], (v) => v.b * v.h * v.largo), columnas = 2.4 * h * suma(modelo.columnas ?? [], (c) => c.area);
    return {nombre, z, losa, viva, vigas, columnas, P: losa + viva + vigas + columnas};
  });
  const P = suma(niveles, (x) => x.P), Tn = hn / CT, Tp = s.Tp, TL = s.TL;
  if (!(P > 0)) return null;
  const C = Tn < Tp ? 2.5 : Tn < TL ? (2.5 * Tp) / Tn : (2.5 * Tp * TL) / Tn ** 2;
  const CR = Math.max(C / R, 0.11), coef = s.Z * U * s.S * CR, V = coef * P, k = Tn <= 0.5 ? 1 : Math.min(2, 0.75 + 0.5 * Tn);
  const S = suma(niveles, (x) => x.P * x.z ** k);
  return {U, R, CT, placas, hn, Tn, C, CR, coef, P, V, k, cv, niveles: niveles.map((x) => ({...x, F: (V * x.P * x.z ** k) / S}))};
}

// ---- Concordancia planos – metrado – memoria ----

const RE_SEC = /\(?\s*(\d*\.\d+)\s*[xX×]\s*(\d*\.\d+)\s*(?:m\.?)?\s*\)?/;

/** textos: los que están escritos HOY en las láminas (detecta lo que se cambió a mano). Vacío = no se revisa. */
export function concordancia(modelo, metrado, textos = []) {
  const filas = [], diferencias = [];
  const partida = (re) => (metrado?.partidas ?? []).filter((p) => !p.titulo && re.test(p.item));
  const comparar = (elemento, plano, met, texto, tol = 0.01) => {
    const ok = met !== null && Math.abs(plano - met) <= Math.max(tol, 0.01 * Math.abs(plano));
    filas.push([elemento, texto(plano), met === null ? "no está" : texto(met), ok ? "Coincide" : "NO COINCIDE"]);
    if (!ok) diferencias.push(`${elemento}: en los planos ${texto(plano)} y en el metrado ${met === null ? "no está" : texto(met)}.`);
  };
  const m = (v) => `${f2(v)} m`, m3 = (v) => `${f2(v)} m³`;

  // Vigas: largo total de cada viga con su sección.
  const enPlano = new Map(), enMetrado = new Map(), add = (mapa, k, v) => mapa.set(k, (mapa.get(k) ?? 0) + v);
  for (const {planta} of nivelesDe(modelo)) for (const v of planta.vigas ?? []) if (v.eje) add(enPlano, `${v.tipo} ${seccion(v.b, v.h)}`, v.largo + (v.alero ?? 0));
  for (const p of partida(/^02\.03\.07\.01\.01$/)) for (const f of p.filas ?? []) {
    const s = RE_SEC.exec(f.descripcion), t = /^Eje \S+ (.*?)\s*\(/.exec(f.descripcion);
    if (s && t) add(enMetrado, `${t[1].trim()} ${seccion(Number(s[1]), Number(s[2]))}`, (f.simil ?? 1) * (f.veces ?? 1) * (f.largo ?? 0));
  }
  for (const [k, largo] of [...enPlano].sort()) comparar(`Viga ${k}`, largo, enMetrado.get(k) ?? null, m, 0.05);
  for (const k of enMetrado.keys()) if (!enPlano.has(k)) { filas.push([`Viga ${k}`, "no está", m(enMetrado.get(k)), "NO COINCIDE"]); diferencias.push(`Viga ${k}: está en el metrado y no en los planos.`); }

  // Columnas y placas: las barras del cuadro contra las que se cuentan.
  const aceros = partida(/^02\.03\.0[56]\.01\.03$/).flatMap((p) => p.filas ?? []);
  for (const r of modelo.refuerzoColumnas ?? []) {
    const plano = varillasDe(r.refuerzo);
    if (!plano.length || !(modelo.columnas ?? []).some((c) => c.tipo === r.tipo)) continue;
    const met = aceros.filter((f) => String(f.descripcion).startsWith(`${r.tipo}: longitudinal`)).flatMap((f) => varillasDe(f.descripcion)).filter((x, i, xs) => xs.findIndex((y) => y.n === x.n && y.d === x.d) === i); // el mismo tipo en varias filas
    const k = (xs) => Object.entries(xs.reduce((o, x) => ({...o, [x.d]: (o[x.d] ?? 0) + x.n}), {})).sort().map(([d, n]) => `${n}Ø${d}`).join(" + ");
    const ok = k(plano) === k(met);
    filas.push([`Acero de ${r.tipo}`, k(plano), k(met) || "no está", ok ? "Coincide" : "NO COINCIDE"]);
    if (!ok) diferencias.push(`Acero de ${r.tipo}: el cuadro dice ${k(plano)} y el metrado ${k(met) || "no lo tiene"}.`);
  }

  // Zapatas: volumen de concreto.
  const c = modelo.cimentacion ?? {};
  if (c.tipo === "zapatas" && c.zapatas?.length) comparar(`Zapatas (${c.zapatas.length})`, suma(c.zapatas, (z) => z.B * z.L * (z.hz ?? c.hz)), partida(/^02\.03\.02\.01$/)[0]?.total ?? null, m3, 0.05);

  // Lo que está ESCRITO en las láminas.
  if (textos.length) {
    const limpio = textos.map((t) => String(t).replace(/\\P/g, " ").replace(/\{?\\[A-Za-z][^;]*;|\}/g, "").replace(/%%[cC]/g, "Ø"));
    const deVigas = limpio.filter((t) => /\bV[A-Z]*-?\s*\d+|\bV\s*\(|VIGA/i.test(t) && !/AMARRE|VSA/i.test(t)).flatMap((t) => [...t.matchAll(new RegExp(RE_SEC.source, "g"))].map((q) => seccion(Number(q[1]), Number(q[2]))));
    const valen = new Set([...nivelesDe(modelo).flatMap(({planta}) => planta.vigas ?? []), ...(c.vigas ?? []), ...(modelo.escalera?.vigaDescanso ? [modelo.escalera.vigaDescanso] : [])].map((v) => seccion(v.b, v.h)));
    for (const s of unicos([...enPlano.keys()].map((k) => k.split(" ").at(-1)))) if (deVigas.length && !deVigas.includes(s)) diferencias.push(`Viga ${s}: está en el modelo, pero ninguna lámina la rotula con esa sección.`);
    // Chatas y de borde: van en centímetros, «VCH(20x20cm)» o «VIGA CHATA (30x20cm)».
    const enCm = limpio.filter((t) => /VCH|VIGA/i.test(t)).flatMap((t) => [...t.matchAll(/\(?(\d{2,3})x(\d{2,3}) ?cm\)?/gi)].map((q) => seccion(Number(q[1]) / 100, Number(q[2]) / 100)));
    deVigas.push(...enCm);
    // Lo que señalaron los revisores: una lámina que rotula una viga que no existe.
    for (const s of unicos(deVigas)) if (!valen.has(s)) diferencias.push(`Viga ${s}: está rotulada en una lámina y no existe en el modelo ni en el metrado.`);
    const todo = limpio.join(" | ").replace(/\s+/g, "");
    for (const r of modelo.refuerzoColumnas ?? []) {
      if (r.medida && !todo.includes(r.medida)) diferencias.push(`Medidas de ${r.tipo}: el modelo lleva ${r.medida} y ese texto ya no está en las láminas.`);
      // La medida del cuadro contra la de cada columna de la planta (rectangulares).
      const lados = r.medida?.match(/^(\d+\.\d+)x(\d+\.\d+)m$/)?.slice(1).map(Number).sort((p, q) => p - q);
      const otra = lados && (modelo.columnas ?? []).find((x) => x.tipo === r.tipo && x.forma === "rectangular" && Math.abs(x.area - lados[0] * lados[1]) > 0.011 * (lados[0] + lados[1]));
      if (otra) diferencias.push(`${r.tipo} en ${otra.eje}: el cuadro dice ${r.medida} y en la planta mide ${seccion(otra.b, otra.h)}.`);
    }
    for (const r of modelo.refuerzoColumnas ?? []) for (const b of varillasDe(r.refuerzo)) {
      if (!todo.includes(`${b.n}Ø${b.d}`.replace(/"$/, ""))) diferencias.push(`Acero de ${r.tipo}: el modelo lleva ${b.n}Ø${b.d} y ese texto ya no está en las láminas.`);
    }
  }
  // Lo que midió coherenciaVigas.js en los pórticos dibujados.
  for (const d of modelo.coherenciaVigas?.diferencias ?? []) diferencias.push(d.texto);
  return {filas, diferencias: unicos(diferencias)};
}

// ---- La memoria ----

/**
 * @param analisis {revision: {texto, noCumple}, ...} de Análisis Estructural, o null.
 * @returns {{bloques, resumen: {noCumple: string[], pendientes: string[], supuestos: string[]}, firma, concordancia}}
 */
export function memoriaCalculo({modelo, metrado, datos = {}, analisis = null, figuras = {}, textos = [], fecha = new Date(), uso = null} = {}) {
  if (!modelo) throw new Error("No hay láminas generadas: la memoria sale de ellas.");
  const firma = firmaModelo(modelo), B = [], noCumple = [], pendientes = [], supuestos = [];
  const h1 = (texto) => B.push({t: "h1", texto}), h2 = (texto) => B.push({t: "h2", texto}), p = (texto) => B.push({t: "p", texto}), nota = (texto) => B.push({t: "nota", texto});
  const tabla = (titulo, cols, filas, estado = null) => { if (filas.length) B.push({t: "tabla", titulo, cols, filas, estado}); };
  const figura = (clave, titulo) => { if (figuras?.[clave]?.primitivas?.length) B.push({t: "figura", clave, titulo}); };
  const cita = (k) => VERIFICADAS[k]?.norma ?? "";
  const mat = modelo.materiales ?? {}, FC = {columnas: 210, vigas: 210, losa: 210, cimentacion: 210, columnetas: 175, ...mat.fc}, fy = mat.fy ?? 4200;
  const rec = {cimentacion: 0.075, columnas: 0.04, vigas: 0.04, losa: 0.02, columnetas: 0.025, ...mat.recubrimiento};
  const c = modelo.cimentacion ?? {}, q = modelo.cargas ?? {}, pisos = nivelesDe(modelo), columnas = modelo.columnas ?? [];
  const conPlacas = columnas.some((x) => x.clase === "placa");

  h1("1. Generalidades");
  p(`Esta memoria sustenta los planos de estructuras de ${datos.proyecto || modelo.proyecto || "el proyecto"}. Las secciones y el acero que se verifican son los que están dibujados en las láminas y contados en el metrado (identificación ${firma}).`);
  tabla("Datos del proyecto", ["Dato", "Valor"], [["Proyecto", datos.proyecto || modelo.proyecto || "por completar"], ["Ubicación", datos.ubicacion || "por completar"], ["Propietario", datos.propietario || "por completar"],
    ["Niveles", String(modelo.niveles ?? pisos.length)], ["Altura total", modelo.techo > 0 ? `${f2(modelo.techo)} m` : "—"],
    ["Sistema resistente", conPlacas ? "Columnas y placas (muros) de concreto armado" : "Pórticos de concreto armado"],
    ["Cimentación", c.tipo === "platea" ? "Platea de cimentación" : c.tipo === "zapatas" ? `Zapatas${c.vigas?.length ? " con vigas de cimentación" : ""}` : "—"]]);

  h1("2. Normas empleadas");
  B.push({t: "lista", items: ["E.020 Cargas", `E.030 Diseño Sismorresistente${modelo.sismo?.norma ? ` (${modelo.sismo.norma})` : ""}`, "E.050 Suelos y Cimentaciones", "E.060 Concreto Armado (DS 010-2009-VIVIENDA)", "E.070 Albañilería (DS 011-2006-VIVIENDA)"]});
  p(`Combinaciones de carga, ${cita("combinaciones")}: U = 1.4 CM + 1.7 CV; con sismo, U = 1.25 (CM + CV) ± CS y U = 0.9 CM ± CS. Factores de reducción: flexión 0.90, cortante 0.85 y compresión con estribos 0.70.`);

  h1("3. Materiales");
  tabla("Resistencias y recubrimientos", ["Elemento", "f'c (kg/cm²)", "Recubrimiento (cm)"], [["Cimentación", "cimentacion"], ["Columnas y placas", "columnas"], ["Vigas", "vigas"], ["Losas", "losa"], ["Columnetas", "columnetas"]].map(([n, k]) => [n, String(FC[k]), f1(rec[k] * 100)]));
  p(`Acero corrugado fy = ${fy} kg/cm². Peso del concreto armado: 2.4 t/m³. Recubrimientos según ${cita("recubrimientos")}.`);

  h1("4. Cargas");
  if (q.pesoLosa) {
    tabla("Cargas de gravedad (kg/m²)", ["Carga", "Entrepiso", "Techo"], [["Peso propio de la losa", String(q.pesoLosa), String(q.pesoLosa)], ["Acabados", String(q.acabados), String(q.acabados)], ["Tabiquería repartida", String(q.tabiqueria), "0"], ["Carga viva (E.020)", String(q.cvEntrepiso), String(q.cvTecho)]]);
    if (!q.categoria && (modelo.niveles ?? 1) > 1) supuestos.push(`Carga viva de entrepiso ${q.cvEntrepiso} kg/m² (vivienda): falta la categoría de uso.`);
  }

  h1("5. Parámetros sísmicos");
  const s = modelo.sismo, est = sismoPreliminar(modelo, datos);
  if (s) tabla("Parámetros de la E.030", ["Parámetro", "Valor"], [["Zona", `${s.zona ?? "—"} (Z = ${s.Z ?? "—"})`], ["Suelo", `${s.suelo ?? "—"} (S = ${s.S ?? "—"}, Tp = ${s.Tp ?? "—"} s, TL = ${s.TL ?? "—"} s)`],
    ["Uso", est ? `Categoría ${String(datos.categoria || q.categoria).toUpperCase()} (U = ${est.U})` : "por completar"]]);
  else pendientes.push("Zona sísmica y perfil de suelo: no están en los datos del proyecto.");
  if (est) {
    p(`Cortante basal estático preliminar: V = Z·U·C·S/R · P. Con T = hn/CT = ${f2(est.hn)}/${est.CT} = ${f2(est.Tn)} s, C = ${f2(est.C)} y R = ${est.R} (${est.placas ? "muros estructurales" : "pórticos"}, estructura regular), C/R = ${est.CR.toFixed(3)} (mínimo 0.11) y V = ${est.coef.toFixed(3)} · ${f1(est.P)} = ${f1(est.V)} t.`);
    tabla("Peso sísmico y fuerza por nivel (t)", ["Nivel", "Altura (m)", "Losa y acabados", `CV reducida`, "Vigas", "Columnas y placas", "Peso P", "Fuerza F"], est.niveles.map((x) => [x.nombre, f2(x.z), f1(x.losa), f1(x.viva), f1(x.vigas), f1(x.columnas), f1(x.P), f1(x.F)]));
    nota(`Peso con ${Math.round(est.cv * 100)} % de la carga viva de entrepiso y 25 % en el techo. No incluye parapetos, escaleras, coberturas ligeras ni irregularidades.`);
    supuestos.push(`R = ${est.R} y estructura regular (Ia = Ip = 1) en el cortante basal preliminar.`);
  } else if (s) pendientes.push("Cortante basal: falta la categoría de uso o la altura.");
  if (analisis?.revision) {
    p(`Análisis sísmico de la estructura: ${String(analisis.revision.texto || "revisión E.030 recibida de Análisis Estructural").slice(0, 900)}`);
    if (Number(analisis.revision.noCumple) > 0) noCumple.push(`Revisión E.030: ${analisis.revision.noCumple} punto(s) no cumplen.`);
  } else {
    B.push({t: "aviso", texto: `Falta el análisis sísmico de la estructura: derivas (${cita("deriva")}), torsión, irregularidades y las fuerzas de sismo en columnas y placas. Hasta tenerlo, esta memoria es un predimensionamiento.`});
    pendientes.push("Análisis sísmico: derivas, torsión, irregularidades y fuerzas en columnas y placas.");
  }

  // ---- Losas ----
  const sinSismo = "Parcial"; // cuantía y carga axial comprobadas; falta la flexocompresión
  const nombres = (k) => { const xs = pisos.filter((x) => x.k === k).map((x) => x.nombre.replace("piso ", "")); return xs.length === 1 ? pisos.find((x) => x.k === k).nombre : `pisos ${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}`; };
  h1("6. Losas");
  const panos = pisos.filter((x, i) => x.planta.losas > 0 && pisos.findIndex((y) => y.k === x.k) === i);
  if (panos.some((x) => x.planta.losa?.panos?.length)) {
    p(`Losa aligerada en una dirección: viguetas de 0.10 m cada 0.40 m con losa superior de 0.05 m (E.060 8.11). Se analiza cada fila como viga continua con la carga viva alternada; el momento negativo se toma en la cara de la viga y el cortante a «d» de la cara. Valores por vigueta.`);
    for (const x of panos) {
      const L = x.planta.losa, malos = [];
      if (!L?.panos?.length) continue;
      const filas = L.panos.map((pa, i) => {
        const r = verificarPano(pa, {espesor: L.espesor, fc: FC.losa, fy}), k = pa.armado?.calculo, sup = (ap) => textoBarras((pa.armado?.superior ?? []).filter((y) => enApoyo(y, ap))) || "—";
        if (!r) { malos.push(i + 1); return [String(i + 1), f2(pa.luz), "—", "—", "—", "—", "—", "NO CUMPLE"]; }
        if (!r.cumple) malos.push(i + 1);
        return [String(i + 1), f2(pa.luz), `${textoBarras(pa.armado.inferior)}: ${f2(k.Mu)} / ${f2(r.pos)}`, `${sup("inicial")}: ${f2(k.MuIzq)} / ${f2(r.izq)}`, `${sup("final")}: ${f2(k.MuDer)} / ${f2(r.der)}`, `${f2(k.vu)} / ${f2(r.Vn)}${pa.armado.ensanche > 0 ? ` (ensanche ${f2(pa.armado.ensanche)} m)` : ""}`, f2(r.razon), dicen(r.cumple)];
      });
      const nombre = `Losa de ${nombres(x.k)}, h = ${f2(L.espesor)} m`;
      tabla(`${nombre}: Mu / φMn (t·m) y Vu / φVc (t)`, ["Paño", "Luz (m)", "Positivo", "Negativo izq.", "Negativo der.", "Cortante", "D/C", "Estado"], filas, 7);
      if (malos.length) noCumple.push(`${nombre}: paño(s) ${malos.join(", ")}.`);
      const larga = Math.max(...L.panos.map((y) => y.luz));
      if (larga / L.espesor > 21) pendientes.push(`${nombre}: la luz de ${f2(larga)} m da ℓ/h = ${f1(larga / L.espesor)}, mayor que 21; calcular la deflexión (${cita("espesorAligerado")}).`);
    }
  }
  const macizas = panos.flatMap((x) => (x.planta.losa?.panosMacizos ?? []).map((y) => ({...y, nivel: x.nombre, h: y.h ?? x.planta.losa.espesor})));
  tabla("Losa maciza", ["Nivel", "Zona", "Ancho x largo (m)", "Acero inferior", "Acero superior", "Estado"], macizas.map((y) => [y.nivel, y.motivo ?? "maciza", seccion(y.ancho, y.largo), y.inferior ? `Ø${y.inferior.barra} @${f2(y.inferior.sep)}` : "—", y.superior ? `Ø${y.superior.barra} @${f2(y.superior.sep)}` : "—", dicen(y.cumple !== false)]), 5);
  if (macizas.some((y) => y.cumple === false)) noCumple.push("Losa maciza: hay paños que no pasan con su espesor.");
  if (!panos.length) p("El proyecto no lleva losa de techo de concreto.");

  // ---- Vigas ----
  h1("7. Vigas");
  p(`Resistencia recalculada con las barras dibujadas: φMn = 0.90·As·fy·(d − a/2). El cortante de diseño es el mayor entre el de las cargas y el de capacidad (Mpr = 1.25 Mn, E.060 21.5.4.1); estribos con la separación junto al apoyo.`);
  figura("cortesVigas", "Secciones de vigas, las mismas de las láminas");
  let aproximado = false;
  const deNivel = unicos(pisos.map((x) => x.k)).map((k) => pisos.filter((x) => x.k === k));
  for (const grupo of deNivel) {
    const nombre = nombres(grupo[0].k), planta = grupo[0].planta;
    const conCalculo = (planta.vigas ?? []).filter((v) => v.armado?.corridas && v.calculo), malas = [];
    const filas = conCalculo.map((v) => {
      const r = verificarVigaDibujada(v), [a, m, b, ai, bi] = r.puntos, par = (x) => `${x.barras}: ${f2(x.Mu)} / ${f2(x.Mn)}`;
      // El positivo por sismo en la cara puede mandar sobre el del centro.
      const pos = [m, ai, bi].reduce((u, x) => (dc(x.Mu, x.Mn) > dc(u.Mu, u.Mn) ? x : u));
      if (/aproximado/.test(v.calculo.fuente ?? "")) aproximado = true;
      const donde = `${v.eje} (${(v.entre ?? []).join(" – ")})`;
      if (!r.cumple) malas.push(donde);
      return [v.tipo, donde, seccion(v.b, v.h), f2(v.largo), par(a), par(pos), par(b), `${f2(r.Vu)} / ${f2(r.Vn)}`, f2(Math.max(r.razon, r.razonV)), dicen(r.cumple)];
    });
    tabla(`Vigas de ${nombre}: Mu / φMn (t·m) y Vu / φVn (t)`, ["Viga", "Eje y tramo", "Sección (m)", "Luz libre (m)", "Negativo izq.", "Positivo", "Negativo der.", "Cortante", "D/C", "Estado"], filas, 9);
    if (malas.length) noCumple.push(`Vigas de ${nombre}: ${malas.slice(0, 8).join("; ")}${malas.length > 8 ? ` y ${malas.length - 8} más` : ""}.`);
    const otras = (planta.vigas ?? []).filter((v) => !(v.armado?.corridas && v.calculo));
    const filasO = otras.filter((v) => v.secundaria?.sup && v.secundaria?.inf).map((v) => {
      const z = v.secundaria, d = v.h - rec.vigas - 0.02, m = {fc: FC.vigas, fy}, Vn = cortante({b: v.b, d, ...m, estribo: z.estribo, distribucion: z.distribucion}), ok = z.cumple && dc(z.Vu, Vn) <= TOL;
      if (!ok) noCumple.push(`${v.tipo} de ${nombre}: no pasa flexión o cortante.`);
      return [v.tipo, seccion(v.b, v.h), f2(v.largo), `${z.sup.n}Ø${z.sup.barra} (φMn ${f2(fiMn(z.sup.As, v.b, d, m))})`, `${z.inf.n}Ø${z.inf.barra} (φMn ${f2(fiMn(z.inf.As, v.b, d, m))})`, `${f2(z.Vu)} / ${f2(Vn)}`, dicen(ok)];
    });
    tabla(`Vigas chatas, de borde y de volado de ${nombre}`, ["Viga", "Sección (m)", "Largo (m)", "Superior", "Inferior", "Vu / φVn (t)", "Estado"], filasO, 6);
    const sin = unicos(otras.filter((v) => !(v.secundaria?.sup && v.secundaria?.inf)).map((v) => v.tipo));
    if (sin.length) pendientes.push(`${sin.join(", ")} (${nombre}): armado del despacho, falta su cálculo.`);
  }
  if (aproximado) supuestos.push("Momentos de sismo en vigas por el método aproximado del portal, hasta tener el análisis.");

  // ---- Columnas y placas ----
  h1("8. Columnas y placas");
  figura("cuadroColumnas", "Cuadro de columnas, el mismo de las láminas");
  figura("cuadroPlacas", "Cuadro de placas, el mismo de las láminas");
  const axial = new Map();
  for (const z of c.zapatas ?? []) if (z.calculo && z.ejes?.length) for (const e of z.ejes) axial.set(e, z.calculo.Pu / z.ejes.length);
  const filasC = [];
  for (const r of modelo.refuerzoColumnas ?? []) {
    const cs = columnas.filter((x) => x.tipo === r.tipo), As = suma(varillasDe(r.refuerzo), (x) => x.n * area(x.d));
    if (!cs.length || !As) continue;
    const x = cs[0], Ag = Math.min(...cs.map((y) => y.area)), ro = As / (Ag * 1e4), placa = x.clase === "placa";
    const Pu = Math.max(...cs.map((y) => axial.get(y.eje) ?? NaN).filter(Number.isFinite), -Infinity), Pn = cargaAxialMaxima(Ag, As, {fc: FC.columnas, fy});
    // Columnas: 1 % a 6 % (10.9.1). Placas: cuantía vertical mínima 0.0025 (11.10.10.3).
    const ok = (placa ? ro >= 0.0025 - 1e-5 : ro >= 0.01 * 0.99 && ro <= 0.06) && !(Pu > Pn * TOL) && !(r.verificado?.cumple === false) && !(Number(r.verificado?.ratio) > 1);
    if (!ok) noCumple.push(`${r.tipo}: cuantía ${(ro * 100).toFixed(2)} %${Pu > Pn ? " y carga axial" : ""}.`);
    filasC.push([r.tipo, `${placa ? "Placa" : "Columna"}${x.forma && x.forma !== "rectangular" ? ` ${x.forma}` : ""}`, String(cs.length), r.medida ? r.medida.replace(/m$/, "") : seccion(x.b, x.h), f1(Ag * 1e4), r.refuerzo, `${(ro * 100).toFixed(2)} %`,
      Number.isFinite(Pu) ? `${f1(Pu)} / ${f1(Pn)}` : `— / ${f1(Pn)}`, r.verificado ? f2(Number(r.verificado.ratio)) : "pendiente", ok && !r.verificado ? sinSismo : dicen(ok)]);
  }
  tabla("Acero longitudinal y carga axial (t)", ["Tipo", "Clase", "Cant.", "Medidas (m)", "Área (cm²)", "Refuerzo", "Cuantía", "Pu / φPn máx.", "Flexocompresión D/C", "Estado"], filasC, 9);
  p(`Cuantía de columnas entre 1 % y 6 % (${cita("cuantiaColumnas")}). φPn máx. = 0.70·0.80·[0.85 f'c (Ag − As) + fy·As]. «Parcial»: falta la flexocompresión con las fuerzas del sismo.`);
  const conEst = (modelo.refuerzoColumnas ?? []).filter((r) => r.estribado);
  if (conEst.length) {
    for (const r of conEst) if (!r.estribado.cumple) noCumple.push(`Estribos de ${r.tipo}: ${r.estribado.fallas.join("; ")}.`);
    tabla("Estribos de columnas (E.060 21.6.4)", ["Tipo", "Estribo", "Distribución", "Lo (m)", "s máx. por separación (m)", "s máx. por Ash (m)", "Ramas a (m)", "Nudo y empalme", "Estado"],
      conEst.map((r) => { const e = r.estribado; return [r.tipo, `Ø${e.estribo}`, e.distribucion, f2(e.Lo), e.sLimite.toFixed(3), e.sAsh.toFixed(3), f2(e.hx), `@${e.nudo}`, dicen(e.cumple)]; }), 9);
    p("Separación en Lo: menor de 1/3 del lado menor, 6 db y 100 mm (21.6.4.2). Ash ≥ 0.3·s·bc·(f'c/fy)·(Ag/Ach − 1) y ≥ 0.09·s·bc·f'c/fy (21.6.4.1). Ramas a 350 mm como máximo (21.6.4.3). Resto: 10 db y 250 mm (21.6.4.5).");
    const conV = conEst.flatMap((r) => (r.estribado.cortante ?? []).map((x) => ({r, x})));
    if (conV.length) {
      tabla("Cortante de columnas por capacidad (E.060 21.6.5.1)", ["Tipo", "bw × d (m)", "Altura libre (m)", "ΣMpr en los extremos (t·m)", "Vu (t)", "φVn en Lo (t)", "φVn en el resto (t)", "Estado"],
        conV.map(({r, x}) => [r.tipo, `${f2(x.bw)} × ${f2(x.d)}`, f2(x.ln), f1(x.suma), `${f1(x.Vu)}${x.gobierna === "análisis" ? " (análisis)" : ""}`, f1(x.VnLo), f1(x.VnResto), dicen(Math.min(x.VnLo, x.VnResto) >= x.Vu - 0.05)]), 9);
      p("Vu = ΣMpr / altura libre, con Mpr = 1.25 Mn: en cada extremo, el menor entre el de la columna (el mayor que da su sección con cualquier carga axial) y el de las vigas del nudo; en la base, el de la columna. Nunca menor que el del análisis. φVn = 0.85 (Vc + Vs), Vc = 0.53 √f'c bw d (11.3.1.1), Vs = Av fy d / s (11.5.7.2), s ≤ d/2 (11.5.5.1).");
    }
  }
  const nu = modelo.nudos;
  if (nu?.total) {
    const peores = Object.values(nu.nudos.reduce((o, x) => { const k = x.tipo; if (!o[k] || x.razon < o[k].razon) o[k] = x; return o; }, {}));
    tabla("Columna fuerte – viga débil (E.060 21.6.2): el nudo más bajo de cada tipo", ["Tipo", "Eje", "Piso", "ΣMnc (t·m)", "ΣMnv (t·m)", "Razón", "Pu / 0.1 f'c Ag (t)", "Estado"],
      peores.map((x) => [x.tipo, x.eje, String(x.nivel), f1(x.Mnc), f1(x.Mnv), f2(x.razon), `${f1(x.Pu)} / ${f1(x.limite)}`, x.exige ? dicen(x.cumple) : "No exigida (21.6.2.1)"]), 8);
    for (const q of nu.propuestas) noCumple.push(`${q.tipo}: columna más débil que las vigas en ${q.nudos} nudos (${f2(q.peor.razon)} < 1.20).`);
    if (nu.axial !== "análisis") pendientes.push("Columna fuerte – viga débil con la carga axial del sismo: ahora va con la de gravedad.");
  }
  const porVer = (modelo.refuerzoColumnas ?? []).filter((r) => !r.verificado).map((r) => r.tipo);
  if (porVer.length) pendientes.push(`Flexocompresión y cortante por sismo de ${porVer.join(", ")}: salen del análisis sísmico.`);

  // ---- Cimentación ----
  h1("9. Cimentación");
  const qadm = c.qadm;
  tabla("Datos del suelo", ["Dato", "Valor", "Origen"], [["Capacidad portante (kg/cm²)", qadm > 0 ? f2(qadm / 10) : "—", c.qadmDelEms ? "estudio de suelos" : "SUPUESTO"], ["Profundidad Df (m)", f2(c.df), c.fuentes?.df ?? "—"], ["Peralte Hz (m)", f2(c.hz), c.fuentes?.hz ?? "—"]]);
  if (!c.qadmDelEms) { supuestos.push(`Capacidad portante ${qadm > 0 ? f2(qadm / 10) : "—"} kg/cm²: falta el estudio de suelos (${cita("ems")}).`); B.push({t: "aviso", texto: "La capacidad portante es un supuesto. La cimentación no se puede construir sin el estudio de suelos."}); }
  if (c.tipo === "zapatas") {
    p("Presión uniforme: la excentricidad la toman las vigas de cimentación. Momento en la cara de la columna (E.060 15.4.2), cortante a «d» (11.3.1.1), punzonamiento a d/2 (11.12.2.1) y acero mínimo 9.7.2.");
    const con = (c.zapatas ?? []).filter((z) => z.calculo), malas = [];
    const filas = con.map((z) => {
      const k = z.calculo, qs = (k.pd + k.pl) / (z.B * z.L), as = (r) => (r ? `Ø${r.barra} @${f2(r.sep)}` : "—"), lados = ["x", "y"].map((e) => ({pide: Math.max(k[e]?.req === null ? Infinity : k[e]?.req ?? 0, k.asMin ?? 0), pone: z.acero?.[e]?.as ?? 0}));
      const {pide, pone} = lados.reduce((u, v) => (dc(v.pide, v.pone) > dc(u.pide, u.pone) ? v : u));
      const qOk = !(qadm > 0) || qs <= qadm * TOL, ok = z.cumple !== false && qOk && k.corte <= TOL && k.punzonamiento <= TOL && pone * TOL >= pide;
      if (!ok) malas.push(`${z.tipo} (${(z.ejes ?? []).join(", ")})`);
      return [z.tipo, (z.ejes ?? []).join(", "), `${seccion(z.B, z.L)}x${f2(z.hz ?? c.hz)}`, f1(k.pd + k.pl), `${f2(qs / 10)} / ${f2(qadm / 10)}`, `${f1(pide)} / ${f1(pone)}`, `${as(z.acero?.x)} y ${as(z.acero?.y)}${z.acero?.supX || z.acero?.supY ? `; sup. ${as(z.acero.supX ?? z.acero.supY)}` : ""}`, f2(k.corte), f2(k.punzonamiento), dicen(ok)];
    });
    tabla("Zapatas", ["Tipo", "Ejes", "B x L x Hz (m)", "P servicio (t)", "q / qadm (kg/cm²)", "As pedido / puesto (cm²/m)", "Acero", "Corte D/C", "Punz. D/C", "Estado"], filas, 9);
    if (malas.length) noCumple.push(`Zapatas: ${malas.slice(0, 8).join("; ")}.`);
    if (con.length < (c.zapatas ?? []).length) pendientes.push(`${c.zapatas.length - con.length} zapata(s) sin cálculo.`);
    if (con.some((z) => !(z.calculo.ps > 0))) pendientes.push("Presión del suelo con sismo en las zapatas: faltan las reacciones del análisis.");
  } else if (c.platea) {
    const z = c.platea, puesto = z.puesto;
    p("Platea rígida: presiones lineales por carga y excentricidad; flexión de las franjas entre líneas de columnas, cortante y punzonamiento de cada columna.");
    tabla("Platea", ["Verificación", "Demanda", "Resistencia", "Estado"], [
      ["Presión neta (kg/cm²)", f2(z.qneta / 10), f2(qadm / 10), dicen(!(qadm > 0) || z.qneta <= qadm * TOL)],
      ["Presión neta con sismo (kg/cm²)", f2(z.qsismo / 10), `${f2((1.3 * qadm) / 10)} (1.3 qadm)`, dicen(!(qadm > 0) || z.qsismo <= 1.3 * qadm * TOL)],
      ["Punzonamiento D/C", f2(z.punzonamiento), "1.00", dicen(z.punzonamiento <= TOL)],
      ...["x", "y"].flatMap((e) => (z[e] ? [[`Acero por cara en ${e.toUpperCase()} (cm²/m), Mu = ${f2(z[e].mu)} t·m/m`, f1(z[e].As), `${f1(puesto)} (Ø${z.acero?.barra} @${f2(z.acero?.sep)})`, dicen(z[e].As <= puesto * TOL)], [`Cortante en ${e.toUpperCase()} D/C`, f2(z[e].corte), "1.00", dicen(z[e].corte <= TOL)]] : []))], 3);
    if (z.cumple === false) noCumple.push(`Platea: ${(z.avisos ?? []).join("; ")}.`);
    nota("Es un método aproximado: no reemplaza un análisis con balasto (interacción suelo–estructura).");
  }
  const vc = (c.vigas ?? []).filter((v) => v.armado?.sup && v.armado?.inf);
  tabla("Vigas de cimentación: Mu / φMn (t·m) y Vu / φVn (t)", ["Eje", "Sección (m)", "Luz (m)", "Superior", "Inferior", "Cortante", "Estado"], vc.map((v) => {
    const a = v.armado, d = v.h - (a.recubrimiento ?? rec.cimentacion) - 0.02, m = {fc: FC.cimentacion, fy}, sup = fiMn(a.sup.As, v.b, d, m), inf = fiMn(a.inf.As, v.b, d, m), Vn = cortante({b: v.b, d, ...m, estribo: a.estribo, distribucion: a.distribucion});
    const Ms = a.Msup ?? a.M, Mi = a.Minf ?? 0, ok = a.cumple !== false && dc(Ms, sup) <= TOL && dc(Mi, inf) <= TOL && dc(a.Vu, Vn) <= TOL;
    if (!ok) noCumple.push(`Viga de cimentación del eje ${v.eje} (${f2(v.largo)} m).`);
    return [v.eje ?? "—", seccion(v.b, v.h), f2(v.largo), `${a.sup.n}Ø${a.sup.barra}: ${f2(Ms)} / ${f2(sup)}`, `${a.inf.n}Ø${a.inf.barra}: ${f2(Mi)} / ${f2(inf)}`, `${f2(a.Vu)} / ${f2(Vn)}`, dicen(ok)];
  }), 6);

  if (modelo.escalera) {
    const e = modelo.escalera;
    h1("10. Escalera");
    tabla("Geometría", ["Dato", "Valor"], [["Tramos", String(e.nTramos)], ["Paso / contrapaso (m)", `${f2(e.paso)} / ${e.cpExacto ? e.cpExacto.toFixed(3) : f2(e.cp)}`], ["Ancho (m)", f2(e.ancho)], ["Garganta (m)", f2(e.garganta)]]);
    const d = e.diseno ?? disenarEscalera(e), v = e.vigaDescanso, b = v?.armado;
    p(`Losa simplemente apoyada de viga a viga, L = ${f2(e.Lh)} m. Carga muerta ${f2(d.cargas.CM)} t/m² (losa, peldaños y acabados), viva ${f2(d.cargas.CV)} t/m²; wu = 1.4 CM + 1.7 CV = ${f2(d.cargas.wu)} t/m² (E.060 9.2.1).`);
    const okL = d.asFlex !== null && d.asFlex <= d.long.As * TOL;
    const filas = [
      ["Losa: acero inferior (cm²/m)", f2(Math.max(d.asFlex ?? Infinity, d.asMin)), `${f2(d.long.As)} (Ø${d.long.barra} @${f2(d.long.separacion)})`, dicen(okL)],
      ["Losa: acero superior, mínimo (cm²/m)", f2(d.asMin), `${f2(d.neg.As)} (Ø${d.neg.barra} @${f2(d.neg.separacion)})`, dicen(d.asMin <= d.neg.As * TOL)],
      ["Losa: repartición (cm²/m)", f2(d.asMin), `${f2(d.transv.As)} (Ø${d.transv.barra} @${f2(d.transv.separacion)})`, dicen(d.asMin <= d.transv.As * TOL)],
      ["Losa: cortante Vu / φVc (t/m)", f2(d.Vu), f2(d.phiVc), dicen(d.Vu <= d.phiVc * TOL)],
    ];
    if (b?.sup && b?.inf) {
      const dv = v.h - CRITERIOS.escalera.recubrimiento - 0.02, m = {fc: FC.vigas ?? FC.losa, fy}, s = fiMn(b.sup.As, v.b, dv, m), i = fiMn(b.inf.As, v.b, dv, m), Vn = cortante({b: v.b, d: dv, ...m, estribo: b.estribo, distribucion: b.distribucion});
      filas.push([`Viga ${seccion(v.b, v.h)}, L = ${f2(v.luz)} m: Mu− / φMn (t·m)`, f2(b.Msup), `${f2(s)} (${b.sup.n}Ø${b.sup.barra})`, dicen(b.Msup <= s * TOL)],
        ["Viga: Mu+ / φMn (t·m)", f2(b.Minf), `${f2(i)} (${b.inf.n}Ø${b.inf.barra})`, dicen(b.Minf <= i * TOL)], ["Viga: Vu / φVn (t)", f2(b.Vu), f2(Vn), dicen(b.Vu <= Vn * TOL)]);
    }
    tabla("Losa y viga de la escalera", ["Verificación", "Pide", "Tiene", "Estado"], filas, 3);
    if (!d.cumple || v?.cumple === false) noCumple.push(`Escalera: ${[...d.avisos, ...(b?.avisos ?? [])].join("; ")}.`);
    supuestos.push("Escalera: sus vigas se apoyan en los muros o columnas de la caja; confirmar ese apoyo.");
  }
  if (modelo.sotanos?.length) pendientes.push("Muros de sótano: verificar el empuje del terreno con el estudio de suelos.");
  if (modelo.parasoles?.length) pendientes.push("Parasoles de concreto: verificar su anclaje ante sismo y viento.");

  const conc = concordancia(modelo, metrado, textos), n = modelo.escalera ? 11 : 10;
  h1(`${n}. Concordancia entre planos, metrado y memoria`);
  tabla("Comprobación", ["Elemento", "En los planos", "En el metrado", "Resultado"], conc.filas, 3);
  p(conc.diferencias.length ? "Hay diferencias que corregir antes de usar estos documentos:" : `Los tres documentos salen de la misma estructura (identificación ${firma}).`);
  if (conc.diferencias.length) B.push({t: "lista", items: conc.diferencias});

  h1(`${n + 1}. Resultado y pendientes`);
  p(noCumple.length ? "Elementos que no cumplen y hay que corregir:" : pendientes.length ? "Todo lo verificado cumple. Falta calcular lo que se lista abajo." : "Todos los elementos verificados cumplen.");
  if (noCumple.length) B.push({t: "lista", items: unicos(noCumple)});
  if (supuestos.length) { h2("Supuestos por confirmar"); B.push({t: "lista", items: unicos(supuestos)}); }
  if (pendientes.length) { h2("Pendiente de cálculo"); B.push({t: "lista", items: unicos(pendientes)}); }
  B.push({t: "aviso", texto: `Documento de propuesta. Los cálculos deben ser revisados y firmados por un ingeniero civil colegiado (${cita("firma")}).`});
  B.push({t: "firma", nombre: vacio(datos.especialista) ? null : datos.especialista, cip: vacio(datos.cip) ? null : datos.cip});

  // El título de una sección sin contenido no se imprime.
  const bloques = B.filter((b, i) => b.t !== "h1" || (B[i + 1] && B[i + 1].t !== "h1"));
  return {titulo: "MEMORIA DE CÁLCULO DE ESTRUCTURAS", proyecto: datos.proyecto || modelo.proyecto || "PROYECTO", fecha, firma, bloques, concordancia: conc, resumen: {noCumple: unicos(noCumple), pendientes: unicos(pendientes), supuestos: unicos(supuestos)}, uso: uso?.nivel ?? null};
}
