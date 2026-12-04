// utils/e030.js - Parámetros sísmicos de la Norma E.030 en un solo lugar.
//
// Lo usan el formulario "Parámetros Sísmicos" (para mostrar Z, S, Tp, TL, R y
// Sa en vivo) y el DocumentTransformer (para escribirlos en el Word), así lo
// que el usuario ve es exactamente lo que sale en la memoria.
//
// Versiones: "2018" (RM 355-2018) y "2026" (RM 183-2026, vigente para
// proyectos nuevos). Las tablas de suelo y el factor C se toman del módulo del
// Espectro Sísmico (espectro-sismico/core.js), el mismo que genera los
// espectros del CAD/ETABS: así la memoria y el modelo usan los mismos valores.
// R0, U, Tabla N°6 e irregularidades se mantienen como en la 2018.

import { factorS2016, factorS2026, sueloModern, factorC as factorCNorma } from "../../../espectro-sismico/core.js";

export const VERSIONES_E030 = ["2026", "2018"];

export function versionE030(v) {
  return String(v) === "2018" ? "2018" : "2026";
}

export const FACTOR_Z = { 1: 0.1, 2: 0.25, 3: 0.35, 4: 0.45 };

/** Factor de suelo S por versión, zona (1-4) y perfil (S0-S3). */
export function factorS(version, zona, suelo) {
  const tabla = versionE030(version) === "2026" ? factorS2026 : factorS2016;
  return tabla[`Z${zona}_${suelo}`];
}

/** Periodos Tp y TL por perfil (iguales en 2018 y 2026 para S0-S3). */
export function periodos(suelo) {
  const p = sueloModern[suelo];
  return { Tp: p.Tp, TL: p.Tl };
}

export const DESCRIPCION_SUELO = {
  S0: "Roca dura",
  S1: "Roca o suelos muy rígidos",
  S2: "Suelos intermedios",
  S3: "Suelos blandos",
};

// Tabla N°5: factor de uso U. A1 sin aislamiento y A2: 1.5 ("A" de versiones
// anteriores del formulario se toma como A2). D queda a criterio del
// proyectista (Nota 2), por eso no tiene valor numérico.
export const FACTOR_U = { A1: 1.5, A2: 1.5, B: 1.3, C: 1.0, D: null };

export const CATEGORIAS = ["A1", "A2", "B", "C", "D"];

/** "A" (formulario anterior) → "A2"; inválida → "C". */
export function categoriaE030(c) {
  const v = String(c || "").toUpperCase();
  if (v === "A") return "A2";
  return CATEGORIAS.includes(v) ? v : "C";
}

export const DESCRIPCION_CATEGORIA = {
  A1: "Edificaciones esenciales (establecimientos de salud)",
  A2: "Edificaciones esenciales",
  B: "Edificaciones importantes",
  C: "Edificaciones comunes",
  D: "Edificaciones temporales",
};

// Tabla N°7: sistemas estructurales y coeficiente básico de reducción R0.
// `tabla7` es el texto con que aparece la fila en la Tabla N°7 del Word.
export const SISTEMAS = [
  { id: "AC_SMF", grupo: "Acero", nombre: "Pórticos Especiales Resistentes a Momentos (SMF)", r0: 8, tabla7: "Pórticos Especiales Resistentes a Momentos (SMF)" },
  { id: "AC_IMF", grupo: "Acero", nombre: "Pórticos Intermedios Resistentes a Momentos (IMF)", r0: 5, tabla7: "Pórticos Intermedios Resistentes a Momentos (IMF)" },
  { id: "AC_OMF", grupo: "Acero", nombre: "Pórticos Ordinarios Resistentes a Momentos (OMF)", r0: 4, tabla7: "Pórticos Ordinarios Resistentes a Momentos (OMF)" },
  { id: "AC_SCBF", grupo: "Acero", nombre: "Pórticos Especiales Concéntricamente Arriostrados (SCBF)", r0: 7, tabla7: "Pórticos Especiales Concéntricamente Arriostrados (SCBF)" },
  { id: "AC_OCBF", grupo: "Acero", nombre: "Pórticos Ordinarios Concéntricamente Arriostrados (OCBF)", r0: 4, tabla7: "Pórticos Ordinarios Concéntricamente Arriostrados (OCBF)" },
  { id: "AC_EBF", grupo: "Acero", nombre: "Pórticos Excéntricamente Arriostrados (EBF)", r0: 8, tabla7: "Pórticos Excéntricamente Arriostrados (EBF)" },
  { id: "CA_PORTICOS", grupo: "Concreto Armado", nombre: "Pórticos de Concreto Armado", r0: 8, tabla7: "Pórticos" },
  { id: "CA_DUAL", grupo: "Concreto Armado", nombre: "Sistema Dual de Concreto Armado", r0: 7, tabla7: "Dual" },
  { id: "CA_MUROS", grupo: "Concreto Armado", nombre: "Muros Estructurales de Concreto Armado", r0: 6, tabla7: "De muros estructurales" },
  { id: "CA_MDL", grupo: "Concreto Armado", nombre: "Muros de Ductilidad Limitada", r0: 4, tabla7: "Muros de ductilidad limitada" },
  { id: "ALBANILERIA", grupo: "Albañilería", nombre: "Albañilería Armada o Confinada", r0: 3, tabla7: "Albañilería Armada o Confinada" },
  { id: "MADERA", grupo: "Madera", nombre: "Madera", r0: 7, tabla7: "Madera" },
];

