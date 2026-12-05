import { csrfHeaders } from '../lib/csrfHeaders.js';
// resources/js/cad/analysis/frameForceBackend.js
//
// Puente entre el MOTOR (Flask/OpenSeesPy, /api/frame-forces) y el visor de
// diagramas del compañero. Reemplaza el mock por datos reales:
//   - arma el payload del modelo (mismo builder que el análisis sísmico),
//   - llama al endpoint /api/frame-forces (gravedad + sísmico SDX/SDY),
//   - normaliza al contrato que consume el visor (casos base + min/max),
//   - deja que la lógica del frontend calcule combos/envolventes,
//   - inyecta vía setFrameForceResultsFromBackend (provisto por el compañero).

import Swal from "sweetalert2";

import {
    setFrameForceResultsFromBackend,
} from "./frameForcePersistence.js";

import {
    FRAME_FORCE_COMPONENTS,
    DEFAULT_FRAME_FORCE_UNITS,
} from "./frameForceResultsContract.js";

import { remapCombosToKeptCases, comboParaMotor, esComboDelUsuario } from "../mixins/io/file-io/e2k-load-combos.js";
import { mergeMeshedFrameForces } from "../mixins/analysis/seismic/frameMeshAtIntersections.js";
import { pedirConEspera } from "./motorBackend.js";

// Ruta relativa: PythonEngineController reenvía a 127.0.0.1:5001 en Windows
// local o invoca el motor como subproceso corto en producción (Hostinger).
const FRAME_FORCES_API_URL = "/api/backend/frame-forces";
// Resultado del cálculo en segundo plano (routes/web.php, App\Support\TrabajosMotor): el hosting
// corta una petición larga con «504 Gateway Time-out» y las fuerzas de un modelo de varios pisos
// pueden tardar más que eso.
const TRABAJO_API_URL = "/api/backend/trabajo";

const FF_COMPONENTS = ["P", "V2", "V3", "T", "M2", "M3"];

// Construye max/min por componente a partir de las estaciones (el motor solo
// entrega max; el visor también usa min en algunas vistas).
function buildMinMax(stations = []) {
    const max = {};
    const min = {};

    FF_COMPONENTS.forEach((comp) => {
        let mx = null;
        let mn = null;

        stations.forEach((st) => {
            const value = Number(st[comp] ?? 0);
            const station = Number(st.station ?? 0);

            if (!mx || value > mx.value) mx = { value, station };
            if (!mn || value < mn.value) mn = { value, station };
        });

        max[comp] = mx;
        min[comp] = mn;
    });

    return { max, min };
}

/**
 * Normaliza la respuesta del motor a la forma que consume el visor: casos base
 * Y combos/envolventes, todos calculados por el MOTOR.
 *
 * Antes esto filtraba `comboId == null` y volvía a armar los combos acá con
 * `addDefaultCombosAndEnvelope`. Eso tiraba las combinaciones de E.060 que el
 * motor ya calcula y las reemplazaba por las del mock (1.4CM, 1.2CM+1.6CVE,
 * 1.2CM+SDX), con tres problemas:
 *   - factores de ACI, no de E.060 (y ni siquiera los de ACI completos);
 *   - el combo sísmico tomaba SOLO +SDX. El caso Response Spectrum viene sin
 *     signo (CQC/SRSS da magnitudes), así que la rama −SDX —la que gobierna
 *     tracción en columnas y momento invertido en vigas— NUNCA se evaluaba;
 *   - la "Envelope Max Abs" envolvía los casos SIN factorar, que no
 *     corresponde a nada.
 * El motor los genera bien (ENVELOPE con ramas _Max/_Min), así que se usan tal
 * cual. `addDefaultCombosAndEnvelope` queda solo para el camino del mock.
 */
