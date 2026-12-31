// Metrado de estructuras desde el modelo que dibujó el agente (laminasConPlantilla → modelo).
//
// Sigue la planilla de metrados del despacho (METRADOS_ESTRUCTURAS, módulo 14): partidas con
// el código del presupuesto (02.01 movimiento de tierras, 02.02 concreto simple, 02.03
// concreto armado), y en cada una una fila por elemento: elementos similares × largo × ancho
// × alto × veces; el acero por varilla: (longitud + gancho) × varillas × kg/m.
// Los criterios de metrado (solado, esponjamiento, ganchos, anclajes, factor de losa) son los
// de esa planilla: si la comparación con el metrado del ingeniero muestra diferencias, se
// ajustan aquí (scripts/agente/comparar-metrado.mjs).

import {CRITERIOS, posicionesEstribos} from "../criterios/criteriosEstructurales.js";
import {conMateriales, DESPACHO as MATERIALES_DESPACHO} from "../criterios/materiales.js";
import {nombreElemento} from "./terminologia.js";
import {longitudTraslape} from "../diseno/viga.js";
import {posicionesColumna, posicionesNudo} from "../diseno/estribosColumna.js";
import {REFERENCIA_DESPACHO} from "./referenciaDespacho.js";
import {reglasPara} from "./reglasDespacho.js";
import {altoCimientoCorrido, varillasPorCaraColumneta} from "../criterios/porCimentacion.js";

const aprendido = (v, respaldo) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : respaldo);

// Ancho de ladrillo de un muro por su espesor leído. Más de 0.30 m no es un muro de ladrillo: es la
// cara de la columna donde llega el tramo (ILO: 0.33); el tabique del despacho es de soga.
function anchoLadrillo(muro, soga = 0.13, cabeza = 0.23) {
  return muro > 0.2 && muro <= 0.3 ? cabeza : soga;
}

export const CRITERIOS_METRADO = {
  solado: 0.10,                 // m — "Zapata corrida 1 … 2.10" = Df 2.00 + solado 0.10
  esponjamiento: 1.2,           // eliminación = (excavación − relleno propio) × 1.2 (15 de 15 módulos)
  rellenoPrestamo: 0.20,        // m — "N.R … 0.20"
  // Sobrecimiento: alto 0.45; ancho = ladrillo sin tarrajeo; largo = tramo menos la puerta
  // (las reglas aprendidas lo cambian: criteriosMetrado).
  sobrecimiento: {alto: 0.45, largoSobreCimiento: null},
  ladrillo: (muro) => anchoLadrillo(muro), // soga (muro de 0.15) o cabeza (muro de 0.25)
  anchoPuerta: 0.9,             // m — el sobrecimiento no va bajo la puerta
  // 6 y 8 mm: área nominal × 7850 kg/m³ (diseño E.070 de confinamientos).
  kgm: {'6mm': 0.222, '8mm': 0.395, '1/4"': 0.25, '3/8"': 0.56, '1/2"': 0.99, '5/8"': 1.55, '3/4"': 2.235, '1"': 3.97},
  columnas: {anclaje: 0.55, gancho: 0.6, ganchoEstribo: 0.3, recubrimiento: 0.04},
  // Vigas: varillas corridas Ø5/8" con gancho 0.60; bastones: metros de varilla corta por metro
  // de varilla corrida (0 = sin bastones).
  vigas: {barras: 4, barra: '5/8"', anclaje: 0.74, gancho: 0.6, bastones: 0, ganchoEstribo: 0.3, recubrimiento: 0.045},
  // Columnetas: extraVarilla sobre el alto (0) y estribos por metro de varilla (null = distribución del cuadro).
  columnetas: {barra: '3/8"', anclaje: 0.4, extraVarilla: 0, estribosPorMetro: null, estribo: '1/4"', ganchoEstribo: 0.12},
  // Gancho por varilla: 0.50 en 5 de las 9 plateas del proyecto del despacho (módulos 5, 6, 8, 10
  // y 14); 1.00 en los módulos 1 a 4. Las dos capas (superior e inferior) se cuentan una vez cada
  // una (módulos 1, 3, 9: varillas de una capa × 2); el módulo 14 de la planilla las cuenta dos
  // veces (simil 2 con las varillas de las dos capas) y por eso da el doble.
  platea: {barra: '3/4"', separacion: 0.15, recubrimiento: 0.075, gancho: {'3/4"': 0.5, '5/8"': 0.5, '1/2"': 0.5}, capas: 2},
  // Varillas de 9 m (largo comercial): la que pasa de 9 m lleva empalme (planillas del despacho:
  // 0.60 m en Ø5/8" y Ø3/4", el valor más usado; módulo 3: 8.77 + 1.00 = 9.77 → +0.60).
  largoComercial: 9,
  empalme: {'3/8"': 0.45, '1/2"': 0.6, '5/8"': 0.6, '3/4"': 0.6, '1"': 0.75},
  // Lo que sigue sale de la planilla del ingeniero del módulo de referencia XIV (partidas
  // 02.03.07 a 02.05): secciones y criterios del despacho para lo que la arquitectura no acota.
  vsa: {b: 0.13, h: 0.2, barras: 4, barra: '3/8"', anclaje: 0.4, estribo: '1/4"', ganchoEstribo: 0.12, recubrimiento: 0.025}, // "Eje 8 Vsa-(0.13X0.20M)": 4Ø3/8", estribos Ø1/4"
  canaleta: {area: 0.09, perimetro: 1.62, longitudinales: 5, barra: '3/8"', transversal: 1.35, separacion: 0.125}, // 5Ø3/8" long. y 31 Ø3/8" de 1.35 en 3.79 m
  // En los edificios lo más repetido (5 de 10 módulos) es una canaleta más chica; la de arriba, en la caseta del módulo 14.
  canaletaEdificio: {area: 0.073, perimetro: 1.27, longitudinales: 5, barra: '3/8"', transversal: 1.17, separacion: 0.15},
  // Edificios: la correa va entre hastiales, 0.30 m menos que la cubierta (5 módulos); una cada 1.00 m como máximo.
  correas: {separacion: 1, aleroLateral: 0.47, menosEdificio: 0.3, descripcion: 'TUBO ASTM A500 LAC y GALV CUADRADO DE F° 2"X2"X2.00mm'}, // 8 correas de 4.73 m (3.79 + 2 × 0.47)
  columnetaParapeto: CRITERIOS.vanos.alfeizar + CRITERIOS.cimientoCorrido.sobrecimientoAlto, // "Eje 8 y 10 C-pa … 1.30": junto a las ventanas, hasta el alféizar
  losa: {
    factor: {0.17: 0.08, 0.2: 0.0875, 0.25: 0.1, 0.3: 0.1125}, // m³ de concreto por m² de aligerado
    ladrillosPorM2: 8.4,
    barra: '3/8"', gancho: 0.4, temperatura: '1/4"', separacionTemperatura: 0.25,
  },
};

// Criterios de metrado para un tipo de cimentación (platea o zapatas, que separa el sistema
// estructural: albañilería con platea / pórticos con zapatas): los de arriba con las reglas que el
// despacho siguió en sus planillas de ese tipo (reglasDespacho.js, mínimo 3 módulos que las
// enseñen); sin reglas, los criterios de arriba.
export function criteriosMetrado(tipoCimentacion = null) {
  const B = CRITERIOS_METRADO, RD = reglasPara(tipoCimentacion) ?? {};
  const soga = aprendido(RD.sobrecimiento?.soga, 0.13), cabeza = aprendido(RD.sobrecimiento?.cabeza, 0.23);
  return {
    ...B,
    esponjamiento: aprendido(RD.eliminacion?.esponjamiento, B.esponjamiento),
    // Sobrecimiento: el despacho lo mete en ~3/4 del cimiento corrido (descuenta columnas, placas y puertas).
    sobrecimiento: {alto: aprendido(RD.sobrecimiento?.alto, B.sobrecimiento.alto), largoSobreCimiento: aprendido(RD.sobrecimiento?.largoSobreCimiento, null)},
    ladrillo: (muro) => anchoLadrillo(muro, soga, cabeza),
    // Recubrimientos: los del proyecto (criterios/materiales.js). En vigas la planilla descuenta 0.045 con el
    // 0.04 del despacho: se le suma lo que el proyecto cambie.
    columnas: {...B.columnas, recubrimiento: CRITERIOS.columnas.recubrimiento},
    platea: {...B.platea, recubrimiento: CRITERIOS.cimentacion.recubrimiento},
    // Vigas: 6Ø5/8" corridas, gancho 0.60 y bastones (~12 % de las corridas) en el despacho.
    vigas: {...B.vigas, barras: aprendido(RD.vigaAcero?.corridas, B.vigas.barras), gancho: aprendido(RD.vigaAcero?.gancho, B.vigas.gancho), bastones: aprendido(RD.vigaAcero?.bastones, 0),
      recubrimiento: Math.round((B.vigas.recubrimiento + CRITERIOS.vigas.recubrimiento - MATERIALES_DESPACHO.recubrimientoVigas) * 10000) / 10000},
    // Columnetas: varilla = alto + 0.40 + gancho 0.40; ~7.4 estribos por metro de varilla.
    columnetas: {...B.columnetas, anclaje: aprendido(RD.columnetas?.gancho, B.columnetas.anclaje), extraVarilla: aprendido(RD.columnetas?.extraVarilla, 0), estribosPorMetro: aprendido(RD.columnetas?.estribosPorMetro, null)},
  };
}

const r4 = (v) => Math.round(v * 10000) / 10000;
const kgm = (d) => CRITERIOS_METRADO.kgm[d] ?? 0;

// Lados del rectángulo que envuelve el polígono, alineado con su lado más largo.
export function dimensionesRectangulo(poli = []) {
  if (poli.length < 3) return {largo: 0, ancho: 0};
  let mejor = null;
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i], b = poli[(i + 1) % poli.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 1e-6) continue;
    const u = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, v = {x: -u.y, y: u.x};
    const su = poli.map((p) => p.x * u.x + p.y * u.y), sv = poli.map((p) => p.x * v.x + p.y * v.y);
    const d1 = Math.max(...su) - Math.min(...su), d2 = Math.max(...sv) - Math.min(...sv);
    if (!mejor || d1 * d2 < mejor.area) mejor = {area: d1 * d2, largo: Math.max(d1, d2), ancho: Math.min(d1, d2)};
  }
  return {largo: mejor.largo, ancho: mejor.ancho};
}

