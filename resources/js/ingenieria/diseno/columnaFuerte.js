// Columna fuerte – viga débil (E.060 21.6.2): en cada nudo de pórtico y en cada dirección donde llegan vigas,
// ΣMnc ≥ 1.2 ΣMnv, con el sismo hacia los dos lados. Las vigas entran con el acero que se dibuja en esa cara (corridas y
// bastones) y, arriba, con el acero de la losa dentro del ancho efectivo (8.10); las columnas, con su sección y sus
// varillas reales y la carga axial que da la menor resistencia. La norma lo exige a columnas con Pu > 0.1 f'c Ag
// (21.6.2.1). No cambia ninguna sección: dice qué no cumple y propone.
// Sin el análisis, la axial sale de las cargas de gravedad que bajan por las vigas (CM y CV de su diseño): es un
// supuesto, le falta la axial del sismo. Con las reacciones del análisis se usa la suya.

import {conArea, momentoNominalColumna, seccionDeColumna} from "./interaccionColumna.js";
import {momentoNominal, peralteEfectivo} from "./viga.js";

const r2 = (v) => Math.round(v * 100) / 100;
export const RAZON_MINIMA = 1.2; // E.060 ec. 21-1
const CUANTIA_LOSA = 0.0018;     // acero mínimo por temperatura (9.7.2), paralelo a la viga
const escalar = (pts, c, u, k) => pts.map((p) => { const s = (p.x - c.x) * u.x + (p.y - c.y) * u.y; return {...p, x: p.x + u.x * s * (k - 1), y: p.y + u.y * s * (k - 1)}; });

// Acero de la losa que ayuda a la viga en tracción arriba: ala de 8 hf a cada lado, sin pasar de L/4 en total (8.10.2).
function aceroDeLosa(v, losa) {
  if (!losa) return 0;
  const hf = losa.maciza ? losa.espesor : losa.losita;
  return hf > 0 ? CUANTIA_LOSA * hf * Math.max(0, Math.min(16 * hf, v.largo / 4 - v.b)) * 1e4 : 0;
}

/**
 * Vigas que llegan a cada nudo con sus momentos nominales: (columna, nivel) → [{v, u, neg, pos}], u hacia la viga.
 */
export function vigasPorNudo({columnas = [], niveles = [], fcVigas = 210, fy = 4200, recubrimientoVigas = undefined}) {
  // Los dos apoyos de una viga: por su eje y, si el nombre se repite (dos bloques), los que quedan a su luz.
  const apoyos = new Map();
  for (const n of niveles) for (const v of n.vigas ?? []) {
    if (apoyos.has(v) || !v.entre || !v.armado?.corridas) continue;
    const pares = columnas.filter((c) => c.eje === v.entre[0]).flatMap((a) => columnas.filter((c) => c.eje === v.entre[1] && c !== a).map((b) => ({a, b, d: Math.hypot(b.x - a.x, b.y - a.y)}))).sort((p, q) => Math.abs(p.d - v.largo) - Math.abs(q.d - v.largo));
    if (pares.length) apoyos.set(v, pares[0]);
  }
  return (c, n) => (niveles[n]?.vigas ?? []).filter((v) => apoyos.get(v)?.a === c || apoyos.get(v)?.b === c).map((v) => {
    const {a, b} = apoyos.get(v), izq = a === c, o = izq ? b : a, L = Math.hypot(o.x - c.x, o.y - c.y), lado = izq ? "izq" : "der";
    const d = peralteEfectivo(v.h, 1, recubrimientoVigas), mat = {fc: fcVigas, fy};
    return {v, u: {x: (o.x - c.x) / L, y: (o.y - c.y) / L}, neg: momentoNominal(v.armado.sup[lado].As + aceroDeLosa(v, niveles[n].losa), v.b, d, mat), pos: momentoNominal(v.armado.inf[lado].As, v.b, d, mat)};
  });
}

/**
 * columnas: [{tipo, eje, x, y, area, contorno, forma, reaccion?}]; niveles: [{vigas, losa: {maciza, espesor, losita}}] de abajo a arriba;
 * varillasDe(c) → {varillas: [{x, y}], porBarra}; altos: altura de cada piso.
 */
