# Criterios de estructuras del Agente Predim

Este documento resume los criterios que usa el agente para pasar de una planta de arquitectura a las láminas de estructuras. Se tomaron de los expedientes de referencia en `storage/app/private/entrenamiento/estructuras/` (fuera de git; ver `scripts/agente/planos.mjs`). El código está en `resources/js/ingenieria/criterios/criteriosEstructurales.js`. Cada valor de este documento corresponde a una entrada de ese archivo.

**Estado:** se aprendieron del módulo XIV (Churubamba), que está completo como primera muestra. La memoria para el modelo de chat está en `docs/agentes/memoria-agente.md`. Faltan contrastar con el módulo 3 (Inicial) y el módulo 09 (Vilcabamba).

## Cómo trabaja el agente

1. **Lee la arquitectura.**
   - Ejes con nombre, incluso inclinados o quebrados.
   - Columnas en los cruces de ejes, aunque estén dentro de bloques o en la capa 0.
   - Columnetas de confinamiento.
   - Muros sobre los ejes.
   - Niveles (N.F.T.).
2. **Copia la plantilla de láminas.** Contiene los detalles estándar del despacho (`public/assets/plantillas/estructuras-laminas.dxf`) y se genera desde el expediente de referencia con `node scripts/agente/generar-plantilla-estructuras.mjs`. No incluye datos del proyecto de referencia: nombre del especialista, CIP, CUI ni entidad.
3. **Genera lo propio del proyecto** y lo encaja en los espacios de la plantilla, a la escala de la lámina (1/25):

| Lámina | Contenido generado |
|---|---|
| E-01 | Plano de cimentación, plano de cimiento corrido, plano de aligerado, cuadro de columnas |
| E-02 | Pórticos de hasta 4 ejes, cuadro de columnas |

## Criterios del módulo XIV

### Concreto

| Elemento | Valor | Origen en el expediente |
|---|---|---|
| Columnas y vigas | f'c = 210 kg/cm² | Cuadro de columnas, detalle de canaleta |
| Columnetas | f'c = 175 kg/cm² | Cuadro de columnetas |
| Cimiento corrido | Ciclópeo f'c = 100 kg/cm² + 30 % PG | Pórticos y especificaciones técnicas |
| Sobrecimiento | Ciclópeo f'c = 100 kg/cm² + 25 % PM | Especificaciones técnicas |
| Falsa zapata | f'c = 100 kg/cm² | Pórticos |

### Cimentación

- **Módulo pequeño (huella menor de 30 m²):** platea con Hz = 0.70 m y Df = −2.00 m, apoyada en una falsa zapata hasta el NFZ. El ingeniero la rotula "ZAPATA CORRIDA Hz = 0.70 m, Df = −2.00 m".
- **Módulo grande:** zapatas aisladas predimensionadas por área tributaria.
- **Cimiento corrido:** 0.60 × 0.80 m como mínimo constructivo, con N.F.C. = −0.80. El ancho crece si la carga del muro lo pide.
- **Niveles:** N.P.T. = +0.15 y N.T.N. = ±0.00. El relleno es terreno natural compactado al 95 % de la MDS (Próctor modificado).

### Columnas

- **Refuerzo longitudinal:** cuantía mínima de 1 % (E.060), en varillas de 5/8" y en número par. Resultado en el módulo XIV:
  - C1 (L 0.40 × 0.40 × 0.25): 8Ø5/8";
  - columna de 0.25 × 0.38: 6Ø5/8";
  - columna de 0.40 × 0.37 × 0.25: 8Ø5/8".

  Coincide con el cuadro del ingeniero.
- **Estribos:** con placas (muros o dual tipo I), □ 3/8"Ø: 1@0.05, 9@0.10, Rto.@0.20 C/E. En pórticos y dual tipo II se calculan con E.060 21.6.4 (ver la tabla de reglas). Las columnas en L, T o irregulares llevan **2 estribos**.
- **Recubrimiento:** 4 cm.
- **Columnetas:** estribos de 1/4"Ø: 1@0.05, 4@0.10, Rto.@0.20 C/E. Se codifican pa, pb, pc… según su tamaño.

### Vigas y losa

