// Conjunto de datos de DIMENSIONAMIENTO de elementos, desde lo que el despacho ya dibujó (sin IA,
// cero tokens). Por cada par del manifiesto (arquitectura + estructuras del ingeniero):
//   - vigas: en cada planta de losa del ingeniero se arman los tramos entre columnas (los mismos que
//     arma el agente) y a cada tramo se le asigna el rótulo «V(30x60cm)» que el ingeniero escribió
//     junto a él (paralelo, a ≤ 0.8 m y dentro del tramo). Rasgos: luz, luz mayor, tributaria, carga
//     de losa, apoyos, pisos… y la sección que propone hoy la regla (seccionVigaDespacho).
//   - vigas de cimentación: lo mismo con los rótulos «VC(…)» de la planta de cimentación; la regla es
//     la de partida del agente (0.25x0.50, antes de crecer por la excentricidad de las zapatas).
//   - columnas: la columna del ingeniero contra la de la arquitectura en el mismo cruce (el agente
//     hoy copia la de la arquitectura), alineadas por los ejes del mismo nombre.
//   - correcciones «elemento» APROBADAS de storage/app/private/aprendizaje/eventos.jsonl (solo
//     entrenamiento: nunca se usan para medir).
// Las zapatas no entran: el ingeniero rotula «Z-01» sin medida (va en un cuadro) y solo en un proyecto.
//
//   node scripts/agente/dataset-elementos.mjs [--grupo=ilo] [modulo-01 …]
// Salida (privada, fuera de git): storage/app/private/entrenamiento/modelos/elementos.json
// Solo rasgos numéricos: ni nombres de ejes, ni textos, ni coordenadas absolutas.
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PLANOS} from './planos.mjs';
import {leerCache} from './volcar-planos.mjs';
import {paresDelManifiesto} from './pares-entrenamiento.mjs';
import {detectarVistas, leerVista} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {rasgosDeArquitectura, decisionesDeEstructura} from '../../resources/js/ingenieria/aprendizaje/casos.js';
import {areasTributarias} from '../../resources/js/ingenieria/diseno/estructura.js';
import {parsearRotuloViga, rasgosVigasDePlanta, rasgosColumna, secundariaPorZona} from '../../resources/js/ingenieria/aprendizaje/dimensionesElementos.js';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const filtro = args.filter((a) => /^modulo-/.test(a));
const grupo = args.find((a) => a.startsWith('--grupo='))?.slice(8);
const BASE = join(PLANOS, 'estructuras');
const SALIDA = join(PLANOS, 'modelos');
const rutaEventos = resolve(raiz, 'storage/app/private/aprendizaje/eventos.jsonl');

// Zona sísmica de cada proyecto (dato que el usuario da en el formulario; manda la viga secundaria
// de la regla). Desconocida → null (la regla usa 0.40, como en producción sin el dato).
const ZONA = {vinchos: 0.25, ilo: 0.45};

const escalaDe = (radio) => (radio >= 40 ? 1000 : radio >= 4 ? 100 : 1);
const NO_PLANTA = /TABIQUER|CIMIENTO\s+CORRIDO|SOBRECIMIENTO|CORTE|DETALLE|ELEVACI|ESCALERA|CUADRO|PORCELANATO|CER[AÁ]MICO/i;
const CIMENTACION = /CIMENTACI|PLATEA|ZAPATA/i;
const TECHO = /TECHO|AZOTEA|CUBIERTA/i;

function lecturasDe(items) {
  return detectarVistas(items).map((v) => {
    const k = escalaDe(v.radio);
    try { return {vista: v, k, titulo: v.titulo ?? '', lectura: leerVista(items, v, k)}; } catch { return null; }
  }).filter(Boolean);
}