// Refuerzo del cuadro de columnas ("12Ø5/8"", "8Ø5/8" + 4Ø1/2"") → [{n, d}].
export function barrasDeRefuerzo(texto) {
  return [...String(texto ?? "").matchAll(/(\d+)\s*[Ø∅]\s*(\d\/\d|\d)"?/g)].map((m) => ({n: Number(m[1]), d: `${m[2]}"`}));
}

// Fila de concreto, encofrado o curado: total = simil × largo × ancho × alto × veces (lo que aplique).
// calculado: false cuando el parcial no sale de las medidas (eliminación, ladrillos redondeados).
// obs: de dónde sale la fila (medida del plano, dato del proyecto, criterio); termino y vars:
// el tipo de elemento y sus datos, para nombrarlo con la terminología del despacho.
const fila = (descripcion, {simil = 1, largo = null, ancho = null, alto = null, veces = 1, parcial = null, obs = null, termino = null, vars = null}) => {
  const f = [largo, ancho, alto].filter((v) => v !== null);
  return {descripcion, simil, largo, ancho, alto, veces, parcial: r4(parcial ?? simil * veces * f.reduce((a, b) => a * b, 1)), calculado: parcial === null,
    ...(obs ? {obs} : {}), ...(termino ? {termino, vars: vars ?? {}} : {})};
};
// Fila que el agente calcula con un criterio del despacho (no con medidas del plano): se marca
// para que el especialista la confirme en la vista previa.
const propuesta = (f, motivo) => ({...f, propuesto: motivo});
// Fila de acero: (longitud + gancho) × varillas × simil × kg/m.
// Varilla que pasa del largo comercial: un empalme por cada 9 m.
const empalmeDe = (largo, diametro) => (largo > CRITERIOS_METRADO.largoComercial ? Math.floor(largo / CRITERIOS_METRADO.largoComercial) * (CRITERIOS_METRADO.empalme[diametro] ?? 0.6) : 0);
const filaAcero = (descripcion, {simil = 1, longitud, gancho = 0, varillas, diametro, obs = null}) => {
  const empalme = empalmeDe(longitud + gancho, diametro);
  const metros = simil * (longitud + gancho + empalme) * varillas;
  return {descripcion, simil, longitud: r4(longitud), gancho, ...(empalme ? {empalme} : {}), varillas, metros: r4(metros), kgm: kgm(diametro), parcial: r4(metros * kgm(diametro)), diametro, ...(obs ? {obs} : {})};
};
// obs de la partida: el criterio común a sus filas.
const partida = (item, descripcion, und, filas, obs = null) => ({item, descripcion, und, filas, total: r4(filas.reduce((s, f) => s + f.parcial, 0)), ...(obs ? {obs} : {})});
const m2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const titulo = (item, descripcion) => ({item, descripcion, titulo: true});

// modelo: el de laminasConPlantilla. Devuelve {partidas, resumen, notas}.
// terminos: terminología aprendida del despacho (terminologia.js → terminosAprendidos).
// modelo.materiales: f'c, fy y recubrimientos con que se dibujó (criterios/materiales.js); sin ellos, los del despacho.
export function metradoEstructuras(modelo, opciones = {}) {
  return conMateriales(modelo?.materiales ?? null, () => metrar(modelo, opciones));
}

function metrar(modelo, {terminos = {}} = {}) {
  const FC = CRITERIOS.concreto, FY = CRITERIOS.acero.fy;
  const nombre = (termino, vars) => nombreElemento(termino, vars, terminos);
  const cim = modelo.cimentacion ?? {};
  const M = criteriosMetrado(cim.tipo);
  const dfDato = cim.df ?? CRITERIOS.platea.df, hz = cim.hz ?? CRITERIOS.platea.espesor;
  // Con sótano (lectura/nivelesBajoTierra.js) la excavación masiva llega al piso del nivel más profundo y la
  // cimentación se excava desde ahí. Un Df mayor que esa profundidad es una cota absoluta (desde ±0.00, como el
  // «Df = -5.75 m» del despacho con sótano a -4.55); uno menor, la profundidad bajo el piso del sótano.
  const sotanos = modelo.sotanos ?? [];
  const prof = Number.isFinite(sotanos[0]?.cota) ? -sotanos[0].cota : 0;
  const df = prof > 0 && dfDato > prof ? Math.round((dfDato - prof) * 10000) / 10000 : dfDato;
  const platea = cim.tipo === "platea";
  // Platea: su área real (polígono; con ejes inclinados el rectángulo envolvente la infla) y un
  // ancho equivalente área/largo (módulo 14: 8.89 m² = 3.73 x 2.38; el ingeniero 3.73 x 2.39).
  const areaPlatea = platea ? (cim.area ?? areaPoligono(cim.huella)) : (cim.zapatas ?? []).reduce((s, z) => s + z.B * z.L, 0);
  const lp = platea ? dimensionesRectangulo(cim.huella).largo : 0;
  const ap = platea && lp ? areaPlatea / lp : 0;
  const tramos = modelo.cimientoCorrido?.tramos ?? [];
  const largoCim = (t) => t.cimiento ?? t.largo; // sin lo que ocupan las zapatas
  const cc = {ancho: modelo.cimientoCorrido?.ancho ?? CRITERIOS.cimientoCorrido.ancho, alto: modelo.cimientoCorrido?.alto ?? altoCimientoCorrido(modelo.cimentacion?.tipo)};
  const columnas = modelo.columnas ?? [];
  const areaColumnas = columnas.reduce((s, c) => s + (c.area ?? 0), 0);
  const areaMuros = tramos.filter((t) => !t.amarre).reduce((s, t) => s + t.largo * (t.espesor ?? 0.13), 0);
  // El piso no depende de la losa: con paños macizos o vacíos la suma de paños de aligerado dejaba
  // sin metrar casi todo el piso (ILO módulo 4: 11 m² en lugar de 287).
  const areaPlanta = cim.area > 0 ? cim.area : (modelo.losa?.areaPiso ?? modelo.losa?.areaBruta ?? modelo.losa?.areaPanos ?? 0);
  const vigasCim = platea ? [] : (cim.vigas ?? []).filter((v) => v.largo > 0);
  const vcB = (v) => v.b ?? 0.25, vcH = (v) => v.h ?? 0.5;
  const areaInterior = Math.max(0, (platea ? areaPlatea : areaPlanta) - areaMuros - areaColumnas);
  const niveles = Math.max(1, modelo.niveles ?? 1);
  const nLosas = (niveles - 1) + (modelo.losaTecho === false ? 0 : 1);
  const altoColumna = (df - hz) + prof + (modelo.techo ?? 3); // de la cara superior de la cimentación al techo (con sótano, desde su cimentación)
  const vh = modelo.vigaPeralte ?? CRITERIOS.vigas.peraltaMinimo;
  const altoMuros = Math.max(0.5, (modelo.techo ?? 3) - niveles * vh); // columnetas: muro de cada nivel
  const notas = [];
  let soleraPorConfirmar = 0;
  const partidas = [titulo("02", "ESTRUCTURAS"), titulo("02.01", "MOVIMIENTO DE TIERRAS")];

  // ---- 02.01 Movimiento de tierras ----
  const F = {hz: cim.fuentes?.hz ?? "criterio del despacho", df: cim.fuentes?.df ?? "criterio del despacho"};
  const nombreCim = platea ? nombre("platea", {n: 1}) : "Zapatas";
  const cimF = (extra = {}) => (platea ? {termino: "platea", vars: {n: 1}, ...extra} : extra);
  const planta = platea ? `platea medida en la planta: área ${m2(areaPlatea)} m², largo ${m2(lp)} y ancho equivalente ${m2(ap)} (área / largo)` : "zapata medida en la planta";
  const zapataN = (i) => nombre("zapata", {n: i + 1});
  // Zapata corrida bajo una placa (planos/cimentacionPlano.js): ancho B y largo equivalente L = área / B,
  // así largo × ancho es su área real aunque siga una L, T o U.
  const corridaObs = (z) => `Zapata corrida bajo ${(z.placas ?? []).join("+") || "la placa"}: ancho ${m2(z.B)}, área ${m2(z.area ?? z.B * z.L)} m² medida en la planta; largo equivalente = área / ancho.`;
  const filaZapata = (z, i, extra = {}) => (z.corrida ? fila(`Zapata corrida ${z.tipo ?? i + 1}`, {largo: z.L, ancho: z.B, obs: corridaObs(z), ...extra})
    : fila(zapataN(i), {largo: z.L, ancho: z.B, termino: "zapata", vars: {n: i + 1}, ...extra}));
  const hzDe = (z) => z.hz ?? hz;
  const excavacion = partida(platea ? "02.01.02.01.03" : "02.01.02.01.01", platea ? "EXCAVACION PARA LOSA DE CIMENTACION C/MAQUINARIA" : "EXCAVACION DE ZANJAS PARA ZAPATA C/MAQUINARIA", "m3",
    platea ? [fila(nombreCim, {largo: lp, ancho: ap, alto: df + M.solado, ...cimF()})]
      : (cim.zapatas ?? []).map((z, i) => filaZapata(z, i, {alto: df + M.solado})),
    `Largo y ancho: ${planta}. Alto = Df ${m2(df)} (${F.df}) + solado ${m2(M.solado)}.`);
  // Parasoles de concreto (C-Z): placas de fachada con su propio tramo de cimiento, como las planillas de ILO 7 y 8.
  const PZ = CRITERIOS.parasoles, parasoles = grupoParasoles(modelo.parasoles);
  const filasCimP = (extra) => parasoles.map((g) => propuesta(fila(`Cimiento de parasol ${PZ.codigo}`, {simil: g.n, largo: g.b, alto: PZ.cimiento.alto, ...extra}), `${m2(PZ.cimiento.ancho)} × ${m2(PZ.cimiento.alto)} de las planillas del despacho`));
  const nombreTramo = (t, i, base) => (t.eje ? nombre(`${base}Eje`, {eje: t.eje, n: i + 1}) : nombre(base, {n: i + 1}));
  const terminoTramo = (t, i, base) => ({termino: t.eje ? `${base}Eje` : base, vars: {eje: t.eje ?? "", n: i + 1}});
  // Con zapatas, las vigas de cimentación y el cimiento corrido van en su propia zanja.
  const excavaciones = platea ? [] : [
    ...(vigasCim.length ? [partida("02.01.02.01.02", "EXCAVACION DE ZANJAS PARA VIGA DE CIMENTACION", "m3", vigasCim.map((v) => propuesta(fila(`Viga de cimentación${v.eje ? ` eje ${v.eje}` : ""}`, {largo: v.largo, ancho: vcB(v), alto: df}), "fondo de la viga al nivel de la zapata (N.F.Z.)")), `Largo entre zapatas medido en la planta × ancho de la viga × Df ${m2(df)}.`)] : []),
    ...(tramos.length ? [partida("02.01.02.01.04", "EXCAVACION DE ZANJAS PARA CIMIENTO CORRIDO", "m3", tramos.map((t, i) => fila(nombreTramo(t, i, "cimiento"), {largo: largoCim(t), ancho: cc.ancho, alto: cc.alto, ...terminoTramo(t, i, "cimiento")})).concat(filasCimP({ancho: PZ.cimiento.ancho})), `Largo de los tramos × ${m2(cc.ancho)} × ${m2(cc.alto)} (cortes del expediente).`)] : []),
  ];
  const relleno = partida("02.01.03.02", "RELLENO CON MATERIAL PROPIO AFIRMADO Y COMPACTADO", "m3", [
    fila(nombreCim, {largo: platea ? lp : null, ancho: platea ? ap : null, alto: df - hz, parcial: platea ? null : (cim.zapatas ?? []).reduce((s, z) => s + z.B * z.L * (df - hzDe(z)), 0), ...cimF(),
      obs: `Alto = Df − Hz = ${m2(df)} − ${m2(hz)} (Df: ${F.df}; Hz: ${F.hz}).`}),
    ...vigasCim.map((v) => fila(`Viga de cimentación${v.eje ? ` eje ${v.eje}` : ""}`, {largo: v.largo, ancho: vcB(v), alto: Math.max(0, df - vcH(v)), obs: `Alto = Df − peralte de la viga = ${m2(df)} − ${m2(vcH(v))}.`})),
    // Solo se descuenta lo que está dentro de la excavación: con zapatas la excavación es zapata por
    // zapata y el cimiento corrido va en su propia zanja (descontarlo daba relleno negativo).
    ...(platea ? tramos : []).map((t, i) => fila(nombreTramo(t, i, "cimiento"), {largo: largoCim(t), ancho: cc.ancho, alto: cc.alto, veces: -1, ...terminoTramo(t, i, "cimiento"),
      obs: `Se descuenta el cimiento corrido${t.eje ? ` del eje ${t.eje}` : ""}: largo medido en la planta; sección ${m2(cc.ancho)} × ${m2(cc.alto)} de los cortes del expediente.`})),
    ...gruposColumnas(columnas).map((g) => fila(nombre("columna", {tipo: g.tipo}), {simil: g.n, largo: null, ancho: g.area, alto: df - hz, veces: -1, termino: "columna", vars: {tipo: g.tipo},
      obs: `Se descuenta la columna: área de la sección dibujada (${m2(g.area)} m²) en la altura del relleno (Df − Hz).`})),
  ]);
  // Un relleno nunca es negativo: si lo descontado pasa lo excavado, el relleno es 0 y se avisa.
  if (relleno.total < 0) {
    notas.push(`Relleno con material propio: lo descontado (${m2(-relleno.total)} m³ más que lo excavado) supera la excavación; queda en 0. Revisa la excavación o los elementos descontados.`);
    relleno.total = 0;
  }
  const interior = `Área interior = ${platea ? "platea" : "planta"} ${m2(platea ? areaPlatea : areaPlanta)} − muros ${m2(areaMuros)} − columnas ${m2(areaColumnas)} m²`;
  const areaInt = (extra = {}) => fila(nombre("areaInterior"), {ancho: areaInterior, termino: "areaInterior", ...extra});
  // Excavación masiva del sótano: el rectángulo de sus ejes extremos (el muro va con su cara exterior al eje) por
  // la profundidad hasta el piso del nivel más profundo más el falso piso. Sin cota legible no se inventa: fila en 0.
  const masiva = [];
  if (sotanos.length) {
    const s0 = sotanos[0], per = s0.perimetro, fp = 0.1; // falso piso de 4" (partida 02.02.02.01)
    masiva.push(partida("02.01.02.02", "EXCAVACION MASIVA PARA SOTANO C/MAQUINARIA", "m3", [prof > 0 && per
      ? propuesta(fila(`${s0.nombre} (ejes extremos ${per.largo.toFixed(2)} x ${per.ancho.toFixed(2)})`, {largo: per.largo, ancho: per.ancho, alto: r4(prof + fp)}), "a los ejes extremos; súmale el sobreancho de trabajo y de la calzadura (E.050 art. 33) si lo usas")
      : propuesta(fila(`${s0.nombre}: falta la cota del piso o la grilla de la planta`, {largo: 0, ancho: 0, alto: 0}), "dime el N.P.T. del sótano para metrar la excavación")],
    `Profundidad = N.P.T. del ${s0.nombre.toLowerCase()} ${prof ? `-${m2(prof)}` : "(sin leer)"} (${s0.fuenteCota ?? "sin fuente"}) + falso piso ${m2(fp)}.`));
    if (prof > 0) notas.push(`Con sótano: la excavación de la cimentación se mide desde el piso del ${s0.nombre.toLowerCase()} (-${m2(prof)}); Df ${m2(dfDato)} ${dfDato > prof ? `es cota absoluta, quedan ${m2(df)} bajo ese piso` : "se tomó bajo ese piso"}.`);
  }
  partidas.push(titulo("02.01.02", "EXCAVACIONES"), excavacion, ...excavaciones, ...masiva, titulo("02.01.03", "RELLENOS"), relleno,
    partida("02.01.03.05", "RELLENO CON MATERIAL PRESTAMO AFIRMADO Y COMPACTADO", "m3", [areaInt({alto: M.rellenoPrestamo})], `${interior}; espesor ${m2(M.rellenoPrestamo)} (planilla del despacho).`),
    titulo("02.01.04", "NIVELACION INTERIOR Y APISONADO"),
    partida("02.01.04.01", "NIVELACION INTERIOR Y APISONADO", "m2", [areaInt()], `${interior}.`),
    titulo("02.01.05", "ELIMINACION DE MATERIAL EXCEDENTE"));
  const excavado = excavacion.total + [...excavaciones, ...masiva].reduce((s, p) => s + p.total, 0);
  const excedente = Math.max(0, excavado - relleno.total);
  for (const [item, desc] of [["02.01.05.01", "ACARREO DE MATERIAL EXCEDENTE CON EQUIPO D= 30 M"], ["02.01.05.02", "ELIMINACION DE MATERIAL EXCEDENTE CON EQUIPO D=4,6 KM"]]) {
    partidas.push(partida(item, desc, "m3", [fila("(Excavación − relleno) × esponjamiento", {parcial: excedente * M.esponjamiento})],
      `(Excavación ${m2(excavado)} − relleno ${m2(relleno.total)}) × esponjamiento ${M.esponjamiento}.`));
  }

  // ---- 02.02 Concreto simple ----
  partidas.push(titulo("02.02", "OBRAS DE CONCRETO SIMPLE"), titulo("02.02.01", "SOLADOS"),
    partida(platea ? "02.02.01.02" : "02.02.01.01", `CONCRETO EN SOLADOS DE ${platea ? "LOSA DE CIMENTACION" : "ZAPATAS"} E=0.10m, F'C=100KG/CM2`, "m2",
      platea ? [fila(nombreCim, {largo: lp, ancho: ap, ...cimF()})] : (cim.zapatas ?? []).map((z, i) => filaZapata(z, i)),
      `Huella de la cimentación: ${planta}.`),
    titulo("02.02.02", "FALSO PISO"),
    partida("02.02.02.01", "FALSO PISO DE CONCRETO F'C=140KG/CM2; E=4\"", "m2", [areaInt()], `${interior}.`),
    partida("02.02.02.02", "ENCOFRADO Y DESENCOFRADO EN FALSO PISO, E=0.10m", "m2", [areaInt()], `${interior}.`));
  if (tramos.length) {
    const sc = M.sobrecimiento.alto;
    // Con la regla del despacho: fracción del cimiento con sobrecimiento (ya sin columnas, placas
    // ni puertas); sin ella, el tramo menos la puerta.
    // La medida en la planta (muro sin sus puertas) manda sobre la fracción media del despacho.
    const medida = modelo.cimientoCorrido?.fraccionSobrecimiento ?? null;
    const fraccion = medida ?? M.sobrecimiento.largoSobreCimiento;
    const largoSC = (t) => (fraccion ? r4(largoCim(t) * fraccion) : Math.max(0, largoCim(t) - (t.conPuerta ? M.anchoPuerta : 0)));
    const cimObs = `Tramos de muro medidos en la planta (sobre el eje cuando lo hay); sección ${m2(cc.ancho)} × ${m2(cc.alto)} de los cortes del expediente.`;
    const scObs = `${medida ? `Largo = ${m2(medida)} del cimiento corrido: el muro sin sus puertas, medido en la planta` : fraccion ? `Largo = ${m2(fraccion)} del cimiento corrido (en las planillas del despacho el sobrecimiento cubre esa fracción: descuenta columnas, placas y puertas)` : `Largo del tramo (sin la puerta: −${m2(M.anchoPuerta)} m)`}; ancho = ladrillo (soga ${m2(M.ladrillo(0.15))}, cabeza ${m2(M.ladrillo(0.25))}); alto ${m2(sc)} de la planilla del despacho.`;
    const tramoSC = (t, i, extra) => fila(`${nombreTramo(t, i, "sobrecimiento")}${t.conPuerta && !fraccion ? " (sin la puerta)" : ""}`, {...extra, ...terminoTramo(t, i, "sobrecimiento")});
    partidas.push(titulo("02.02.03", "CIMIENTOS CORRIDOS"),
      partida("02.02.03.01", `CONCRETO EN CIMIENTO CORRIDO, ${CRITERIOS.concreto.cimientoCorrido.toUpperCase()}`, "m3", tramos.map((t, i) => fila(nombreTramo(t, i, "cimiento"), {largo: largoCim(t), ancho: cc.ancho, alto: cc.alto, ...terminoTramo(t, i, "cimiento")})).concat(filasCimP({ancho: PZ.cimiento.ancho})), cimObs),
      partida("02.02.03.02", "ENCOFRADO Y DESENCOFRADO EN CIMIENTO CORRIDO", "m2", tramos.map((t, i) => fila(nombreTramo(t, i, "cimiento"), {largo: largoCim(t), alto: cc.alto, veces: 2, ...terminoTramo(t, i, "cimiento")})).concat(filasCimP({veces: 2})), `${cimObs} Dos caras.`),
      titulo("02.02.04", "SOBRECIMIENTOS"),
      partida("02.02.04.01", `CONCRETO EN SOBRECIMIENTO, ${CRITERIOS.concreto.sobrecimiento.toUpperCase()}`, "m3", tramos.map((t, i) => tramoSC(t, i, {largo: largoSC(t), ancho: M.ladrillo(t.espesor ?? 0.15), alto: sc})), scObs),
      partida("02.02.04.02", "ENCOFRADO Y DESENCOFRADO EN SOBRECIMIENTOS", "m2", tramos.map((t, i) => tramoSC(t, i, {largo: largoSC(t), alto: sc, veces: 2})), `${scObs} Dos caras.`),
      partida("02.02.04.03", "CURADO DEL CONCRETO EN SOBRECIMIENTO", "m2", tramos.map((t, i) => tramoSC(t, i, {largo: largoSC(t), alto: sc, veces: 2})), `${scObs} Dos caras.`));
  }

  // Sin cimiento corrido, el primer muro puede nacer sobre una losa (el cuarto de bombas sobre la cisterna): lleva su
  // sobrecimiento igual (planilla firmada de VINCHOS 15), con el largo ya medido en su planta.
  const sobreLosa = tramos.length ? [] : modelo.cimientoCorrido?.sobreLosa ?? [];
  if (sobreLosa.length) {
    const sc = M.sobrecimiento.alto, obs = `Muros que nacen sobre la losa (no llevan cimiento corrido): largo medido en su planta, sin puertas, columnas ni columnetas; alto ${m2(sc)} de la planilla del despacho.`;
    const filas = (extra) => sobreLosa.map((t, i) => fila(nombreTramo(t, i, "sobrecimiento"), {largo: t.largo, alto: sc, ...extra(t), ...terminoTramo(t, i, "sobrecimiento")}));
    partidas.push(titulo("02.02.04", "SOBRECIMIENTOS"),
      partida("02.02.04.01", `CONCRETO EN SOBRECIMIENTO, ${CRITERIOS.concreto.sobrecimiento.toUpperCase()}`, "m3", filas((t) => ({ancho: M.ladrillo(t.espesor ?? 0.15)})), obs),
      partida("02.02.04.02", "ENCOFRADO Y DESENCOFRADO EN SOBRECIMIENTOS", "m2", filas(() => ({veces: 2})), `${obs} Dos caras.`),
      partida("02.02.04.03", "CURADO DEL CONCRETO EN SOBRECIMIENTO", "m2", filas(() => ({veces: 2})), `${obs} Dos caras.`));
  }

  // ---- 02.03 Concreto armado ----
  partidas.push(titulo("02.03", "OBRAS DE CONCRETO ARMADO"));
  if (platea) {
    // El acero dibujado en la platea (el que pidió el ingeniero, si cambió el del despacho).
    const P = cim.platea?.acero?.barra ? {...M.platea, barra: cim.platea.acero.barra, separacion: cim.platea.acero.sep} : M.platea;
    const barras = (luzLado, otroLado) => Math.floor((otroLado - 2 * P.recubrimiento) / P.separacion) + 1;
    partidas.push(titulo("02.03.01", "LOSA DE CIMENTACION"),
      partida("02.03.01.01", `CONCRETO EN LOSA DE CIMENTACION F'C=${FC.cimentacion} KG/CM2`, "m3", [fila(nombreCim, {largo: lp, ancho: ap, alto: hz, ...cimF()})], `${planta[0].toUpperCase()}${planta.slice(1)}; Hz ${m2(hz)} (${F.hz}).`),
      partida("02.03.01.02", `ACERO EN LOSA DE CIMENTACION CON F'Y=${FY} KG/CM2`, "kg", [
        filaAcero(`Longitudinal Ø${P.barra} (superior e inferior)`, {simil: P.capas, longitud: lp - 2 * P.recubrimiento, gancho: P.gancho[P.barra] ?? 0.5, varillas: barras(lp, ap), diametro: P.barra}),
        filaAcero(`Transversal Ø${P.barra} (superior e inferior)`, {simil: P.capas, longitud: ap - 2 * P.recubrimiento, gancho: P.gancho[P.barra] ?? 0.5, varillas: barras(ap, lp), diametro: P.barra}),
      ], `Malla Ø${P.barra} @${m2(P.separacion)} del plano de platea, en ${P.capas} capas (superior e inferior), cada capa contada una vez; recubrimiento ${P.recubrimiento} y gancho ${m2(P.gancho[P.barra] ?? 0.5)} por varilla (los dos extremos); empalme de 0.60 donde la varilla pasa de 9 m.`),
      partida("02.03.01.03", "CURADO DEL CONCRETO EN LOSA DE CIMENTACION", "m2", [fila(nombreCim, {largo: lp, ancho: ap, ...cimF()})], `Cara superior de la platea: ${planta}.`));
  } else if (cim.zapatas?.length) {
    const nombreZ = (z, i) => (z.corrida ? `Zapata corrida ${z.tipo ?? i + 1}${z.placas?.length ? ` (${z.placas.join("+")})` : ""}` : z.tipo ? `Zapata ${i + 1} (${z.tipo})` : `Zapata ${i + 1}`);
    const recZ = CRITERIOS.cimentacion.recubrimiento, ganchoZ = 2 * CRITERIOS.cimentacion.ganchoZapata;
    // Acero de cada zapata: el del cuadro de zapatas (diseno/zapata.js), con gancho en los dos extremos.
    const barrasZ = (lado, a) => Math.floor((lado - 2 * recZ) / a.sep + 1e-9) + 1;
    const filasZ = cim.zapatas.flatMap((z, i) => [["x", "B", z.B, z.L, "inferior"], ["y", "L", z.L, z.B, "inferior"], ["supX", "B", z.B, z.L, "superior"], ["supY", "L", z.L, z.B, "superior"]]
      .filter(([k]) => z.acero?.[k]).map(([k, n, largo, otro, cara]) => filaAcero(`${nombreZ(z, i)}: ${cara} en ${n}, Ø${z.acero[k].barra} @${m2(z.acero[k].sep)}`, {longitud: largo - 2 * recZ, gancho: ganchoZ, varillas: barrasZ(otro, z.acero[k]), diametro: z.acero[k].barra})));
    partidas.push(titulo("02.03.02", "ZAPATAS"),
      partida("02.03.02.01", `CONCRETO EN ZAPATAS F'C=${FC.cimentacion} KG/CM2`, "m3", cim.zapatas.map((z, i) => fila(nombreZ(z, i), {largo: z.L, ancho: z.B, alto: hzDe(z), ...(z.corrida ? {obs: corridaObs(z)} : {})}))),
      ...(filasZ.length ? [partida("02.03.02.02", `ACERO EN ZAPATAS CON F'Y=${FY} KG/CM2`, "kg", filasZ, `Acero del cuadro de zapatas; recubrimiento ${recZ} y gancho de 0.30 en cada extremo.`)] : []),
      partida("02.03.02.03", "CURADO DEL CONCRETO EN ZAPATAS", "m2", cim.zapatas.map((z, i) => fila(nombreZ(z, i), {largo: z.L, ancho: z.B}))));
    if (!filasZ.length) notas.push("Acero de zapatas: no se metra porque estas láminas no traen su armado.");
    const noCumplen = cim.zapatas.filter((z) => z.cumple === false).length;
    if (noCumplen) notas.push(`${noCumplen} zapata(s) no cumplen sus verificaciones con Hz = ${m2(hz)} m: su concreto y su acero cambiarán al corregirlas.`);
  }
  if (vigasCim.length) {
    const V0 = M.vigas, nv = (v) => `Viga de cimentación${v.eje ? ` eje ${v.eje}` : ""} (${m2(vcB(v))}x${m2(vcH(v))})`, motivo = "armado de las vigas del despacho: confírmalo con el diseño de la viga de cimentación";
    partidas.push(titulo("02.03.03", "VIGAS DE CIMENTACION"),
      partida("02.03.03.01", `CONCRETO EN VIGAS DE CIMENTACION F'C=${FC.cimentacion} KG/CM2`, "m3", vigasCim.map((v) => fila(nv(v), {largo: v.largo, ancho: vcB(v), alto: vcH(v)}))),
      partida("02.03.03.02", "ENCOFRADO Y DESENCOFRADO EN VIGAS DE CIMENTACION", "m2", vigasCim.map((v) => fila(nv(v), {largo: v.largo, alto: vcH(v), veces: 2}))),
      partida("02.03.03.03", `ACERO EN VIGAS DE CIMENTACION CON F'Y=${FY} KG/CM2`, "kg", vigasCim.flatMap((v) => [
        ...(v.armado?.sup && v.armado?.inf ? [
          ...[["superior", v.armado.sup], ["inferior", v.armado.inf]].map(([cara, a]) => filaAcero(`${nv(v)}: ${a.n}Ø${a.barra} ${cara} corridos`, {longitud: v.largo + V0.anclaje, gancho: V0.gancho, varillas: a.n, diametro: a.barra})),
          filaAcero(`${nv(v)}: estribos Ø${v.armado.estribo}`, {longitud: 2 * (vcB(v) + vcH(v)) - 8 * 0.07, gancho: V0.ganchoEstribo, varillas: posicionesEstribos(v.armado.distribucion, v.largo).length, diametro: v.armado.estribo}),
        ] : [
        propuesta(filaAcero(`${nv(v)}: ${V0.barras}Ø${V0.barra}`, {longitud: v.largo + V0.anclaje, gancho: V0.gancho, varillas: V0.barras, diametro: V0.barra}), motivo),
        propuesta(filaAcero(`${nv(v)}: estribos Ø${CRITERIOS.vigas.estribo}`, {longitud: 2 * (vcB(v) + vcH(v)) - 8 * V0.recubrimiento, gancho: V0.ganchoEstribo, varillas: posicionesEstribos(CRITERIOS.vigas.distribucion, v.largo).length, diametro: CRITERIOS.vigas.estribo}), motivo),
        ]),
      ])),
      partida("02.03.03.04", "CURADO DE CONCRETO EN VIGAS DE CIMENTACION", "m2", vigasCim.map((v) => fila(nv(v), {largo: v.largo, alto: vcH(v), veces: 2}))));
  }
  // Losa de fondo de la cisterna rotulada en la planta (planos/cimentacionPlano.js → diseno/cisterna.js),
  // con las partidas de «TANQUE CISTERNA» de las planillas del despacho (02.03.20). Contorno medido en la
  // planta: largo = lado mayor de su caja y ancho equivalente = área / largo. Malla en dos direcciones y
  // en sus capas, con gancho de 12 db en cada extremo (E.060 7.1). Sin encofrado: se vacía contra el suelo.
  const cisternas = (cim.cisternas ?? []).filter((c) => c.area > 0 && c.caja);
  if (cisternas.length) {
    const recC = CRITERIOS.cimentacion.recubrimiento;
    const DB = {'3/8"': 0.00952, '1/2"': 0.0127, '5/8"': 0.01588, '3/4"': 0.01905, '1"': 0.0254};
    const dims = (c) => { const largo = Math.max(c.caja.x1 - c.caja.x0, c.caja.y1 - c.caja.y0); return {largo, ancho: c.area / largo}; };
    const nc = (i) => `Losa de fondo de cisterna${cisternas.length > 1 ? ` ${i + 1}` : ""}`;
    const fcC = Math.max(...cisternas.map((c) => c.fc ?? CRITERIOS.cisterna.fc));
    const obsC = `Contorno de la cisterna medido en la planta (ancho equivalente = área / largo); e = ${cisternas.map((c) => m2(c.espesor)).join(", ")} m, criterio del despacho (edificio9 y VINCHOS 15).`;
    partidas.push(titulo("02.03.20", "TANQUE CISTERNA"),
      partida("02.03.20.01", `CONCRETO PARA TANQUE CISTERNA F'C=${fcC} KG/CM2`, "m3", cisternas.map((c, i) => fila(nc(i), {...dims(c), alto: c.espesor})), obsC),
      partida("02.03.20.03", `ACERO DE REFUERZO FY=${FY} KG/CM2, GRADO 60`, "kg", cisternas.flatMap((c, i) => {
        const {largo, ancho} = dims(c), a = c.acero, gancho = 2 * Math.ceil((12 * (DB[a.barra] ?? 0.0127)) / 0.05 - 1e-9) * 0.05;
        return [[largo, ancho, "largo"], [ancho, largo, "ancho"]].map(([l, otro, dir]) => filaAcero(`${nc(i)}: Ø${a.barra} @${m2(a.sep)} a lo ${dir} (${a.capas} capas)`,
          {simil: a.capas, longitud: l - 2 * recC, gancho, varillas: Math.floor((otro - 2 * recC) / a.sep + 1e-9) + 1, diametro: a.barra}));
      }), `${obsC} Recubrimiento ${recC} (E.060 7.7.1).`),
      partida("02.03.20.04", `CURADO DEL CONCRETO EN TANQUE CISTERNA F´C=${fcC} KG/CM2`, "m2", cisternas.map((c, i) => fila(nc(i), dims(c))), obsC));
    notas.push("Cisterna: se metró solo la losa de fondo; los muros, el techo, la excavación y el solado esperan la altura de agua y el nivel de fondo (instalaciones sanitarias).");
  }

  // Muro de sótano (diseno/muroSotano.js): concreto, encofrado, acero y curado por nivel bajo tierra. Largo = lo
  // libre entre las columnas y placas del borde (su concreto va con ellas); alto = del piso del nivel al de arriba
  // (el más alto, hasta ±0.00). Acero: el mínimo dibujado en el detalle (POR VERIFICAR con el EMS).
  const MS = modelo.muroSotano;
  if (MS && sotanos.length) {
    const tramos = sotanos.map((s, i) => ({s, largo: r4((s.perimetro?.lados ?? []).reduce((t, l) => t + l.libre, 0)), alto: MS.alturas?.[i] ?? null}));
    const nombreMuro = (t) => `${t.s.nombre}: muro perimetral${t.s.perimetro?.lados?.length ? ` (ejes ${t.s.perimetro.lados.map((l) => l.eje).join(", ")})` : ""}`;
    const filaMuro = (t, extra) => (t.alto > 0 && t.largo > 0 ? fila(nombreMuro(t), {largo: t.largo, alto: t.alto, ...extra})
      : propuesta(fila(nombreMuro(t), {largo: 0, alto: 0, ...extra}), "falta la cota del piso de este nivel o su grilla: dímela para metrarlo"));
    const obsMuro = `Largo libre entre columnas y placas del borde, medido en la planta de cada nivel bajo tierra; e = ${m2(MS.espesor)} m (${MS.fuentes?.espesor ?? "E.060 14.5.3.2"}).`;
    const db = (d) => ({'3/8"': 0.0095, '1/2"': 0.0127, '5/8"': 0.0159}[d] ?? 0.0095);
    const g90 = (d) => Math.ceil((12 * db(d)) / 0.05 - 1e-9) * 0.05; // gancho de 90°: 12 db (E.060 7.1)
    const altoTotal = r4(tramos.reduce((t, x) => t + (x.alto ?? 0), 0)), largoAbajo = tramos[0].largo;
    const acero = [
      ...(MS.vertical && altoTotal > 0 && largoAbajo > 0 ? [filaAcero(`Vertical Ø${MS.vertical.barra} @${m2(MS.vertical.sep)}${MS.capas === 2 ? " (2 caras)" : ""}`, {simil: MS.capas, longitud: altoTotal, gancho: g90(MS.vertical.barra), varillas: Math.floor(largoAbajo / MS.vertical.sep) + 1, diametro: MS.vertical.barra})] : []),
      ...(MS.horizontal ? tramos.filter((t) => t.alto > 0 && t.largo > 0).map((t) => filaAcero(`${t.s.nombre}: horizontal Ø${MS.horizontal.barra} @${m2(MS.horizontal.sep)}${MS.capas === 2 ? " (2 caras)" : ""}`, {simil: MS.capas, longitud: t.largo, varillas: Math.floor(t.alto / MS.horizontal.sep) + 1, diametro: MS.horizontal.barra})) : []),
    ];
    partidas.push(titulo("02.03.04", "MUROS DE SOTANO"),
      partida("02.03.04.01", `CONCRETO EN MUROS DE SOTANO F'C=${CRITERIOS.concreto.columnas} KG/CM2`, "m3", tramos.map((t) => filaMuro(t, {ancho: MS.espesor})), obsMuro),
      partida("02.03.04.02", "ENCOFRADO Y DESENCOFRADO EN MUROS DE SOTANO", "m2", tramos.map((t) => filaMuro(t, {veces: 2})), `${obsMuro} Dos caras (una sola si se vacía contra el terreno o la calzadura).`),
      ...(acero.length ? [partida("02.03.04.03", `ACERO EN MUROS DE SOTANO CON F'Y=${FY} KG/CM2`, "kg", acero, "Acero mínimo de la E.060 14.3 del detalle del muro (vertical con gancho de 90° de 12 db en la cimentación, E.060 7.1); POR VERIFICAR por empuje con el EMS (E.050 art. 33.3).")] : []),
      partida("02.03.04.04", "CURADO DEL CONCRETO EN MUROS DE SOTANO", "m2", tramos.map((t) => filaMuro(t, {veces: 2})), `${obsMuro} Dos caras.`));
  }

  // Columnas y placas: el despacho las metra en partidas separadas (02.03.06 columnas, 02.03.05.01
  // placas: módulo 1 del proyecto de referencia, placas 37.60 + columnas 28.20 m³).
  const C = M.columnas;
  const cotasPiso = [0, ...(modelo.entrepisos ?? []).filter((z) => z > 0 && z < (modelo.techo ?? 3)), modelo.techo ?? 3];
  // Bajo un techo a dos aguas cada columna sube hasta su faldón (como en los pórticos): un grupo por altura.
  const techoBase = modelo.techo ?? 3, altoDe = (g) => r4(altoColumna - techoBase + (g.alto ?? techoBase));
  // Peralte de la viga que cruza el nudo: el que más se repite entre las vigas de ejes.
  const peraltes = (modelo.plantas?.length ? modelo.plantas.flatMap((p) => p.vigas ?? []) : modelo.vigas ?? []).filter((v) => v.eje && v.h > 0).map((v) => v.h);
  const vigaDelNudo = peraltes.length ? peraltes.reduce((m, h) => (peraltes.filter((x) => x === h).length > peraltes.filter((x) => x === m).length ? h : m)) : 0.4;
  const tramosDe = (g) => cotasPiso.slice(1).map((z, i) => z - cotasPiso[i] + (i ? 0 : altoColumna - techoBase) + (i === cotasPiso.length - 2 ? (g.alto ?? techoBase) - techoBase : 0));
  const todos = gruposColumnas(columnas, true);
  // En sus planillas toda sección en L va en placas aunque el plano la llame columna (VINCHOS 1, 5, 9 y
  // 10: L 1.00x0.60, 1.00x0.50 y 0.85x0.68); la T 1.00x0.60 sigue en columnas (CT1).
  const enPlacas = (g) => g.clase === "placa" || (g.forma === "L" && Math.max(g.b ?? 0, g.h ?? 0) >= 0.8);
  const placas = [...todos.filter(enPlacas), ...parasoles], soloColumnas = todos.filter((g) => !enPlacas(g));
  // Bordes confinados y alma por separado, si el ingeniero lo eligió: el alma es lo que queda entre los bordes, así
  // la suma es la misma placa y los cruces no se cuentan dos veces.
  const porPartes = (g) => {
    if (!modelo.bordePlaca || !g.alma) return [g];
    const caras = r4(2 * g.alma.largo);
    return [{...g, parte: `borde ${modelo.bordePlaca}`, area: r4(g.area - g.alma.area), perimetro: r4(g.perimetro - caras)}, ...(g.alma.area > 0 ? [{...g, parte: "alma", area: g.alma.area, perimetro: caras}] : [])];
  };
  let extraPlacas = null; // muros de concreto, en las mismas partidas de placas
  const elementos = (grupos, base, titulo, etiqueta) => {
    const mas = etiqueta === "Placa" && extraPlacas ? extraPlacas : {concreto: [], caras: [], acero: []};
    if (!grupos.length && !mas.concreto.length) return;
    const partes = grupos.flatMap(porPartes);
    const variasAlturas = new Set(grupos.map((g) => g.alto ?? 0)).size > 1;
    const nombreG = (g) => (etiqueta === "Columna" ? nombre("columna", {tipo: g.tipo}) : `${etiqueta} ${g.tipo}${g.parte ? ` ${g.parte}` : ""}`) + (variasAlturas ? ` (h=${m2(altoDe(g))})` : "");
    const term = (g) => (etiqueta === "Columna" ? {termino: "columna", vars: {tipo: g.tipo}} : {});
    partidas.push(titulo,
      partida(`${base}.01`, `CONCRETO EN ${etiqueta === "Placa" ? "PLACAS" : "COLUMNAS"} F'C=${CRITERIOS.concreto.columnas} KG/CM2`, "m3", partes.map((g) => fila(nombreG(g), {simil: g.n, ancho: g.area, alto: altoDe(g), ...term(g)})).concat(mas.concreto)),
      partida(`${base}.02`, `ENCOFRADO Y DESENCOFRADO EN ${etiqueta === "Placa" ? "PLACAS" : "COLUMNAS"}`, "m2", partes.map((g) => fila(nombreG(g), {simil: g.n, largo: g.perimetro, alto: altoDe(g), ...term(g)})).concat(mas.caras)),
      partida(`${base}.03`, `ACERO EN ${etiqueta === "Placa" ? "PLACAS" : "COLUMNAS"} CON F'Y=${FY} KG/CM2`, "kg", grupos.flatMap((g) => {
        const ref = g.parasol ? [{n: PZ.barras, d: PZ.barra}] : barrasDeRefuerzo(modelo.refuerzoColumnas?.find((r) => r.tipo === g.tipo)?.refuerzo);
        const parteDe = (b) => (!modelo.bordePlaca || !g.alma ? "" : b.d === CRITERIOS.placas.barraAlma ? " alma" : ` borde ${modelo.bordePlaca}`);
        const rectangular = g.forma === "rectangular";
        const dist = g.parasol ? PZ.distribucion : modelo.refuerzoColumnas?.find((r) => r.tipo === g.tipo)?.distribucion ?? CRITERIOS.columnas.distribucionPorSeccion?.({prefijo: String(g.tipo).replace(/\d+$/, ""), clase: g.clase, b: g.b, h: g.h}) ?? CRITERIOS.columnas.distribucion;
        // Cada piso con su confinamiento abajo y arriba (E.060 21.6.4), como se dibuja en los pórticos.
        // Con el estribado de E.060 21.6.4: la altura libre, el empalme (21.6.3.2) y el nudo (21.7.3.1), como en el pórtico.
        const est = g.parasol ? null : modelo.refuerzoColumnas?.find((r) => r.tipo === g.tipo)?.estribado, barraEst = est?.estribo ?? CRITERIOS.columnas.estribo;
        const Ls = est ? longitudTraslape(ref[0]?.d ?? CRITERIOS.columnas.barra, {fc: CRITERIOS.concreto.columnas, fy: FY}).largo : 0;
        const nEstribos = tramosDe(g).reduce((s, t, i, ts) => {
          if (!est) return s + posicionesEstribos(dist, t).length;
          const libre = Math.max(0.5, t - vigaDelNudo);
          return s + posicionesColumna(posicionesEstribos(dist, libre), libre, {traslape: i < ts.length - 1 ? Ls : 0, s: est.empalme}).length + posicionesNudo(vigaDelNudo, est.nudo).length;
        }, 0);
        const piezas = modelo.refuerzoColumnas?.find((r) => r.tipo === g.tipo)?.piezas;
        const porMedida = [...(piezas ?? []).reduce((m, p) => { const k = `${p.tipo}|${p.largo.toFixed(2)}`; m.set(k, {...p, n: (m.get(k)?.n ?? 0) + 1}); return m; }, new Map()).values()];
        return [
          ...ref.map((b) => filaAcero(`${g.tipo}${parteDe(b)}: longitudinal ${b.n}Ø${b.d}`, {simil: g.n, longitud: r4(altoDe(g) + C.anclaje), gancho: C.gancho, varillas: b.n, diametro: b.d})),
          ...(porMedida.length ? porMedida.map((p) => filaAcero(`${g.tipo}: ${p.tipo === "gancho" ? "ganchos" : "estribos"} Ø${barraEst}`, {simil: g.n, longitud: p.largo, gancho: C.ganchoEstribo, varillas: nEstribos * p.n, diametro: barraEst}))
            : [filaAcero(`${g.tipo}: estribos Ø${CRITERIOS.columnas.estribo}`, {simil: g.n, longitud: g.perimetro - (rectangular ? 8 : 16) * C.recubrimiento, gancho: C.ganchoEstribo, varillas: nEstribos * (rectangular ? 1 : 2), diametro: CRITERIOS.columnas.estribo})]),
        ];
      }).concat(mas.acero)),
      partida(`${base}.04`, `CURADO DEL CONCRETO EN ${etiqueta === "Placa" ? "PLACAS" : "COLUMNAS"}`, "m2", partes.map((g) => fila(nombreG(g), {simil: g.n, largo: g.perimetro, alto: altoDe(g), ...term(g)})).concat(mas.caras)));
  };
  // Muros de concreto del 1er piso (contención de un desnivel): van en PLACAS, como las planillas firmadas de
  // VINCHOS 6, 9 y 10: largo × espesor × alto del piso desde la cimentación, y dos mallas.
  const MC = CRITERIOS.muroConcreto, altoMC = r4((df - hz) + prof + (cotasPiso[1] ?? modelo.techo ?? 3));
  const murosC = [...tramos.filter((t) => t.concreto).reduce((m, t) => { const k = `${t.eje ?? ""}|${t.concreto}`, g = m.get(k) ?? {eje: t.eje, e: t.concreto, largo: 0}; g.largo = r4(g.largo + t.largo); return m.set(k, g); }, new Map()).values()];
  if (murosC.length) {
    const nombreMC = (g) => `Muro de concreto${g.eje ? ` eje ${g.eje}` : ""}`, porque = "muro de contención anotado en la arquitectura: confirma su altura y verifícalo por empuje";
    const filasMC = (extra) => murosC.map((g) => propuesta(fila(nombreMC(g), {largo: g.largo, alto: altoMC, ...extra(g)}), porque));
    extraPlacas = {
      concreto: filasMC((g) => ({ancho: g.e})), caras: filasMC(() => ({veces: 2})),
      acero: murosC.flatMap((g) => [
        filaAcero(`${nombreMC(g)}: vertical Ø${MC.barra} @${m2(MC.separacion)}`, {simil: MC.capas, longitud: altoMC, gancho: MC.gancho, varillas: Math.floor(g.largo / MC.separacion + 1e-9) + 1, diametro: MC.barra}),
        filaAcero(`${nombreMC(g)}: horizontal Ø${MC.barra} @${m2(MC.separacion)}`, {simil: MC.capas, longitud: g.largo, gancho: MC.gancho, varillas: Math.floor(altoMC / MC.separacion + 1e-9) + 1, diametro: MC.barra}),
      ]),
    };
  }
  elementos(placas, "02.03.05.01", titulo("02.03.05", "PLACAS"), "Placa");
  elementos(soloColumnas, "02.03.06.01", titulo("02.03.06", "COLUMNAS"), "Columna");

  // Vigas (una por tramo de eje; con varios niveles, una por nivel)
  const V = M.vigas;
  // Copias: el largo metrado incluye el alero (el modelo queda igual; la losa descuenta solo
  // lo que las vigas ocupan dentro de los paños).
  // Cada planta de losa con sus vigas y los niveles que cubre (sin `plantas`: la única, en todos).
  const plantas = modelo.plantas?.length ? modelo.plantas : [{niveles, losas: nLosas, vigas: modelo.vigas ?? [], losa: modelo.losa ?? null}];
  const vigas = plantas.flatMap((pl) => (pl.vigas ?? []).map((v) => ({...v, n: pl.niveles, largo: v.largo + (v.alero ?? 0), largoPano: v.largo})));
  const esCumbrera = (v) => /CUMBRERA/i.test(v.tipo ?? "");
  if (vigas.length) {
    const nombreViga = (v) => (esCumbrera(v) ? `Viga cumbrera (${v.b.toFixed(2)}x${v.h.toFixed(2)})` : v.canal ? `Eje ${v.eje} ${v.tipo} (${v.b.toFixed(2)}x${v.h.toFixed(2)}), viga canal` : `${v.eje ? `Eje ${v.eje} ` : ""}${v.tipo} (${v.b.toFixed(2)}x${v.h.toFixed(2)})${v.alero ? " con alero" : ""}`);
    // La cumbrera, con la sección calculada que dibujan la planta y el pórtico (diseno/cumbrera.js).
    // La viga canal, con el área y el perímetro de su forma real (menos los cantos libres del labio y del ala).
    const masAlto = (v) => v.b * Math.max(0, v.h - v.canal.nucleo.h);
    const concretoViga = (v) => (v.canal ? fila(nombreViga(v), {simil: v.n, largo: v.largo, ancho: r4(v.canal.area + masAlto(v))}) : fila(nombreViga(v), {simil: v.n, largo: v.largo, ancho: v.b, alto: v.h}));
    const caraViga = (v) => fila(nombreViga(v), {simil: v.n, largo: v.largo, ancho: v.canal ? r4(v.canal.encofrado + 2 * Math.max(0, v.h - v.canal.nucleo.h)) : v.b + 2 * v.h});
    const alasCanal = (v) => (v.canal?.acero ? [
      filaAcero(`${nombreViga(v)}: ${v.canal.acero.longitudinal.n}Ø${v.canal.acero.longitudinal.barra} a lo largo del labio y del ala`, {simil: v.n, longitud: v.largo, gancho: 0, varillas: v.canal.acero.longitudinal.n, diametro: v.canal.acero.longitudinal.barra}),
      filaAcero(`${nombreViga(v)}: transversal del labio y del ala Ø${v.canal.acero.transversal.barra} @${m2(v.canal.acero.transversal.sep)}`, {simil: v.n, longitud: v.canal.acero.transversal.largo, gancho: 0, varillas: Math.floor(v.largo / v.canal.acero.transversal.sep + 1e-9) + 1, diametro: v.canal.acero.transversal.barra}),
    ] : []);
    partidas.push(titulo("02.03.07", "VIGAS"),
      partida("02.03.07.01.01", `CONCRETO EN VIGAS F'C=${FC.vigas} KG/CM2`, "m3", vigas.map(concretoViga)),
      partida("02.03.07.01.02", "ENCOFRADO Y DESENCOFRADO EN VIGAS", "m2", vigas.map(caraViga)),
      partida("02.03.07.01.03", `ACERO EN VIGAS CON F'Y=${FY} KG/CM2`, "kg", [...vigas.flatMap(alasCanal), ...vigas.flatMap((v) => v.secundaria?.sup && v.secundaria?.inf ? [
        ...[["superior", v.secundaria.sup], ["inferior", v.secundaria.inf]].map(([cara, a]) => filaAcero(`${nombreViga(v)}: ${a.n}Ø${a.barra} ${cara}`, {simil: v.n, longitud: v.largo, gancho: V.gancho, varillas: a.n, diametro: a.barra})),
        filaAcero(`${nombreViga(v)}: estribos Ø${v.secundaria.estribo}`, {simil: v.n, longitud: 2 * (v.b + v.h) - 8 * V.recubrimiento, gancho: V.ganchoEstribo, varillas: posicionesEstribos(v.secundaria.distribucion, v.largo).length, diametro: v.secundaria.estribo}),
      ] : [
        ...(v.armado ? [
          filaAcero(`${nombreViga(v)}: ${2 * v.armado.corridas.n}Ø${v.armado.corridas.barra} corridos`, {simil: v.n, longitud: v.largo + V.anclaje, gancho: V.gancho, varillas: 2 * v.armado.corridas.n, diametro: v.armado.corridas.barra}),
          ...[["bastón superior izq.", v.armado.sup.izq], ["bastón superior der.", v.armado.sup.der], ["refuerzo inferior", v.armado.inf.med], ["bastón inferior izq.", v.armado.inf.med.n ? {n: 0} : v.armado.inf.izq], ["bastón inferior der.", v.armado.inf.med.n ? {n: 0} : v.armado.inf.der]]
            .filter(([, q]) => q.n > 0).map(([t, q]) => filaAcero(`${nombreViga(v)}: ${t} ${q.n}Ø${q.barra}`, {simil: v.n, longitud: q.largo, gancho: /der\.|izq\./.test(t) ? M.vigas.gancho / 2 : 0, varillas: q.n, diametro: q.barra})),
          filaAcero(`${nombreViga(v)}: estribos Ø${v.armado.estribo}`, {simil: v.n, longitud: 2 * (v.b + v.h) - 8 * V.recubrimiento, gancho: V.ganchoEstribo, varillas: posicionesEstribos(v.armado.distribucion, v.largo).length, diametro: v.armado.estribo}),
        ] : [
        filaAcero(`${nombreViga(v)}: ${V.barras}Ø${V.barra}`, {simil: v.n, longitud: v.largo + V.anclaje, gancho: V.gancho, varillas: V.barras, diametro: V.barra}),
        // Bastones en los apoyos: la fracción del despacho sobre las corridas, en una fila.
        ...(V.bastones > 0 ? [filaAcero(`${nombreViga(v)}: bastones Ø${V.barra} en apoyos`, {simil: v.n, longitud: r4((v.largo + V.anclaje + V.gancho) * V.barras * V.bastones), varillas: 1, diametro: V.barra,
          obs: `${Math.round(V.bastones * 100)} % de las varillas corridas (planillas del despacho).`})] : []),
        filaAcero(`${nombreViga(v)}: estribos Ø${CRITERIOS.vigas.estribo}`, {simil: v.n, longitud: 2 * (v.b + v.h) - 8 * V.recubrimiento, gancho: V.ganchoEstribo, varillas: posicionesEstribos(CRITERIOS.vigas.distribucion, v.largo).length, diametro: CRITERIOS.vigas.estribo}),
        ]),
      ])]),
      partida("02.03.07.01.04", "CURADO DE CONCRETO EN VIGAS", "m2", vigas.map(caraViga)));
  }

  // Columnetas de amarre: por eje, código y alto real (el del pórtico donde se dibujan, bajo el
  // techo inclinado; junto a una ventana, hasta el alféizar). Las que no caen en un pórtico
  // llevan el alto del muro.
  const CC = M.columnetas;
  const ctas = gruposColumnetas(columnetasPorPiso(modelo, {niveles, vh: peralteTipico(modelo, vh)}), {parapeto: M.columnetaParapeto});
  if (ctas.length) {
    const nombre = (g) => `${g.eje ? `Eje ${g.eje} ` : ""}C-${g.codigo ?? ""} (${g.b.toFixed(2)}x${g.h.toFixed(2)})${g.fuente === "muro" ? " · alto del muro" : g.fuente === "parapeto" ? " · junto a ventana" : ""}${g.piso === "azotea" ? " · parapeto de azotea" : g.piso ? ` · ${g.piso}° piso` : ""}`;
    const OBS_CTA = {
      portico: (g) => `Alto ${m2(g.alto)} por piso, del pórtico del eje ${g.eje}: del piso al fondo de la viga (el último piso sigue el techo inclinado).`,
      parapeto: (g) => `Junto a la ventana: hasta el alféizar (${m2(g.alto - CRITERIOS.cimientoCorrido.sobrecimientoAlto)} + sobrecimiento ${m2(CRITERIOS.cimientoCorrido.sobrecimientoAlto)}), como la planilla del despacho.`,
      muro: (g) => g.piso === "azotea" ? `Planta de tabiquería de la azotea; alto del parapeto ${m2(g.alto)}: confírmalo.` : g.piso ? `Planta de tabiquería del ${g.piso}° piso; alto del muro de ese piso (${m2(g.alto)} = entrepiso − viga).` : `Alto del muro por piso (${m2(g.alto)} = entrepiso − viga): la columneta no cae en un pórtico dibujado.`,
    };
    const marcar = (g, f) => {
      const conObs = {...f, obs: OBS_CTA[g.fuente](g)};
      return g.fuente === "muro" && !g.piso ? propuesta(conObs, "alto del muro: la columneta no cae en un pórtico dibujado") : conObs;
    };
    // Con el diseño E.070 aplicado, el refuerzo y los estribos del cuadro; si no, el criterio del despacho.
    const barras = (g) => g.diseno?.barras ?? 2 * varillasPorCaraColumneta(Math.max(g.b, g.h), modelo.cimentacion?.tipo);
    // Encofrado: las dos caras del muro y un canto (el otro lo cierra el muro o la columna). Es lo que miden 8 de las
    // planillas del despacho: 2 × 0.20 + 0.13 = 0.53 m por metro (ILO 5 y 6; VINCHOS 2, 3, 4, 8, 11 y 14).
    const encofrado = (g) => r4(2 * Math.max(g.b, g.h) + Math.min(g.b, g.h));
    const barra = (g) => g.diseno?.barra ?? CC.barra, estribo = (g) => g.diseno?.estribo ?? CC.estribo;
    partidas.push(titulo("02.03.08", "COLUMNETAS DE AMARRE"),
      partida("02.03.08.01", `CONCRETO PARA COLUMNETAS DE AMARRE F'C=${CRITERIOS.concreto.columnetas} KG/CM2`, "m3", ctas.map((g) => marcar(g, fila(nombre(g), {simil: g.n, largo: g.b, ancho: g.h, alto: g.alto})))),
      partida("02.03.08.02", "ENCOFRADO Y DESENCOFRADO NORMAL EN COLUMNETAS", "m2", ctas.map((g) => marcar(g, fila(nombre(g), {simil: g.n, largo: encofrado(g), alto: g.alto})))),
      partida("02.03.08.03", `ACERO EN COLUMNETA FY=${FY} KG/CM2`, "kg", ctas.flatMap((g) => [
        marcar(g, filaAcero(`${nombre(g)}: ${barras(g)}Ø${barra(g)}`, {simil: g.n, longitud: r4(g.alto + CC.extraVarilla), gancho: CC.anclaje, varillas: barras(g), diametro: barra(g)})),
        // Estribos: los que el despacho metra por metro de varilla (si se aprendió); si no, la distribución del cuadro.
        marcar(g, filaAcero(`${nombre(g)}: estribos Ø${estribo(g)}`, {simil: g.n, // con alas, un estribo por ala que se cruzan en la esquina: 2 (L1 + t) + 2 (L2 + t), con L1 + L2 = b + t
          longitud: g.alas ? 2 * g.b + 6 * g.h - 16 * CRITERIOS.columnetas.recubrimiento : 2 * (g.b + g.h) - 8 * CRITERIOS.columnetas.recubrimiento, gancho: (g.alas ? 2 : 1) * CC.ganchoEstribo,
          varillas: g.diseno ? posicionesEstribos(g.diseno.distribucion, g.alto).length : CC.estribosPorMetro ? Math.round((g.alto + CC.extraVarilla) * CC.estribosPorMetro) : posicionesEstribos(CRITERIOS.columnetas.distribucion, g.alto).length, diametro: estribo(g)})),
      ])),
      partida("02.03.08.04", "CURADO EN COLUMNETAS", "m2", ctas.map((g) => marcar(g, fila(nombre(g), {simil: g.n, largo: encofrado(g), alto: g.alto})))));
  }

  // Viguetas de amarre (VSa): sobre las ventanas y, como en el módulo de referencia, también
  // sobre las puertas, a todo el paño de muro entre columnas o columnetas.
  // Con los muros leídos: la vigueta corre sobre todos los tabiques de cada nivel (en las planillas del
  // despacho mide 1.06 veces el largo de muros por nivel, mediana de 22 módulos); sin muros, los vanos.
  const vsaVanos = [...(modelo.vsa ?? []), ...(modelo.dinteles ?? []).map((d) => ({eje: d.eje, nombre: d.nombre, largo: d.pano ?? d.largo}))];
  // Pisos altos: los metros de muro de SU planta en proporción a los del 1er piso. Una planta que no se leyó
  // (o se leyó a medias: menos de la mitad o bastante más que abajo) cuenta como el 1er piso.
  const deNivel = (n) => (plantaLeida(modelo, n) ? modelo.muroPorNivel[n] : 1);
  const vecesMuro = r4(1 + Array.from({length: Math.max(0, niveles - 1)}, (_, i) => deNivel(i + 2)).reduce((s, q) => s + q, 0));
  // La vigueta se mide libre entre columnetas (el cruce ya va en la columneta). Y el parapeto de la azotea lleva
  // la suya, como en las planillas de ILO (27 a 92 m por módulo).
  const muro1 = tramos.reduce((s, t) => s + t.largo, 0), ocupan = (l) => (l ?? []).reduce((s, c) => s + Math.max(c.b, c.h), 0);
  const libreVsa = muro1 > 0 ? Math.min(1, Math.max(0.7, 1 - ocupan(modelo.columnetas) / muro1)) : 1;
  const libreAzotea = r4(Math.max(0, (modelo.murosAzotea ?? 0) - ocupan(modelo.columnetasAzotea)));
  // Lo que dibujan los pórticos manda (decisión del usuario, 31/12/2026): la planilla repite la lámina, solera por solera
  // y piso por piso. Los muros que no caen en ningún pórtico no tienen solera dibujada: van en una fila aparte, sin
  // sumar, con sus metros por confirmar. Sin ninguna dibujada se estima por el largo de los muros, como antes.
  const dibujadas = tramos.length ? modelo.vsa ?? [] : [], ejesVsa = new Set(dibujadas.map((v) => v.eje));
  const espesorEje = (e) => { const t = tramos.filter((q) => q.eje === e).sort((p, q) => q.largo - p.largo)[0]; return M.ladrillo(t?.espesor ?? 0.15); };
  const metrosSinPortico = dibujadas.length ? r4(tramos.filter((t) => !ejesVsa.has(t.eje)).reduce((q, t) => q + t.largo, 0) * libreVsa * vecesMuro) : 0;
  const vsa = dibujadas.length ? [...dibujadas.map((v) => ({eje: v.eje, nombre: v.hastial ? "hastial" : v.nombre === "muro" ? (niveles > 1 ? `muro, piso ${v.nivel}` : "muro") : v.nombre, largo: v.largo, n: 1, b: espesorEje(v.eje)})),
    ...(libreAzotea > 1 ? [{eje: null, nombre: "parapeto de azotea", largo: libreAzotea, n: 1}] : [])] : tramos.length ? [...tramos.map((t) => ({eje: t.eje, largo: r4(t.largo * libreVsa), n: vecesMuro, b: M.ladrillo(t.espesor ?? 0.15)})),
    // Hastial alto: la segunda solera que dibuja el pórtico, a la altura del alero.
    ...(modelo.vsa ?? []).filter((v) => v.hastial).map((v) => ({eje: v.eje, nombre: "hastial", largo: v.largo, n: 1})),
    ...(libreAzotea > 1 ? [{eje: null, nombre: "parapeto de azotea", largo: libreAzotea, n: 1}] : [])] : vsaVanos;
  soleraPorConfirmar = metrosSinPortico;
  if (vsa.length) {
    // Solera del diseño E.070 (la mayor de los muros), si se aplicó; si no, la del despacho.
    const S = modelo.soleraE070 ? {...M.vsa, barras: modelo.soleraE070.barras.n, barra: modelo.soleraE070.barras.barra} : M.vsa;
    const nombre = (v) => `${v.eje ? `Eje ${v.eje} ` : ""}VSa-(${(v.b ?? S.b).toFixed(2)}x${S.h.toFixed(2)})${v.nombre ? ` sobre ${v.nombre}` : ""}`;
    const pv = (f) => propuesta(f, dibujadas.length ? "solera dibujada en el pórtico" : tramos.length ? "vigueta corrida sobre los tabiques de cada nivel: confirma los muros de los pisos de arriba" : "largo del paño de muro sobre el vano: confírmalo con el pórtico");
    partidas.push(titulo("02.03.09", "VIGUETAS DE AMARRE"),
      partida("02.03.09.01", `CONCRETO PARA VIGUETAS DE AMARRE F'C=${CRITERIOS.concreto.columnetas} KG/CM2`, "m3", [...vsa.map((v) => pv(fila(nombre(v), {simil: v.n ?? 1, largo: v.largo, ancho: v.b ?? S.b, alto: S.h}))),
        ...(metrosSinPortico > 1 ? [propuesta(fila("POR CONFIRMAR: muros fuera de los pórticos", {simil: 0, largo: metrosSinPortico, ancho: S.b, alto: S.h}), `${m2(metrosSinPortico)} m de solera de muros que ningún pórtico dibuja: NO están sumados. Confirma si llevan solera.`)] : [])]),
      partida("02.03.09.02", "ENCOFRADO Y DESENCOFRADO EN VIGUETAS", "m2", vsa.map((v) => pv(fila(nombre(v), {simil: v.n ?? 1, largo: v.largo, alto: S.h, veces: 2})))),
      partida("02.03.09.03", `ACERO EN VIGUETAS FY=${FY} KG/CM2`, "kg", vsa.flatMap((v) => [
        pv(filaAcero(`${nombre(v)}: ${S.barras}Ø${S.barra}`, {simil: v.n ?? 1, longitud: Math.max(0, v.largo - 2 * S.recubrimiento), gancho: S.anclaje, varillas: S.barras, diametro: S.barra})),
        pv(filaAcero(`${nombre(v)}: estribos Ø${S.estribo}`, {simil: v.n ?? 1, longitud: 2 * ((v.b ?? S.b) + S.h) - 8 * S.recubrimiento, gancho: S.ganchoEstribo, varillas: posicionesEstribos(CRITERIOS.columnetas.distribucion, v.largo).length, diametro: S.estribo})),
      ])),
      partida("02.03.09.04", "CURADO DEL CONCRETO EN VIGUETAS", "m2", vsa.map((v) => pv(fila(nombre(v), {simil: v.n ?? 1, largo: v.largo, alto: S.h, veces: 2})))));
  }

  // Cubierta a dos aguas: canaleta de techo (con la viga de borde, en el alero) y, en
  // estructuras metálicas, correas y cobertura. Largo a lo largo de la cumbrera = lado largo de
  // la planta; faldón = medio ancho + alero, inclinado con la pendiente.
  const cub = modelo.cubierta;
  const metalicas = []; // 02.04 y 02.05 van después de las losas
  const plantaTecho = platea && lp ? {largo: lp, ancho: ap} : modelo.losa?.areaPanos ? {largo: Math.sqrt(modelo.losa.areaPanos), ancho: Math.sqrt(modelo.losa.areaPanos)}
    : cub?.largo > 0 && cub?.ancho > 0 ? {largo: cub.largo, ancho: cub.ancho} : null; // zapatas y solo cubierta liviana
  if (cub && plantaTecho) {
    // A lo largo de la cumbrera (que puede ser el lado corto de la planta). Dos aguas = dos aleros, una
    // canaleta en cada uno (9 de 10 módulos del despacho); en una caseta chica (< 15 m²), solo la del frente.
    const caseta = plantaTecho.largo * plantaTecho.ancho < 15;
    const largo = r4((caseta ? null : cub.largo) ?? plantaTecho.largo), anchoTecho = (caseta ? null : cub.ancho) ?? plantaTecho.ancho;
    const nCanaletas = caseta ? 1 : 2, K = caseta ? M.canaleta : M.canaletaEdificio;
    // Una viga canal ya es la canaleta: su concreto, encofrado y acero van con las vigas (no se cuenta dos veces).
    const conCanal = (modelo.plantas ?? []).some((q) => (q.vigas ?? q.modelo?.vigas ?? []).some((v) => v.canal));
    if (!conCanal) partidas.push(titulo("02.03.10", "CANALETA EN TECHO"),
      partida("02.03.10.01", "CANALETA EN TECHO CONCRETO F'C=210 KG/CM2", "m3", [propuesta(fila("Canaleta en el alero (sección del detalle)", {simil: nCanaletas, largo, ancho: K.area}), "sección del detalle de canaleta del despacho; confirma el largo")]),
      partida("02.03.10.02", "CANALETA EN TECHO ENCOFRADO Y DESENCOFRADO", "m2", [propuesta(fila("Canaleta en el alero (perímetro del detalle)", {simil: nCanaletas, largo, ancho: K.perimetro}), "perímetro del detalle de canaleta")]),
      partida("02.03.10.03", `ACERO PARA CANALETA EN TECHO F'Y=${FY} KG/CM2`, "kg", [
        propuesta(filaAcero(`Longitudinal ${K.longitudinales}Ø${K.barra}`, {simil: nCanaletas, longitud: r4(caseta ? largo + 0.44 : largo - 0.08), gancho: 0.4, varillas: K.longitudinales, diametro: K.barra}), "armado del detalle de canaleta"),
        propuesta(filaAcero(`Transversal Ø${K.barra} @${K.separacion}`, {simil: nCanaletas, longitud: K.transversal, varillas: Math.floor(largo / K.separacion) + 1, diametro: K.barra}), "armado del detalle de canaleta"),
      ]),
      partida("02.03.10.04", "CURADO DE CANALETA EN TECHO", "m2", [propuesta(fila("Canaleta en el alero", {simil: nCanaletas, largo, ancho: K.perimetro}), "perímetro del detalle de canaleta")]));
    const R = M.correas, separacion = caseta ? 0.9 : R.separacion;
    const faldon = r4((anchoTecho / 2 + cub.alero) * Math.sqrt(1 + cub.pendiente ** 2));
    const porFaldon = Math.ceil(faldon / separacion) + 1;
    const largoCorrea = r4(caseta ? largo + 2 * R.aleroLateral : largo - R.menosEdificio);
    const motivo = `${porFaldon} correas por faldón de ${faldon.toFixed(2)} m (separación ≤ ${separacion.toFixed(2)} m), ${caseta ? `largo con aleros laterales de ${R.aleroLateral.toFixed(2)} m` : `largo de la cubierta menos ${R.menosEdificio.toFixed(2)} m`}`;
    metalicas.push(titulo("02.04", "ESTRUCTURAS METALICAS"), titulo("02.04.01", "CORREAS METALICAS"),
      partida("02.04.01.01", `ARMADO DE CORREA METÁLICA ${R.descripcion}`, "m", [propuesta(fila("Correas de los dos faldones", {simil: 2 * porFaldon, largo: largoCorrea}), motivo)]),
      partida("02.04.01.02", `MONTAJE DE CORREA METÁLICA ${R.descripcion}`, "m", [propuesta(fila("Correas de los dos faldones", {simil: 2 * porFaldon, largo: largoCorrea}), motivo)]),
      titulo("02.04.02", "COBERTURAS"),
      partida("02.04.02.02", `SUMINISTRO Y COLOCACIÓN ${CRITERIOS.techo.cobertura.toUpperCase()}`, "m2", [propuesta(fila("Dos faldones con aleros", {largo: largoCorrea, ancho: faldon, veces: 2}), `faldón inclinado (pendiente ${Math.round(cub.pendiente * 100)}%) × largo con aleros`)]),
      partida("02.04.02.03", "SUMINISTRO Y COLOCACIÓN CUMBRERA DENTADA DE ALUZINC E=0,5MM", "m", [propuesta(fila("Cumbrera", {largo: largoCorrea}), "largo de la cumbrera con aleros")]),
      titulo("02.05", "OTROS"), titulo("02.05.01", "JUNTAS"),
      partida("02.05.01.03", 'JUNTA DE TECNOPOR E=1" C/SELLADO', "m", [propuesta(fila("Bordes contiguos a otras edificaciones", {largo: 0}), "ingresa el largo de la junta: depende de las edificaciones vecinas")]));
  }

  // Losas: cada planta con su propio dibujo (entrepiso, techo) y los niveles que cubre.
  const conLosa = plantas.filter((pl) => pl.losa && pl.losas > 0);
  let piso = 0;
  const losas = conLosa.map((pl) => {
    const desde = piso + 1; piso += pl.losas;
    const losa = pl.losa, e = Math.round((losa.espesor ?? 0.2) * 100) / 100, L = M.losa;
    // Área neta: los paños menos lo que ocupan vigas y columnas (módulo 14: 8.89 − 2.93 − 0.52 = 5.44
    // m²; el ingeniero 5.55). Con losa maciza o vacíos, el aligerado es solo la suma de sus paños.
    const conCeldas = (losa.maciza ?? 0) > 0 || (losa.vacios ?? 0) > 0;
    // El alero del techo también es losa aligerada: los paños se miden entre vigas y no lo traen, el
    // contorno de la losa sí (planillas de VINCHOS 1, 2, 5 y 9: el techo mide más que el entrepiso;
    // en la caseta de un nivel, VINCHOS 14, el ingeniero no lo cuenta: ahí van la canaleta y la viga de borde).
    const bruta = losa.areaBruta ?? 0, sinCeldas = bruta - (losa.maciza ?? 0) - (losa.vacios ?? 0);
    const panos = losa.areaPanos > 0 ? (niveles > 1 && sinCeldas <= 1.15 * losa.areaPanos ? Math.max(losa.areaPanos, sinCeldas) : losa.areaPanos) : conCeldas ? losa.areaPanos : bruta;
    // La viga de borde del alero solo se descuenta si el alero está en el área: en VINCHOS 14 no lo está y restarla
    // quitaba 1.26 m² de losa que sí existe (el expediente la dibuja fuera de los ejes 8 y 10 y mide 5.55 m²).
    const conAlero = !(losa.areaPanos > 0) || panos > losa.areaPanos + 1e-6;
    const areaVigas = (pl.vigas ?? []).reduce((t, v) => t + (v.enAlero && !conAlero ? 0 : v.largo * v.b), 0);
    // Las vigas y columnas se descuentan en la parte aligerada, no en la maciza ni en los vacíos.
    const parte = conCeldas && bruta > 0 ? Math.min(1, panos / bruta) : 1;
    const area = losa.areaNeta > 0 ? losa.areaNeta : Math.max(0, panos - (conCeldas && !(losa.areaPanos > 0) ? 0 : (areaVigas + areaColumnas) * parte));
    const nombreNivel = pl.nombre ?? (niveles > 1 ? `Nivel ${pl.losas > 1 ? `${desde} a ${desde + pl.losas - 1}` : desde}` : null);
    return {losa, e, area, n: pl.losas, txt: nombreNivel ?? "Paño total", txtM: nombreNivel ?? "Losa maciza", factor: L.factor[e] ?? L.factor[0.2] * (e / 0.2),
      panos: losa.panos?.length ? losa.panos : [{luz: Math.sqrt(area), viguetas: Math.round(Math.sqrt(area) / 0.4), area, ancho: Math.sqrt(area)}]};
  });
  const ali = losas.filter((x) => x.area > 0);
  if (ali.length) {
    const L = M.losa;
    // Acero de cada paño: el de sus viguetas diseñadas (diseno/vigueta.js), el mismo que está dibujado;
    // los modelos sin diseño llevan el criterio de siempre (Ø3/8" arriba y abajo).
    const aceroPano = (x, p, i) => [
      ...(p.armado ? [
        ...p.armado.inferior.map((b) => filaAcero(`${x.txt} paño ${i + 1}: positivo ${b.n}Ø${b.d} por vigueta`, {simil: x.n, longitud: p.luz, gancho: L.gancho, varillas: b.n * p.viguetas, diametro: b.d})),
        ...p.armado.superior.map((b) => filaAcero(`${x.txt} paño ${i + 1}: bastón ${b.n}Ø${b.d} en el apoyo ${b.apoyo}`, {simil: x.n, longitud: b.largo, gancho: 0.2, varillas: b.n * p.viguetas, diametro: b.d})),
      ] : [
        filaAcero(`${x.txt} paño ${i + 1}: positivo Ø${L.barra}`, {simil: x.n, longitud: p.luz, gancho: L.gancho, varillas: p.viguetas, diametro: L.barra}),
        filaAcero(`${x.txt} paño ${i + 1}: negativo Ø${L.barra}`, {simil: 2 * x.n, longitud: p.luz / 4, gancho: 0.2, varillas: p.viguetas, diametro: L.barra}),
      ]),
      filaAcero(`${x.txt} paño ${i + 1}: temperatura Ø${L.temperatura}`, {simil: x.n, longitud: p.ancho, gancho: 0.3, varillas: Math.floor(p.luz / L.separacionTemperatura) + 1, diametro: L.temperatura}),
    ];
    partidas.push(titulo("02.03.11", "LOSAS ALIGERADAS"),
      partida("02.03.11.01", `CONCRETO EN LOSAS ALIGERADAS F'C=${FC.losa} KG/CM2`, "m3", ali.map((x) => fila(`${x.txt} (factor ${x.factor} m³/m², e=${x.e.toFixed(2)})`, {simil: x.n, ancho: x.area, alto: x.factor}))),
      partida("02.03.11.02", "ENCOFRADO Y DESENCOFRADO EN LOSAS ALIGERADAS", "m2", ali.map((x) => fila(x.txt, {simil: x.n, ancho: x.area}))),
      partida("02.03.11.03", `ACERO EN LOSAS ALIGERADAS CON F'Y=${FY} KG/CM2`, "kg", ali.flatMap((x) => x.panos.flatMap((p, i) => aceroPano(x, p, i)))),
      partida("02.03.11.04", "LADRILLO HUECO DE ARCILLA RAYADO DE 15X30X30 CM P/TECHO ALIGERADO", "und", ali.map((x) => fila(`${x.txt}: ${L.ladrillosPorM2} und/m²`, {simil: x.n, ancho: x.area, alto: L.ladrillosPorM2, parcial: x.n * Math.ceil(x.area * L.ladrillosPorM2)}))),
      partida("02.03.11.05", "CURADO DEL CONCRETO EN LOSA ALIGERADA", "m2", ali.map((x) => fila(x.txt, {simil: x.n, ancho: x.area}))));
  }
  // Losa maciza (baños, cisterna) en cada nivel con losa: concreto, encofrado, acero con el ratio
  // del despacho (kg/m³ aprendido de sus planillas) y curado.
  const macizas = losas.filter((x) => x.losa.maciza > 0).map((x) => ({...x, a: Math.round(x.losa.maciza * 100) / 100}));
  if (macizas.length) {
    const ratio = REFERENCIA_DESPACHO.relaciones?.losaMacizaAcero?.mediana ?? 98.9;
    partidas.push(titulo("02.03.12", "LOSAS MACIZAS"),
      partida("02.03.12.01", `CONCRETO EN LOSA MACIZA F'C= ${FC.losa}KG/CM2`, "m3", macizas.map((x) => fila(`${x.txtM} (e=${x.e.toFixed(2)})`, {simil: x.n, largo: x.a, ancho: 1, alto: x.e}))),
      partida("02.03.12.02", `ENCOFRADO Y DESENCOFRADO EN LOSA MACIZA F'C= ${FC.losa}KG/CM2`, "m2", macizas.map((x) => fila(x.txtM, {simil: x.n, largo: x.a, ancho: 1}))),
      // Acero diseñado de cada paño (dos caras, dos direcciones); sin diseño, el ratio del despacho.
      partida("02.03.12.03", `ACERO EN LOSA MACIZA F'C= ${FC.losa}KG/CM2 CON F´Y=${FY} KG/CM2`, "kg", macizas.flatMap((x) => {
        const panos = x.losa.panosMacizos ?? [], con = panos.filter((q) => q.cumple && q.inferior && q.superior);
        if (!panos.length || con.length < panos.length) return [fila(`${x.txtM}: ${Math.round(ratio * 10) / 10} kg/m³ (planillas del despacho)`, {simil: x.n, largo: x.a * x.e, ancho: 1, alto: ratio})];
        return con.flatMap((q, i) => [["inferior", q.inferior], ["superior", q.superior]].flatMap(([cara, a]) => [[q.ancho, q.largo], [q.largo, q.ancho]].map(([l, otro]) =>
          filaAcero(`${x.txtM} paño macizo ${i + 1}: ${cara} Ø${a.barra} @${m2(a.sep)}`, {simil: x.n, longitud: l, gancho: 0.4, varillas: Math.floor(Math.max(0, otro - 0.05) / a.sep) + 1, diametro: a.barra}))));
      })),
      partida("02.03.12.04", `CURADO DEL CONCRETO EN LOSA MACIZA F'C= ${FC.losa}KG/CM2`, "m2", macizas.map((x) => fila(x.txtM, {simil: x.n, largo: x.a, ancho: 1}))));
  }
  // Escalera: cada tramo del detalle (corte × ancho), por cada entrepiso.
  const esc = modelo.escalera;
  if (esc?.partes) {
    // Lo que dibuja su detalle, parte por parte: tramos, vigas que los apoyan y cimiento.
    const filas = (c) => esc.partes.filter((p) => p[c] > 0).map((p) => fila(`${p.nombre}${/^Tramo/.test(p.nombre) ? ` (corte del detalle × ancho ${esc.ancho.toFixed(2)})` : ""}`, {veces: p.veces, parcial: r4(p[c] * p.veces)}));
    partidas.push(titulo("02.03.13", "ESCALERAS"),
      partida("02.03.13.01", "CONCRETO PARA ESCALERAS F'C=210 KG/CM2", "m3", filas("concreto")),
      partida("02.03.13.02", "ENCOFRADO Y DESENCOFRADO EN ESCALERAS", "m2", filas("encofrado")),
      partida("02.03.13.03", `ACERO DE REFUERZO FY=${FY} KG/CM2, GRADO ${FY === 2800 ? 40 : 60}`, "kg", filas("acero")),
      partida("02.03.13.04", "CURADO DEL CONCRETO EN ESCALERAS F´C=210 KG/CM2", "m2", filas("encofrado")));
  } else if (esc?.porTramo) {
    const veces = esc.tramosPorNivel * esc.niveles;
    const desc = `${veces} tramo(s): ${esc.porTramo.concreto.toFixed(3)} m³ por tramo (corte del detalle × ancho ${esc.ancho.toFixed(2)})`;
    partidas.push(titulo("02.03.13", "ESCALERAS"),
      partida("02.03.13.01", "CONCRETO PARA ESCALERAS F'C=210 KG/CM2", "m3", [fila(desc, {veces, parcial: r4(esc.porTramo.concreto * veces)})]),
      partida("02.03.13.02", "ENCOFRADO Y DESENCOFRADO EN ESCALERAS", "m2", [fila(`${veces} tramo(s): fondo + contrapasos`, {veces, parcial: r4(esc.porTramo.encofrado * veces)})]),
      partida("02.03.13.03", `ACERO DE REFUERZO FY=${FY} KG/CM2, GRADO ${FY === 2800 ? 40 : 60}`, "kg", [fila(`${veces} tramo(s): longitudinal, negativos y transversal del detalle`, {veces, parcial: r4(esc.porTramo.acero * veces)})]),
      partida("02.03.13.04", "CURADO DEL CONCRETO EN ESCALERAS F´C=210 KG/CM2", "m2", [fila(`${veces} tramo(s)`, {veces, parcial: r4(esc.porTramo.encofrado * veces)})]));
  }
  partidas.push(...metalicas);
  // Observación de las partidas que no la traen: el criterio con el que se calcularon.
  const e = Math.round((modelo.losa?.espesor ?? 0.2) * 100) / 100;
  const OBS = {
    "02.03.05.01.01": `Sección de cada placa dibujada × alto ${m2(altoColumna)} = (Df − Hz) ${m2(df - hz)} + techo ${m2(modelo.techo ?? 3)}.`,
    "02.03.05.01.02": `Perímetro de la sección dibujada × alto ${m2(altoColumna)}.`,
    "02.03.05.01.03": "Refuerzo del cuadro de placas y columnas; estribos según su distribución.",
    "02.03.05.01.04": `Perímetro de la sección dibujada × alto ${m2(altoColumna)}.`,
    "02.03.06.01.01": `Sección de cada columna dibujada × alto ${m2(altoColumna)} = (Df − Hz) ${m2(df - hz)} + techo ${m2(modelo.techo ?? 3)} (NPT de la arquitectura).`,
    "02.03.06.01.02": `Perímetro de la sección dibujada × alto ${m2(altoColumna)}.`,
    "02.03.06.01.03": `Refuerzo del cuadro de columnas; longitudinal con anclaje ${m2(M.columnas.anclaje)} y gancho ${m2(M.columnas.gancho)}; estribos según la distribución del cuadro.`,
    "02.03.06.01.04": `Perímetro de la sección dibujada × alto ${m2(altoColumna)}.`,
    "02.03.07.01.01": "Largo entre caras de columnas medido en la planta (+ alero donde lo hay) × sección del cuadro de vigas; la cumbrera, con la sección calculada que dibujan la planta y el pórtico.",
    "02.03.07.01.02": "Largo × (fondo + 2 costados).",
    "02.03.07.01.03": `${M.vigas.barras}Ø${M.vigas.barra} con anclaje ${m2(M.vigas.anclaje)} y gancho ${m2(M.vigas.gancho)}; estribos Ø${CRITERIOS.vigas.estribo} ${CRITERIOS.vigas.distribucion}.`,
    "02.03.07.01.04": "Largo × (fondo + 2 costados).",
    "02.03.08.01": "Sección de la columneta dibujada × su alto (ver cada fila).",
    "02.03.11.01": `Paños de losa medidos en la planta menos lo que ocupan vigas y columnas; factor de concreto para e = ${m2(e)} m.`,
    "02.03.11.02": "Área neta de losa (paños − vigas − columnas).",
    "02.03.11.03": `Por paño: positivo y negativo Ø${M.losa.barra} por vigueta, temperatura Ø${M.losa.temperatura} @${m2(M.losa.separacionTemperatura)}.`,
    "02.03.11.04": `${M.losa.ladrillosPorM2} ladrillos por m² de losa neta, redondeado.`,
    "02.03.11.05": "Área neta de losa.",
  };
  for (const p of partidas) if (!p.titulo && !p.obs && OBS[p.item]) p.obs = OBS[p.item];
  // Notas: solo lo que el especialista debe confirmar (las filas propuestas van marcadas).
  const propuestas = partidas.filter((p) => !p.titulo && p.filas.some((f) => f.propuesto)).length;
  if (propuestas) notas.push(`${propuestas} partidas con filas propuestas por el agente con criterios del despacho (marcadas): revísalas y corrige en la vista previa lo que no corresponda.`);
  const sinPortico = ctas.filter((g) => g.fuente === "muro").reduce((t, g) => t + g.n, 0);
  if (sinPortico) notas.push(`${sinPortico} columneta(s) fuera de los pórticos dibujados: llevan el alto del muro (${altoMuros.toFixed(2)} m).`);
  if (soleraPorConfirmar > 1) notas.push(`Viga solera: se mide la que dibujan los pórticos. Faltan sumar, por confirmar, ${m2(soleraPorConfirmar)} m de muros que ningún pórtico dibuja (E.070: todo muro confinado lleva su solera).`);
  if (platea) notas.push(`Acero de platea: Ø${cim.platea?.acero?.barra ?? M.platea.barra} @${(cim.platea?.acero?.sep ?? M.platea.separacion).toFixed(2)} en ${M.platea.capas} capas (superior e inferior), en cada dirección; cada capa contada una sola vez.`);

  const met = {proyecto: modelo.proyecto, partidas, resumen: resumenDe(partidas), notas};
  contrasteDespacho(met);
  return met;
}

