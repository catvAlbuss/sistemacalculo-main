// ¿La planta que leyó el agente es la del plano? Señales de que falta o sobra algo, para no analizar ni
// dar por buena una estructura que no existe (ILO 7 se calculaba sin la fila de columnas de sus ejes 17
// y 18). Puro: recibe ctx.memoria.estructura y devuelve frases para el ingeniero ([] = sin dudas).
import {orientacionColumna} from "./orientacionColumna.js";

// Separación máxima entre dos ejes que son los bordes de una junta entre bloques, y luz entre columnas
// que conviene confirmar (un aula o un coliseo la tienen; una columna sin leer, también). En metros.
const JUNTA = 0.3, LUZ_POR_CONFIRMAR = 10;

const unitario = (e) => { const x = e.q.x - e.p.x, y = e.q.y - e.p.y, l = Math.hypot(x, y) || 1; return {x: x / l, y: y / l}; };
const ejesDe = (estructura) => (estructura?.ejesNombrados ?? []).filter((e) => e?.p && e?.q);
const enEje = (c, nombre) => String(c.eje ?? "").split("/").includes(nombre);

export function juntasSismicas(estructura) {
  const k = Number(estructura?.escala) || 1, ejes = ejesDe(estructura);
  const conColumna = (n) => (estructura?.columnas ?? []).some((c) => enEje(c, n));
  const juntas = [];
  for (let i = 0; i < ejes.length; i++) for (let j = i + 1; j < ejes.length; j++) {
    const a = ejes[i], b = ejes[j], u = unitario(a), v = unitario(b);
    if (Math.abs(u.x * v.y - u.y * v.x) > 0.02 || !conColumna(a.nombre) || !conColumna(b.nombre)) continue;
    const d = Math.abs((b.p.x - a.p.x) * -u.y + (b.p.y - a.p.y) * u.x) / k;
    if (d > 0.01 && d < JUNTA) juntas.push({a: a.nombre, b: b.nombre, d: Math.round(d * 100) / 100});
  }
  return juntas;
}

// Lo que impide usar el módulo: la estructura leída no es la dibujada.
export function dudasDeLectura(estructura) {
  const dudas = [], sinLeer = estructura?.ejesSinLeer ?? [];
  if (sinLeer.length) dudas.push(`${sinLeer.length > 1 ? "los ejes" : "el eje"} ${sinLeer.join(", ")} ${sinLeer.length > 1 ? "están" : "está"} en la arquitectura y no ${sinLeer.length > 1 ? "los" : "lo"} leí (su línea quiebra antes de la burbuja): faltan sus columnas`);
  for (const j of juntasSismicas(estructura)) dudas.push(`junta sísmica entre los ejes ${j.a} y ${j.b} (${j.d.toFixed(2)} m): son dos bloques y cada uno se analiza por separado`);
  const sin = (estructura?.columnas ?? []).filter((c) => !orientacionColumna(c).segura);
  if (sin.length) dudas.push(`sección que no pude orientar en ${sin.map((c) => `${c.tipo ?? "columna"} (${c.eje})`).join(", ")}`);
  return dudas;
}

// Lo que conviene mirar en el modelo de análisis, sin impedir su uso.
export function lucesPorConfirmar(estructura) {
  const k = Number(estructura?.escala) || 1, pos = (c) => c.nodo ?? {x: c.x, y: c.y}, luces = [];
  for (const e of ejesDe(estructura)) {
    const u = unitario(e), t = (c) => ((pos(c).x - e.p.x) * u.x + (pos(c).y - e.p.y) * u.y) / k;
    const suyas = (estructura?.columnas ?? []).filter((c) => enEje(c, e.nombre)).sort((a, b) => t(a) - t(b));
    for (let i = 1; i < suyas.length; i++) {
      const luz = t(suyas[i]) - t(suyas[i - 1]);
      if (luz > LUZ_POR_CONFIRMAR) luces.push(`${luz.toFixed(2)} m en el eje ${e.nombre} (${suyas[i - 1].eje} a ${suyas[i].eje})`);
    }
  }
  return luces;
}