- **Vigas:** sección por la regla aprendida de las planillas del despacho (ver "Reglas de metrado aprendidas"); sin reglas, 0.25 × L/12 redondeado a 5 cm, con mínimo 0.40. Estribos □ 3/8"Ø: 1@0.05, 8@0.10, Rto.@0.20 C/E. Recubrimiento de 4 cm.
- **Aligerado:**
  - espesor de 0.20 m hasta 5 m de luz;
  - viguetas cada 0.40 m en la dirección de la luz corta;
  - aleros de 0.60 m;
  - acero de temperatura Ø1/4" @0.25;
  - ladrillo de techo de 0.30 × 0.30 × 0.15.

### Dibujo

- Planos a 1/25 en la lámina, es decir, al doble de la arquitectura a 1/50.
- **Cotas en cadena:** columna + luz libre + columna, y en otra línea el total entre ejes.
- Ejes recortados a 1.0 m de la columna más alejada; burbujas de unos 0.24 m de radio.
- Títulos en el formato "<PROYECTO> - PLANO DE … / ESC: 1/25", subrayados.
- **Pórticos:**
  - niveles BASE NPN = +0.00, NFT, TECHO NFP y NFZ;
  - cotas verticales de cimentación y altura;
  - burbujas de los ejes que cruzan;
  - estribaje rotulado en columnas y vigas.
- **Platea:** malla dibujada cada 0.20 m en las dos direcciones de la grilla y rótulo en una línea ("Hz = 0.70 m  Df = -2.00 m"). Con platea no hay vigas de cimentación.
- **Cimiento corrido:** el plano dibuja los muros de la arquitectura tal como están (anillo perimetral y muros interiores), con los vanos de puerta cerrados porque el cimiento pasa por debajo. Cada muro lleva el rótulo "Cimiento corrido" y su marca de corte:
  - 1-1: muro exterior con puerta;
  - 2-2: muro exterior;
  - 3-3: muro interior.
- **Columnetas:** contorno con aspa y código pa, pb… Las medidas que difieren 1 cm o menos son la misma columneta; el ingeniero separa las que difieren 2 cm (módulo 14: pa .13x.20, pc .13x.22, pe .13x.18).
- **Aligerado:**
  - la losa se divide en paños por los muros interiores largos; la viga central es la VCUMBRERA;
  - con cumbrera, las viguetas corren paralelas a ella y se apoyan en las vigas de los ejes que la cruzan;
  - las viguetas se cuentan sobre la losa con aleros (6 + 6 en el módulo XIV);
  - símbolo: bastón 1Ø3/8" a lo largo de la luz, trazos de viguetas junto a los apoyos y flecha;
  - "CANALETA" en los aleros paralelos a la cumbrera.
- **Cuadro de columnas:** una columna por tipo (C1, C2… en orden de lectura de la planta). Filas: sección con estribos y varillas, refuerzo y estribaje, despiece de estribos. Las columnas en L llevan un estribo por ala; los dos se cruzan en la esquina.
- **Pórticos a 1/50:**
  - acero en elevación: 2 varillas por columna y viga, y estribos con su distribución desde cada extremo;
  - columnetas del eje (PA, PB…);
  - sección de la viga arriba a la izquierda.
- **Escala bajo cada título:** la escribe el agente con la escala real; si el dibujo no entra en su espacio, se reduce y se indica.

## Generalización: módulos 3 y 09 (planos que el agente no conocía)

Se probaron con `scripts/agente/leer-arquitectura.mjs` (qué entiende el agente) y `scripts/agente/probar-laminas.mjs` (láminas completas y vista previa SVG), comparando con los expedientes de estructuras del ingeniero. Pruebas: `tests/frontend/etabs-generalizacion.test.mjs`.

**Lectura de la hoja (corregido):**
- Una hoja con plantas de 1.er y 2.º nivel, cortes, elevaciones y plano clave ya no se mezcla en una sola vista:
  - una grilla usa un solo tamaño de burbuja;
  - los ejes de burbuja suelta se prolongan a lo más un 30 %.
- El título de la vista es un texto grande debajo de la grilla, no una leyenda de acabados.
- Columnas:
  - se aceptan contornos de hasta 2.50 m, como las placas en L;
  - una polilínea cerrada repitiendo el primer vértice cuenta como cerrada;
  - los vértices alineados no cuentan;
  - lo que mide menos de 0.25 m no es columna;
  - en un cruce manda la capa estructural.

**Reglas aprendidas (se cumplen en los 3 expedientes):**