function normalizeBackendResults(data) {
    // Los nombres de caso viajan tal como los nombró el usuario. Antes había un
    // alias fijo CV→CVE para que casaran con los combos del mock; ahora los
    // combos vienen del motor y referencian el nombre real, así que renombrar
    // solo mentiría sobre el patrón del modelo.
    const frameForces = (data.frameForces || []).map((f) => {
        const { max, min } = buildMinMax(f.stations || []);
        return {
            ...f,
            max: f.max || max,
            min: f.min || min,
        };
    });

    return {
        type: data.type || "jhack_frame_force_results",
        version: data.version || "B-FORCES-01",
        source: "backend_real",
        units: data.units || DEFAULT_FRAME_FORCE_UNITS,
        components: FRAME_FORCE_COMPONENTS,
        cases: data.cases || [],
        // El visor lee `combinations`/`envelopes` (el motor los llama
        // `combos`/`envelopes`) para armar el selector agrupado.
        combinations: data.combos || [],
        envelopes: data.envelopes || [],
        frameForces,
        jointDisplacements: data.jointDisplacements || [],
        summary: data.summary || {},
    };
}

/**
 * Firma del modelo: hash FNV-1a de lo que se le manda al motor.
 *
 * Se hashea el PAYLOAD y no el modelo del CAD a propósito. El payload es una
 * función pura del modelo (no lleva fechas, ids aleatorios ni nada variable),
 * así que es idéntico mientras el modelo no cambie — y como es literalmente la
 * entrada del solver, cualquier cambio que afecte el resultado la cambia:
 * nudos, barras, secciones, cargas, apoyos, diafragmas, espectros. Una firma
 * armada a mano a partir del modelo se arriesga a olvidar un campo y devolver
 * resultados viejos en silencio, que es el peor modo de fallo posible acá.
 */
function computeModelSignature(body) {
    const text = JSON.stringify(body);
    let hash = 0x811c9dc5;

    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }

    return `${text.length.toString(36)}-${hash.toString(36)}`;
}

/**
 * Descarta los casos Response Spectrum que son el MISMO caso con otro nombre.
 *
 * Un .e2k real suele traer duplicados: MODELO (2)1.e2k define `SDX` y
 * `SDX ESCALADO` con la misma función de espectro y los mismos factores
 * (U1 9.81 · U2 2.943), e igual con SDY. Correrlos todos duplica el trabajo del
 * motor (la base modal se comparte, pero la CQC por estación no) y llena el
 * selector de combos con `1.25(CM+CV)±SDX` y `1.25(CM+CV)±SDX ESCALADO`, que
 * dan exactamente lo mismo.
 *
 * Dos casos son el mismo si coinciden espectro X, espectro Y, tipo de
 * combinación modal, amortiguamiento y unidad del Sa. De cada grupo se queda el
 * de nombre más corto —"SDX" antes que "SDX ESCALADO"—, que es el que el
 * usuario reconoce en la tabla de combos.
 *
 * Se hace SOLO en este camino, no en `_getSeismicRunCases`: ese lo comparte el
 * reporte sísmico, que sí lista los resultados caso por caso y perdería una
 * fila.
 */
