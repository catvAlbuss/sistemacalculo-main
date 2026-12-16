import {
    momentoUltimo, momentoEnCara, momentosDeDisenoTramo, peralteEfectivo, aceroRequerido, aceroMinimo,
    aceroMaximo, sistemaDe, SISTEMA_POR_DEFECTO, RECUBRIMIENTO_VIGAS, BARRAS,
} from "./criteriosE060.js";

// Diseño a flexión (secciones negativa y positiva) según E.060; los criterios y sus artículos están
// en criteriosE060.js.
//
// El momento de diseño sale de la ENVOLVENTE (ENV min / ENV max) de cada bloque, nunca de CM o CV
// sueltas. Antes se tomaba el M3 del primer grupo de la tabla, que era CM sin mayorar: una viga
// con Mu = 16 tonf·m se diseñaba para 4.8 tonf·m (observación de un especialista, 16/12/2026).
export class FlexionCalculator {
    constructor(data) {
        this.parametros = data.parametros;
        this.datos = data.datos;
    }

    calculate() {
        const { fc, fy, numTramos } = this.parametros;
        const fcNum = Number(fc);
        const fyNum = Number(fy);
        const sistema = this.parametros.sistema || SISTEMA_POR_DEFECTO;
        const recubrimiento = Number(this.parametros.recubrimiento) || RECUBRIMIENTO_VIGAS;
        const dbEstribo = Number(this.parametros.dbEstribo) || BARRAS['3/8"'].db;
        const dbLong = Number(this.parametros.dbLong) || BARRAS['5/8"'].db;

        const baseData = this.datos?.base || this.parametros.base;
        const alturaData = this.datos?.altura || this.parametros.altura;
        const capasNegativo = this.datos?.capas?.negativo || {};
        const capasPositivo = this.datos?.capas?.positivo || {};
        const fuerzas = this.datos?.fuerzas || {};
        const apoyos = this.datos?.apoyos || {};

        const columnGroups = [];
        for (let i = 1; i <= numTramos; i++) {
            columnGroups.push({ title: `TRAMO ${i}`, columns: ["START", "MIDDLE", "END"] });
        }

        const getValue = (source, tramoIdx, positionIdx) => {
            let val = source;
            const tramoKey = `tramo${tramoIdx}`;
            if (source && typeof source === "object" && tramoKey in source) val = source[tramoKey];
            if (val && typeof val === "object" && !Array.isArray(val)) return Number([val.a, val.b, val.c][positionIdx]) || 0;
            if (Array.isArray(val)) return Number(val[positionIdx]) || 0;
            return Number(val) || 0;
        };
        // La CAPAS y el ancho de apoyo se ingresan una vez por tramo (columna de inicio).
        const capasDe = (source, i) => Math.max(1, Math.round(getValue(source, i, 0) || 1));
        const anchoApoyo = (i, pos) => (pos === 1 ? 0 : Math.max(0, getValue(apoyos, i, pos)));
        // Cortante que acompaña al momento (mismo renglón de la envolvente) para llevarlo a la cara.
        const cortanteDeRenglon = (tipo, origen, i, pos) => {
            if (origen !== "ENV min" && origen !== "ENV max") return 0;
            return Math.abs(getValue(fuerzas?.[tipo]?.[origen]?.V3, i, pos));
        };

        const vacio = () => ({
            d: [], a: [], As: [], As_min: [], As_bal: [], As_max: [], As_usar: [], Mu: [],
            Mu_eje: [], Mu_cara: [], Mu_derived: [], Mu_final: [], origen: [], motivo: [], apoyo: [],
            estado: [], rho: [], Md: [], meta: [], As_min_gobierna: [], As_max_gobierna: [],
        });
        const resultsNegativo = vacio();
        const resultsPositivo = vacio();
        let sinEnvolvente = false;

        for (let i = 1; i <= numTramos; i++) {
            const tramoKey = `tramo${i}`;
            const eje = { negativo: [], positivo: [] };
            const cara = { negativo: [], positivo: [] };
            const origen = { negativo: [], positivo: [] };
            for (const tipo of ["negativo", "positivo"]) {
                for (let pos = 0; pos < 3; pos++) {
                    const m = momentoUltimo(fuerzas, tipo, tramoKey, pos);
                    if (m.sinEnvolvente) sinEnvolvente = true;
                    eje[tipo].push(m.Mu);
                    origen[tipo].push(m.origen);
                    cara[tipo].push(momentoEnCara({ M: m.Mu, V: cortanteDeRenglon(tipo, m.origen, i, pos), anchoApoyo: anchoApoyo(i, pos) }));
                }
            }
            const diseno = momentosDeDisenoTramo({ neg: cara.negativo, pos: cara.positivo, sistema });

            for (const [tipo, results, capasData] of [["negativo", resultsNegativo, capasNegativo], ["positivo", resultsPositivo, capasPositivo]]) {
                const capas = capasDe(capasData, i);
                for (let pos = 0; pos < 3; pos++) {
                    const b = getValue(baseData, i, pos);
                    const h = getValue(alturaData, i, pos);
                    const d = peralteEfectivo({ h, recubrimiento, dbEstribo, dbLong, capas });
                    const Mu = tipo === "negativo" ? diseno.neg[pos] : diseno.pos[pos];
                    const motivo = tipo === "negativo" ? diseno.motivoNeg[pos] : diseno.motivoPos[pos];
                    const req = aceroRequerido({ Mu, b, d, fc: fcNum, fy: fyNum });
                    const min = aceroMinimo({ b, h, d, fc: fcNum, fy: fyNum });
                    const max = aceroMaximo({ b, d, fc: fcNum, fy: fyNum, sistema });

                    let estado = "";
                    let As_usar = Math.max(req.As, min.As);
                    if (!req.suficiente || req.As > max.As) {
                        estado = "Sección insuficiente: aumentar sección";
                        As_usar = req.As;
                    }

                    results.d.push(d);
                    results.a.push(req.a);
                    results.As.push(req.As);
                    results.As_min.push(min.As);
                    results.As_min_gobierna.push(min.gobierna);
                    results.As_bal.push(max.Asb);
                    results.As_max.push(max.As);
                    results.As_max_gobierna.push(max.gobierna);
                    results.As_usar.push(As_usar);
                    results.Mu_eje.push(eje[tipo][pos]);
                    results.Mu_cara.push(cara[tipo][pos]);
                    results.apoyo.push(anchoApoyo(i, pos));
                    results.origen.push(origen[tipo][pos]);
                    results.motivo.push(motivo || "");
                    // Mínimo sísmico aplicado (0 si no gobernó) y momento con el que se diseña.
                    results.Mu_derived.push(motivo ? Mu : 0);
                    results.Mu_final.push(Mu);
                    results.estado.push(estado);
                    results.rho.push(b > 0 && d > 0 ? (req.As / (b * d)) * 100 : 0);
                    results.meta.push({
                        b, h, d, fc: fcNum, fy: fyNum, capas, recubrimiento, dbEstribo, dbLong, sistema,
                        Mu: Mu * 100000, // kgf·cm (lo leen las verificaciones ΦMn ≥ Mu)
                        tramo: i, pos, As_max: max.As, As_min: min.As, As_usar, insuficiente: Boolean(estado),
                    });
                }
            }
        }

        const s = sistemaDe(sistema);
        return {
            type: "FLEXION_INTERACTIVE",
            numTramos,
            columnGroups,
            sistema: s.id,
            sistemaNombre: `${s.nombre} (${s.capitulo})`,
            avisos: [
                ...(sinEnvolvente ? ["La tabla no trae envolvente (ENV max / ENV min): el momento de diseño se tomó como 1,4 CM + 1,7 CV (E.060 9.2.1), sin sismo."] : []),
                ...(this.parametros.avisos || []),
            ],
            negativo: { title: "2.- Diseño a Flexión (Sección Negativa)", data: resultsNegativo, capas: capasNegativo },
            positivo: { title: "2.- Diseño a Flexión (Sección Positiva)", data: resultsPositivo, capas: capasPositivo },
        };
    }
}
