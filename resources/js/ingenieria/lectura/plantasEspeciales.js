// Plantas y ambientes que no son un piso corriente y que la arquitectura trae: papel y nivel de cada vista
// (azotea, techo, cisterna, sótano…), cisternas y cuartos de bombas, graderías y el piso sobre un semisótano.
//
// Reglas generales, no de un proyecto: el papel sale del título; el nivel, del N.P.T. escrito dentro de la
// planta; el contorno, de las líneas que cierran el ambiente alrededor de su rótulo. Lo que el dibujo no trae
// queda en null con su `motivo`; nada se completa con una medida supuesta.
// Unidades: las del dibujo en la entrada; metros en la salida (k = unidades por metro).

import {textoPlano} from "./lectorPlano.js";
import {nivelBajoTierraDeTitulo} from "./nivelesBajoTierra.js";

const limpio = (s) => textoPlano(String(s ?? "")).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const redondo = (v) => Math.round(v * 1000) / 1000;
const NPT = /N\.?\s*P\.?\s*T\.?\s*[=:.]?\s*([-+−–]?)\s*(\d+(?:[.,]\d+)?)/i;
export function nptDeTexto(texto) {
  const m = NPT.exec(String(texto ?? ""));
  const v = m ? redondo(Number(m[2].replace(",", ".")) * (/[-−–]/.test(m[1]) ? -1 : 1)) : null;
  // Tres cifras enteras es la cota sobre el nivel del mar, no el nivel de la obra.
  return v !== null && Math.abs(v) < 100 ? v : null;
}
const masRepetido = (valores) => {
  const cuenta = new Map();
  for (const v of valores) cuenta.set(v, (cuenta.get(v) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
};
const enCaja = (c, p, m = 0) => p.x >= c.x0 - m && p.x <= c.x1 + m && p.y >= c.y0 - m && p.y <= c.y1 + m;

const ORDINAL = {PRIMER: 1, PRIMERO: 1, SEGUNDO: 2, SEGUNDA: 2, TERCER: 3, TERCERO: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6, SETIMO: 7, SEPTIMO: 7, OCTAVO: 8, NOVENO: 9, DECIMO: 10};
// Pisos que nombra un título: «2° - 8° NIVEL» → {desde: 2, hasta: 8}; «PRIMER NIVEL» → {desde: 1, hasta: 1}.
export function pisosDeTitulo(titulo) {
  const t = limpio(titulo), n = [];
  for (const m of t.matchAll(/\b(PRIMERO?|SEGUND[OA]|TERCERO?|CUARTO|QUINTO|SEXTO|SEP?TIMO|OCTAVO|NOVENO|DECIMO)\b(?! DE )/g)) n.push(ORDINAL[m[1]]);
  for (const m of t.matchAll(/\b(\d{1,2})\s*(?:°|º|ER|DO|RO|TO|MO|VO|NO)(?=\W|$)/g)) n.push(Number(m[1]));
  for (const m of t.matchAll(/\b(?:NIVEL|PISO)\s*(?:N[°º]?\s*)?(\d{1,2})\b/g)) n.push(Number(m[1]));
  return n.length ? {desde: Math.min(...n), hasta: Math.max(...n)} : null;
}

// Papel de una vista por su título.
export function papelDeTitulo(titulo) {
  const t = limpio(titulo);
  if (/CIMENTACI|ZAPATA/.test(t)) return "cimentacion";
  if (/BOMBAS?\b/.test(t)) return "cuarto de bombas";
  if (/TANQUE ELEVADO/.test(t)) return /\bTECHO/.test(t) ? "techo" : "tanque elevado";
  if (/CISTERNA/.test(t)) return "cisterna";
  if (/\bLOSA (?!DEPORTIVA)|ALIGERAD/.test(t)) return "losa";
  const bajo = nivelBajoTierraDeTitulo(t);
  if (bajo) return bajo.tipo;
  if (/AZOTEA/.test(t)) return "azotea";
  if (/\bTECHOS?\b|COBERTURA|CUBIERTA/.test(t)) return "techo";
  if (/TRIBUNA|GRADERIA/.test(t)) return "tribuna";
  return "piso";
}

// Papel y nivel de cada vista de detectarVistas: [{vista, titulo, caja, k, papel, pisos, nivel, motivoNivel?,
// transitable}]. nivel = N.P.T. que más se repite dentro de la planta. transitable: la planta de techo o azotea
// tiene piso terminado (N.P.T.) y no solo la cota de la cobertura.
export function papelesDeVistas({items = [], vistas = [], k = () => 1} = {}) {
  const textos = items.filter((t) => t.tipo === "texto" && t.centro);
  return vistas.map((vista) => {
    const papel = papelDeTitulo(vista.titulo), dentro = textos.filter((t) => enCaja(vista.caja, t.centro));
    const nivel = masRepetido(dentro.map((t) => nptDeTexto(t.texto)).filter((v) => v !== null));
    return {
      vista, titulo: vista.titulo, caja: vista.caja, k: k(vista), papel, pisos: pisosDeTitulo(vista.titulo), nivel,
      ...(nivel === null ? {motivoNivel: "la planta no lleva N.P.T. escrito"} : {}),
      ...(/techo|azotea/.test(papel) ? {transitable: papel === "azotea" || nivel !== null} : {}),
    };
  });
}

// ---- Cisterna, cuarto de bombas y tanque elevado ----
const papelDeRotulo = (texto) => {
  const t = limpio(texto).replace(/[.:]+$/, "");
  if (/^(?:CUARTO|CTO\.?|CASETA) DE BOMBAS?$/.test(t)) return "cuarto de bombas";
  if (/^TANQUE ELEVADO$/.test(t)) return "tanque elevado";
  if (/^(?:TANQUE |(?:CUARTO|CTO\.?) DE )?CISTERNA(?: (?:DE )?(?:AGUA|ACI|CONTRA INCENDIOS?).*)?$/.test(t)) return "cisterna";
  return null;
};
const CAPA_AJENA = /indicador|text|cota|dim|eje|proy|corte|mobil|mueble|achur|hatch/i;
const area = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const dentroDe = (P, p) => { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < (P[j].x - P[i].x) * (p.y - P[i].y) / (P[j].y - P[i].y) + P[i].x) d = !d; return d; };

// Contorno interior del ambiente que rodea al punto p (metros) y espesor del muro que lo cierra. Primero el
// polígono cerrado más chico que lo contiene; si no, el rectángulo cuyos cuatro lados están dibujados en al
// menos el 60 % de su largo. Si junto al rótulo va el área («12.04 m²»), manda el que la cumple.
const ALCANCE = 14, LADO_MIN = 1, AREA_MIN = 2, CUBIERTO = 0.6;
function contornoDelAmbiente(trazos, p, areaEscrita) {
  const cumple = (a) => areaEscrita !== null && Math.abs(a - areaEscrita) <= 0.05 * areaEscrita;
  const cerrados = trazos.filter((t) => t.cerrada && t.puntos.length >= 4 && dentroDe(t.puntos, p)).map((t) => ({P: t.puntos, a: area(t.puntos)}))
    .filter((c) => c.a >= AREA_MIN && c.a <= ALCANCE * ALCANCE).sort((a, b) => a.a - b.a);
  const V = new Map(), H = new Map();
  const poner = (m, pos, a, b) => { const c = Math.round(pos * 100); (m.get(c) ?? m.set(c, []).get(c)).push([Math.min(a, b), Math.max(a, b)]); };
  for (const t of trazos) for (let i = 0; i < t.puntos.length - (t.cerrada ? 0 : 1); i++) {
    const a = t.puntos[i], b = t.puntos[(i + 1) % t.puntos.length];
    if (Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) >= 0.2) poner(V, a.x, a.y, b.y);
    else if (Math.abs(a.y - b.y) < 0.01 && Math.abs(a.x - b.x) >= 0.2) poner(H, a.y, a.x, b.x);
  }
  const cubre = (m, c, a, b) => {
    const tr = [-1, 0, 1].flatMap((d) => m.get(c + d) ?? []).map(([q, r]) => [Math.max(q, a), Math.min(r, b)]).filter(([q, r]) => r > q).sort((q, r) => q[0] - r[0]);
    let s = 0, h = a; for (const [q, r] of tr) { if (r > h) { s += r - Math.max(q, h); h = r; } } return s / (b - a);
  };
  const lista = (m, pos, signo, u) => [...m].filter(([c, tr]) => signo * (c / 100 - pos) > 0.1 && tr.reduce((s, [a, b]) => s + b - a, 0) >= 0.6 && tr.some(([a, b]) => a < u + 4 && b > u - 4)).map(([c]) => c).sort((a, b) => signo * (a - b)).slice(0, 12);
  const [I, D, B, T] = [lista(V, p.x, -1, p.y), lista(V, p.x, 1, p.y), lista(H, p.y, -1, p.x), lista(H, p.y, 1, p.x)];
  const rects = [];
  for (const i of I) for (const d of D) if (d - i >= 100 * LADO_MIN) for (const b of B) for (const t of T) {
    if (t - b < 100 * LADO_MIN) continue;
    const a = (d - i) * (t - b) / 1e4;
    if (a < AREA_MIN) continue;
    const [x0, x1, y0, y1] = [i / 100, d / 100, b / 100, t / 100];
    if (cubre(V, i, y0, y1) < CUBIERTO || cubre(V, d, y0, y1) < CUBIERTO || cubre(H, b, x0, x1) < CUBIERTO || cubre(H, t, x0, x1) < CUBIERTO) continue;
    rects.push({P: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], a, r: [x0, y0, x1, y1]});
  }
  rects.sort((a, b) => a.a - b.a);
  const elegido = [...cerrados, ...rects].filter((c) => cumple(c.a)).sort((a, b) => Math.abs(a.a - areaEscrita) - Math.abs(b.a - areaEscrita))[0] ?? cerrados[0] ?? rects[0];
  if (!elegido) return null;
  // Espesor: el siguiente contorno paralelo hacia afuera, 0.10–0.45 m, igual en al menos dos lados.
  let espesor = null;
  const xs = elegido.P.map((q) => q.x), ys = elegido.P.map((q) => q.y), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // cubre admite ±1 cm: la primera distancia que toca queda 1 cm corta; la buena es la siguiente si también toca.
  const afuera = (m, pos, signo, a, b) => {
    const toca = (e) => cubre(m, Math.round(pos * 100) + signo * e, a, b) >= CUBIERTO;
    for (let e = 10; e <= 45; e++) if (toca(e)) return (toca(e + 1) ? e + 1 : e) / 100;
    return null;
  };
  const lados = [afuera(V, x0, -1, y0, y1), afuera(V, x1, 1, y0, y1), afuera(H, y0, -1, x0, x1), afuera(H, y1, 1, x0, x1)].filter((e) => e !== null);
  for (const e of lados) if (lados.filter((o) => Math.abs(o - e) <= 0.02).length >= 2) { espesor = e; break; }
  return {contorno: elegido.P.map((q) => ({x: redondo(q.x), y: redondo(q.y)})), area: elegido.a, espesor, porArea: cumple(elegido.a)};
}

