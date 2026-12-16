// Criterios de la Norma E.060 (2009) para el diseño de vigas sismorresistentes, compartidos por
// la hoja «Vigas general» y el diseño de vigas del programa de análisis estructural.
//
// Cada criterio lleva su artículo, verificado contra el texto de la norma
// (storage/app/private/normas/e060-2009). Las fórmulas de la norma están en MPa; aquí van en
// kgf/cm² con la conversión usual (√f'c MPa = 0,313 √f'c kgf/cm²):
//   0,22 √f'c bw d / fy  → 0,7 √f'c bw d / fy                (10.5.2)
//   fr = 0,62 √f'c       → 2,0 √f'c                           (9.6.2.3)
//   Vc = 0,17 √f'c bw d  → 0,53 √f'c bw d                     (11.3.1.1)
//   Vs ≤ 0,66 √f'c bw d  → 2,1 √f'c bw d                      (11.5.7.9)
//   Vs > 0,33 √f'c bw d  → 1,1 √f'c bw d (separación a la mitad, 11.5.5.3)
//   Av mín = 0,062 √f'c bw s / fyt ≥ 0,35 bw s / fyt → 0,2 √f'c y 3,5   (11.5.6.2)
//
// Unidades: cm, cm², kgf/cm², tonf, tonf·m.

export const PHI_FLEXION = 0.9; // 9.3.2.1
export const PHI_CORTANTE = 0.85; // 9.3.2.3
export const RECUBRIMIENTO_VIGAS = 4; // 7.7.1 (c): vigas, armadura principal y estribos, 40 mm
export const SEPARACION_ENTRE_CAPAS = 2.5; // 7.6.2: distancia libre entre capas ≥ 25 mm
export const ES_ACERO = 2000000; // 8.5.5 (200 000 MPa ≈ 2×10⁶ kgf/cm²)
export const PRIMER_ESTRIBO = 5; // a 5 cm de la cara (cumple 21.5.3.2 ≤ 50 mm y 21.4.4.4 ≤ 100 mm)
export const ESTRIBO_CONFINAMIENTO_PREFERIDO = 10; // criterio del despacho: 10 cm si cumple

// Diámetros nominales (cm) y áreas (cm²) de las barras de la hoja.
export const BARRAS = {
    "6mm": { db: 0.6, area: 0.283 },
    "8mm": { db: 0.8, area: 0.503 },
    '3/8"': { db: 0.953, area: 0.713 },
    "12mm": { db: 1.2, area: 1.131 },
    '1/2"': { db: 1.27, area: 1.267 },
    '5/8"': { db: 1.588, area: 1.979 },
    '3/4"': { db: 1.905, area: 2.85 },
    '1"': { db: 2.54, area: 5.067 },
    '1 3/8"': { db: 3.581, area: 10.06 },
};

export const SISTEMAS = {
    porticos: {
        id: "porticos",
        nombre: "Pórticos o dual tipo II",
        capitulo: "E.060 21.5",
        razonMomentoPositivo: 1 / 2,
        artRazon: "21.5.2.2",
        factorMpr: 1.25,
        artCapacidad: "21.5.4.1 (Mpr = 1,25 Mn)",
        alternativaB: false,
        artConfinamiento: "21.5.3.2",
        cuantiaMaxima: 0.025,
        artCuantia: "21.5.2.1",
        // 21.5.3.2: d/4, 8 db de la barra longitudinal menor, 24 de del estribo, 300 mm.
        limitesConfinamiento: ({ d, dbLongMin, dbEstribo }) => [
            { valor: d / 4, texto: "d/4" },
            { valor: 8 * dbLongMin, texto: "8 db" },
            { valor: 24 * dbEstribo, texto: "24 de" },
            { valor: 30, texto: "300 mm" },
        ],
    },
    muros: {
        id: "muros",
        nombre: "Muros estructurales o dual tipo I",
        capitulo: "E.060 21.4",
        razonMomentoPositivo: 1 / 3,
        artRazon: "21.4.4.3",
        factorMpr: 1,
        artCapacidad: "21.4.3 (a) con Mn, o (b) sismo × 2,5: el menor",
        alternativaB: true,
        artConfinamiento: "21.4.4.4",
        cuantiaMaxima: null,
        artCuantia: null,
        // 21.4.4.4: d/4 (no es necesario menor de 150 mm), 10 db, 24 de, 300 mm.
        limitesConfinamiento: ({ d, dbLongMin, dbEstribo }) => [
            { valor: Math.max(d / 4, 15), texto: "d/4 (≥ 150 mm)" },
            { valor: 10 * dbLongMin, texto: "10 db" },
            { valor: 24 * dbEstribo, texto: "24 de" },
            { valor: 30, texto: "300 mm" },
        ],
    },
};