export function revisarNudos({columnas = [], niveles = [], varillasDe, altos = [], fcColumnas = 210, fcVigas = 210, fy = 4200, recubrimientoVigas = undefined}) {
  const cols = columnas.filter((c) => c.eje && c.contorno?.length > 2 && c.clase !== "placa");
  if (!cols.length || !niveles.some((n) => n.vigas?.length)) return null;
  const enNudo = vigasPorNudo({columnas, niveles, fcVigas, fy, recubrimientoVigas}), llegan = (c, n) => enNudo(c, n).map((e) => e.v);
  const secciones = new Map(), seccionDe = (c) => {
    if (!secciones.has(c)) { const {varillas, porBarra} = varillasDe(c); secciones.set(c, {barras: conArea(varillas, porBarra), porBarra}); }
    return secciones.get(c);
  };
  const nudos = [];
  for (const c of cols) {
    const propio = niveles.map((n, i) => ({cm: llegan(c, i).reduce((s, v) => s + ((v.calculo?.wcm ?? 0) * v.largo) / 2, 0) + c.area * 2.4 * (altos[i] ?? 3), cv: llegan(c, i).reduce((s, v) => s + ((v.calculo?.wcv ?? 0) * v.largo) / 2, 0)}));
    const baja = (n) => propio.slice(n).reduce((s, p) => ({cm: s.cm + p.cm, cv: s.cv + p.cv}), {cm: 0, cv: 0}), total = baja(0), r = c.reaccion;
    const axial = (n) => {
      const p = baja(n), k = total.cm > 0 ? p.cm / total.cm : 0, kv = total.cv > 0 ? p.cv / total.cv : k;
      const cm = r ? r.pd * k : p.cm, cv = r ? r.pl * kv : p.cv, cs = r ? Math.abs(r.ps || 0) * k : 0;
      return {combos: [1.4 * cm + 1.7 * cv, 1.25 * (cm + cv) + cs, 1.25 * (cm + cv) - cs, 0.9 * cm + cs, 0.9 * cm - cs]};
    };
    const {barras} = seccionDe(c), S = seccionDeColumna(c.contorno, barras, {fc: fcColumnas, fy});
    niveles.forEach((nivel, n) => {
      const ends = enNudo(c, n);
      const dirs = [];
      for (const e of ends) { const g = dirs.find((q) => Math.abs(q.u.x * e.u.x + q.u.y * e.u.y) > 0.94); if (g) g.ends.push(e); else dirs.push({u: e.u, ends: [e]}); }
      const abajo = axial(n), arriba = n < niveles.length - 1 && llegan(c, n + 1).length ? axial(n + 1) : null;
      const Pu = Math.max(...abajo.combos), limite = 0.1 * fcColumnas * c.area * 10, exige = Pu > limite;
      for (const {u, ends: es} of dirs) {
        const menos = {x: -u.x, y: -u.y};
        const evaluar = (Sx) => {
          const Mc = (ax, w) => Math.min(...ax.combos.map((P) => momentoNominalColumna(Sx, P, w)));
          // Sismo hacia +u: la viga de ese lado se tracciona abajo y la del otro arriba; la columna de abajo se comprime
          // en −u en su cabeza y la de arriba en +u en su pie.
          return [[u, menos], [menos, u]].map(([w, z]) => ({
            Mnv: es.reduce((s, e) => s + (e.u.x * w.x + e.u.y * w.y > 0 ? e.pos : e.neg), 0),
            Mnc: Mc(abajo, z) + (arriba ? Mc(arriba, w) : 0),
          })).reduce((m, x) => (x.Mnc * m.Mnv < m.Mnc * x.Mnv ? x : m));
        };
        const q = evaluar(S), razon = q.Mnv > 0 ? q.Mnc / q.Mnv : Infinity;
        nudos.push({tipo: c.tipo, eje: c.eje, nivel: n + 1, direccion: es[0].v.eje, vigas: es.map((e) => `${e.v.b.toFixed(2)}x${e.v.h.toFixed(2)}`), Mnc: r2(q.Mnc), Mnv: r2(q.Mnv), razon: r2(razon), Pu: r2(Pu), limite: r2(limite), exige, cumple: !exige || razon >= RAZON_MINIMA - 0.005, _: {c, u, evaluar, barras}});
      }
    });
  }
  // Con Pu ≤ 0.1 f'c Ag la norma no lo exige, pero la rótula se formaría en la columna: no bloquea, se dice.
  const malos = nudos.filter((x) => !x.cumple), debiles = nudos.filter((x) => !x.exige && x.razon < RAZON_MINIMA - 0.005);
  const proponerPara = (lista) => [...new Set(lista.map((x) => x.tipo))].map((tipo) => proponer(tipo, lista.filter((x) => x.tipo === tipo), seccionDe, {fc: fcColumnas, fy}));
  const propuestas = proponerPara(malos), sugerencias = proponerPara(debiles);
  const limpio = ({_, ...x}) => x;
  return {norma: "E.060 21.6.2", total: nudos.length, exigidos: nudos.filter((x) => x.exige).length, malos: malos.map(limpio), debiles: debiles.length, nudos: nudos.map(limpio), propuestas, sugerencias,
    axial: cols.every((c) => c.reaccion) ? "análisis" : "gravedad"};
}