function dedupeSeismicCases(cases) {
    const round = (spec) =>
        (spec || []).map((p) =>
            Array.isArray(p)
                ? [Number(p[0]).toFixed(6), Number(p[1]).toFixed(6)]
                : [Number(p?.T).toFixed(6), Number(p?.Sa).toFixed(6)],
        );

    const groups = new Map();

    (cases || []).forEach((c) => {
        const key = JSON.stringify([
            round(c.spectrumX),
            round(c.spectrumY),
            String(c.combination || c.modalCombination || "CQC").toUpperCase(),
            Number(c.damping ?? c.dampingRatio ?? 0.05).toFixed(4),
            Boolean(c.saInG),
            // La excentricidad accidental cambia el resultado: dos casos con el
            // mismo espectro pero distinta ecc NO son el mismo caso.
            Number(c.eccRatio ?? 0).toFixed(4),
        ]);

        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(c);
    });

    const kept = [];
    const merged = [];

    groups.forEach((group) => {
        if (group.length === 1) {
            kept.push(group[0]);
            return;
        }

        const sorted = [...group].sort((a, b) => {
            const la = String(a.id || a.name || "").length;
            const lb = String(b.id || b.name || "").length;
            return la !== lb
                ? la - lb
                : String(a.id || "").localeCompare(String(b.id || ""));
        });

        kept.push(sorted[0]);
        merged.push({
            kept: sorted[0].id ?? sorted[0].name,
            // ID **y** NOMBRE de cada descartado. Los COMBO del .e2k referencian
            // el caso por NOMBRE (`LOADCASE "SDX ESCALADO"`) mientras que el id
            // va normalizado ("SDX_ESCALADO"), asi que un alias solo por id NO
            // matchea y el termino sismico se cae del combo EN SILENCIO.
            //
            // Medido en `muros modelo 2.1.e2k`: los 8 combos sismicos salian
            // como pura gravedad 1.25(CM+CV) = 28.81 t en C20, cuando ETABS da
            // 35.93 t. Las columnas se disenaban solo para gravedad.
            descartados: sorted
                .slice(1)
                .flatMap((c) => [c.id, c.name])
                .filter(Boolean)
                .map(String),
        });
    });

    return { cases: kept, merged };
}

/**
 * Arma el payload del modelo, llama al motor y carga los resultados reales en
 * el visor. Devuelve true si hay resultados disponibles; false si hubo fallback.
 *
 * Si el modelo no cambió desde el último análisis, NO vuelve a llamar al motor:
 * reusa los resultados que ya están cargados. Abrir el panel para mirar otra
 * componente u otro caso no debe recalcular nada.
 *
 * @param {object} cadSystem
 * @param {object} [opts]
 * @param {number} [opts.numStations=11]
 * @param {boolean} [opts.showLoading=true]
 * @param {boolean} [opts.force=false]  Recalcular aunque la firma coincida.
 */