// Cisternas, cuartos de bombas y tanques elevados que rotula la arquitectura, uno por vista y papel. Fuera de
// las vistas con ejes (`vista: null`) solo cuentan los rótulos de papeles que ninguna vista trae.
export function cisternasDeArquitectura({items = [], vistas = [], k = () => 1} = {}) {
  const textos = items.filter((t) => t.tipo === "texto" && t.centro), salida = [];
  const mirar = (rotulo, papel, vista) => {
    const kv = vista ? k(vista) : k(vistas[0] ?? {radio: 0}), p = {x: rotulo.centro.x / kv, y: rotulo.centro.y / kv};
    const lejos = {x0: rotulo.centro.x - ALCANCE * kv, x1: rotulo.centro.x + ALCANCE * kv, y0: rotulo.centro.y - ALCANCE * kv, y1: rotulo.centro.y + ALCANCE * kv};
    const trazos = items.filter((t) => t.puntos?.length >= 2 && !CAPA_AJENA.test(t.capa ?? "") && t.puntos.some((q) => enCaja(lejos, q))).map((t) => ({cerrada: Boolean(t.cerrada), puntos: t.puntos.map((q) => ({x: q.x / kv, y: q.y / kv}))}));
    const cerca = textos.filter((t) => Math.hypot(t.centro.x / kv - p.x, t.centro.y / kv - p.y) <= 1.5);
    const areas = cerca.map((t) => /^\s*(\d{1,3}[.,]\d{2})\s*(?:M2|M²)?\s*$/i.exec(textoPlano(t.texto))?.[1]).filter(Boolean).map((a) => Number(a.replace(",", ".")));
    const amb = contornoDelAmbiente(trazos, p, areas.find((a) => a >= AREA_MIN) ?? null);
    const enAmb = amb ? textos.filter((t) => dentroDe(amb.contorno, {x: t.centro.x / kv, y: t.centro.y / kv})) : cerca;
    const motivo = [];
    let fondo = masRepetido(enAmb.map((t) => nptDeTexto(t.texto)).filter((v) => v !== null)), fuenteFondo = "";
    if (fondo === null) {
      // El mismo ambiente rotulado en otra planta, corte o elevación, con su N.P.T. al lado.
      const junto = textos.filter((t) => papelDeRotulo(t.texto) === papel).flatMap((r) => textos.filter((t) => Math.hypot(t.centro.x - r.centro.x, t.centro.y - r.centro.y) <= kv).map((t) => nptDeTexto(t.texto))).filter((v) => v !== null);
      fondo = masRepetido(junto);
      if (fondo !== null) fuenteFondo = "; fondo: N.P.T. junto al mismo rótulo en otra vista del plano";
    }
    if (!amb) motivo.push("el rótulo no está dentro de un ambiente cerrado: contorno sin leer");
    else if (amb.espesor === null) motivo.push("no se ve la cara exterior del muro: espesor sin leer");
    if (amb && !amb.porArea && areas.some((a) => a >= AREA_MIN)) motivo.push(`el área leída (${amb.area.toFixed(2)} m²) no es la escrita: contorno por confirmar`);
    if (fondo === null) motivo.push("el ambiente no lleva N.P.T.: nivel de fondo sin leer");
    return {
      vista, caja: vista?.caja ?? null, k: kv, papel, rotulo: textoPlano(rotulo.texto), centro: {x: redondo(p.x), y: redondo(p.y)},
      contornoInterior: amb?.contorno ?? null, area: amb ? redondo(amb.area) : null, espesorMuro: amb?.espesor ?? null, hz: null, nivelFondo: fondo, nivelTapa: null,
      ejes: vista?.ejes ?? [], origen: "leído",
      fuente: (amb ? `rótulo «${textoPlano(rotulo.texto)}» y las líneas que lo encierran${amb.porArea ? " (cumple el área escrita)" : ""}` : `rótulo «${textoPlano(rotulo.texto)}»`) + fuenteFondo, motivo,
    };
  };
  const mejor = (a, b) => !b || Number(Boolean(a.contornoInterior)) - Number(Boolean(b.contornoInterior)) > 0;
  for (const vista of vistas) {
    const porPapel = new Map();
    for (const t of textos) {
      const papel = papelDeRotulo(t.texto);
      if (!papel || !enCaja(vista.caja, t.centro)) continue;
      const c = mirar(t, papel, vista);
      if (mejor(c, porPapel.get(papel))) porPapel.set(papel, c);
    }
    salida.push(...porPapel.values());
  }
  const vistos = new Set(salida.filter((c) => c.contornoInterior).map((c) => c.papel)), sueltos = new Map();
  for (const t of textos) {
    const papel = papelDeRotulo(t.texto);
    if (!papel || vistos.has(papel) || vistas.some((v) => enCaja(v.caja, t.centro))) continue;
    const c = mirar(t, papel, null);
    if (mejor(c, sueltos.get(papel))) sueltos.set(papel, c);
  }
  salida.push(...sueltos.values());
  // Tapa: el piso del ambiente que va justo encima (mismo tamaño, otra planta). La altura libre pide además el
  // espesor de esa losa, que la planta no da.
  const lado = (c) => { const x = c.contornoInterior.map((p) => p.x), y = c.contornoInterior.map((p) => p.y); return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };
  for (const c of salida) {
    if (c.contornoInterior && c.nivelFondo !== null) {
      const encima = salida.filter((o) => o !== c && o.vista !== c.vista && o.contornoInterior && o.nivelFondo !== null && o.nivelFondo - c.nivelFondo > 1 && o.nivelFondo - c.nivelFondo < 6 && lado(o).every((l, i) => Math.abs(l - lado(c)[i]) < 0.6)).sort((a, b) => a.nivelFondo - b.nivelFondo)[0];
      if (encima) { c.nivelTapa = encima.nivelFondo; c.fuente += `; tapa: N.P.T. del ambiente de encima («${encima.rotulo}»)`; }
    }
    c.motivo.push(c.nivelTapa === null ? "ninguna planta da el nivel de la tapa: altura sin leer" : "la altura libre es tapa − fondo menos el espesor de la losa, que la arquitectura no acota");
  }
  return salida;
}

