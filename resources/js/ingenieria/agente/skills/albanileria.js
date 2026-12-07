// verificar_albanileria: la planta como albañilería confinada según la E.070 (diseno/albanileria.js), con
// la demanda de la E.030-2018. Informa con su artículo cada resultado, marca cada muro en el dibujo
// (verde cumple, rojo no) y dice qué hacer: confinar, agregar columnetas, engrosar o agregar placas.
import {L, text} from "../../cad/primitives.js";
import {murosDelEdificio} from "../../planos/cimentacionPlano.js";
import {CARGAS_POR_DEFECTO} from "../../diseno/estructura.js";
import {UNIDADES, areasDeInfluencia, bloquesDeLaPlanta, columnasDelMuro, murosDeAlbanileria, separacionDeConfinamiento, verificarAlbanileria} from "../../diseno/albanileria.js";
import {CRITERIOS} from "../../criterios/criteriosEstructurales.js";
import {datosTecnicos, parametrosSismicos} from "../../criterios/datosProyecto.js";
import {criteriosMetrado} from "../../metrado/metrado.js";
import {columnetasAgregadasDe} from "../columnetasAgregadas.js";
import {correccionesDeSesion, leerEstructura, materialesDeSesion, rehacerLaminas} from "./estructuraPlano.js";
import {conMateriales} from "../../criterios/materiales.js";

const CLAVE = "verificacion:albanileria";
const ok = (b) => (b ? "✓" : "✗");

// La planta de las láminas, sus muros (en metros) y lo que los confina.
export function plantaDeAlbanileria(ctx) {
  const e = ctx.memoria?.estructura?.columnas?.length ? ctx.memoria.estructura : leerEstructura(ctx, "", ctx.memoria?.ultimaGeneracion?.args?.vista ?? null);
  const plano = ctx.readPlan();
  const {tramos, huella} = murosDelEdificio({columnas: e.columnas, items: plano.itemsArquitectura ?? plano.items, k: e.escala, cerrarPuertas: false});
  const confinantes = [...e.columnas, ...(e.listaColumnetas ?? []), ...columnetasAgregadasDe(ctx)];
  const espesorFijo = correccionesDeSesion(ctx.memoria?.decisionesSesion).espesorMuro ?? null;
  const ladrillo = criteriosMetrado().ladrillo;
  const muros = murosDeAlbanileria(tramos, {confinantes, ladrillo, espesorFijo});
  return {e, plano, tramos, huella, confinantes, muros, k: e.escala || 1};
}

// Altura de piso: la del modelo dibujado (NPT del 1er entrepiso o techo / niveles); si no, el criterio.
// El techo se divide entre los niveles del modelo DIBUJADO (no los que dijo el ingeniero: una planta de un
// nivel con techo a 3.00 m no son tres pisos de 1.00 m). Fuera de 2.20–4.50 m no se cree: criterio.
export function alturaDePiso(ctx) {
  const m = ctx.memoria?.modeloEstructural;
  const razonable = (h) => h >= 2.2 && h <= 4.5;
  if (Array.isArray(m?.entrepisos) && m.entrepisos.length && razonable(m.entrepisos[0])) return {h: m.entrepisos[0], fuente: "NPT del 1er entrepiso de la arquitectura"};
  const h = m?.techo / Math.max(1, m?.niveles || 1);
  if (razonable(h)) return {h, fuente: "altura del techo de la arquitectura"};
  return {h: CARGAS_POR_DEFECTO.alturaPiso, fuente: "criterio del despacho: no leí la altura de los pisos"};
}

