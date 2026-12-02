// Normativa por elemento en tres reglamentos: lo que exige cada uno para columnas, vigas, losas,
// zapatas y muros, con el artículo y lo que dice. Regla de este archivo: SOLO entra un artículo
// leído en el texto de la norma (copias privadas en storage/app/private/normas/, fuera de git).
// Lo que no se pudo leer se marca {sinLeer: motivo} y el agente lo dice; nunca se rellena de memoria.
// `prueba` es la huella con la que scripts/agente/verificar-citas-norma.mjs vuelve a comprobar cada
// cita contra el texto (ancla del artículo y frases que deben aparecer a continuación).
//
// Leído el 02/12/2026:
//   - E.060 Concreto Armado, DS 010-2009-VIVIENDA (Perú; norma del proyecto por defecto).
//   - ACI 318S-14 (edición en español, unidades SI). Las ediciones vigentes son 318-19 y 318-25: no
//     son de lectura libre y no se leyeron; la numeración y algunos límites pueden haber cambiado.
//   - EN 1992-1-1:2004 (Eurocódigo 2, texto en inglés). Los valores son los RECOMENDADOS: el Anexo
//     Nacional de cada país puede cambiarlos. El diseño sísmico europeo está en EN 1998-1 (no leída).

export const CODIGOS = {
  "E.060": {
    nombre: "E.060 Concreto Armado (Perú)", edicion: "DS 010-2009-VIVIENDA", texto: "e060",
    aviso: "Es la norma obligatoria en el Perú y la que usa el agente para diseñar.",
  },
  "ACI 318": {
    nombre: "ACI 318 (Estados Unidos)", edicion: "ACI 318S-14, edición en español (SI)", texto: "aci",
    aviso: "Leído en la edición 2014. Las vigentes son ACI 318-19 y 318-25, que no pude leer: confirma el artículo y el límite en la edición que rija tu proyecto.",
  },
  EC2: {
    nombre: "Eurocódigo 2 (Europa)", edicion: "EN 1992-1-1:2004", texto: "ec2",
    aviso: "Son los valores recomendados de la EN 1992-1-1:2004; el Anexo Nacional de cada país puede cambiarlos. El detallado sísmico europeo está en la EN 1998-1 (Eurocódigo 8), que no he leído.",
  },
};

// Nombres con que se pide cada reglamento.
const ALIAS_CODIGO = [
  [/e\.?\s*0?60|peru|perú|rne|peruana/i, "E.060"],
  [/aci|318|estados unidos|ee\.?\s*uu|usa|american/i, "ACI 318"],
  [/ec\s*-?2|euroc|europ|en\s*1992/i, "EC2"],
];
export const codigoDe = (texto) => {
  const t = String(texto ?? "").trim();
  if (CODIGOS[t]) return t;
  return ALIAS_CODIGO.find(([re]) => re.test(t))?.[1] ?? null;
};

const mm = (m) => `${Math.round(m * 1000)} mm`;
const pct = (x) => `${(x * 100).toFixed(2).replace(/\.?0+$/, "")} %`;
const num = (x) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
// Comprobaciones genéricas: devuelven null cuando falta el dato (no se inventa un cumplimiento).
const minimo = (valor, lim, como, unidad = mm) => (num(valor) === null ? null
  : {cumple: valor >= lim - 1e-9, texto: `${como} ${unidad(valor)} ${valor >= lim - 1e-9 ? "≥" : "<"} ${unidad(lim)}`});
const maximo = (valor, lim, como, unidad = mm) => (num(valor) === null ? null
  : {cumple: valor <= lim + 1e-9, texto: `${como} ${unidad(valor)} ${valor <= lim + 1e-9 ? "≤" : ">"} ${unidad(lim)}`});
const entre = (valor, a, b, como) => (num(valor) === null ? null
  : {cumple: valor >= a - 1e-9 && valor <= b + 1e-9, texto: `${como} ${pct(valor)} ${valor < a - 1e-9 ? `< ${pct(a)}` : valor > b + 1e-9 ? `> ${pct(b)}` : `entre ${pct(a)} y ${pct(b)}`}`});
const juntar = (...rs) => {
  const v = rs.filter(Boolean);
  return v.length ? {cumple: v.every((r) => r.cumple), texto: v.map((r) => r.texto).join("; ")} : null;
};
const ladoMenor = (m) => (num(m.b) !== null && num(m.h) !== null ? Math.min(m.b, m.h) : null);
const ladoMayor = (m) => (num(m.b) !== null && num(m.h) !== null ? Math.max(m.b, m.h) : null);
// Relación luz/peralte según la condición de apoyo.
const APOYOS = ["simple", "unExtremo", "ambos", "voladizo"];
const porLuz = (divisores, nombre) => (m) => {
  if (num(m.luz) === null || num(m[nombre]) === null) return null;
  const d = divisores[Math.max(0, APOYOS.indexOf(m.apoyo ?? "ambos"))];
  return minimo(m[nombre], m.luz / d, `${nombre === "espesor" ? "espesor" : "peralte"} (ℓ/${d})`);
};

