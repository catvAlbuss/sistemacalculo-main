// Planos con nombres de capa de otro despacho: se leen por su forma, y lo que confirma el ingeniero se recuerda.
import test from 'node:test';
import assert from 'node:assert/strict';
import {papelesDeCapas, traducirCapas, papelPorNombre, rasgosDeCapas, RASGOS} from '../../resources/js/ingenieria/lectura/capasPorForma.js';
import {detectarVistas, leerVista} from '../../resources/js/ingenieria/lectura/lectorPlano.js';
import {capaDelTexto, CAPAS_SKILLS, textoDeCapas, capasConfirmadas} from '../../resources/js/ingenieria/agente/skills/capas.js';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {RED_CAPAS} from '../../resources/js/ingenieria/aprendizaje/redCapas.js';

// Planta de 3x3 ejes en metros. n: nombres de las capas.
function planta(n) {
  const it = [], xs = [0, 4, 8.5], ys = [0, 3.5, 7.2];
  const linea = (capa, a, b) => it.push({tipo: 'linea', capa, puntos: [{x: a[0], y: a[1]}, {x: b[0], y: b[1]}]});
  const caja = (capa, x, y, w, h) => it.push({tipo: 'poli', capa, cerrada: true, puntos: [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}]});
  const texto = (capa, x, y, t, alto = 0.15) => it.push({tipo: 'texto', capa, centro: {x, y}, texto: t, alto});
  const burbuja = (x, y, t) => { it.push({tipo: 'circulo', capa: n.eje, centro: {x, y}, radio: 0.25}); texto(n.eje, x, y, t, 0.2); };
  // El eje se dibuja en trazos cortos (raya y punto): sin el nombre de la capa, el lector no los
  // reconoce como ejes. Es el caso de los planos reales que no se leían.
  const eje = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = 44; for (let i = 0; i < m; i++) linea(n.eje, [a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m], [a[0] + (b[0] - a[0]) * (i + 1) / m, a[1] + (b[1] - a[1]) * (i + 1) / m]); return L; };
  xs.forEach((x, i) => { burbuja(x, -2, String(i + 1)); burbuja(x, 9.2, String(i + 1)); eje([x, -1.75], [x, 8.95]); });
  ys.forEach((y, i) => { burbuja(-2, y, 'ABC'[i]); burbuja(10.5, y, 'ABC'[i]); eje([-1.75, y], [10.25, y]); });
  for (const x of xs) for (const y of ys) caja(n.columna, x - 0.15, y - 0.2, 0.3, 0.4);
  for (const y of ys) for (const d of [-0.075, 0.075]) for (const [a, b] of [[0.15, 3.85], [4.15, 8.35]]) linea(n.muro, [a, y + d], [b, y + d]);
  for (let i = 0; i < 6; i++) caja(n.mueble, 1 + (i % 3) * 0.7, 1 + Math.floor(i / 3) * 0.7, 0.45, 0.45);
  for (const [x, y, t] of [[2, 2.6, 'DORMITORIO'], [6, 1.5, 'COCINA'], [6, 5, 'SALA COMEDOR'], [2, 5, 'ESTUDIO']]) texto(n.texto, x, y, t);
  texto(n.texto, 4, -3.2, 'PLANTA PRIMER NIVEL', 0.3);
  return it;
}
const AJENAS = {eje: 'XQ-1', columna: 'XQ-2', muro: 'XQ-3', mueble: 'XQ-4', texto: 'XQ-5'};
const CONOCIDAS = {eje: 'EJES', columna: 'COLUMNAS', muro: 'MUROS', mueble: 'MOBILIARIO', texto: 'TEXTOS'};
const leer = (items) => { const [v] = detectarVistas(items); return v && leerVista(items, v, 1); };

test('a plan with known layer names is not touched', () => {
  const items = planta(CONOCIDAS);
  assert.deepEqual(papelesDeCapas(items), []);
  assert.equal(traducirCapas(items, []), items);
});