| Regla | Criterio | Ejemplos |
|---|---|---|
| Placa o columna | Placa (PL) si cada ala mide ≥ 3 × espesor; columna T (CT) si es T y no llega a placa; si no, columna (C). Espesor: A = t(b + h − t) | PL1 L 1.50x1.00x0.30 y L 0.90x0.90 · CT1 T 1.00x0.60x0.30 · C L 0.50x0.60 y 0.40x0.40 |
| Acero | Número par de Ø5/8" con cuantía ≥ 0.98 % | 20Ø5/8" en 0.39 m² · 12Ø5/8" en 0.24 m² · 8Ø5/8" en 0.1375 m² |
| Estribos de confinamiento | CT 12@0.10; placas y columnas ≥ 0.50 m 10@0.10; columnas menores 9@0.10 | — |
| Cuadro | Título: "CUADRO DE PLACA Y COLUMNA", "CUADRO DE PLACA" o "CUADRO DE COLUMNAS". Medidas de L/T con espesor | 1.00x0.60x0.30m |
| Cimentación | Platea con zapata corrida por defecto (los 3 módulos, suelo S3); siempre que haya placas | — |
| Zapata corrida bajo placa (con zapatas) | Sigue cada tramo de la placa con volado igual a los lados y en los extremos; área con CM+CV ≤ qadm y CM+CV+0.8·PS ≤ 1.3·qadm (E.060 15.2), +10 % por peso propio; volado mínimo = recubrimiento + ℓdg (E.060 7.7.1, 15.6.3, 12.5.2: 0.45 m con Ø5/8"); no sale del lindero; diseño por metro como zapata de muro (15.4.2 a, 11.3.1.1, 15.7, 9.7.2); la zapata aislada que la toca queda dentro | edificio9 «ZAPATA CORRIDA Hz = 0.70 m Df = -5.75 m» · VINCHOS 14 «ZAPATA CORRIDA Hz = 0.70 m Df = -2.00 m» · módulos 01 y 06 «Zapata Corrida 01» |
| Losa de fondo de cisterna | Dentro del contorno cerrado que encierra el rótulo «CISTERNA» (no «Cto. de cisterna»); e = 0.20, f'c = 280 (E.060 Tabla 4.2), Ø1/2" @0.20 en 2 capas (≥ 0.0018 b·h, s ≤ 3e y 400 mm: 9.7.2-3); con platea, el fondo es la platea; sin contorno, aviso | edificio9 «CORTE A-A DE CISTERNA» (0.20, Ø 1/2" @ 0.20, F'c=280) · VINCHOS 15 «LOSA MACIZA E=20CM Ø1/2"@0.20m», f'c=280 «cisterna y placas» |
| Losa | El espesor lo da la luz entre ejes (vigas), no entre muros | Módulo 09 con 5.8–6.1 m → 25 cm |
| Corte A-A de cisterna | Fondo, muros y techo de 0.20 con la tapa de 0.60, Ø1/2" @0.20 en 2 capas en todo (muros: ρh ≥ 0.002, ρv ≥ 0.0015, s ≤ 3t y 400 mm, E.060 14.3.3; techo 9.7.2-3); recubrimientos 7.5 cm contra el suelo (7.7.1 a) y 4 cm en caras con agua o suelo (7.7.1 b); la altura de agua es dato de instalaciones sanitarias: sin ella el corte va con la altura del nivel y dice «VERIFICAR ALTURA DE AGUA»; también la de un sótano con platea (fondo = platea) | edificio9 «CORTE A-A DE CISTERNA» (exterior 5.05, interior 4.65, techo 0.20, tapa 0.60) · VINCHOS 15 «LOSA MACIZA E=20CM Ø1/2"@0.20m» |
| Cuadro de viga de cimentación | Una columna por tipo (misma sección, acero y estribaje) con su sección a 1/25, acero superior, inferior y lateral y estribaje del diseño (disenarVigaCimentacion); lateral Ø3/8" en las dos caras desde h = 0.90 a ≈0.20 (E.060 9.9.6: h > 0.90, s ≤ 0.30); tipo que no cumple: «REVISAR» con su motivo, sin acero inventado; más de 4 tipos, dos cuadros | edificio9 VC101-VC102 0.40x0.70 «8Ø5/8"» sin lateral · VC103-VC105 0.40x0.90 «14Ø5/8"+6Ø3/8"» · LLANOS (plano nuevo) VC 0.45x1.25 5Ø1" + 7Ø5/8" + 10Ø3/8" |
| Detalle de escalera por tramo | Acero del despacho (Ø1/2" @0.20 abajo, Ø3/8" @0.20 arriba, Ø3/8" @0.25 de repartición) verificado con wu = 1.4 CM + 1.7 CV (9.2.1; CV 200 kg/m²), M = wu·Ln²/8 y mínimo 0.0018 b·t, s ≤ 3t y 400 mm (9.7.2-3); si no alcanza, cierra la separación; barras cruzadas en los quiebres entrantes; la inferior al cimiento 0.40x0.60 (estribo + 6 barras) con gancho ℓdg (12.5.2, pata 12 db 7.1); cotas de paso, contrapaso y descanso | edificio9 «PLANO DETALLE DE ESCALERA 1..4» (cimiento con estribo, barras cruzadas en el quiebre, «Escaleras y corredores: 200 kg/m2») · ilo 3 tramos de 7 (t = 0.15: Ø1/2" @0.20) · garganta 0.25 (Ln 5.40): Ø1/2" @0.10 → Ø5/8" @0.20 y repartición Ø3/8" @0.15 |
| Pórticos | Si hay más que espacios en la plantilla, la lámina de pórticos se copia a la derecha | Módulo 3 con 8 ejes → E-03 |