export const SISTEMA_POR_DEFECTO = "porticos";

export const sistemaDe = (id) => SISTEMAS[id] || SISTEMAS[SISTEMA_POR_DEFECTO];

/** Diámetro (cm) de una barra por su nombre ('5/8"', '8mm'…); null si no se reconoce. */
export function diametroBarra(nombre) {
    const limpio = String(nombre ?? "").replace(/Ø|ø|cm²/g, "").trim();
    return BARRAS[limpio]?.db ?? null;
}

/**
 * Diámetros (cm) que aparecen en el rótulo de una combinación de acero: 'Ø 5/8" cm²',
 * '2Ø5/8"+1Ø1/2"', '8mm cm²'. Devuelve [] si no reconoce ninguno.
 */
export function diametrosEnTexto(texto) {
    let t = String(texto ?? "");
    const encontrados = [];
    // Primero la de 1 3/8" (contiene '3/8"'), y se quita del texto antes de buscar las demás.
    if (t.includes('1 3/8"')) {
        encontrados.push(BARRAS['1 3/8"'].db);
        t = t.split('1 3/8"').join(" ");
    }
    for (const [nombre, { db }] of Object.entries(BARRAS)) {
        if (nombre === '1 3/8"') continue;
        const patron = nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // '1"' no debe salir de '1/2"' ni de '11"': exige que antes no haya cifra ni barra.
        if (new RegExp(`(^|[^0-9/])${patron}`).test(t)) encontrados.push(db);
    }
    return encontrados;
}

// ── Peralte efectivo ─────────────────────────────────────────────────────────

/**
 * d = h − recubrimiento − Ø estribo − Ø barra / 2, y con varias capas iguales el centroide baja
 * (Ø barra + 25 mm libres) por cada capa adicional, a la mitad (centroide de n capas).
 */
export function peralteEfectivo({ h, recubrimiento = RECUBRIMIENTO_VIGAS, dbEstribo = BARRAS['3/8"'].db, dbLong = BARRAS['5/8"'].db, capas = 1 }) {
    const n = Math.max(1, Math.round(Number(capas) || 1));
    const d = Number(h) - Number(recubrimiento) - Number(dbEstribo) - Number(dbLong) / 2 - ((n - 1) * (Number(dbLong) + SEPARACION_ENTRE_CAPAS)) / 2;
    return Math.max(0, d);
}

// ── Flexión ──────────────────────────────────────────────────────────────────

export const beta1 = (fc) => (fc <= 280 ? 0.85 : Math.max(0.65, 0.85 - (0.05 * (fc - 280)) / 70)); // 10.2.7.3

/** ΦMn (tonf·m) de una sección rectangular simplemente reforzada. */
export function momentoResistente({ As, b, d, fc, fy }) {
    if (!(As > 0 && b > 0 && d > 0 && fc > 0 && fy > 0)) return 0;
    const a = (As * fy) / (0.85 * fc * b);
    return (PHI_FLEXION * As * fy * (d - a / 2)) / 100000;
}

/**
 * Acero requerido para Mu (tonf·m) con ΦMn = Mu. suficiente = false si la sección, simplemente
 * reforzada, no alcanza (la cuadrática no tiene solución).
 */
export function aceroRequerido({ Mu, b, d, fc, fy }) {
    const MuKgcm = Math.abs(Number(Mu) || 0) * 100000;
    if (!(b > 0 && d > 0 && fc > 0 && fy > 0)) return { As: 0, a: 0, suficiente: false };
    if (MuKgcm === 0) return { As: 0, a: 0, suficiente: true };
    const disc = d * d - (2 * MuKgcm) / (PHI_FLEXION * 0.85 * fc * b);
    if (disc < 0) return { As: (0.85 * fc * b * d) / fy, a: d, suficiente: false };
    const a = d - Math.sqrt(disc);
    return { As: (0.85 * fc * b * a) / fy, a, suficiente: true };
}