// Contraste con el despacho: cada relación que no depende del tamaño (kg de acero por m³ de
// concreto, encofrado por m³, factor de losa…) contra el rango que salió en las planillas del
// despacho (scripts/agente/aprender-metrados.mjs). Fuera de rango = algo que revisar: el agente
// lo dice en la observación de la partida y en las notas, con los números.
export function contrasteDespacho(met, ref = REFERENCIA_DESPACHO) {
  const total = (item) => met.partidas.find((p) => p.item === item && !p.titulo)?.total ?? null;
  const fmt = (v) => (v >= 10 ? Math.round(v).toString() : v.toFixed(v >= 1 ? 2 : 3));
  const lista = [];
  for (const p of met.partidas) delete p.contraste;
  for (const [clave, r] of Object.entries(ref?.relaciones ?? {})) {
    const a = total(r.num), b = total(r.den);
    if (!(a > 0 && b > 0) || r.n < 3) continue;
    const valor = a / b;
    const dentro = valor >= r.p10 * 0.9 && valor <= r.p90 * 1.1;
    const item = {clave, nombre: r.nombre, valor, unidad: r.unidad, desde: r.p10, hasta: r.p90, mediana: r.mediana, n: r.n, dentro};
    lista.push(item);
    const partida = met.partidas.find((p) => p.item === r.num && !p.titulo);
    if (partida) partida.contraste = `Contraste con el despacho: ${fmt(valor)} ${r.unidad} (en ${r.n} módulos del despacho va de ${fmt(r.p10)} a ${fmt(r.p90)}, mediana ${fmt(r.mediana)})${dentro ? "." : " → fuera del rango: revísalo."}`;
  }
  met.contraste = lista;
  met.notas = (met.notas ?? []).filter((n) => !n.startsWith("Fuera del rango del despacho:"));
  const fuera = lista.filter((x) => !x.dentro);
  if (fuera.length) met.notas.push(`Fuera del rango del despacho: ${fuera.map((x) => `${x.nombre.toLowerCase()} ${fmt(x.valor)} ${x.unidad} (suele ${fmt(x.desde)}–${fmt(x.hasta)})`).join("; ")}. Revisa esas partidas.`);
  return lista;
}