**Datos del proyecto, no reglas** (`resources/js/ingenieria/criterios/datosProyecto.js`, panel ▤ "Datos técnicos"):
- Hz y Df vienen del estudio de suelos: 0.60/2.50 en los módulos 3 y 09, 0.70/2.00 en el 14. Se usan en la platea o las zapatas, en su rótulo y en el NFZ de los pórticos. Si faltan, se usa 0.70/2.00 y se avisa.
- Zona, perfil de suelo y categoría dan Z, U, S, Tp y TL (tablas de la E.030-2018). Reemplazan en la lámina los valores del expediente de referencia (Z=0.25, U=1.0 "C", S=1.40, Tp=1.00, TL=2.0). Lo que falta queda de la plantilla, con aviso. Colegio en zona 2 sobre S3: Z=0.25, U=1.5 (A2), S=1.40, Tp=1.0, TL=1.6.
- Número de niveles: ajusta el ancho del cimiento corrido y las zapatas; con más de 1 nivel se avisa que el dibujo es de un nivel.

## Reglas de metrado aprendidas de las planillas del despacho

`node scripts/agente/aprender-reglas-metrado.mjs` lee las planillas Excel del ingeniero (las de `pares.json` con metrado; privadas, nunca salen de la máquina) y genera `resources/js/ingenieria/metrado/reglasDespacho.js`: solo números por módulo (clave anónima) y las reglas agregadas (mediana o moda de los módulos). Las usan `metrado.js` (`criteriosMetrado(tipo)`), el aligerado, los pórticos y `diseno/estructura.js` (`seccionVigaPorLuz`). Las reglas se agregan **por tipo de cimentación**, que separa el sistema estructural: platea con muros de albañilería (vinchos) o zapatas con pórticos (ilo). Una regla solo se usa si la enseñaron al menos 3 módulos de ese tipo; si no, queda el criterio de siempre. Con las reglas de platea aplicadas a ilo, su metrado bajaba de 25 a 20 partidas en ±5 %. Pruebas: `tests/agente/reglas-despacho.test.mjs`. Medición sin trampa: `node scripts/agente/evaluar-metrado.mjs --sin-modulo` (cada módulo se mide con reglas aprendidas sin él); `--sin-reglas` mide los criterios de antes.

| Regla | Criterio | Ejemplos (planillas) |
|---|---|---|
| Ancho de viga | El espesor de la columna o placa donde llega (en L/T, t de A = t(b + h − t)), entre 0.25 (E.060 21.5.1.3) y 0.30 (moda del despacho) | Módulos 1–13: 0.30 · módulo 14 (columnas L de 0.25): 0.25 |
| Peralte de viga que carga la losa | Una sección para todas las vigas perpendiculares a las viguetas: luz libre mayor / 10.8, redondeado a 0.10 | Módulo 1: 6.12 → 0.60 · módulo 2: 6.83 → 0.60 · módulo 10: 5.40 → 0.50 · módulo 14: 4.52 → 0.40 |
| Peralte de viga paralela a las viguetas | 0.40 (moda) | Módulos 1, 2, 5: ejes de 15–17 m en 0.30x0.40 |
| Armado de viga | 6Ø5/8" corridas con gancho 0.60 + bastones (~12 % de las corridas); el pórtico dibuja el mismo armado | Módulos 1, 2, 4, 6, 9, 10 |
| Sobrecimiento | Alto 0.45; ancho soga 0.13 / cabeza 0.24; largo = 0.75 del cimiento corrido (descuenta columnas, placas y puertas) | Módulo 1: 0.78 · módulo 2: 0.80 · módulo 14: 0.68 |
| Columnetas | Varilla = alto + 0.40 + gancho 0.40; ~7.4 estribos Ø1/4" por metro de varilla | Módulo 1: alto 1.00 → varilla 1.45, 10 estribos · módulo 14: alto 3.25 → 3.65 |
| Eliminación | (Excavación − relleno propio) × 1.20 | 15 de 15 módulos |
| Relleno con material propio | Excavación − lo que queda dentro de ella (platea: cimiento corrido y columnas; zapatas: solo las columnas, porque el cimiento corrido va en su zanja). Nunca negativo: si sale < 0 queda en 0 y se avisa | Vinchos 7, 11–13 e ilo daban −85 % a −114 % |