const TABLA_91 = {art: "E.060 9.6.2.1 y Tabla 9.1", prueba: {ancla: "TABLA 9\\.1", frases: ["PERALTES O ESPESORES M.NIMOS", "18,5"]}};
const ACI_931 = {art: "ACI 318-14 Tabla 9.3.1.1", prueba: {ancla: "^Tabla 9\\.3\\.1\\.1", frases: ["Altura m.nima de vigas", "Simplemente apoyada 16", "18\\.5", "voladizo 8"]}};
const EC2_74 = {art: "EN 1992-1-1 7.4.2 y Tabla 7.4N", prueba: {ancla: "^Table 7\\.4N", frases: ["span/effective depth", "Cantilever"]}};
const DICE_EC2_74 = "Relación básica luz/canto útil para no calcular flechas (hormigón poco solicitado, ρ = 0,5 %, y muy solicitado, ρ = 1,5 %): simplemente apoyado 20 y 14; vano extremo de continuo 26 y 18; vano interior 30 y 20; voladizo 8 y 6. Se corrige por la cuantía real y la resistencia del hormigón.";
// Con ρ = 0,5 % (losas y vigas poco solicitadas); el canto útil se toma como el total menos 4 cm.
const ec2LuzCanto = (m) => {
  const total = num(m.espesor) ?? num(m.h);
  if (num(m.luz) === null || total === null) return null;
  const k = {simple: 20, unExtremo: 26, ambos: 30, voladizo: 8}[m.apoyo ?? "ambos"] ?? 30;
  const d = total - (num(m.espesor) !== null ? 0.03 : 0.06);
  return {cumple: m.luz / d <= k + 1e-9, texto: `ℓ/d = ${(m.luz / d).toFixed(1)} ${m.luz / d <= k + 1e-9 ? "≤" : ">"} ${k} (ρ = 0,5 %; con más cuantía el límite baja)`};
};

const TEMPERATURA = {
  id: "temperatura", tema: "Acero de retracción y temperatura",
  normas: {
    "E.060": {art: "E.060 9.7.2 y 9.7.3", dice: "Cuantía mínima: 0,0025 con barras lisas; 0,0020 con barras corrugadas de fy < 420 MPa; 0,0018 con barras corrugadas o malla electrosoldada de fy ≥ 420 MPa. Espaciamiento entre ejes no mayor que tres veces el espesor de la losa ni que 400 mm.",
      prueba: {ancla: "^ *9\\.7\\.3", frases: ["tres veces el espesor de la losa", "400 mm"]},
      revisa: (m) => juntar(minimo(m.cuantiaTemperatura, 0.0018, "cuantía", pct), num(m.espesor) !== null ? maximo(m.separacionTemperatura, Math.min(3 * m.espesor, 0.4), "separación") : null)},
    "ACI 318": {art: "ACI 318-14 24.4.3.2 y 24.4.3.3", dice: "Cuantía mínima sobre el área bruta: 0.0020 con barras corrugadas de fy < 420 MPa; con fy ≥ 420 MPa el mayor de 0.0018 × 420 / fy y el mínimo de la tabla. Espaciamiento no mayor que el menor de 5h y 450 mm.",
      prueba: {ancla: "^24\\.4\\.3\\.3", frases: ["menor de 5h y 450"]},
      revisa: (m) => juntar(minimo(m.cuantiaTemperatura, 0.0018, "cuantía", pct), num(m.espesor) !== null ? maximo(m.separacionTemperatura, Math.min(5 * m.espesor, 0.45), "separación") : null)},
    EC2: {art: "EN 1992-1-1 9.3.1.1 (2) y (3)", dice: "En losas en una dirección, armadura transversal secundaria no menor que el 20 % de la principal. Separación recomendada: principal ≤ 3h y 400 mm; secundaria ≤ 3,5h y 450 mm (2h y 250 mm, y 3h y 400 mm, donde hay cargas concentradas o momento máximo).",
      prueba: {ancla: "^9\\.3\\.1\\.1 General", frases: ["not less than 20% of the principal", "3h 400 mm", "3,5h 450 mm"]},
      revisa: (m) => (num(m.espesor) !== null ? maximo(m.separacionTemperatura, Math.min(3.5 * m.espesor, 0.45), "separación de la secundaria") : null)},
  },
};

const recubrimiento = (limE060, limACI, limEC2 = null) => ({
  id: "recubrimiento", tema: "Recubrimiento",
  normas: {
    "E.060": {art: "E.060 7.7.1", dice: "Recubrimiento mínimo en concreto construido en sitio: 70 mm contra el suelo; 40 mm en vigas y columnas; 20 mm en losas y viguetas con barras de 1 3/8\" y menores.",
      prueba: {ancla: "^ *7\\.7\\.1", frases: ["recubrimiento m.nimo", "70"]},
      revisa: (m) => minimo(m.recubrimiento, limE060, "recubrimiento")},
    "ACI 318": {art: "ACI 318-14 Tabla 20.6.1.3.1", dice: `Recubrimiento especificado, construido en sitio: 75 mm contra el suelo y en contacto permanente con él; expuesto a la intemperie o al suelo, 50 mm (barras No. 19 a 57) y 40 mm (No. 16 y menores); no expuesto: 20 mm en losas, viguetas y muros (barras No. 36 y menores) y 40 mm en vigas y columnas.`,
      prueba: {ancla: "^Tabla 20\\.6\\.1\\.3\\.1", frases: ["Construido contra el suelo", "Todos Todos 75", "Losas, viguetas y muros"]},
      revisa: (m) => minimo(m.recubrimiento, limACI, "recubrimiento")},
    EC2: {art: "EN 1992-1-1 4.4.1.2 (Tabla 4.4N) y 4.4.1.3", dice: "Recubrimiento nominal = mínimo + 10 mm de tolerancia (recomendado). Mínimo por durabilidad en clase estructural S4 (vida útil de 50 años): 15 mm en XC1, 25 mm en XC2/XC3, 30 mm en XC4; depende de la clase de exposición. Hormigonado contra terreno preparado: nominal ≥ 40 mm; directamente contra el suelo: ≥ 75 mm.",
      prueba: {ancla: "^4\\.4\\.1\\.3 Allowance", frases: ["recommended value is 10 mm", "cast directly against soil", "40 mm and 75 mm"]},
      revisa: limEC2 === null ? null : (m) => minimo(m.recubrimiento, limEC2, "recubrimiento nominal")},
  },
});