export function buscarSistema(id) {
  return SISTEMAS.find((s) => s.id === id) || null;
}

/**
 * Tabla N°6: sistemas permitidos según categoría y zona.
 * Devuelve { cualquiera: bool, ids: string[] | null, texto: string }.
 */
export function sistemasPermitidos(categoria, zona) {
  const z = Number(zona);
  const cualquiera = { cualquiera: true, ids: null, texto: "cualquier sistema estructural" };
  const restringido = (ids, texto) => ({ cualquiera: false, ids, texto });
  const esenciales = () =>
    restringido(
      ["AC_SCBF", "AC_EBF", "CA_DUAL", "CA_MUROS", "ALBANILERIA"],
      "Estructuras de acero tipo SCBF y EBF; Estructuras de concreto: Sistema Dual, Muros de Concreto Armado; Albañilería Armada o Confinada",
    );

  switch (categoriaE030(categoria)) {
    case "A1":
      // Zonas 4 y 3: aislamiento sísmico obligatorio (con cualquier sistema).
      if (z >= 3) return { cualquiera: true, ids: null, texto: "aislamiento sísmico con cualquier sistema estructural", aislamiento: true };
      return esenciales();
    case "A2":
      if (z === 1) return cualquiera;
      return esenciales();
    case "B":
      if (z === 1) return cualquiera;
      return restringido(
        ["AC_SMF", "AC_IMF", "AC_SCBF", "AC_OCBF", "AC_EBF", "CA_PORTICOS", "CA_DUAL", "CA_MUROS", "ALBANILERIA", "MADERA"],
        "Estructuras de acero tipo SMF, IMF, SCBF, OCBF y EBF; Estructuras de concreto: Pórticos, Sistema Dual, Muros de Concreto Armado; Albañilería Armada o Confinada; Estructuras de madera",
      );
    default:
      return cualquiera;
  }
}

/** Factor de amplificación sísmica C según la versión (la 2026 sube en rampa bajo 0.2·Tp). */
export function factorC(T, Tp, TL, version) {
  return factorCNorma(T, Tp, TL, versionE030(version));
}

function normalizar(v) {
  return String(v || "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[-]/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Zona sísmica a partir del ubigeo (mismo criterio que usaba el transformer:
 * zona del distrito; si no hay distrito, la del departamento; si no, zona 2).
 * Devuelve { zone: "2", zFactor: "0.25", ambito, districtData, encontrada }.
 */
export function zonaSismica(ubigeoData, departamento, provincia, distrito) {
  const dep = (ubigeoData || []).find((d) => normalizar(d.name) === normalizar(departamento));
  const prov = dep ? (dep.provinces || []).find((p) => normalizar(p.name) === normalizar(provincia)) : null;
  const dist = prov
    ? (prov.districts || []).find((d) => normalizar(typeof d === "string" ? d : d.name) === normalizar(distrito)) || null
    : null;

  if (dist && typeof dist === "object") {
    const zone = String(dist.zone || "2");
    return {
      zone,
      zFactor: String(dist.zFactor || FACTOR_Z[zone]?.toFixed(2) || "0.25"),
      ambito: String(dist.ambito || "TODOS LOS DISTRITOS"),
      districtData: dist,
      encontrada: true,
    };
  }
  if (dep) {
    const zone = String(dep.seismicZone || "2");
    return {
      zone,
      zFactor: String(dep.zFactor || FACTOR_Z[zone]?.toFixed(2) || "0.25"),
      ambito: "TODOS LOS DISTRITOS",
      districtData: null,
      encontrada: false,
    };
  }
  return { zone: "2", zFactor: "0.25", ambito: "TODOS LOS DISTRITOS", districtData: null, encontrada: false };
}

const num = (v, def) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : def;
};