/**
 * Acero mínimo E.060 10.5: el mayor de 10.5.2 (0,7 √f'c bw d / fy) y el que da ΦMn = 1,2 Mcr
 * (10.5.1, con fr = 2 √f'c de 9.6.2.3 y la sección bruta). En vigas sismorresistentes no se
 * aplica la excepción de 10.5.3 (21.4.4.1 y 21.5.2.1).
 */
export function aceroMinimo({ b, h, d, fc, fy }) {
    const As1052 = ((0.7 * Math.sqrt(fc)) / fy) * b * d;
    const Mcr = (2 * Math.sqrt(fc) * b * h * h) / 6 / 100000; // tonf·m
    const As1051 = aceroRequerido({ Mu: 1.2 * Mcr, b, d, fc, fy }).As;
    return As1051 > As1052
        ? { As: As1051, gobierna: "E.060 10.5.1 (ΦMn ≥ 1,2 Mcr)", As1051, As1052 }
        : { As: As1052, gobierna: "E.060 10.5.2", As1051, As1052 };
}

/** Acero balanceado (10.3.2) y máximo: 0,75 Asb (10.3.4) y, en pórticos y dual II, ρ ≤ 0,025 (21.5.2.1). */
export function aceroMaximo({ b, d, fc, fy, sistema }) {
    const ey = fy / ES_ACERO;
    const Asb = ((0.85 * beta1(fc) * fc) / fy) * (0.003 / (0.003 + ey)) * b * d;
    const porBalance = 0.75 * Asb;
    const s = sistemaDe(sistema);
    const porCuantia = s.cuantiaMaxima ? s.cuantiaMaxima * b * d : Infinity;
    return porCuantia < porBalance
        ? { As: porCuantia, Asb, gobierna: `E.060 ${s.artCuantia} (ρ ≤ ${s.cuantiaMaxima})` }
        : { As: porBalance, Asb, gobierna: "E.060 10.3.4 (0,75 Asb)" };
}

// ── Momento de diseño a partir de la tabla de fuerzas ────────────────────────

const POS = ["a", "b", "c"];
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const celda = (bloque, grupo, concepto, tramoKey, pos) => num(bloque?.[grupo]?.[concepto]?.[tramoKey]?.[POS[pos]]);

/** ¿El bloque trae valores con signo (algún M3 negativo en sus envolventes)? */
function bloqueConSigno(bloque) {
    for (const grupo of ["ENV min", "ENV max"]) {
        for (const tramo of Object.values(bloque?.[grupo]?.M3 || {})) {
            if (POS.some((p) => num(tramo?.[p]) < 0)) return true;
        }
    }
    return false;
}

function bloqueTieneEnvolvente(bloque) {
    for (const grupo of ["ENV min", "ENV max"]) {
        for (const tramo of Object.values(bloque?.[grupo]?.M3 || {})) {
            if (POS.some((p) => num(tramo?.[p]) !== 0)) return true;
        }
    }
    return false;
}

/**
 * Momento último (tonf·m, magnitud) de una estación, desde la ENVOLVENTE del bloque — nunca desde
 * CM o CV sueltas, que son cargas de servicio sin mayorar.
 *
 * Acepta las dos formas en que se llena la tabla:
 *  - valores con signo (como los da ETABS o el análisis estructural): el negativo toma la parte
 *    negativa de ENV min/ENV max y el positivo la parte positiva;
 *  - valores absolutos (cada bloque con sus magnitudes; ceros donde no hay momento de ese signo):
 *    se toma la mayor magnitud de ENV min y ENV max del bloque.
 * Sin envolvente en todo el bloque se usa 1,4 CM + 1,7 CV (E.060 9.2.1) y se avisa.
 */
export function momentoUltimo(fuerzas, tipo, tramoKey, pos) {
    const bloque = fuerzas?.[tipo] || {};
    if (bloqueTieneEnvolvente(bloque)) {
        const vMin = celda(bloque, "ENV min", "M3", tramoKey, pos);
        const vMax = celda(bloque, "ENV max", "M3", tramoKey, pos);
        if (bloqueConSigno(bloque)) {
            const Mu = tipo === "negativo" ? Math.max(0, -vMin, -vMax) : Math.max(0, vMax, vMin);
            return { Mu, origen: tipo === "negativo" ? "ENV min" : "ENV max" };
        }
        const Mu = Math.max(Math.abs(vMin), Math.abs(vMax));
        return { Mu, origen: Math.abs(vMin) >= Math.abs(vMax) ? "ENV min" : "ENV max" };
    }
    const cm = Math.abs(celda(bloque, "CM", "M3", tramoKey, pos));
    const cv = Math.abs(celda(bloque, "CV", "M3", tramoKey, pos));
    if (cm || cv) return { Mu: 1.4 * cm + 1.7 * cv, origen: "1,4CM+1,7CV (sin envolvente)", sinEnvolvente: true };
    return { Mu: 0, origen: "Sin datos" };
}