export const ELEMENTOS = {
  columna: {
    titulo: "Columnas", claves: /column/i,
    requisitos: [
      {id: "dimension", tema: "Dimensiones de la sección",
        normas: {
          "E.060": {art: "E.060 21.6.1.2 y 21.6.1.3", dice: "En columnas de pórticos la dimensión menor no debe ser menor de 250 mm y la relación entre la dimensión menor y la perpendicular no debe ser menor que 0,25.",
            prueba: {ancla: "^ *21\\.6\\.1\\.2", frases: ["no debe ser menor de 250 mm"]},
            revisa: (m) => juntar(minimo(ladoMenor(m), 0.25, "lado menor"), ladoMenor(m) ? minimo(ladoMenor(m) / ladoMayor(m), 0.25, "relación de lados", (x) => x.toFixed(2)) : null)},
          "ACI 318": {art: "ACI 318-14 18.7.2.1", dice: "En columnas de pórticos especiales la dimensión menor debe ser al menos 300 mm y la relación entre la dimensión menor y la perpendicular al menos 0.4.",
            prueba: {ancla: "^18\\.7\\.2\\.1 ", frases: ["al menos 300 mm", "0\\.4\\."]},
            revisa: (m) => juntar(minimo(ladoMenor(m), 0.3, "lado menor"), ladoMenor(m) ? minimo(ladoMenor(m) / ladoMayor(m), 0.4, "relación de lados", (x) => x.toFixed(2)) : null)},
          EC2: {art: "EN 1992-1-1 9.5.1 (1)", dice: "Las reglas de columnas valen cuando la dimensión mayor no pasa de 4 veces la menor; si la pasa, el elemento se trata como muro (9.6.1). El texto leído no fija una dimensión mínima.",
            prueba: {ancla: "^9\\.5\\.1 General", frases: ["not greater than 4 times"]},
            revisa: (m) => (ladoMenor(m) ? {cumple: ladoMayor(m) <= 4 * ladoMenor(m) + 1e-9, texto: ladoMayor(m) <= 4 * ladoMenor(m) + 1e-9 ? "es columna (lado mayor ≤ 4 veces el menor)" : "lado mayor > 4 veces el menor: se detalla como muro (9.6)"} : null)},
        }},
      {id: "cuantia", tema: "Cuantía de acero longitudinal",
        normas: {
          "E.060": {art: "E.060 10.9.1", dice: "El área de refuerzo longitudinal no debe ser menor que 0,01 ni mayor que 0,06 veces el área total Ag.",
            prueba: {ancla: "^ *10\\.9\\.1", frases: ["no debe ser menor que 0,01 ni mayor que 0,06"]},
            revisa: (m) => entre(m.cuantia, 0.01, 0.06, "cuantía")},
          "ACI 318": {art: "ACI 318-14 10.6.1.1 y 18.7.4.1", dice: "El refuerzo longitudinal no debe ser menor que 0.01 Ag ni mayor que 0.08 Ag (10.6.1.1); en columnas de pórticos especiales, al menos 0.01 Ag y no más de 0.06 Ag (18.7.4.1).",
            prueba: {ancla: "^18\\.7\\.4\\.1 ", frases: ["menos 0\\.01", "no debe exceder 0\\.06"]},
            revisa: (m) => entre(m.cuantia, 0.01, 0.06, "cuantía")},
          EC2: {art: "EN 1992-1-1 9.5.2", dice: "Barras longitudinales de 8 mm de diámetro como mínimo. Acero total no menor que el mayor de 0,10 NEd / fyd y 0,002 Ac, ni mayor que 0,04 Ac fuera de los empalmes (0,08 Ac en ellos). Una barra en cada esquina; al menos cuatro en columnas circulares.",
            prueba: {ancla: "^9\\.5\\.2 Longitudinal", frases: ["0,002 Ac", "0,04 Ac outside lap", "should not be less than four"]},
            revisa: (m) => entre(m.cuantia, 0.002, 0.04, "cuantía")},
        }},
      {id: "estribos", tema: "Estribos",
        normas: {
          "E.060": {art: "E.060 21.6.4.2 y 21.6.4.5", dice: "En la zona de confinamiento la separación no debe exceder la menor de: la tercera parte de la dimensión mínima, seis veces el diámetro del refuerzo longitudinal y 100 mm; fuera de ella, 10 diámetros de barra y 250 mm.",
            prueba: {ancla: "^ *21\\.6\\.4\\.2", frases: ["tercera parte de la dimensi.n m.nima", "Seis veces el di.metro"]},
            revisa: (m) => (ladoMenor(m) ? maximo(m.separacionConfinada, Math.min(ladoMenor(m) / 3, 6 * (num(m.db) ?? 0.0159), 0.1), "separación en confinamiento") : null)},
          "ACI 318": {art: "ACI 318-14 18.7.5.3 y 18.7.5.5", dice: "En la longitud de confinamiento la separación no debe exceder la menor de: la cuarta parte de la dimensión menor de la columna, seis veces el diámetro de la menor barra longitudinal y so (no mayor de 150 mm ni necesariamente menor de 100 mm); más allá, seis diámetros de barra longitudinal o 150 mm.",
            prueba: {ancla: "^18\\.7\\.5\\.3 La", frases: ["cuarta parte de la dimensi.n menor", "Seis veces el di.metro", "150 mm y no es necesario tomarlo menor a 100 mm"]},
            revisa: (m) => (ladoMenor(m) ? maximo(m.separacionConfinada, Math.min(ladoMenor(m) / 4, 6 * (num(m.db) ?? 0.0159), 0.15), "separación en confinamiento") : null)},
          EC2: {art: "EN 1992-1-1 9.5.3", dice: "Estribos de 6 mm o un cuarto del diámetro longitudinal mayor. Separación recomendada no mayor que la menor de: 20 veces el diámetro longitudinal menor, la dimensión menor de la columna y 400 mm; se multiplica por 0,6 a una distancia igual a la dimensión mayor de la columna por encima y por debajo de vigas o losas, y en empalmes de barras de más de 14 mm.",
            prueba: {ancla: "^9\\.5\\.3 Transverse", frases: ["not be less than 6 mm", "20 times the minimum diameter", "400 mm", "factor 0,6"]},
            revisa: (m) => (ladoMenor(m) ? maximo(m.separacionConfinada, 0.6 * Math.min(20 * (num(m.db) ?? 0.0159), ladoMenor(m), 0.4), "separación junto a vigas") : null)},
        }},
      recubrimiento(0.04, 0.04),
    ],
  },

  viga: {
    titulo: "Vigas", claves: /viga(?!s? de ciment)/i,
    requisitos: [
      {id: "ancho", tema: "Ancho y proporciones",
        normas: {
          "E.060": {art: "E.060 21.5.1.3", dice: "El ancho bw no debe ser menor de 0,25 veces el peralte ni de 250 mm.",
            prueba: {ancla: "^ *21\\.5\\.1\\.3", frases: ["no debe ser menor de 0,25 veces el peralte ni de 250"]},
            revisa: (m) => (num(m.b) !== null && num(m.h) !== null ? minimo(m.b, Math.max(0.25, 0.25 * m.h), "ancho") : null)},
          "ACI 318": {art: "ACI 318-14 18.6.2.1", dice: "En vigas de pórticos especiales la luz libre no debe ser menor que 4d y el ancho bw debe ser al menos el menor de 0.3h y 250 mm.",
            prueba: {ancla: "^18\\.6\\.2\\.1 ", frases: ["no debe ser menor que 4d", "al menos igual al menor de 0\\.3h y 250 mm"]},
            revisa: (m) => (num(m.b) !== null && num(m.h) !== null ? minimo(m.b, Math.min(0.25, 0.3 * m.h), "ancho") : null)},
          EC2: {art: "EN 1992-1-1 5.3.1 (3)", dice: "Es viga el elemento cuya luz no es menor que 3 veces el canto total; si no, se trata como viga de gran canto. El texto leído no fija un ancho mínimo.",
            prueba: {ancla: "^5\\.3\\.1 Structural models", frases: ["not less than 3 times the overall section depth"]},
            revisa: (m) => (num(m.luz) !== null && num(m.h) !== null ? {cumple: m.luz >= 3 * m.h - 1e-9, texto: m.luz >= 3 * m.h - 1e-9 ? "luz ≥ 3 veces el canto" : "luz < 3 veces el canto: viga de gran canto (9.7)"} : null)},
        }},
      {id: "peralte", tema: "Peralte mínimo para no calcular deflexiones",
        normas: {
          "E.060": {...TABLA_91, dice: "Peralte mínimo de vigas: ℓ/16 simplemente apoyadas, ℓ/18,5 con un extremo continuo, ℓ/21 con ambos extremos continuos, ℓ/8 en voladizo.", revisa: porLuz([16, 18.5, 21, 8], "h")},
          "ACI 318": {...ACI_931, dice: "Altura mínima de vigas (concreto de peso normal, fy = 420 MPa): ℓ/16 simplemente apoyada, ℓ/18.5 con un extremo continuo, ℓ/21 con ambos extremos continuos, ℓ/8 en voladizo.", revisa: porLuz([16, 18.5, 21, 8], "h")},
          EC2: {...EC2_74, dice: DICE_EC2_74, revisa: ec2LuzCanto},
        }},
      {id: "aceroMinimo", tema: "Acero longitudinal mínimo y máximo",
        normas: {
          "E.060": {art: "E.060 10.5.2 y 21.5.2.1", dice: "Área mínima a tracción en secciones rectangulares: As mín = 0,22 √f'c bw d / fy. En vigas de pórticos, refuerzo continuo en toda la longitud con dos barras arriba y dos abajo como mínimo.",
            prueba: {ancla: "^ *10\\.5\\.2", frases: ["rea m.nima de refuerzo por tracci.n", "0, ?22"]}},
          "ACI 318": {art: "ACI 318-14 9.6.1.2 y 18.6.3.1", dice: "As mín es el mayor de 0.25 √f'c bw d / fy y 1.4 bw d / fy (9.6.1.2). En pórticos especiales, al menos dos barras continuas arriba y abajo y cuantía no mayor de 0.025 (18.6.3.1).",
            prueba: {ancla: "^18\\.6\\.3\\.1 ", frases: ["al menos dos barras continuas", "no debe exceder 0\\.025"]},
            revisa: (m) => maximo(m.cuantia, 0.025, "cuantía", pct)},
          EC2: {art: "EN 1992-1-1 9.2.1.1", dice: "As,mín recomendado = 0,26 (fctm / fyk) bt d, no menor de 0,0013 bt d; As,máx recomendado = 0,04 Ac fuera de los empalmes.",
            prueba: {ancla: "^9\\.2\\.1\\.1 Minimum and maximum", frases: ["not less than O,0013btd", "O,04Ac"]},
            revisa: (m) => entre(m.cuantia, 0.0013, 0.04, "cuantía")},
        }},
      {id: "estribos", tema: "Estribos",
        normas: {
          "E.060": {art: "E.060 21.5.3 y 11.5.5.1", dice: "Estribos cerrados de confinamiento en los extremos, el primero a no más de 50 mm de la cara del apoyo, con separación que no exceda d/4, 8 diámetros de la barra longitudinal menor, 24 diámetros del estribo ni 300 mm. Fuera de esa zona, d/2; y en general el refuerzo de cortante no se separa más de d/2 ni de 600 mm (11.5.5.1).",
            prueba: {ancla: "^ *11\\.5\\.5\\.1", frases: ["no debe exceder de d/2", "600 mm"]},
            revisa: (m) => (num(m.d ?? m.h) !== null ? juntar(maximo(m.separacionConfinada, Math.min((m.d ?? m.h - 0.06) / 4, 8 * (num(m.db) ?? 0.0159), 0.3), "separación en confinamiento"), maximo(m.separacionCentral, Math.min((m.d ?? m.h - 0.06) / 2, 0.6), "separación central")) : null)},
          "ACI 318": {art: "ACI 318-14 18.6.4.4 y 18.6.4.6", dice: "Primer estribo cerrado a no más de 50 mm de la cara de la columna; separación no mayor que el menor de d/4, seis veces el diámetro de las barras principales más pequeñas y 150 mm. Donde no se requieren estribos de confinamiento, estribos con ganchos sísmicos a no más de d/2.",
            prueba: {ancla: "^18\\.6\\.4\\.4 ", frases: ["no m.s de 50 mm de la cara de la columna", "Seis veces el di.metro", "\\(c\\) 150 mm"]},
            revisa: (m) => (num(m.d ?? m.h) !== null ? juntar(maximo(m.separacionConfinada, Math.min((m.d ?? m.h - 0.06) / 4, 6 * (num(m.db) ?? 0.0159), 0.15), "separación en confinamiento"), maximo(m.separacionCentral, (m.d ?? m.h - 0.06) / 2, "separación central")) : null)},
          EC2: {art: "EN 1992-1-1 9.2.2 (6)", dice: "Separación longitudinal máxima recomendada de la armadura de cortante: 0,75 d (1 + cot α); con estribos verticales, 0,75 d.",
            prueba: {ancla: "^9\\.2\\.2 Shear reinforcement", frases: ["0,75d \\(1 \\+ cot a ?\\)"]},
            revisa: (m) => (num(m.d ?? m.h) !== null ? maximo(m.separacionCentral, 0.75 * (m.d ?? m.h - 0.06), "separación") : null)},
        }},
      recubrimiento(0.04, 0.04),
    ],
  },

  losaAligerada: {
    titulo: "Losa aligerada (nervada en una dirección)", claves: /aligerad|nervad|vigueta/i,
    requisitos: [
      {id: "nervaduras", tema: "Geometría de las viguetas",
        normas: {
          "E.060": {art: "E.060 8.11", dice: "El ancho de las nervaduras no debe ser menor de 100 mm, su altura no mayor de 3,5 veces su ancho mínimo y el espaciamiento libre entre ellas no debe exceder de 750 mm.",
            prueba: {ancla: "^ *8\\.11\\.2", frases: ["no debe ser menor de 100 mm", "3,5 veces su ancho m.nimo", "750 mm"]},
            revisa: (m) => juntar(minimo(m.anchoVigueta, 0.1, "ancho de vigueta"), num(m.anchoVigueta) !== null ? maximo(m.alturaVigueta, 3.5 * m.anchoVigueta, "altura de vigueta") : null, maximo(m.separacionLibre, 0.75, "separación libre"))},
          "ACI 318": {art: "ACI 318-14 9.8.1.2 a 9.8.1.4", dice: "El ancho de las nervaduras no debe ser menor de 100 mm en toda su altura, la altura total no mayor de 3.5 veces su ancho mínimo y el espaciamiento libre no debe exceder de 750 mm.",
            prueba: {ancla: "^9\\.8\\.1\\.2 ", frases: ["menor de 100 mm", "3\\.5 veces su ancho m.nimo", "exceder de 750 mm"]},
            revisa: (m) => juntar(minimo(m.anchoVigueta, 0.1, "ancho de vigueta"), num(m.anchoVigueta) !== null ? maximo(m.alturaVigueta, 3.5 * m.anchoVigueta, "altura de vigueta") : null, maximo(m.separacionLibre, 0.75, "separación libre"))},
          EC2: {art: "EN 1992-1-1 5.3.1 (6)", dice: "Una losa nervada se analiza como losa (sin tratar los nervios por separado) si: la separación de nervios no excede 1500 mm, el canto del nervio bajo el ala no excede 4 veces su ancho, y el ala tiene al menos 1/10 de la distancia libre entre nervios o 50 mm.",
            prueba: {ancla: "^5\\.3\\.1 Structural models", frases: ["rib spacing does not exceed 1500 mm", "does not exceed 4 times its width", "50 mm"]},
            revisa: (m) => juntar(num(m.anchoVigueta) !== null ? maximo(m.alturaVigueta, 4 * m.anchoVigueta, "canto del nervio") : null, num(m.separacionLibre) !== null ? minimo(m.losita, Math.max(m.separacionLibre / 10, 0.05), "ala") : null)},
        }},
      {id: "espesor", tema: "Espesor mínimo para no calcular deflexiones",
        normas: {
          "E.060": {...TABLA_91, dice: "Losas nervadas en una dirección (aligerados): ℓ/16 simplemente apoyadas, ℓ/18,5 con un extremo continuo, ℓ/21 con ambos extremos continuos, ℓ/8 en voladizo.", revisa: porLuz([16, 18.5, 21, 8], "espesor")},
          "ACI 318": {...ACI_931, dice: "Las viguetas siguen la altura mínima de vigas: ℓ/16 simplemente apoyadas, ℓ/18.5 con un extremo continuo, ℓ/21 con ambos extremos continuos, ℓ/8 en voladizo (fy = 420 MPa).", revisa: porLuz([16, 18.5, 21, 8], "espesor")},
          EC2: {...EC2_74, dice: DICE_EC2_74, revisa: ec2LuzCanto},
        }},
      TEMPERATURA,
      recubrimiento(0.02, 0.02),
    ],
  },

  losaMaciza: {
    titulo: "Losa maciza", claves: /maciza/i,
    requisitos: [
      {id: "espesor", tema: "Espesor mínimo para no calcular deflexiones",
        normas: {
          "E.060": {...TABLA_91, dice: "Losas macizas en una dirección: ℓ/20 simplemente apoyadas, ℓ/24 con un extremo continuo, ℓ/28 con ambos extremos continuos, ℓ/10 en voladizo.", revisa: porLuz([20, 24, 28, 10], "espesor")},
          "ACI 318": {art: "ACI 318-14 Tabla 7.3.1.1", dice: "Espesor mínimo de losas macizas en una dirección (fy = 420 MPa): ℓ/20 simplemente apoyadas, ℓ/24 con un extremo continuo, ℓ/28 con ambos extremos continuos, ℓ/10 en voladizo.",
            prueba: {ancla: "^Tabla 7\\.3\\.1\\.1", frases: ["losas en una direcci.n macizas", "Simplemente apoyadas 20", "continuos 28", "voladizo 10"]},
            revisa: porLuz([20, 24, 28, 10], "espesor")},
          EC2: {...EC2_74, dice: `${DICE_EC2_74} Es losa el elemento cuya dimensión menor en planta no es menor que 5 veces su espesor (5.3.1 (4)).`, revisa: ec2LuzCanto},
        }},
      TEMPERATURA,
      recubrimiento(0.02, 0.02),
    ],
  },

  zapata: {
    titulo: "Zapatas y platea", claves: /zapata|platea|ciment/i,
    requisitos: [
      {id: "peralte", tema: "Peralte mínimo",
        normas: {
          "E.060": {art: "E.060 15.7", dice: "La altura de las zapatas, medida sobre el refuerzo inferior, no debe ser menor de 300 mm en zapatas apoyadas sobre el suelo ni de 400 mm sobre pilotes.",
            prueba: {ancla: "^ *15\\.7 ", frases: ["medida sobre el refuerzo inferior no debe ser menor de 300"]},
            revisa: (m) => (num(m.hz) !== null ? minimo(m.hz - (num(m.recubrimiento) ?? 0.075) - 0.02, 0.3, "altura sobre el refuerzo inferior") : null)},
          "ACI 318": {art: "ACI 318-14 13.3.1.2", dice: "La altura total de la cimentación debe ser tal que la altura efectiva del refuerzo inferior sea al menos 150 mm.",
            prueba: {ancla: "^13\\.3\\.1\\.2 ", frases: ["altura efectiva del refuerzo inferior sea al menos 150 mm"]},
            revisa: (m) => (num(m.hz) !== null ? minimo(m.hz - (num(m.recubrimiento) ?? 0.075) - 0.02, 0.15, "altura efectiva") : null)},
          EC2: {art: "EN 1992-1-1 9.8.2.1 (1)", dice: "La armadura principal de la zapata se ancla según 8.4 y 8.5 y tiene un diámetro mínimo recomendado de 8 mm. El texto leído no fija un canto mínimo: lo dan el punzonamiento y el anclaje.",
            prueba: {ancla: "^9\\.8\\.2\\.1 General", frases: ["minimum bar diameter", "Bmm|8 ?mm"]}},
        }},
      recubrimiento(0.07, 0.075, 0.04),
    ],
  },

  muro: {
    titulo: "Muros de corte y placas", claves: /muro|placa/i,
    requisitos: [
      {id: "espesor", tema: "Espesor mínimo",
        normas: {
          "E.060": {art: "E.060 21.9.3.2", dice: "El espesor del alma de los muros de corte no debe ser menor de 1/25 de la altura entre elementos que le den apoyo lateral ni de 150 mm (100 mm en muros de ductilidad limitada).",
            prueba: {ancla: "^ *21\\.9\\.3\\.2", frases: ["1/25 de la altura", "ni menor de 150 mm"]},
            revisa: (m) => minimo(m.t, Math.max(0.15, (num(m.altura) ?? 0) / 25), "espesor")},
          "ACI 318": {art: "ACI 318-14 Tabla 11.3.1.1", dice: "Muro de carga: el mayor de 100 mm y 1/25 de la menor entre la altura y la longitud no apoyadas; muros exteriores de sótanos y cimentaciones: 190 mm.",
            prueba: {ancla: "^Tabla 11\\.3\\.1\\.1", frases: ["100 mm", "1/25 de la menor entre la altura y la longitud", "190 mm"]},
            revisa: (m) => minimo(m.t, Math.max(0.1, (num(m.altura) ?? 0) / 25), "espesor")},
          EC2: {art: "EN 1992-1-1 9.6.1 (1)", dice: "Las reglas de muros valen para elementos con longitud de 4 o más veces su espesor. El texto leído no fija un espesor mínimo.",
            prueba: {ancla: "^9\\.6\\.1 General", frases: ["length to thickness ratio of 4 or more"]}},
        }},
      {id: "cuantias", tema: "Cuantías mínimas horizontal y vertical",
        normas: {
          "E.060": {art: "E.060 11.10.10.2 y 11.10.10.3", dice: "La cuantía horizontal por cortante no debe ser menor que 0,0025, con espaciamiento no mayor que tres veces el espesor del muro ni que 400 mm; la vertical sale de la ecuación del artículo y tampoco menor que 0,0025.",
            prueba: {ancla: "^ *11\\.10\\.10\\.2", frases: ["no debe ser menor que 0,0025", "tres veces el espesor del muro ni de 400 mm"]},
            revisa: (m) => juntar(minimo(m.cuantiaHorizontal, 0.0025, "cuantía horizontal", pct), minimo(m.cuantiaVertical, 0.0025, "cuantía vertical", pct), num(m.t) !== null ? maximo(m.separacion, Math.min(3 * m.t, 0.4), "separación") : null)},
          "ACI 318": {art: "ACI 318-14 18.10.2.1 y Tabla 11.6.1", dice: "En muros estructurales especiales las cuantías distribuidas en el alma no deben ser menores que 0.0025 (se pueden reducir a las de 11.6 si el cortante es bajo). Mínimos generales con cortante bajo (Tabla 11.6.1), barras corrugadas hasta No. 16 y fy ≥ 420 MPa: 0.0012 longitudinal y 0.0020 horizontal.",
            prueba: {ancla: "^18\\.10\\.2\\.1 Las", frases: ["muros estructurales no deben ser menores que 0\\.0025"]},
            revisa: (m) => juntar(minimo(m.cuantiaHorizontal, 0.0025, "cuantía horizontal", pct), minimo(m.cuantiaVertical, 0.0025, "cuantía vertical", pct))},
          EC2: {art: "EN 1992-1-1 9.6.2 y 9.6.3", dice: "Armadura vertical entre 0,002 Ac y 0,04 Ac (recomendado), con barras a no más de 3 veces el espesor ni 400 mm. Armadura horizontal en cada cara no menor que el 25 % de la vertical ni que 0,001 Ac, con barras a no más de 400 mm.",
            prueba: {ancla: "^9\\.6\\.2 Vertical", frases: ["0,002 Ac", "3 times the wall thickness", "25% of the vertical reinforcement or 0,001 Ac", "not be greater than 400 mm"]},
            revisa: (m) => juntar(num(m.cuantiaVertical) !== null ? entre(m.cuantiaVertical, 0.002, 0.04, "cuantía vertical") : null, num(m.cuantiaVertical) !== null ? minimo(m.cuantiaHorizontal, Math.max(0.25 * m.cuantiaVertical, 0.001), "cuantía horizontal", pct) : null, num(m.t) !== null ? maximo(m.separacion, Math.min(3 * m.t, 0.4), "separación") : null)},
        }},
      {id: "capas", tema: "Refuerzo en dos capas",
        normas: {
          "E.060": {art: "E.060 11.10.10.5", dice: "Cuando el espesor del muro es mayor que 200 mm, el refuerzo horizontal y vertical por cortante se distribuye en las dos caras.",
            prueba: {ancla: "^ *11\\.10\\.10\\.5", frases: ["mayor que 200 mm", "dos caras del muro"]},
            revisa: (m) => (num(m.t) !== null && num(m.capas) !== null ? {cumple: m.t <= 0.2 + 1e-9 || m.capas >= 2, texto: m.t > 0.2 ? `espesor ${mm(m.t)} > 200 mm: ${m.capas >= 2 ? "lleva" : "debe llevar"} dos capas` : "espesor ≤ 200 mm: puede ir en una capa"} : null)},
          "ACI 318": {art: "ACI 318-14 11.7.2.3", dice: "Los muros con espesor mayor de 250 mm (salvo sótanos y muros de contención en voladizo) llevan el refuerzo de cada dirección en dos capas paralelas a las caras.",
            prueba: {ancla: "^11\\.7\\.2\\.3 ", frases: ["h mayor de 250 mm", "dos capas paralelas"]},
            revisa: (m) => (num(m.t) !== null && num(m.capas) !== null ? {cumple: m.t <= 0.25 + 1e-9 || m.capas >= 2, texto: m.t > 0.25 ? `espesor ${mm(m.t)} > 250 mm: ${m.capas >= 2 ? "lleva" : "debe llevar"} dos capas` : "espesor ≤ 250 mm: puede ir en una capa"} : null)},
          EC2: {art: "EN 1992-1-1 9.6.2 (2) y 9.6.3 (1)", dice: "Si gobierna el mínimo, la mitad de la armadura vertical va en cada cara; la horizontal se coloca en cada superficie.",
            prueba: {ancla: "^9\\.6\\.2 Vertical", frases: ["half of this area should", "located at each face", "provided at each surface"]},
            revisa: (m) => (num(m.capas) !== null ? {cumple: m.capas >= 2, texto: m.capas >= 2 ? "armadura en las dos caras" : "debe ir en las dos caras"} : null)},
        }},
      recubrimiento(0.02, 0.02),
    ],
  },

  general: {
    titulo: "Materiales y combinaciones de carga", claves: /combinaci|material|concreto|hormig|f'?c|carga/i,
    requisitos: [
      {id: "concreto", tema: "Resistencia mínima del concreto",
        normas: {
          "E.060": {art: "E.060 21.3.2.1", dice: "En elementos resistentes a sismo f'c no debe ser menor que 21 MPa.",
            prueba: {ancla: "^ *21\\.3\\.2\\.1", frases: ["no debe ser menor que", "21 MPa"]},
            revisa: (m) => minimo(m.fcMPa, 21, "f'c", (x) => `${x} MPa`)},
          "ACI 318": {art: "ACI 318-14 Tabla 19.2.1.1", dice: "f'c mínimo: 17 MPa en general; 21 MPa en pórticos especiales resistentes a momentos y muros estructurales especiales.",
            prueba: {ancla: "^Tabla 19\\.2\\.1\\.1", frases: ["General Peso normal y liviano 17", "muros estructurales especiales Peso normal 21"]},
            revisa: (m) => minimo(m.fcMPa, 21, "f'c", (x) => `${x} MPa`)},
          EC2: {sinLeer: "No leí en la EN 1992-1-1 un mínimo general de resistencia; para sismo lo fija la EN 1998-1, que no he leído."},
        }},
      {id: "combinaciones", tema: "Combinaciones de carga",
        normas: {
          "E.060": {art: "E.060 9.2.1 y 9.2.3", dice: "U = 1,4 CM + 1,7 CV; con sismo U = 1,25 (CM + CV) ± CS y U = 0,9 CM ± CS.",
            prueba: {ancla: "^ *9\\.2\\.1", frases: ["cargas muertas \\(CM\\) y cargas vivas \\(CV\\)", "1,4 CM \\+ 1,7 CV"]}},
          "ACI 318": {art: "ACI 318-14 Tabla 5.3.1", dice: "U = 1.4D; U = 1.2D + 1.6L + 0.5(Lr ó S ó R); con sismo U = 1.2D + 1.0E + 1.0L + 0.2S y U = 0.9D + 1.0E.",
            prueba: {ancla: "^Tabla 5\\.3\\.1", frases: ["Combinaciones de carga", "\\(5\\.3\\.1a\\)", "\\(5\\.3\\.1e\\)"]}},
          EC2: {sinLeer: "Las combinaciones europeas están en la EN 1990 (y los coeficientes sísmicos en la EN 1998-1), que no he leído."},
        }},
    ],
  },
};

