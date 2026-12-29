// Arquitectura → estructuras con la plantilla de láminas del despacho
// (public/assets/plantillas/estructuras-laminas.dxf/.json, generada desde un
// expediente de referencia con scripts/agente/generar-plantilla-estructuras.mjs).
//
// La plantilla aporta lo estándar: marco, rótulo, especificaciones técnicas,
// parámetros, detalles típicos y cuadros. Aquí se genera lo propio del proyecto
// desde la arquitectura leída y se encaja en los espacios de la plantilla:
// plano de cimentación, cimiento corrido, aligerado, pórticos y cuadro de columnas,
// con sus títulos ("<PROYECTO> - PLANO DE …") y los datos del rótulo.
// Unidades: las de un dibujo en metros (la plantilla dibuja los planos x2 = 1/25).

import {verificarEstribosColumna} from "../criterios/justificacion.js";
import {lecturasPorBloque, numeroDeBloques} from "../lectura/bloques.js";
import {L, line, text} from "../cad/primitives.js";
import {murosDelEdificio, planoCimentacion, planoCimientoCorrido, planoTabiqueria, escalerasEnPlanta, huellaColumnas} from "../planos/cimentacionPlano.js";
import {predimensionarEscalera, detalleEscalera, detallesEscaleraPorTramo} from "../planos/escaleraPlano.js";
import {sinMuretesDeBorde, direccionPrincipal} from "../planos/aligeradoPlano.js";
import {planoAligerado, seccionViga} from "../planos/aligeradoPlano.js";
import {cuadroColumnas, cuadroColumnetas, cuadroVigas, cortesVigas, numeracionCortes} from "./cuadroColumnas.js";
import {ACABADOS, CARGA_VIVA, TABIQUERIA_EQUIVALENTE, pesoAligerado} from "../analisis/modeloE2k.js";
import {criteriosMetrado} from "../metrado/metrado.js";
import {datosDesdeArquitectura, textoEnCasilla, anchoTexto} from "./rotulo.js";
import {aplicarEstilo} from "../criterios/estiloLaminas.js";
import {separarTextos} from "./separarTextos.js";
import {cajasDeTextos, segmentosDeLineas, letraMinimaSinEncimar} from "./colocarTextos.js";
import {planoPortico, medioTechoComun, baseDeNiveles, cumbreraDesdeArquitectura, nivelesDesdeArquitectura, pendienteDesdeArquitectura, pendienteAnotada, vanosDesdeArquitectura} from "../planos/porticoPlano.js";
import {porticoDesdeBiblioteca} from "../planos/porticoBiblioteca.js";
import {aplicarPreferencias} from "../agente/preferenciasCliente.js";
import {conAgregadas} from "../agente/columnetasAgregadas.js";
import {textoCambio} from "../agente/cambiosElementos.js";
import {envolvente, refuerzoDeColumnetas} from "../diseno/albanileria.js";
import {preferenciaDeEstilo} from "../aprendizaje/estiloDespacho.js";
import {techoDesdeArquitectura, nivelCumbreraEscrito, cotaDelTecho} from "../lectura/techoArquitectura.js";
import {detalleDesdeBiblioteca} from "./detalleBiblioteca.js";
import {datosParaLaminas, datosTecnicos, CAMPOS_TECNICOS} from "../criterios/datosProyecto.js";
import {MODELO_MUROS_CIMENTACION} from "../aprendizaje/modelosAprendidos.js";
import {predecirModelo} from "../aprendizaje/modelos.js";

// Modelo aprendido de los planos del ingeniero (entrenar-modelos.mjs): qué muros van en la planta de
// cimentación. Sin modelo publicado (no le ganó a la regla), decide la regla escrita.
const decidirMuroAprendido = MODELO_MUROS_CIMENTACION
  ? (rasgos) => predecirModelo(MODELO_MUROS_CIMENTACION.modelo, rasgos) >= MODELO_MUROS_CIMENTACION.umbral : undefined;
import {CRITERIOS, posicionesEstribos} from "../criterios/criteriosEstructurales.js";
import {componerPaqueteLaminas, prefijoDeTitulo, tituloDeLamina} from "./componerPaquete.js";
import {notasTecnicas} from "./formatoDespacho.js";
import {especificacionConMateriales} from "../criterios/materiales.js";
import {corteCimientoCorrido, anchoSobrecimiento} from "./corteCimiento.js";
import {detallesEstandar} from "./detallesEstandar.js";
import {anclajeConGancho, longitudDesarrollo, longitudTraslape} from "../diseno/viga.js";
import {cuadroZapatas, detalleVigaCimentacion, detalleZapata, detallePlatea, detalleTipicoAligerado, detalleEmpalmesGanchos, detalleEmpalmesVigas, cuadroLongitudesDesarrollo, tablaDesencofrado, especificacionLadrillo, cuadroViguetas, cuadroRevisiones, detalleMuroSotano, EMPALMES_DESPACHO, DESARROLLO_DESPACHO} from "./detallesTipicos.js";
import {muroDeSotano} from "../diseno/muroSotano.js";
import {losaFondoCisterna, cisternaCompleta} from "../diseno/cisterna.js";
import {cuadroVigaCimentacion, corteCisterna} from "./detallesCimentacion.js";
const areaPoligono = (pts) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0)) / 2;

const r4 = (v) => Math.round(v * 10000) / 10000;
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SETIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

// Letra mínima impresa en una lámina A1 (841 mm de ancho de marco): 1.1 mm, el 10 % más chico de los textos
// de las láminas del ingeniero (medido en 5 expedientes del despacho: entre 1.09 y 1.22 mm). Un texto que al
// encajarse a escala queda más chico se lleva a ese alto (antes, notas de pórtico de 0.7 mm).
export const LETRA_MINIMA_MM = 1.1;
export const letraMinima = (anchoMarco) => (LETRA_MINIMA_MM * anchoMarco) / 841;

// Transforma primitivas con una función de punto y un factor para radios y textos. hMin: alto mínimo de letra.
function transformar(primitivas, f, escala, hMin = 0) {
  const P = ([x, y]) => { const q = f(x, y); return [r4(q[0]), r4(q[1])]; };
  return primitivas.map((p) => {
    if (p.type === "line") return {...p, a: P(p.a), b: P(p.b)};
    if (p.type === "pline") return {...p, points: p.points.map(P)};
    if (p.type === "circle" || p.type === "arc") return {...p, c: P(p.c), r: p.r * escala};
    if (p.type === "text") return {...p, at: P(p.at), h: Math.max(p.h * escala, hMin)};
    if (p.type === "hatch") return {...p, points: p.points.map(P), escala: (p.escala ?? 1) * escala};
    return p;
  });
}

// Encaja un contenido en su espacio a la escala nominal de la lámina. Si la plantilla
// guardó dónde puso el ingeniero las burbujas de ejes de ese plano, el plano se ubica
// igual (mismo centro de la grilla), así ocupa el lugar del original y no pisa nada;
// solo se reduce si la grilla de este proyecto es más grande que la del original.
// Caja de lo que realmente se dibuja (ejes, cotas, textos), no solo de la grilla.

// Cuadro de longitudes de desarrollo con las mismas ℓd que usa el despiece (el mayor entre el cuadro del
// despacho y la E.060 12.2: en 1" el cuadro daba 1.05/1.35 y la norma 1.10/1.43).
function filasDesarrollo() {
  return DESARROLLO_DESPACHO.map((d) => ({barra: d.barra, inf: longitudDesarrollo(d.barra, {superior: false}), sup: longitudDesarrollo(d.barra, {superior: true})}));
}

// Cuadro de empalmes y ganchos con los mismos largos que dibuja el despiece de los pórticos: los del despacho,
// subidos a la E.060 (12.5.2 gancho, 12.15.1 clase B) donde el cuadro queda corto, con el f'c y fy del proyecto.
function filasEmpalmes() {
  return EMPALMES_DESPACHO.map((e) => {
    const a = anclajeConGancho(e.barra);
    return {...e, inf: longitudTraslape(e.barra, {superior: false}).largo, sup: longitudTraslape(e.barra, {superior: true}).largo,
      gancho: Math.max(e.gancho, Math.round(a.gancho * 100)), anclaje: a.ldg};
  });
}

// Columna que apoya la zapata de ese tipo (su caja en planta: b en B, h en L) y la más repetida del plano.
function columnaDeZapata(cim, t) {
  // Zapata corrida: en su corte A-A la placa se ve con su espesor.
  if (t.corrida) return t.espesorPlaca > 0 ? {b: t.espesorPlaca, h: t.espesorPlaca} : null;
  const c = (cim.zapatas ?? []).find((z) => z.tipo === t.tipo)?.columnas?.[0];
  if (!c) return null;
  const pts = c.contorno?.length ? c.contorno : [{x: c.x - c.b / 2, y: c.y - c.h / 2}, {x: c.x + c.b / 2, y: c.y + c.h / 2}];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const b = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  return b > 0.1 && h > 0.1 && b < t.B && h < t.L ? {b, h} : null;
}
// Detalles de zapata de la lámina: las corridas (hasta 2) y las aisladas más grandes, 4 en total; el
// resto está en el cuadro de zapatas.
function detallesDeZapata(tipos) {
  const corridas = tipos.filter((t) => t.corrida).slice(0, 2);
  const aisladas = tipos.filter((t) => !t.corrida).sort((p, q) => q.B * q.L - p.B * p.L);
  return [...corridas, ...aisladas.slice(0, 4 - corridas.length)];
}
function columnaTipica(lectura) {
  const veces = new Map();
  for (const c of lectura?.columnas ?? []) if (c.b > 0.1 && c.b < 1.5) veces.set(c.b, (veces.get(c.b) ?? 0) + 1);
  const b = [...veces].sort((p, q) => q[1] - p[1])[0]?.[0];
  return b ? {b} : null;
}

export function cajaDibujo(primitivas) {
  const xs = [], ys = [];
  const add = ([x, y]) => { xs.push(x); ys.push(y); };
  for (const p of primitivas) {
    if (p.type === "line") { add(p.a); add(p.b); }
    else if (p.type === "pline" || p.type === "hatch") p.points.forEach(add);
    else if (p.type === "circle" || p.type === "arc") { add([p.c[0] - p.r, p.c[1] - p.r]); add([p.c[0] + p.r, p.c[1] + p.r]); }
    else if (p.type === "text") {
      // Ancho aproximado del texto según su alineación (sin rotar: los verticales son cortos).
      // Varias líneas (\P): la más ancha y el alto de todas.
      const lineas = String(p.value ?? "").split("\\P");
      const w = Math.max(...lineas.map((l) => anchoTexto(l, p.h ?? 0))), H = (p.h ?? 0) * (1 + 1.6 * (lineas.length - 1));
      const vertical = Math.abs(Math.sin(((p.rot ?? 0) * Math.PI) / 180)) > 0.7;
      if (Number.isInteger(p.ancla) && !vertical) {
        // Punto de inserción del MTEXT (1 arriba-izq … 9 abajo-der): los textos copiados del
        // ingeniero crecen hacia la derecha y abajo de su punto, no alrededor (antes se salían).
        const col = (p.ancla - 1) % 3, fila = Math.floor((p.ancla - 1) / 3);
        const x0 = p.at[0] - (col * w) / 2, y1 = p.at[1] + (fila * H) / 2;
        add([x0, y1 - H]); add([x0 + w, y1]);
        continue;
      }
      const [dx, dy] = vertical ? [H / 2, w / 2] : [w / 2, H / 2];
      const cx = p.align === "izq" && !vertical ? p.at[0] + w / 2 : p.at[0];
      add([cx - dx, p.at[1] - dy]); add([cx + dx, p.at[1] + dy]);
    }
  }
  if (!xs.length) return null;
  // Sin "Math.min(...xs)": un pórtico de la biblioteca trae decenas de miles de puntos.
  const c = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity};
  for (let i = 0; i < xs.length; i++) { c.x0 = Math.min(c.x0, xs[i]); c.x1 = Math.max(c.x1, xs[i]); c.y0 = Math.min(c.y0, ys[i]); c.y1 = Math.max(c.y1, ys[i]); }
  return c;
}

function encajar(contenido, caja, nominal, ejesPlantilla = null) {
  const m = contenido.marco;
  const e = contenido.ejes;
  if (ejesPlantilla && e) {
    const ew = e.x1 - e.x0, eh = e.y1 - e.y0, rw = ejesPlantilla.x1 - ejesPlantilla.x, rh = ejesPlantilla.y1 - ejesPlantilla.y;
    let escala = Math.min(nominal, (rw * 1.1) / ew, (rh * 1.1) / eh);
    if (escala > nominal * 0.97) escala = nominal;
    const ex = (e.x0 + e.x1) / 2, ey = (e.y0 + e.y1) / 2;
    let rx = (ejesPlantilla.x + ejesPlantilla.x1) / 2, ry = (ejesPlantilla.y + ejesPlantilla.y1) / 2;
    // Lo dibujado (cotas y rótulos incluidos) no sale de su espacio: si sobresale se corre
    // hacia adentro y, si aun así no entra, se reduce (la escala del título lo dice).
    const d = cajaDibujo(contenido.primitivas);
    if (d) {
      const dw = d.x1 - d.x0, dh = d.y1 - d.y0, cw = caja.x1 - caja.x0, ch = caja.y1 - caja.y0;
      // 3 % de tolerancia (los espacios tienen holgura y el ancho de los textos es estimado).
      const cabe = Math.min(cw / dw, ch / dh) * 1.03;
      // Reducida, a una escala estándar (1/30, 1/40…), no 1/27.
      escala = Math.min(escala, cabe);
    }
    if (escala < nominal * 0.999) escala = 50 / ([30, 35, 40, 50, 75, 100, 125, 150, 200].find((den) => 50 / den <= escala + 1e-9) ?? Math.ceil(50 / escala));
    if (d) {
      const b = {x0: rx + (d.x0 - ex) * escala, y0: ry + (d.y0 - ey) * escala, x1: rx + (d.x1 - ex) * escala, y1: ry + (d.y1 - ey) * escala};
      if (b.x0 < caja.x0) rx += caja.x0 - b.x0; else if (b.x1 > caja.x1) rx -= b.x1 - caja.x1;
      if (b.y0 < caja.y0) ry += caja.y0 - b.y0; else if (b.y1 > caja.y1) ry -= b.y1 - caja.y1;
    }
    return {escala, primitivas: transformar(contenido.primitivas, (x, y) => [rx + (x - ex) * escala, ry + (y - ey) * escala], escala)};
  }
  const cw = m.x1 - m.x0, ch = m.y1 - m.y0;
  // Margen de 0.15 dentro del espacio: dos cuadros vecinos (en la plantilla sus espacios se
  // tocan o se pisan 0.2, p. ej. columnas y columnetas en E-02) quedan separados y nunca
  // se salen de su espacio.
  const g = Math.min(0.15, (caja.x1 - caja.x0) * 0.05, (caja.y1 - caja.y0) * 0.05);
  const escala = Math.min(nominal, (caja.x1 - caja.x0 - 2 * g) / cw, (caja.y1 - caja.y0 - 2 * g) / ch);
  const mx = (m.x0 + m.x1) / 2, my = (m.y0 + m.y1) / 2, cx = (caja.x0 + caja.x1) / 2, cy = (caja.y0 + caja.y1) / 2;
  return {escala, primitivas: transformar(contenido.primitivas, (x, y) => [cx + (x - mx) * escala, cy + (y - my) * escala], escala)};
}

export {cuadroColumnas};

// Escala de las plantas según el tamaño del módulo, como el ingeniero (medido en 27 módulos): hasta 4.9 m
// entre ejes extremos, 1/25 (4 de 4); desde 6.1 m, 1/50. Con tope fijo de 1/50 un módulo chico salía
// diminuto en una lámina casi vacía. Las grandes ya bajan solas a 1/75 porque no entran.
const LARGO_CHICO = 5.5;
export function factorModuloChico(ejes = []) {
  let largo = 0;
  for (const a of ejes) for (const b of ejes) {
    const ux = a.q.x - a.p.x, uy = a.q.y - a.p.y, l = Math.hypot(ux, uy) || 1, vx = b.q.x - b.p.x, vy = b.q.y - b.p.y;
    if (Math.abs(ux * vy - uy * vx) > 0.02 * l * (Math.hypot(vx, vy) || 1)) continue;
    largo = Math.max(largo, Math.abs((b.p.y - a.p.y) * ux - (b.p.x - a.p.x) * uy) / l);
  }
  return largo > 0 && largo <= LARGO_CHICO ? 2 : 1;
}

