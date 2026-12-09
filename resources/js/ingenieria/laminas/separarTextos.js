// Ningún rótulo encima de otro: los textos fijos (ejes, cotas, niveles, títulos) se
// quedan donde están; los rótulos de elementos (vigas, losas, canaletas, cimiento,
// códigos, acero) que pisan otro texto se corren a la posición libre más cercana.
// Las cajas usan el ancho real de la fuente del visor (rotulo.js → anchoTexto).

import {L} from "../cad/primitives.js";
import {anchoTexto} from "./rotulo.js";
// Mismo margen que la medida del visor (cajasTexto.js): si no, dos rótulos que aquí se ven
// separados aparecen encimados en la lámina (el visor dibuja la letra ~20 % más ancha).
import {HOLGURA, seEncima} from "./cajasTexto.js";
import {cajaComoVisor} from "./colocarTextos.js";
import {crearIndice, celdaPara} from "./indiceEspacial.js";

const MOVIBLES = new Set([L.TEXTO, L.TEXTO_LOSA, L.LETRAS, L.VIGAS, L.CIMIENTO, L.CODIGOS, L.VIGUETAS, L.COLUMNAS_ID, L.ESTRIBOS, L.VIGAS_CIM, L.LAMINA, L.PLATEA, L.MUROS_E, L.COBERTURA, L.ZAPATAS]);

// Caja (alineada a los ejes) de un texto, con su rotación y sus renglones.
export function cajaTexto(p) {
  const lineas = String(p.value).split("\\P");
  const w = Math.max(...lineas.map((l) => anchoTexto(l, p.h) * HOLGURA)), hh = p.h * (1 + (lineas.length - 1) * 1.45);
  const a = ((p.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // Esquinas locales: centrado o apoyado a la izquierda en su base.
  const [x0, x1] = p.align === "izq" ? [0, w] : [-w / 2, w / 2];
  const [y0, y1] = p.align === "izq" ? [0, hh] : [-hh / 2, hh / 2];
  // Un rótulo girado (vigas y canaletas a lo largo de un eje vertical o inclinado) ocupa en el visor más
  // que su altura nominal a lo ancho del renglón: se le da 0.35 h de aire a cada lado. Sin eso «CANALETA»,
  // «V(0.25x0.40)» y el tipo de la columna quedaban pegados, uno sobre otro (VINCHOS 14, borde del alero).
  const aire = Math.abs(s) > 0.05 ? 0.35 * p.h : 0;
  // También en las puntas: el rótulo vertical de una viga terminaba pegado al tipo de la columna («C2»).
  const pts = [[x0 - aire, y0 - aire], [x1 + aire, y0 - aire], [x1 + aire, y1 + aire], [x0 - aire, y1 + aire]].map(([x, y]) => [p.at[0] + x * c - y * s, p.at[1] + x * s + y * c]);
  return {x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1]))};
}

const pisa = (a, b, holgura) => a.x0 < b.x1 + holgura && a.x1 > b.x0 - holgura && a.y0 < b.y1 + holgura && a.y1 > b.y0 - holgura;

export function separarTextos(primitivas) {
  const textos = primitivas.filter((p) => p.type === "text" && String(p.value ?? "").trim());
  const fijos = textos.filter((p) => !MOVIBLES.has(p.layer));
  const colocadas = fijos.map(cajaTexto);
  // Además, la caja con que la revisión de las láminas mide los encimados (cajaComoVisor + seEncima), contra
  // TODOS los textos donde están (también los rótulos que aún no se revisaron): con solo la caja de aquí y lo
  // ya colocado, un rótulo se corría al sitio de otro que venía después (dos "Cimiento corrido" de muros vecinos).
  const visor = new Map(textos.map((p) => [p, cajaComoVisor(p)]).filter(([, c]) => c));
  const indice = crearIndice(celdaPara([...visor.values()]));
  const margen = (c) => 0.3 * (c.h ?? 0);
  for (const [p, c] of visor) indice.agregar(c, p, margen(c));
  // soloColocados: para decidir si se mueve, solo cuenta lo fijo y lo ya acomodado (el rótulo grande conserva su
  // sitio y el chico que viene después se corre); el destino, en cambio, no puede pisar a ninguno.
  const colocados = new Set(fijos);
  const pisaVisor = (v, p, soloColocados = false) => v && indice.alguno(v, margen(v), (it) => it.dato !== p && (!soloColocados || colocados.has(it.dato)) && visor.get(it.dato) === it.caja && seEncima(v, it.caja));
  let movidos = 0;
  // Los rótulos más grandes primero (CANALETA, VCUMBRERA) y los chicos se acomodan.
  const movibles = textos.filter((p) => MOVIBLES.has(p.layer)).sort((a, b) => b.h - a.h);
  for (const p of movibles) {
    let caja = cajaTexto(p), v = cajaComoVisor(p);
    const holgura = p.h * 0.15;
    if (colocadas.some((c) => pisa(caja, c, holgura)) || pisaVisor(v, p, true)) {
      // Direcciones: perpendicular al texto primero (sube/baja), luego a lo largo y diagonales.
      const a = ((p.rot ?? 0) * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], n = [-Math.sin(a), Math.cos(a)];
      const dirs = [n, [-n[0], -n[1]], u, [-u[0], -u[1]], [n[0] + u[0], n[1] + u[1]], [n[0] - u[0], n[1] - u[1]], [-n[0] + u[0], -n[1] + u[1]], [-n[0] - u[0], -n[1] - u[1]]];
      let hecho = false;
      for (let k = 1; k <= 12 && !hecho; k++) {
        for (const d of dirs) {
          const paso = p.h * 0.6 * k;
          const at = [p.at[0] + d[0] * paso, p.at[1] + d[1] * paso];
          const prueba = cajaTexto({...p, at}), pruebaV = cajaComoVisor({...p, at});
          if (!colocadas.some((c) => pisa(prueba, c, holgura)) && !pisaVisor(pruebaV, p)) {
            p.at = [Math.round(at[0] * 10000) / 10000, Math.round(at[1] * 10000) / 10000]; caja = prueba; hecho = true; movidos++;
            const nueva = cajaComoVisor(p);
            if (nueva) { visor.set(p, nueva); indice.agregar(nueva, p, margen(nueva)); }
            break;
          }
        }
      }
    }
    colocadas.push(caja);
    colocados.add(p);
  }
  return {primitivas, movidos};
}