test('axes and columns are found by shape when every layer name is unknown', () => {
  const items = planta(AJENAS);
  assert.equal(detectarVistas(items).length, 0, 'without the network this plan is unreadable');
  const papeles = papelesDeCapas(items), de = (c) => papeles.find((p) => p.capa === c)?.papel;
  assert.equal(de('XQ-1'), 'eje');
  assert.equal(de('XQ-2'), 'columna');
  assert.ok(!papeles.some((p) => p.capa !== 'XQ-2' && p.papel === 'columna'), 'furniture is not a column');
  const l = leer(traducirCapas(items, papeles)), esperada = leer(planta(CONOCIDAS));
  assert.deepEqual(l.ejes.map((e) => e.nombre).sort(), esperada.ejes.map((e) => e.nombre).sort());
  assert.equal(l.columnas.length, 9);
  assert.equal(traducirCapas(items, papeles).find((it) => it.capaOriginal === 'XQ-1').capa, 'EJES');
  assert.match(textoDeCapas(papeles), /los ejes en «XQ-1».*las columnas en «XQ-2»/);
});

test('what the engineer confirms wins over the network', () => {
  const papeles = papelesDeCapas(planta(AJENAS), {confirmados: {'XQ-4': 'mueble', 'XQ-1': 'eje'}});
  assert.deepEqual(papeles.find((p) => p.capa === 'XQ-4'), {capa: 'XQ-4', papel: 'mueble', confianza: 1, dudosa: false, elementos: 6});
  assert.equal(papeles.filter((p) => p.capa === 'XQ-1').length, 1);
});

test('«la capa X son muebles» goes straight to the tool, is remembered and re-reads the plan', async () => {
  assert.deepEqual(capaDelTexto('la capa XQ-4 son muebles'), {capa: 'XQ-4', papel: 'mueble'});
  assert.deepEqual(capaDelTexto('los ejes están en la capa «A 49»'), {capa: 'A 49', papel: 'eje'});
  assert.equal(capaDelTexto('¿qué hay en la capa 3?'), null);
  assert.equal(capaDelTexto('la losa es de 20 cm'), null);
  assert.equal(rutaDirecta('la capa XQ-4 son muebles').tool, 'capas_plano');
  assert.equal(rutaDirecta('genera las láminas').tool, 'plano_estructuras');
  const items = planta(AJENAS);
  const ctx = {memoria: {}, readPlan() { const p = papelesDeCapas(items, {confirmados: capasConfirmadas()}), its = traducirCapas(items, p); return {items: its, itemsArquitectura: its, papelesDeCapas: p, vistas: detectarVistas(its)}; }};
  const [skill] = CAPAS_SKILLS;
  const r = await skill.run({capa: 'xq-4', papel: 'mueble'}, ctx);
  assert.equal(r.ok, true); assert.equal(r.vistas, 1);
  assert.equal(capasConfirmadas()['XQ-4'], 'mueble');
  assert.match((await skill.run({}, ctx)).mensaje, /XQ-4 \(6\): muebles y equipos, confirmado por ti/);
  assert.equal((await skill.run({capa: 'NO EXISTE', papel: 'muro'}, ctx)).ok, false);
  await skill.run({olvidar: true}, ctx);
  assert.deepEqual(capasConfirmadas(), {});
});

test('the shipped network matches the features it was trained with and carries no project data', () => {
  assert.equal(RED_CAPAS.media.length, RASGOS.length);
  for (const r of RED_CAPAS.redes) assert.equal(r.w1[0].length, RASGOS.length);
  assert.equal([...rasgosDeCapas(planta(AJENAS)).values()][0].length, RASGOS.length);
  assert.doesNotMatch(JSON.stringify(RED_CAPAS).replace(/"nota":"[^"]*"/, ''), /vinchos|ilo|eucalipto/i);
  assert.equal(papelPorNombre('0'), null);
});
