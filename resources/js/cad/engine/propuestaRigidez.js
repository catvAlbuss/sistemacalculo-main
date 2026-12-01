// engine/propuestaRigidez.js — cuando el modelo del agente no cumple la deriva: qué alargar para que cumpla,
// probándolo con el análisis real. Puro: arma las variantes del .e2k y decide cuál probar; quien analiza
// es el mixin (agenteCad.js). La propuesta la acepta el ingeniero en NovaCad; aquí no se cambia nada.
//
// Variante: {ex, ey, vigas, columnas} en metros. ex/ey: cuánto se alargan las placas en X y en Y (cada una
// hasta su holgura: no tapa puertas ni ventanas); vigas: más peralte; columnas: más lado.
// placas: [{linea: "C3", maxX, maxY}] — la línea del .e2k y lo que puede crecer (NovaCad, holguraPlacas.js).

const r2 = (v) => Math.round(v * 100) / 100;
export const VARIANTE_CERO = {ex: 0, ey: 0, vigas: 0, columnas: 0};

// El .e2k con la variante. Cada placa que crece lleva su propia sección; el peralte D va sobre X de la
// planta con ANG 0 o 180 y sobre Y con 90 o 270.
export function varianteE2k(texto, placas, v) {
  const lineas = String(texto).split(/\r?\n/), seccion = new Map(), concreto = new Map(), nuevas = [];
  const FS = /^(\s*FRAMESECTION\s+")([^"]+)(".*?SHAPE\s+"([^"]+)".*?\sD\s+)([\d.]+)(\s+B\s+)([\d.]+)(.*)$/;
  for (const l of lineas) {
    const m = FS.exec(l);
    if (m) seccion.set(m[2], m);
    const c = /^\s*CONCRETESECTION\s+"([^"]+)"/.exec(l);
    if (c) concreto.set(c[1], l);
  }
  const con = (m, nombre, D, B) => `${m[1]}${nombre}${m[3]}${r2(D)}${m[6]}${r2(B)}${m[8]}`;
  const crece = new Map(placas.map((p) => [p.linea, {dx: Math.min(v.ex || 0, p.maxX), dy: Math.min(v.ey || 0, p.maxY)}]));
  const deColumna = new Set();
  const asignadas = lineas.map((l) => {
    const m = /^(\s*LINEASSIGN\s+"([^"]+)"\s+"[^"]+"\s+SECTION\s+")([^"]+)("(?:\s+ANG\s+([\d.]+))?.*)$/.exec(l);
    if (!m || !/^C\d/.test(m[2])) return l;
    deColumna.add(m[3]);
    const d = crece.get(m[2]), s = seccion.get(m[3]);
    if (!d || !s || (d.dx < 1e-6 && d.dy < 1e-6)) return l;
    const deLado = Math.round((Number(m[5]) || 0) / 90) % 2 !== 0, nombre = `${m[3]}__${m[2]}`;
    if (!nuevas.some((q) => q.nombre === nombre)) nuevas.push({nombre, base: m[3], fs: con(s, nombre, Number(s[5]) + (deLado ? d.dy : d.dx), Number(s[7]) + (deLado ? d.dx : d.dy))});
    return `${m[1]}${nombre}${m[4]}`;
  });
  const salida = [];
  for (const l of asignadas) {
    const m = FS.exec(l);
    if (m) {
      const [D, B] = [Number(m[5]), Number(m[7])], rect = /rectangular/i.test(m[4]);
      const viga = rect && /^V-/.test(m[2]), columna = rect && deColumna.has(m[2]) && Math.max(D, B) < 4 * Math.min(D, B) - 1e-6;
      salida.push(viga && v.vigas ? con(m, m[2], D + v.vigas, B) : columna && v.columnas ? con(m, m[2], D + v.columnas, B + v.columnas) : l);
      for (const n of nuevas.filter((q) => q.base === m[2])) salida.push(n.fs);
      continue;
    }
    salida.push(l);
    const c = /^\s*CONCRETESECTION\s+"([^"]+)"/.exec(l);
    if (c) for (const n of nuevas.filter((q) => q.base === c[1])) salida.push(l.replace(`"${c[1]}"`, `"${n.nombre}"`));
  }
  return salida.join("\r\n");
}