// Nombre del proyecto: el texto más alto del dibujo (p. ej. el título "MÓDULO XIV").
export function proyectoDesdeArquitectura(items, respaldo = "") {
  // La vista elegida manda, aunque su título sea genérico. Un texto grande de otra
  // lámina no puede sustituirlo (por ejemplo, XV al trabajar con el módulo II).
  const modulo = /m[oó]dulo[\s._-]*(\d{1,3}|[IVXLCDM]+)\b/i.exec(respaldo);
  if (modulo) return `MÓDULO ${modulo[1].replace(/^l(?=[VX]$)/, 'I').toUpperCase()}`;
  if (String(respaldo).trim()) return respaldo.toUpperCase().replace(/\s+/g, " ").trim();
  let mejor = null;
  for (const it of items) {
    if (it.tipo !== "texto" || /^E-/.test(it.capa)) continue;
    const t = it.texto.trim();
    if (t.length < 4 || t.length > 40 || /^[\d.,+\-\s:]+$/.test(t)) continue;
    if (!mejor || it.alto > mejor.alto) mejor = {alto: it.alto, texto: t};
  }
  return (mejor?.texto ?? respaldo).toUpperCase().replace(/\s+/g, " ");
}

// Marco de lámina de la arquitectura: el rectángulo cerrado más grande que contiene
// la vista (en metros). Sin marco, la caja de la vista.
export function marcoDeVista(items, caja, k = 1) {
  const c = {x0: caja.x0 / k, y0: caja.y0 / k, x1: caja.x1 / k, y1: caja.y1 / k};
  let mejor = null;
  for (const it of items) {
    if (it.tipo !== "poli" || it.puntos.length < 4 || it.puntos.length > 5) continue;
    const xs = it.puntos.map((p) => p.x / k), ys = it.puntos.map((p) => p.y / k);
    const m = {x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys)};
    const recto = it.puntos.every((p) => [m.x0, m.x1].some((v) => Math.abs(p.x / k - v) < 1e-3) && [m.y0, m.y1].some((v) => Math.abs(p.y / k - v) < 1e-3));
    if (!recto || m.x0 > c.x0 || m.x1 < c.x1 || m.y0 > c.y0 || m.y1 < c.y1) continue;
    if (!mejor || (m.x1 - m.x0) * (m.y1 - m.y0) < (mejor.x1 - mejor.x0) * (mejor.y1 - mejor.y0)) mejor = {...m, detectado: true};
  }
  return mejor ?? c;
}

const ocupado = (items, k, box) => items.some((it) => (it.puntos ?? [it.centro]).some((p) => p && p.x / k > box.x0 && p.x / k < box.x1 && p.y / k > box.y0 && p.y / k < box.y1));

// Orden de los pórticos como en el expediente: ejes con letra (descendente), luego números (descendente).
const ordenEjes = (a, b) => b.nombre.localeCompare(a.nombre, "es", {numeric: true});

// estructura: lo que propuso el agente (aprendizaje/casos.js) para este plano: niveles y si el
// último nivel lleva losa de techo. Con varios niveles, los pórticos llevan sus entrepisos y la
// losa dibujada es la del 1er nivel (entrepiso).