**Datos del proyecto, no reglas:** la altura de columnas sale de Df (estudio de suelos) y del NPT del techo. El despacho la mide desde el fondo de la cimentación (módulos 1, 2, 5, 8, 9, 10: H − Df ≈ techo). Cuando el agente no conoce Df, usa 2.00 y lo avisa: esa diferencia no se corrige con una regla.

## Reglas de vigas, losas, columnas y platea (30/12/2026)

«Despacho» es costumbre medida en sus expedientes; «norma» es obligatorio. Toda sección de partida se calcula después y sube si no cumple. Es una propuesta que revisa un ingeniero colegiado.

| Regla | Criterio | Origen | Ejemplos |
|---|---|---|---|
| Tramo corto de un eje | Si su luz es menos de 0.70 de la mayor de su línea, lleva el peralte de su propia luz | Despacho; las barras se anclan o empalman según E.060 12 y 21.5 | ILO 3 y 4 |
| Viga secundaria que no alcanza | Sube la línea que falla, no todas las de su sección. Las que suben comparten el peralte, y el tramo corto conserva el suyo si le alcanza | Despacho; la resistencia es norma (E.060 10 y 11) | ILO 2: 0.70 en 8 m y 0.50 en 5.5 m |
| Caseta de un nivel (luces hasta 4.50 m) | h = mayor de 0.25, L/16 y el menor entre la viga secundaria y el lado de sus columnas | L/16: norma (E.060 Tabla 9.1). El lado de la columna: despacho | ILO 9 y 10 (0.25 a 0.30); VINCHOS 14 (0.40) |
| Viga con cobertura liviana | h parte de L/16 | Norma (E.060 Tabla 9.1) | VINCHOS 11, 12 y 13 |
| Viga cumbrera | h parte de L/12, mínimo 0.30 m | Despacho; se verifica con E.060 10 y 11 | VINCHOS 3 y 10 |
| Alero sin viga de borde | Solo si la losa cumple sola en flexión, cortante y peralte. Sin comprobación, el sello se niega | Norma (E.060 10, 11 y Tabla 9.1). El peralte de la viga chata hasta 0.50 m: despacho | VINCHOS 1, 2, 5 y 9 |
| Viga canal | La forma se lee del corte de la arquitectura; labio y ala con 0.0018bh. Sin la reacción de la cubierta queda PENDIENTE | Norma (E.060 9.7.2) | VINCHOS 7 |
| Confinamiento de columnas | Lo = mayor de hn/6, el lado mayor y 0.50 m | Norma (E.060 21.4.5.3) | VINCHOS 7 (columnas de 8 m); ILO 8 |
| Trabas de columnas | Barras alternadas apoyadas y ninguna a más de 0.15 m libres de una apoyada, también en secciones de lados inclinados. Dibujamos un estribo interior cerrado; un gancho suplementario también cumple | Norma (E.060 7.10.5.3). El estribo cerrado: despacho | ILO 1 (0.40x0.40); ILO 8 (C4, trapecio) |
| Columnetas | Encofrado de 2 caras y 1 canto | Despacho | ILO 5 y 6; VINCHOS 2, 3, 4, 8, 11 y 14 |
| Platea de obra pequeña (un nivel, hasta 60 m²) | Hz = mayor de: cálculo; recubrimiento, dos capas de malla y gancho de la barra de columna; 0.30 m sobre el refuerzo inferior. Malla = mayor entre flexión y mínimo. La lámina dice cuál manda | Norma (E.060 15.7, 12.5.2, 9.7.2, 10.5.4 y 11). El límite de 60 m²: propuesta, por confirmar | ILO 9 y VINCHOS 14: 0.50 m |
| Viga interior sobre muro | Bajo cobertura liviana no se dibuja (no hay losa que apoyar), salvo la cumbrera. Con losa y peralte menor que L/16 sale «no cumple» hasta calcular la flecha | L/16: norma (E.060 Tabla 9.1); lo demás, criterio propuesto | VINCHOS 13: salía una viga de 14.03 m con 0.40 m |
| Viga de borde del alero en el área de losa | Se resta solo si el área medida incluye el alero | Planilla y plano del despacho | VINCHOS 14 no lo incluye (5.55 m²); VINCHOS 1 y 9 sí |
| Columna rectangular girada en planta | Se calcula y se rotula con sus lados reales y su giro; la caja que la envuelve solo sirve para dibujar. Un trapecio no se convierte en rectángulo | Geometría de la arquitectura | ILO 8, C3: 0.43x0.43 a 23°, no 0.56x0.56; VINCHOS 14, C3: trapecio |
| Peso de columna o placa sobre su zapata | Área real de la sección x altura, no la caja | Geometría | ILO 5, PL1 en L: 35.4 t pasan a 14.7 t |
| Estribos de columnas de pórtico | Calculados por columna: s en Lo ≤ 1/3 del lado menor, 6 db y 100 mm; Lo ≥ lado mayor, hn/6 y 0.50 m; Ash con 21-3 y 21-4 contando las ramas dibujadas; ramas a 0.35 m; resto ≤ 10 db y 0.25 m; nudo y empalme como Lo. Se redondea hacia abajo a 0.10, 0.09, 0.08, 0.075… Si queda más junto que 0.075 m se agrega traba y, si no basta, estribo de 1/2" | Norma (E.060 21.6.4, 21.7.3.1 y 21.6.3.2). Los 0.075 m y el cambio de estribo son criterio de obra, por confirmar | ILO 9, C1 0.25x0.25: □ 1/2" 1@0.05, 6@0.08, Rto.@0.15 (con 3/8" saldría a 0.05) · VINCHOS 12, C1 0.60x0.60: □ 3/8" 1@0.05, 15@0.08, Rto.@0.15 |
| Cortante de columna de pórtico por capacidad | Vu = ΣMpr / altura libre de cada piso (Mpr = 1.25 Mn), en las dos direcciones. En cada extremo, el menor entre el de la columna (el mayor con cualquier carga axial) y el de las vigas del nudo; en la base, el de la columna; nunca menor que el del análisis. En L y T solo cuenta el ala paralela al sismo. Entra como un límite más de la separación en Lo y en el resto (s ≤ Av·fy·d/Vs y d/2). Si la sección no alcanza (Vs > 0.66√f'c·bw·d), «no cumple» y no se sella | Norma (E.060 21.6.5.1, 9.3.2.3, 11.3.1.1, 11.5.5.1, 11.5.5.3, 11.5.7.2, 11.5.7.9) | ILO 9 y 10: C1 0.25x0.25, resto de 0.15 a 0.08 (d/2) · VINCHOS 8, C2 0.30x0.30: de 0.15 a 0.10 · VINCHOS 9, L y T de 1.00 m: de 0.15 a 0.10 y 0.09 |
| Costumbre anterior de estribos (Rto.@0.20) | En pórticos incumple: solo si el ingeniero la escribe («estribos 1@0.05, 9@0.10, resto a 0.20»), con aviso y sin poder emitir para construcción. Con placas sigue vigente | Norma (E.060 21.6.4.5 contra 21.4.5) | VINCHOS 6 a 9 y 12 a 15 cambian · ILO 1 a 8 quedan igual |
| Dual tipo II (placas con menos del 60 % del cortante de la base) | Pasa las columnas a 21.6.4 y 21.6.5. La regla está lista (`sistemaDeColumnas`, `estructura.cortanteEnPlacas`), pero Análisis Estructural todavía no calcula esa fracción: hoy solo da el cortante basal total y la envolvente por barra. Mientras tanto, con placas rige 21.4.5 y el ingeniero lo declara antes de emitir | Norma (E.060 21.2) | Pendiente de dato: ILO 1 a 8 · VINCHOS 1 a 5, 10 y 11 |
| Viga que recibe la escalera | La viga de piso por la que llega toma la reacción de la losa de la escalera (Vu = wu·Ln/2 por metro, en el ancho de la caja), sumada a su carga. La sección no crece sola: si no cumple se declara «no cumple», se propone un peralte y no se sella. Si no se reconoce la viga, queda como supuesto | Norma (E.060 9.2.1) y regla de cálculo (`diseno/vigaEscalera.js`) | ILO 1, 3 y 4 · edificio9 eje 2 A-B, 0.30x0.40 · sin viga reconocida: VINCHOS 1, 3 y 5 |
| Edificio con sótano | Los pórticos todavía nacen en ±0.00. Cada uno dice qué niveles le faltan, el cuadro de columnas los nombra y el estado de uso impide el sello | Límite conocido (`modelo.porticosSinSotano`) | edificio9 (sótano, semisótano y piso +1.67) |
| Columna fuerte – viga débil | ΣMnc ≥ 1.2 ΣMnv en cada nudo y dirección, con el acero dibujado y el de la losa en el ancho efectivo. Se exige si Pu > 0.1 f'c Ag; con menos carga se avisa y no bloquea. No cambia secciones: propone | Norma (E.060 21.6.2). Sin el análisis la axial es la de gravedad: supuesto | VINCHOS 8, C2 0.30x0.30: 0.28, no exigida · VINCHOS 15, C1: 2.34 |
| Trapecio en el análisis y punzonamiento | Rectángulo de igual área e inercias (se aparta menos de 1 %), girado con sus ejes; en L, T y trapecio el perímetro crítico es la envolvente corrida d/2 | Norma (E.060 11.12.1.2) y equivalencia geométrica | ILO 8, C4 · VINCHOS 14, C3 |
| Acero de la zapata en planta | El texto del cuadro, una vez por tipo y solo donde entra sin tocar columnas, vigas ni otros textos | Criterio de dibujo | Todos los módulos con zapatas |

**Por confirmar con el ingeniero:** en VINCHOS 14 el despacho entregó la platea de 0.60 m, y en ILO 9 usó zapatas. La regla da 0.50 m en ambos.

## Pendiente

- Edificios de 2 niveles: el módulo 09 tiene 2.º nivel. Falta la losa de entrepiso y los pórticos con dos niveles (NPN −3.05 / −0.05).
- Al pórtico le falta detalle frente al del ingeniero:
  - secciones VB y sus llamadas;
  - canaleta;
  - correas;
  - cadena de cotas superior.
- Las hojas extra de pórticos copian la lámina de la plantilla por punto de inserción: algún detalle grande puede quedar fuera.

**Pórticos (resuelto):**
- la elevación sigue al ingeniero: platea abajo (de NFZ a NFZ + Hz) sobre la falsa zapata, y encima relleno compactado, CC hasta -0.80 y SC;
- techo a dos aguas cuando el eje cruza la cumbrera; la pendiente sale de la arquitectura (PTE=33 %) y se mide desde la cara interior de la columna. Da cumbrera +4.10; el ingeniero tiene +4.12;
- cobertura TR4 y canaletas;
- puertas con DINTEL y ventanas con VSa, leídas de la hoja de puerta y de los rótulos V-n;
- columnetas del eje medidas contra la línea de columnas.

**Viga solera (30/12, como la dibuja el ingeniero en VINCHOS 1, 11 y 14 e ILO 2, 5 y 8):** en el muro ciego corona el muro, a 2.5 cm de la viga; en la ventana corona el alféizar y el vano sube libre hasta la viga; en un hastial de 1 m o más va otra a la altura del alero. Muro de más de 5 m sin columneta (E.070 20.1b): se avisa y no se puede sellar.

**Vanos:** alféizar, ancho y alto salen del cuadrito junto al código (derecha, debajo y diagonal) y el sitio, del dibujo de la ventana. Sin cuadrito, puerta 2.10 y ventana 0.90–2.10, y se dice en los supuestos.

**Muros fuera de eje:** el ingeniero solo dibuja la elevación de los exteriores; los de 2.50 m o más se listan como supuesto por arriostrar.

**Estructura liviana de postes:** el cimiento corrido une cada poste con el siguiente en las dos direcciones, haya o no muro (planilla de ILO 11).

**Edificio con sótano:** los pórticos nacen en el piso más profundo si todas las cotas y losas de sótano se leyeron y el techo es plano; si no, en ±0.00 con la nota INCOMPLETO y sin sello. La cimentación cuenta una losa más por cada nivel bajo tierra. Cada columna se revisa con la gravedad de todos los pisos, Pu = 1.4 CM + 1.7 CV ≤ 0.80·0.70·Po (E.060 10.3.6), sin reducir la sobrecarga y sin sismo.

**Cimiento corrido:** muebles empotrados dibujados con capas de muro (por ejemplo, un poyo) aparecen como muro.

**Especificaciones técnicas:** la plantilla trae el cuadro "ESPECIFICACIONES TÉCNICAS" del expediente (bloque ET). En 3) SUELO, "Df=…" y "Parámetros sísmicos: Z=…, U=…" toman los datos del proyecto; Rx y Ry quedan del expediente porque dependen del sistema estructural.

**Cuadro de columnetas:** como el del ingeniero:
- secciones a la mayor escala estándar que entra (1/10, 1/15, 1/20 o 1/25), la misma para todas, y el encabezado dice cuál;
- cotas ".20" / ".13";
- una llamada "2Ø3/8\"" por cada par de varillas, escalonadas (convención del ingeniero);
- columnetas agrupadas con 1 cm de tolerancia (el ingeniero separa las que difieren 2 cm);
- celdas de ancho variable: la columneta larga ocupa más;
- refuerzo: pa .20x.13 4Ø, pb .65x.13 12Ø, pc .13x.22 6Ø.

**Chat:**
- El ingeniero dicta los datos ("Hz 0.60, Df 2.50, zona 2, suelo S3, es un colegio") con la herramienta `datos_proyecto`, o los pasa en el mismo pedido de láminas. Quedan guardados en ▤.
- Los niveles (pisos) no se piden en el chat; van solo en el panel.
- Las láminas del agente quedan marcadas en el dibujo (XData `NOVACAD_AGENTE`). `plano_estructuras` las rehace en su lugar aunque se haya recargado la página; con `conservar` agrega otras; `quitar_laminas` las borra.

**Datos que se copian tal cual de la referencia:** el resto de las especificaciones técnicas. Hay que revisarlos en cada proyecto. Los parámetros sísmicos se reemplazan con los datos del proyecto cuando el ingeniero los indica.

## Verificación en el visor real (obligatoria antes de mostrar al cliente)

La vista previa SVG de `probar-laminas.mjs` no dibuja como el visor. No aplica:
- los factores de ancho de los estilos;
- los anclajes de MTEXT;
- la forma en que el visor corta los renglones.

Lo que ve el cliente se revisa así:

```
AGENTE_DXF=salida.dxf node scripts/agente/probar-laminas.mjs <arquitectura.dwg> "<vista>"
VISOR_DEV=1 node scripts/agente/ver-en-visor.mjs salida.dxf carpeta [zonas.json]
```

Con `npm run dev` corriendo, `VISOR_DEV=1` usa el código sin compilar; sin esa variable, usa el build.

**Reglas de plantilla aprendidas mirando el visor real.** Están en `generar-plantilla-estructuras.mjs` y valen para cualquier plantilla nueva.

| Lo que se veía | Causa | Regla |
|---|---|---|
| VIGA BORDE y CUADRO DE VIGUETAS se salían de su casilla | El visor no tiene Arial Narrow ni Swiss condensada | Esos estilos pasan a Arial ×0.82 |
| ESPECIFICACIÓN – LADRILLO – MORTERO quedaba sobre el dibujo del ladrillo | MTEXT con alturas relativas por renglón | Un MTEXT por renglón, con altura absoluta |
| "4Ø3/8"" quedaba sobre "Refuerzo y estribaje" | El visor no interpreta el párrafo centrado del MTEXT | Se pasa al anclaje centrado del MTEXT |
| Renglones encimados en las especificaciones | El visor corta un renglón largo y no corre el siguiente | El generador corta o achica cada renglón y les quita el ancho de párrafo |
| Títulos fuera de la lámina y textos centrados en la celda vecina | Ensanche del 35 % aplicado también a textos Arial | Solo se ensanchan las fuentes SHX sustituidas |
| "M?ULO" y "4?/8"" al reabrir un DXF | Letras exportadas como código `\U+` y leídas con una cifra de más | El DXF para el visor se escribe en Windows-1252 (`dxfParaVisor`) |

**Pendiente visto en el visor:**
- el texto del ladrillo de 18 huecos: son párrafos que corta el propio visor y se tocan;
- el título "DETALLE DEL REFUERZO EN EL NUDO-VIGA": usa el estilo TITULOS, con una fuente SHX que el visor no tiene, y queda chico.