// La menor variante que cumple la deriva en las dos direcciones. evaluar(v) → {x, y, limite} (deriva
// inelástica máxima). Primero alarga las placas (lo que más rinde), después peralta vigas y al final agranda
// columnas; con lo que cumple, recorta cada medida hasta el mínimo, de `paso` en `paso`.
// Devuelve {cumple, variante, resultado, base, historial, llamadas}; null si la base ya cumple.
export async function buscarRigidez({evaluar, base, placas = [], vigasMax = 0.2, columnasMax = 0.2, paso = 0.1}) {
  const historial = [], vistos = new Map();
  const clave = (v) => [v.ex, v.ey, v.vigas, v.columnas].map(r2).join("|");
  const probar = async (v) => {
    if (!vistos.has(clave(v))) { const r = await evaluar(v); vistos.set(clave(v), r); historial.push({...v, x: r.x, y: r.y}); }
    return vistos.get(clave(v));
  };
  const ok = (r) => r.x <= r.limite + 1e-9 && r.y <= r.limite + 1e-9;
  const exceso = (r) => Math.max(r.x, r.y) / r.limite;
  // Menor múltiplo de `paso` entre no (no cumple) y si (cumple) con el que cumple.
  const bisecar = async (no, si, cumple) => {
    while (si - no > paso + 1e-9) {
      const medio = r2(Math.round((no + si) / 2 / paso) * paso), q = medio <= no + 1e-9 || medio >= si - 1e-9 ? r2(no + paso) : medio;
      if (await cumple(q)) si = q; else no = q;
    }
  };
  if (ok(base)) return null;
  let v = {...VARIANTE_CERO}, mejor = base;
  const etapas = [
    [["ex", Math.max(0, ...placas.map((p) => p.maxX))], ["ey", Math.max(0, ...placas.map((p) => p.maxY))]],
    [["vigas", vigasMax]], [["columnas", columnasMax]],
  ].map((e) => e.filter(([, max]) => max > 1e-6)).filter((e) => e.length);
  const usadas = []; // medidas que quedaron puestas, de la más a la menos reciente
  for (const etapa of etapas) {
    const conTodo = {...v, ...Object.fromEntries(etapa)}, r = await probar(conTodo);
    if (!ok(r)) { if (exceso(r) < exceso(mejor) - 0.005) { v = conTodo; mejor = r; usadas.unshift(...etapa); } continue; }
    // Cumple: cada medida, también las de etapas anteriores, baja a lo mínimo con las demás como están.
    v = conTodo; mejor = r;
    // Las dos direcciones a la vez: alargar un poco en ambas es menos obra que llevar una al tope.
    const tope = Math.max(...etapa.map(([, max]) => max)), comun = async (q) => { const prueba = {...v, ...Object.fromEntries(etapa.map(([k, max]) => [k, Math.min(q, max)]))}, rp = await probar(prueba); if (ok(rp)) { v = prueba; mejor = rp; } return ok(rp); };
    if (etapa.length > 1) await bisecar(0, tope, comun);
    for (const k of [...etapa, ...usadas].map((e) => e[0])) {
      const sirve = async (q) => { const prueba = {...v, [k]: q}, rp = await probar(prueba); if (ok(rp)) { v = prueba; mejor = rp; } return ok(rp); };
      if (await sirve(0)) continue; // esta medida no hacía falta
      await bisecar(0, v[k], sirve);
    }
    return {cumple: true, variante: v, resultado: mejor, base, historial, llamadas: historial.length};
  }
  return {cumple: false, variante: v, resultado: mejor, base, historial, llamadas: historial.length};
}

export function textoVariante(v) {
  const p = [v.ex > 0 && `placas hasta ${v.ex.toFixed(2)} m más en X`, v.ey > 0 && `placas hasta ${v.ey.toFixed(2)} m más en Y`, v.vigas > 0 && `vigas ${Math.round(v.vigas * 100)} cm más peraltadas`, v.columnas > 0 && `columnas ${Math.round(v.columnas * 100)} cm más grandes`].filter(Boolean);
  return p.join(", ") || "sin cambios";
}
