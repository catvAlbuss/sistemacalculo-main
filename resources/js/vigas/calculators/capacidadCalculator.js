import { StructuralUtils } from "./SharedCalculatorUtils.js";
import {
    cortanteDeGrupo, cortanteUltimo, cortantePorCapacidad, disenoEstribos, peralteEfectivo, sistemaDe,
    SISTEMA_POR_DEFECTO, RECUBRIMIENTO_VIGAS, BARRAS, PHI_FLEXION,
} from "./criteriosE060.js";

// Diseño por capacidad (cortante sísmico) de cada tramo, E.060 21.4.3 / 21.5.4.1, y los estribos
// que resultan. Usa el acero REAL elegido en flexión: Mn = ΦMn / 0,9 en cada cara (negativo arriba,
// positivo abajo), en los dos sentidos del sismo. Sin acero elegido no hay capacidad que calcular.
export class CapacidadCalculator {
    constructor(data, flexionResultsOrLiveUpdate) {
        this.parametros = data.parametros;
        this.datos = data.datos;
        this.flexionInput = flexionResultsOrLiveUpdate;
    }

    calculate() {
        const { fc, fy, numTramos } = this.parametros;
        const sistema = this.parametros.sistema || SISTEMA_POR_DEFECTO;
        const s = sistemaDe(sistema);
        const recubrimiento = Number(this.parametros.recubrimiento) || RECUBRIMIENTO_VIGAS;
        const dbEstribo = Number(this.parametros.dbEstribo) || BARRAS['3/8"'].db;
        const areaEstribo = Number(this.parametros.areaEstribo) || BARRAS['3/8"'].area;
        const dbLong = Number(this.parametros.dbLong) || BARRAS['5/8"'].db;
        const dbLongMin = Number(this.parametros.dbLongMin) || dbLong;
        const baseData = this.datos?.base || this.parametros.base;
        const alturaData = this.datos?.altura || this.parametros.altura;
        const fuerzas = this.datos?.fuerzas || {};

        const getVal = (source, tramoIdx, positionIdx) => {
            const v = source?.[`tramo${tramoIdx}`];
            if (v && typeof v === "object" && !Array.isArray(v)) return Number([v.a, v.b, v.c][positionIdx]) || 0;
            if (Array.isArray(v)) return Number(v[positionIdx]) || 0;
            return Number(v) || 0;
        };

        // ΦMn (tonf·m) del acero real, por celda (tramo × estación).
        const phiMnNeg = this.flexionInput?.negativo?.phiMn || [];
        const phiMnPos = this.flexionInput?.positivo?.phiMn || [];
        const dRealNeg = this.flexionInput?.negativo?.dReal || [];

        const columnGroups = [];
        for (let i = 1; i <= numTramos; i++) columnGroups.push({ title: `TRAMO ${i}`, columns: ["START", "MIDDLE", "END"] });

        const r = {
            MnNegI: [], MnPosI: [], MnNegJ: [], MnPosJ: [], ln: [], Vg: [], Va: [], Vb: [], VuAn: [], Vu: [], gobierna: [],
            Vc: [], Vs: [], sReq: [], Lconf: [], sConf: [], nConf: [], estribado: [], estado: [],
        };

        for (let i = 1; i <= numTramos; i++) {
            const tramoKey = `tramo${i}`;
            const k = (i - 1) * 3;
            const Mn = (v) => Math.abs(Number(v) || 0) / PHI_FLEXION;
            const MnNegI = Mn(phiMnNeg[k]);
            const MnNegJ = Mn(phiMnNeg[k + 2]);
            const MnPosI = Mn(phiMnPos[k]);
            const MnPosJ = Mn(phiMnPos[k + 2]);
            // Luz libre: la del análisis estructural (descontadas las columnas) o la que ingresó el usuario.
            const ln = getVal(this.datos?.luzLibre, i, 0) || getVal(this.datos?.luz, i, 0);

            // Cortante isostático de gravedad amplificada: 1,25 (V CM + V CV) en los extremos
            // (E.060 21.4.3 y 21.5.4.1, cargas de 9.2.3).
            const extremo = (grupo) => Math.max(cortanteDeGrupo(fuerzas, grupo, tramoKey, 0), cortanteDeGrupo(fuerzas, grupo, tramoKey, 2));
            const Vg = 1.25 * (extremo("CM") + extremo("CV"));
            const Vsismo = extremo("CS");
            const VuAnalisis = Math.max(cortanteUltimo(fuerzas, tramoKey, 0), cortanteUltimo(fuerzas, tramoKey, 2));

            const b = getVal(baseData, i, 0);
            const h = getVal(alturaData, i, 0);
            const d = Number(dRealNeg[k]) || peralteEfectivo({ h, recubrimiento, dbEstribo, dbLong });

            const sinAcero = !(MnNegI > 0 && MnNegJ > 0 && MnPosI > 0 && MnPosJ > 0);
            const cap = cortantePorCapacidad({ MnNegI, MnNegJ, MnPosI, MnPosJ, ln, Vg, Vsismo, VuAnalisis, sistema });
            const e = disenoEstribos({ Vu: cap.Vu, b, d, h, fc: Number(fc), fy: Number(fy), dbEstribo, areaEstribo, dbLongMin, sistema });

            const avisos = [];
            if (sinAcero) avisos.push("Elija el acero real en las caras (negativo y positivo, inicio y final) para calcular la capacidad.");
            if (!(ln > 0)) avisos.push("Ingrese la luz libre del tramo.");
            if (!(extremo("CM") > 0 || extremo("CV") > 0)) avisos.push("Faltan los cortantes de CM y CV (V2 de ETABS) para el cortante isostático.");
            if (s.alternativaB && !(Vsismo > 0)) avisos.push("Sin cortante sísmico (CS): no se evaluó 21.4.3 (b).");
            if (e.insuficiente) avisos.push("Sección insuficiente por cortante (Vs > 2,1√f'c bw d, E.060 11.5.7.9).");

            r.MnNegI.push(MnNegI);
            r.MnPosI.push(MnPosI);
            r.MnNegJ.push(MnNegJ);
            r.MnPosJ.push(MnPosJ);
            r.ln.push(ln);
            r.Vg.push(Vg);
            r.Va.push(cap.Va ?? 0);
            r.Vb.push(cap.Vb ?? "No evaluado");
            r.VuAn.push(VuAnalisis);
            r.Vu.push(cap.Vu);
            r.gobierna.push(cap.gobierna);
            r.Vc.push(e.Vc);
            r.Vs.push(e.Vs);
            r.sReq.push(Number.isFinite(e.sReq) ? e.sReq : "No requiere");
            r.Lconf.push(e.Lconf);
            r.sConf.push(`${e.sConf} (${e.gobiernaConf})`);
            r.nConf.push(e.nConf);
            r.estribado.push(sinAcero ? "Pendiente: elija el acero real" : `Estribado<br>1@${e.primero}<br>${e.nConf}@${e.sConf}<br>resto@${e.sResto} cm`);
            r.estado.push(avisos.length ? avisos.join(" ") : "Cumple");
        }

        const fila = (name, symbol, datos, unit, decimals = 2) => ({
            name, symbol,
            values: datos.map((v) => ({ value: typeof v === "string" ? v : StructuralUtils.round(v, decimals), unit: typeof v === "string" ? "" : unit, colSpan: 3 })),
        });

        const mpr = s.factorMpr === 1 ? "Mn" : `Mpr = ${s.factorMpr} Mn`;
        const rows = [
            fila("Sistema estructural", "", Array(numTramos).fill(`${s.nombre} (${s.capitulo})`), ""),
            fila("Mn⁻ cara inicial (acero real)", "Mn⁻ i", r.MnNegI, "tonf-m"),
            fila("Mn⁺ cara inicial (acero real)", "Mn⁺ i", r.MnPosI, "tonf-m"),
            fila("Mn⁻ cara final (acero real)", "Mn⁻ j", r.MnNegJ, "tonf-m"),
            fila("Mn⁺ cara final (acero real)", "Mn⁺ j", r.MnPosJ, "tonf-m"),
            fila("Luz libre", "ln", r.ln, "m"),
            fila("Cortante isostático 1,25 (V CM + V CV)", "Vg", r.Vg, "tonf"),
            fila(`Cortante por capacidad con ${mpr} (${s.alternativaB ? "21.4.3 a" : "21.5.4.1"})`, "Vu (a)", r.Va, "tonf"),
        ];
        if (s.alternativaB) rows.push(fila("Cortante con sismo × 2,5 (21.4.3 b)", "Vu (b)", r.Vb, "tonf"));
        rows.push(
            fila("Cortante último del análisis (extremos)", "Vu an.", r.VuAn, "tonf"),
            fila("Cortante de diseño", "Vu", r.Vu, "tonf"),
            fila("Gobierna", "", r.gobierna, ""),
            fila("Cortante nominal del concreto", "Vc", r.Vc, "tonf"),
            fila("Cortante que toma el refuerzo (φ = 0,85)", "Vs", r.Vs, "tonf"),
            fila("Espaciamiento requerido por cortante", "s", r.sReq, "cm", 1),
            fila(`Zona de confinamiento 2h (E.060 ${s.artConfinamiento})`, "Lconf", r.Lconf, "cm", 0),
            fila("Espaciamiento en confinamiento (gobierna)", "so", r.sConf, "cm"),
            fila("N.º de estribos en confinamiento", "n", r.nConf, "", 0),
            fila("Estribado", "", r.estribado, ""),
            fila("Verificación", "", r.estado, ""),
        );

        return { title: "4.- Diseño por capacidad", columnGroups, rows };
    }
}
