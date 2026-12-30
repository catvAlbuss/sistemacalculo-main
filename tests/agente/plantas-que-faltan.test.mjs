// Plantas que la arquitectura trae (o deja deducir) y no salían: tabiquería del 1.er piso, azotea, sótano, cisterna y
// tribuna. Cada una entra al modelo con su diseño; lo que falta verificar lo dice la lámina y queda en el modelo.
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import * as dm from "@mlightcad/data-model";
import {createDrawingContext} from "../../resources/js/ingenieria/cad/drawingContext.js";
import {SKILLS} from "../../resources/js/ingenieria/agente/skills/index.js";
import {bandasDeMuro, desplazarContorno, plantaDeSotano, plantasDeCisterna} from "../../resources/js/ingenieria/laminas/planosBajoTierra.js";
import {CARGA_VIVA_TRIBUNA, planoTribunas} from "../../resources/js/ingenieria/planos/tribunaPlano.js";
import {cisternaCompleta} from "../../resources/js/ingenieria/diseno/cisterna.js";
import {muroDeSotano} from "../../resources/js/ingenieria/diseno/muroSotano.js";
import {cargarPlantillaAdaptativa} from "../../scripts/agente/plantilla.mjs";
import {plano} from "../../scripts/agente/planos.mjs";

const caja = (x0, y0, x1, y1) => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
const columna = (x, y, extra = {}) => ({eje: "?", tipo: "C1", x, y, b: 0.4, h: 0.4, contorno: caja(x - 0.2, y - 0.2, x + 0.2, y + 0.2), ...extra});
const eje = (nombre, p, q) => ({nombre, p: {x: p[0], y: p[1]}, q: {x: q[0], y: q[1]}});
const EJES = [eje("A", [0, 0], [0, 8]), eje("B", [6, 0], [6, 8]), eje("1", [0, 0], [6, 0]), eje("2", [0, 8], [6, 8])];
const planta = (extra = []) => ({titulo: "PLANTA", ejes: EJES, columnas: [[0, 0], [6, 0], [0, 8], [6, 8]].map(([x, y]) => columna(x, y)).concat(extra), listaColumnetas: [], columnetas: 0, muros: []});
const textos = (c) => c.primitivas.filter((p) => p.type === "text").map((p) => p.value);

test("sótano: el muro va al ras exterior de las columnas y se corta en ellas; sin grilla no se dibuja", () => {
  const b = bandasDeMuro(planta(), 0.25);
  assert.equal(b.length, 4);
  const abajo = b.find((x) => x.lado === "abajo");
  assert.ok(Math.abs(abajo.caja.y0 + 0.2) < 1e-9 && Math.abs(abajo.caja.y1 - 0.05) < 1e-9);
  assert.equal(abajo.tramos.length, 1);
  assert.ok(Math.abs(abajo.tramos[0].x1 - abajo.tramos[0].x0 - 5.6) < 0.02, "largo libre entre columnas");
  assert.equal(bandasDeMuro({...planta(), ejes: EJES.slice(0, 2)}, 0.25), null);
});

test("sótano: la planta lleva el muro diseñado, su cota y lo que falta; una columna sin planta arriba queda por diseñar", () => {
  const muro = muroDeSotano([{nombre: "SÓTANO", cota: -3}]), base = planta();
  const p = plantaDeSotano({lectura: planta([columna(3, 4)]), items: [], muro, nombre: "SÓTANO", cota: -3, base});
  const t = textos(p).join(" | ");
  assert.equal(p.titulo, "PLANO DE SÓTANO");
  assert.match(t, new RegExp(`MURO DE SÓTANO e=${muro.espesor.toFixed(2)}`));
  assert.match(t, /N\.P\.T\. -3\.00/);
  assert.match(t, /POR VERIFICAR CON EL EMPUJE DEL TERRENO/);
  assert.match(t, /\(1\) COLUMNA 0\.40x0\.40 SOLO EN ESTE NIVEL: POR CONFIRMAR Y DISEÑAR/);
  assert.deepEqual(p.sueltas, ["0.40x0.40"]);
  const sinCota = plantaDeSotano({lectura: planta(), items: [], muro, base});
  assert.match(textos(sinCota).join(" | "), /N\.P\.T\. POR CONFIRMAR/);
  assert.deepEqual(sinCota.sueltas, []);
});

test("cisterna: dos plantas con el espesor y la malla del diseño, y el empuje por verificar", () => {
  const c = cisternaCompleta(caja(10, 20, 13, 22), {alturaInterior: 2}), [fondo, techo] = plantasDeCisterna(c);
  assert.deepEqual([fondo.titulo, techo.titulo], ["PLANO DE CISTERNA", "PLANO DE CISTERNA - PLANTA SUPERIOR"]);
  assert.ok(textos(fondo).includes((3 + 2 * c.muro).toFixed(2)), "medida exterior = interior + dos muros");
  assert.ok(textos(fondo).some((t) => t.includes(`MUROS e=${c.muro.toFixed(2)}`) && t.includes(`Ø${c.acero.barra} @${c.acero.sep.toFixed(2)}`)));
  for (const p of [fondo, techo]) assert.ok(textos(p).some((t) => /POR VERIFICAR/.test(t)));
  assert.ok(textos(techo).some((t) => t.includes(`LOSA MACIZA e=${c.techo.toFixed(2)}`)));
  assert.ok(textos(plantasDeCisterna(c, {fondoPlatea: 0.6})[0]).some((t) => t === "FONDO: PLATEA e=0.60"));
  assert.deepEqual(plantasDeCisterna(null), []);
});