// Lo menor que haría cumplir todos los nudos del tipo: más acero (hasta 4 %: sobre eso la unión no se arma, 21.6.3.1),
// o más sección en la dirección que falta (solo rectangulares) con la misma cuantía.
function proponer(tipo, malos, seccionDe, op) {
  const c = malos[0]._.c, {barras, porBarra} = seccionDe(c), As = barras.reduce((s, b) => s + b.As, 0), ro = As / (c.area * 1e4), n = barras.length;
  const pasa = (hacer) => malos.every((m) => { const q = m._.evaluar(hacer(m)); return q.Mnc >= RAZON_MINIMA * q.Mnv; });
  let acero = null;
  for (let k = n + 2; (ro * k) / n <= 0.04 + 1e-9; k += 2) if (pasa((m) => seccionDeColumna(m._.c.contorno, m._.barras.map((b) => ({...b, As: (b.As * k) / n})), op))) { acero = {As: r2((As * k) / n), cuantia: r2((ro * k * 100) / n), equivale: porBarra.length === 1 ? `${k}Ø${porBarra[0].barra}` : null}; break; }
  let seccion = null;
  if (/rect/i.test(c.forma ?? "")) {
    const p = c.contorno, u = {x: p[1].x - p[0].x, y: p[1].y - p[0].y}, a = Math.hypot(u.x, u.y), v = {x: p[2].x - p[1].x, y: p[2].y - p[1].y}, b = Math.hypot(v.x, v.y);
    const ua = {x: u.x / a, y: u.y / a}, vb = {x: v.x / b, y: v.y / b}, o = {x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length};
    const probar = [];
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) if (i + j) probar.push([a + i * 0.05, b + j * 0.05]);
    probar.sort((x, y) => x[0] * x[1] - y[0] * y[1] || Math.abs(x[0] - x[1]) - Math.abs(y[0] - y[1]));
    const caja = ([na, nb]) => (m) => { const cc = m._.c === c ? o : {x: m._.c.x, y: m._.c.y}, k = (na * nb) / (a * b), g = (pts) => escalar(escalar(pts, cc, ua, na / a), cc, vb, nb / b); return seccionDeColumna(g(m._.c.contorno), g(m._.barras).map((q) => ({...q, As: q.As * k})), op); };
    const hallada = probar.find((x) => pasa(caja(x)));
    if (hallada) seccion = {b: r2(Math.min(...hallada)), h: r2(Math.max(...hallada)), cuantia: r2(ro * 100)};
  }
  const peor = malos.reduce((m, x) => (x.razon < m.razon ? x : m));
  const opciones = [seccion ? `sección ${seccion.b.toFixed(2)}x${seccion.h.toFixed(2)} m con la misma cuantía` : null, acero ? `acero ${acero.equivale ?? `${acero.As} cm²`} (${acero.cuantia} %)` : null].filter(Boolean);
  return {tipo, nudos: malos.length, peor: {eje: peor.eje, nivel: peor.nivel, direccion: peor.direccion, razon: peor.razon}, seccion, acero,
    texto: opciones.length ? opciones.join(" o ") : "agranda la columna o baja el peralte de las vigas"};
}

/** Lo que se le dice al ingeniero; null si no hay nada que avisar. */
export function avisoNudos(r) {
  if (!r?.malos?.length) {
    return r?.debiles ? `Columna fuerte – viga débil: en ${r.debiles} de ${r.total} nudos la columna resiste menos de 1.2 veces lo que las vigas: ${r.sugerencias.map((p) => `${p.tipo} (peor ${p.peor.razon.toFixed(2)} en ${p.peor.eje}) → ${p.texto}`).join("; ")}. La norma no lo exige ahí porque la columna lleva poca carga (Pu ≤ 0.1 f'c Ag, E.060 21.6.2.1)${r.axial === "gravedad" ? "; esa carga es solo la de gravedad: con la del sismo puede pasar a exigirse" : ""}, pero en un sismo fallaría antes la columna: te lo recomiendo. No cambié ninguna sección.` : null;
  }
  return `Columna fuerte – viga débil (E.060 21.6.2) que NO cumple en ${r.malos.length} de ${r.exigidos} nudos: ${r.propuestas.map((p) => `${p.tipo} (peor en ${p.peor.eje}, piso ${p.peor.nivel}: ΣMnc = ${p.peor.razon.toFixed(2)} ΣMnv, pide 1.20) → ${p.texto}`).join("; ")}. La norma también admite confinar la columna en toda su altura (21.6.2.3). No cambié ninguna sección: decide tú.${r.axial === "gravedad" ? " La carga axial es la de gravedad: con el análisis se afina." : ""}`;
}

/** Renglón de «SUPUESTOS POR CONFIRMAR» de la lámina: los nudos bajo 1.2 que hoy no se exigen solo por la carga de gravedad. */
export const supuestoDeNudos = (r) => (r?.debiles && r.axial === "gravedad" ? [`Columna fuerte – viga débil: ${r.debiles} de ${r.total} nudos bajo 1.2 (${r.sugerencias.map((p) => `${p.tipo} ${p.peor.razon.toFixed(2)}`).join(", ")}). No se exige solo por la carga de gravedad (E.060 21.6.2.1): CON EL SISMO PUEDE EXIGIRSE.`] : []);