// Diseño de confinamientos (Art. 27) en pocas líneas: las columnas y soleras iguales van juntas.
const seccion = (c) => `${c.b.toFixed(0)}×${c.d ?? c.h} cm, ${c.barras.n} φ ${c.barras.barra}`;
function agrupar(lista) {
  const g = new Map();
  for (const {clave, muro} of lista) { const x = g.get(clave) ?? []; x.push(muro); g.set(clave, x); }
  return [...g].sort((a, b) => b[1].length - a[1].length).map(([clave, muros]) => `${clave} (${muros.length}: ${muros.slice(0, 4).join(", ")}${muros.length > 4 ? "…" : ""})`);
}
export function textoConfinamientos(r) {
  if (!r.diseno?.length) return ["• Confinamientos (Art. 27): no hay muros confinados que diseñar."];
  // Con la planta sin densidad (19.2b) o sin resistencia (26.4), pocos muros cargan todo el sismo y salen
  // confinamientos enormes: el diseño se muestra, pero advirtiendo que primero hay que corregir la planta.
  const plantaOk = ["X", "Y"].every((d) => r.densidad[d].cumple) && r.pisos.every((q) => q.X?.resistencia && q.Y?.resistencia);
  const aviso = plantaOk ? [] : ["  ⚠ Este diseño es el de la planta tal como está: no cumple densidad (19.2b) o resistencia (26.4) y pocos muros cargan todo el sismo, por eso salen columnas grandes. Corrige primero la planta (confina muros, agrega placas) y vuelve a verificar."];
  const ext = agrupar(r.diseno.map((d) => ({clave: `${seccion(d.piso1.extrema)}, ${d.piso1.extrema.estribos}`, muro: d.id})));
  const intr = agrupar(r.diseno.filter((d) => d.piso1.interior).map((d) => ({clave: `${seccion(d.piso1.interior)}, ${d.piso1.interior.estribos}`, muro: d.id})));
  const sol = agrupar(r.diseno.map((d) => ({clave: `${d.piso1.solera.b.toFixed(0)}×${d.piso1.solera.h.toFixed(0)} cm, ${d.piso1.solera.barras.n} φ ${d.piso1.solera.barras.barra}`, muro: d.id})));
  const agrietados = r.diseno.flatMap((d) => d.superiores.filter((s) => s.agrietado).map((s) => `${d.id} (piso ${s.piso})`));
  return [
    `• Confinamientos del 1er piso (Art. 27.3, Tabla 11, f'c ${CRITERIOS.concreto.columnetas} kg/cm²; amplificación Vm1/Ve1 entre 2 y 3, 27c):`,
    ...aviso,
    `  Columnas extremas: ${ext.join("; ")}.`,
    ...(intr.length ? [`  Columnas interiores: ${intr.join("; ")}.`] : []),
    `  Soleras (tracción Ts, 27.3.b): ${sol.join("; ")}; estribos [] 6mm 1@5, 4@10, r@25.`,
    r.N > 1 ? `  Pisos superiores: ${agrietados.length ? `se agrietan (27.2) y se diseñan como el 1er piso: ${agrietados.slice(0, 5).join(", ")}${agrietados.length > 5 ? "…" : ""}; el resto` : "ninguno se agrieta (27.2):"} columnas extremas a tracción y núcleo a compresión (27.4).` : null,
  ].filter(Boolean);
}