// Totales de la cabecera: concreto (m³), acero (kg), encofrado (m²) y excavación (m³).
function resumenDe(partidas) {
  const suma = (filtro) => r4(partidas.filter((p) => !p.titulo && filtro(p)).reduce((s, p) => s + p.total, 0));
  return {
    concreto: suma((p) => p.und === "m3" && /CONCRETO/.test(p.descripcion)),
    acero: suma((p) => p.und === "kg"),
    encofrado: suma((p) => /ENCOFRADO/.test(p.descripcion)),
    excavacion: suma((p) => /^02\.01\.02\./.test(p.item)),
  };
}

// ---------- Vista previa (igual a la planilla Excel) y correcciones del especialista ----------

export const COLUMNAS_PLANILLA = ["ITEM", "DESCRIPCIÓN", "Und", "Elem. Simil.", "Largo", "Ancho", "Alto", "N° de Veces", "Lon.", "Área", "Vol.", "Kg.", "Und.", "Total", "Observación"];
// Por qué una fila vale lo que vale (para comparar con el Excel del cliente).
// Como lo explica un ingeniero: la cuenta con sus números, el criterio técnico y una nota si algo
// no cuadra (la denominación dice una sección y la fila usa otra; valor propuesto por revisar).
const UNIDAD = {m: "m", m2: "m²", m3: "m³", kg: "kg", und: "und"};
const n2 = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2);
function formulaDe(f, und) {
  if (f.kgm !== undefined) {
    return `${f.simil > 1 ? `${f.simil} × ` : ""}(${n2(f.longitud)}${f.gancho ? ` + ${n2(f.gancho)}` : ""}${f.empalme ? ` + ${n2(f.empalme)} empalme` : ""}) × ${f.varillas} = ${n2(f.metros)} m × ${f.kgm} kg/m = ${n2(f.parcial)} kg`;
  }
  if (f.calculado === false) return null;
  const factores = [f.simil, f.largo, f.ancho, f.alto].filter((v) => v !== null && v !== undefined).map((v, i) => (i === 0 ? String(v) : n2(v)));
  return `${factores.join(" × ")}${f.veces !== 1 ? ` × ${f.veces}` : ""} = ${n2(f.parcial)} ${UNIDAD[und] ?? und}`;
}
// Sección que dice el nombre ("(0.30x0.45)") distinta de la que usa la fila (concreto).
function notaSeccion(f, und) {
  const m = /\((\d+\.\d+)\s*[xX×]\s*(\d+\.\d+)\s*M?\)/.exec(f.descripcion ?? "");
  if (!m || und !== "m3" || f.ancho === null || f.alto === null) return null;
  const [a, b] = [Number(m[1]), Number(m[2])].sort((x, y) => x - y);
  const [u, v] = [Number(f.ancho), Number(f.alto)].sort((x, y) => x - y);
  const usadas = [Number(f.largo), Number(f.ancho), Number(f.alto)].filter(Number.isFinite).sort((x, y) => x - y);
  const coincide = (Math.abs(a - u) < 0.005 && Math.abs(b - v) < 0.005) || usadas.some((x, i) => usadas.some((y, j) => i < j && Math.abs(Math.min(x, y) - a) < 0.005 && Math.abs(Math.max(x, y) - b) < 0.005));
  return coincide ? null : `Nota: la denominación indica ${m[1]} × ${m[2]} y la fila usa ${n2(f.ancho)} × ${n2(f.alto)}; verifícalo con los planos de estructuras.`;
}
const observacion = (f, und) => [
  formulaDe(f, und),
  f.obs ? `Criterio: ${f.obs}` : null,
  notaSeccion(f, und),
  f.propuesto ? `Propuesto por el agente: ${f.propuesto}.` : null,
].filter(Boolean).join(" · ") || null;
const COLUMNA_PARCIAL = {m: 8, m2: 9, m3: 10, kg: 11, und: 12};
// Columna de la planilla → campo de la fila que se puede corregir.
export const EDITABLES = {
  concreto: {3: "simil", 4: "largo", 5: "ancho", 6: "alto", 7: "veces"},
  acero: {3: "simil", 4: "longitud", 5: "gancho", 6: "empalme", 7: "varillas"},
};