const ALIAS_ELEMENTO = [
  [/vigueta|aligerad|nervad/i, "losaAligerada"], [/maciza/i, "losaMaciza"], [/losa/i, "losaAligerada"],
  [/column/i, "columna"], [/muro|placa/i, "muro"], [/zapata|platea|ciment/i, "zapata"], [/viga/i, "viga"],
  [/combinaci|material|concreto|hormig|f'?c\b|carga/i, "general"],
];
export const elementoDe = (texto) => {
  const t = String(texto ?? "").trim();
  if (ELEMENTOS[t]) return t;
  return ALIAS_ELEMENTO.find(([re]) => re.test(t))?.[1] ?? null;
};

// Requisitos de un elemento en un reglamento: [{id, tema, art, dice} | {id, tema, sinLeer}].
export function normaDeElemento(elemento, codigo = "E.060") {
  const e = ELEMENTOS[elemento];
  if (!e || !CODIGOS[codigo]) return [];
  return e.requisitos.map((r) => {
    const n = r.normas[codigo];
    return n?.art ? {id: r.id, tema: r.tema, art: n.art, dice: n.dice} : {id: r.id, tema: r.tema, sinLeer: n?.sinLeer ?? "No tengo ese artículo leído."};
  });
}

// Los tres reglamentos lado a lado para un elemento.
export function comparativo(elemento) {
  const e = ELEMENTOS[elemento];
  if (!e) return [];
  return e.requisitos.map((r) => ({id: r.id, tema: r.tema, normas: Object.fromEntries(Object.keys(CODIGOS).map((c) => {
    const n = r.normas[c];
    return [c, n?.art ? {art: n.art, dice: n.dice} : {sinLeer: n?.sinLeer ?? "No tengo ese artículo leído."}];
  }))}));
}

// Revisa las medidas de un elemento contra un reglamento. Cada punto: cumple true/false, o null si
// falta el dato o el reglamento no da un límite comprobable (se dice, no se asume).
export function verificarElemento(elemento, medidas = {}, codigo = "E.060") {
  const e = ELEMENTOS[elemento];
  if (!e || !CODIGOS[codigo]) return [];
  return e.requisitos.map((r) => {
    const n = r.normas[codigo];
    if (!n?.art) return {id: r.id, tema: r.tema, cumple: null, texto: n?.sinLeer ?? "Sin artículo leído."};
    const v = n.revisa?.(medidas) ?? null;
    return {id: r.id, tema: r.tema, art: n.art, cumple: v ? v.cumple : null, texto: v ? v.texto : "sin dato para comprobarlo", dice: n.dice};
  });
}

// Texto para el chat: lo que pide un reglamento (o los tres) para un elemento.
export function textoNorma(elemento, codigo = null) {
  const e = ELEMENTOS[elemento];
  if (!e) return "";
  const codigos = codigo ? [codigo] : Object.keys(CODIGOS);
  const lineas = [`${e.titulo}:`];
  for (const r of e.requisitos) {
    lineas.push(`• ${r.tema}`);
    for (const c of codigos) {
      const n = r.normas[c];
      lineas.push(n?.art ? `   – ${n.art}: ${n.dice}` : `   – ${CODIGOS[c].nombre}: ${n?.sinLeer ?? "no tengo ese artículo leído."}`);
    }
  }
  for (const c of codigos) if (c !== "E.060") lineas.push(`Nota ${c}: ${CODIGOS[c].aviso}`);
  return lineas.join("\n");
}

// Todas las citas con su huella, para volver a comprobarlas contra los textos.
export function citasPorComprobar() {
  const vistas = new Map();
  for (const [elemento, e] of Object.entries(ELEMENTOS)) {
    for (const r of e.requisitos) {
      for (const [codigo, n] of Object.entries(r.normas)) {
        if (!n?.art) continue;
        const k = `${codigo}|${n.art}`;
        if (!vistas.has(k)) vistas.set(k, {codigo, texto: CODIGOS[codigo].texto, art: n.art, prueba: n.prueba ?? null, elementos: []});
        vistas.get(k).elementos.push(`${elemento}.${r.id}`);
      }
    }
  }
  return [...vistas.values()];
}

// Resumen para la memoria del motor de IA.
export function resumenNormasPorElemento() {
  const n = citasPorComprobar();
  const cuenta = (c) => n.filter((x) => x.codigo === c).length;
  return [
    "### Normativa por elemento en tres reglamentos (herramienta norma_elemento)",
    `- Tengo leídos en el texto ${cuenta("E.060")} artículos de la E.060, ${cuenta("ACI 318")} del ACI 318S-14 y ${cuenta("EC2")} de la EN 1992-1-1:2004 para columnas, vigas, losa aligerada, losa maciza, zapatas/platea, muros/placas y materiales/combinaciones.`,
    "- Si preguntan qué pide una norma para un elemento, o la diferencia entre E.060, ACI y Eurocódigo, usa norma_elemento: no cites artículos de memoria. Si la herramienta dice que un artículo no está leído, dilo así.",
    `- ACI: ${CODIGOS["ACI 318"].aviso}`,
    `- Eurocódigo: ${CODIGOS.EC2.aviso}`,
    "- El diseño del agente sigue la E.060 (Perú). ACI y Eurocódigo sirven para comparar y revisar medidas; no se mezclan dos reglamentos en un mismo diseño.",
  ].join("\n");
}
