// Diseño de zapatas por resistencia (E.060, DS 010-2009-VIVIENDA), para el plano y el metrado:
//   cargas 9.2.1 y 9.2.3 · φ 9.3.2 (flexión 0.90, cortante 0.85) · momento en la cara de la columna
//   15.4.2 · acero mínimo 9.7.2 y 10.5.4 (0.0018 b·h) · cortante en una dirección 11.3.1.1 a «d» de la
//   cara · punzonamiento 11.12.2.1 a d/2 · peralte mínimo sobre el refuerzo 15.7 (300 mm).
// Presión uniforme (la viga de cimentación toma el momento por excentricidad): es diseño por gravedad
// más el sismo que traigan las reacciones; con momentos en la base se verifica en Calcular zapatas.
// Unidades: t, m; f'c y fy en kg/cm².

import {CRITERIOS} from "../criterios/criteriosEstructurales.js";
import {cuantiaMinimaLosa} from "../criterios/materiales.js";

export const FI_FLEXION = 0.9, FI_CORTE = 0.85;
export const VARILLAS = [
  {d: '3/8"', db: 0.00952, area: 0.71}, {d: '1/2"', db: 0.0127, area: 1.29},
  {d: '5/8"', db: 0.01588, area: 1.99}, {d: '3/4"', db: 0.01905, area: 2.84}, {d: '1"', db: 0.0254, area: 5.1},
];
const raizMPa = (fc) => Math.sqrt(fc * 0.0980665);       // √f'c en MPa
const T_M2 = 101.97162;                                  // 1 MPa en t/m²

// As (cm²) que resiste Mu (t·m) en una sección rectangular b×d (m); null si la sección no alcanza.
export function aceroFlexion(Mu, b, d, {fc = 210, fy = 4200} = {}) {
  if (!(Mu > 0)) return 0;
  const M = (Mu * 1e5) / FI_FLEXION, B = b * 100, D = d * 100;
  // M = As·fy·(d − As·fy / (1.7 f'c b))
  const k = fy / (1.7 * fc * B), disc = D * D - (4 * k * M) / fy;
  return disc > 0 ? (D - Math.sqrt(disc)) / (2 * k) : null;
}

// Varillas para un área por metro (cm²/m): la de menor diámetro desde `minima` con separación
// constructiva ≥ 0.10 m; separación en múltiplos de 5 cm, ≤ 3h y ≤ 0.40 m (E.060 10.5.4).
export function armadoPorMetro(asPorMetro, h, {minima = '1/2"', preferidas = ['1/2"', '5/8"', '3/4"', '1"'], sepMin = 0.1, sepMax = 0.25} = {}) {
  const tope = Math.min(sepMax, 3 * h, 0.4);
  for (const nombre of preferidas.slice(Math.max(0, preferidas.indexOf(minima)))) {
    const v = VARILLAS.find((x) => x.d === nombre);
    const sep = Math.min(tope, Math.floor(v.area / asPorMetro / 0.05 + 1e-9) * 0.05);
    if (sep >= sepMin - 1e-9) return {barra: nombre, sep: Math.round(sep * 100) / 100, as: Math.round((v.area / sep) * 100) / 100};
  }
  return null;
}