// Filas de la planilla del despacho (las mismas para el Excel y la vista previa). Acero: largo
// de la varilla en "Largo", gancho en "Ancho", varillas en "N° de veces", metros en "Lon.",
// kg/m en "Vol." y kg en "Kg." (como la planilla del ingeniero).
export function filasPlanilla(met) {
  const vacia = () => Array(COLUMNAS_PLANILLA.length).fill(null);
  const out = [];
  met.partidas.forEach((p, ip) => {
    if (p.titulo) { const c = vacia(); c[0] = p.item; c[1] = p.descripcion; out.push({tipo: "titulo", celdas: c}); return; }
    const c = vacia(); c[0] = p.item; c[1] = p.descripcion; c[2] = p.und; c[13] = p.total; c[14] = [p.obs, p.contraste].filter(Boolean).join(" · ") || null;
    out.push({tipo: "partida", ip, celdas: c});
    if (p.und === "kg") { const s = vacia(); s[4] = "long."; s[5] = "gancho"; s[6] = "empal."; s[10] = "kg/m"; out.push({tipo: "sub", ip, celdas: s}); }
    p.filas.forEach((f, jf) => {
      const r = vacia();
      r[1] = f.descripcion;
      r[14] = observacion(f, p.und);
      const acero = f.kgm !== undefined;
      if (acero) Object.assign(r, {2: "kg", 3: f.simil, 4: f.longitud, 5: f.gancho, 6: f.empalme ?? null, 7: f.varillas, 8: f.metros, 10: f.kgm, 11: f.parcial});
      else { Object.assign(r, {2: p.und, 3: f.simil, 4: f.largo, 5: f.ancho, 6: f.alto, 7: f.veces}); r[COLUMNA_PARCIAL[p.und] ?? 10] = f.parcial; }
      out.push({tipo: "fila", ip, jf, acero, calculado: f.calculado !== false, celdas: r, propuesto: f.propuesto ?? null, corregido: Boolean(f.corregido)});
    });
  });
  return out;
}