export async function loadRealFrameForceResults(cadSystem, opts = {}) {
    // 21 estaciones (cada 0.05L). La malla debe ser uniforme e igual en TODOS
    // los casos: los combos del frontend suman estación contra estación por
    // `relativeStation`.
    //
    // Subir la densidad NO cambia el cálculo: el motor resuelve el modelo una
    // sola vez y después evalúa P(s), V2(s), M3(s)… con las fórmulas cerradas
    // de la estática de barra (ver `_ff_stations_from_end_forces`). Más
    // estaciones son más muestras de la MISMA curva exacta, no un mallado más
    // fino del análisis.
    //
    // Lo que sí mejora:
    //  - La interpolación de "Recorrer valores". El error cerca de un pico
    //    escala con el espaciado, así que a la mitad de espaciado, mitad de
    //    error. Importa en los casos SÍSMICOS: como el espectro devuelve
    //    MAGNITUDES, el momento hace un pico en V donde cambia de signo y ahí
    //    interpolar recto sobreestima (con 11 se llegaba a ~20%).
    //  - El MÁXIMO reportado, que se busca sobre las estaciones: si el máximo
    //    real cae entre dos, con malla más fina se lo captura mejor. OJO, esto
    //    SÍ puede mover un poco el máximo que se informa — hacia el valor
    //    correcto, pero se mueve.
    //  - Lo anguloso del diagrama con carga de tramo (el momento es parabólico).
    //
    // Antes eran 11, y antes de eso 5 (con 5 el máximo se corría al cuarto de
    // luz). El costo es el tamaño del resultado, que va lineal con esto.
    const { numStations = 21, showLoading = true, force = false } = opts;

    if (!cadSystem) throw new Error("No existe cadSystem.");

    cadSystem._initSeismic?.();

    const cfg = cadSystem.seismicConfig || {};
    const nodes = cadSystem.nodes || [];
    const frames = (cadSystem.shapes || []).filter((f) => f?.node1 && f?.node2);

    if (!nodes.length || !frames.length) {
        throw new Error("El modelo no tiene nodos/elementos para calcular fuerzas.");
    }

    // Mallado de MUROS + particion de vigas, SOLO para los diagramas.
    //
    // Este modulo arma su propio payload, separado del que usa el pipeline
    // sismico (core.js), asi que encender el flag aca no toca masa, modos,
    // espectral ni reacciones. Ver `wallMeshSize` en payload.js.
    //
    // Medido en MINI2 (portico 6x4 con un muro, y dos columnas SIN muro en el
    // mismo modelo como control) contra ETABS, columna con muro:
    //   apagado (malla 1x1) ..... P 0.71   M3 0.32
    //   encendido, convergido ... P 1.04   M3 0.61
    // Las columnas de control se quedan en 0.98-1.04 con las dos.
    //
    // APAGADO por defecto: mejora mucho pero todavia NO es paridad con ETABS, y
    // en el modelo real hay que medirlo antes. Ver
    // project-column-gravity-moment-gap y project-wall-fe-change-plan.
    const MALLAR_MUROS_EN_DIAGRAMAS = false;

    const payload = cadSystem._buildSeismicPayload?.(
        MALLAR_MUROS_EN_DIAGRAMAS ? { ...cfg, meshBeamsAtIntersections: true } : cfg,
        nodes,
        frames,
    );
    if (!payload) throw new Error("No se pudo construir el payload del modelo.");

    const { cases: seismicCases, merged: seismicMerged } = dedupeSeismicCases(
        cadSystem._getSeismicRunCases?.() || [],
    );

    // Casos sísmicos que `_getSeismicRunCases` DESCARTÓ (su función de espectro
    // no existe o no tiene puntos). Hasta ahora se anotaban en
    // `_seismicCaseSkips` y solo los miraba el reporte sísmico: acá el caso
    // simplemente NO aparecía en el selector de diagramas y no había forma de
    // saber por qué.
    //
    // Pasa de verdad: un .e2k puede referenciar el espectro por ARCHIVO EXTERNO
    // (`FUNCTION "Func1" FUNCTYPE "SPECTRUM" FILE "…\Espectro.txt"`). Los
    // puntos no viajan en el .e2k, así que el caso queda sin espectro utilizable.
    const seismicSkips = cadSystem._seismicCaseSkips || [];
    if (seismicSkips.length) {
        console.warn("⚠️ Casos sísmicos OMITIDOS (sin espectro utilizable):", seismicSkips);
    }
    // Distinto de lo anterior: estos SÍ se corren, con una componente incompleta.
    const seismicWarns = cadSystem._seismicCaseWarnings || [];
    if (seismicWarns.length) {
        // console.warn("⚠️ Casos sísmicos que se corren CON SALVEDADES:", seismicWarns);
    }

    if (seismicMerged.length) {
        console.log("♻️ Casos sísmicos duplicados (mismo espectro y factores):", seismicMerged);
    }

    // Combinaciones importadas del .e2k. Si hay, se mandan al motor y REEMPLAZAN
    // a las que él genera por defecto (E.060) — el usuario quiere las suyas.
    // Ver _ff_default_design_combos en solver.py: solo genera las suyas cuando
    // `combos` no viene en el payload.
    //
    // El remapeo NO es opcional: `dedupeSeismicCases` fusiona casos con el mismo
    // espectro quedándose con el nombre más corto ("SDX ESCALADO" → "SDX"), y un
    // combo que referencie el descartado saldría en CERO sin avisar.
    // Las combinaciones del usuario (Define ▸ Combinaciones de carga) se SUMAN: a las del .e2k si el
    // modelo las trae, o a las de la E.060 que genera el motor (`combosAdicionales`). Todas pasan por
    // `comboParaMotor` (id + terms); antes las del modal llegaban sin términos y se perdían.
    const espectroNombres = new Set((cadSystem.responseSpectrumCases?.items || []).flatMap((c) => [c.id, c.name]).filter(Boolean));
    const todasLasCombos = (cadSystem.loadCombinations?.items || []).map((c) => ({...comboParaMotor(c, espectroNombres), ...(esComboDelUsuario(c) ? {origen: "usuario"} : {})}));
    const importedCombos = remapCombosToKeptCases(todasLasCombos.filter((c) => c.origen !== "usuario"), seismicMerged);
    // Términos con un caso que NO existe en el modelo (p. ej. "DEAD Static Load" de las combinaciones de
    // ejemplo que el modal guardaba antes) no se mandan: el motor no los resolvería.
    const normCaso = (v) => String(v || "").trim().replace(/[\s_]+/g, "").toUpperCase();
    const casosDelModelo = new Set([
        ...(cadSystem.staticLoadCases?.items || []), ...(cadSystem.loadCases?.cases || []), ...(cadSystem.responseSpectrumCases?.items || []),
    ].flatMap((c) => [c?.id, c?.name]).filter(Boolean).map(normCaso));
    const sinCaso = [];
    todasLasCombos.filter((c) => c.origen === "usuario").forEach((c) => {
        const validos = c.terms.filter((t) => !casosDelModelo.size || casosDelModelo.has(normCaso(t.case)));
        c.terms.filter((t) => !validos.includes(t)).forEach((t) => sinCaso.push(`${c.name} → ${t.case}`));
        c.terms = validos;
    });
    if (sinCaso.length) console.warn(`⚠️ Términos de combinaciones con casos que no existen en el modelo (no se usan):`, sinCaso);
    const combosDelUsuario = remapCombosToKeptCases(todasLasCombos.filter((c) => c.origen === "usuario" && c.terms.length), seismicMerged)
        // Las del usuario son de diseño (como en ETABS al marcarlas "Strength" para concreto).
        .map((c) => ({...c, design: c.design || "Concrete", comboType: c.comboType || "Strength"}));

    if (importedCombos.length) {
        console.log(`🧮 Usando ${importedCombos.length} combinaciones importadas del .e2k.`);
    }
    if (combosDelUsuario.length) {
        console.log(`🧮 ${combosDelUsuario.length} combinación(es) del usuario: ${combosDelUsuario.map((c) => c.name).join(", ")}.`);
    }

    // COMBOS QUE USAN UN CASO DESMARCADO.
    //
    // El aviso más útil de todos, y el que faltaba: un caso desmarcado en
    // Define ▸ Response Spectra es una decisión legítima, pero deja a TODOS los
    // combos que lo referencian sin sismo — con números de pura gravedad y
    // aspecto perfectamente normal. Pasó: el diseño de columnas gobernaba con
    // 1.4CM+1.7CV donde ETABS gobierna con 1.25(CM+CV)-SDY.
    //
    // Se cruza acá porque es el único lugar donde están las dos listas: los
    // casos definidos (con su `enabled`) y los combos que los usan.
    {
        const norm = (v) => String(v || "").trim().replace(/[\s_]+/g, "").toUpperCase();
        const enviados = new Set(seismicCases.flatMap((c) => [norm(c.id), norm(c.name)]));
        const apagados = new Map();
        (cadSystem.responseSpectrumCases?.items || []).forEach((c) => {
            if (c?.enabled === false) {
                [norm(c.id), norm(c.name)].filter(Boolean)
                    .forEach((k) => apagados.set(k, c.name || c.id));
            }
        });
        const afectados = [];
        [...importedCombos, ...combosDelUsuario].forEach((combo) => {
            (combo.terms || []).forEach((t) => {
                const k = norm(t.case);
                if (!enviados.has(k) && apagados.has(k)) {
                    afectados.push(`${combo.name || combo.id} → ${apagados.get(k)}`);
                }
            });
        });
        if (afectados.length) {
            console.warn(
                `⚠️ ${afectados.length} combo(s) usan un caso DESMARCADO en ` +
                `Define ▸ Response Spectra: van a salir SIN SISMO.`, afectados,
            );
        }
    }

    // Casos sísmicos que se le MANDAN al motor. Sin esto no se puede saber si un
    // término de combo quedó sin resolver porque el nombre no cruzó o porque el
    // caso nunca salió de acá — y son dos problemas distintos.
    console.log(
        `🌊 Casos sísmicos enviados al motor: ${seismicCases.length}`,
        seismicCases.map((c) => ({ id: c.id, name: c.name, dir: c.direction,
                                   ptsX: c.spectrumX?.length || 0,
                                   ptsY: c.spectrumY?.length || 0 })),
    );

    const body = {
        ...payload,
        seismicCases,
        numStations,
        // Con .e2k: sus combos más los del usuario. Sin .e2k: el motor genera los de la E.060 y les
        // agrega los del usuario (combosAdicionales).
        ...(importedCombos.length ? { combos: [...importedCombos, ...combosDelUsuario] } : {}),
        ...(!importedCombos.length && combosDelUsuario.length ? { combosAdicionales: combosDelUsuario } : {}),
    };
    const signature = computeModelSignature(body);

    const cached = cadSystem.frameForceResults;
    if (
        !force &&
        cached?.source === "backend_real" &&
        cached?.frameForces?.length &&
        cached.modelSignature === signature
    ) {
        console.log("♻️ Fuerzas internas: el modelo no cambió, se reusa el último análisis.");
        return true;
    }

    // El mismo modelo ya se está calculando (otra herramienta lo pidió hace un momento): se espera ese
    // resultado en vez de lanzar un segundo cálculo que compite por la CPU del servidor.
    const enCurso = cadSystem._frameForcesEnCurso;
    if (enCurso?.signature === signature) return enCurso.promesa;

    const promesa = calcularFuerzasEnMotor(cadSystem, { body, signature, showLoading, seismicMerged, seismicSkips });
    cadSystem._frameForcesEnCurso = { signature, promesa };
    try {
        return await promesa;
    } finally {
        if (cadSystem._frameForcesEnCurso?.promesa === promesa) cadSystem._frameForcesEnCurso = null;
    }
}