// Centro aproximado de un texto: el punto de inserción corrido medio ancho según su ancla.
function centroTexto(it, k) {
  const ang = ((Number(it.rot) || 0) * Math.PI) / 180, u = {x: Math.cos(ang), y: Math.sin(ang)};
  const ancho = 0.8 * (Number(it.alto) || 0.1) * String(it.texto).length;
  const ancla = Number(it.ancla) || 5, col = ((ancla - 1) % 3); // 0 izq, 1 centro, 2 der
  const corrimiento = col === 0 ? ancho / 2 : col === 2 ? -ancho / 2 : 0;
  return {p: {x: (it.centro.x + u.x * corrimiento) / k, y: (it.centro.y + u.y * corrimiento) / k}, u};
}

// Asigna cada rótulo al tramo paralelo más cercano (≤ 0.8 m, dentro del tramo ± 0.3 m).
function asignarRotulos(tramos, rotulos) {
  const porTramo = new Map();
  for (const r of rotulos) {
    let mejor = null;
    for (const x of tramos) {
      const t = x.tramo;
      if (Math.abs(r.u.x * t.d.x + r.u.y * t.d.y) < 0.9) continue;
      const v = {x: r.p.x - t.a.x, y: r.p.y - t.a.y}, s = v.x * t.d.x + v.y * t.d.y;
      const perp = Math.abs(-v.x * t.d.y + v.y * t.d.x);
      if (perp > 0.8 || s < -0.3 || s > t.largo + 0.3) continue;
      if (!mejor || perp < mejor.perp) mejor = {x, perp};
    }
    if (mejor) porTramo.set(mejor.x, [...(porTramo.get(mejor.x) ?? []), r]);
  }
  const out = [];
  for (const [x, lista] of porTramo) {
    const medidas = new Set(lista.map((r) => `${r.b}x${r.h}`));
    if (medidas.size !== 1) continue; // rótulos que no coinciden: dudoso, no se usa
    out.push({...x, ing: {b: lista[0].b, h: lista[0].h}});
  }
  return out;
}