// Recalcula parciales, totales y resumen después de corregir medidas en la vista previa.
export function recalcularMetrado(met) {
  for (const p of met.partidas) {
    if (p.titulo) continue;
    for (const f of p.filas) {
      if (f.kgm !== undefined) {
        f.metros = r4((Number(f.simil) || 0) * ((Number(f.longitud) || 0) + (Number(f.gancho) || 0) + (Number(f.empalme) || 0)) * (Number(f.varillas) || 0));
        f.parcial = r4(f.metros * f.kgm);
      } else if (f.calculado !== false) {
        const d = [f.largo, f.ancho, f.alto].filter((v) => v !== null && v !== undefined && v !== "");
        f.parcial = r4((Number(f.simil) || 0) * (Number(f.veces) || 0) * d.reduce((a, b) => a * Number(b), 1));
      }
    }
    p.total = r4(p.filas.reduce((s, f) => s + (Number(f.parcial) || 0), 0));
  }
  met.resumen = resumenDe(met.partidas);
  contrasteDespacho(met);
  return met;
}

// Corrige un campo de una fila (por ítem de partida y descripción de la fila). Devuelve el
// valor anterior, o undefined si no encontró la fila o el campo.
export function corregirFila(met, {partida, fila, campo, valor}) {
  const f = met.partidas.find((p) => p.item === partida && !p.titulo)?.filas.find((x) => x.descripcion === fila);
  const permitido = f && (f.kgm !== undefined ? Object.values(EDITABLES.acero) : f.calculado === false ? ["parcial"] : Object.values(EDITABLES.concreto)).includes(campo);
  const v = Number(String(valor).replace(",", "."));
  if (!permitido || !Number.isFinite(v)) return undefined;
  const antes = f[campo];
  f[campo] = v;
  f.corregido = true;
  f.propuesto = null; // el especialista ya decidió esta fila
  recalcularMetrado(met);
  return antes ?? null;
}

