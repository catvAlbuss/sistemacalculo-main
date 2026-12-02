// ¿La planta que leyó el agente es la del plano? Señales de que falta o sobra algo, para no analizar ni
// dar por buena una estructura que no existe (ILO 7 se calculaba sin la fila de columnas de sus ejes 17
// y 18). Puro: recibe ctx.memoria.estructura y devuelve frases para el ingeniero ([] = sin dudas).
import {juntasSismicas} from "../lectura/bloques.js";
import {orientacionColumna} from "./orientacionColumna.js";

// Luz entre columnas que conviene confirmar (un aula o un coliseo la tienen; una columna sin leer,
// también). En metros, como la lectura.
const LUZ_POR_CONFIRMAR = 10;

const unitario = (e) => { const x = e.q.x - e.p.x, y = e.q.y - e.p.y, l = Math.hypot(x, y) || 1; return {x: x / l, y: y / l}; };
const ejesDe = (estructura) => (estructura?.ejesNombrados ?? []).filter((e) => e?.p && e?.q);
const enEje = (c, nombre) => String(c.eje ?? "").split("/").includes(nombre);

// Lo que impide usar el módulo: la estructura leída no es la dibujada.
// conAnalisis false: la junta sísmica y la orientación de una sección solo afectan al modelo de análisis;
// sin vincularlo, las láminas se pueden usar y no se bloquean por eso.
export function dudasDeLectura(estructura, {conAnalisis = true} = {}) {
  const dudas = [], sinLeer = estructura?.ejesSinLeer ?? [];
  if (sinLeer.length) dudas.push(`${sinLeer.length > 1 ? "los ejes" : "el eje"} ${sinLeer.join(", ")} ${sinLeer.length > 1 ? "están" : "está"} en la arquitectura y no ${sinLeer.length > 1 ? "los" : "lo"} leí (su línea quiebra antes de la burbuja): faltan sus columnas`);
  if (!conAnalisis) return dudas;
  for (const j of juntasSismicas({ejes: ejesDe(estructura), columnas: estructura?.columnas ?? []})) dudas.push(`junta sísmica entre los ejes ${j.a} y ${j.b} (${j.d.toFixed(2)} m): las láminas ya separan los dos bloques, pero la revisión E.030 del análisis todavía los mezcla`);
  const sin = (estructura?.columnas ?? []).filter((c) => !orientacionColumna(c).segura);
  if (sin.length) dudas.push(`sección que no pude orientar en ${sin.map((c) => `${c.tipo ?? "columna"} (${c.eje})`).join(", ")}`);
  return dudas;
}

// Lo que conviene mirar en el modelo de análisis, sin impedir su uso.
export function lucesPorConfirmar(estructura) {
  const pos = (c) => c.nodo ?? {x: c.x, y: c.y}, luces = [];
  for (const e of ejesDe(estructura)) {
    const u = unitario(e), t = (c) => ((pos(c).x - e.p.x) * u.x + (pos(c).y - e.p.y) * u.y);
    const suyas = (estructura?.columnas ?? []).filter((c) => enEje(c, e.nombre)).sort((a, b) => t(a) - t(b));
    for (let i = 1; i < suyas.length; i++) {
      const luz = t(suyas[i]) - t(suyas[i - 1]);
      if (luz > LUZ_POR_CONFIRMAR) luces.push(`${luz.toFixed(2)} m en el eje ${e.nombre} (${suyas[i - 1].eje} a ${suyas[i].eje})`);
    }
  }
  return luces;
}
