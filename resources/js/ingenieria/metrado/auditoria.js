// Auditoría de un metrado, propio o de una planilla ya firmada: busca contradicciones que se comprueban con la
// misma planilla, sin IA y sin opinar del diseño. Un acero de más encarece la obra; uno que falta deja al
// constructor sin comprarlo. Nada se corrige en silencio: se dice la fila, qué no cuadra y cuánto pesa.
//
// Entrada común: {categoria: [fila]}, fila = {descripcion, unidad, n, dims: [..], largo, ancho, alto, varillas, parcial}
// (filasDePlanilla para una planilla leída; filasDeMetrado para el metrado del agente).

const num = (v) => (v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
const r2 = (v) => Math.round(v * 100) / 100;
const clave = (t) => String(t ?? "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ZAPADA/g, "ZAPATA").replace(/[^A-Z0-9]+/g, " ").replace(/\b(COL|COLUMNA|COLUMNETA|PLACA|MURO|EJES?)\b/g, " ").replace(/\b([A-Z]{1,3}) (\d+)\b/g, "$1$2").replace(/\s+/g, " ").trim(); // «PL 1» = «PL1»
const PESO = {"6mm": 0.222, '1/4"': 0.25, '3/8"': 0.56, '1/2"': 0.994, '5/8"': 1.552, '3/4"': 2.235, '1"': 3.973}; // kg/m

/** Filas de texto «descripción | … | und | n | largo | ancho | alto | veces | … | parcial» (planillas del despacho). */
export function filasDePlanilla(textos, {acero = false} = {}) {
  let grupo = null, nivel = 0, bloque = 0; // bloque: el mismo elemento se repite por nivel
  const filas = [];
  for (const t of textos ?? []) {
    const c = String(t).split("|").map((x) => x.trim()), u = c.findIndex((x) => /^(m2|m3|kg|und|ml|m)$/i.test(x)), descripcion = c[0];
    const v = u >= 0 ? c.slice(u + 1) : [], nums = v.map(num);
    if (u < 0 || !nums.some((x) => x !== null)) { if (/^(NIVEL|PISO|\d\s*°)/i.test(descripcion)) nivel++; if (descripcion && !/^(M[OÓ]DULO|NIVEL|PISO)\b/i.test(descripcion)) { grupo = descripcion; bloque++; } continue; }
    const n = nums[0] ?? 1, llenos = nums.filter((x) => x !== null), parcial = llenos.at(-1);
    if (acero) filas.push({descripcion, grupo, bloque, nivel, unidad: "kg", n, largo: nums[1], gancho: (nums[2] ?? 0) + (nums[3] ?? 0), varillas: nums[4], parcial});
    else filas.push({descripcion, grupo, nivel, unidad: c[u].toLowerCase().replace("m3", "m³").replace("m2", "m²"), n: n * (nums[4] > 0 && Number.isInteger(nums[4]) ? nums[4] : 1), largo: nums[1], ancho: nums[2], alto: nums[3], area: /area/i.test(v.join(" ")), parcial});
  }
  return filas;
}

// Partidas que se auditan, por el ítem de la planilla del despacho.
const CATEGORIAS = [["Cimentación: concreto", /^02\.03\.0[12]\.01$/], ["Cimentación: acero", /^02\.03\.0[12]\.02$/],
  ["Placas: concreto", /^02\.03\.05\.01\.01$/], ["Placas: acero", /^02\.03\.05\.01\.03$/], ["Columnas: concreto", /^02\.03\.06\.01\.01$/], ["Columnas: acero", /^02\.03\.06\.01\.03$/],
  ["Columnetas: concreto", /^02\.03\.08\.01$/], ["Columnetas: encofrado", /^02\.03\.08\.02$/], ["Columnetas: acero", /^02\.03\.08\.03$/]];

/** Filas del metrado del agente (metrado.js), por categoría. */
export function filasDeMetrado(partidas, categorias = CATEGORIAS) {
  const out = {};
  for (const p of partidas ?? []) {
    if (p.titulo) continue;
    const cat = categorias.find(([, re]) => re.test(p.item))?.[0];
    if (!cat) continue;
    for (const f of p.filas ?? []) {
      const descripcion = String(f.descripcion).replace(/\s*\(h=[^)]*\)/, ""), [grupo] = descripcion.split(":");
      (out[cat] ??= []).push({descripcion, propio: true, grupo, unidad: p.und, n: (f.simil ?? 1) * (f.veces ?? 1), largo: num(f.largo), ancho: num(f.ancho), alto: num(f.alto), varillas: num(f.varillas), parcial: num(f.parcial)});
    }
  }
  return out;
}

const suma = (fs) => fs.reduce((s, f) => s + (f.parcial ?? 0), 0);

/** @returns {{nivel: "alto"|"medio", categoria: string, fila: string, problema: string, efecto: string}[]} */
export function auditarMetrado(filas) {
  const avisos = [], add = (nivel, categoria, fila, problema, efecto = "", correccion = null) => avisos.push({nivel, categoria, fila: String(fila).trim(), problema, efecto, ...(correccion !== null ? {correccion: r2(correccion)} : {})});

  for (const elemento of ["Cimentación", "Placas", "Columnas", "Columnetas"]) {
    const con = filas[`${elemento}: concreto`] ?? [], ace = filas[`${elemento}: acero`] ?? [];
    if (!con.length || !ace.length) { if (con.length && !ace.length) add("alto", `${elemento}: acero`, elemento, "hay concreto y ninguna fila de acero", "acero sin comprar"); continue; }
    const grupos = new Map();
    for (const f of ace) { const k = clave(f.grupo); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(f); }
    const piezas = new Map();
    for (const f of con) { const k = clave(f.descripcion); piezas.set(k, (piezas.get(k) ?? 0) + (f.n ?? 1)); }
    const comunes = [...piezas.keys()].filter((k) => grupos.has(k));
    for (const [k, n] of piezas) {
      const g = grupos.get(k), nombre = con.find((f) => clave(f.descripcion) === k).descripcion;
      if (!g) {
        // Solo si la planilla nombra igual al menos otro elemento: con nombres distintos no se puede saber.
        if (comunes.length) add(elemento === "Columnetas" ? "medio" : "alto", `${elemento}: acero`, nombre, `${n} pieza(s) con concreto y no encuentro su acero`, "acero sin comprar");
        continue;
      }
      if (elemento === "Cimentación") {
        // El metrado propio pone una fila por zapata (se suman); en la planilla, la fila repetida es la malla superior.
        const filasDe = new Map();
        for (const f of g) filasDe.set(f.descripcion, f.propio ? (filasDe.get(f.descripcion) ?? 0) + (f.n ?? 1) : Math.max(filasDe.get(f.descripcion) ?? 0, f.n ?? 1));
        const cuentas = [...filasDe.values()], na = Math.max(...cuentas);
        // El doble en una zapata es su malla superior e inferior, no una errata.
        if (na !== n && na !== 2 * n && Number.isInteger(n) && cuentas.every((c) => c === na)) add("alto", "Cimentación: acero", nombre, `el concreto cuenta ${n} pieza(s) y el acero ${na}`, `${r2(Math.abs(suma(g) * (1 - n / na)))} kg de ${na > n ? "más" : "menos"}`, suma(g) * (n / na - 1));
        continue;
      }
      // Verticales: metros de elemento, no piezas (el concreto puede ir por tramo de piso y el acero de una vez). Las
      // barras dan al menos el alto del elemento más sus anclajes; de sobra, hasta los traslapes.
      const alto = con.filter((f) => clave(f.descripcion) === k).reduce((s, f) => s + (f.n ?? 1) * (f.alto ?? 0), 0), bloques = new Map();
      for (const f of g) if (!/estrib|gancho|grapa/i.test(f.descripcion) && f.largo > 0) bloques.set(f.bloque ?? 0, Math.max(bloques.get(f.bloque ?? 0) ?? 0, (f.n ?? 1) * f.largo));
      const barras = [...bloques.values()].reduce((s, x) => s + x, 0);
      if (!(alto > 0) || !(barras > 0) || g.some((f) => f.varillas > 60 && f.n === 1 && !/estrib/i.test(f.descripcion))) continue; // barras de todas las piezas en una fila
      if (barras < 0.7 * alto) add("alto", `${elemento}: acero`, nombre, `${r2(alto)} m de elemento en el concreto y ${r2(barras)} m en el acero`, `faltan unos ${r2(suma(g) * (alto / barras - 1))} kg`, suma(g) * (alto / barras - 1));
      else if (barras > 2 * alto) add("alto", `${elemento}: acero`, nombre, `${r2(alto)} m de elemento en el concreto y ${r2(barras)} m en el acero`, `sobran unos ${r2(suma(g) * (1 - alto / barras))} kg`);
    }
  }
  // Platea estructural con una sola malla: el especialista pide dos (superior e inferior) desde 0.20 m de espesor
  // (respuesta del 29/12/2026). Una malla a la separación usual llena el ancho una vez; dos, el doble.
  const platea = (filas["Cimentación: concreto"] ?? []).filter((f) => /platea|losa de ciment/i.test(f.descripcion) && f.alto >= 0.2 && f.largo > 0 && f.ancho > 0);
  if (platea.length === 1) {
    const [p] = platea, malla = (filas["Cimentación: acero"] ?? []).filter((f) => f.varillas > 0 && f.largo > 0);
    const ancho = (f) => (Math.abs(f.largo - p.largo) < Math.abs(f.largo - p.ancho) ? p.ancho : p.largo);
    if (malla.length >= 2 && malla.every((f) => ancho(f) / ((f.n ?? 1) * f.varillas) > 0.13 && ancho(f) / ((f.n ?? 1) * f.varillas) < 0.27)) add("alto", "Cimentación: acero", p.descripcion, `platea de ${p.alto} m con una sola malla`, `la otra malla pesa unos ${r2(suma(malla))} kg`, suma(malla));
  }
  // Falso piso mucho menor que la losa de un piso: falta parte de la planta.
  const piso = (filas["Falso piso"] ?? []).reduce((t, f) => t + Math.max(f.largo ?? 0, f.ancho ?? 0, f.alto ?? 0, f.parcial ?? 0), 0), losas = new Map();
  for (const f of filas["Losa aligerada: encofrado"] ?? []) losas.set(f.nivel, (losas.get(f.nivel) ?? 0) + (f.largo ?? f.ancho ?? f.parcial ?? 0) * (f.n ?? 1));
  const mayor = Math.max(0, ...losas.values());
  if (piso > 0 && losas.size > 1 && piso < 0.6 * mayor) add("alto", "Falso piso", "Área total", `${r2(piso)} m² de falso piso y ${r2(mayor)} m² de losa en un piso`, "parece faltar parte de la planta");

  for (const [categoria, fs] of Object.entries(filas)) for (const f of fs) {
    if (/Columnetas: (concreto|encofrado)/.test(categoria) && !f.area) {
      // Lado mayor que cualquier columneta (1.2 m) e igual al alto: se escribió el alto en el casillero del largo.
      if (/concreto/.test(categoria) && f.largo > 1.5 && Math.abs(f.largo - (f.alto ?? 0)) < 0.35) add("alto", categoria, f.descripcion, `largo ${f.largo} m en una columneta: es el alto repetido`, `con 0.25 m sobran ${r2(f.parcial * (1 - 0.25 / f.largo))} m³`, f.parcial * (0.25 / f.largo - 1));
      const h = /h\s*=\s*(\d+(?:[.,]\d+)?)/i.exec(f.descripcion)?.[1]?.replace(",", ".");
      if (h && f.alto > 0 && Math.abs(Number(h) - f.alto) > 0.05) add("medio", categoria, f.descripcion, `dice h=${h} y se midió con ${f.alto}`, `${r2(Math.abs(f.parcial * (1 - h / f.alto)))} ${f.unidad} de ${f.alto > h ? "más" : "menos"}`, f.parcial * (h / f.alto - 1));
    }
    if (/: acero$/.test(categoria) && f.varillas > 0) {
      const dice = /(?:^|[^\d/.])(\d{1,2})\s*[ØØ]\s*\d/.exec(f.descripcion)?.[1];
      const nombre = `${f.grupo && !f.descripcion.startsWith(f.grupo) ? `${f.grupo} · ` : ""}${f.descripcion.replace(/[|_]+/g, "").trim()}`;
      if (dice > 1 && Number(dice) !== f.varillas && !/estrib/i.test(f.descripcion)) add("medio", categoria, nombre, `el texto dice ${dice} varillas y se contaron ${f.varillas}`, `${r2(Math.abs(f.parcial * (1 - dice / f.varillas)))} kg de diferencia`);
      const barra = /[ØØ]\s*(\d(?:\/\d)?)\s*(?:"|'')/.exec(f.descripcion)?.[1], kgm = PESO[`${barra}"`];
      const debe = kgm && f.largo > 0 ? f.n * (f.largo + (f.gancho ?? 0)) * f.varillas * kgm : null;
      if (debe && f.gancho !== undefined && Math.abs(debe - f.parcial) > 0.1 * debe && Math.abs(debe - f.parcial) > 5) {
        // El peso por metro que se usó, ¿es el de otra barra?
        const usado = kgm * (f.parcial / debe), otra = Object.entries(PESO).find(([b, p]) => b !== `${barra}"` && Math.abs(p - usado) < 0.03 * p)?.[0];
        if (otra) add("medio", categoria, nombre, `barra de Ø${barra}" pesada como Ø${otra}`, `${r2(Math.abs(debe - f.parcial))} kg de ${f.parcial > debe ? "más" : "menos"}`);
        else add(f.parcial < 0.5 * debe ? "alto" : "medio", categoria, nombre, `el parcial ${r2(f.parcial)} kg no sale de sus medidas (${r2(debe)} kg)`, `${r2(Math.abs(debe - f.parcial))} kg de ${f.parcial > debe ? "más" : "menos"}`, debe - f.parcial);
      }
    }
    if (/concreto$/.test(categoria) && f.n > 0 && f.largo > 0 && f.ancho > 0 && f.alto > 0 && !f.area) {
      const debe = f.n * f.largo * f.ancho * f.alto;
      if (Math.abs(debe - f.parcial) > Math.max(0.05 * debe, 0.05)) add("medio", categoria, f.descripcion, `el parcial ${r2(f.parcial)} m³ no sale de sus medidas (${r2(debe)} m³)`, `${r2(Math.abs(debe - f.parcial))} m³ de ${f.parcial > debe ? "más" : "menos"}`, debe - f.parcial);
    }
  }
  return avisos.sort((a, b) => (a.nivel === "alto" ? 0 : 1) - (b.nivel === "alto" ? 0 : 1));
}

/** Texto corto para el chat o el informe. */
export function textoAuditoria(avisos, max = 8) {
  if (!avisos.length) return "Metrado auditado: concreto, acero y medidas coinciden entre sí.";
  return [`Metrado: ${avisos.length} punto(s) que no cuadran, revísalos antes de comprar.`,
    ...avisos.slice(0, max).map((a) => `• ${a.categoria} · ${a.fila}: ${a.problema}${a.efecto ? ` (${a.efecto})` : ""}.`), ...(avisos.length > max ? [`… y ${avisos.length - max} más.`] : [])].join("\n");
}