test("contorno desplazado: un recinto en L crece lo mismo en todos sus lados, dibujado en cualquier sentido", () => {
  const L = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]].map(([x, y]) => ({x, y})), area = (Q) => Math.abs(Q.reduce((s, p, i) => s + p.x * Q[(i + 1) % Q.length].y - Q[(i + 1) % Q.length].x * p.y, 0) / 2);
  for (const Q of [L, [...L].reverse()]) assert.ok(Math.abs(area(desplazarContorno(Q, 0.2)) - (12 + 16 * 0.2 + 4 * 0.04)) < 1e-6);
});

test("tribuna: losa inclinada y viga calculadas con su carga viva, en el modelo y por verificar", () => {
  const gradas = [0.45, 0.9, 1.35].map((nivel, i) => ({nivel, contorno: caja(1, 5 + i * 0.8, 5, 5.8 + i * 0.8)}));
  const r = planoTribunas([{contorno: caja(1, 5, 5, 7.4), gradas, ancho: 0.8, contrahuella: 0.45, largo: 4}], planta());
  assert.equal(r.planta.titulo, "PLANO DE TRIBUNA");
  assert.equal(r.detalles.length, 1);
  const m = r.modelo[0];
  assert.equal(Math.round(m.cargas.CV * 1000), CARGA_VIVA_TRIBUNA); // t/m²
  assert.ok(m.garganta >= m.luz / 20 - 1e-9, "E.060 Tabla 9.1");
  assert.ok(m.long && m.viga.inf && m.porVerificar === true);
  assert.equal(m.viga.luz > 5, true, "la viga va de columna a columna");
  assert.ok(r.avisos.some((a) => /confírmala/.test(a)) && r.avisos.some((a) => /no está en la cimentación/.test(a)));
  assert.equal(planoTribunas([], planta()), null);
});

async function generar(ruta, datos, tocar = () => {}) {
  const {AcDbLibreDwgMainThreadConverter} = await import("@mlightcad/libredwg-converter/node");
  dm.AcDbDatabaseConverterManager.instance.register(dm.AcDbFileType.DWG, new AcDbLibreDwgMainThreadConverter());
  const b = readFileSync(ruta), db = new dm.AcDbDatabase();
  await db.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), {readOnly: true}, dm.AcDbFileType.DWG);
  const pl = await cargarPlantillaAdaptativa();
  const ctx = createDrawingContext({getDatabase: () => db, dm, loadTemplate: async () => pl, getProjectData: () => ({df: "2.00", zona: "4", suelo: "S3", categoria: "A2", ...datos})});
  const leer = ctx.readPlan; // el plano se vuelve a leer al generar: el cambio se aplica a cada lectura
  ctx.readPlan = function () { const p = leer.call(this); tocar(p); return p; };
  const r = await SKILLS.find((s) => s.name === "plano_estructuras").run({}, ctx);
  assert.equal(r.ok, true, r.error);
  return {r, ctx, titulos: ctx.memoria.paqueteLaminas.secciones.map((s) => String(s.titulo ?? ""))};
}

const conAzotea = plano("estructuras", "ilo/5. MODULO 05 Arquitectura.dwg");
test("azotea: una vista «TECHO» que rotula AZOTEA dentro lo es; la nota «VER PLANO DE AZOTEA» no cuenta", {skip: !existsSync(conAzotea) && "sin el plano"}, async () => {
  const si = await generar(conAzotea, {});
  assert.ok(si.titulos.some((t) => /TABIQUERÍA AZOTEA/.test(t)), si.titulos.join(" | "));
  assert.ok(si.titulos.some((t) => /TABIQUERÍA 1°/.test(t)), "el primer piso también lleva su tabiquería");
  let cambiados = 0;
  const no = await generar(conAzotea, {}, ({items}) => { for (const t of items) if (t.tipo === "texto" && /^\W*AZOTEA\b/i.test(String(t.texto ?? "").replace(/\\[A-Za-z][^;]*;|[{}]/g, ""))) { t.texto = "VER PLANO DE AZOTEA"; cambiados++; } });
  assert.ok(cambiados > 0);
  assert.ok(!no.titulos.some((t) => /AZOTEA/.test(t)), no.titulos.join(" | "));
});

const conSotano = plano("estructuras", "EUCALIPTO.dwg");
test("sótano: sale su plano y la lectura de su planta no llega al modelo, a lo guardado ni a la respuesta", {skip: !existsSync(conSotano) ? "sin el plano" : process.env.PRUEBAS_LARGAS !== "1" && "tarda unos minutos: PRUEBAS_LARGAS=1"}, async () => {
  const {r, ctx, titulos} = await generar(conSotano, {});
  assert.ok(titulos.some((t) => /PLANO DE SÓTANO/.test(t)), titulos.join(" | "));
  const m = ctx.memoria.modeloEstructural;
  assert.ok(m.sotanos.length >= 1);
  for (const s of m.sotanos) for (const k of ["lectura", "k", "caja"]) assert.ok(!(k in s), `${k} en modelo.sotanos`);
  const guardado = JSON.stringify({m, p: ctx.memoria.paqueteLaminas?.secciones, r});
  assert.ok(!/"listaColumnetas"/.test(guardado), "ninguna lectura cruda");
  assert.ok(m.cisternas.every((c) => c.porVerificar === true));
});
