// Entrena y mide los modelos de DIMENSIONAMIENTO (sección b×h de vigas y columnas) contra la regla
// de hoy, con el conjunto de dataset-elementos.mjs. Cero tokens, todo local.
//
// Qué aprende: la CORRECCIÓN sobre la regla (Δb, Δh), no la sección desde cero: sin datos el modelo
// vale 0 y el agente sigue con la regla. Modelos (hiperparámetros fijados antes de medir, no se
// ajustan mirando el proyecto de prueba):
//   - sesgo: la corrección media del entrenamiento (línea base: «el estilo del otro proyecto»);
//   - boosting: árboles de regresión potenciados (80 árboles de profundidad 3);
//   - red2: red neuronal de dos capas ocultas (24 y 12 neuronas, tanh);
//   - bosqueClases: bosque aleatorio (60 árboles) que elige la corrección en pasos de 5 cm y se
//     abstiene (deja la regla) si la clase ganadora no junta la mitad de los votos.
// Validación honesta:
//   - proyecto no visto: se entrena con los demás proyectos y se mide en el que quedó fuera; los
//     proyectos de prueba del manifiesto (holdout) NUNCA entrenan: solo se miden (con todo lo demás);
//   - módulo no visto: dentro de los proyectos de entrenamiento, cada módulo fuera.
// Métricas: error medio de h y de b (cm), % de secciones exactas (b y h) y % a ±5 cm (b y h).
// Cada modelo se mide corrigiendo las dos medidas, solo el ancho («:b») o solo el peralte («:h»).
// Un modelo queda ACTIVO solo si, en CADA proyecto no visto (≥ 10 elementos), acierta la sección
// exacta al menos 3 puntos más que la regla y no empeora el error medio de h; y además no pierde
// contra la regla con el módulo fuera. Si no, se empaqueta DESACTIVADO (el agente sigue con la regla).
//
//   node scripts/agente/entrenar-dimensiones.mjs
// Salida: resources/js/ingenieria/aprendizaje/modeloDimensiones.js (solo pesos y umbrales numéricos)
// e informe privado en storage/app/private/entrenamiento/modelos/informe-dimensiones.md
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {PLANOS} from './planos.mjs';
import {ENTRENADORES_REGRESION, matrizRegresion, predecirRegresion} from '../../resources/js/ingenieria/aprendizaje/modelosRegresion.js';
import {RASGOS_VIGA, RASGOS_COLUMNA, corregirMedida} from '../../resources/js/ingenieria/aprendizaje/dimensionesElementos.js';

const DIR = join(PLANOS, 'modelos');
const RUTA = join(DIR, 'elementos.json');
if (!existsSync(RUTA)) { console.error(`Falta ${RUTA}: corre antes node scripts/agente/dataset-elementos.mjs`); process.exit(1); }
const {muestras} = JSON.parse(readFileSync(RUTA, 'utf8'));

const OPCIONES = {
  boosting: {rondas: 80, profundidad: 3, minHoja: 10, tasa: 0.1, submuestra: 0.7},
  red2: {capas: [24, 12], epocas: 200, lote: 32, aprendizaje: 0.004, l2: 2e-3},
  sesgo: {},
  bosqueClases: {arboles: 60, profundidad: 6, minHoja: 5, umbral: 0.5},
};
const METODOS = ['regla', 'sesgo', 'boosting', 'red2', 'bosqueClases'];
const TIPOS = {
  viga: {rasgos: RASGOS_VIGA, rangos: {b: [0.2, 0.6], h: [0.2, 1.2]}},
  columna: {rasgos: RASGOS_COLUMNA, rangos: {b: [0.1, 2.0], h: [0.1, 6.0]}},
};
const MARGEN = 3; // puntos de % de secciones exactas que debe ganarle a la regla
const MIN_PRUEBA = 10;
const recorte = (v) => Math.max(-0.4, Math.min(0.4, v));

function entrenar(metodo, entreno, rasgos) {
  if (metodo === 'regla') return null;
  const out = {};
  for (const lado of ['b', 'h']) {
    const {X, y} = matrizRegresion(entreno, rasgos, (m) => recorte(m.ing[lado] - m.regla[lado]));
    out[lado] = ENTRENADORES_REGRESION[metodo](X, y, rasgos, OPCIONES[metodo]);
  }
  return out;
}
// lados: qué medida corrige el modelo (["b", "h"], solo ["b"] o solo ["h"]); la otra queda de la regla.
function predecir(modelo, m, rangos, lados = ['b', 'h']) {
  if (!modelo) return m.regla;
  const lado = (k) => (lados.includes(k) ? corregirMedida(m.regla[k], predecirRegresion(modelo[k], m.rasgos), ...rangos[k]) : m.regla[k]);
  return {b: lado('b'), h: lado('h')};
}
// Variantes que se miden de cada modelo: corrige las dos medidas, solo el ancho o solo el peralte.
const VARIANTES = {'': ['b', 'h'], ':b': ['b'], ':h': ['h']};
function medir(lista, preds) {
  let eh = 0, eb = 0, exacta = 0, cerca = 0;
  lista.forEach((m, i) => {
    const p = preds[i], dh = Math.abs(p.h - m.ing.h), db = Math.abs(p.b - m.ing.b);
    eh += dh; eb += db;
    if (dh < 0.011 && db < 0.011) exacta++;
    if (dh < 0.051 && db < 0.051) cerca++;
  });
  const n = lista.length || 1;
  return {n: lista.length, maeH: (100 * eh) / n, maeB: (100 * eb) / n, exacta: (100 * exacta) / n, cerca: (100 * cerca) / n};
}