/**
 * Calcula todos los parámetros sísmicos del proyecto a partir del cover.
 * No modifica el cover.
 */
export function calcularParametros(cover, ubigeoData) {
  // Sin versión indicada (datos anteriores a este cambio) se respeta la 2018.
  const version = cover?.normaE030 ? versionE030(cover.normaE030) : "2018";
  const ub = cover?.ubigeo || {};
  const zonaInfo = zonaSismica(ubigeoData, ub.department, ub.province, ub.district);
  const zona = Number(zonaInfo.zone) || 2;
  const Z = num(zonaInfo.zFactor, FACTOR_Z[zona]);

  const suelo = ["S0", "S1", "S2", "S3"].includes(String(cover?.soilFactor || "").toUpperCase())
    ? String(cover.soilFactor).toUpperCase()
    : "S2";
  const S = factorS(version, zona, suelo);
  const { Tp, TL } = periodos(suelo);

  const categoria = categoriaE030(cover?.buildingCategory);
  // D: U lo fija el proyectista (si escribió un número, se usa).
  const U = categoria === "D" ? num(cover?.importanceFactorU, null) : FACTOR_U[categoria];

  // Tablas N°8 y N°9: Ia e Ip nunca pasan de 1 (un valor mayor subiría R y
  // bajaría el espectro, del lado inseguro).
  const Ia = Math.min(1, num(cover?.irregularidadAltura, 1));
  const Ip = Math.min(1, num(cover?.irregularidadPlanta, 1));

  const permitidos = sistemasPermitidos(categoria, zona);

  const direccion = (idSistema, r0Manual) => {
    const sistema = buscarSistema(idSistema) || buscarSistema("CA_DUAL");
    // R0 < 1 no tiene sentido en la Tabla N°7: se toma el valor de la tabla.
    const r0Leido = num(r0Manual, sistema.r0);
    const R0 = r0Leido >= 1 ? r0Leido : sistema.r0;
    const R = R0 * Ia * Ip;
    const SaMax = U == null ? null : (Z * U * 2.5 * S) / R; // en g, meseta (C = 2.5)
    const permitido = permitidos.cualquiera || permitidos.ids.includes(sistema.id);
    // R0 distinto al de la tabla: válido (p. ej. varios sistemas en la misma
    // dirección, 3.4: se toma el menor), pero el Word debe decirlo.
    const r0Ajustado = Math.abs(R0 - sistema.r0) > 1e-9;
    return { sistema, R0, R, SaMax, permitido, r0Ajustado };
  };

  // Tabla N°10: irregularidades no permitidas. Las extremas son las de factor
  // 0.50 en altura (rigidez/resistencia extrema) y 0.60 en planta (torsión extrema).
  const hayIrregular = Ia < 1 || Ip < 1;
  const hayExtrema = Ia <= 0.5 || Ip <= 0.6;
  let avisoIrregularidad = null;
  if ((categoria === "A1" || categoria === "A2") && zona >= 2 && hayIrregular) {
    avisoIrregularidad = `Tabla N°10: en categoría ${categoria} y zona ${zona} no se permiten irregularidades.`;
  } else if ((categoria === "A1" || categoria === "A2") && zona === 1 && hayExtrema) {
    avisoIrregularidad = `Tabla N°10: en categoría ${categoria} y zona 1 no se permiten irregularidades extremas.`;
  } else if ((categoria === "B" && zona >= 2) || (categoria === "C" && zona >= 2)) {
    if (hayExtrema) {
      avisoIrregularidad =
        `Tabla N°10: en categoría ${categoria} y zona ${zona} no se permiten irregularidades extremas` +
        (categoria === "C" && zona === 2 ? " (salvo edificios de hasta 2 pisos u 8 m)." : ".");
    }
  }

  return {
    version,
    avisoIrregularidad,
    zona,
    zonaEncontrada: zonaInfo.encontrada,
    Z,
    suelo,
    S,
    Tp,
    TL,
    categoria,
    U,
    Ia,
    Ip,
    permitidos,
    x: direccion(cover?.sistemaX, cover?.r0X),
    y: direccion(cover?.sistemaY, cover?.r0Y),
  };
}

/** Formatea con n decimales (punto decimal, como el resto de la memoria). */
export function fmt(v, n = 2) {
  return Number.isFinite(v) ? v.toFixed(n) : "—";
}
