// Cálculos de ingeniería que piden por chat («¿qué acero lleva una viga 25x50 con Mu = 12?»). La IA no
// saca cuentas: elige el cálculo y aquí responden los mismos módulos que diseñan las láminas, con su
// artículo de la E.060. Unidades: m, t, t·m, cm², kg/cm². No toca el dibujo.
import {FI_FLEXION, aceroMaximo, aceroMinimo, anclajeConGancho, disenarSecundaria, longitudDesarrollo, longitudTraslape, momentoNominal, peralteEfectivo} from "../../diseno/viga.js";
import {VARILLAS, aceroFlexion} from "../../diseno/zapata.js";
import {disenarMaciza} from "../../diseno/platea.js";
import {disenarVigueta, textoBarras} from "../../diseno/vigueta.js";
import {CRITERIOS} from "../../criterios/criteriosEstructurales.js";

const f2 = (v) => Number(v).toFixed(2);
const barraDe = (t) => { const m = /(\d+(?:\/\d+)?)/.exec(String(t ?? "")); return m ? VARILLAS.find((v) => v.d === `${m[1]}"`) ?? null : null; };

// Suma, resta, producto, división, potencia, paréntesis, raíz, trigonometría en grados y pi. Sin eval.
export function operacion(texto) {
  const t = String(texto ?? "").toLowerCase().replace(/√/g, "raiz").replace(/π/g, "pi").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/²/g, "^2").replace(/³/g, "^3").replace(/(\d),(\d)/g, "$1.$2");
  const partes = t.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|\S/g) ?? [];
  const F = {raiz: Math.sqrt, sqrt: Math.sqrt, abs: Math.abs, sen: (g) => Math.sin((g * Math.PI) / 180), sin: (g) => Math.sin((g * Math.PI) / 180), cos: (g) => Math.cos((g * Math.PI) / 180), tan: (g) => Math.tan((g * Math.PI) / 180)};
  if (!partes.length || partes.length > 300) return null;
  let i = 0;
  const falla = () => { throw new Error("operación mal escrita"); };
  const cierra = () => { if (partes[i++] !== ")") falla(); };
  const base = () => {
    const p = partes[i++];
    if (p === "(") { const v = suma(); cierra(); return v; }
    if (p === "pi") return Math.PI;
    if (Object.hasOwn(F, p ?? "")) { if (partes[i++] !== "(") falla(); const v = F[p](suma()); cierra(); return v; }
    return /^[\d.]/.test(p ?? "") && Number.isFinite(Number(p)) ? Number(p) : falla();
  };
  const signo = () => { if (partes[i] === "-") { i++; return -signo(); } if (partes[i] === "+") { i++; return signo(); } const b = base(); if (partes[i] !== "^") return b; i++; return b ** signo(); };
  const producto = () => { let v = signo(); while (partes[i] === "*" || partes[i] === "/") v = partes[i++] === "*" ? v * signo() : v / signo(); return v; };
  const suma = () => { let v = producto(); while (partes[i] === "+" || partes[i] === "-") v = partes[i++] === "+" ? v + producto() : v - producto(); return v; };
  try { const v = suma(); return i === partes.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

const LIMITES = {b: [0.1, 3], h: [0.1, 3], luz: [0.5, 15], largo: [0.5, 30], cm: [0, 5], cv: [0, 5], mu: [0, 2000], mu_superior: [0, 2000], vu: [0, 2000], n: [1, 60], fc: [140, 700], fy: [2800, 5300]};

const TIPOS = {
  operacion: {pide: [], hacer: (a) => {
    const v = operacion(a.expresion);
    return v === null ? {error: "no entendí la operación: usa números, + − * / ^, paréntesis, raiz(), sen(), cos(), tan() (grados) y pi"} : {valor: v, texto: `${a.expresion} = ${Number(v.toPrecision(8))}`};
  }},
  viga: {pide: ["b", "h", "mu"], hacer: ({b, h, mu, mu_superior = 0, vu = 0}, m) => {
    const d = peralteEfectivo(h), As = aceroFlexion(mu, b, d, m), min = aceroMinimo(b, d, m), max = aceroMaximo(b, d, m);
    const r = disenarSecundaria({b, h, Minf: mu, Msup: mu_superior, Vu: vu, ...m});
    const cara = (x, donde) => (x ? `${donde} ${x.n}Ø${x.barra} (${f2(x.As)} cm²)` : `${donde}: el acero no entra`);
    return {cumple: r.cumple, valor: As, texto: [`Viga ${f2(b)}x${f2(h)} m, d = ${f2(d)} m. Mu = ${f2(mu)} t·m pide As = ${As === null ? "más de lo que admite la sección" : `${f2(As)} cm²`} (φ = ${FI_FLEXION}; mínimo ${f2(min)}, E.060 10.5.2; máximo ${f2(max)}).`,
      `Barras corridas: ${cara(r.inf, "abajo")}; ${cara(r.sup, "arriba")}.${vu ? ` Con Vu = ${f2(vu)} t: estribos Ø${r.estribo}: ${r.distribucion} (E.060 11.5).` : ""}`,
      ...(r.avisos.length ? [`No cumple: ${r.avisos.join("; ")}.`] : []), "No incluye el confinamiento sísmico del capítulo 21: en una viga de pórtico manda el diseño de las láminas."].join("\n")};
  }},
  capacidad_viga: {pide: ["b", "h", "n", "barra"], hacer: ({b, h, n, barra}, m) => {
    const v = barraDe(barra), d = peralteEfectivo(h);
    if (!v) return {error: `no conozco la barra «${barra}»: usa ${VARILLAS.map((x) => x.d).join(", ")}`};
    const As = n * v.area, min = aceroMinimo(b, d, m), max = aceroMaximo(b, d, m), fiMn = FI_FLEXION * momentoNominal(As, b, d, m);
    const cumple = As >= min - 1e-6 && As <= max + 1e-6;
    return {cumple, valor: fiMn, texto: `Viga ${f2(b)}x${f2(h)} m con ${n}Ø${v.d}: As = ${f2(As)} cm², φMn = ${f2(fiMn)} t·m (una capa, d = ${f2(d)} m).${As < min ? ` Está por debajo del mínimo ${f2(min)} cm² (E.060 10.5.2).` : As > max ? ` Pasa del máximo ${f2(max)} cm²: la fórmula deja de valer, agranda la sección.` : ""}`};
  }},
  anclaje: {pide: ["barra"], hacer: ({barra}, m) => {
    const v = barraDe(barra);
    if (!v) return {error: `no conozco la barra «${barra}»: usa ${VARILLAS.map((x) => x.d).join(", ")}`};
    const g = anclajeConGancho(v.d, m), inf = longitudDesarrollo(v.d, m), sup = longitudDesarrollo(v.d, {...m, superior: true});
    return {valor: inf, texto: `Ø${v.d}: desarrollo recto ${f2(inf)} m abajo y ${f2(sup)} m arriba (E.060 12.2); con gancho de 90° ${f2(g.ldg)} m más ${f2(g.gancho)} m de pata (12.5); traslape clase B ${f2(longitudTraslape(v.d, m).largo)} m abajo y ${f2(longitudTraslape(v.d, {...m, superior: true}).largo)} m arriba (12.15). Se toma el mayor entre la norma y el cuadro del despacho.`};
  }},
  losa_maciza: {pide: ["luz", "largo", "h", "cm", "cv"], hacer: ({luz, largo, h, cm, cv}, m) => {
    const r = disenarMaciza({ancho: Math.min(luz, largo), largo: Math.max(luz, largo), h, cm, cv, ...m});
    const malla = (x) => (x ? `Ø${x.barra} @${f2(x.sep)}` : "no alcanza");
    return {cumple: r.cumple, valor: r.wu, texto: `Losa maciza de ${f2(luz)}x${f2(largo)} m, e = ${f2(h)} m: wu = 1.4 CM + 1.7 CV = ${f2(r.wu)} t/m² (E.060 9.2.1). Malla superior ${malla(r.superior)} e inferior ${malla(r.inferior)} en las dos direcciones. ${r.cumple ? "Cumple." : "NO cumple: aumenta el espesor."}`};
  }},
  vigueta: {pide: ["luz", "h", "cm", "cv"], hacer: ({luz, h, cm, cv}, m) => {
    const r = disenarVigueta([{luz, libre: luz}], {h, cm, cv, ...m}), t = r.tramos[0];
    return {cumple: r.cumple, valor: t.Mu, texto: `Vigueta de aligerado h = ${f2(h)} m, un tramo de ${f2(luz)} m: Mu = ${f2(t.Mu)} t·m, abajo ${t.inferior ? textoBarras(t.inferior) : "no hay combinación que entre"}; en los apoyos ${textoBarras(r.apoyos[0].barras ?? []) || "por definir"}. ${r.cumple ? "Cumple el cortante." : `NO cumple: ${r.avisos.join("; ") || "aumenta el espesor"}.`}`};
  }},
};

export const CALCULO_SKILLS = [{
  name: "calcular",
  description: "Cálculo exacto: NUNCA saques cuentas de memoria, usa esto. No cambia el dibujo. tipo: operacion (expresion), viga (b,h,mu[,mu_superior,vu]), capacidad_viga (b,h,n,barra), anclaje (barra: desarrollo, gancho, traslape), losa_maciza (luz,largo,h,cm,cv), vigueta (luz,h,cm,cv). m, t, t·m; cargas t/m².",
  parameters: {type: "object", properties: {
    tipo: {type: "string", enum: Object.keys(TIPOS)}, expresion: {type: "string", description: "ej. '1.4*0.45+1.7*0.2'"},
    b: {type: "number"}, h: {type: "number"}, mu: {type: "number", description: "momento último que tracciona abajo"}, mu_superior: {type: "number"}, vu: {type: "number"},
    n: {type: "integer"}, barra: {type: "string"}, luz: {type: "number"}, largo: {type: "number"}, cm: {type: "number"}, cv: {type: "number"}, fc: {type: "number"}, fy: {type: "number"},
  }, required: ["tipo"]},
  async run(args) {
    const T = Object.hasOwn(TIPOS, args.tipo ?? "") ? TIPOS[args.tipo] : null;
    if (!T) return {ok: false, error: `no conozco el cálculo «${args.tipo}»: ${Object.keys(TIPOS).join(", ")}`};
    const faltan = T.pide.filter((c) => args[c] === undefined || args[c] === null || args[c] === "");
    if (faltan.length) return {ok: false, error: `para ese cálculo me falta: ${faltan.join(", ")}. No lo supongo`};
    const a = {...args};
    for (const [c, [min, max]] of Object.entries(LIMITES)) {
      if (a[c] === undefined || a[c] === null) { delete a[c]; continue; }
      a[c] = Number(a[c]);
      if (!(a[c] >= min && a[c] <= max)) return {ok: false, error: `${c} = ${args[c]} está fuera de rango (${min} a ${max}): revisa las unidades (m, t, t·m, t/m², kg/cm²)`};
    }
    const m = {fc: a.fc ?? CRITERIOS.concreto.losa ?? 210, fy: a.fy ?? CRITERIOS.acero.fy};
    const r = T.hacer(a, m);
    if (r.error) return {ok: false, error: r.error};
    const materiales = args.tipo === "operacion" ? "" : `\nCon f'c = ${m.fc} y fy = ${m.fy} kg/cm². Es un cálculo puntual con las cargas que me diste; lo revisa el ingeniero.`;
    return {ok: true, sinCambios: true, ...(r.cumple === undefined ? {} : {cumple: r.cumple}), valor: r.valor === null ? null : Number(Number(r.valor).toPrecision(8)), mensaje: r.texto + materiales};
  },
}];