async function calcularFuerzasEnMotor(cadSystem, { body, signature, showLoading, seismicMerged, seismicSkips }) {

    if (showLoading) {
        Swal.fire({
            title: "Calculando fuerzas internas...",
            html: "<div style='color:#94a3b8'>Motor: gravedad + sísmico (P, V2, V3, T, M2, M3)</div>",
            allowOutsideClick: false,
            background: "#1a2035",
            color: "#e2e8f0",
            didOpen: () => Swal.showLoading(),
        });
    }

    try {
        // El servidor responde enseguida con un número de trabajo y aquí se pregunta hasta que esté
        // (la ventana de carga muestra los segundos). Una página de error del hosting o una sesión
        // vencida llegan como un mensaje claro, no como el HTML de la página.
        const { ok: respondioBien, status, body: data } = await pedirConEspera(FRAME_FORCES_API_URL, {
            method: "POST",
            headers: csrfHeaders({ "Content-Type": "application/json", Accept: "application/json" }),
            body: JSON.stringify(body),
        }, { urlTrabajo: TRABAJO_API_URL });

        if (!respondioBien || !data || data.success === false) {
            throw new Error(data?.error || data?.message || `El motor no devolvió resultados válidos (HTTP ${status}).`);
        }

        // TÉRMINOS DE COMBO QUE NO CRUZARON CON NINGÚN CASO.
        //
        // Esto fallaba EN SILENCIO y costó caro: el .e2k referencia el caso por
        // NOMBRE (`LOADCASE "SDY ESCALADO"`) y el caso viaja con el id
        // normalizado ("SDY_ESCALADO"), así que el término sísmico no cruzaba y
        // aportaba CERO — pero el combo se armaba igual con la gravedad, y en la
        // tabla de diseño el combo sísmico aparecía con números de pura
        // gravedad. El cruce ahora es tolerante (ver _ff_norm_caso en
        // solver.py); esto avisa de lo que aun así quede sin resolver.
        if (data.unresolvedComboCases?.length) {
            // NO todo lo que sale acá es un error: un caso puede no existir
            // porque el modelo no tiene ninguna carga en ese patrón (CVT sin
            // cargas de techo, por ejemplo) y ahí el aporte cero es correcto.
            // Por eso se listan al lado los casos que SÍ existen: sin eso no se
            // puede distinguir "falta" de "no aplica".
            console.warn(
                "⚠️ Términos de combo sin caso (aporte CERO):", data.unresolvedComboCases,
                "· casos que SÍ existen:", data.availableCaseIds,
            );
        }

        // Volver a unir los sub-tramos del mallado en su barra original: el
        // visor y las tablas se manejan con el id de la barra del CAD, no con
        // los ids sintéticos que se le mandaron al motor. Va ANTES de normalizar
        // porque el máx/mín tiene que salir de las estaciones ya unidas.
        const frameMesh = cadSystem._frameMeshMap;
        if (frameMesh?.size) {
            data.frameForces = mergeMeshedFrameForces(data.frameForces || [], frameMesh);
        }

        const normalized = normalizeBackendResults(data);
        // Queda guardada con los resultados (y viaja en el JSON del modelo), así
        // que al reabrir un archivo tampoco se recalcula si nada cambió.
        normalized.modelSignature = signature;

        const ok = setFrameForceResultsFromBackend(cadSystem, normalized);

        if (!ok) throw new Error("Los resultados no cumplieron el contrato del visor.");

        if (showLoading) Swal.close();

        const dedup = seismicMerged.length
            ? ` (${seismicMerged.reduce((n, m) => n + m.descartados.length, 0)} caso/s sísmico/s duplicado/s omitido/s)`
            : "";

        cadSystem.showMessage?.(
            `Fuerzas reales cargadas: ${normalized.cases?.length || 0} casos, ` +
                `${normalized.frameForces?.length || 0} registros${dedup}.`,
            "success"
        );

        // Avisar EN PANTALLA, no solo en consola: un caso sísmico que falta se
        // nota tarde y se confunde con un bug del visor.
        if (seismicSkips.length) {
            cadSystem.showMessage?.(
                `⚠️ ${seismicSkips.length} caso/s sísmico/s no se calcularon y NO están en el ` +
                    `selector: ${seismicSkips.join("; ")}.`,
                "warning"
            );
        }

        return true;
    } catch (error) {
        if (showLoading) Swal.close();
        console.warn("⚠️ No se pudieron cargar fuerzas reales del motor:", error);

        const offline =
            String(error?.message || "").includes("Failed to fetch") ||
            String(error?.message || "").includes("ERR_CONNECTION");

        // Lo que queda en pantalla son diagramas de ejemplo (frameForceDisplayPanel), no del modelo:
        // el ingeniero tiene que saberlo para no leer esos valores.
        cadSystem.showMessage?.(
            (offline
                ? "Motor de cálculo no disponible."
                : `No se calcularon las fuerzas internas: ${error.message}`) +
                " Los diagramas que se muestren son de EJEMPLO, no de tu modelo; vuelve a intentar.",
            "warning"
        );

        return false;
    }
}

// Helper de consola, en línea con el `jhackSetBackendFrameForceResults` del compañero.
if (typeof window !== "undefined") {
    window.jhackLoadRealFrameForces = function (opts) {
        const cad = window.cadSystem;
        if (!cad) {
            console.warn("No existe window.cadSystem.");
            return Promise.resolve(false);
        }
        return loadRealFrameForceResults(cad, opts);
    };
}