export function avisoEstribosColumnas(filas, columnas) {
  const mal = new Map(); // propuesta de la norma → columnas
  for (const f of filas) {
    const c = columnas.find((x) => x.tipo === f.tipo);
    if (!c || c.clase === "placa") continue;
    const barra = [...String(f.refuerzo ?? "").matchAll(/Ø\s*(\d+(?:\/\d+)?")/g)].map((m) => m[1]).sort((a, b) => numeroBarra(a) - numeroBarra(b))[0];
    const r = verificarEstribosColumna(Math.min(c.b, c.h), f.estribos, {barra});
    if (r && !r.cumple) mal.set(r.propuesta, {tipos: [...(mal.get(r.propuesta)?.tipos ?? []), f.tipo], fallas: r.fallas});
  }
  if (!mal.size) return null;
  return `Estribos de columnas con la distribución del despacho que NO cumplen E.060 21.6.4: ${[...mal].map(([propuesta, x]) => `${x.tipos.join(", ")} (${x.fallas.join("; ")}) → ${propuesta}`).join(" · ")}. Confírmame si los cambio.`;
}
const numeroBarra = (b) => { const [n, d = 1] = String(b).replace('"', "").split("/").map(Number); return n / d; };

// Desplazamiento entre dos vistas del mismo edificio por sus ejes del mismo nombre (x de los ejes
// verticales, y de los horizontales). ejes: cuántos ejes en común se usaron.
function desplazamientoPorEjes(ejesA = [], ejesB = []) {
  const nombre = (n) => String(n ?? "").replace(/[´'`’]/g, "").trim().toUpperCase();
  const dx = [], dy = [];
  for (const a of ejesA) {
    const b = ejesB.find((e) => nombre(e.nombre) === nombre(a.nombre));
    if (!b) continue;
    const vertical = Math.abs(a.q.x - a.p.x) < Math.abs(a.q.y - a.p.y);
    if (vertical) dx.push((b.p.x + b.q.x) / 2 - (a.p.x + a.q.x) / 2); else dy.push((b.p.y + b.q.y) / 2 - (a.p.y + a.q.y) / 2);
  }
  const med = (v) => (v.length ? [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)] : 0);
  return {x: med(dx), y: med(dy), ejes: Math.min(dx.length, dy.length)};
}

// Eje del 1er nivel que falta o quedó torcido en la planta de arriba y sí tiene columnas ahí (VINCHOS 5: el 30 sale inclinado
// en el 3er nivel y las viguetas del techo salían giradas respecto al entrepiso). Se trae del 1er nivel.
export function completarPlanta(leida, base) {
  const d = desplazamientoPorEjes(base.ejes, leida.ejes);
  if (!(d.ejes >= 2)) return leida;
  // Muretes leídos como columna: fuera, y vuelve la columna de abajo que tapaban (la placa de la esquina).
  const quedan = sinMuretesDeBorde(leida.columnas ?? [], leida.ejes), quitados = (leida.columnas ?? []).filter((c) => !quedan.includes(c));
  const medio = (c) => ({x: c.contorno.reduce((t, q) => t + q.x, 0) / c.contorno.length, y: c.contorno.reduce((t, q) => t + q.y, 0) / c.contorno.length});
  const cerca = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y) <= r;
  const tapadas = quitados.length ? (base.columnas ?? []).map((c) => ({...c, contorno: c.contorno.map((q) => ({...q, x: q.x + d.x, y: q.y + d.y})), ...(c.nodo ? {nodo: {...c.nodo, x: c.nodo.x + d.x, y: c.nodo.y + d.y}} : {})}))
    .filter((c) => !quedan.some((q) => cerca(medio(q), medio(c), 0.8)) && quitados.some((q) => q.contorno.some((v) => cerca(v, medio(c), 1.5)))) : [];
  const planta = quitados.length ? {...leida, columnas: [...quedan, ...tapadas]} : leida;
  const limpio = (n) => String(n ?? "").replace(/[´'`’]/g, "").trim().toUpperCase();
  const mover = (v) => (v && typeof v === "object" && typeof v.x === "number" && typeof v.y === "number" ? {...v, x: v.x + d.x, y: v.y + d.y} : v);
  const faltan = (base.ejes ?? []).filter((e) => !e.inclinado && !planta.ejes.some((x) => !x.inclinado && limpio(x.nombre) === limpio(e.nombre)))
    .map((e) => Object.fromEntries(Object.entries(e).map(([c, v]) => [c, mover(v)])))
    .filter((e) => {
      const l = Math.hypot(e.q.x - e.p.x, e.q.y - e.p.y) || 1, n = {x: -(e.q.y - e.p.y) / l, y: (e.q.x - e.p.x) / l};
      const pasa = (planta.columnas ?? []).filter((c) => { const s = c.contorno.map((p) => (p.x - e.p.x) * n.x + (p.y - e.p.y) * n.y); return Math.min(...s) <= 0.05 && Math.max(...s) >= -0.05; });
      return pasa.length >= 2;
    });
  const nuevos = new Set(faltan.map((e) => limpio(e.nombre)));
  return faltan.length ? {...planta, ejes: [...planta.ejes.filter((e) => !nuevos.has(limpio(e.nombre))), ...faltan]} : planta;
}

// En las plantas de arriba el arquitecto a veces no repite todos los ejes de un bloque (ILO 7: el 18´
// solo está en el 1er nivel) y su losa salía triangular. Si el bloque tiene al menos la mitad de sus
// columnas, las que faltan se traen del 1er nivel por los ejes del mismo nombre.
export function completarBloques(planta, base) {
  if (numeroDeBloques(base.columnas) < 2 || planta === base) return planta;
  const d = desplazamientoPorEjes(base.ejes, planta.ejes);
  if (!(d.ejes >= 2)) return planta;
  const mover = (p) => ({x: p.x + d.x, y: p.y + d.y});
  const faltan = [];
  for (const b of lecturasPorBloque(base)) {
    const ausentes = b.columnas.filter((c) => !planta.columnas.some((q) => q.eje === c.eje));
    const propia = planta.columnas.find((q) => b.columnas.some((c) => c.eje === q.eje));
    if (!ausentes.length || ausentes.length > b.columnas.length / 2 || !propia) continue;
    faltan.push(...ausentes.map((c) => ({...c, ...mover(c), bloque: propia.bloque ?? 0, nodo: mover(c.nodo ?? c), contorno: (c.contorno ?? []).map(mover)})));
  }
  if (!faltan.length) return planta;
  const ejes = base.ejes.filter((e) => !planta.ejes.some((q) => q.nombre === e.nombre) && faltan.some((c) => c.eje.split("/").includes(e.nombre))).map((e) => ({...e, p: mover(e.p), q: mover(e.q)}));
  return {...planta, columnas: [...planta.columnas, ...faltan], ejes: [...planta.ejes, ...ejes]};
}

// El cálculo de las láminas, como generador: cede (yield) entre etapas largas. laminasConPlantilla lo corre
// de un tirón (pruebas, scripts); laminasConPlantillaPorTramos devuelve el control al navegador en cada
// pausa, así la pestaña no queda trabada ni Chrome la da por colgada en un plano grande.
export function laminasConPlantilla(argumentos) {
  const g = pasosLaminas(argumentos);
  for (let r = g.next(); ; r = g.next()) if (r.done) return r.value;
}
export async function laminasConPlantillaPorTramos(argumentos, ceder = () => new Promise((r) => setTimeout(r, 0))) {
  const g = pasosLaminas(argumentos);
  for (let r = g.next(); ; r = g.next()) { if (r.done) return r.value; await ceder(r.value); }
}

function* pasosLaminas({lectura, items, caja, k = 1, config, cimentacion, datos = {}, fecha = new Date(), estructura = {}, todo = items}) {
  // Columnetas que agregó el ingeniero (skills/columnetas.js), en el marco de esta planta: entran a la
  // lectura y de ahí al cimiento corrido, al cuadro de columnetas, a los pórticos y al metrado.
  const agregadas = Array.isArray(estructura.columnetasAgregadas) ? estructura.columnetasAgregadas : [];
  if (agregadas.length) lectura = {...lectura, columnetas: conAgregadas(lectura.columnetas ?? [], agregadas)};
  const proyecto = proyectoDesdeArquitectura(items, lectura.titulo || "PROYECTO");
  // Cambios de elementos pedidos en el chat, en el orden en que se hicieron (cuadro de revisiones y REV.).
  const revisiones = (estructura.cambios ?? []).filter((c) => c?.elemento && c.b > 0 && c.h > 0).map((c) => {
    const t = textoCambio(c);
    return {fecha: c.fecha ? c.fecha.split("-").reverse().join("/") : "", texto: `${t.charAt(0).toUpperCase()}${t.slice(1)}`};
  });
  // Datos del rótulo: el formulario del panel manda; si no, el rótulo de la arquitectura.
  const tecnicos = new Set(CAMPOS_TECNICOS.map((c) => c.campo));
  const datosRotulo = {...datosDesdeArquitectura(items), ...Object.fromEntries(Object.entries(datos ?? {}).filter(([c, v]) => !["cambiosElementos", "decisionesAgente", "columnetasAgregadas"].includes(c) && !tecnicos.has(c) && v !== undefined && v !== null && String(v).trim() !== ""))};
  // Datos técnicos (Hz, Df, zona, suelo, categoría, niveles): del panel; si faltan, criterio y aviso.
  const dp = datosParaLaminas(datos, estructura.sugeridos ?? {});
  // De dónde salen Hz y Df (para la observación de cada fila del metrado).
  const dados = datosTecnicos(datos);
  const fuenteDe = (k) => (dados[k] !== null ? "dato del proyecto" : (estructura.sugeridos?.[k] > 0 ? "propuesto por el agente con proyectos parecidos" : "criterio del despacho"));
  const nominal = (config.escalaPlanos ?? 1) * factorModuloChico(lectura.ejes);
  const adaptativa = config.modo === 'adaptativa';
  // todo: también las láminas ya dibujadas (para no ponerse encima); lo demás sale solo de la arquitectura.
  const previas = todo.filter((it) => it.tipo === "texto" && it.capa === L.LAMINA && /^E-\d{2}$/.test(it.texto)).length;

  // Estilo aprendido de los planos terminados del despacho (aprendizaje/estiloDespacho.js).
  const estiloOp = estructura.estiloDespacho?.opciones ?? {};
  const prefEstilo = preferenciaDeEstilo(estructura.estiloDespacho);
  // Contenido de cada espacio.
  // Muros del edificio sobre la planta de cimentación (estructura.murosEnCimentacion; por defecto sí).
  // Con platea solo va la cara exterior del edificio (el ingeniero dibuja el borde) y sin las
  // columnetas interiores; con zapatas, los muros y las vigas de cimentación corridas bajo el muro
  // paralelo (≤ 0.35 m). Medido el 25/11/2026 en 23 módulos: cimentación 62 → 66 % (planoCimentacion).
  const cim = planoCimentacion({lectura, items, caja, k, titulo: lectura.titulo}, {tipo: cimentacion, ...dp.cimentacion,
    // Pisos que cargan la cimentación: los del formulario y, si no, los que el agente leyó (con 1 por
    // defecto las zapatas de un edificio de 2 o más pisos salían a la mitad del área necesaria).
    pisos: dp.cimentacion.pisos ?? Math.max(1, Number(estructura.niveles) || 1), pisosMuro: dp.cimentacion.pisos ?? 1, techoLiviano: Math.max(1, Number(estructura.niveles) || 1) <= 1 && estructura.losaTecho === false, hzFijo: Number(datos?.hz) > 0, malla: estructura.mallaCimentacion, acero: estructura.aceroCimentacion ?? undefined,muros: estructura.murosEnCimentacion !== false,
    cambios: estructura.cambios ?? [], reacciones: estructura.reaccionesColumnas ?? null, qadmDelEms: dp.qadmDelEms, decidirMuro: estructura.decidirMuro ?? decidirMuroAprendido,
    // Las caras de los muros en la cimentación solo con el criterio aprendido de un cliente (muro por muro).
    murosCaras: Boolean(estructura.decidirMuro) || estiloOp.murosCimentacion === true,
    // Estilo aprendido de los planos del despacho: columnetas en la cimentación si siempre las dibuja.
    ...(estiloOp.columnetasCimentacion ? {columnetasEnCimentacion: true} : {})});
  yield "cimiento corrido";
  const ccLeido = planoCimientoCorrido({lectura, items, caja, k}, {columnetas: lectura.columnetas ?? [], espesorMuro: estructura.espesorMuro ?? undefined,...(dp.cimentacion.pisos ? {pisos: dp.cimentacion.pisos} : {}), zapatas: cim.tipo === "zapatas" ? cim.zapatas : []});
  // El ingeniero quitó el cimiento corrido: ni plano, ni cortes, ni metrado (las columnetas siguen).
  const sinCimiento = estructura.cimientoCorrido === false;
  const cc = sinCimiento ? {...ccLeido, tramos: 0, cortes: [], cortesDetalle: [], modelo: {...ccLeido.modelo, tramos: []}} : ccLeido;
  const volados = estructura.volados ?? [];
  // Baños en losa maciza solo en losas de entrepiso (con baños encima); en un nivel la losa es techo.
  // Alero solo si la arquitectura lo anota o el techo es inclinado (PTE=…%, cumbrera: módulo XIV,
  // ALERO 0.60); si no, el ingeniero termina la losa en la cara de la viga (medido: sin alero
  // mejoran 12 de 14 plantas de losa de los dos proyectos).
  const conAlero = estructura.techoDosAguas === true || (estructura.techoDosAguas !== false && pendienteAnotada(items))
    || items.some((it) => it.tipo === "texto" && (estructura.techoDosAguas === false ? /\balero/i : /\balero|\bPTE\s*=?\s*\d|cumbrera/i).test(it.texto ?? ""));
  const alero = conAlero ? null : 0;
  // Techo a dos aguas dibujado en los cortes de la arquitectura: dónde va la cumbrera (en qué eje) y
  // la pendiente de cada faldón. Lo que dice el plano manda sobre la cumbrera supuesta al centro.
  const techoArq = estructura.techoDosAguas === false || !lectura.columnas?.length ? null
    : techoDesdeArquitectura(items, {lectura, k, u: direccionPrincipal(lectura.ejes)});
  // Cada losa con la planta del piso que cubre, como el ingeniero: la de entrepiso con la del 2°
  // nivel y la de techo con la del último (antes ambas copiaban la del 1er nivel). Solo plantas
  // completas (≥ 60 % de las columnas de la base): una caseta de azotea no es la planta del piso.
  const nivelesLosa = Math.max(1, Number(estructura.niveles) || 1);
  const plantaNivel = (n) => {
    const p = (estructura.plantasNiveles ?? []).find((x) => x.nivel === n && (x.lectura?.columnas?.length ?? 0) >= Math.max(2, 0.6 * lectura.columnas.length));
    return p ? {...p, lectura: completarBloques(p.lectura, lectura)} : p;
  };
  const plantaEntrepiso = nivelesLosa > 1 ? plantaNivel(2) : null;
  // Peralte de las vigas que no cargan losa: el del proyecto si lo dieron; si no, 0.40, y 0.50 en
  // zona 4 (así en los dos proyectos del despacho: Z=0.25 → 0.40, Z=0.45 → 0.50). Propuesta.
  const vigaSecundaria = Number(datos?.vigaSecundaria) > 0 ? Number(datos.vigaSecundaria) : (dp.sismo?.Z >= 0.45 ? 0.5 : 0.4);
  // Sin análisis, el sismo de las vigas se estima (E.030 estático + portal, diseno/viga.js → momentoSismoPortal)
  // con Z, U y S del proyecto, R = Ro de pórticos (8) y 1 t/m² por piso; sin Z/U/S no se estima.
  const s0 = dp.sismo ?? {}, ZUS = [s0.Z, s0.U, s0.S].every((x) => Number(x) > 0) ? s0.Z * s0.U * s0.S : 0;
  // Solo en pórticos puros: con placas (muros), ellas toman casi todo el sismo y el portal exagera el momento
  // de las vigas (edificio9: 0.65 → 1.00 m de peralte). Ahí manda el análisis.
  const conPlacas = (lectura.columnas ?? []).some((c) => c.clase === "placa");
  const sismoAprox = ZUS > 0 && !conPlacas && !estructura.vigasAnalisis?.length ? {ZUS, R: 8, pisos: Math.max(1, Number(estructura.niveles) || 1), alturaPiso: 3, w: 1} : null;
  const vigasProyecto = {pisos: nivelesLosa, vigaSecundaria, sismoAprox};
  // Cargas de la losa (E.020), las mismas del modelo de análisis: con ellas se diseñan las viguetas.
  const categoriaUso = String(datos?.categoria || "").toUpperCase();
  const cargasLosa = (techo) => ({cv: (techo ? CARGA_VIVA.techo : CARGA_VIVA[categoriaUso] ?? CARGA_VIVA.C) / 1000,
    cm: (e) => (pesoAligerado(e) + ACABADOS + (techo ? 0 : TABIQUERIA_EQUIVALENTE)) / 1000,
    cmMaciza: (e) => 2.4 * e + (ACABADOS + (techo ? 0 : TABIQUERIA_EQUIVALENTE)) / 1000});
  // Lados del techo que llevan alero: los que tienen CANALETA escrita junto a ellos en la
  // arquitectura; si no hay, los lados cortos (el ingeniero deja el alero en los extremos y termina
  // los lados largos en la cara de la viga: VINCHOS 1, 4 y 8; medido 25/11: 1 63→72 %, 8 74→76 %,
  // 14 54→56 %, ningún módulo baja).
  const aleroParaleloA = (() => {
    if (alero === 0 || !lectura.columnas?.length) return null;
    // Con la cumbrera de la arquitectura, el agua cae a los lados paralelos a ella.
    if (techoArq) return techoArq.linea.d;
    const pano = huellaColumnas(lectura.columnas), du = direccionPrincipal(lectura.ejes), dv = {x: -du.y, y: du.x};
    const rg = (eje) => { const p = pano.map((q) => q.x * eje.x + q.y * eje.y); return [Math.min(...p), Math.max(...p)]; };
    const [u0, u1] = rg(du), [v0, v1] = rg(dv);
    let votos = 0;
    for (const it of items) {
      if (it.tipo !== "texto" || !/CANALETA/i.test(it.texto ?? "") || !it.centro) continue;
      const p = {x: it.centro.x / k, y: it.centro.y / k}, a = p.x * du.x + p.y * du.y, b = p.x * dv.x + p.y * dv.y;
      if (a < u0 - 3 || a > u1 + 3 || b < v0 - 3 || b > v1 + 3) continue;
      const cercaU = Math.min(Math.abs(a - u0), Math.abs(a - u1)), cercaV = Math.min(Math.abs(b - v0), Math.abs(b - v1));
      votos += cercaV < cercaU ? 1 : -1; // junto a un lado paralelo a u → ese par recibe el agua
    }
    if (votos > 0) return du;
    if (votos < 0) return dv;
    return u1 - u0 >= v1 - v0 ? dv : du;
  })();
  // El alero es del techo: con varios niveles, la losa de entrepiso termina en la cara de la viga
  // (el pasillo en volado sí sigue: va en `volados`).
  // Barras del análisis (paquete de Análisis Estructural) llevadas a cada planta: el modelo y la lectura
  // son el mismo conjunto de columnas, con los centros alineados; las plantas de arriba, por sus ejes.
  const barrasDe = (() => {
    const barras = estructura.vigasAnalisis, apoyos = estructura.reaccionesColumnas;
    if (!barras?.length || !apoyos?.length) return () => null;
    const centro = (ps) => ({x: ps.reduce((t, q) => t + q.x, 0) / ps.length, y: ps.reduce((t, q) => t + q.y, 0) / ps.length});
    const ca = centro(apoyos), cc = centro(lectura.columnas.map((c) => c.nodo ?? c));
    const elev = nivelesDesdeArquitectura(items, nivelesLosa, estructura.textosOcultos ?? (() => [])).entrepisos;
    return (planta, techo) => {
      const d = planta && planta !== lectura ? desplazamientoPorEjes(lectura.ejes, planta.ejes) : {x: 0, y: 0};
      const ox = cc.x - ca.x + d.x, oy = cc.y - ca.y + d.y, esTecho = (z) => nivelesLosa <= 1 || z > (elev.at(-1) ?? 0) + 0.6;
      return barras.filter((f) => nivelesLosa <= 1 || esTecho(f.z) === techo).map((f) => ({...f, x1: f.x1 + ox, x2: f.x2 + ox, y1: f.y1 + oy, y2: f.y2 + oy}));
    };
  })();
  // Corridas mínimas del despacho: la mitad arriba y la mitad abajo.
  const corridasVigas = {n: Math.max(2, Math.ceil((criteriosMetrado(cim.tipo).vigas.barras ?? 6) / 2)), barra: criteriosMetrado(cim.tipo).vigas.barra};
  // Si una sección de la regla no pasa flexión o cortante, se peralta de 5 en 5 cm (hasta 20 cm) y se avisa;
  // si el ingeniero fijó el peralte de las vigas, no se toca: se informa que no cumple.
  const cambiosDePlanta = (planta) => ({cambios: estructura.cambios ?? [], planta});
  const peralteExtra = {}, avisosVigas = [];
  const conPeralte = (dibujar) => {
    let r = dibujar();
    for (let vuelta = 0; vuelta < 4 && r.noAlcanzan?.length && !(Number(datos?.vigaSecundaria) > 0); vuelta++) {
      for (const k2 of r.noAlcanzan) if (Number(k2.split("x")[1]) + (peralteExtra[k2] ?? 0) < 1.2 - 1e-9) peralteExtra[k2] = Math.round(((peralteExtra[k2] ?? 0) + 0.05) * 100) / 100;
      r = dibujar();
    }
    return r;
  };
  yield "aligerado";
  let ali = conPeralte(() => planoAligerado({...cambiosDePlanta(nivelesLosa > 1 ? "entrepiso" : "techo"), corridasVigas, barrasAnalisis: barrasDe(plantaEntrepiso?.lectura ?? lectura, nivelesLosa <= 1), cargas: cargasLosa(nivelesLosa <= 1), lectura: plantaEntrepiso?.lectura ?? lectura, items, k: plantaEntrepiso?.k ?? k, espesorFijo: estructura.espesorLosa ?? null, losaMaciza: estructura.losaMaciza === true, todaMaciza: estructura.todaMaciza === true, panosMacizos: estructura.panosMacizos ?? null, volados, alero: nivelesLosa > 1 ? 0 : alero, tipoCimentacion: cim.tipo, ...vigasProyecto, aleroParaleloA, columnetas: estiloOp.columnetasLosa === true, peralteExtra}));
  const planoAligeradoTieneCumbrera = Boolean(ali.cumbrera);
  const cuadro = cuadroColumnas(lectura.columnas, {niveles: Math.max(1, Number(estructura.niveles) || 1), diseno: estructura.disenoColumnas ?? null, cortantes: estructura.cortantesColumnas ?? null, conPlacas: (lectura.columnas ?? []).some((c) => c.clase === "placa")}); // en NIVEL, los pisos que cubre
  // Con placas y columnas, el ingeniero hace dos cuadros: "CUADRO DE PLACAS" y "CUADRO DE COLUMNAS"
  // (así en 35 de los 44 cuadros de la biblioteca); el cuadro completo queda para el metrado.
  const placasPlanta = lectura.columnas.filter((c) => c.clase === "placa"), columnasPlanta = lectura.columnas.filter((c) => c.clase !== "placa");
  const cuadrosSeparados = placasPlanta.length && columnasPlanta.length
    ? [cuadroColumnas(columnasPlanta, {niveles: Math.max(1, Number(estructura.niveles) || 1), diseno: estructura.disenoColumnas ?? null, cortantes: estructura.cortantesColumnas ?? null, conPlacas: (lectura.columnas ?? []).some((c) => c.clase === "placa")}), cuadroColumnas(placasPlanta, {niveles: Math.max(1, Number(estructura.niveles) || 1), diseno: estructura.disenoColumnas ?? null, cortantes: estructura.cortantesColumnas ?? null, conPlacas: (lectura.columnas ?? []).some((c) => c.clase === "placa")})] : null;
  const nNiveles = Math.max(1, Number(estructura.niveles) || 1);
  const niv = nivelesDesdeArquitectura(items, nNiveles, estructura.textosOcultos ?? (() => []));
  const {entrepisos, fuente: fuenteNiveles} = niv;
  // Nivel de la cumbrera: el N.T.T. sobre el alero o, si no, el NFT/NTT más alto cuando hay otro
  // más bajo. Con el techo de los cortes y ese nivel, el alero sale de la cumbrera y las pendientes
  // (VILCABAMBA 1: NFT +5.91 es la cumbrera; tomarlo como alero ponía todo el techo a 5.91).
  const nivelCumbreraArq = techoArq && nNiveles <= 1 && !planoAligeradoTieneCumbrera ? (cumbreraDesdeArquitectura(items, niv.techo) ?? ((v) => (v ? v - baseDeNiveles(items) : null))(nivelCumbreraEscrito(items))) : null;
  const techoPortico = nivelCumbreraArq ? {...techoArq, H: nivelCumbreraArq} : null;
  const altura = techoPortico ? Math.min(...lectura.columnas.map((c) => cotaDelTecho(techoPortico, c.nodo ?? c, techoPortico.H))) : niv.techo;
  const altura0 = altura;
  const losaTecho = estructura.losaTecho ?? true;
  // Losas como el ingeniero: "LOSA ALIGERADA 1°-2° PISO" (entrepisos típicos) y aparte la del
  // techo; un nivel sin losa (solo cobertura liviana) no lleva plano de aligerado.
  const rangoPisos = (a, b) => (a === b ? `${a}°` : b === a + 1 ? `${a}° Y ${b}°` : `${a}°-${b}°`);
  const todaMaciza = estructura.todaMaciza === true, tipoLosa = todaMaciza ? "MACIZA" : "ALIGERADA";
  if (todaMaciza && nNiveles <= 1) ali.contenido.titulo = "PLANO DE LOSA MACIZA";
  if (nNiveles > 1) ali.contenido.titulo = `PLANO DE LOSA ${tipoLosa} ${rangoPisos(1, nNiveles - 1)} PISO`;
  const sinLosa = nNiveles <= 1 && losaTecho === false;
  // Cubierta liviana de luz grande: el eje que solo tiene vanos de esa luz lo salva la estructura metálica,
  // no una viga de concreto (planilla de VINCHOS 7: vigas solo en los ejes 36 y 37, a lo largo).
  const ejesMetalicos = new Set(sinLosa ? lectura.ejes.filter((eje) => {
    const p = lectura.columnas.filter((c) => c.eje.split("/").includes(eje.nombre)).map((c) => c.nodo ?? c.contorno[0]);
    const d = {x: eje.q.x - eje.p.x, y: eje.q.y - eje.p.y}, l = Math.hypot(d.x, d.y) || 1;
    const s = p.map((q) => (q.x * d.x + q.y * d.y) / l).sort((a, b) => a - b);
    return s.length >= 2 && s.slice(1).every((x, i) => x - s[i] >= CRITERIOS.cubiertaMetalicaDesde);
  }).map((eje) => eje.nombre) : []);
  if (ejesMetalicos.size && ali.modelo?.vigas) ali.modelo.vigas = ali.modelo.vigas.filter((v) => !ejesMetalicos.has(v.eje));
  // Planos de los niveles de arriba, en láminas extra: losa de techo y tabiquería de cada nivel
  // (los niveles con la misma tabiquería van en un solo plano: "2° Y 3° PISO").
  const extras = [];
  // Losas que quedan dibujadas (para que el mensaje diga lo mismo que el plano).
  // Plantas de losa y vigas con los niveles que cubre cada una, para el metrado: la losa de techo se
  // metra con su propio dibujo, no con la del entrepiso repetida.
  // Borde de cada losa y sus vigas en volado, llevados a los ejes del 1er nivel (los de los pórticos).
  const bordesEnBase = (plano, planta) => {
    const d = planta?.lectura && planta.lectura !== lectura ? desplazamientoPorEjes(lectura.ejes, planta.lectura.ejes) : {x: 0, y: 0};
    const mover = (p) => ({x: p.x - d.x, y: p.y - d.y});
    return {bordes: (plano.bordes ?? []).map((b) => b.map(mover)), voladizos: (plano.voladizos ?? []).map((v) => ({...v, punto: mover(v.punto)}))};
  };
  let planoTecho = nNiveles > 1 ? null : ali, lecturaTecho = plantaEntrepiso?.lectura ?? lectura;
  const plantasLosa = [{niveles: nNiveles > 1 && losaTecho ? nNiveles - 1 : nNiveles, losas: sinLosa ? 0 : nNiveles > 1 ? nNiveles - 1 : 1, modelo: ali.modelo, ...bordesEnBase(ali, plantaEntrepiso)}];
  const sinArmado = !sinLosa && ali.sinSolucion?.length ? [`${ali.contenido.titulo}: paño(s) ${ali.sinSolucion.join(", ")}`] : [];
  const losasDibujadas = sinLosa ? [] : [{titulo: ali.contenido.titulo, espesor: ali.espesor, viguetas: ali.viguetas, macizas: ali.modelo?.losa?.macizas ?? {}}];
  if (nNiveles > 1 && losaTecho) {
    const plantaTecho = plantaNivel(nNiveles);
    const extraAntes = JSON.stringify(peralteExtra);
    // La losa de techo lleva el mismo armado que la típica (especialista, 09/12/2026: «siempre es lo mismo»):
    // se diseña con las cargas del entrepiso.
    const aliT = conPeralte(() => planoAligerado({...cambiosDePlanta("techo"), corridasVigas, barrasAnalisis: barrasDe(plantaTecho?.lectura ?? lectura, true), cargas: cargasLosa(false), lectura: plantaTecho?.lectura ?? lectura, items, k: plantaTecho?.k ?? k, espesorFijo: estructura.espesorLosa ?? null, losaMaciza: estructura.losaMaciza === true, todaMaciza: estructura.todaMaciza === true, conVacios: false, volados, alero, tipoCimentacion: cim.tipo, ...vigasProyecto, aleroParaleloA, columnetas: estiloOp.columnetasLosa === true, peralteExtra}));
    // Una sección es la misma en todos los pisos: si el techo la peraltó, el entrepiso se redibuja.
    if (JSON.stringify(peralteExtra) !== extraAntes) {
      ali = planoAligerado({...cambiosDePlanta(nivelesLosa > 1 ? "entrepiso" : "techo"), corridasVigas, barrasAnalisis: barrasDe(plantaEntrepiso?.lectura ?? lectura, nivelesLosa <= 1), cargas: cargasLosa(nivelesLosa <= 1), lectura: plantaEntrepiso?.lectura ?? lectura, items, k: plantaEntrepiso?.k ?? k, espesorFijo: estructura.espesorLosa ?? null, losaMaciza: estructura.losaMaciza === true, todaMaciza: estructura.todaMaciza === true, panosMacizos: estructura.panosMacizos ?? null, volados, alero: nivelesLosa > 1 ? 0 : alero, tipoCimentacion: cim.tipo, ...vigasProyecto, aleroParaleloA, columnetas: estiloOp.columnetasLosa === true, peralteExtra});
      ali.contenido.titulo = `PLANO DE LOSA ${tipoLosa} ${rangoPisos(1, nNiveles - 1)} PISO`;
      Object.assign(plantasLosa[0], {modelo: ali.modelo, ...bordesEnBase(ali, plantaEntrepiso)});
      if (losasDibujadas[0]) losasDibujadas[0] = {titulo: ali.contenido.titulo, espesor: ali.espesor, viguetas: ali.viguetas, macizas: ali.modelo?.losa?.macizas ?? {}};
    }
    aliT.contenido.titulo = `PLANO DE LOSA ${tipoLosa} TECHO`;
    extras.push(aliT.contenido);
    planoTecho = aliT;
    lecturaTecho = plantaTecho?.lectura ?? lectura;
    plantasLosa.push({niveles: 1, losas: 1, modelo: aliT.modelo, ...bordesEnBase(aliT, plantaTecho)});
    if (aliT.sinSolucion?.length) sinArmado.push(`${aliT.contenido.titulo}: paño(s) ${aliT.sinSolucion.join(", ")}`);
    losasDibujadas.push({titulo: aliT.contenido.titulo, espesor: aliT.espesor, viguetas: aliT.viguetas, macizas: aliT.modelo?.losa?.macizas ?? {}});
  }
  // Sótano y semisótano (lectura/nivelesBajoTierra.js): muro perimetral de contención (diseno/muroSotano.js) y la
  // losa sobre cada nivel bajo tierra, con la planta del entrepiso. La losa es aligerada (regla vigente: «aligerado
  // siempre aligerado») salvo que el ingeniero pida maciza en ese nivel («maciza en el semisótano»).
  const sotanos = estructura.sotanos ?? [];
  const muroS = sotanos.length ? muroDeSotano(sotanos, {espesor: Number(estructura.espesorMuroSotano) || null}) : null;
  const plantasSotano = [], avisosSotano = [];
  // Cisternas con su contorno (la de la planta de cimentación con zapatas y las de los sótanos): su CORTE A-A
  // (losa de fondo, muros y techo; diseno/cisterna.js). Sin altura de agua, la altura del nivel y «verificar».
  const cisternasCorte = (cim.cisternas ?? []).filter((c) => c.contorno).map((c) => ({contorno: c.contorno, nivel: null, cota: CRITERIOS.terreno.npt, platea: false}));
  for (const s of sotanos) for (const c of s.cisternas ?? []) if (c.contorno) cisternasCorte.push({contorno: c.contorno, nivel: s.nombre, cota: Number.isFinite(s.cota) ? s.cota : null, platea: cim.tipo === "platea"});
  if (muroS) {
    avisosSotano.push(...muroS.avisos);
    // Cisterna de la planta de sótano (la de la cimentación no la ve): con zapatas, su losa de fondo
    // (diseno/cisterna.js, igual que la rotulada en la planta) entra al metrado; con platea apoya en ella.
    const cisternasSotano = sotanos.flatMap((s) => (s.cisternas ?? []).map((c) => ({...c, nivel: s.nombre})));
    if (cisternasSotano.length) {
      const i = cim.avisos.findIndex((a) => /rotula CISTERNA fuera de esta planta/.test(a));
      if (i >= 0) cim.avisos.splice(i, 1);
      for (const c of cisternasSotano) {
        if (cim.tipo === "platea") { avisosSotano.push(`La cisterna del ${c.nivel.toLowerCase()} (${areaPoligono(c.contorno).toFixed(2)} m²) apoya en la platea: su fondo es la platea; verifica el nivel de fondo con instalaciones sanitarias.`); continue; }
        const L0 = losaFondoCisterna(c.contorno);
        (cim.modelo.cisternas ??= []).push({area: L0.area, espesor: L0.espesor, fc: L0.fc, acero: L0.acero, caja: L0.caja, cumple: L0.cumple});
        avisosSotano.push(`Losa de fondo de la cisterna del ${c.nivel.toLowerCase()} (${L0.area.toFixed(2)} m²): e = ${L0.espesor.toFixed(2)} m, Ø${L0.acero.barra} @${L0.acero.sep.toFixed(2)} en ${L0.acero.capas} capas (criterio del despacho; E.060 Tabla 4.2, 9.7.2 y 9.7.3)${L0.cumple ? "" : `; ${L0.avisos.join("; ")}`}. Falta la altura de agua y el nivel de fondo (instalaciones sanitarias).`);
      }
    }
    const L0 = ali.modelo?.losa ?? null;
    for (const s of sotanos) {
      if (!L0) break;
      const tipo = estructura.losaSotanos?.[s.tipo] === "maciza" ? "maciza" : "aligerada";
      const nombre = `Techo del ${s.nombre.toLowerCase()}`;
      if (tipo === "aligerada") { plantasSotano.push({niveles: 1, losas: 1, modelo: ali.modelo, nombre}); continue; }
      // Maciza: el paño neto del entrepiso (sin vigas ni columnas). Espesor: el del aligerado de la planta (criterio
      // del despacho medido en su proyecto de referencia: maciza del semisótano e=0.25 con aligerado e=0.25), y no
      // menos que ln/24 de la E.060 Tabla 9.1 (losa maciza en una dirección con un extremo continuo).
      const areaVigas = (ali.modelo.vigas ?? []).reduce((t, v) => t + v.largo * v.b, 0);
      const areaCols = (lectura.columnas ?? []).reduce((t, c) => t + (c.area ?? 0), 0);
      const area = Math.round(Math.max(0, (L0.areaBruta ?? 0) - areaVigas - areaCols) * 100) / 100;
      const ln = Math.max(0, (ali.luz ?? 0) - CRITERIOS.aligerado.anchoViga);
      const e = Math.ceil(Math.max(ali.espesor ?? 0.2, ln / 24) / 0.05 - 1e-9) * 0.05;
      plantasSotano.push({niveles: 1, losas: 1, nombre, modelo: {vigas: ali.modelo.vigas ?? [], losa: {espesor: Math.round(e * 100) / 100, areaBruta: L0.areaBruta, areaPanos: 0, panos: [], maciza: area, panosMacizos: [], vacios: 0, macizas: {sotano: area}}}});
      avisosSotano.push(`${nombre}: losa maciza e=${e.toFixed(2)} m como lo pediste (E.060 Tabla 9.1: ln/24 = ${(ln / 24).toFixed(2)} m); va en el detalle del muro de sótano y en el metrado (sus vigas, las del entrepiso); el plano de losa propio de ese nivel todavía no se dibuja.`);
    }
  }
  yield "tabiquería";
  const columnetasExtra = [];
  const muroPorNivel = {}; // nivel → metros de muro leídos en su planta / los del 1er piso, medidos igual
  let muro1 = null;
  const plantas = (estructura.plantasNiveles ?? []).filter((p) => p.nivel >= 2 && p.nivel <= nNiveles && p.lectura?.columnas?.length >= 2);
  if (plantas.length) {
    // Niveles casi iguales van juntos, como el ingeniero ("2° Y 3° PISO"): mismas columnas,
    // ≥ 85 % de las columnetas en el mismo lugar respecto de los ejes y muros parecidos (±15 %).
    const relativas = (t) => (t.columnetasCodificadas ?? []).map((c) => ({x: c.x - t.contenido.ejes.x0, y: c.y - t.contenido.ejes.y0}));
    const parecidos = (a, b) => {
      if (a.p.lectura.columnas.length !== b.p.lectura.columnas.length) return false;
      if (Math.abs(a.t.muros - b.t.muros) > 0.15 * Math.max(a.t.muros, b.t.muros, 1)) return false;
      const ra = relativas(a.t), rb = relativas(b.t), n = Math.max(ra.length, rb.length);
      if (!n) return true;
      return ra.filter((p) => rb.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.15)).length / n >= 0.85;
    };
    const grupos = [];
    for (const p of plantas) {
      // Las agregadas se llevan a esta planta por los ejes del mismo nombre; van solo donde aquí hay muro.
      const desp = agregadas.length ? desplazamientoPorEjes(lectura.ejes, p.lectura.ejes) : null;
      const arriba = desp?.ejes >= 1 ? agregadas.map((c) => ({...c, x: c.x + desp.x, y: c.y + desp.y, contorno: c.contorno.map((q) => ({x: q.x + desp.x, y: q.y + desp.y}))})) : [];
      const t = planoTabiqueria({lectura: p.lectura, items, k}, {codigos: cc.columnetas, agregadas: arriba});
      muro1 ??= murosDelEdificio({columnas: lectura.columnas, items, k, cerrarPuertas: false}).tramos.reduce((s, m) => s + Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y), 0);
      if (muro1 > 0) muroPorNivel[p.nivel] = t.tramos.reduce((s, m) => s + m.largo, 0) / muro1;
      const g = grupos.find((x) => parecidos(x, {t, p}));
      if (g) g.niveles.push(p.nivel); else grupos.push({niveles: [p.nivel], t, p});
    }
    for (const g of grupos) {
      const ns = [...new Set(g.niveles)].sort((a, b) => a - b);
      g.t.contenido.titulo = `PLANO DE TABIQUERÍA ${ns.length > 1 && ns.at(-1) - ns[0] === ns.length - 1 && ns.length > 2 ? rangoPisos(ns[0], ns.at(-1)) : ns.map((n) => `${n}°`).join(" Y ")} PISO`;
      extras.push(g.t.contenido);
      // Columnetas de otra medida que solo aparecen arriba: también van al cuadro.
      for (const c of g.t.columnetasCodificadas ?? []) if (c.codigo && !columnetasExtra.some((x) => x.codigo === c.codigo) && !(lectura.columnetas ?? []).some((x) => x.codigo === c.codigo)) columnetasExtra.push(c);
    }
  }
  // Azotea: tabiquería de parapetos (con las columnas del edificio llevadas a la vista de azotea por
  // los ejes del mismo nombre, si allí no se dibujaron) y losa de la caseta si tiene columnas propias.
  const az = estructura.plantaAzotea;
  if (az && nNiveles >= 2) {
    const desp = desplazamientoPorEjes(lectura.ejes, az.lectura.ejes);
    const mover = (c) => ({...c, x: c.x + desp.x, y: c.y + desp.y, ...(c.nodo ? {nodo: {x: c.nodo.x + desp.x, y: c.nodo.y + desp.y}} : {}), ...(c.contorno ? {contorno: c.contorno.map((p) => ({x: p.x + desp.x, y: p.y + desp.y}))} : {})});
    const propias = az.lectura.columnas ?? [];
    const columnasAz = propias.length >= 2 ? propias : desp.ejes >= 2 ? lectura.columnas.map(mover) : [];
    if (columnasAz.length >= 2 && (az.lectura.columnetas?.length ?? 0) >= 4) {
      try {
        const t = planoTabiqueria({lectura: {...az.lectura, columnas: columnasAz}, items, k: az.k}, {codigos: cc.columnetas});
        t.contenido.titulo = "PLANO DE TABIQUERÍA AZOTEA";
        extras.push(t.contenido);
      } catch { /* sin tabiquería de azotea */ }
    }
    if (propias.length >= 4 && propias.length < 0.6 * lectura.columnas.length) {
      try {
        const aliA = planoAligerado({cargas: cargasLosa(true), lectura: az.lectura, items, k: az.k, espesorFijo: estructura.espesorLosa ?? null, losaMaciza: false, todaMaciza: estructura.todaMaciza === true, conVacios: false, alero: 0, tipoCimentacion: cim.tipo, ...vigasProyecto});
        aliA.contenido.titulo = `PLANO DE LOSA ${tipoLosa} AZOTEA (CASETA)`;
        extras.push(aliA.contenido);
        losasDibujadas.push({titulo: aliA.contenido.titulo, espesor: aliA.espesor, viguetas: aliA.viguetas, macizas: aliA.modelo?.losa?.macizas ?? {}});
      } catch { /* sin losa de caseta */ }
    }
  }
  // Detalles (cortes de cimiento, escalera, cuadros) en coordenadas locales, para medirlos contra los
  // del ingeniero (evaluar-detalles.mjs). Con biblioteca de detalles del despacho
  // (estructura.bibliotecaDetalles), cada detalle es el del ingeniero más parecido adaptado.
  const bibliotecaDetalles = estructura.bibliotecaDetalles ?? null;
  const detallesLocales = [];
  // Escalera entre niveles: su detalle (corte de un tramo) va con las plantas de arriba.
  yield "escalera";
  let escalera = null;
  if (nNiveles > 1) {
    const [esc] = escalerasEnPlanta({columnas: lectura.columnas, items, k}, direccionPrincipal(lectura.ejes));
    if (esc) {
      const altura = (altura0 - entrepisos[0]) / Math.max(1, nNiveles - 1) || entrepisos[0];
      const dim = predimensionarEscalera(esc, altura);
      const d = detalleEscalera(dim, {nombre: dim.nTramos > 1 ? "TRAMOS I Y II" : "TRAMO I"});
      // Un detalle por tramo (TRAMO I, TRAMO II…) con sus descansos, como el ingeniero. La pieza de
      // la biblioteca no se usa aquí: medido, adaptada (44 %) queda por debajo del tramo generado (63 %).
      for (const t of detallesEscaleraPorTramo(dim, esc)) {
        extras.push(t.contenido);
        detallesLocales.push({tipo: "escalera", titulo: t.contenido.titulo, unidades: "m", primitivas: t.contenido.primitivas});
      }
      escalera = {...dim, tramosPorNivel: dim.nTramos, niveles: nNiveles - 1, porTramo: d.modelo};
    }
  }
  // Diseño E.070 de los confinamientos (verificar_albanileria con «aplica el diseño de muros»): cada
  // columneta toma el de su muro y cada tipo del cuadro, la envolvente de sus columnetas. Si la dibujada es
  // más chica que la requerida no se agranda sola: se avisa.
  const requeridos = estructura.disenoConfinamientos?.length ? refuerzoDeColumnetas(estructura.disenoConfinamientos, lectura.columnetas ?? []) : new Map();
  const disenosCuadro = new Map(), chicas = new Set();
  for (const [c, req] of requeridos) {
    if (!c.codigo) continue;
    disenosCuadro.set(c.codigo, envolvente(disenosCuadro.get(c.codigo), req));
    if (req.d > Math.max(c.b, c.h) * 100 + 0.5) chicas.add(`${c.codigo} (dibujada ${Math.round(Math.min(c.b, c.h) * 100)}×${Math.round(Math.max(c.b, c.h) * 100)} cm; pide ${Math.round(Math.min(c.b, c.h) * 100)}×${req.d} cm por ${req.muros.join(", ")})`);
  }
  const cuadroCtas = cuadroColumnetas([...(lectura.columnetas ?? []), ...columnetasExtra], {niveles: nNiveles, disenos: disenosCuadro.size ? disenosCuadro : null}); // ya traen su código (pa, pb…) del cimiento corrido
  const pendiente = pendienteDesdeArquitectura(items);
  const vanos = vanosDesdeArquitectura(items, k);
  // Puertas y ventanas de cada piso alto, llevadas a la planta del 1er piso por los ejes del mismo nombre.
  const vanosNiveles = {};
  for (const q of estructura.plantasNiveles ?? []) {
    if (q.nivel < 2 || q.nivel > nNiveles || !q.lectura || q.lectura === lectura) continue;
    const d = desplazamientoPorEjes(lectura.ejes, q.lectura.ejes);
    if (d.ejes >= 1) vanosNiveles[q.nivel] = vanos.map((v) => ({...v, p: {x: v.p.x - d.x / k, y: v.p.y - d.y / k}}));
  }
  // Sección de las vigas: la del aligerado (la misma que se metra). En cada pórtico, la de las
  // vigas de su eje (la de mayor peralte); el tipo más peraltado para lo demás.
  const tipoMayor = ejesMetalicos.size ? ali.tiposViga.find((t) => (ali.modelo?.vigas ?? []).some((v) => `${v.b.toFixed(2)}x${v.h.toFixed(2)}` === t.medida)) : ali.tiposViga[0];
  const vigaTipo = tipoMayor ? (([b, h]) => ({b, h}))(tipoMayor.medida.split("x").map(Number)) : seccionViga(4);
  const vigaDelEje = (nombre) => (ali.modelo?.vigas ?? []).filter((v) => v.eje === nombre && v.b && v.h).sort((p, q) => Number(Boolean(p.fija)) - Number(Boolean(q.fija)) || q.h - p.h).map((v) => ({b: v.b, h: v.h}))[0] ?? vigaTipo;
  const ejesPortico = lectura.ejes
    // Un pórtico no cruza una junta sísmica: el eje que pasa por dos bloques da uno en cada uno.
    .flatMap((eje) => lecturasPorBloque(lectura).map((b, i) => ({eje, bloque: i, columnas: b.columnas.filter((c) => c.eje.split("/").includes(eje.nombre))})))
    .filter((x) => x.columnas.length >= 2)
    .sort((a, b) => ordenEjes(a.eje, b.eje));
  // Con biblioteca de detalles del despacho (estructura.bibliotecaPorticos), cada pórtico es el
  // del ingeniero más parecido adaptado a estas luces y niveles; si ninguno se parece, el generado.
  const bibliotecaPorticos = estructura.bibliotecaPorticos ?? null;
  // Techo a dos aguas decidido por el ingeniero sin viga cumbrera en la losa: la cumbrera va por el
  // centro de la planta, a lo largo del lado largo (así en los módulos a dos aguas estudiados).
  // Con la pendiente escrita en la arquitectura (PTE=43 %) el techo es inclinado aunque la losa sea
  // de varios paños (módulo 8): a dos aguas, salvo que el ingeniero haya dicho que es plano.
  const dosAguas = estructura.techoDosAguas === true || (estructura.techoDosAguas !== false && pendienteAnotada(items));
  const cumbrera = ali.cumbrera ?? (dosAguas ? (techoArq?.linea ?? cumbreraAlCentro(lectura)) : null);
  // La viga cumbrera que dibuja el pórtico va también en la planta del techo y en el metrado, como en los
  // módulos a dos aguas del despacho (VINCHOS 2, 3, 6, 8, 11: rótulo «VCUMBRERA»).
  if (cumbrera && !planoAligeradoTieneCumbrera && !sinLosa && losaTecho) agregarCumbrera(planoTecho, lecturaTecho, lectura, cumbrera, vigaTipo);
  // Acero diseñado de cada tramo: el de la planta que cubre ese nivel (entrepisos o techo).
  // Una sección lleva las mismas corridas y estribos en todas las plantas (un solo cuadro de vigas).
  const tiposVigas = {};
  for (const x of plantasLosa) for (const v of x.modelo?.vigas ?? []) {
    if (!v.armado) continue;
    const k2 = `${v.b.toFixed(2)}x${v.h.toFixed(2)}`, area = (c) => c.n * ({'1/2"': 1.29, '5/8"': 1.99, '3/4"': 2.84, '1"': 5.1})[c.barra];
    const T = (tiposVigas[k2] ??= {corridas: v.armado.corridas, estribo: v.armado.estribo, distribucion: v.armado.distribucion});
    if (area(v.armado.corridas) > area(T.corridas)) T.corridas = v.armado.corridas;
    if (posicionesEstribos(v.armado.distribucion, 5).length > posicionesEstribos(T.distribucion, 5).length) T.distribucion = v.armado.distribucion;
  }
  for (const x of plantasLosa) for (const v of x.modelo?.vigas ?? []) if (v.armado) Object.assign(v.armado, tiposVigas[`${v.b.toFixed(2)}x${v.h.toFixed(2)}`]);
  const plantaDelNivel = (nivel) => plantasLosa[nivel >= nNiveles - 1 ? plantasLosa.length - 1 : 0];
  const armadoTramo = (eje, nivel, A, B) => plantaDelNivel(nivel)?.modelo?.vigas?.find((q) => q.armado && q.eje === eje && q.entre.includes(A.eje) && q.entre.includes(B.eje))?.armado ?? null;
  // Sección que el ingeniero fijó en un tramo: el pórtico la dibuja en ese vano.
  const seccionFija = (eje, nivel, A, B) => plantaDelNivel(nivel)?.modelo?.vigas?.find((q) => q.fija && q.eje === eje && q.entre.includes(A.eje) && q.entre.includes(B.eje)) ?? null;
  // Nombre de cada viga en los pórticos: el que tiene esa sección en la planta de losa del nivel (V-101,
  // V-102… por sección, aligeradoPlano), o el de otra planta con la misma sección.
  const nombreSeccion = (nivel, b, h) => {
    const igual = (v) => /^V-\d/.test(v.tipo ?? "") && Math.abs(v.b - b) < 1e-3 && Math.abs(v.h - h) < 1e-3;
    return (plantaDelNivel(nivel)?.modelo?.vigas ?? []).find(igual)?.tipo ?? plantasLosa.flatMap((x) => x.modelo?.vigas ?? []).find(igual)?.tipo ?? "V";
  };
  yield "pórticos";
  // Números de los cortes de vigas (los mismos del cuadro CORTES DE VIGAS) para marcarlos en cada tramo.
  const numerosCortes = numeracionCortes(plantasLosa.flatMap((x) => x.modelo?.vigas ?? []), {diseno: tiposVigas}).porSeccion;
  const corteDe = (b, h) => numerosCortes.get(`${b.toFixed(2)}x${h.toFixed(2)}`) ?? null;
  const medioTecho = medioTechoComun(ejesPortico, cumbrera);
  const porticos = ejesPortico.map(({eje, columnas, bloque}) => {
    const p = planoPortico({nombreViga: nombreSeccion, cortes: numerosCortes.size ? corteDe : null, refuerzoColumna: (tipo) => [...(cuadrosSeparados ?? [cuadro]).flatMap((q) => q.filas ?? [])].find((f) => f.tipo === tipo)?.refuerzo ?? null, armados: (nivel, A, B) => armadoTramo(eje.nombre, nivel, A, B), seccionDe: (nivel, A, B) => seccionFija(eje.nombre, nivel, A, B), eje, columnas, altura, espesorLosa: ali.espesor, viga: vigaDelEje(eje.nombre), cimentacion: {tipo: cim.tipo, peralte: cim.peralte, df: cim.df, acero: cim.modelo?.platea?.acero ?? null, zapatas: cim.tipo === "zapatas" ? (cim.zapatas ?? []).map((z) => ({x0: z.x0, x1: z.x1, y0: z.y0, y1: z.y1, hz: z.hz ?? cim.peralte, tipo: z.tipo ?? null, corrida: Boolean(z.corrida), x: z.diseno?.x?.inferior ?? null, y: z.diseno?.y?.inferior ?? null})) : null}, columnetas: lectura.columnetas ?? [], cumbrera, pendiente, vanos, vanosNiveles, entrepisos, losaTecho, losaEnNivel: (nivel) => plantaDelNivel(nivel), medioTecho, sinCimiento, nivelCumbrera: dosAguas ? cumbreraDesdeArquitectura(items, altura) : null, techo: dosAguas ? techoPortico : null});
    if (bloque > 0 && ejesPortico.some((x) => x.eje === eje && x.bloque !== bloque)) p.contenido.titulo += ` (BLOQUE ${bloque + 1})`;
    // Con las vigas diseñadas se usa el generado: el de la biblioteca trae el acero de otro edificio.
    return bibliotecaPorticos && !ali.tiposArmado ? porticoDesdeBiblioteca(p, bibliotecaPorticos) : p;
  });
  // Pórticos repetidos: como el ingeniero, uno solo por dibujo idéntico (módulo 12: dibuja E´ y 8,
  // no H ni 13). Todos siguen en el modelo (metrado); solo se agrupan en las láminas.
  yield "composición";
  const redondo = ([x, y]) => [Math.round(x * 50) / 50, Math.round(y * 50) / 50];
  const firmaPortico = (p) => JSON.stringify(p.contenido.primitivas.filter((q) => q.type !== "text").map((q) => [
    q.type, q.layer, ...(q.a ? [redondo(q.a), redondo(q.b)] : []), ...(q.points ? q.points.map(redondo) : []), ...(q.c ? [redondo(q.c), Math.round(q.r * 50) / 50] : []),
  ]));
  const grupos = new Map();
  porticos.forEach((p, i) => { const f = firmaPortico(p); grupos.set(f, [...(grupos.get(f) ?? []), i]); });
  const nombreDe = (i) => ejesPortico[i].eje.nombre;
  const representante = new Map(); // índice dibujado → similares
  for (const indices of grupos.values()) {
    const [primero, ...resto] = [...indices].sort((a, b) => nombreDe(a).localeCompare(nombreDe(b), "es", {numeric: true}));
    representante.set(primero, resto.map(nombreDe));
  }
  const deConcreto = (i) => !ejesMetalicos.has(nombreDe(i));
  const dibujados = porticos.map((_, i) => i).filter((i) => representante.has(i) && (deConcreto(i) || !porticos.some((_p, j) => deConcreto(j))));
  const porticosDibujo = dibujados.map((i) => porticos[i]);
  const similares = dibujados.filter((i) => representante.get(i).length).map((i) => `${nombreDe(i)} (igual a ${representante.get(i).join(", ")})`);
  const contenidos = {
    cimentacion: cim.contenido, cimiento: cc.contenido, aligerado: sinLosa ? null : ali.contenido, cuadroColumnas: (cuadrosSeparados?.[0] ?? cuadro).contenido, cuadroPlacas: cuadrosSeparados?.[1].contenido ?? null, cuadroColumnetas: cuadroCtas?.contenido,
  };
  // Cuadros con la rejilla del despacho y las filas de este proyecto (detalleBiblioteca.js).
  for (const [tipo, clave, gen] of [["cuadro_columnas", "cuadroColumnas", cuadrosSeparados?.[0] ?? cuadro], ["cuadro_columnas", "cuadroPlacas", cuadrosSeparados?.[1]], ["cuadro_columnetas", "cuadroColumnetas", cuadroCtas]]) {
    if (!gen?.contenido) continue;
    const b = bibliotecaDetalles ? detalleDesdeBiblioteca(tipo, {generado: gen.contenido.primitivas, niveles: nNiveles}, bibliotecaDetalles) : null;
    if (b) contenidos[clave] = b.contenido;
    detallesLocales.push({tipo, titulo: clave === "cuadroPlacas" ? "CUADRO DE PLACAS" : tipo === "cuadro_columnas" ? "CUADRO DE COLUMNAS" : "CUADRO DE COLUMNETAS", unidades: "lamina", primitivas: contenidos[clave].primitivas, ...(b ? {biblioteca: b.biblioteca, generador: gen.contenido.primitivas} : {})});
  }
  // Cortes de cimiento corrido: sin biblioteca, los de la plantilla (origen "plantilla", sin
  // primitivas aquí); con ella, el corte del despacho más parecido con el cimiento de este
  // proyecto, en el lugar del corte de la plantilla con el mismo número si se conoce
  // (bibliotecaDetalles.cortesPlantilla: [{numero, origen, escala, zona}] en unidades de la plantilla).
  const cortesColocados = [];
  const cortesAdaptados = [];
  for (const numero of cc.cortes ?? []) {
    const dato = (cc.cortesDetalle ?? []).find((c) => c.numero === numero) ?? {};
    const destinoCorte = {numero, interior: numero === 3, ancho: cc.ancho, peralte: CRITERIOS.cimientoCorrido.alto, cotaFondo: -CRITERIOS.cimientoCorrido.alto, npt: CRITERIOS.terreno.npt, espesorMuro: estructura.espesorMuro ?? anchoSobrecimiento(dato.espesorMuro)};
    const b = bibliotecaDetalles ? detalleDesdeBiblioteca("corte_cimiento", destinoCorte, bibliotecaDetalles) : null;
    // Sin pieza del despacho (modo adaptativo): el corte se dibuja con los datos de este proyecto.
    const g = adaptativa ? corteCimientoCorrido({numero, ancho: cc.ancho, alto: CRITERIOS.cimientoCorrido.alto, espesorMuro: dato.espesorMuro, exterior: dato.exterior ?? numero !== 3, conPuerta: dato.conPuerta ?? numero === 1, npt: CRITERIOS.terreno.npt}) : null;
    // El corte del despacho ya trae su título ("CORTE 1-1 / ESC: 1/25"): no se le pone otro.
    if (b) cortesAdaptados.push({...b.contenido, tituloPropio: true}); else if (g) cortesAdaptados.push(g);
    detallesLocales.push({tipo: "corte_cimiento", numero, titulo: `CORTE ${numero}-${numero}`, unidades: "m", origen: b ? "biblioteca" : g ? "generado con los datos del proyecto" : "plantilla", primitivas: b?.contenido.primitivas ?? g?.primitivas ?? [], ...(b ? {biblioteca: b.biblioteca, ...(g ? {generador: g.primitivas} : {})} : {})});
    const lugar = b && (bibliotecaDetalles.cortesPlantilla ?? []).find((c) => c.numero === numero);
    if (lugar) cortesColocados.push({lugar, primitivas: transformar(b.contenido.primitivas, (x, y) => [lugar.origen.x + x * lugar.escala, lugar.origen.y + y * lugar.escala], lugar.escala)});
  }

  // Hojas: las de la plantilla y, si hay más pórticos que espacios (módulo 3: 8 ejes),
  // copias de la lámina de pórticos a la derecha (E-03, E-04…) con los que faltan.
  const porHoja = (lamina) => lamina.espacios.filter((e) => /^portico\d+$/.test(e.id) && e.caja).length;
  const marco = marcoDeVista(items, caja, k);
  // Modo adaptativo: formato de la referencia identificada o, en un proyecto nuevo, el más común
  // del despacho (formatoDespacho.js). El marco de la lámina de arquitectura no sirve: está a la
  // escala de la arquitectura, no a la de las láminas de estructuras.
  let paquete = null;
  if (adaptativa) {
    // Textos separados antes de medir lo que ocupa cada plano (su caja real con cotas y rótulos).
    const medir = (contenido, plano) => {
      if (!contenido) return null;
      if (plano) separarTextos(contenido.primitivas);
      const d = cajaDibujo(contenido.primitivas);
      const m = contenido.marco;
      return d ?? (m ? {x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1} : null);
    };
    const tipoExtra = (c) => (/TABIQUER/i.test(c.titulo) ? "tabiqueria" : /ESCALERA/i.test(c.titulo) ? "escalera" : /LOSA|ALIGERAD/i.test(c.titulo) ? "losaTecho" : "otro");
    const notas = notasTecnicas({sismo: dp.sismo, df: cim.df, hz: cim.hzVariable ? null : cim.peralte, altura: Math.max(altura, ...porticos.map((p) => p.cumbrera ?? 0)), losaTecho: !sinLosa, cimentacion: cim.tipo, conCimiento: Boolean(cc.tramos), conAlbanileria: Boolean(cc.tramos || (lectura.columnetas ?? []).length),
      qadm: dp.cimentacion.qadm ?? null, resultados: estructura.resultadosSismicos ?? null, irregularidades: estructura.irregularidades ?? null,
      // Pedidos del cliente aceptados (preferenciasCliente.js): quedan escritos en la lámina.
      pedidosCliente: (estructura.preferencias ?? []).map((p) => p.nota).filter(Boolean)});
    // Especificaciones con los materiales del proyecto: f'c por elemento, fy y recubrimientos (criterios/materiales.js).
    for (const p of notas.primitivas) if (p.type === "text") p.value = especificacionConMateriales(p.value);
    // Losa maciza en alguna planta (paños macizos del aligerado o el techo macizo de un sótano): sus
    // detalles (isométrico y encuentro viga-losa maciza) van con el espesor de esa losa.
    const sotanoMacizo = plantasSotano.find((p) => p.modelo?.losa?.maciza > 0);
    const conMaciza = !sinLosa && (losasDibujadas.some((l) => Object.values(l.macizas ?? {}).some((n) => n > 0)) || Boolean(sotanoMacizo));
    const estandar = detallesEstandar(estructura.detallesEstandar ?? [], {espesor: ali.espesor, espesorMaciza: sotanoMacizo?.modelo.losa.espesor ?? ali.espesor}, {conLosa: !sinLosa, conMaciza, conAligerada: !todaMaciza || plantasSotano.length > 0, conCanaleta: Boolean(cumbrera) || items.some((it) => it.tipo === "texto" && /canaleta/i.test(it.texto ?? ""))});
    const estandarDe = (clave) => estandar.some((d) => d.clave === clave);
    const cuadrosVC = cim.vigaCimentacion ? cuadroVigaCimentacion(cim.modelo?.vigas ?? []) : [];
    // Altura interior de la cisterna: la de agua de instalaciones sanitarias no está en los datos; se dibuja con
    // la altura del nivel (el entrepiso típico, como la escalera) y el corte dice «verificar altura de agua».
    const alturaNivel = (altura0 - entrepisos[0]) / Math.max(1, nNiveles - 1) || entrepisos[0];
    const cortesCisterna = cisternasCorte.map((c) => {
      const cc0 = cisternaCompleta(c.contorno, {alturaInterior: alturaNivel, alturaAgua: Number(estructura.alturaAguaCisterna) || null, cotaTecho: c.cota ?? 0});
      return corteCisterna(cc0, {nivel: c.nivel, fondoPlatea: c.platea ? cim.peralte : null, cotaConocida: c.cota !== null});
    }).filter(Boolean);
    const lista = aplicarPreferencias([
      {id: 'cimentacion', tipo: 'cimentacion', contenido: contenidos.cimentacion, titulado: true},
      ...(cc.tramos ? [{id: 'cimiento', tipo: 'cimiento', contenido: contenidos.cimiento, titulado: true}] : []),
      ...cortesAdaptados.map((contenido, i) => ({id: `corte${i + 1}`, tipo: 'corte', contenido, nominal: 2, titulado: Boolean(contenido.titulo) && !contenido.tituloPropio})),
      {id: 'aligerado', tipo: 'losa', contenido: contenidos.aligerado, titulado: true},
      // El detalle típico de aligerado y la especificación de ladrillo: los del ingeniero (biblioteca)
      // si están; si no, los generados.
      ...(sinLosa || todaMaciza || estandarDe("aligerado") ? [] : [{id: 'detalleAligerado', tipo: 'detalleLosa', contenido: detalleTipicoAligerado(ali.espesor), nominal: 5, titulado: true}]),
      ...extras.map((contenido, i) => ({id: `extra${i}`, tipo: tipoExtra(contenido), contenido, titulado: true})),
      ...porticosDibujo.map((p, i) => ({id: `portico${i + 1}`, tipo: 'portico', contenido: p.contenido, nominal: 1, titulado: true})),
      // Cuadro de vigas (22 de 28 expedientes lo tienen): una columna por sección del modelo.
      {id: 'cuadroVigas', tipo: 'cuadroVigas', contenido: cuadroVigas(plantasLosa.flatMap((x) => x.modelo?.vigas ?? []), {diseno: tiposVigas, niveles: nNiveles, armado: criteriosMetrado(cim.tipo).vigas})?.contenido ?? null, nominal: 1},
      // Cortes 1-1 (apoyo) y 2-2 (centro de luz) de cada sección de viga con su acero del despiece (observación del ingeniero, 08/12).
      {id: 'cortesVigas', tipo: 'cuadroVigas', contenido: cortesVigas(plantasLosa.flatMap((x) => x.modelo?.vigas ?? []), {diseno: tiposVigas})?.contenido ?? null, nominal: 2, titulado: true},
      // Zapatas: cuadro con el acero de cada tipo y corte típico, como el ingeniero (en planta solo el contorno).
      ...(cim.tiposZapata?.length ? [{id: 'cuadroZapatas', tipo: 'cuadroColumnas', contenido: cuadroZapatas(cim.tiposZapata, {df: cim.df}), nominal: 1, titulado: true},
        // Observación del ingeniero (08/12): el acero de las zapatas dibujado. Un detalle por tipo (corte A-A con la
        // parrilla y planta con la malla a su separación), los 4 más grandes; el resto está en el cuadro.
        ...detallesDeZapata(cim.tiposZapata).map((t) => ({id: `detalleZapata${t.tipo}`, tipo: 'corte', nominal: 2, titulado: true,
          contenido: detalleZapata({hz: t.h ?? cim.peralte, df: cim.df, tipo: t, columna: columnaDeZapata(cim, t)})}))] : []),
      // Platea: el corte con su malla superior e inferior (la del diseño o la pedida), como el "DETALLE DE LA CIMENTACIÓN" del ingeniero.
      ...(cim.tipo === 'platea' ? [{id: 'detallePlatea', tipo: 'corte', nominal: 2, titulado: true,
        contenido: detallePlatea({hz: cim.peralte, df: cim.df, malla: cim.modelo?.platea?.acero, columna: columnaTipica(lectura)})}] : []),
      // Cuadro de viga de cimentación por tipo (sección, acero superior/inferior/lateral y estribaje), como el
      // despacho; con muchos tipos, en dos o más cuadros. Si no hay tipos con diseño, la sección única de antes.
      ...(cim.vigaCimentacion ? (cuadrosVC.length ? cuadrosVC.map((q, i) => ({id: `cuadroVigaCimentacion${i || ""}`, tipo: 'cuadroColumnas', contenido: q.contenido, nominal: 1})) : [{id: 'vigaCimentacion', tipo: 'corte', contenido: detalleVigaCimentacion(cim.vigaCimentacion), nominal: 5, titulado: true}]) : []),
      ...cortesCisterna.map((contenido, i) => ({id: `corteCisterna${i || ""}`, tipo: 'corte', contenido, nominal: 2, titulado: true})),
      // Muro de sótano (solo con sótano o semisótano): corte típico con su acero, niveles y lo que falta del EMS.
      ...(muroS ? [{id: 'muroSotano', tipo: 'corte', nominal: 1, titulado: true, contenido: detalleMuroSotano({sotanos: sotanos.map((s) => { const pl = plantasSotano.find((x) => x.nombre === `Techo del ${s.nombre.toLowerCase()}`); return {...s, losa: pl ? {tipo: pl.modelo.losa?.maciza > 0 ? "maciza" : "aligerada", espesor: pl.modelo.losa?.espesor ?? ali.espesor} : null}; }), muro: muroS, losa: ali.espesor ?? 0.2})}] : []),
      {id: 'cuadroColumnas', tipo: 'cuadroColumnas', contenido: contenidos.cuadroColumnas, nominal: 1},
      {id: 'cuadroPlacas', tipo: 'cuadroColumnas', contenido: contenidos.cuadroPlacas, nominal: 1},
      {id: 'cuadroColumnetas', tipo: 'cuadroColumnetas', contenido: contenidos.cuadroColumnetas, nominal: 1},
      {id: 'notas', tipo: 'notas', contenido: notas, nominal: 1},
      // Cambios pedidos en el chat (cambiar_elemento), con su fecha: el historial de revisiones de las láminas.
      {id: 'revisiones', tipo: 'cuadroEmpalmes', contenido: cuadroRevisiones(revisiones), nominal: 1, titulado: true},
      // Empalmes y ganchos estándar del despacho (E.060), como en sus especificaciones técnicas.
      {id: 'empalmes', tipo: 'cuadroEmpalmes', contenido: detalleEmpalmesGanchos(filasEmpalmes()), nominal: 1, titulado: true, relleno: true, general: 3},
      // Ubicación y longitud de empalmes en vigas («VALORES DE "M"» del despacho), con los mismos traslapes.
      {id: 'empalmesVigas', tipo: 'cuadroEmpalmes', contenido: detalleEmpalmesVigas(filasEmpalmes()), nominal: 1, titulado: true, relleno: true},
      // Tablas y detalles estándar que el despacho pone en toda lámina (criterio E.060/E.070, no
      // dependen del proyecto): longitudes de desarrollo, desencofrado, ladrillo-mortero y viguetas.
      // Las tablas van de relleno; las generales (general: prioridad) se copian además en cada lámina
      // con hueco, como el ingeniero. El cuadro de viguetas, con los pórticos (en cada lámina de
      // pórticos donde quepa; sin pórticos, con la losa).
      {id: 'desarrollo', tipo: 'cuadroEmpalmes', contenido: cuadroLongitudesDesarrollo(filasDesarrollo(), {fc: CRITERIOS.concreto.vigas, fy: CRITERIOS.acero.fy}), nominal: 1, titulado: true, relleno: true, general: 2},
      {id: 'desencofrado', tipo: 'notas', contenido: tablaDesencofrado(), nominal: 1, titulado: true, relleno: true, general: 5},
      ...(estandarDe("ladrillo") ? [] : [{id: 'ladrillo', tipo: 'detalleLosa', contenido: especificacionLadrillo(), nominal: 1, titulado: true}]),
      ...(sinLosa || todaMaciza ? [] : [{id: 'cuadroViguetas', tipo: 'cuadroColumnetas', contenido: cuadroViguetas(ali.espesor), nominal: 1, titulado: true, relleno: true, familia: ['portico', 'losa'], general: 7, generalEn: ['portico']}]),
      // El cuadro de columnas también en las láminas de pórticos (si cabe), como el ingeniero.
      {id: 'cuadroColumnas', tipo: 'cuadroColumnas', contenido: contenidos.cuadroColumnas, nominal: 1, repetible: true},
      // Detalles estándar del despacho (biblioteca): llenan el hueco libre como en sus láminas.
      ...estandar.map((d) => ({...d, nominal: d.contenido?.nominal ?? 1, relleno: true})),
    ].filter((c) => c.contenido), [...(estructura.preferencias ?? []), ...(prefEstilo ? [prefEstilo] : [])]);
    for (const c of lista) c.caja = medir(c.contenido, c.titulado);
    paquete = componerPaqueteLaminas({marco: estructura.formatoReferencia ?? null, escalaPlanos: nominal, proyecto, contenidos: lista});
  }
  // El rótulo dice la losa que se dibuja: con «losa maciza» seguía en «PLANO DE LOSA ALIGERADA».
  if (paquete && todaMaciza) for (const h of paquete.hojas) h.lamina.plano = h.lamina.plano?.replace(/LOSAS ALIGERADAS/, "LOSAS MACIZAS").replace(/LOSA ALIGERADA/, "LOSA MACIZA");
  if (paquete) config = {...config, laminas: paquete.hojas.map((h) => h.lamina)};
  const marcos = config.laminas.map((l) => l.marco);
  const T = {x0: Math.min(...marcos.map((m) => m.x)), y0: Math.min(...marcos.map((m) => m.y)), x1: Math.max(...marcos.map((m) => m.x1)), y1: Math.max(...marcos.map((m) => m.y1))};
  const alto = T.y1 - T.y0, gap = Math.max(3, 0.1 * alto);
  const O = {x: marco.x0 - T.x0, y: marco.y0 - gap - alto - T.y0};
  for (let i = 0; i < 20 && ocupado(todo, k, {x0: T.x0 + O.x, y0: T.y0 + O.y, x1: T.x1 + O.x, y1: T.y1 + O.y}); i++) O.y -= alto + gap;
  const mover = (prims) => transformar(prims, (x, y) => [x + O.x, y + O.y], 1);
  const iPorticos = config.laminas.findIndex((l) => porHoja(l) > 0);
  const hojas = paquete?.hojas ?? config.laminas.map((lamina) => ({lamina, extra: {x: 0, y: 0}, porticos: []}));
  if (!adaptativa && iPorticos >= 0) {
    const lp = config.laminas[iPorticos], cap = porHoja(lp);
    hojas[iPorticos].porticos = porticosDibujo.slice(0, cap);
    const ancho = lp.marco.x1 - lp.marco.x, separacion = Math.max(1, (lp.marco.x - (config.laminas[iPorticos - 1]?.marco.x1 ?? lp.marco.x - 3)));
    for (let n = 1; cap * n < porticosDibujo.length; n++) {
      hojas.push({lamina: lp, extra: {x: T.x1 - lp.marco.x + separacion + (n - 1) * (ancho + separacion), y: 0}, porticos: porticosDibujo.slice(cap * n, cap * (n + 1)), copia: true});
    }
  }
  // Láminas extra de plantas (losa de techo, tabiquerías): el marco y el rótulo de la primera
  // lámina de la plantilla, sin sus detalles, con hasta tres planos en sus espacios de planta.
  const l0 = config.laminas[0];
  const ESPACIOS_PLANTA = ["cimentacion", "cimiento", "aligerado"].filter((id) => l0.espacios.some((e) => e.id === id && e.caja));
  if (!adaptativa && extras.length && ESPACIOS_PLANTA.length) {
    const sep = 3, ancho0 = l0.marco.x1 - l0.marco.x;
    let x = Math.max(T.x1, ...hojas.map((h) => h.lamina.marco.x1 + h.extra.x)) + sep;
    for (let i = 0; i < extras.length; i += ESPACIOS_PLANTA.length) {
      const planos = Object.fromEntries(ESPACIOS_PLANTA.map((id, j) => [id, extras[i + j]]).filter(([, c]) => c));
      const tiene = (re) => Object.values(planos).some((c) => re.test(c.titulo));
      const plano = [tiene(/LOSA/) && `LOSA ${tipoLosa} DE TECHO`, tiene(/TABIQUER/) && "TABIQUERÍA", tiene(/ESCALERA/) && "ESCALERA"].filter(Boolean).join(", ").replace(/, ([^,]+)$/, " Y $1");
      hojas.push({lamina: l0, extra: {x: x - l0.marco.x, y: 0}, porticos: [], planos, copia: true, soloMarco: true, plano});
      x += ancho0 + sep;
    }
  }
  const zona = {x0: T.x0, y0: T.y0, x1: Math.max(T.x1, ...hojas.map((h) => h.lamina.marco.x1 + h.extra.x)), y1: T.y1};

  const prim = [];
  const laminas = [];
  const copias = [];
  const excluirPlantilla = [];
  const escalas = new Set();
  const ubicaciones = [];
  const secciones = [];
  const fueraDeLamina = [];
  hojas.forEach(({lamina, extra, porticos: deHoja, copia, planos, soloMarco, plano: planoHoja}, i) => {
    const nombrePlano = planoHoja || lamina.plano;
    const codigo = `E-${String(previas + i + 1).padStart(2, "0")}`;
    const mover = (prims) => transformar(prims, (x, y) => [x + O.x + extra.x, y + O.y + extra.y], 1);
    if (adaptativa) {
      // Marco del despacho y casillas del rótulo (formatoDespacho.js), en su capa y color.
      const m = lamina.marco;
      prim.push(...mover(aplicarEstilo([
        line(L.LAMINA, [m.x, m.y], [m.x1, m.y]), line(L.LAMINA, [m.x1, m.y], [m.x1, m.y1]),
        line(L.LAMINA, [m.x1, m.y1], [m.x, m.y1]), line(L.LAMINA, [m.x, m.y1], [m.x, m.y]),
        ...(lamina.rotuloDibujo ?? []),
      ], 'planta')));
      for (const espacio of lamina.espacios) {
        const contenido = planos?.[espacio.id];
        if (!contenido) continue;
        const e = espacio.extension, s = espacio.escala, c = espacio.caja;
        // Letra mínima aplicada en el plano, antes de colocarlo: lo que al subir de alto se monta sobre
        // otro texto se corre ahí (colocarTextos.js), en vez de quedar encimado en la lámina.
        const hMin = letraMinima(m.x1 - m.x);
        const {primitivas: acomodadas} = letraMinimaSinEncimar(contenido.primitivas, hMin / s);
        const primitivas = transformar(acomodadas, (x, y) => [c.x + (x - e.x0) * s, c.y + (y - e.y0) * s], s, hMin);
        // Nada fuera del marco de su lámina (con 2 cm de holgura por el ancho estimado de los textos).
        const cd = cajaDibujo(primitivas), mf = lamina.marco, tol = 0.02 * Math.min(mf.x1 - mf.x, mf.y1 - mf.y);
        if (cd && (cd.x0 < mf.x - tol || cd.x1 > mf.x1 + tol || cd.y0 < mf.y - tol || cd.y1 > mf.y1 + tol)) fueraDeLamina.push(`${contenido.titulo ?? espacio.id} (${codigo})`);
        const estilo = /^cuadro/.test(espacio.tipo) ? "cuadro" : espacio.tipo === "portico" ? "portico" : "planta";
        const colocadas = mover(aplicarEstilo(primitivas, estilo));
        prim.push(...colocadas);
        // caja y origen (x' = x·s + origen, metros): para decir en qué plano cambió algo (agente/efectoDibujo.js).
        if (colocadas.length) secciones.push({titulo: contenido.titulo, tipo: espacio.tipo, lamina: codigo, entidades: colocadas.length, caja: cajaDibujo(colocadas), escala: s,
          origen: {x: c.x - e.x0 * s + O.x + extra.x, y: c.y - e.y0 * s + O.y + extra.y}});
        if (!espacio.titulado) continue;
        // origen: x' = x·s + origen (metros): con él, un punto marcado en la lámina vuelve a la planta.
        ubicaciones.push({titulo: contenido.titulo, lamina: codigo, espacio: espacio.id, escala: s, caja: cajaDibujo(colocadas),
          origen: {x: c.x - e.x0 * s + O.x + extra.x, y: c.y - e.y0 * s + O.y + extra.y}});
        // Tablas y detalles típicos sin dibujo a escala (empalmes y ganchos): "SIN ESCALA", como el ingeniero.
        const esc = contenido.sinEscala ? "SIN ESCALA" : `1/${Math.round(50 / s)}`;
        if (!contenido.sinEscala) escalas.add(esc);
        const pos = espacio.titulo;
        const titulo = tituloDeLamina(proyecto, contenido.titulo);
        const largo = anchoTexto(titulo, pos.alto);
        prim.push(...mover(aplicarEstilo([
          text(L.TITULO, [pos.x, pos.y], titulo, pos.alto, 0, "izq"),
          line(L.TITULO, [pos.x, pos.y - pos.alto * 0.35], [pos.x + largo, pos.y - pos.alto * 0.35]),
          text(L.TITULO, [pos.x, pos.y - pos.alto * 1.6], `${contenido.sinEscala ? "" : "ESC: "}${esc}`, pos.alto * 0.7, 0, "izq"),
        ])));
      }
    }
    const titulosLibres = [...lamina.titulos];
    for (const espacio of adaptativa ? [] : lamina.espacios) {
      const m = /^portico(\d+)$/.exec(espacio.id);
      const contenido = planos ? planos[espacio.id] : m ? deHoja[Number(m[1]) - 1]?.contenido : contenidos[espacio.id];
      if (!contenido || !espacio.caja) continue;
      const esPlano = !/^cuadro/.test(espacio.id);
      // Plantas a 1/25 (x2); pórticos a 1/50 (x1) y cuadros en unidades de lámina, como el expediente.
      const nominalEspacio = !esPlano ? 1 : /^portico/.test(espacio.id) ? 1 : nominal;
      // En los planos, ningún rótulo encima de otro (los cuadros ya van celda por celda).
      if (esPlano) separarTextos(contenido.primitivas);
      const {primitivas, escala} = encajar(contenido, {x0: espacio.caja.x, y0: espacio.caja.y, x1: espacio.caja.x1, y1: espacio.caja.y1}, nominalEspacio, espacio.ejes);
      // Capas y colores del despacho (estiloLaminas.js) según el tipo de plano.
      const colocadas = mover(aplicarEstilo(primitivas, !esPlano ? "cuadro" : /^portico/.test(espacio.id) ? "portico" : "planta"));
      prim.push(...colocadas);
      // Dónde quedó cada planta (para medirla contra la del ingeniero y para el visor).
      if (esPlano) ubicaciones.push({titulo: contenido.titulo, lamina: codigo, espacio: espacio.id, escala, caja: cajaDibujo(colocadas)});
      if (!esPlano) continue;
      const esc = `1/${Math.round(50 / escala)}`;
      escalas.add(esc);
      // Título: el de la plantilla más cercano bajo el espacio (subrayado como en el expediente).
      const cerca = titulosLibres.map((t, j) => ({t, j, d: Math.hypot(t.x - espacio.caja.x, (t.y - espacio.caja.y) * 2)})).sort((a, b) => a.d - b.d)[0];
      const pos = cerca ? cerca.t : {x: espacio.caja.x, y: espacio.caja.y - 0.6, alto: 0.25};
      if (cerca) titulosLibres.splice(cerca.j, 1);
      const titulo = tituloDeLamina(proyecto, contenido.titulo);
      const largo = anchoTexto(titulo, pos.alto);
      prim.push(...mover(aplicarEstilo([
        text(L.TITULO, [pos.x, pos.y], titulo, pos.alto, 0, "izq"),
        line(L.TITULO, [pos.x, pos.y - pos.alto * 0.35], [pos.x + largo, pos.y - pos.alto * 0.35]),
        text(L.TITULO, [pos.x, pos.y - pos.alto * 1.6], `ESC: ${esc}`, pos.alto * 0.7, 0, "izq"),
      ])));
    }
    // Rótulo: cada dato en su casilla, ajustado a su ancho (sin salirse ni encimarse).
    const valores = {
      ...datosRotulo,
      lamina: codigo, especialidad: "ESTRUCTURAS", escala: "INDICADA", fecha: `${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`,
      plano: `PLANO DE ${nombrePlano}${prefijoDeTitulo(proyecto) ? ` - ${prefijoDeTitulo(proyecto)}` : ""}`,
      ubicacion: [datosRotulo.region, datosRotulo.provincia, datosRotulo.distrito, datosRotulo.localidad].filter(Boolean).join(' / '),
      // El CUI va como último renglón del proyecto (su casilla original cae sobre el código de lámina).
      proyecto: `${datosRotulo.proyecto || proyecto}${datosRotulo.cui ? ` · CUI N° ${String(datosRotulo.cui).replace(/^CUI\s*N?°?\s*/i, "")}` : ""}`,
      cip: datosRotulo.cip ? `CIP N° ${String(datosRotulo.cip).replace(/^CIP\s*N?°?\s*/i, "")}` : "",
      cipRevisor: datosRotulo.cipRevisor ? `CIP N° ${String(datosRotulo.cipRevisor).replace(/^CIP\s*N?°?\s*/i, "")}` : "",
      // Lo dibujó el agente (propuesta) salvo que el despacho diga quién; la revisión, la que indiquen.
      dibujante: datosRotulo.dibujante || "AGENTE NOVACAD (PROPUESTA)",
      // Revisión: la que indique el despacho; si no, el número de cambios del cuadro de revisiones (0: emisión inicial).
      revision: datosRotulo.revision || String(revisiones.length),
      cui: "",
      codigos: [datosRotulo.codigoLocal && `CÓD. LOCAL ${datosRotulo.codigoLocal}`, datosRotulo.codigoModular && `CÓD. MODULAR ${datosRotulo.codigoModular}`].filter(Boolean).join(" · "),
    };
    for (const campo of lamina.rotulo) {
      const max = campo.campo === "plano" || campo.campo === "proyecto" ? Math.max(campo.lineas, 3) : campo.lineas;
      // En la capa (y color) del dato en el expediente: NCAMINO1, CAPA8, ".".
      prim.push(...mover(textoEnCasilla(campo, valores[campo.campo], {max, capa: campo.capa ?? L.LAMINA})));
    }
    // Títulos de la plantilla que quedaron sin plano (espacio vacío, p. ej. la copia de pórticos
    // con un solo pórtico): su símbolo de título no se copia (quedaba suelto en la lámina).
    const sinUsar = titulosLibres.map((t) => ({x: t.x - 1.35, y: t.y - 1.1, x1: t.x + 0.02, y1: t.y + 0.35}));
    // Solo marco y rótulo: se excluye todo lo de adentro salvo la esquina del rótulo.
    const interior = soloMarco ? interiorSinRotulo(lamina) : [];
    if (copia) copias.push({desplazamiento: {x: O.x + extra.x, y: O.y + extra.y}, marco: lamina.marco, excluir: [...sinUsar, ...interior]});
    else if (!adaptativa) excluirPlantilla.push(...sinUsar);
    laminas.push({codigo, plano: nombrePlano});
  });

  // Cortes adaptados en el lugar de los de la plantilla (que ya no se copian).
  if (!adaptativa) for (const c of cortesColocados) { prim.push(...mover(c.primitivas)); excluirPlantilla.push(c.lugar.zona); }
  const avisos = [...dp.avisos, ...cim.avisos, ...(paquete?.avisos ?? []), ...avisosSotano];
  // Despiece de vigas (anclaje que la columna no da, bastones más largos que la varilla, sin zona de empalme).
  const avisosDespiece = [...new Set(porticos.flatMap((p) => p.despiece?.avisos ?? []))];
  if (avisosDespiece.length) avisos.push(`Despiece de vigas (revísalo): ${avisosDespiece.slice(0, 4).join(" ")}${avisosDespiece.length > 4 ? ` Hay ${avisosDespiece.length - 4} aviso(s) más.` : ""}`);
  if (disenosCuadro.size) avisos.push(`Cuadro de columnetas con el diseño E.070 (Art. 27) de ${disenosCuadro.size} tipo(s).${chicas.size ? ` Columnetas más chicas que las que pide la E.070: ${[...chicas].slice(0, 6).join("; ")}. Agrándalas o corrige la planta (densidad y resistencia) y vuelve a verificar.` : ""}`);
  if (adaptativa && (cc.cortes?.length ?? 0) > cortesAdaptados.length) avisos.push('Los cortes sin una referencia adaptable quedan pendientes; no copié detalles fijos de otro módulo.');
  // Al ingeniero solo lo que pide una acción suya (área abierta, baja confianza, criterio sin
  // confirmar). El estado interno del aprendizaje geométrico queda en revisionInterna.
  const revisionInterna = [...(Array.isArray(estructura.avisosRevision) ? estructura.avisosRevision : [])];
  if (estructura.geometriaAdaptada === true && estructura.casoAprendido && estructura.patronGeometrico) {
    avisos.push(`Patrón geométrico validado aplicado desde ${estructura.casoAprendido} con confianza ${Math.round(Number(estructura.confianzaGeometria) * 100)} %; la salida conserva ejes y dimensiones del plano abierto.`);
  } else revisionInterna.push(estructura.motivoLimite ?? "Sin adaptación geométrica aprendida: el dibujo sale de la arquitectura leída y los criterios.");
  avisos.push(...revisionInterna.filter((a) => /área abierta|no clasificad|baja confianza|último nivel lleva losa/i.test(a)));
  if (iPorticos < 0 && porticos.length) avisos.push("La plantilla no tiene espacio para pórticos.");
  if (similares.length) avisos.push(`Pórticos iguales dibujados una sola vez: ${similares.join("; ")}.`);
  if (nNiveles > 1 && fuenteNiveles !== "visible") avisos.push(fuenteNiveles === "capa oculta"
    ? `Los niveles (NPT +${[...entrepisos, altura].map((z) => z.toFixed(2)).join(", +")}) los tomé de capas apagadas de la arquitectura: confírmalos.`
    : `La arquitectura no rotula los NPT de los niveles superiores: supuse +${[...entrepisos, altura].map((z) => z.toFixed(2)).join(", +")} (altura del 1er nivel). Dímelos para corregir.`);
  const vigasMal = [...new Set(plantasLosa.flatMap((x) => x.modelo?.vigas ?? []).filter((v) => v.armado && !v.armado.cumple).map((v) => `eje ${v.eje} ${v.entre.join("–")} (${v.b.toFixed(2)}x${v.h.toFixed(2)}): ${v.armado.avisos.join(", ")}`))];
  for (const [k2, extra] of Object.entries(peralteExtra)) avisosVigas.push(`V(${k2}) a ${(Number(k2.split("x")[1]) + extra).toFixed(2)} m`);
  if (avisosVigas.length) avisos.push(`Peralté vigas que no cumplían con la sección de la regla: ${avisosVigas.join(", ")}. Confírmalo con la arquitectura (altura libre).`);
  // Columnas por debajo del mínimo de un pórtico (E.060 21.6.1.2: lado menor ≥ 250 mm): si son columnas de
  // confinamiento de albañilería, su mínimo es otro (E.070 20.5: peralte ≥ 15 cm). El ingeniero decide.
  const chicasCol = new Map();
  for (const c of lectura.columnas ?? []) {
    if (c.clase === "placa" || !c.tipo || !(Math.min(c.b, c.h) < 0.25 - 1e-9)) continue;
    if (!chicasCol.has(c.tipo)) chicasCol.set(c.tipo, `${c.tipo} ${Math.max(c.b, c.h).toFixed(2)}×${Math.min(c.b, c.h).toFixed(2)}`);
  }
  if (chicasCol.size) avisos.push(`Columnas con lado menor de 0.25 m (${[...chicasCol.values()].slice(0, 5).join(", ")}${chicasCol.size > 5 ? "…" : ""}): no sirven como columnas de pórtico (E.060 21.6.1.2). Si son de confinamiento de albañilería, el mínimo es 15 cm de peralte (E.070 20.5): confírmame cuál es.`);
  // Estribos del cuadro contra E.060 21.6.4, con la varilla que lleva cada columna (las placas van por 21.9.7).
  const estribosMal = avisoEstribosColumnas((cuadrosSeparados ?? [cuadro]).flatMap((q) => q.filas ?? []), lectura.columnas ?? []);
  if (estribosMal) avisos.push(estribosMal);
  const vigasCortas = [...new Set(plantasLosa.flatMap((x) => x.modelo?.vigas ?? []).filter((v) => v.armado?.corto).map((v) => `eje ${v.eje} ${v.entre.join("–")}: ${v.armado.observaciones.join(", ")}`))];
  if (vigasCortas.length) avisos.push(`Tramos de viga demasiado cortos para el pórtico (revísalos): ${vigasCortas.slice(0, 3).join("; ")}${vigasCortas.length > 3 ? `; y ${vigasCortas.length - 3} más` : ""}.`);
  if (vigasMal.length) avisos.push(`Vigas que NO cumplen: ${vigasMal.slice(0, 4).join("; ")}${vigasMal.length > 4 ? `; y ${vigasMal.length - 4} tramo(s) más` : ""}. Cambia la sección antes de usarla.`);
  if (sinArmado.length) avisos.push(`Viguetas sin armado posible con ese espesor (${sinArmado.join("; ")}): aumenta el espesor de la losa o agrega una viga; en el plano dice «ACERO POR DEFINIR».`);
  if (!sinLosa && nNiveles > 1 && !CARGA_VIVA[categoriaUso]) avisos.push(`Sin la categoría de uso diseñé las viguetas con CV = ${CARGA_VIVA.C} kg/m² (vivienda): indícala en ▤ Datos del proyecto.`);
  if (ejesMetalicos.size) avisos.push(`En los ejes ${[...ejesMetalicos].join(", ")} la cubierta salva ${CRITERIOS.cubiertaMetalicaDesde} m o más: la resuelve la estructura metálica, que no está diseñada en estas láminas.`);
  if (sinCimiento) avisos.push("Sin cimiento corrido, como lo pediste: el plano, sus cortes y su metrado no lo llevan. Falta definir dónde apoyan los muros de albañilería.");
  else if (!cc.tramos) avisos.push("No encontré muros sobre los ejes: el plano de cimiento corrido quedó sin cimientos.");
  return {
    desplazamiento: O, copias, excluirPlantilla, primitivas: prim, laminas, proyecto, avisos: [...avisos, ...(fueraDeLamina.length ? [`Se sale del marco de la lámina: ${fueraDeLamina.join("; ")}. Revísalo antes de entregar.`] : [])], revisionInterna, ubicaciones, fueraDeLamina,
    usarPlantilla: !adaptativa, formato: paquete?.formato ?? null, secciones,
    // Para la copia de la plantilla: parámetros sísmicos del proyecto en lugar de los del expediente.
    textosPlantilla: dp.textos,
    zona: {x0: zona.x0 + O.x, y0: zona.y0 + O.y, x1: zona.x1 + O.x, y1: zona.y1 + O.y},
    resumen: {
      cimentacion: cim.tipo === "platea" ? "platea" : `${cim.zapatas.length} zapatas`,
      hz: cim.peralte, hzs: cim.peraltes?.length ? cim.peraltes : [cim.peralte], df: cim.df, sismo: dp.sismo,
      cimientoCorrido: cc.tramos, anchoCimiento: cc.ancho,
      aligerado: sinLosa ? null : {espesor: ali.espesor, viguetas: ali.viguetas, vigas: ali.vigas, panos: ali.panos?.length},
      losas: losasDibujadas,
      columnetas: cuadroCtas?.filas?.map((f) => `${f.codigo} ${f.refuerzo}`),
      rotulo: Object.keys(datosRotulo).filter((k2) => datosRotulo[k2]),
      porticos: dibujados.map(nombreDe), porticosSimilares: Object.fromEntries(dibujados.map((i) => [nombreDe(i), representante.get(i)])), altura, niveles: nNiveles, entrepisos, losaTecho,
      techo: cumbrera ? {pendiente, cumbrera: Math.max(...porticos.map((p) => p.cumbrera ?? 0))} : null,
      columnas: cuadro.filas, escalas: [...escalas],
    },
    // Pórticos en coordenadas locales (x desde la primera columna, y desde ±0.00), sin ubicar en
    // la lámina: para compararlos con los del ingeniero (evaluar-porticos.mjs).
    // Con biblioteca: la pieza usada y el dibujo del generador (para medir con y sin ella).
    // Detalles (cortes de cimiento, escalera, cuadros) en coordenadas locales: metros (cortes y
    // escalera) o unidades de lámina (cuadros); con biblioteca, la pieza usada y el dibujo del generador.
    detallesLocales,
    // Muros candidatos de la cimentación (rasgos, regla y si se dibujaron): para aprender de las
    // correcciones del ingeniero (aprender_correcciones).
    candidatosMuro: cim.candidatosMuro ?? [],
    porticosLocales: porticos.map((p) => ({eje: p.modelo?.eje, titulo: p.contenido?.titulo, primitivas: p.contenido?.primitivas ?? [], geometria: p.geometria ?? null, ...(p.biblioteca ? {biblioteca: p.biblioteca, generador: p.generador?.primitivas ?? []} : {})})),
    // Modelo estructural de lo dibujado: de aquí sale el metrado (metrado/metrado.js).
    modelo: {
      proyecto, niveles: nNiveles, entrepisos, techo: altura, losaTecho: sinLosa ? false : losaTecho,
      escalera,
      planos: [cim.contenido.titulo, cc.contenido.titulo, ...(sinLosa ? [] : [ali.contenido.titulo]), ...extras.map((c) => c.titulo)],
      cimentacion: {tipo: cim.tipo, hz: cim.peralte, df: cim.df, fuentes: {hz: fuenteDe("hz"), df: fuenteDe("df")}, ...cim.modelo},
      cimientoCorrido: {ancho: cc.ancho, ...cc.modelo}, muroPorNivel,
      columnas: lectura.columnas.map((c) => ({tipo: c.tipo, eje: c.eje, b: c.b, h: c.h, area: c.area, forma: c.forma, clase: c.clase, perimetro: perimetroDe(c.contorno)})),
      refuerzoColumnas: cuadro.filas.map((f) => ({tipo: f.tipo, refuerzo: f.refuerzo, ...(f.verificado ? {verificado: f.verificado} : {})})),
      // Columnetas con el eje y el alto real del pórtico donde se dibujaron (bajo el techo
      // inclinado); las que no caen en un pórtico quedan sin alto (el metrado usa el del muro).
      columnetas: (lectura.columnetas ?? []).map((c) => {
        const enPortico = porticos.flatMap((p) => p.modelo?.columnetas ?? []).find((x) => x.columneta === c);
        // Refuerzo del tipo en el cuadro (diseño E.070 si se aplicó): el metrado lo usa.
        const fila = cuadroCtas?.filas?.find((f) => f.codigo === c.codigo && f.diseno);
        return {codigo: c.codigo, b: c.b, h: c.h, eje: enPortico ? porticos.find((p) => p.modelo?.columnetas.includes(enPortico)).modelo.eje : null, alto: enPortico?.alto ?? null, juntoVentana: Boolean(enPortico?.juntoVentana),
          ...(fila ? {diseno: {barras: fila.barras, barra: fila.barra, estribo: fila.estribo, distribucion: fila.distribucion}} : {})};
      }),
      vsa: porticos.flatMap((p) => (p.modelo?.vsa ?? []).map((v) => ({...v, eje: p.modelo.eje}))),
      // Solera del diseño E.070 (la mayor de los muros diseñados): el metrado de viguetas de amarre la usa.
      ...(estructura.disenoConfinamientos?.length ? {soleraE070: estructura.disenoConfinamientos.map((d) => d.piso1.solera).reduce((m, x) => (!m || x.As > m.As ? x : m), null)} : {}),
      dinteles: porticos.flatMap((p) => (p.modelo?.dinteles ?? []).map((v) => ({...v, eje: p.modelo.eje}))),
      cubierta: cumbrera ? {pendiente, cumbrera: Math.max(...porticos.map((p) => p.cumbrera ?? 0)), alero: CRITERIOS.aligerado.alero,
        // Techo de la arquitectura (para el modelo de análisis): recta de la cumbrera en planta (metros),
        // pendiente de cada faldón y el eje donde se apoya.
        ...(dosAguas && techoPortico ? {linea: techoPortico.linea, pendientes: techoPortico.pendientes, ejeCumbrera: techoPortico.eje, nivelCumbrera: techoPortico.H, fuente: "cortes de la arquitectura"} : techoDePorticos(porticos, cumbrera))} : null,
      vigas: ali.modelo?.vigas ?? [],
      losa: ali.modelo?.losa ?? null,
      plantas: [...plantasLosa, ...plantasSotano].filter((x) => x.modelo).map((x) => ({niveles: x.niveles, losas: x.losas, vigas: x.modelo.vigas ?? [], losa: x.modelo.losa ?? null, ...(x.nombre ? {nombre: x.nombre} : {})})),
      // Niveles bajo tierra con su cota y perímetro, y el muro de sótano: el metrado los usa.
      ...(muroS ? {sotanos: sotanos.map((s) => ({nombre: s.nombre, tipo: s.tipo, nivel: s.nivel, cota: s.cota, fuenteCota: s.fuenteCota, ...(s.porConfirmar ? {porConfirmar: true} : {}), perimetro: s.perimetro ?? null,
        losa: plantasSotano.find((x) => x.nombre === `Techo del ${s.nombre.toLowerCase()}`)?.modelo?.losa?.maciza > 0 ? "maciza" : "aligerada"})),
        muroSotano: {espesor: muroS.espesor, capas: muroS.capas, vertical: muroS.vertical, horizontal: muroS.horizontal, alturas: muroS.alturas, alto: muroS.alto, porVerificar: true, fuentes: muroS.fuentes}} : {}),
      vigaPeralte: vigaTipo.h,
    },
  };
}

// Zonas de una lámina de la plantilla que no son marco ni rótulo (para copiar solo esos dos).
function interiorSinRotulo(lamina) {
  const m = lamina.marco, r = lamina.rotulo ?? [];
  const rx0 = Math.min(...r.map((c) => c.x)) - 1.6, ry1 = Math.max(...r.map((c) => c.y)) + 1.2;
  const g = 0.35;
  return [
    {x: m.x + g, y: ry1, x1: m.x1 - g, y1: m.y1 - g},
    {x: m.x + g, y: m.y + g, x1: rx0, y1: ry1},
  ];
}

const perimetroDe = (pts = []) => pts.reduce((s, p, i) => s + Math.hypot(pts[(i + 1) % pts.length].x - p.x, pts[(i + 1) % pts.length].y - p.y), 0);

// Cumbrera supuesta: recta por el centro de las columnas, en la dirección del lado largo.
// Techo a dos aguas tal como quedó dibujado en los pórticos (sin perfil en los cortes): la recta de la
// cumbrera de la losa, su nivel y la pendiente del faldón (de la cara interior de la columna a la
// cumbrera, la que dibuja el pórtico). Así el modelo de análisis tiene el mismo techo que las láminas.
function techoDePorticos(porticos, cumbrera) {
  const p = porticos.find((x) => x.geometria?.xCumbrera != null && x.geometria?.cumbrera > x.geometria?.techo);
  if (!p || !cumbrera?.a || !cumbrera?.d) return {};
  const g = p.geometria, iL = g.ejes[0].s1, iR = g.ejes.at(-1).s0;
  const sL = (g.cumbrera - g.techo) / Math.max(0.3, g.xCumbrera - iL), sR = (g.cumbrera - g.techo) / Math.max(0.3, iR - g.xCumbrera);
  const s = Math.round(((sL + sR) / 2) * 10000) / 10000;
  const l = Math.hypot(cumbrera.d.x, cumbrera.d.y) || 1;
  return {linea: {a: cumbrera.a, d: {x: cumbrera.d.x / l, y: cumbrera.d.y / l}}, pendientes: {neg: s, pos: s}, ejeCumbrera: null,
    nivelCumbrera: Math.max(...porticos.map((x) => x.geometria?.cumbrera ?? 0)), fuente: "pórticos dibujados"};
}

// Viga cumbrera en la planta del techo: banda y rótulo entre las columnas extremas de cada bloque (no cruza la
// junta) y su largo al modelo que se metra. Si ya hay una viga de eje en esa línea, esa es la cumbrera.
function agregarCumbrera(plano, planta, base, cumbrera, viga) {
  if (!plano?.modelo?.vigas || !cumbrera.a || !cumbrera.d) return;
  const l = Math.hypot(cumbrera.d.x, cumbrera.d.y) || 1, d = {x: cumbrera.d.x / l, y: cumbrera.d.y / l}, n = {x: -d.y, y: d.x};
  const m = planta !== base ? desplazamientoPorEjes(base.ejes, planta.ejes) : {x: 0, y: 0};
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const t = pr({x: cumbrera.a.x + m.x, y: cumbrera.a.y + m.y}, n), h = plano.contenido.h, nuevas = [];
  for (const {columnas, ejes} of lecturasPorBloque(planta)) {
    const pts = columnas.flatMap((c) => c.contorno ?? []);
    if (columnas.length < 2 || t <= Math.min(...pts.map((p) => pr(p, n))) + 0.3 || t >= Math.max(...pts.map((p) => pr(p, n))) - 0.3) continue;
    const enEje = ejes.some((e) => {
      const q = {x: e.q.x - e.p.x, y: e.q.y - e.p.y}, le = Math.hypot(q.x, q.y) || 1;
      return Math.abs(pr(q, d)) / le > 0.98 && Math.abs(pr(e.p, n) - t) < viga.b && columnas.filter((c) => c.eje.split("/").includes(e.nombre)).length >= 2;
    });
    if (enEje) continue;
    const s0 = Math.min(...pts.map((p) => pr(p, d))), s1 = Math.max(...pts.map((p) => pr(p, d)));
    const en = (s, w = 0) => ({x: d.x * s + n.x * (t + w), y: d.y * s + n.y * (t + w)});
    let ang = (Math.atan2(d.y, d.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180; else if (ang <= -90) ang += 180;
    // Los bordes se interrumpen en los rótulos que cruzan (paños, vigas): un texto tachado no se lee.
    const cajas = cajasDeTextos(plano.contenido.primitivas).map((c) => {
      const q = [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]].map(([x, y]) => ({x, y}));
      return {s0: Math.min(...q.map((p) => pr(p, d))), s1: Math.max(...q.map((p) => pr(p, d))), w0: Math.min(...q.map((p) => pr(p, n))) - t, w1: Math.max(...q.map((p) => pr(p, n))) - t};
    });
    const aire = h * 0.12, xy = (s, w) => { const p = en(s, w); return [p.x, p.y]; };
    for (const w of [viga.b / 2, -viga.b / 2]) {
      let desde = s0;
      for (const c of cajas.filter((c) => c.w0 - aire < w && c.w1 + aire > w && c.s1 > s0 && c.s0 < s1).sort((p, q) => p.s0 - q.s0)) {
        if (c.s0 - aire > desde + 0.02) nuevas.push(line(L.VIGAS, xy(desde, w), xy(c.s0 - aire, w)));
        desde = Math.max(desde, c.s1 + aire);
      }
      if (s1 > desde + 0.02) nuevas.push(line(L.VIGAS, xy(desde, w), xy(s1, w)));
    }
    nuevas.push(line(L.VIGAS, xy(s0, -viga.b / 2), xy(s0, viga.b / 2)), line(L.VIGAS, xy(s1, -viga.b / 2), xy(s1, viga.b / 2)));
    // Rótulo dentro de la viga (especialista, 09/12: nombre de la viga dentro), en el sitio libre más cercano al centro.
    const hr = h * 0.36, medio = "VCUMBRERA".length * hr * 0.4;
    const lineas = segmentosDeLineas(plano.contenido.primitivas).map(([p, q]) => [p, q].map(([x, y]) => ({s: pr({x, y}, d), w: pr({x, y}, n) - t})));
    const cruza = (s) => lineas.some(([p, q]) => {
      for (let i = 0, k = Math.max(1, Math.ceil(Math.hypot(q.s - p.s, q.w - p.w) / (hr * 0.5))); i <= k; i++) {
        if (Math.abs(p.s + ((q.s - p.s) * i) / k - s) < medio && Math.abs(p.w + ((q.w - p.w) * i) / k) < hr * 0.6) return true;
      }
      return false;
    });
    const libre = (s) => !cajas.some((c) => c.s1 > s - medio && c.s0 < s + medio && c.w1 > -hr * 0.6 && c.w0 < hr * 0.6) && !cruza(s);
    const sitios = Array.from({length: 41}, (_, i) => (s0 + s1) / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (s1 - s0) / 44);
    nuevas.push(text(L.VIGAS, xy(sitios.find(libre) ?? (s0 + s1) / 2, 0), "VCUMBRERA", hr, Math.round(ang * 10) / 10));
    plano.modelo.vigas.push({tipo: "VCUMBRERA", eje: "", b: viga.b, h: viga.h, largo: s1 - s0});
  }
  plano.contenido.primitivas.push(...nuevas);
}

function cumbreraAlCentro(lectura) {
  const pts = (lectura.columnas ?? []).flatMap((c) => c.contorno ?? []);
  if (pts.length < 3) return null;
  const u = direccionPrincipal(lectura.ejes), v = {x: -u.y, y: u.x};
  const pr = (p, e) => p.x * e.x + p.y * e.y;
  const [u0, u1] = [Math.min(...pts.map((p) => pr(p, u))), Math.max(...pts.map((p) => pr(p, u)))];
  const [v0, v1] = [Math.min(...pts.map((p) => pr(p, v))), Math.max(...pts.map((p) => pr(p, v)))];
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const a = {x: u.x * cu + v.x * cv, y: u.y * cu + v.y * cv};
  return {a, d: u1 - u0 >= v1 - v0 ? u : v, supuesta: true};
}
