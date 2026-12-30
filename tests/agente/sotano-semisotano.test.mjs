// B.6 y B.8 (plan 08/12): sótano y semisótano. Las plantas bajo tierra se reconocen por su título, su cota es el
// N.P.T. negativo leído (o queda por confirmar / sin leer, nunca inventada), el muro de sótano sale con la E.060
// (14.5.3.2, 14.3, 14.8.3, 7.7.1) y el criterio del despacho (0.25 m), con su detalle y su metrado. Sin sótano no
// cambia nada. La losa maciza del semisótano solo si el ingeniero la pide (la regla sigue «siempre aligerado»).
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {nivelBajoTierraDeTitulo, esPlantaBajoTierra, nptNegativo, nivelesBajoTierra, perimetroBajoTierra} from "../../resources/js/ingenieria/lectura/nivelesBajoTierra.js";
import {muroDeSotano} from "../../resources/js/ingenieria/diseno/muroSotano.js";
import {detalleMuroSotano} from "../../resources/js/ingenieria/laminas/detallesTipicos.js";
import {metradoEstructuras} from "../../resources/js/ingenieria/metrado/metrado.js";
import {correccionesDeSesion, ESTRUCTURA_SKILLS} from "../../resources/js/ingenieria/agente/skills/estructuraPlano.js";
import {detectarVistas, leerVista} from "../../resources/js/ingenieria/lectura/lectorPlano.js";
import {rutaCache, leerCache} from "../../scripts/agente/volcar-planos.mjs";

test("títulos de niveles bajo tierra: planta sí, losa/cimentación/muro no", () => {
  assert.deepEqual(nivelBajoTierraDeTitulo("PLANO- PLANTA DE SOTANO"), {tipo: "sotano", orden: 1});
  assert.deepEqual(nivelBajoTierraDeTitulo("Semisótano"), {tipo: "semisotano", orden: 0});
  assert.deepEqual(nivelBajoTierraDeTitulo("PLANTA 2° SÓTANO"), {tipo: "sotano", orden: 2});
  assert.deepEqual(nivelBajoTierraDeTitulo("SEGUNDO SOTANO"), {tipo: "sotano", orden: 2});
  assert.equal(nivelBajoTierraDeTitulo("PLANTA DE DISTRIBUCIÓN 1ER NIVEL"), null);
  assert.ok(esPlantaBajoTierra("PLANO- PLANTA DE SEMISOTANO"));
  for (const t of ["PLANO- PLANTA DE LOSA MACIZA SEMISOTANO", "PLANO- MURO SOTANO", "LOSA ALIGERADA SOTANO"]) assert.ok(!esPlantaBajoTierra(t), t);
  assert.equal(nptNegativo("NPT -4.55"), -4.55);
  assert.equal(nptNegativo("N.P.T: -1.75"), -1.75);
  assert.equal(nptNegativo("NPT.+4.57"), null);
});

const grilla = (x0, y0) => ({ejes: [
  {nombre: "A", p: {x: x0, y: y0}, q: {x: x0, y: y0 + 12}}, {nombre: "B", p: {x: x0 + 10, y: y0}, q: {x: x0 + 10, y: y0 + 12}},
  {nombre: "1", p: {x: x0, y: y0}, q: {x: x0 + 10, y: y0}}, {nombre: "2", p: {x: x0, y: y0 + 12}, q: {x: x0 + 10, y: y0 + 12}}]});
const vista = (titulo, x0) => ({titulo, caja: {x0, y0: 0, x1: x0 + 10, y1: 12}, radio: 0.25});
const texto = (t, x, y, alto = 0.1) => ({tipo: "texto", texto: t, centro: {x, y}, alto});

test("cota: la de la planta, la rotulada junto al nombre y, si no, por orden (por confirmar)", () => {
  const vistas = [vista("PLANTA DE SOTANO", 0), vista("PLANTA DE SEMISOTANO", 30), vista("PLANTA 1ER NIVEL", 60)];
  const items = [texto("NPT -4.55", 5, 6), texto("NPT -4.55", 3, 6), texto("NPT -4.73", 2, 2), texto("NPT -1.75", 200, 200)];
  const ns = nivelesBajoTierra({items, vistas, leer: () => grilla(0, 0)});
  assert.deepEqual(ns.map((n) => [n.nombre, n.nivel, n.cota, Boolean(n.porConfirmar)]), [["SÓTANO", -2, -4.55, false], ["SEMISÓTANO", -1, -1.75, true]]);
  // Rotulada en una leyenda («Semisotano» con su N.P.T. debajo).
  const rot = nivelesBajoTierra({items: [...items, texto("Semisotano", 100, 100), texto("NPT -1.80", 100, 99.85)], vistas, leer: () => grilla(0, 0)});
  assert.equal(rot[1].cota, -1.8);
  assert.ok(!rot[1].porConfirmar);
  // Sin N.P.T. negativos: cota null (se avisa), nunca inventada.
  const sin = nivelesBajoTierra({items: [], vistas, leer: () => grilla(0, 0)});
  assert.deepEqual(sin.map((n) => n.cota), [null, null]);
  // Sin plantas bajo tierra: nada.
  assert.deepEqual(nivelesBajoTierra({items, vistas: [vista("PLANTA 1ER NIVEL", 0)], leer: () => grilla(0, 0)}), []);
});