// z: {B, L, x0, y0, x1, y1, pd, pl, ps}; cajas: las de las columnas que apoya ({x0, y0, x1, y1}); dos o
// más en una combinada. B es la dimensión en x; L, en y.
// barra: la que pidió el ingeniero (ej. '5/8"'); si a 0.10 m no da el área, se usa la siguiente y se avisa.
// f'c, fy y recubrimiento: los del proyecto (criterios/materiales.js), por defecto los del despacho.
export function disenarZapata(z, cajas, {h, fc = CRITERIOS.concreto.cimentacion, fy = CRITERIOS.acero.fy, recubrimiento = CRITERIOS.cimentacion.recubrimiento, barra = null} = {}) {
  const {B, L} = z, pd = z.pd ?? 0, pl = z.pl ?? 0, ps = z.ps ?? 0;
  const Pu = Math.max(1.4 * pd + 1.7 * pl, 1.25 * (pd + pl) + ps);
  const qu = Pu / (B * L);
  // Al eje entre las dos capas (Ø5/8"; con una barra pedida mayor, la suya: del lado seguro).
  const d = h - recubrimiento - Math.max(0.016, VARILLAS.find((v) => v.d === barra)?.db ?? 0);
  const avisos = [];
  let otraBarra = false;
  if (d < 0.3 - 1e-9) avisos.push(`el peralte sobre el refuerzo es ${d.toFixed(2)} m (mínimo 0.30 m, E.060 15.7)`);
  // Voladizo mayor a los lados y tramo entre columnas (combinada), por dirección.
  const direccion = (eje) => {
    const orden = cajas.map((c) => [c[`${eje}0`], c[`${eje}1`]]).sort((p, q) => p[0] - q[0]);
    let libre = 0;
    for (let i = 1; i < orden.length; i++) libre = Math.max(libre, orden[i][0] - orden[i - 1][1]);
    return {volado: Math.max(0, orden[0][0] - z[`${eje}0`], z[`${eje}1`] - Math.max(...orden.map((c) => c[1]))), libre};
  };
  const asMin = cuantiaMinimaLosa(fy) * 100 * h * 100; // cm²/m: 0.0018 con fy ≥ 4200 (0.0020 con fy menor, E.060 9.7.2)
  const lado = (eje) => {
    const {volado, libre} = direccion(eje), combinada = libre > 0.2;
    const mu = (qu * volado ** 2) / 2, muSup = combinada ? (qu * libre ** 2) / 10 : 0;
    const req = aceroFlexion(mu, 1, d, {fc, fy}), reqSup = aceroFlexion(muSup, 1, d, {fc, fy});
    const armar = (as) => {
      const pedida = barra && VARILLAS.some((v) => v.d === barra) ? armadoPorMetro(as, h, {minima: barra, preferidas: [barra]}) : null;
      if (barra && !pedida) otraBarra = true;
      return pedida ?? armadoPorMetro(as, h, {minima: '5/8"'});
    };
    const inferior = req === null ? null : armar(Math.max(req, asMin));
    const superior = !combinada || reqSup === null ? null : armar(Math.max(reqSup, asMin));
    if (!inferior || (combinada && !superior)) avisos.push(`el acero en ${eje} no entra con separación de 0.10 m: aumenta el peralte`);
    const vu = qu * Math.max(0, Math.max(volado, libre / 2) - d);
    return {volado, libre, mu, req, inferior, superior, corte: vu / (FI_CORTE * 0.17 * raizMPa(fc) * T_M2 * Math.max(d, 0.01))};
  };
  const x = lado("x"), y = lado("y");
  // Malla superior completa: las varillas del momento entre columnas necesitan las transversales que las amarran.
  // Van con el acero mínimo de la zapata (E.060 9.7.2), como las dos mallas de las combinadas de VINCHOS 12 y 13.
  if (Boolean(x.superior) !== Boolean(y.superior)) (x.superior ? y : x).superior = armadoPorMetro(asMin, h, {minima: '5/8"'});
  // Punzonamiento de cada columna, con los lados de la sección crítica que quedan dentro de la zapata.
  let punzonamiento = 0;
  for (const c of cajas) {
    const real = c.contorno?.length > 2 ? seccionCritica(c.contorno, d / 2, z) : null;
    const c1 = c.x1 - c.x0, c2 = c.y1 - c.y0, m = d / 2;
    const dentro = [c.x0 - m > z.x0, c.x1 + m < z.x1, c.y0 - m > z.y0, c.y1 + m < z.y1];
    const lados = dentro.filter(Boolean).length;
    if (!lados) continue; // la columna ocupa toda la zapata: no hay superficie de falla
    const X0 = dentro[0] ? c.x0 - m : z.x0, X1 = dentro[1] ? c.x1 + m : z.x1, Y0 = dentro[2] ? c.y0 - m : z.y0, Y1 = dentro[3] ? c.y1 + m : z.y1;
    const bo = real?.bo ?? (dentro[0] + dentro[1]) * (Y1 - Y0) + (dentro[2] + dentro[3]) * (X1 - X0);
    const vu = Math.max(0, Pu / cajas.length - qu * (real?.area ?? (X1 - X0) * (Y1 - Y0)));
    const beta = Math.max(c1, c2) / Math.max(0.05, Math.min(c1, c2)), alfa = lados >= 4 ? 40 : lados === 3 ? 30 : 20;
    const k = Math.min(0.17 * (1 + 2 / beta), 0.083 * ((alfa * d) / bo + 2), 0.33);
    punzonamiento = Math.max(punzonamiento, vu / (FI_CORTE * k * raizMPa(fc) * T_M2 * bo * Math.max(d, 0.01)));
  }
  const corte = Math.max(x.corte, y.corte);
  if (corte > 1) avisos.push(`el cortante llega al ${Math.round(100 * corte)} % de la resistencia (E.060 11.3.1.1)`);
  if (punzonamiento > 1) avisos.push(`el punzonamiento llega al ${Math.round(100 * punzonamiento)} % de la resistencia (E.060 11.12.2.1)`);
  return {Pu, qu, h, d, asMin, x, y, corte, punzonamiento, avisos, cumple: !avisos.length, otraBarra};
}

