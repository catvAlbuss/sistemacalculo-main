// Cuánto se puede alargar cada placa (y columna en L o T) sin tapar una puerta o ventana, chocar con otra
// columna ni salirse del bloque. Con eso Análisis Estructural propone alargarlas cuando no cumple la
// deriva: nunca propone una placa que cierre un vano que el arquitecto dibujó. Puro, en metros.
import {contornoConMedidas, esAlargable} from "../agente/cambiosElementos.js";

const PASO = 0.05, MAXIMO = 1, LIBRE = 0.6; // m: entre la placa alargada y la columna vecina
const caja = (pts) => ({x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y))});
const dentro = (pts, q) => {
  let d = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) d = !d;
  }
  return d;
};
const aSegmento = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const distancia = (pts, q) => (dentro(pts, q) ? 0 : Math.min(...pts.map((a, i) => aSegmento(q, a, pts[(i + 1) % pts.length]))));

// Motivo por el que la placa no puede llegar a ese contorno, o null.
function estorbo(c, nuevo, columnas, vanos, limite) {
  const k = caja(nuevo);
  if (k.x0 < limite.x0 - 0.02 || k.x1 > limite.x1 + 0.02 || k.y0 < limite.y0 - 0.02 || k.y1 > limite.y1 + 0.02) return "el borde del bloque";
  for (const o of columnas) {
    if (o === c || !(o.contorno?.length >= 3)) continue;
    const libre = Math.min(...o.contorno.map((p) => distancia(nuevo, p)), ...nuevo.map((p) => distancia(o.contorno, p)));
    if (libre < LIBRE && libre < Math.min(...o.contorno.map((p) => distancia(c.contorno, p)), ...c.contorno.map((p) => distancia(o.contorno, p))) - 0.01) return `la columna de ${o.eje}`;
  }
  // El rótulo (V-1, P-2) está al centro del vano; la hoja de la puerta, en el vano mismo.
  for (const v of vanos) {
    const r = v.hoja ? 0.15 : v.tipo === "ventana" ? 0.75 : 0.5;
    if (distancia(nuevo, v.p) < r && distancia(c.contorno, v.p) >= distancia(nuevo, v.p) + 0.01) return v.nombre ? `${v.tipo} ${v.nombre}` : v.tipo;
  }
  return null;
}

// Por columna alargable: cuánto crece como máximo en X y en Y (múltiplos de 5 cm, cada dirección por su
// lado) y qué lo limita. Una pata que da a un vano no crece; la que va hacia adentro, sí.
export function holguras({columnas = [], vanos = []} = {}) {
  return columnas.filter(esAlargable).map((c) => {
    const bloque = columnas.filter((o) => (o.bloque ?? 0) === (c.bloque ?? 0)), limite = caja(bloque.flatMap((o) => o.contorno ?? []));
    const crece = (k) => {
      // Una placa rectangular solo se alarga a lo largo.
      if (c.forma === "rectangular" && (k === "b") !== (c.b >= c.h)) return {max: 0, limita: "es su espesor"};
      let max = 0, limita = null;
      for (let n = 1; n * PASO <= MAXIMO + 1e-9; n++) {
        const nuevo = contornoConMedidas(c, columnas, {b: c.b + (k === "b" ? n * PASO : 0), h: c.h + (k === "h" ? n * PASO : 0)});
        limita = nuevo ? estorbo(c, nuevo, columnas, vanos, limite) : "su forma";
        if (limita) break;
        max = n * PASO;
      }
      return {max: Math.round(max * 100) / 100, limita};
    };
    const x = crece("b"), y = crece("h");
    return {tipo: c.tipo, eje: c.eje, b: c.b, h: c.h, maxX: x.max, maxY: y.max, limitaX: x.limita, limitaY: y.limita};
  });
}

// Lo que crece cada placa con la propuesta (ex, ey en metros): hasta su propia holgura.
export const aumentosDe = (lista, {ex = 0, ey = 0}) => lista.map((p) => ({...p, dx: Math.min(ex, p.maxX), dy: Math.min(ey, p.maxY)})).filter((p) => p.dx > 1e-6 || p.dy > 1e-6);