test("perímetro: lados por los ejes extremos y largo libre sin las columnas del borde", () => {
  const l = {...grilla(0, 0), columnas: [{contorno: [{x: 0, y: 0}, {x: 0.4, y: 0}, {x: 0.4, y: 0.6}, {x: 0, y: 0.6}]}, {contorno: [{x: 0, y: 11.4}, {x: 0.4, y: 11.4}, {x: 0.4, y: 12}, {x: 0, y: 12}]}]};
  const p = perimetroBajoTierra(l);
  assert.equal(p.perimetro, 44);
  assert.deepEqual(p.lados.find((x) => x.eje === "A"), {eje: "A", largo: 12, columnas: 2, libre: 10.8});
  assert.equal(p.lados.find((x) => x.eje === "1").libre, 9.6);
});

test("muro de sótano: 0.25 m del despacho, nunca menos de 0.20 (E.060 14.5.3.2), acero mínimo en dos caras", () => {
  const m = muroDeSotano([{nombre: "SÓTANO", cota: -4.55}, {nombre: "SEMISÓTANO", cota: -1.75}]);
  assert.equal(m.espesor, 0.25);
  assert.equal(m.capas, 2); // E.060 14.8.3
  assert.deepEqual([m.vertical.barra, m.vertical.sep, m.horizontal.barra, m.horizontal.sep], ['3/8"', 0.35, '3/8"', 0.25]); // 14.3.1: 0.0015 y 0.002
  assert.deepEqual(m.alturas, [2.8, 1.75]);
  assert.ok(m.avisos.some((a) => /EMS/.test(a) && /POR VERIFICAR/.test(a)));
  const delgado = muroDeSotano([{nombre: "SÓTANO", cota: -3}], {espesor: 0.15});
  assert.equal(delgado.espesor, 0.2);
  assert.ok(delgado.avisos.some((a) => /menor que el mínimo/.test(a)));
  assert.ok(muroDeSotano([{nombre: "SÓTANO", cota: null}]).avisos.some((a) => /No leí el N\.P\.T\./.test(a)));
});

test("detalle del muro de sótano: niveles, acero y lo que falta del EMS; sin cota no se dibuja", () => {
  const sotanos = [{nombre: "SÓTANO", cota: -4.55}, {nombre: "SEMISÓTANO", cota: -1.75, porConfirmar: true}];
  const d = detalleMuroSotano({sotanos, muro: muroDeSotano(sotanos), losa: 0.25});
  const t = d.primitivas.filter((p) => p.type === "text").map((p) => p.value);
  assert.equal(d.titulo, "DETALLE TÍPICO DE MURO DE SÓTANO");
  for (const re of [/N\.P\.T\. -4\.55 SÓTANO/, /N\.P\.T\. -1\.75 SEMISÓTANO \*/, /Ø3\/8" @0\.35 VERTICAL EN LAS 2 CARAS/, /Ø3\/8" @0\.25 HORIZONTAL/, /e=0\.25/, /E\.050 art\. 33\.3/, /VER PLANO DE CIMENTACIÓN/]) assert.ok(t.some((x) => re.test(x)), String(re));
  assert.equal(detalleMuroSotano({sotanos: [{nombre: "SÓTANO", cota: null}], muro: muroDeSotano([])}), null);
  const conLosa = detalleMuroSotano({sotanos: [sotanos[0], {...sotanos[1], losa: {tipo: "maciza", espesor: 0.25}}], muro: muroDeSotano(sotanos)});
  assert.ok(conLosa.primitivas.some((p) => p.type === "text" && /LOSA MACIZA e=0\.25 \(TECHO DEL SEMISÓTANO\)/.test(p.value)), "B.8: la maciza pedida se ve en la lámina");
});

const modeloBase = () => ({niveles: 2, techo: 5.6, losaTecho: true, cimentacion: {tipo: "zapatas", df: 5.75, hz: 0.6, zapatas: [{B: 2, L: 2}]}, columnas: [{tipo: "C1", b: 0.4, h: 0.6, area: 0.24, perimetro: 2, forma: "rectangular"}],
  refuerzoColumnas: [{tipo: "C1", refuerzo: '8Ø5/8"'}], plantas: [{niveles: 1, losas: 1, vigas: [], losa: {espesor: 0.25, areaBruta: 100, areaPanos: 90, panos: []}}]});