// ---- Graderías ----
// Gradas de una tribuna: tres o más N.P.T. en fila que suben siempre lo mismo (0.30–0.55 m) cada 0.60–1.20 m, con
// el filo de cada grada dibujado entre ellos. Una escalera sube menos de 0.20 m por paso.
// Devuelve [{vista, contorno, gradas: [{contorno, nivel}], ancho, contrahuella, origen, fuente}].
export function gradasDeArquitectura({items = [], vistas = [], k = () => 1} = {}) {
  const salida = [];
  for (const vista of vistas) {
    const kv = k(vista), T = items.filter((t) => t.tipo === "texto" && t.centro && enCaja(vista.caja, t.centro)).map((t) => ({n: nptDeTexto(t.texto), x: t.centro.x / kv, y: t.centro.y / kv})).filter((t) => t.n !== null);
    const trazos = items.filter((t) => t.puntos?.length >= 2 && !CAPA_AJENA.test(t.capa ?? "") && t.puntos.some((q) => enCaja(vista.caja, q)));
    for (const [u, v] of [["x", "y"], ["y", "x"]]) {
      const segs = trazos.flatMap((t) => t.puntos.slice(0, t.cerrada ? undefined : -1).map((a, i) => [a, t.puntos[(i + 1) % t.puntos.length]]))
        .filter(([a, b]) => Math.abs(a[u] - b[u]) / kv < 0.01 && Math.abs(a[v] - b[v]) / kv >= 1).map(([a, b]) => ({p: a[u] / kv, a: Math.min(a[v], b[v]) / kv, b: Math.max(a[v], b[v]) / kv}));
      const libres = new Set(T);
      for (const t0 of [...T].sort((a, b) => a.n - b.n)) {
        if (!libres.has(t0)) continue;
        let fila = [];
        for (const signo of [1, -1]) {
          const f = [t0];
          for (;;) {
            const z = f.at(-1), sube = f.length > 1 ? f[1].n - f[0].n : null;
            const s = [...libres].filter((t) => Math.abs(t[v] - z[v]) < 0.5 && signo * (t[u] - z[u]) >= 0.55 && signo * (t[u] - z[u]) <= 1.25 && (sube === null ? t.n - z.n >= 0.3 && t.n - z.n <= 0.55 : Math.abs(t.n - z.n - sube) < 0.02))[0];
            if (!s) break;
            f.push(s);
          }
          if (f.length > fila.length) fila = f;
        }
        if (fila.length < 3) continue;
        fila.forEach((t) => libres.delete(t));
        // Los filos: la recta larga que pasa por la fila entre dos niveles seguidos (la de mayor largo).
        const w = fila[0][v], signo = Math.sign(fila[1][u] - fila[0][u]);
        const filos = fila.slice(1).map((t, i) => segs.filter((s) => s.a <= w && s.b >= w && (s.p - fila[i][u]) * (s.p - t[u]) < 0).sort((a, b) => (b.b - b.a) - (a.b - a.a))[0] ?? null);
        if (filos.some((f) => !f)) continue;
        const ancho = redondo(filos.length > 1 ? Math.abs(filos.at(-1).p - filos[0].p) / (filos.length - 1) : Math.abs(fila[1][u] - fila[0][u]));
        const a = Math.max(...filos.map((f) => f.a)), b = Math.min(...filos.map((f) => f.b));
        const borde = [filos[0].p - signo * ancho, ...filos.map((f) => f.p), filos.at(-1).p + signo * ancho];
        const caja = (p, q) => [[p, a], [q, a], [q, b], [p, b]].map(([m, n]) => ({[u]: redondo(m), [v]: redondo(n)}));
        salida.push({vista, contorno: caja(borde[0], borde.at(-1)), gradas: fila.map((t, i) => ({contorno: caja(borde[i], borde[i + 1]), nivel: t.n})), ancho, largo: redondo(b - a), contrahuella: redondo(fila[1].n - fila[0].n), origen: "leído", fuente: "N.P.T. de cada grada y su filo dibujado"});
      }
    }
  }
  return salida;
}