// Renombra una fila con la terminología del especialista: también las filas del mismo elemento en
// las demás partidas ("Eje Y´" en concreto, encofrado y curado; "Eje Y´: 4Ø3/8"" en acero).
// Devuelve {termino, plantilla} para aprenderlo (o {} si la fila no es de un tipo de elemento).
export function renombrarFila(met, {partida, fila, nuevo}) {
  const texto = String(nuevo ?? "").trim();
  const f = met.partidas.find((p) => p.item === partida && !p.titulo)?.filas.find((x) => x.descripcion === fila);
  if (!f || !texto || texto.length > 140 || texto === fila) return null;
  const viejo = f.descripcion;
  const mismo = (x) => (f.termino ? x.termino === f.termino && JSON.stringify(x.vars) === JSON.stringify(f.vars) : x.descripcion === viejo);
  for (const p of met.partidas) {
    for (const x of p.filas ?? []) {
      if (mismo(x)) x.descripcion = x.descripcion.replace(viejo.replace(/ \(sin la puerta\)$/, ""), texto);
      else if (x.descripcion.startsWith(`${viejo}:`)) x.descripcion = texto + x.descripcion.slice(viejo.length);
    }
  }
  return f.termino ? {termino: f.termino, vars: f.vars} : {};
}

// Correcciones que el despacho hizo antes en un plano parecido (mismos rasgos: largo, ancho y
// área ±5 %, mismas columnas): el metrado parte de ahí y no desde cero.
export function aplicarCorrecciones(met, eventos = [], rasgos = null) {
  const parecido = (a = {}) => !rasgos || (["largo", "ancho", "area"].every((k) => typeof a[k] !== "number" || typeof rasgos[k] !== "number" || Math.abs(a[k] - rasgos[k]) <= 0.05 * Math.max(a[k], rasgos[k]))
    && (typeof a.columnas !== "number" || typeof rasgos.columnas !== "number" || a.columnas === rasgos.columnas));
  let n = 0;
  for (const e of eventos) {
    if (e?.clave !== "metrado" || !e.partida || !e.fila || !e.campo || !parecido(e.rasgos)) continue;
    if (corregirFila(met, {partida: e.partida, fila: e.fila, campo: e.campo, valor: e.valor}) !== undefined) n++;
  }
  return n;
}