test("metrado: sin sótano igual que antes; con sótano, excavación masiva, muros y Df bajo el sótano", () => {
  const sin = metradoEstructuras(modeloBase());
  assert.ok(!sin.partidas.some((p) => /SOTANO/.test(p.descripcion)));
  const exc = (m) => m.partidas.find((p) => p.item === "02.01.02.01.01").total;
  assert.equal(exc(sin), 2 * 2 * (5.75 + 0.1));
  const lados = [{eje: "A", largo: 12, libre: 10.8}, {eje: "B", largo: 12, libre: 10.8}, {eje: "1", largo: 10, libre: 9.2}, {eje: "2", largo: 10, libre: 9.2}];
  const con = metradoEstructuras({...modeloBase(),
    sotanos: [{nombre: "SÓTANO", cota: -4.55, fuenteCota: "x", perimetro: {lados, largo: 12, ancho: 10}}, {nombre: "SEMISÓTANO", cota: -1.75, fuenteCota: "x", perimetro: {lados, largo: 12, ancho: 10}}],
    muroSotano: muroDeSotano([{nombre: "SÓTANO", cota: -4.55}, {nombre: "SEMISÓTANO", cota: -1.75}])});
  const p = (item) => con.partidas.find((x) => x.item === item);
  assert.ok(Math.abs(p("02.01.02.02").total - 12 * 10 * 4.65) < 1e-6, "excavación masiva al piso del sótano + falso piso");
  assert.ok(Math.abs(exc(con) - 2 * 2 * (1.2 + 0.1)) < 1e-6, "Df -5.75 absoluto: la zapata se excava 1.20 bajo el sótano");
  assert.ok(Math.abs(p("02.03.04.01").total - 40 * 0.25 * 4.55) < 1e-6, "concreto: largo libre × e × alto");
  assert.ok(Math.abs(p("02.03.04.02").total - 40 * 4.55 * 2) < 1e-6, "encofrado dos caras");
  assert.ok(p("02.03.04.03").total > 0);
});

test("B.8: «maciza en el semisótano» solo cambia esa losa; «solo aligerado» sigue apagando la maciza", async () => {
  const corregir = ESTRUCTURA_SKILLS.find((s) => s.name === "corregir_estructura");
  const dicho = async (valor) => {
    const ctx = {memoria: {propuesta: {propuesta: {decisiones: {}}, rasgos: {}}}, registrarAprendizaje: async () => ({ok: true})};
    assert.equal((await corregir.run({decision: "losa", valor}, ctx)).ok, true);
    return correccionesDeSesion(ctx.memoria.decisionesSesion);
  };
  assert.deepEqual(await dicho("maciza en el semisótano"), {losaSotanos: {semisotano: "maciza"}});
  assert.deepEqual(await dicho("solo aligerado salvo maciza en el semisótano"), {losaSotanos: {semisotano: "maciza"}});
  assert.deepEqual(await dicho("sin losa maciza en el sótano"), {losaMaciza: false, todaMaciza: false});
  assert.deepEqual(await dicho("sin losa maciza"), {losaMaciza: false, todaMaciza: false});
  assert.deepEqual(await dicho("solo aligerado"), {losaMaciza: false, todaMaciza: false});
});

const cache = rutaCache("EUCALIPTO.dwg");
test("edificio9: sótano −4.55 (leyenda) y semisótano −1.75 (por orden), muro como el del ingeniero", {skip: !existsSync(cache) && "sin la caché del plano"}, () => {
  const c = leerCache("EUCALIPTO.dwg"), items = Array.isArray(c) ? c : c.items;
  const ns = nivelesBajoTierra({items, vistas: detectarVistas(items), leer: (v) => leerVista(items, v, 1)});
  assert.deepEqual(ns.map((n) => [n.nombre, n.cota]), [["SÓTANO", -4.55], ["SEMISÓTANO", -1.75]]);
  // El ingeniero dibujó 10.40 (A), 7.90 (E), 19.50 (1) y 18.32 (3) m de muro de 0.25 entre columnas.
  const libre = Object.fromEntries(perimetroBajoTierra(ns[0].lectura).lados.map((l) => [l.eje, l.libre]));
  assert.deepEqual([libre.A, libre.E, libre["1"]], [10.4, 7.9, 19.5]);
  assert.ok(Math.abs(libre["3"] - 18.32) < 0.1);
});

test("muro de sótano: con el primer piso elevado llega a su losa, no a la vereda", () => {
  const niveles = [{nombre: "SÓTANO", cota: -4.55}, {nombre: "SEMISÓTANO", cota: -1.75}], m = muroDeSotano(niveles, {tope: 1.67});
  assert.deepEqual(m.alturas, [2.8, 3.42]);
  assert.ok(detalleMuroSotano({sotanos: niveles, muro: m}).primitivas.some((p) => /\+1\.67 1° PISO/.test(p.value ?? "")));
});
