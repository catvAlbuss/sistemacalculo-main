import { StructuralUtils } from "./SharedCalculatorUtils.js";
import { cortanteUltimo, disenoEstribos, peralteEfectivo, sistemaDe, SISTEMA_POR_DEFECTO, RECUBRIMIENTO_VIGAS, BARRAS } from "./criteriosE060.js";

// Diseño por cortante con el cortante último del análisis (envolvente), E.060 capítulo 11, con
// los estribos de confinamiento del capítulo 21. El cortante por capacidad está en
// capacidadCalculator.js.
export class ShearCalculator {
    constructor(data) {
        this.parametros = data.parametros;
        this.datos = data.datos;
    }

    calculate() {
        const { fc, fy, numTramos } = this.parametros;
        const sistema = this.parametros.sistema || SISTEMA_POR_DEFECTO;
        const recubrimiento = Number(this.parametros.recubrimiento) || RECUBRIMIENTO_VIGAS;
        const dbEstribo = Number(this.parametros.dbEstribo) || BARRAS['3/8"'].db;
        const areaEstribo = Number(this.parametros.areaEstribo) || BARRAS['3/8"'].area;
        const dbLong = Number(this.parametros.dbLong) || BARRAS['5/8"'].db;
        const dbLongMin = Number(this.parametros.dbLongMin) || dbLong;
        const baseData = this.datos?.base || this.parametros.base;
        const alturaData = this.datos?.altura || this.parametros.altura;
        const fuerzas = this.datos?.fuerzas || {};

        const columnGroups = [];
        for (let i = 1; i <= numTramos; i++) columnGroups.push({ title: `TRAMO ${i}`, columns: ["START", "MIDDLE", "END"] });

        const getValue = (source, tramoIdx, positionIdx) => {
            let val = source;
            const tramoKey = `tramo${tramoIdx}`;
            if (source && typeof source === "object" && tramoKey in source) val = source[tramoKey];
            if (val && typeof val === "object" && !Array.isArray(val)) return Number([val.a, val.b, val.c][positionIdx]) || 0;
            if (Array.isArray(val)) return Number(val[positionIdx]) || 0;
            return Number(val) || 0;
        };

        const filas = { Vu: [], acw: [], Vc: [], phiVc: [], Vs: [], sReq: [], sMax: [], Lconf: [], sConf: [], nConf: [], estribado: [], estado: [] };
        for (let i = 1; i <= numTramos; i++) {
            for (let pos = 0; pos < 3; pos++) {
                const b = getValue(baseData, i, pos);
                const h = getValue(alturaData, i, pos);
                const d = peralteEfectivo({ h, recubrimiento, dbEstribo, dbLong });
                const Vu = cortanteUltimo(fuerzas, `tramo${i}`, pos);
                const e = disenoEstribos({ Vu, b, d, h, fc: Number(fc), fy: Number(fy), dbEstribo, areaEstribo, dbLongMin, sistema });
                filas.Vu.push(Vu);
                filas.acw.push(b * d);
                filas.Vc.push(e.Vc);
                filas.phiVc.push(e.phiVc);
                filas.Vs.push(e.Vs);
                filas.sReq.push(Number.isFinite(e.sReq) ? e.sReq : "No requiere");
                filas.sMax.push(e.sMaxResto);
                filas.Lconf.push(e.Lconf);
                filas.sConf.push(`${e.sConf} (${e.gobiernaConf})`);
                filas.nConf.push(e.nConf);
                filas.estribado.push(`1@${e.primero}<br>${e.nConf}@${e.sConf}<br>resto@${e.sResto} cm`);
                filas.estado.push(e.insuficiente ? "Sección insuficiente por cortante (Vs > 2,1√f'c bw d, E.060 11.5.7.9)" : "Cumple");
            }
        }

        const fila = (name, symbol, datos, unit, decimals = 2) => ({
            name, symbol,
            values: datos.map((v) => ({ value: typeof v === "string" ? v : StructuralUtils.round(v, decimals), unit: typeof v === "string" ? "" : unit })),
        });

        return {
            title: "3.- Diseño de cortante",
            columnGroups,
            rows: [
                fila("Cortante último (envolvente)", "Vu", filas.Vu, "tonf"),
                fila("Área de corte", "bw·d", filas.acw, "cm²"),
                fila("Cortante nominal del concreto (E.060 11.3.1.1)", "Vc", filas.Vc, "tonf"),
                fila("Resistencia del concreto (φ = 0,85, E.060 9.3.2.3)", "φVc", filas.phiVc, "tonf"),
                fila("Cortante que toma el refuerzo", "Vs = Vu/φ − Vc", filas.Vs, "tonf"),
                fila("Espaciamiento requerido por cortante", "s", filas.sReq, "cm", 1),
                fila("Espaciamiento máximo fuera de confinamiento (E.060 11.5.5.1)", "s máx", filas.sMax, "cm", 1),
                fila(`Zona de confinamiento 2h (E.060 ${sistemaDe(sistema).artConfinamiento})`, "Lconf", filas.Lconf, "cm", 0),
                fila("Espaciamiento en confinamiento (gobierna)", "so", filas.sConf, "cm"),
                fila("N.º de estribos en confinamiento", "n", filas.nConf, "", 0),
                fila("Estribado", "", filas.estribado, ""),
                fila("Verificación", "", filas.estado, ""),
            ],
        };
    }
}