// ---- Primer piso sobre un semisótano ----
// Con un piso negativo, el primer N.P.T. positivo que se repite (3 veces o más) por debajo de una altura de
// entrepiso (< 2.2 m) es el piso del primer nivel, elevado sobre la vereda, y no una grada suelta.
export function pisoSobreSemisotano(items = []) {
  const vals = items.filter((t) => t.tipo === "texto").map((t) => nptDeTexto(t.texto)).filter((v) => v !== null);
  if (!vals.some((v) => v < -1)) return null;
  const altos = vals.filter((v) => v >= 0.6 && v < 2.2), cota = masRepetido(altos), veces = altos.filter((v) => v === cota).length;
  return cota !== null && veces >= 3 ? {cota, veces, origen: "leído", fuente: `N.P.T. +${cota.toFixed(2)} escrito ${veces} veces`} : null;
}

// ---- Pasos numerados en un corte ----
// Columna de números seguidos (1, 2, 3…) que suben a paso constante de contrahuella: son los pasos de la escalera
// cortada, y los N.P.T. del mismo corte dicen de qué piso a qué piso van. Al cambiar de tramo la fila salta de lado y
// la numeración sigue. Devuelve [{desde, hasta, contrapasos, contrahuella, tramos, cotaInicio, cotaFin, fuente}]; un
// recorrido que no cierra con dos N.P.T. (a media contrahuella) no se devuelve.
export function pasosEnCorte(items = [], k = 1) {
  const textos = items.filter((t) => t.tipo === "texto" && t.centro), numeros = [], cotas = [];
  for (const t of textos) {
    const s = String(t.texto ?? "").trim(), p = {x: t.centro.x / k, y: t.centro.y / k};
    if (/^\d{1,2}$/.test(s)) numeros.push({...p, n: Number(s)});
    else { const z = nptDeTexto(s); if (z !== null) cotas.push({...p, z}); }
  }
  // Siguiente paso: el número que sigue, una contrahuella más arriba, en la misma vertical o en el tramo de al lado.
  const usado = new Set(), salida = [];
  const sigue = (a) => numeros.filter((b) => b.n === a.n + 1 && b.y - a.y > 0.1 && b.y - a.y < 0.21 && Math.abs(b.x - a.x) < 3 && !usado.has(b)).sort((b, c) => Math.abs(b.x - a.x) - Math.abs(c.x - a.x))[0];
  for (const a of [...numeros].sort((p, q) => p.n - q.n || p.y - q.y)) {
    if (usado.has(a)) continue;
    const fila = [a];
    for (let b = sigue(a); b; b = sigue(b)) { fila.push(b); usado.add(b); }
    if (fila.length < 6) continue;
    const alza = fila.slice(1).map((b, i) => b.y - fila[i].y).sort((p, q) => p - q)[Math.floor((fila.length - 1) / 2)];
    // Los N.P.T. de una misma columna de texto, que tienen que medir en el dibujo lo que dicen (±5 cm).
    const y0 = fila[0].y, y1 = fila.at(-1).y, cerca = cotas.filter((c) => Math.abs(c.x - a.x) < 40 && c.y > y0 - 2 && c.y < y1 + 2);
    let mejor = null;
    for (const b of cerca) for (const f of cerca) {
      if (Math.abs(b.x - f.x) > 0.5 || f.z - b.z < 1 || Math.abs(f.y - b.y - (f.z - b.z)) > 0.05) continue;
      const error = Math.abs(f.z - b.z - fila.length * alza);
      if (error <= alza / 2 && Math.abs(b.y - y0) < 2.5 * alza && Math.abs(f.y - y1) < 2.5 * alza && (!mejor || error < mejor.error)) mejor = {error, inicio: b.z, fin: f.z};
    }
    if (!mejor) continue;
    const tramos = [];
    fila.forEach((p, i) => { if (!i || Math.abs(p.x - fila[i - 1].x) > 0.5) tramos.push({desde: p.n, hasta: p.n}); else tramos.at(-1).hasta = p.n; });
    const r = {desde: a.n, hasta: fila.at(-1).n, contrapasos: fila.length, contrahuella: redondo((mejor.fin - mejor.inicio) / fila.length), tramos, cotaInicio: mejor.inicio, cotaFin: mejor.fin};
    if (!salida.some((s) => s.desde === r.desde && s.hasta === r.hasta && s.cotaInicio === r.cotaInicio)) salida.push({...r, fuente: `pasos ${r.desde} a ${r.hasta} numerados en un corte, de NPT ${r.cotaInicio.toFixed(2)} a NPT ${r.cotaFin.toFixed(2)}`});
  }
  return salida;
}
