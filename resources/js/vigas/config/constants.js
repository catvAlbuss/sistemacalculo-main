export const DEFAULT_VALUES = {
    FC: 210,
    FY: 4200,
    NUM_TRAMOS: 1,
    BASE: 0,
    ALTURA: 0
};

// Tabla de fuerzas de la hoja. La clave "V3" es el CORTANTE DE LA VIGA en su plano, que en ETABS es
// la columna V2 (por eso se rotula "V2" y al pegar desde ETABS la columna V2 va a esta fila). CS es el
// caso sísmico solo (cortante), para la alternativa 21.4.3 (b) del diseño por capacidad.
export const TABLE_CONFIG = {
    GROUPS: {
        negativo: [
            { grupo: "CM", conceptos: ["V3", "M3"] },
            { grupo: "CV", conceptos: ["V3", "M3"] },
            { grupo: "ENV max", conceptos: ["V3", "T", "M3"] },
            { grupo: "ENV min", conceptos: ["V3", "T", "M3"] },
            { grupo: "CS", conceptos: ["V3"] }
        ],
        positivo: [
            { grupo: "CM", conceptos: ["V3", "M3"] },
            { grupo: "CV", conceptos: ["V3", "M3"] },
            { grupo: "ENV max", conceptos: ["V3", "T", "M3"] },
            { grupo: "ENV min", conceptos: ["V3", "T", "M3"] },
            { grupo: "CS", conceptos: ["V3"] }
        ]
    },
    UNITS: {
        "V3": "tonf",
        "T": "tonf-m",
        "M3": "tonf-m"
    },
    // Rótulo que ve el ingeniero (la clave interna no cambia).
    LABELS: {
        "V3": "V2",
        "T": "T",
        "M3": "M3"
    },
    STYLES: {
        GRUPO_BG: '#B2E5FC',
        TEXT_COLOR_SECONDARY: '#666'
    }
};
