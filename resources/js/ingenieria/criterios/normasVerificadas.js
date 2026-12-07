// Citas verificadas contra el texto de la norma (no de memoria ni de resúmenes): artículo, lo que dice
// y de qué copia del texto sale. Verificado el 27/11/2026 leyendo los PDF guardados en
// storage/app/private/normas/ (privado, fuera de git):
//   - E.060 Concreto Armado, DS 010-2009-VIVIENDA: copia publicada en gob.pe (Municipalidad de Santa
//     María del Mar, colección "Reglamento Nacional de Edificaciones – licencia de edificación").
//   - E.050 Suelos y Cimentaciones: copia publicada en el mismo sitio de gob.pe; el documento no indica
//     si es la versión 2006 o la modificada por la RM 406-2018-VIVIENDA: confirmar la numeración.
//   - E.030-2018 (tablas 5 y 11): docs/agentes/normativas-estructurales.md, tabla 1.2.
// La E.060-2019 que circula en internet es una PROPUESTA de SENCICO, no la norma vigente: no se usa.

export const FUENTE_TEXTO = {
  "E.060": "E.060 DS 010-2009-VIVIENDA (texto publicado en gob.pe)",
  "E.050": "E.050 (texto publicado en gob.pe; versión del documento por confirmar)",
  "E.030": "E.030-2018 (RM 355-2018-VIVIENDA), tablas verificadas en el estudio de normativa del agente",
  "E.070": "E.070 DS 011-2006-VIVIENDA (texto guardado en storage/app/private/normas/e070-2006)",
};

