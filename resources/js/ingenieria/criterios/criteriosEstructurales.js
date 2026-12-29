// Criterios de diseño y dibujo de estructuras que usa el Agente Predim, tomados de
// los expedientes de referencia (storage/app/private/entrenamiento/estructuras/, fuera de git). Cada valor dice de dónde
// sale. Al estudiar más módulos (3, 09…) se comparan aquí y se ajustan.
//
// Ver docs/agentes/criterios-estructuras.md.

export const CRITERIOS = {
  referencia: "Módulo de referencia XIV (láminas E-64 cimentación/aligerado y E-65 pórticos)",

  // f'c, fy y recubrimientos son valores POR DEFECTO del despacho: el ingeniero los corrige por
  // proyecto en el chat (criterios/materiales.js valida el rango con su artículo y los aplica).
  concreto: {
    columnas: 210,              // kg/cm² — cuadro de columnas
    vigas: 210,                 // kg/cm² — detalle de canaleta y vigas
    losa: 210,                  // kg/cm² — "CONCRETO EN LOSAS ALIGERADAS F'C=210" (planilla de metrados)
    cimentacion: 210,           // kg/cm² — "CONCRETO EN LOSA DE CIMENTACION / ZAPATAS F'C=210" (planilla) y especificaciones
    columnetas: 175,            // kg/cm² — cuadro de columnetas
    cimientoCorrido: "Concreto ciclópeo f'c=100 kg/cm² + 30% PG",
    sobrecimiento: "Concreto f'c=140 kg/cm² + 25% PM",   // pórtico 8-8 "SC f'c=140kg/cm2+25%PM"
    falsaZapata: "Falsa zapata f'c=100 kg/cm²",
  },

  // "Acero ASTM A615 - G60, fy=4200 kg/cm²" (especificaciones técnicas de las láminas del despacho).
  acero: {fy: 4200, norma: "ASTM A615 - G60"},

  // Platea, zapatas y vigas de cimentación: "RECUBRIMIENTO 7.5 cm" del corte de zapata y de las
  // especificaciones (E.060 7.7.1 pide 70 mm contra el suelo).
  cimentacion: {recubrimiento: 0.075},

  terreno: {
    relleno: "Terreno natural compactado al 95% M.D.S. según Próctor modificado",
    npt: 0.15,                  // m — N.P.T. = +0.15 (cortes 1-1, 2-2, 3-3)
    ntn: 0,                     // m — N.T.N. = +0.00
  },

  cimientoCorrido: {
    // m — cota de ancho bajo el cimiento en los cortes 1-1, 2-2 y 3-3 del módulo 14 y en los tres
    // del módulo 3: ".40" (verificado en el visor). El ".60" del corte 2-2 es una cota vertical,
    // no el ancho (se había leído mal). El metrado del ingeniero también usa 0.40.
    ancho: 0.4,
    alto: 0.8,                  // m — N.F.C. = -0.80
    sobrecimientoAlto: 0.4,     // m — cota 0.40 en los cortes
  },

  platea: {
    espesor: 0.7,               // m — "ZAPATA CORRIDA Hz = 0.70 m"
    df: 2.0,                    // m — "Df = -2.00 m", "NFZ = -2.00 m"
    malla: 0.2,                 // m — separación de la malla dibujada en planta (≈0.20 en el plano)
    acero: 'Ø3/4" @0.15',       // "Ø3/4\"@15cm SUPERIOR" e "INFERIOR" (llamadas del plano de platea)
    // Los tres expedientes (módulos 3, 09 y 14, suelo S3) usan platea con zapata corrida
    // perimetral: es la cimentación por defecto; "con zapatas" la cambia.
    preferida: true,
  },

  // Zapata corrida bajo placas (con «zapatas»): el rótulo del despacho «ZAPATA CORRIDA Hz = 0.70 m
  // Df = …» (edificio9, Df -5.75; VINCHOS 14, Df -2.00) y «Zapata Corrida 01» (módulos 01 y 06).
  // El ancho no es un criterio: sale de la carga de la placa y del qadm (diseno/zapataCorrida.js).
  zapataCorrida: {rotulo: "ZAPATA CORRIDA", prefijo: "ZC"},

  // Cubierta liviana de gran luz en un nivel (techo autoportante, sin losa): no lleva platea aunque el
  // suelo sea S3. Una zapata corrida por cada línea de columnas que recibe la cubierta, de 3.00 m de
  // ancho mínimo, con la cara exterior al ras de las columnas (planillas de VINCHOS 7, 12 y 13: 3 de 3).
  zapataCubierta: {ancho: 3.0, luzMinima: 10},
  // Hasta esta luz el despacho salva la cubierta con viga de concreto (VINCHOS 11, 12 y 13: 12 a 14 m); en
  // VINCHOS 7 (23.5 m) la salva la estructura metálica. Criterio del despacho, no de norma.
  cubiertaMetalicaDesde: 15,

  // Losa de fondo de la cisterna rotulada en la planta. Medido en los planos del despacho:
  // edificio9 «CORTE A-A DE CISTERNA»: fondo y muros de 0.20 m con «Ø 1/2" @ 0.20» en dos capas y
  // «F'c=280kg/cm2»; VINCHOS 15 «PLANO DE LOSA MACIZA CISTERNA»: «E=20CM Ø1/2"@0.20m» y
  // «f'c=280 Kg/cm², platea de cimentación, cisterna y placas». Norma: E.060 Tabla 4.2 (concreto de
  // baja permeabilidad expuesto al agua: f'c ≥ 28 MPa), 9.7.2 (ρ ≥ 0.0018) y 9.7.3 (s ≤ 3e y 400 mm).
  cisterna: {
    espesor: 0.2,               // m
    fc: 280,                    // kg/cm²
    acero: {barra: '1/2"', sep: 0.2, capas: 2},
    // CORTE A-A de edificio9, medido en el dibujo (1:1 en metros): muros de 0.20 (5.05 exterior y 4.65
    // interior), techo de 0.20 (22940.254 → 22940.454) con la tapa de acceso de 0.60, y la misma malla
    // Ø1/2" @0.20 en dos capas en muros, fondo y techo. Norma de los muros: E.060 14.3.3 (ρh ≥ 0.002,
    // ρv ≥ 0.0015, s ≤ 3t y 400 mm); techo como losa: 9.7.2 y 9.7.3.
    muro: 0.2,                  // m
    techo: 0.2,                 // m
    tapa: 0.6,                  // m — abertura de acceso en el techo
  },

  // Vigas de cimentación (CUADRO DE VIGA DE CIMENTACIÓN de edificio9: VC101…VC105 con sección, acero y
  // estribaje por tipo). Las de 0.40x0.90 llevan «+6Ø3/8"» en las caras laterales (3 por cara, ≈0.19 m):
  // el despacho las pone desde h = 0.90; E.060 9.9.6 las exige con h > 0.90 m a s ≤ 300 mm.
  vigaCimentacion: {
    prefijo: "VC",
    lateral: {desde: 0.9, barra: '3/8"', separacion: 0.2},
  },

  // Escalera (DETALLE DE ESCALERA por tramo). Medido en los detalles del despacho (edificio9 «PLANO
  // DETALLE DE ESCALERA 1..4» y los del módulo de referencia): cimiento de 0.40 x 0.60 bajo el primer
  // contrapaso con su estribo y 6 barras, viga de 0.30 x 0.40 al final de cada descanso, losa con acero
  // en dos capas y las barras CRUZADAS en el quiebre de la losa con el descanso (la de abajo de la losa
  // sigue a la cara de arriba del descanso y al revés), recubrimiento 4 cm. Carga viva de escalera
  // 200 kg/m² (lámina de edificio9: «Escaleras y corredores: 200 kg/m2»).
  escalera: {
    contrapasoMax: 0.175, descanso: 1.2, gargantaMin: 0.15,
    cimiento: {ancho: 0.4, alto: 0.6, barras: 6, barra: '1/2"', estribo: '3/8"'},
    vigaDescanso: {b: 0.3, h: 0.4}, descansoDetalle: 2.0, recubrimiento: 0.04,
    cargaViva: 200,             // kg/m²
    aceroLong: {diametro: '1/2"', separacion: 0.2, kgm: 0.994},
    aceroNeg: {diametro: '3/8"', separacion: 0.2, kgm: 0.56},
    aceroTransv: {diametro: '3/8"', separacion: 0.25, kgm: 0.56},
  },

  columnas: {
    cuantiaMinima: 0.01,        // E.060: 1 % de Ag
    barra: '5/8"', areaBarra: 1.99,
    estribo: '3/8"',
    distribucion: "1@0.05, 9@0.10, Rto.@0.20 C/E",
    recubrimiento: 0.04,        // m
    // Estribos de confinamiento según la sección (cuadros de los módulos 3, 09 y 14):
    // columna T (CT 1.00x0.60) 12@0.10; placas y columnas de 0.50 m o más 10@0.10;
    // columnas menores (L 0.40x0.40) 9@0.10.
    distribucionPorSeccion: (c) => `1@0.05, ${c.prefijo === "CT" ? 12 : c.clase === "placa" || Math.max(c.b, c.h) >= 0.5 ? 10 : 9}@0.10, Rto.@0.20 C/E`,
  },

  // Placas (muros de corte) en el cuadro: núcleos confinados en los extremos y en cada encuentro, y
  // el alma con refuerzo repartido. Criterio del despacho medido en su CUADRO DE PLACA (edificio de
  // 9 pisos): núcleos de Ø5/8" y alma de Ø1/2", varillas a ~0.15 m en cada cara, núcleos de ~0.60 m.
  // Norma: alma con ρ ≥ 0.0025 en las dos direcciones y espaciamiento ≤ 3t y ≤ 0.40 m (E.060
  // 11.10.10.2-4), dos capas si t ≥ 0.20 m (E.060 21.9.4.3), el núcleo de un encuentro entra al menos
  // 0.30 m en el alma (E.060 21.9.7.6 b) y sus estribos van a ≤ 0.25 m (E.060 21.9.7.7 a).
  placas: {
    barraNucleo: '5/8"',
    barraAlma: '1/2"',
    separacion: 0.15,           // m — despacho; cumple ≤ 3t y ≤ 0.40 m (E.060 11.10.10.4)
    nucleo: 0.6,                // m — despacho; ≥ t + 0.30 en los encuentros (E.060 21.9.7.6 b)
    cuantiaAlma: 0.0025,        // E.060 11.10.10.2 y 11.10.10.3
    dosCapasDesde: 0.2,         // m — E.060 21.9.4.3 (a)
  },

  columnetas: {
    estribo: '1/4"',
    distribucion: "1@0.05, 4@0.10, Rto.@0.20 C/E",
    barra: '3/8"',
    recubrimiento: 0.025,       // m
    // Varillas por cara larga: 2 hasta 0.21 m; desde ahí una cada 0.11 m
    // (cuadro de columnetas: 0.20→4, 0.22→6, 0.26→6, 0.65→12 varillas).
    varillasPorCara: (largo) => (largo <= 0.21 ? 2 : Math.floor(largo / 0.11) + 1),
  },


  vigas: {
    ancho: 0.25,
    peraltaMinimo: 0.4,         // V(0.25x0.40)
    estribo: '3/8"',
    distribucion: "1@0.05, 8@0.10, Rto.@0.20 C/E",
    recubrimiento: 0.04,        // "Recubrimiento: 4cm"
    // Especialista, observación del 09/12/2026 (pórtico V-101): «bastones no van, solamente aceros
    // largos». Las corridas cubren el mayor momento de cada sección; bastones solo si así no entran.
    soloCorridas: true,
  },

  aligerado: {
    espesor: 0.2,               // "LOSA ALIGERADA E=20CM"
    separacionViguetas: 0.4,    // vigueta 0.10 + ladrillo 0.30
    alero: 0.6,                 // cotas 0.600 a cada lado (4.921 = 3.726 + 2 x 0.60)
    aceroTemperatura: 'Ø1/4" @0.25',
    recubrimiento: 0.02,        // m — "Vigas chatas, losas aligeradas y macizas: 2 cm" (especificaciones)
    ladrillo: "Ladrillo de techo 0.30x0.30x0.15",
    // Espesor por luz libre (eje a eje menos la viga), como el despacho en los 15 módulos de
    // VINCHOS (0.20 con luces entre ejes de 5.1–5.65 m) y la práctica peruana (h = 0.20 hasta
    // 5.5 m libres; 0.25 hasta 6.5; 0.30 más). Mínimo 0.20 aunque la luz sea chica.
    espesorPorLuzLibre: [[5.5, 0.2], [6.5, 0.25], [Infinity, 0.3]],
    anchoViga: 0.25,
  },

  techo: {
    pendiente: 0.33,            // "PLANCHA DE ALUZINC … TR4 … PTE=33%" (arquitectura, techo); cumbrera +4.12 con alero +3.57
    cobertura: "Cobertura plancha de aluzinc TIPO TR4 e=5mm",
    canaleta: {ancho: 0.2, alto: 0.15}, // detalle de canaleta f'c=210 en los extremos del pórtico
  },

  vanos: {
    alturaPuerta: 2.1,          // m — dintel sobre puertas (criterio usual; la arquitectura no acota el vano)
    alfeizar: 0.9,              // m — alféizar de ventanas
    alturaVentana: 2.1,         // m — viga solera (VSa) sobre ventanas
    dintel: 0.2,                // m — peralte del dintel / VSa
  },

  muro: "Muro de soga de ladrillo King Kong Tipo IV - 9x13x24cm",   // como las especificaciones (formatoDespacho 7) ALBAÑILERÍA)

  dibujo: {
    escalaPlanos: "1/50",       // plantas a 1/50 como el ingeniero (131 de 173 plantas; 1/75 en edificios grandes); detalles a 1/25
    cotasEnCadena: true,        // columna + luz libre + columna, y total entre ejes
  },
};