const informe = [`# Modelos de dimensionamiento de elementos (${new Date().toLocaleString('es-PE')})`, '', 'Cada modelo corrige la sección de la regla; «:b» corrige solo el ancho y «:h» solo el peralte (la otra medida queda de la regla). Errores en cm; «exacta» = b y h iguales a las del ingeniero; «±5 cm» = las dos a 5 cm o menos.', ''];
const paquete = {};
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const fila = (nombre, r) => `| ${nombre} | ${r.n} | ${f1(r.maeH)} | ${f1(r.maeB)} | ${Math.round(r.exacta)} % | ${Math.round(r.cerca)} % |`;

for (const [tipo, {rasgos, rangos}] of Object.entries(TIPOS)) {
  const todas = muestras.filter((m) => m.tipo === tipo);
  const planos = todas.filter((m) => m.fuente === 'plano');
  const correcciones = todas.filter((m) => m.fuente === 'correccion'); // solo entrenan
  const proyectosEntreno = [...new Set(planos.filter((m) => !m.holdout).map((m) => m.proyecto))];
  const proyectosPrueba = [...new Set(planos.filter((m) => m.holdout).map((m) => m.proyecto))];
  const base = planos.filter((m) => !m.holdout);
  // Pliegues de proyecto no visto.
  const pliegues = [
    ...proyectosEntreno.map((p) => ({nombre: p, prueba: base.filter((m) => m.proyecto === p), entreno: [...base.filter((m) => m.proyecto !== p), ...correcciones]})),
    ...proyectosPrueba.map((p) => ({nombre: `${p} (no visto)`, prueba: planos.filter((m) => m.proyecto === p), entreno: [...base, ...correcciones]})),
  ].filter((g) => g.prueba.length && g.entreno.length >= 20);
  const modulos = [...new Set(base.map((m) => `${m.proyecto}/${m.modulo}`))];
  const resultados = {};
  console.log(`\n== ${tipo}: ${planos.length} del plano (${base.length} para entrenar, ${planos.length - base.length} de proyectos no vistos) + ${correcciones.length} correcciones aprobadas`);
  const nombres = [];
  for (const metodo of METODOS) {
    const t0 = Date.now();
    const variantes = metodo === 'regla' ? {'': null} : VARIANTES;
    const porProyecto = Object.fromEntries(Object.keys(variantes).map((v) => [v, []]));
    for (const g of pliegues) {
      const modelo = entrenar(metodo, g.entreno, rasgos);
      for (const [v, lados] of Object.entries(variantes)) porProyecto[v].push({grupo: g.nombre, ...medir(g.prueba, g.prueba.map((m) => predecir(modelo, m, rangos, lados ?? undefined)))});
    }
    // Módulo no visto: predicciones de todos los módulos juntas (micro-promedio).
    const lista = [], preds = Object.fromEntries(Object.keys(variantes).map((v) => [v, []]));
    for (const k of modulos) {
      const prueba = base.filter((m) => `${m.proyecto}/${m.modulo}` === k);
      const modelo = entrenar(metodo, [...base.filter((m) => `${m.proyecto}/${m.modulo}` !== k), ...correcciones], rasgos);
      prueba.forEach((m) => { lista.push(m); for (const [v, lados] of Object.entries(variantes)) preds[v].push(predecir(modelo, m, rangos, lados ?? undefined)); });
    }
    const s = Math.round((Date.now() - t0) / 1000);
    for (const v of Object.keys(variantes)) {
      const nombre = `${metodo}${v}`;
      nombres.push(nombre);
      resultados[nombre] = {porProyecto: porProyecto[v], porModulo: medir(lista, preds[v]), s, lados: variantes[v]};
      const r = resultados[nombre];
      console.log(`${nombre.padEnd(14)} proyecto no visto: ${r.porProyecto.map((x) => `${x.grupo} ${Math.round(x.exacta)} % exactas, ±5 cm ${Math.round(x.cerca)} %, h ±${f1(x.maeH)} cm`).join(' · ')}  |  módulo no visto: ${Math.round(r.porModulo.exacta)} % exactas, ±5 cm ${Math.round(r.porModulo.cerca)} %, h ±${f1(r.porModulo.maeH)} cm  (${r.s} s)`);
    }
  }
  const regla = resultados.regla;
  const gana = (metodo) => {
    const r = resultados[metodo];
    const proyectosOk = r.porProyecto.every((x) => {
      const rg = regla.porProyecto.find((y) => y.grupo === x.grupo);
      return x.n < MIN_PRUEBA || (x.exacta >= rg.exacta + MARGEN && x.maeH <= rg.maeH + 1e-9 && x.maeB <= rg.maeB + 1e-9);
    });
    return proyectosOk && r.porModulo.exacta >= regla.porModulo.exacta && r.porProyecto.some((x) => x.n >= MIN_PRUEBA);
  };
  const promedio = (m) => resultados[m].porProyecto.reduce((s, x) => s + x.exacta, 0) / (resultados[m].porProyecto.length || 1);
  // El candidato a empaquetar: el que gana si alguno gana; si no, el mejor en proyecto no visto
  // entre los que aprenden (no «sesgo»).
  const aprenden = nombres.filter((n) => n !== 'regla' && !n.startsWith('sesgo'));
  const ganadores = nombres.filter((n) => n !== 'regla' && gana(n));
  const porPromedio = (a, b) => promedio(b) - promedio(a);
  const candidato = [...aprenden.filter((n) => ganadores.includes(n))].sort(porPromedio)[0] ?? [...aprenden].sort(porPromedio)[0];
  const activo = ganadores.includes(candidato);
  const metodoFinal = candidato.split(':')[0], lados = resultados[candidato].lados;
  const final = entrenar(metodoFinal, [...base, ...correcciones], rasgos);
  const red = (x) => Math.round(x * 10) / 10;
  paquete[tipo] = {
    activo, tipo: metodoFinal, lados, rangos, ...Object.fromEntries(lados.map((k) => [k, final[k]])),
    validacion: {
      proyectoNoVisto: Object.fromEntries(['regla', candidato].map((m) => [m, resultados[m].porProyecto.map((x) => ({exacta: red(x.exacta), cerca5: red(x.cerca), maeH: red(x.maeH), n: x.n}))])),
      moduloNoVisto: Object.fromEntries(['regla', candidato].map((m) => [m, {exacta: red(resultados[m].porModulo.exacta), cerca5: red(resultados[m].porModulo.cerca), maeH: red(resultados[m].porModulo.maeH)}])),
    },
    motivo: activo ? `le gana a la regla por ≥ ${MARGEN} puntos de secciones exactas en cada proyecto no visto` : `no le gana a la regla por ≥ ${MARGEN} puntos en cada proyecto no visto: el agente sigue con la regla`,
    muestras: base.length, correcciones: correcciones.length, fecha: new Date().toISOString().slice(0, 10),
  };
  console.log(`→ ${tipo}: ${activo ? `ACTIVO (${candidato})` : `desactivado (mejor candidato: ${candidato}; ganan: ${ganadores.join(', ') || 'ninguno'})`}`);

  informe.push(`## ${tipo === 'viga' ? 'Vigas (sección por tramo)' : 'Columnas (sección por cruce)'}`, '',
    `${base.length} elementos de ${modulos.length} módulos para entrenar (${proyectosEntreno.join(', ')}); ${planos.length - base.length} de proyectos no vistos (${proyectosPrueba.join(', ') || '—'}); ${correcciones.length} correcciones aprobadas del uso.`, '',
    '### Proyecto no visto', '', '| Método · proyecto | n | error h (cm) | error b (cm) | sección exacta | ±5 cm |', '|---|---|---|---|---|---|',
    ...nombres.flatMap((m) => resultados[m].porProyecto.map((x) => fila(`${m} · ${x.grupo}`, x))),
    '', '### Módulo no visto (proyectos de entrenamiento)', '', '| Método | n | error h (cm) | error b (cm) | sección exacta | ±5 cm |', '|---|---|---|---|---|---|',
    ...nombres.map((m) => fila(m, resultados[m].porModulo)),
    '', `**${activo ? `Activo: ${candidato}` : `Desactivado`}** — ${paquete[tipo].motivo}. Ganan a la regla en todos los proyectos no vistos: ${ganadores.join(', ') || 'ninguno'}.`, '');
}

const cabecera = '// Generado por scripts/agente/entrenar-dimensiones.mjs: no editar a mano. Solo pesos y umbrales\n'
  + '// numéricos (sin datos de clientes). Corrección de la sección (Δb, Δh) sobre la regla del agente por\n'
  + '// tipo de elemento; activo: false = no le ganó a la regla en el proyecto no visto y el agente sigue con\n'
  + '// la regla (proponerSeccion de dimensionesElementos.js devuelve la regla tal cual).\n';
writeFileSync('resources/js/ingenieria/aprendizaje/modeloDimensiones.js', `${cabecera}export const MODELO_DIMENSIONES = ${JSON.stringify(paquete)};\n`);
writeFileSync(join(DIR, 'informe-dimensiones.md'), informe.join('\n'));
console.log(`\nModelo empaquetado en resources/js/ingenieria/aprendizaje/modeloDimensiones.js · informe en ${join(DIR, 'informe-dimensiones.md')}`);