// clave → {norma, dice}
export const VERIFICADAS = {
  planos: {norma: "E.060 1.2.4", dice: "Los planos del proyecto estructural deben contener como mínimo: normas empleadas, cargas vivas, f'c, tipo de acero, tamaño, localización y refuerzo de todos los elementos estructurales, detalles de anclajes y empalmes y las juntas de separación."},
  firma: {norma: "E.060 1.2.1.2", dice: "Los cálculos, planos, detalles y especificaciones deben llevar la firma de un Ingeniero Civil Colegiado, único autorizado a aprobar modificaciones."},
  recubrimientos: {norma: "E.060 7.7.1", dice: "Recubrimiento mínimo: 70 mm en concreto colocado contra el suelo; 40 mm en vigas y columnas; 20 mm en losas y viguetas (barras de 1 3/8\" y menores)."},
  ganchos: {norma: "E.060 7.1", dice: "Gancho estándar: doblez de 180° más 4 db (≥ 65 mm) o doblez de 90° más 12 db."},
  combinaciones: {norma: "E.060 9.2.1 y 9.2.3", dice: "U = 1.4 CM + 1.7 CV; con sismo U = 1.25 (CM + CV) ± CS y U = 0.9 CM ± CS."},
  espesorAligerado: {norma: "E.060 9.6.2.1 y Tabla 9.1", dice: "Peralte mínimo para no verificar deflexiones: vigas y losas nervadas (aligerados) ℓ/16 simplemente apoyadas, ℓ/18.5 con un extremo continuo, ℓ/21 con ambos extremos continuos, ℓ/8 en voladizo; losas macizas ℓ/20, ℓ/24, ℓ/28 y ℓ/10."},
  columnasPorticos: {norma: "E.060 21.6.1.2 y 21.6.1.3", dice: "En columnas de pórticos (Pu > 0.1 f'c Ag), la dimensión menor no debe ser menor de 250 mm y la relación entre la dimensión menor y la perpendicular no debe ser menor que 0.25."},
  cuantiaColumnas: {norma: "E.060 10.9.1", dice: "El refuerzo longitudinal de columnas no debe ser menor que 0.01 ni mayor que 0.06 de Ag."},
  desarrollo: {norma: "E.060 12.2", dice: "Longitud de desarrollo de barras corrugadas."},
  empalmes: {norma: "E.060 12.15", dice: "Empalmes de barras corrugadas a tracción."},
  concretoSismico: {norma: "E.060 21.3.2.1", dice: "En elementos resistentes a sismo, f'c no debe ser menor que 21 MPa (≈ 210 kg/cm²)."},
  // Leídas el 07/12/2026 en el texto de la E.060 (norma.utf8.txt y raw.utf8.txt) y de la E.070.
  concretoMinimo: {norma: "E.060 9.4.1", dice: "Para el concreto estructural, f'c no debe ser inferior a 17 MPa, salvo para concreto estructural simple; no se establece un valor máximo salvo que lo restrinja otra disposición (21.3.2)."},
  concretoSismicoMaximo: {norma: "E.060 21.3.2.2", dice: "En elementos resistentes a sismo, f'c no debe ser mayor que 55 MPa."},
  alcanceCapitulo21: {norma: "E.060 21.2.9 y 21.2.10", dice: "El capítulo 21 se aplica a los diafragmas estructurales (21.11) y a las cimentaciones (21.12) de los edificios de cualquier sistema resistente a fuerzas laterales."},
  capitulo21NoObligatorio: {norma: "E.060 21.2.11", dice: "Las disposiciones del capítulo 21 no son obligatorias para los edificios de categoría C y D (edificaciones comunes y menores) ubicados en la Zona Sísmica 1 de la E.030."},
  cuantiaTemperatura: {norma: "E.060 9.7.2", dice: "Armadura por retracción y temperatura en losas: 0,0025 con barras lisas; 0,0020 con barras corrugadas de fy < 420 MPa; 0,0018 con barras corrugadas o malla electrosoldada de fy ≥ 420 MPa (sobre el área total de concreto)."},
  aceroMaximo: {norma: "E.060 9.5.1", dice: "Los valores de fy y fyt usados en los cálculos de diseño no deben exceder de 550 MPa (salvo preesforzado, espirales y refuerzo por cortante y torsión)."},
  concretoConfinamiento: {norma: "E.070 9.1 y 20.1 f)", dice: "El concreto de los elementos de confinamiento tendrá f'c ≥ 17.15 MPa (175 kg/cm²)."},
  recubrimientoConfinamiento: {norma: "E.070 11.10", dice: "El recubrimiento mínimo de la armadura de los confinamientos (medido al estribo) será 2 cm con muros tarrajeados y 3 cm con muros caravista."},
  aceroSismico: {norma: "E.060 21.3.3", dice: "El refuerzo de elementos con responsabilidad sísmica es corrugado ASTM A706M; se permite ASTM A615M grados 280 y 420 si cumple las condiciones del artículo."},
  anchoVigas: {norma: "E.060 21.5.1.3", dice: "En vigas de pórticos el ancho bw no debe ser menor de 0.25 veces el peralte ni de 250 mm."},
  aceroVigas: {norma: "E.060 21.5.2.1", dice: "Refuerzo continuo a todo lo largo de la viga: 2 barras arriba y 2 abajo como mínimo."},
  empalmesVigas: {norma: "E.060 21.5.2.3", dice: "No se empalma por traslape dentro de los nudos ni a menos de dos veces el peralte de la cara del nudo."},
  estribosVigas: {norma: "E.060 21.5.3", dice: "Estribos cerrados de confinamiento en 2h desde la cara del apoyo; el primero a no más de 50 mm; separación ≤ d/4, 8 db, 24 de y 300 mm; fuera de esa zona ≤ d/2 (21.5.3.4)."},
  estribosColumnas: {norma: "E.060 21.6.4", dice: "Confinamiento de columnas con separación no mayor que la menor de: un tercio de la dimensión mínima, 6 veces el diámetro longitudinal y 100 mm (21.6.4.2); fuera de esa zona ≤ 10 db y 250 mm (21.6.4.5)."},
  ems: {norma: "E.050 art. 3 y 12", dice: "El EMS es obligatorio en los casos del art. 3 y su informe da las condiciones de cimentación (art. 12)."},
  profundidad: {norma: "E.050 art. 19", dice: "La profundidad de cimentación la define el profesional del EMS y no debe ser menor de 0.80 m en zapatas y cimientos corridos; la platea es una losa rígida armada en dos direcciones con viga perimetral a 0.40 m como mínimo."},
  presionAdmisible: {norma: "E.050 art. 17", dice: "La presión admisible depende de la profundidad, las dimensiones de la cimentación y el suelo de la zona activa."},
  deriva: {norma: "E.030-2018 tabla 11", dice: "Distorsión máxima de entrepiso 0.007 en concreto armado."},
  categoriaU: {norma: "E.030-2018 tabla 5", dice: "Factor de uso U: 1.5 (A1, A2), 1.3 (B), 1.0 (C)."},
};

export const fuenteDeCita = (norma) => FUENTE_TEXTO[Object.keys(FUENTE_TEXTO).find((k) => String(norma).startsWith(k))] ?? null;