/** Cortante (tonf, magnitud) de un grupo en una estación: el mayor de los dos bloques. */
export function cortanteDeGrupo(fuerzas, grupo, tramoKey, pos) {
    return Math.max(
        Math.abs(celda(fuerzas?.negativo, grupo, "V3", tramoKey, pos)),
        Math.abs(celda(fuerzas?.positivo, grupo, "V3", tramoKey, pos)),
    );
}

/** Cortante último de análisis (tonf): el mayor de las envolventes de ambos bloques. */
export function cortanteUltimo(fuerzas, tramoKey, pos) {
    return Math.max(cortanteDeGrupo(fuerzas, "ENV max", tramoKey, pos), cortanteDeGrupo(fuerzas, "ENV min", tramoKey, pos));
}

/**
 * Momento en la cara del apoyo (E.060 8.7.4, vigas monolíticas con sus apoyos):
 * M cara = M eje − V · (ancho del apoyo / 2), nunca negativo. Sin ancho, el del eje.
 */
export function momentoEnCara({ M, V, anchoApoyo }) {
    const c = Number(anchoApoyo) || 0;
    if (c <= 0) return Math.abs(M);
    return Math.max(0, Math.abs(M) - (Math.abs(V) * c) / 2 / 100);
}

/**
 * Momentos de diseño de un tramo [inicio, medio, final] para los dos bloques, con los mínimos
 * sísmicos aplicados a la demanda:
 *  - en las caras de los nudos, M+ ≥ razón · M− (1/2 en pórticos 21.5.2.2, 1/3 en muros 21.4.4.3);
 *  - en cualquier sección, M+ y M− ≥ 1/4 del mayor M− en las caras (mismos artículos).
 */
export function momentosDeDisenoTramo({ neg, pos, sistema }) {
    const s = sistemaDe(sistema);
    const maxCara = Math.max(neg[0], neg[2]);
    const cuarto = maxCara / 4;
    const negD = neg.map((m) => Math.max(m, cuarto));
    const posD = pos.map((m, i) => {
        let v = Math.max(m, cuarto);
        if (i !== 1) v = Math.max(v, s.razonMomentoPositivo * neg[i]);
        return v;
    });
    const razon = s.razonMomentoPositivo === 0.5 ? "1/2" : "1/3";
    const motivoNeg = negD.map((d, i) => (d > neg[i] + 1e-9 ? `1/4 M− cara (E.060 ${s.artRazon})` : null));
    const motivoPos = posD.map((d, i) => {
        if (d <= pos[i] + 1e-9) return null;
        const porRazon = i !== 1 ? s.razonMomentoPositivo * neg[i] : 0;
        return porRazon >= cuarto && Math.abs(d - porRazon) < 1e-9 ? `${razon} M− (E.060 ${s.artRazon})` : `1/4 M− cara (E.060 ${s.artRazon})`;
    });
    return { neg: negD, pos: posD, motivoNeg, motivoPos };
}

// ── Cortante y estribos ──────────────────────────────────────────────────────

const abajo = (v, paso) => Math.floor(v / paso + 1e-9) * paso;

/**
 * Diseño de estribos para un cortante último Vu (tonf).
 * Zona de confinamiento 2h (21.4.4.4 / 21.5.3.1), primer estribo a 5 cm, separación en ella la
 * menor de 10 cm (criterio del despacho), los límites del sistema y la requerida por cortante;
 * fuera de ella, la requerida por cortante sin superar d/2 (11.5.5.1, 21.4.4.5, 21.5.3.4) ni
 * la que da Av mín (11.5.6.2) cuando Vu > 0,5 ΦVc (11.5.6.1). Separaciones redondeadas hacia abajo
 * a 2,5 cm; número de estribos redondeado hacia arriba para cubrir toda la zona.
 */