// Espesor de aligerado para una luz entre ejes (m).
export function espesorPorLuz(luzEntreEjes) {
  const libre = Math.max(0, luzEntreEjes - CRITERIOS.aligerado.anchoViga);
  return CRITERIOS.aligerado.espesorPorLuzLibre.find(([max]) => libre <= max + 1e-9)[1];
}

// Texto de estribos tal como lo escribe el expediente.
export const textoEstribos = (estribo, distribucion, cantidad = 1) => `${cantidad > 1 ? `${cantidad} ` : ""}□ ${estribo}Ø: ${distribucion}`;

// Posiciones de estribos a lo largo de un elemento de largo `largo` (m), desde cada
// extremo según la distribución del expediente ("1@0.05, 9@0.10, Rto.@0.20"):
// el primero a 0.05, luego los de confinamiento, y el resto al centro.
export function posicionesEstribos(distribucion, largo) {
  const tramos = [...String(distribucion).matchAll(/(\d+|Rto\.?)\s*@\s*(\d+(?:\.\d+)?)/gi)].map((m) => ({n: /rto/i.test(m[1]) ? Infinity : Number(m[1]), s: Number(m[2])}));
  const lado = [];
  let x = 0;
  for (const {n, s} of tramos) {
    for (let i = 0; i < n && x + s <= largo / 2 + 1e-9; i++) { x += s; lado.push(x); }
  }
  const todos = [...lado, ...lado.map((p) => largo - p)].filter((p) => p > 0.01 && p < largo - 0.01).sort((a, b) => a - b);
  return todos.filter((p, i) => i === 0 || p - todos[i - 1] > 0.03);
}