const areaPoligono = (P = []) => Math.abs(P.reduce((s, p, i) => s + p.x * P[(i + 1) % P.length].y - P[(i + 1) % P.length].x * p.y, 0)) / 2;

// porAlto: separa las del mismo tipo que llegan a distinta altura (a 5 cm).
// Los parasoles son todos la misma lámina; los de las puntas, cortados en chaflán, se miden como los demás.
function grupoParasoles(lista) {
  if (!lista?.length) return [];
  const veces = (p) => lista.filter((q) => q.b === p.b && q.h === p.h).length;
  const g = lista.reduce((m, p) => (veces(p) > veces(m) ? p : m));
  return [{tipo: CRITERIOS.parasoles.codigo, n: lista.length, area: g.area, perimetro: g.perimetro, forma: "rectangular", clase: "placa", b: g.b, h: g.h, parasol: true}];
}

function gruposColumnas(columnas, porAlto = false) {
  const m = new Map();
  for (const c of columnas) {
    const alto = porAlto && c.alto ? Math.round(c.alto * 20) / 20 : null, k = `${c.tipo}|${alto ?? ""}`;
    const g = m.get(k) ?? {...(alto ? {alto} : {}), tipo: c.tipo, n: 0, area: 0, perimetro: 0, forma: c.forma, clase: c.clase, b: c.b, h: c.h, ...(c.alma ? {alma: c.alma} : {})};
    g.n++; g.area += c.area ?? c.b * c.h; g.perimetro += c.perimetro ?? 2 * (c.b + c.h);
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({...g, area: r4(g.area / g.n), perimetro: r4(g.perimetro / g.n)}));
}

// Parapeto de azotea: 0.80 y 1.00 m en las planillas del despacho; se toma el menor hasta que haya más casos.
const ALTO_PARAPETO_AZOTEA = CRITERIOS.parapeto.alto;

// Planta de un piso alto leída completa: sus muros miden entre la mitad y 1.3 veces los del 1er piso.
const plantaLeida = (modelo, n) => modelo.muroPorNivel?.[n] >= 0.5 && modelo.muroPorNivel[n] <= 1.3;

// Viga que cierra por arriba un muro que no cae en un pórtico dibujado: la típica del módulo (mediana por
// metro de viga de eje), no la más peraltada. Con esa, un solo tramo de 1.20 m acortaba todas las columnetas.
function peralteTipico(modelo, mayor) {
  const vs = (modelo.plantas?.length ? modelo.plantas.flatMap((p) => p.vigas ?? []) : modelo.vigas ?? []).filter((v) => v.eje && v.h > 0 && v.largo > 0).sort((a, b) => a.h - b.h);
  const mitad = vs.reduce((s, v) => s + v.largo, 0) / 2;
  let s = 0;
  for (const v of vs) { s += v.largo; if (s >= mitad) return Math.min(v.h, mayor); }
  return mayor;
}

// Columnetas piso por piso, como las planillas del despacho: cada piso con las de su planta (la de tabiquería
// que se dibuja) y su alto libre; un piso que no se leyó repite las del 1er piso.
function columnetasPorPiso(modelo, {niveles, vh}) {
  const abajo = modelo.columnetas ?? [], techo = modelo.techo ?? 3;
  const pisos = (modelo.entrepisos ?? []).filter((z) => z > 0 && z < techo);
  const cotas = pisos.length === niveles - 1 ? [0, ...pisos, techo] : Array.from({length: niveles + 1}, (_, i) => (techo * i) / niveles);
  const libre = cotas.slice(1).map((z, i) => Math.max(0.5, z - cotas[i] - vh));
  const previos = libre.slice(0, -1).reduce((s, h) => s + h, 0);
  return libre.flatMap((h, i) => {
    const n = i + 1, propias = n > 1 && modelo.muroPorNivel?.[n] >= 0.5 ? // aunque tenga bastantes más muros que abajo: son piezas contadas, no una proporción
      modelo.columnetasPorNivel?.[n] : null;
    if (propias?.length >= 0.5 * abajo.length && propias.length) return propias.map((c) => ({...c, eje: null, alto: null, muro: h, piso: n}));
    return abajo.map((c) => ({...c, muro: h, ...(c.alto ? {alto: n < niveles ? h : Math.max(0.5, c.alto - previos)} : {})}));
  }).concat((modelo.columnetasAzotea ?? []).map((c) => ({...c, eje: null, alto: null, muro: ALTO_PARAPETO_AZOTEA, piso: "azotea"})));
}

const enEle = ({b, h, area}) => { const s = b + h, t = (s - Math.sqrt(Math.max(0, s * s - 4 * area))) / 2; return [r4(area / t), r4(t)]; };

// Grupos por eje, código, sección, piso (si trae su planta) y alto. Alto: el del pórtico; junto a una ventana, el del
// parapeto; fuera de los pórticos, el del muro.
function gruposColumnetas(columnetas, {parapeto = 1.3} = {}) {
  const m = new Map();
  for (const c of columnetas) {
    // En L o T: el espesor y el largo desarrollado que dan su área (largo × ancho = concreto real).
    const [b, h] = c.area > 0 ? enEle(c) : [c.b, c.h].sort((x, y) => y - x);
    const fuente = c.juntoVentana ? "parapeto" : c.alto ? "portico" : "muro";
    const alto = r4(fuente === "parapeto" ? (c.alfeizar != null ? c.alfeizar + CRITERIOS.cimientoCorrido.sobrecimientoAlto : parapeto) : fuente === "portico" ? c.alto : c.muro);
    const k = `${c.piso ?? ""}|${c.eje ?? ""}|${c.codigo ?? ""}|${b.toFixed(2)}x${h.toFixed(2)}|${alto.toFixed(2)}|${c.diseno ? `${c.diseno.barras}${c.diseno.barra}${c.diseno.distribucion}` : ""}`;
    const g = m.get(k) ?? {codigo: c.codigo, eje: c.eje ?? null, piso: c.piso ?? null, n: 0, b, h, alto, fuente, ...(c.area > 0 ? {alas: true} : {}), ...(c.diseno ? {diseno: c.diseno} : {})};
    g.n++;
    m.set(k, g);
  }
  return [...m.values()];
}