export function disenoEstribos({ Vu, b, d, h, fc, fy, dbEstribo = BARRAS['3/8"'].db, areaEstribo = BARRAS['3/8"'].area, ramas = 2, dbLongMin = BARRAS['5/8"'].db, sistema }) {
    const s = sistemaDe(sistema);
    const raiz = Math.sqrt(fc);
    const Vc = (0.53 * raiz * b * d) / 1000;
    const phiVc = PHI_CORTANTE * Vc;
    const Vs = Math.max(0, Math.abs(Vu) / PHI_CORTANTE - Vc);
    const VsMax = (2.1 * raiz * b * d) / 1000;
    const insuficiente = Vs > VsMax;
    const Av = ramas * areaEstribo;
    const sReq = Vs > 0 ? (Av * fy * d) / (Vs * 1000) : Infinity;
    const mitad = Vs > (1.1 * raiz * b * d) / 1000;
    const sMaxResto = mitad ? Math.min(d / 4, 30) : Math.min(d / 2, 60);
    const requiereAvMin = Math.abs(Vu) > 0.5 * phiVc;
    const sAvMin = requiereAvMin ? Math.min((Av * fy) / (0.2 * raiz * b), (Av * fy) / (3.5 * b)) : Infinity;

    const limites = s.limitesConfinamiento({ d, dbLongMin, dbEstribo });
    const candidatos = [{ valor: ESTRIBO_CONFINAMIENTO_PREFERIDO, texto: "criterio 10 cm" }, ...limites, { valor: sReq, texto: "cortante" }];
    const gobiernaConf = candidatos.reduce((m, c) => (c.valor < m.valor ? c : m));
    const sConf = Math.max(2.5, abajo(gobiernaConf.valor, 2.5));
    const Lconf = 2 * h;
    const nConf = Math.max(0, Math.ceil((Lconf - PRIMER_ESTRIBO) / sConf - 1e-9));
    const sResto = Math.max(2.5, abajo(Math.min(sReq, sMaxResto, sAvMin), 2.5));
    const texto = `1@${PRIMER_ESTRIBO}, ${nConf}@${fmt(sConf)}, resto@${fmt(sResto)} cm`;
    return {
        Vc, phiVc, Vs, VsMax, insuficiente, sReq, sMaxResto, sAvMin, requiereAvMin,
        Lconf, sConf, gobiernaConf: gobiernaConf.texto, nConf, sResto, primero: PRIMER_ESTRIBO, texto,
        cubre: PRIMER_ESTRIBO + nConf * sConf,
    };
}

const fmt = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));

/**
 * Cortante de diseño por capacidad de una viga (tonf).
 *  - Pórticos y dual II (21.5.4.1): Mpr = 1,25 Mn en los extremos de la luz libre, en los dos
 *    sentidos de desplazamiento, más el cortante isostático de gravedad amplificada.
 *  - Muros y dual I (21.4.3): el menor de (a) Mn en los extremos + isostático y (b) el cortante de
 *    las combinaciones de 9.2.3 con el sismo amplificado por 2,5.
 * En ambos casos nunca menor que el cortante último del análisis.
 * Mn de cada cara: el del acero REAL elegido (negativo arriba, positivo abajo) en esa cara.
 */
export function cortantePorCapacidad({ MnNegI, MnNegJ, MnPosI, MnPosJ, ln, Vg, Vsismo = 0, VuAnalisis = 0, sistema }) {
    const s = sistemaDe(sistema);
    const f = s.factorMpr;
    const L = Number(ln) > 0 ? Number(ln) : null;
    const sentido1 = f * (MnNegI + MnPosJ);
    const sentido2 = f * (MnPosI + MnNegJ);
    const Va = L ? Math.max(sentido1, sentido2) / L + Vg : null;
    const Vb = s.alternativaB && Vsismo > 0 ? Vg + 2.5 * Vsismo : null;
    let Vcap = Va;
    let gobierna = s.alternativaB ? "21.4.3 (a)" : "21.5.4.1";
    if (Va !== null && Vb !== null && Vb < Va) {
        Vcap = Vb;
        gobierna = "21.4.3 (b)";
    }
    const Vu = Math.max(Number(VuAnalisis) || 0, Vcap ?? 0);
    if ((Vcap ?? 0) < (Number(VuAnalisis) || 0)) gobierna = "cortante del análisis";
    return { Va, Vb, Vcap, Vu, gobierna, factorMpr: f };
}