const r3 = (v) => Math.round(v * 1000) / 1000;
export const cajaColumna = (c) => {
  const pts = c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}];
  return {x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y))};
};

// Sección crítica de punzonamiento de una columna que no es rectangular (L, T, trapecio): el menor perímetro que no se
// acerca a menos de d/2 de la columna (E.060 11.12.1.2), o sea su envolvente convexa corrida d/2 con las esquinas en
// arco (los cuatro lados rectos solo se permiten en rectangulares), y solo lo que queda dentro de la zapata. {bo, area} en m y m².
export function seccionCritica(contorno, m, z = null) {
  const o = contorno[0], P = contorno.map((p) => ({x: p.x - o.x, y: p.y - o.y})).sort((a, b) => a.x - b.x || a.y - b.y);
  const cruz = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), media = (ps) => { const r = []; for (const p of ps) { while (r.length > 1 && cruz(r.at(-2), r.at(-1), p) <= 1e-9) r.pop(); r.push(p); } return r.slice(0, -1); };
  const E = [...media(P), ...media([...P].reverse())]; // antihoraria
  if (E.length < 3) return null;
  const lados = E.map((a, i) => { const b = E[(i + 1) % E.length], L = Math.hypot(b.x - a.x, b.y - a.y), u = {x: (b.x - a.x) / L, y: (b.y - a.y) / L}; return {u}; });
  let Q = E.flatMap((v, i) => {
    const de = lados[(i + lados.length - 1) % lados.length], a0 = Math.atan2(-de.u.x, de.u.y), giro = Math.atan2(de.u.x * lados[i].u.y - de.u.y * lados[i].u.x, de.u.x * lados[i].u.x + de.u.y * lados[i].u.y);
    return Array.from({length: 7}, (_, j) => ({x: v.x + m * Math.cos(a0 + (giro * j) / 6), y: v.y + m * Math.sin(a0 + (giro * j) / 6)}));
  });
  const caja = z && {x0: z.x0 - o.x, x1: z.x1 - o.x, y0: z.y0 - o.y, y1: z.y1 - o.y};
  if (caja) for (const [k, v, s] of [["x", caja.x0, 1], ["x", caja.x1, -1], ["y", caja.y0, 1], ["y", caja.y1, -1]]) {
    const R = [], f = (p) => s * (p[k] - v);
    Q.forEach((p, i) => { const q = Q[(i + 1) % Q.length], a = f(p), b = f(q); if (a >= 0) R.push(p); if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); R.push({x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t}); } });
    Q = R;
  }
  if (Q.length < 3) return null;
  const enBorde = (p, q) => caja && [["x", caja.x0], ["x", caja.x1], ["y", caja.y0], ["y", caja.y1]].some(([k, v]) => Math.abs(p[k] - v) < 1e-6 && Math.abs(q[k] - v) < 1e-6);
  return {bo: Q.reduce((s, p, i) => { const q = Q[(i + 1) % Q.length]; return s + (enBorde(p, q) ? 0 : Math.hypot(q.x - p.x, q.y - p.y)); }, 0), area: Math.abs(Q.reduce((s, p, i) => { const q = Q[(i + 1) % Q.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2};
}

// Caja para calcular (punzonamiento y volados): la de una columna girada es la de sus lados reales. Con la caja que la
// envuelve el perímetro crítico salía mayor que el real, del lado inseguro.
export const cajaDeCalculo = (c) => (c.lados ? {x0: c.x - c.lados.b / 2, y0: c.y - c.lados.h / 2, x1: c.x + c.lados.b / 2, y1: c.y + c.lados.h / 2}
  : {...cajaColumna(c), ...(c.contorno?.length > 3 && c.area > 0 && c.area < 0.98 * c.b * c.h ? {contorno: c.contorno} : {})});

// Lleva cada zapata aislada a uno de los pocos tamaños del despacho (criterios: zapatasUniformes), siempre
// hacia arriba y centrada en su columna. Devuelve cuántas crecieron.
export function uniformizarZapatas(zapatas, columnas, {pisos = 1, criterio}) {
  const {minimo, minimoUnPiso, paso, alargada} = criterio, sube = (v, base, p) => r3(base + Math.max(0, Math.ceil((v - base) / p - 1e-6)) * p);
  let n = 0;
  zapatas.forEach((z, i) => {
    const q = cajaColumna(columnas[i]), cx = q.x1 - q.x0, cy = q.y1 - q.y0, area = z.B * z.L;
    let B, L;
    if (pisos > 1 && Math.max(cx, cy) >= alargada.razon * Math.min(cx, cy)) {
      let b = alargada.b, l = alargada.l;
      while (b * l < area - 1e-6) { b = r3(b + alargada.paso); l = r3(l + alargada.paso); }
      [B, L] = cx >= cy ? [l, b] : [b, l];
    } else B = L = sube(Math.sqrt(area), pisos > 1 ? minimo : minimoUnPiso, paso);
    if (B > z.B + 0.01 || L > z.L + 0.01) n++;
    const x = (z.x0 + z.x1) / 2, y = (z.y0 + z.y1) / 2;
    Object.assign(z, {B, L, x0: r3(x - B / 2), x1: r3(x + B / 2), y0: r3(y - L / 2), y1: r3(y + L / 2)});
  });
  return n;
}

// Zapatas que se traslapan → una combinada que las cubre, como las dibuja el despacho. Cada zapata sale
// con `columnas` (las que apoya); la que no se traslapa con otra queda igual.
// luz: también se unen las que dejan entre sí menos de esa distancia (no se puede encofrar ni compactar).
export function combinarTraslapadas(zapatas, columnas, {luz = 0} = {}) {
  const m = luz > 0 ? -luz + 0.005 : 0.01;
  const lista = zapatas.map((z, i) => ({...z, columnas: [columnas[i]]}));
  const toca = (a, b) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.y0 < b.y1 - m && b.y0 < a.y1 - m;
  for (let cambio = true; cambio;) {
    cambio = false;
    for (let i = 0; i < lista.length && !cambio; i++) {
      for (let j = i + 1; j < lista.length && !cambio; j++) {
        const a = lista[i], b = lista[j];
        // Ni se combinan a través de una junta sísmica: son dos edificios.
        if ((a.columnas[0]?.bloque ?? 0) !== (b.columnas[0]?.bloque ?? 0) || !toca(a, b)) continue;
        const x0 = Math.min(a.x0, b.x0), y0 = Math.min(a.y0, b.y0), x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
        const suma = (k) => (a[k] ?? 0) + (b[k] ?? 0);
        lista.splice(j, 1);
        lista[i] = {...a, x0, y0, x1, y1, B: r3(x1 - x0), L: r3(y1 - y0), x: (x0 + x1) / 2, y: (y0 + y1) / 2,
          pd: suma("pd"), pl: suma("pl"), ps: suma("ps"), columnas: [...a.columnas, ...b.columnas], combinada: true, excentrica: null};
        cambio = true;
      }
    }
  }
  return lista;
}
