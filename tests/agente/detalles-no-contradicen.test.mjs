// Una lámina no da dos separaciones: los detalles copiados de la biblioteca del despacho llevan los estribos de este
// proyecto (cuadro de columnas y de columnetas), no los del proyecto de origen.
import {test} from "node:test";
import assert from "node:assert/strict";
import {detallesEstandar, estribosDeNudo} from "../../resources/js/ingenieria/laminas/detallesEstandar.js";
import {detalleEstribos} from "../../resources/js/ingenieria/laminas/detallesTipicos.js";
import {afirmacionesDeDecisiones} from "../../resources/js/ingenieria/agente/coherencia.js";
import {CRITERIOS} from "../../resources/js/ingenieria/criterios/criteriosEstructurales.js";
import {cargarDetallesEstandar} from "../../scripts/agente/plantilla.mjs";

const fila = (tipo, estribo, nudo) => ({tipo, estribo, ...(nudo ? {estribado: {nudo}} : {})});

test("nudo: una sola medida en el cuadro se escribe; varias mandan al cuadro; sin medida no se toca", () => {
  assert.deepEqual(estribosDeNudo([fila("C1", '1/2"', 0.08), fila("C2", '1/2"', 0.08)]), {barra: '1/2"', sep: "0.08"});
  assert.deepEqual(estribosDeNudo([fila("C1", '3/8"', 0.08), fila("C2", '1/2"', 0.08)]), {});
  assert.deepEqual(estribosDeNudo([fila("C1", '3/8"', 0.08), fila("PL1", '3/8"')]), {});
  assert.equal(estribosDeNudo([fila("C1", '3/8"')]), null);
});

const piezas = cargarDetallesEstandar();
const conEstribos = (d) => d.contenido.primitivas.filter((p) => p.type === "text" && /estribo/i.test(p.value) && /@|CUADRO/.test(p.value)).map((p) => p.value.replace(/\\P/g, " "));
test("ningún detalle de la biblioteca contradice el cuadro de columnas ni el de columnetas", {skip: !piezas?.length && "sin la biblioteca"}, () => {
  for (const filas of [[fila("C1", '3/8"', 0.075)], [fila("C1", '1/2"', 0.08)], [fila("C1", '3/8"', 0.08), fila("C2", '1/2"', 0.1)]]) {
    const nudo = estribosDeNudo(filas), r = detallesEstandar(piezas, {espesor: 0.2, nudo}, {conLosa: true, conCanaleta: true, conMaciza: true});
    const refuerzo = conEstribos(r.find((d) => d.clave === "refuerzo")).join(" ");
    if (nudo.sep) assert.ok(refuerzo.includes(`Ø${nudo.barra}@${nudo.sep}m`), refuerzo); else assert.match(refuerzo, /SEGÚN CUADRO DE COLUMNAS/);
    // Todo estribo con separación en un detalle es el del nudo o el de las columnetas.
    const permitidas = new Set([...(nudo.sep ? [nudo.sep] : []), ...CRITERIOS.columnetas.distribucion.match(/\d\.\d+/g)].map(Number));
    for (const d of r) for (const t of conEstribos(d)) for (const m of t.matchAll(/@\s*(\d?\.\d+)/g)) assert.ok(permitidas.has(Number(m[1])), `${d.clave}: ${t}`);
  }
});

test("columneta: si el cuadro cambia de distribución, el detalle la sigue", {skip: !piezas?.length && "sin la biblioteca"}, () => {
  const r = detallesEstandar(piezas, {espesor: 0.2, columnetas: {estribo: '3/8"', distribucion: "1@0.05, 6@0.08, Rto.@0.15 C/E"}}, {conLosa: true});
  const t = conEstribos(r.find((d) => d.clave === "columneta_losa")).join(" ");
  assert.match(t, /3\/8" 1@0\.05, 6@0\.08 Rto\. @ 0\.15/);
});

test("detalle de estribos: hay fila para cada barra que el diseño puede poner, con gancho y doblez suficientes", () => {
  const t = detalleEstribos().primitivas.filter((p) => p.type === "text").map((p) => p.value), db = {'3/8"': 0.952, '1/2"': 1.27};
  for (const b of CRITERIOS.columnas.estribosPosibles) {
    const i = t.indexOf(b);
    assert.ok(i >= 0, `falta la fila de ${b}`);
    assert.ok(Number(t[i + 1]) >= Math.max(7.5, 8 * db[b]) && Number(t[i + 2]) >= 2 * db[b], `${b}: L=${t[i + 1]} R=${t[i + 2]}`);
  }
});

test("losa maciza del techo de la cisterna: se cuenta donde toca, y una maciza rotulada fuera del modelo sigue avisando", () => {
  const resumen = {losas: [{titulo: "PLANO DE LOSA ALIGERADA TECHO", espesor: 0.2, macizas: {}}], macizasAparte: {cisterna: 1}};
  const prueba = (r, ts) => { const a = afirmacionesDeDecisiones({}, r).find((x) => /maciza rotulados/.test(x.dato)); return a.prueba(ts); };
  const cisterna = `LOSA MACIZA e=0.20, f'c=280 kg/cm²: Ø1/2" @0.20 EN 2 CAPAS`;
  assert.equal(prueba(resumen, [cisterna]), true);
  assert.equal(prueba(resumen, [cisterna, "LOSA MACIZA E=25CM"]), false, "la que no está en el modelo se avisa");
  assert.equal(prueba(resumen, []), false, "la del modelo que no se dibujó, también");
  assert.equal(prueba({losas: resumen.losas}, [cisterna]), false);
});