// Las líneas del informe de un bloque (o de la planta entera si es uno solo).
function lineasDelBloque({r, sep, Ap, b}) {
  return [
    `• Densidad de muros (19.2b, Σ L·t / Ap ≥ Z·U·S·N/56 = ${r.densidad.X.requerida.toFixed(4)}; Ap = ${Ap.toFixed(1)} m²):`,
    ...["X", "Y"].map((d) => `  ${d}: ${r.densidad[d].confinados.toFixed(4)} ${ok(r.densidad[d].cumple)} con ${r.densidad[d].muros} muro(s) confinado(s)${r.densidad[d].placas ? ` y ${r.densidad[d].placas} placa(s)` : ""}${r.densidad[d].sinConfinar ? `; ${r.densidad[d].sinConfinar} sin confinar (confinándolos: ${r.densidad[d].siTodosConfinados.toFixed(4)})` : ""}.`),
    `• Espesor efectivo (19.1a, t ≥ h/${r.espesor.divisor} = ${r.espesor.tMin.toFixed(3)} m con h libre ${r.hLibre.toFixed(2)} m): ${r.espesor.cumple ? "✓" : `✗ en ${r.espesor.delgados.length} muro(s)${r.espesor.delgados.length <= 6 ? ` (${r.espesor.delgados.join(", ")})` : ""}: con ${(r.espesor.tMin * 100).toFixed(1)} cm hace falta muro de cabeza o bajar la altura libre a ${(Math.min(...b.muros.filter((m) => m.contribuye).map((m) => m.t)) * r.espesor.divisor).toFixed(2)} m`}.`,
    `• Columnas de confinamiento a lo sumo cada ${sep.limite.toFixed(2)} m (20.1b): ${sep.fuera.length ? `✗ ${sep.fuera.length} paño(s) más largos (${sep.fuera.slice(0, 5).map((s) => `${s.muro} ${s.largo.toFixed(2)} m`).join(", ")}) → di «propón las columnetas que faltan»` : "✓"}.`,
    `• Sismo (E.030-2018, R = 3 por la E.070 22a): T = ${r.sismo.T.toFixed(2)} s, C = ${r.sismo.C.toFixed(2)}, P = ${r.sismo.P.toFixed(1)} t, V severo = ${r.sismo.Vsevero.toFixed(1)} t (moderado, la mitad).`,
    `• Rigidez de los muros (24.6): sección transformada (concreto de las columnas × Ec/Em = ${r.rigidez.relacionEcEm})${r.rigidez.conAlas ? ` y alas de los muros transversales en ${r.rigidez.conAlas} muro(s)` : ", sin muros transversales que sumar"}.`,
    ...r.pisos.map((q) => `• Piso ${q.piso}: ${["X", "Y"].map((d) => (q[d]?.sinMuros ? `${d} sin muros confinados ✗` : `${d} ΣVm ${q[d].sumaVm.toFixed(1)} t ${q[d].resistencia ? "≥" : "<"} VE ${q[d].VE.toFixed(1)} t ${ok(q[d].resistencia)}${q[d].fisuran.length ? `, fisuran (26.2): ${q[d].fisuran.slice(0, 6).join(", ")}` : ", sin fisuras (26.2) ✓"}${q[d].elastico ? ", elástico (26.4e)" : ""}`)).join(" · ")}`),
    `• Esfuerzo axial (19.1b, Pm con toda la sobrecarga): ${r.axialCumple ? "✓ en todos los muros" : `✗ en ${r.axial.filter((a) => !a.cumple).length} muro(s): ${r.axial.filter((a) => !a.cumple).slice(0, 4).map((a) => `${a.id} σm ${(a.sigma / 10).toFixed(1)} > ${(a.limite / 10).toFixed(1)} kg/cm²`).join(", ")} → mejor albañilería (f'm), más espesor o menos carga`}.`,
    `• Refuerzo horizontal (27.1, Vu ≥ Vm, σm ≥ 0.05 f'm o más de 3 pisos): ${r.diseno.filter((d) => d.refuerzoHorizontal).length ? `en ${r.diseno.filter((d) => d.refuerzoHorizontal).length} muro(s), cuantía ≥ 0.001 anclada 12.5 cm en las columnas` : "no hace falta"}.`,
    ...textoConfinamientos(r),
    r.cumple ? "Cumple estas verificaciones de la E.070." : `No cumple todo: ${[!r.densidad.X.cumple || !r.densidad.Y.cumple ? "confina más muros (columnetas en sus extremos), engrosa muros (de cabeza) o agrega placas" : null, sep.fuera.length ? "agrega columnetas intermedias" : null, r.pisos.some((q) => q.X?.fisuran?.length || q.Y?.fisuran?.length) ? "en los muros que fisuran, más longitud o espesor" : null].filter(Boolean).join("; ")}.`,
  ];
}

export const ALBANILERIA_SKILLS = [
  {
    name: "verificar_albanileria",
    description: "Verifica la planta como ALBAÑILERÍA CONFINADA según la E.070 (densidad mínima de muros 19.2b, espesor mínimo 19.1a, separación de columnas de confinamiento 20.1b, control de fisuración 26.2 y resistencia al corte del edificio 26.4) con el sismo de la E.030 (Z, U, S de los datos del proyecto). Marca cada muro en el dibujo y dice qué falta. Úsalo para 'verifica los muros', 'densidad de muros', 'cumple la E.070', 'revisa la albañilería'. unidad: artesanal, industrial (por defecto) o rejilla.",
    parameters: {type: "object", properties: {
      unidad: {type: "string", enum: Object.keys(UNIDADES), description: "Ladrillo de arcilla (E.070 Tabla 9); por defecto King Kong industrial"},
      niveles: {type: "integer", description: "Número de pisos, si el ingeniero lo dijo"},
      aplicar: {type: "boolean", description: "true: llevar el diseño de columnetas y soleras al cuadro de columnetas y al metrado y rehacer las láminas ('aplica el diseño de muros'); false: volver al criterio del despacho"},
    }},
    // Con los materiales del proyecto (f'c de columnetas, fy, recubrimiento) que el ingeniero corrigió.
    run(args, ctx) { return conMateriales(materialesDeSesion(ctx), () => this.verificar(args, ctx)); },
    async verificar(args, ctx) {
      const datos = {...(ctx.datosProyecto?.() ?? {})};
      const tec = datosTecnicos(datos);
      const faltan = ["zona", "suelo", "categoria"].filter((c) => tec[c] === null);
      if (faltan.length) return {ok: false, error: `Para la E.070 necesito la demanda sísmica de la E.030: falta ${faltan.join(", ")} (▤ Datos del proyecto, o dímelo: «zona 4, suelo S2, vivienda»).`};
      const ps = parametrosSismicos(tec);
      let p;
      try { p = plantaDeAlbanileria(ctx); } catch (error) { return {ok: false, error: `No pude leer la planta: ${error?.message ?? error}`}; }
      if (!p.muros.some((m) => m.contribuye)) return {ok: false, error: "No encontré muros de 1.20 m o más en la planta (E.070 17c): ¿la arquitectura tiene los muros en una capa de muros?"};
      const niveles = Number(args.niveles) || tec.niveles || ctx.memoria?.modeloEstructural?.niveles || p.e.niveles || 1;
      const nivelesDados = Boolean(Number(args.niveles) || tec.niveles);
      const alt = alturaDePiso(ctx, niveles);
      // Bloques: los separa una junta sísmica (E.030 5.3) o la distancia (otra planta dibujada al lado).
      // Cada uno se verifica con su área, su peso y su centro.
      const textos = (p.plano.itemsArquitectura ?? p.plano.items ?? []).filter((it) => it.tipo === "texto" && it.texto && it.centro).map((it) => ({texto: it.texto, x: it.centro.x / p.k, y: it.centro.y / p.k}));
      const {juntas, bloques} = bloquesDeLaPlanta(p.muros, p.confinantes, p.huella, {textos});
      const comunes = {...ps, zona: tec.zona, niveles, alturaPiso: alt.h, espesorLosa: 0.2, cargaMuerta: CARGAS_POR_DEFECTO.cargaMuerta, cargaViva: 0.2,
        unidad: args.unidad ?? "industrial", fc: 175, fcConfinamiento: CRITERIOS.concreto.columnetas};
      const resultados = bloques.map((b) => {
        const xs = b.poligono.map((q) => q.x), ys = b.poligono.map((q) => q.y);
        const Ap = b.area;
        const columnas = p.e.columnas.filter((c) => b.confinantes.includes(c));
        const placas = columnas.filter((c) => c.clase === "placa").map((c) => ({direccion: c.b >= c.h ? "X" : "Y", L: Math.max(c.b, c.h), t: Math.min(c.b, c.h)}));
        // Cargas de gravedad por área de influencia (24.1) y columnas de cada muro (Tabla 11: Nc, Lm, posiciones).
        const areasColumnas = new Map();
        const areas = areasDeInfluencia(b.muros, columnas, b.poligono, Ap > 600 ? 0.5 : 0.25, areasColumnas);
        const confinamiento = new Map(b.muros.map((m) => [m.id, columnasDelMuro(m, b.confinantes)]));
        const r = verificarAlbanileria(b.muros, {...comunes, area: Ap,
          centro: {x: xs.reduce((s, v) => s + v, 0) / xs.length, y: ys.reduce((s, v) => s + v, 0) / ys.length},
          ancho: {X: Math.max(...xs) - Math.min(...xs), Y: Math.max(...ys) - Math.min(...ys)},
          placas, areas, areasColumnas, confinamiento, confinantes: b.confinantes});
        const sep = separacionDeConfinamiento(b.muros, b.confinantes, {alturaEntreSoleras: alt.h});
        // E.070 17f: juntas de control a lo sumo cada 25 m con unidades de arcilla (todas las de la Tabla 9 aquí).
        // Largo medido en las direcciones de los muros (la del muro más largo y su normal), no en diagonal.
        const guia = b.muros.reduce((g, m) => (!g || m.L > g.L ? m : g), null)?.d ?? {x: 1, y: 0};
        const rango = (u) => { const v = b.poligono.map((q) => q.x * u.x + q.y * u.y); return Math.max(...v) - Math.min(...v); };
        const largo = Math.max(rango(guia), rango({x: -guia.y, y: guia.x}));
        return {b, r, sep, Ap, largo};
      });
      const sepTodas = {limite: resultados[0].sep.limite, fuera: resultados.flatMap((x) => x.sep.fuera)};
      ctx.memoria.verificacionAlbanileria = {resultado: resultados[0].r, bloques: resultados.map((x) => ({resultado: x.r, area: x.Ap, muros: x.b.muros.map((m) => m.id)})), juntas, separacion: sepTodas};
      ctx.memoria.disenoAlbanileria = resultados.flatMap((x) => x.r.diseno); // para el cuadro de columnetas y el metrado

      // Marcas en el dibujo: cada muro que cuenta, con su código y si cumple (verde) o no (rojo).
      const peor = new Map(), delgados = new Set(resultados.flatMap((x) => x.r.espesor.delgados));
      for (const {r} of resultados) for (const piso of r.pisos) for (const d of ["X", "Y"]) for (const f of piso[d]?.filas ?? []) peor.set(f.id, Math.max(peor.get(f.id) ?? 0, f.relacion));
      const prim = p.muros.filter((m) => m.contribuye).map((m) => {
        const mal = !m.confinado || (peor.get(m.id) ?? 0) > 1 || delgados.has(m.id) || sepTodas.fuera.some((s) => s.muro === m.id);
        const rot = m.direccion === "X" ? 0 : 90;
        // Color explícito (rojo / verde): sin él la entidad queda «por bloque» y el visor la pinta blanca.
        return {...text(mal ? L.VERIF_NO : L.VERIF_OK, [m.centro.x, m.centro.y], `${m.id}${!m.confinado ? " sin confinar" : peor.has(m.id) ? ` ${peor.get(m.id).toFixed(2)}` : ""}`, 0.12, rot), color: mal ? 1 : 3};
      });
      try {
        ctx.borrarGeneracion?.(CLAVE);
        ctx.iniciarGeneracion?.(CLAVE);
        // Encuadra la planta verificada (con 1 m de aire) para que se vean las marcas.
        const k = p.k, mx = p.muros.flatMap((m) => [m.a.x, m.b.x]), my = p.muros.flatMap((m) => [m.a.y, m.b.y]);
        ctx.draw(prim, "Agente: verificación E.070", {unitsPerMeter: k, zoom: {x0: (Math.min(...mx) - 1) * k, y0: (Math.min(...my) - 1) * k, x1: (Math.max(...mx) + 1) * k, y1: (Math.max(...my) + 1) * k}});
        ctx.cerrarGeneracion?.(CLAVE);
      } catch { /* sin dibujo: el informe basta */ }

      const r0 = resultados[0].r, varios = resultados.length > 1;
      const sMin = Math.max(0.006 * niveles * alt.h, 0.03); // E.030 5.3: s = 0.006 h ≥ 0.03 m
      const separados = bloques.some((b) => b.separados);
      const lineas = [
        `Verificación de albañilería confinada (E.070-2006, sismo E.030-2018): ${niveles} piso(s) con esta planta como típica, ${r0.unidad.nombre} (f'm ${r0.unidad.fm} y v'm ${r0.unidad.vm} kg/cm², Tabla 9), altura de piso ${alt.h.toFixed(2)} m (${alt.fuente}).`,
        ...(varios ? [`La planta tiene ${resultados.length} bloques (${[juntas.length ? `${juntas.length} junta(s) sísmica(s) de ${[...new Set(juntas.map((j) => (j.ancho * 100).toFixed(1)))].join(", ")} cm` : null, separados ? "dibujos separados más de 2 m: ¿otras plantas puestas al lado? Si son niveles de la misma vivienda, verifica solo la del 1er piso" : null].filter(Boolean).join("; ")}): cada uno se verifica por su cuenta, con su área, su peso y su centro${juntas.length ? " (E.030 5.3: los separados por junta son estructuras aparte)" : ""}.`] : []),
        // El lector de muros puede tomar los dos muros de una junta angosta como uno solo: se dice cuál falta.
        ...juntas.filter((j) => [-1, 1].some((sg) => !p.muros.some((w) => Math.abs(w.d.x * j.n.x + w.d.y * j.n.y) < 0.1 && sg * (w.centro.x * j.n.x + w.centro.y * j.n.y - j.c) > 0
          && Math.abs(w.centro.x * j.n.x + w.centro.y * j.n.y - j.c) < (w.espesorLeido ?? w.t) / 2 + j.ancho / 2 + 0.05)))
          .map((j) => `⚠ En la junta de ${(j.ancho * 100).toFixed(1)} cm leí el muro de un solo lado: el otro bloque se verifica sin él (del lado seguro en densidad y resistencia). Si ese muro existe, confírmalo en la arquitectura.`),
        ...juntas.filter((j) => j.ancho < sMin - 1e-3).map((j) => `⚠ Junta de ${(j.ancho * 100).toFixed(1)} cm: la E.030 5.3 pide s ≥ 0.006 h ≥ 3 cm = ${(sMin * 100).toFixed(1)} cm para ${niveles} piso(s) de ${alt.h.toFixed(2)} m (y no menos de 2/3 de los desplazamientos; texto de la traducción del IISEE). Ensánchala o confírmala con el análisis.`),
        ...resultados.flatMap((x, i) => [
          ...(varios ? [`■ Bloque ${i + 1} de ${resultados.length}: ${x.b.muros.filter((m) => m.contribuye).length} muros portantes (${x.b.muros.filter((m) => m.contribuye).slice(0, 3).map((m) => m.id).join(", ")}…), Ap = ${x.Ap.toFixed(1)} m².`] : []),
          ...lineasDelBloque(x),
          ...(x.largo > 25 ? [`⚠ ${varios ? `El bloque ${i + 1}` : "La planta"} mide ${x.largo.toFixed(1)} m: con ladrillo de arcilla la E.070 17f pide juntas de control a lo sumo cada 25 m.`] : []),
        ]),
        "Supuestos (los confirma el ingeniero): planta típica en todos los pisos; cargas de la losa por área de influencia (24.1) con CM 0.75 y CV 0.20 t/m²; L con las columnas (19.2b, 26.3); rigidez con alas de muros transversales y columnas transformadas (24.6); Pc con la carga directa, medio paño a cada lado y los muros transversales (Tabla 11); δ = 1 con dos muros transversales y 0.8 sin ellos o con uno (27.3); μ = 0.8 (juntas sin tratar), estribos cerrados de 6 mm, f'c 175 y fy 4200 kg/cm²; muro confinado = llega a columna o columneta en sus dos extremos. En el dibujo: código del muro y Ve / 0.55 Vm (verde cumple, rojo no).",
        ...new Set(resultados.flatMap((x) => x.r.avisos)),
        ...(nivelesDados ? [] : [`Usé ${niveles} piso(s) porque no me dijiste cuántos: la densidad (19.2b) y el sismo dependen de N; ponlo en ▤ Datos del proyecto (Número de niveles) o pídeme «verifica los muros para 3 pisos».`]),
      ];
      const r = {cumple: resultados.every((x) => x.r.cumple), diseno: resultados.flatMap((x) => x.r.diseno)};
      // Aplicar (o quitar) el diseño E.070 en las láminas: cuadro de columnetas y metrado.
      if (typeof args.aplicar === "boolean") {
        if (args.aplicar) ctx.memoria.aplicarDisenoAlbanileria = true; else delete ctx.memoria.aplicarDisenoAlbanileria;
        const rh = await rehacerLaminas(ctx);
        lineas.push(!rh ? "Aún no hay láminas: el diseño irá en el cuadro de columnetas y el metrado cuando las generes."
          : rh.ok === false ? `No pude rehacer las láminas: ${rh.error ?? "error"}.`
          : args.aplicar ? `Rehice las láminas con el diseño E.070: el cuadro de columnetas y el metrado (columnetas y viguetas de amarre) llevan este refuerzo.${(rh.avisos ?? []).filter((a) => /E\.070/.test(a)).map((a) => ` ${a}`).join("")}`
          : "Rehice las láminas con el criterio del despacho (sin el diseño E.070).");
      } else if (r.diseno.length) lineas.push("Para llevar este diseño al cuadro de columnetas y al metrado, dime «aplica el diseño de muros».");
      return {ok: true, cumple: r.cumple, mensaje: lineas.join("\n")};
    },
  },
];