// Alineación por ejes del mismo nombre (como dataset-muros.mjs): de B (estructuras) a A (arquitectura).
const nombre = (n) => String(n).replace(/[´'`’]/g, '').toUpperCase();
function posEjes(ejes) {
  const o = {x: {}, y: {}};
  for (const e of ejes) {
    const v = Math.abs(e.q.y - e.p.y) >= Math.abs(e.q.x - e.p.x);
    o[v ? 'x' : 'y'][nombre(e.nombre)] = v ? (e.p.x + e.q.x) / 2 : (e.p.y + e.q.y) / 2;
  }
  return o;
}
function alinear(A, B) {
  const t = {};
  for (const d of ['x', 'y']) {
    const comunes = Object.keys(A[d]).filter((k) => k in B[d]);
    if (comunes.length < 2) return null;
    const xs = comunes.map((k) => B[d][k]), ys = comunes.map((k) => A[d][k]);
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    const sxx = xs.reduce((s, v) => s + (v - mx) ** 2, 0), sxy = xs.reduce((s, v, i) => s + (v - mx) * (ys[i] - my), 0);
    const a = sxx ? sxy / sxx : 1;
    t[d] = {a, b: my - a * mx, n: comunes.length};
  }
  return t;
}

const pares = paresDelManifiesto(BASE, JSON.parse(readFileSync(join(BASE, 'pares.json'), 'utf8')), existsSync)
  .filter((p) => (!filtro.length || filtro.includes(p.id)) && (!grupo || p.grupo === grupo));
const muestras = [];
const resumen = [];
for (const par of pares) {
  const t0 = Date.now();
  const ce = leerCache(par.rutaEstructura), ca = leerCache(par.rutaArquitectura);
  if (!ce || !ca) { console.log(`${par.grupo}/${par.id}: sin caché (corre volcar-planos.mjs)`); continue; }
  const arq = lecturasDe(ca.items);
  const rasgosArq = rasgosDeArquitectura(arq.map(({titulo, lectura}) => ({titulo, lectura})), ca.items.filter((it) => it.tipo === 'texto' && it.texto).map((it) => it.texto));
  const pisos = Math.max(1, Number(rasgosArq.niveles) || 1);
  const textosEst = ce.items.filter((it) => it.tipo === 'texto' && it.texto).map((it) => it.texto);
  const cim = decisionesDeEstructura(textosEst).cimentacion;
  const tipoCimentacion = cim === 'platea' || cim === 'zapatas' ? cim : null;
  const secundaria = secundariaPorZona(ZONA[par.grupo]);
  const comun = {proyecto: par.grupo, modulo: par.id, holdout: Boolean(par.holdout), fuente: 'plano'};
  const est = lecturasDe(ce.items);
  const cuenta = {viga: 0, viga_cimentacion: 0, columna: 0, tramos: 0, rotulos: 0};

  // ---- Vigas y vigas de cimentación ----
  est.forEach(({vista, k, titulo, lectura}, iv) => {
    if (NO_PLANTA.test(titulo)) return;
    const esCim = CIMENTACION.test(titulo);
    const caja = {x0: vista.caja.x0 - k, y0: vista.caja.y0 - k, x1: vista.caja.x1 + k, y1: vista.caja.y1 + k};
    const rotulos = ce.items.filter((it) => it.tipo === 'texto' && it.centro && it.centro.x >= caja.x0 && it.centro.x <= caja.x1 && it.centro.y >= caja.y0 && it.centro.y <= caja.y1)
      .map((it) => ({it, r: parsearRotuloViga(it.texto)}))
      .filter(({r}) => r && (esCim ? r.tipo === 'viga_cimentacion' : r.tipo === 'viga'))
      .map(({it, r}) => ({...r, ...centroTexto(it, k)}));
    if (rotulos.length < 2) return;
    const tramos = rasgosVigasDePlanta({lectura, pisos, secundaria, tipoCimentacion, ultimoNivel: TECHO.test(titulo)});
    if (!tramos.length) return;
    cuenta.tramos += tramos.length; cuenta.rotulos += rotulos.length;
    for (const x of asignarRotulos(tramos, rotulos)) {
      const tipo = esCim ? 'viga_cimentacion' : 'viga';
      const regla = esCim ? {b: 0.25, h: 0.5} : x.regla;
      muestras.push({...comun, tipo, planta: iv, rasgos: esCim ? {...x.rasgos, bRegla: 0.25, hRegla: 0.5} : x.rasgos, regla, ing: x.ing});
      cuenta[tipo]++;
    }
  });

  // ---- Columnas: la del ingeniero contra la de la arquitectura en el mismo cruce ----
  const plantaArq = arq.find((l) => l.titulo === rasgosArq.vista)?.lectura ?? [...arq].sort((a, b) => b.lectura.columnas.length - a.lectura.columnas.length)[0]?.lectura;
  const plantaEst = [...est].filter((l) => !NO_PLANTA.test(l.titulo)).sort((a, b) => b.lectura.columnas.length - a.lectura.columnas.length)[0]?.lectura;
  const tr = plantaArq && plantaEst ? alinear(posEjes(plantaArq.ejes), posEjes(plantaEst.ejes)) : null;
  if (tr && plantaArq.columnas.length) {
    const conAt = areasTributarias(plantaArq.columnas);
    for (const ci of plantaEst.columnas) {
      const p = {x: tr.x.a * ci.x + tr.x.b, y: tr.y.a * ci.y + tr.y.b};
      let mejor = null;
      for (const c of conAt) { const dd = Math.hypot(c.x - p.x, c.y - p.y); if (dd <= 0.5 && (!mejor || dd < mejor.dd)) mejor = {c, dd}; }
      if (!mejor || !(ci.b > 0 && ci.h > 0) || !(mejor.c.b > 0 && mejor.c.h > 0)) continue;
      const rasgos = rasgosColumna({columna: mejor.c, tributaria: mejor.c.at, borde: mejor.c.aislada, pisos, columnas: plantaArq.columnas.length, luzMax: rasgosArq.luzMax});
      const ing = {b: Math.round(Math.min(ci.b, ci.h) * 100) / 100, h: Math.round(Math.max(ci.b, ci.h) * 100) / 100};
      muestras.push({...comun, tipo: 'columna', planta: 0, rasgos, regla: {b: rasgos.bRegla, h: rasgos.hRegla}, ing});
      cuenta.columna++;
    }
  }
  resumen.push({proyecto: par.grupo, modulo: par.id, holdout: Boolean(par.holdout), pisos, ...cuenta});
  console.log(`${par.grupo}/${par.id}${par.holdout ? ' (no visto)' : ''}: ${cuenta.viga} vigas (de ${cuenta.tramos} tramos, ${cuenta.rotulos} rótulos) · ${cuenta.viga_cimentacion} vigas de cimentación · ${cuenta.columna} columnas · ${pisos} piso(s) · ${Math.round((Date.now() - t0) / 1000)} s`);
}

// ---- Correcciones aprobadas del uso (cambiar_elemento) ----
// Estado: la línea de resolución {evento_id, estado} sin «clave» manda (como AgenteAprendizajeController).
const lineas = existsSync(rutaEventos) ? readFileSync(rutaEventos, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
const estado = new Map(lineas.filter((e) => e.evento_id && e.estado && !('clave' in e)).map((e) => [e.evento_id, e.estado]));
const medida = (s) => { const m = /^\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*$/i.exec(String(s ?? '')); return m ? {b: Number(m[1]), h: Number(m[2])} : null; };
let correcciones = 0;
for (const e of lineas) {
  if (e.clave !== 'elemento' || (estado.get(e.evento_id) ?? e.estado) !== 'aprobado') continue;
  const ing = medida(e.valor) ?? (e.contexto?.b > 0 && e.contexto?.h > 0 ? {b: e.contexto.b, h: e.contexto.h} : null);
  const regla = medida(e.propuesto) ?? (e.contexto?.bPropuesto > 0 ? {b: e.contexto.bPropuesto, h: e.contexto.hPropuesto} : null);
  if (!ing || !regla || !['viga', 'columna', 'zapata', 'viga_cimentacion'].includes(e.tipoElemento)) continue;
  const c = e.contexto ?? {};
  // Solo los rasgos que trae el evento; los demás quedan en 0 (el modelo los ve como «sin dato»).
  const rasgos = {bRegla: regla.b, hRegla: regla.h, ...(c.luz > 0 ? {luz: c.luz, luzMayor: c.luz} : {}), ...(c.luzLibre > 0 ? {luzLibre: c.luzLibre} : {}),
    ...(c.niveles > 0 ? {pisos: c.niveles} : {}), ...(c.areaTributaria > 0 ? {tributaria: c.areaTributaria} : {}),
    ...(e.tipoElemento === 'columna' ? {ladoMenor: Math.min(regla.b, regla.h), ladoMayor: Math.max(regla.b, regla.h)} : {})};
  muestras.push({proyecto: 'uso', modulo: 'uso', holdout: false, fuente: 'correccion', tipo: e.tipoElemento, planta: 0, rasgos, regla, ing});
  correcciones++;
}

mkdirSync(SALIDA, {recursive: true});
writeFileSync(join(SALIDA, 'elementos.json'), JSON.stringify({generado: new Date().toISOString(), muestras, resumen}));
const tabla = {};
for (const m of muestras) { const k = `${m.proyecto}${m.holdout ? ' (no visto)' : ''}`; tabla[k] ??= {}; tabla[k][m.tipo] = (tabla[k][m.tipo] ?? 0) + 1; }
console.log(`\n${muestras.length} elementos (${correcciones} correcciones aprobadas del uso) → ${join(SALIDA, 'elementos.json')}`);
for (const [k, v] of Object.entries(tabla)) console.log(`  ${k}: ${Object.entries(v).map(([t, n]) => `${t} ${n}`).join(' · ')}`);
