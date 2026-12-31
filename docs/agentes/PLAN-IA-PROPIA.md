# NovaCad con inteligencia propia: plan (29/12/2026)

**Objetivo:** que un grupo use el agente con planos distintos, sin gastar IA de pago en lo rutinario y sin tener que redibujar a mano.

## Quién decide qué

| Decisión | Quién | Costo |
|---|---|---|
| Entender el pedido del chat | Reglas exactas → red de intención → IA solo si ninguna lo entiende | 0 casi siempre |
| Entender las capas de un plano ajeno | Nombre de la capa → red de capas, y la geometría confirma → pregunta al ingeniero | 0 |
| Dimensiones, acero, verificaciones | Norma (E.020, E.030, E.050, E.060, E.070) y criterio del despacho, con su sustento | 0 |
| Dibujo, revisión de textos y metrado | Código propio | 0 |
| Riesgos, comparaciones, casos raros, leer fotos | Claude, cuando se escribe algo abierto o se pulsa «Analizar con IA» | de pago |

Regla fija: **una red propone; la geometría, la norma o el ingeniero deciden.** Ninguna red pone un número en un plano.

## Lo que ya está hecho y medido

| Qué | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Pedidos claros resueltos sin IA | 0 % (en producción todo pasaba por la IA, hasta los botones) | 35 de 40 (39 tras ajustar con ellas) | 60 frases escritas antes de reentrenar; las otras 20 debían ir a la IA |
| Columnas leídas con las capas renombradas | 34 % (F1) | 92 % | cada proyecto se prueba con una red que no lo vio |
| Planos con nombres de capa conocidos | 97 % | 97 % | sin cambios |

Límites que hay que tener presentes:
- La red de intención sola acierta 58 % con formas de hablar que no vio. Por eso va después de las reglas y solo actúa con confianza de 80 % o más (85–90 % si dibuja o borra).
- La red de capas acierta 54 % por capa entre 11 tipos. Sirve para ejes y columnas, no para muros.
- En planos ajenos los muros se encuentran (87 %) pero sobran muebles. Se corrige con «la capa X son muebles», y queda recordado.
- Metrado: 45 % de las partidas a ±15 % del metrado del despacho. **Todavía no reemplaza la revisión del ingeniero.**

## Qué falta para el 90 % (medido el 29/12/2026, 28 pares, sin usar el propio caso)

| Tramo | Hoy | Meta para «apto» |
|---|---|---|
| Lectura de arquitectura: columnas en su sitio / con su sección | 97 % / 91 % | 98 % / 95 % |
| Contenido: planos, cuadros y detalles que pone el ingeniero | 91 % | 95 % |
| Tabiquería y cimiento corrido, parecido con el del ingeniero | 75 % y 77 % | 90 % |
| Pórticos | 71 % | 90 % |
| Cimentación | 62 % | 90 % |
| Losa aligerada | 58 % | 90 % |
| Metrado, partidas a ±15 % / ±5 % | 45 % / 23 % (Ilo: 35 % / 12 %) | 90 % a ±10 % |

El parecido mide líneas superpuestas a 10 cm: dos soluciones correctas pueden no coincidir. La nota que manda es la del ingeniero.

### ¿Lo arregla una red? Probado: el metrado, no

Se aprendió la corrección de cada partida en unos módulos y se aplicó a otros (corrector simple por partida, no una red):

| | ±5 % | ±15 % |
|---|---|---|
| Sin corregir | 23 % | 45 % |
| Aprendida de otros módulos del mismo proyecto | 21 % | 41 % |
| Aprendida del otro proyecto | 14 % | 32 % |

El error cambia de un módulo a otro, así que no hay un sesgo que aprender: la causa está en la geometría o en la regla de medición. Con 25 módulos, una red más grande memorizaría. Las redes sí sirven para **reconocer** (capas, muros, tipo de elemento) y para **elegir** entre soluciones, donde faltan proyectos distintos.

## Lo que sigue, en orden

**Criterio del dueño del producto (29/12/2026): de los porcentajes más bajos a los más altos.**

### Avance del 29/12/2026 (733 partidas, 25 módulos, sin usar el propio caso)

| | Antes | Ahora |
|---|---|---|
| ±5 % / ±10 % / ±15 % | 23 / 36 / 45 % | 24 / 38 / 49 % |
| Ilo a ±15 % | 35 % | 38 % |
| Vinchos a ±15 % | ≈51 % (deducido del total y de Ilo) | 56 % |
| Columnetas a ±5 %: concreto, encofrado, acero | 3, 2 y 1 de 21 | 6, 3 y 3 de 21 |

- Las planillas de Ilo se descartaban por «otro formato»: ahora enseñan 26 módulos, no 15.
- El criterio cambia con la cimentación (`criterios/porCimentacion.js`): cimiento de 0.80 con platea y 0.70 con zapatas; armado de la columna de 0.40 x 0.40.
- Columnetas piso por piso con la planta de cada nivel, y las del parapeto de azotea.
- Acero de zapatas con gancho de 0.30 por extremo, igual en el detalle y en la planilla.
- Lo que más pesa ahora son largos y conteos leídos (muros, paños, zapatas combinadas), no fórmulas.

Preguntas al ingeniero: qué son los elementos «C-Z» de Ilo; sobrecimiento encofrado a una o dos caras; platea con una o dos mallas; cuándo une zapatas separadas en una combinada.


Siete elementos y el movimiento de tierras concentran casi todas las partidas que fallan. Con las 26 principales corregidas, el metrado pasaría de 23 % a 88 % a ±5 % (techo teórico).

1. **Columnas y vigas**: acero de columnas (−24 %), concreto y encofrado de vigas.
2. **Cimentación**: acero (−43 %) y concreto (−15 %); en la lámina falta casi todo el acero y los muros.
3. **Losa aligerada**: paños, vacíos y acero (4 partidas).
4. **Columnetas (−24 %) y viga solera (+30 %)**.
5. **Cimiento corrido y sobrecimiento**; luego eliminación, relleno, falso piso y nivelación.
6. **Pórticos** (estribos y placas) y detalles que faltan: junta sísmica, escalera, canaleta.
7. **Redes**: muros por forma y elección de estructura, cuando haya 10 proyectos de despachos distintos (hoy 4).
8. **Correcciones del ingeniero** como datos de entrenamiento; una red nueva solo entra si mejora en proyectos no vistos.

En cada paso se compara contra los 28 pares y no se acepta si otro módulo empeora.

**Del ingeniero se necesita:** la regla de medición donde sus planillas se contradicen (encofrado de sobrecimiento a una o dos caras, platea contada dos veces), y su nota por lámina.

## Cómo se entrena

Rust solo entrena; en el navegador la red es un archivo pequeño, sin servidor ni costo.

```
cargo build --release --manifest-path entrenador-rust/Cargo.toml
node scripts/agente/dataset-capas.mjs             # capas
node scripts/agente/frases-entrenamiento.mjs      # frases del chat
NOMBRE=RED_INTENCION EPOCAS=25 OCULTAS=12 entrenador-rust/target/release/entrenador-novacad \
  storage/app/private/entrenamiento/modelos/intencion.csv resources/js/ingenieria/aprendizaje/redIntencion.js
node scripts/agente/medir-intencion.mjs           # prueba ciega
```

Las frases de `frases-prueba*.json` nunca se usan para entrenar. Las dos ya sirvieron para ajustar reglas: la próxima medición necesita frases nuevas, mejor si son de usuarios reales.

## Lectura: planos dibujados con otra costumbre (29/12)

Se mide con `node scripts/agente/robustez-lectura.mjs` (~45 s, sin IA): las 27 arquitecturas de entrenamiento
con planta comparable se vuelven a leer cambiando solo la forma de dibujar, y se comparan sus columnas con las
del ingeniero. Mide columnas y ejes; **no** mide muros, vanos, niveles ni escaleras.

| El mismo plano… | En su sitio antes → ahora | Con su sección antes → ahora |
|---|---|---|
| sin cambios | 96.7 → 96.7 % | 91.4 → 91.4 % |
| con líneas sueltas en vez de polilíneas | 0 → 96.1 % | 0 → 91.4 % |
| girado 17° | 79.9 → 96.7 % | 0.3 → 91.4 % |
| girado 90° | 91.2 → 92.8 % | 51.5 → 87.3 % |
| en centímetros | 93.4 → 96.7 % | 88.7 → 91.4 % |
| todo en una sola capa | 81.5 → 81.6 % | 77.0 → 77.7 % |
| ejes sin círculo | 0 → 41.4 % | 0 → 49.8 % |

En giro 90° parte de la mejora es de la medida (los ejes se enderezan antes de comparar). «Ejes sin círculo» es
más dura que la realidad en Vinchos, donde tampoco hay línea junto a la letra.

Falta: una sola capa, ejes sin círculo, y una medida igual de honesta para muros, vanos y niveles.
La planta girada se lee, pero las láminas a partir de ella no se han revisado.

## Metrado contra las planillas firmadas (29/12, 25 módulos, 736 partidas)

| Partidas que quedan a… | Antes | Ahora | Ilo | Vinchos |
|---|---|---|---|---|
| ±5 % | 24 % | 28 % | 12 → 21 % | 32 → 32 % |
| ±10 % | 38 % | 43 % | 25 → 37 % | 47 → 47 % |
| ±15 % | 49 % | 54 % | 39 → 51 % | 57 → 57 % |

Se mide con `METRADO_DETALLE=<carpeta> node scripts/agente/evaluar-metrado.mjs --sin-modulo` y
`node scripts/agente/metrado-rapido.mjs <carpeta>`; los muros, con `scripts/agente/medir-muros.mjs`.

Qué cambió:
- Doble altura (`lectura/vaciosConAspa.js`): sin losa ni vigas que la crucen, en planta, pórtico y metrado.
- Pórticos: ladrillo, sobrecimiento y cimiento solo donde la planta tiene muro.
- Muros: proyecciones de viga, muebles sueltos y muros de concreto; error de largo 32 → 15 %.
- Parasoles C-Z de fachada, zapatas en pocos tipos, combinadas a menos de 0.30 m.
- Sobrecimiento: el muro sin sus puertas, medido en la planta; si no se reconocen puertas, la fracción del despacho.
- Placas con ala inclinada: acero y medidas de las dos alas.

Falta, en orden:
1. VSa (3/22), acero de columnas y de vigas (4/25), columnetas (3/21): dependen de medir bien los vanos.
2. Puertas de Vinchos (no se reconocen), rampas de Vinchos 4 (cuenta aligerado donde hay rampa), Vinchos 6.
3. Respuestas del ingeniero: combinada por lindero y por suelo débil, sobrecimiento a una cara contra junta, losa ≤ 15 cm.
4. Láminas: detalle de armado del muro de concreto (ya se metra), equipos que se cuelan en el cimiento corrido
   (Vinchos 9), cota .45 sobre «INTERIOR» en el corte 3-3, textos del pórtico G-G de Ilo 5, columnetas del
   2.° piso donde no hay muro.
5. Volver a medir la robustez de lectura; republicar la biblioteca de detalles; build.

### 29/12, segunda parte: C-Z elegible, auditoría del metrado y emisión para construcción

- **C-Z:** `agente/consultas.js` pregunta `parasoles` (si la fachada los trae) y `bordePlaca` (si hay placas: entera, o
  bordes y alma por separado). También se cambia por chat. Cuadro, modelo y metrado usan lo elegido.
- **Auditoría** (`metrado/auditoria.js`): corre sobre el metrado propio y entra en el estado de uso; para planillas,
  `scripts/agente/auditar-planillas.mjs <ingeniero.json> [--json=…] [--corregido=…]`.
- **Emisión** (`agente/skills/emision.js`): el sello pasa a «PARA CONSTRUCCIÓN» solo sin supuestos ni «no cumple», con CIP
  y declaración del ingeniero por botón. Cualquier cambio del dibujo lo devuelve a «PROPUESTA».
- **Columnetas:** largas, en L, parapeto de azotea; junto a ventana llegan al alféizar si al otro lado no hay muro.
- **Medición** (736 partidas): ±5/10/15 % = 28/43/56 %. Contra las planillas corregidas, 27/42/55 %. Lejos del 80 %.

Falta: lindero, suelo débil, sobrecimiento a una cara, losa ≤ 15 cm; Ilo 9, Ilo 10, Vinchos 4, 6 y 15 (los que más
bajan el promedio); columneta en L dibujada como rectángulo en su cuadro.

### 29/12, tercera parte: memoria de cálculo y planos según los ingenieros revisores

- **Memoria** (`memoria/memoriaCalculo.js`, `memoriaWord.js`, herramienta `memoria_calculo`): tercer paso, planos → metrado
  → memoria. Sale del mismo modelo; si un rótulo, sección o acero no coincide, no se descarga y dice cuál. Solo `root`
  (`AgenteMemoriaController`, folio y registro); los demás ven la etapa como «Pronto».
- **Coherencia de vigas** (`laminas/coherenciaVigas.js`): sección, peralte, barras, estribos y leyenda dibujados contra el
  modelo. 674 tramos de 25 módulos, 0 diferencias.
- **Escalera:** descanso, luz, viga de apoyo y acero son uno solo en dibujo, cálculo, metrado y memoria.
- **Viga chata:** se calcula antes de dibujarla (se rotulaba 20x20 y el cálculo la hacía de 0.50); si no alcanza, es peraltada.
- **Caseta de azotea:** su losa y sus vigas ya entran al metrado; faltan sus columnas.
- **Pórtico:** la leyenda es de una viga de ese pórtico; el nombre no cae sobre puertas; las cotas no se cruzan.
- No cumplen de verdad: Ilo 2 (paño de 7.98 m) e Ilo 6 (viga del eje E, por 0.3 %).

Falta: análisis sísmico dentro de la memoria (columnas y placas salen «Parcial»), deflexión de losas esbeltas, cumbrera
(sección reducida en el metrado, completa en el pórtico), viga de sección irregular (Vinchos 7).

### 30/12: primero el plano (metrado y memoria en pausa)

Medición propia (`scripts/agente/calificar-laminas.mjs`, no es la nota del ingeniero): láminas 80 → 84 %. No llega a 90 %.

- **Textos cruzados por líneas:** 3154 → 124 (`laminas/cajasTexto.js`, `destacharTextos`).
- **Cotas:** la suma de parciales cuadra con la total en las 220 cadenas (antes fallaban 53 de 106).
- **Lectura:** ejes sin burbuja 43 → 91 %; altura de techo 22 de 26; muros 16 de 22 a ±15 %; la torre de Vinchos 15 sale con 5 niveles.
- **Entrada incompleta o contradictoria:** se interpreta y queda en SUPUESTOS POR CONFIRMAR. Postes livianos sin columnas
  (Ilo 11): cimiento y cubierta, sin sello posible hasta definir postes, cimentación y anclaje.
- **Sello para construcción:** lo niegan también la viga canal sin reacción, el alero sin viga que no cumple y la cimentación sin sismo.
- **Peralte por tramo**, cumbrera calculada, techo liviano con sus cargas, columnas giradas con su medida real, peso de placas en L por área.
- **DXF:** los cuatro que AutoCAD descartaba ya abren.

Falta en el plano: plantas que no salen (azotea, cisterna, sótano, tabiquería del 1.er piso) en unos 10 módulos; escaleras; muros altos y
puertas; medida o sitio de columnas en 5 módulos; acero de zapatas en planta; láminas medio vacías; letra de 1.1 mm en plantas a 1/75.
Falta en el cálculo: columna fuerte–viga débil (E.060 21.6.2), trapecios como rectángulo en `modeloE2k`, punzonamiento de L y T con su caja.

Decidido por el dueño: estribos de columna según E.060 21.6.4 en módulos sin placas (no el 0.10/0.20 del despacho) y letra mínima de 1.8 mm.
Preguntas al ingeniero: Df de Vinchos 6 (6.00 o 2.60), techo de Vinchos 13, losas de Vinchos 15, solera de Ilo 3, sobrecimiento a una o dos caras.

#### 30/12, cierre de la vuelta de planos (16:30, sin commit)

Medición propia, misma mañana → cierre (26 módulos vistos): lectura 71 → 80 %, diseño 73 → 81 %, lámina 85 → 91 %. Parte de la
subida de lectura en columnas viene de corregir la comparación. No es la nota del ingeniero.

- Plantas completas 17 → 24 de 26; escaleras 4/8 → 5/7; puertas 13 → 16 de 23; altura de techo 18 → 22 de 26.
- Sin mejora: muros 16 de 22; viga solera 9/23 → 8/22 (lo más bajo).
- Letra menor de 1.8 mm: 0. Textos encimados: 0 en los seis juegos impresos (40 láminas).
- Estribos de columna E.060 21.6.4; columna fuerte–viga débil calculada: 30 nudos bajo 1.2 quedan como supuesto y niegan el sello.
- Detalle de tabiquería: se quita el pedazo del paño vecino (`detallesEstandar.js`, `quitarRestos`).

Falta: soleras, puertas y muros; pórticos y columnas del edificio desde el sótano; cortante del nudo (21.7.4); zapatas bajo placas con momento sísmico.
Preguntas nuevas al ingeniero: con placas, ¿Ro 8, dual 7 o muros 6?; nudos bajo 1.2, ¿columnas mayores o vigas más chicas?

#### 30/12, soleras, muros y edificio desde el sótano (sin commit)

Pruebas: 1131 pasan, 0 fallan, 11 omitidas. Encimados: 0 en los 28 módulos y en los siete juegos impresos. No es la nota del ingeniero.

- **Soleras** (eje por eje contra el ingeniero, 68 ejes): a ±15 %, 2 → 20; a ±30 %, 4 → 29. El total por módulo no mejora (8 → 7 de 22).
- **Muros:** 16 → 17 de 22 a ±15 % (Ilo 11: 51.6 → 87.8 m; ingeniero 89.0). Puertas sin mejora: 16 de 23.
- **Edificio:** pórticos, cimentación y columnas cuentan desde el sótano (NPT −4.55). C2 (496 t contra 420 t) y C1 (311 t contra 293 t)
  no resisten la gravedad con el acero mínimo; piden 69 y 32 cm². Queda «NO CUMPLE» y niega el sello.
- **Pórticos:** el código de una columneta solo sale donde está dibujada; lo que cuelga de una viga no baja a los 0.80 m sobre el piso de abajo.

Falta: puertas (Vinchos 3, 10, 15; Ilo 1, 5, 10, 11); muros (Vinchos 4, 9, 10; Ilo 3, 5); nombre de viga que cruza una ventana
(Ilo 5, eje G-G; el control de textos tachados no lo marca); cortante del nudo (21.7.4); zapatas y platea bajo placas con momento sísmico.
Preguntas nuevas: ¿el muro de concreto lleva cimiento corrido? (sus planillas van 2 contra 2); C1/C2 del edificio, ¿más acero o más sección?

### 31/12: el agente resuelve sus advertencias; puertas y muros (sin commit)

- **`resolver_pendientes`** («soluciona las advertencias», sin IA): aplica lo que la norma resuelve de una sola forma, redibuja, vuelve a evaluar y deshace si empeora.
  Con dos caminos pregunta (acero o sección); lo que depende de un dato lo pide. Columnetas en muros largos: resueltas al pedirlo en edificio, Ilo 1, 2, 4, 5, 6, 7, 8 y Vinchos 2;
  Vinchos 7 pide la medida.
- **Columnetas del pórtico:** solo entraban las que estaban a 0.30 m de la línea de columnas. Ahora también las del muro por la cara de la placa (Vinchos 11), con el eje girado (Ilo 2)
  o por la línea del eje junto a una junta (Ilo 7). Muros largos avisados: 36 → 17 antes de ese último caso.
- **Paso sin puerta bajo hastial:** las dos soleras siguen por encima (Vinchos 11: 55.9 m; ingeniero 56.5).
- **Cambio de sección en un cruce con columna y placa** (edificio, 2/B): es de la más parecida a la medida pedida. Antes encogía también el núcleo del ascensor. El sótano también recibe el cambio.
- **Puertas** 16 → 17 de 23; **muros** 17 → 18 de 22. Lo que falta depende sobre todo de planillas que no coinciden con su plano: Ilo 3, 5 (eje 11), 10, 11 (12 líneas contra 8); Vinchos 10 (Eje X × 2).
  Falla nuestra: Ilo 11, unos 8 m en el eje Y'.
- **Textos tachados:** 4 → 26 de 26 con la medida más estricta; nombres de viga y estribos pegados a otro texto se separan.
- **Calificación 31/12 (`calif-1231.json`):** ejes 96 %, columnas en su sitio 92 %, medida 88 %, muros 82 %, puertas 78 %, soleras 32 %, techo 85 %, escalera 71 %, losa 86 %, peraltes 63 %.
- **Soleras, causa:** el metrado no usa las que dibujan los pórticos; las estima como largo de muros × pisos. Con lo dibujado más el parapeto de azotea, 9 de 22 a ±15 % (hoy 7);
  sumando los muros fuera de pórtico, 6 de 22: el ingeniero no los pone en su planilla en varios módulos. No aplicado: metrado en pausa y falta su criterio.
- **Regla del usuario (31/12):** metrado y memoria solo cuando el plano esté correcto al 90 %. No medirlo con el promedio (Vinchos 6: 93 % de plano, 22 % de metrado): por ejes, columnas, muros, vanos, vigas, losa, niveles y cimentación.

### 31/12, cierre: soleras, detalles y láminas

Medido con `calif-1231c` (26 módulos vistos y 2 no vistos; batería 1159 pasan, 0 fallan):

- **Soleras (decisión del usuario, 31/12):** el metrado toma las soleras que dibujan los pórticos y el parapeto de azotea. Los muros fuera de los pórticos van en una fila «POR CONFIRMAR», sin sumar. Pasa de 7/22 a 9/22: suben Vinchos 1 e Ilo 2, 5, 6 y 7; bajan Ilo 1, 4 y 8. Falta la respuesta del ingeniero sobre los muros fuera de pórtico.
- **Detalles que se perdían:** la escala mayor de los pórticos chicos dejaba fuera hasta 5 detalles y las copias del cuadro de columnas ocupaban el hueco. Ahora los detalles únicos van primero y lo que no entra se avisa. Cuadros y detalles: 24/26. Vinchos 11 no tiene losa (no le toca el de recubrimientos ni el de aligerado); en Vinchos 15 falta el cuadro de zapatas.
- **Láminas:** cotas del cimiento corrido fuera del filo del cimiento (Vinchos 7); llamada de estribos en dos renglones en vanos de menos de 2.20 m (Ilo 9).
- **Revisado y sin cambio:** escaleras de Ilo 3 y 4 (el agente sigue la arquitectura y el ingeniero dibujó otra cosa); peraltes de vigas (los 9 distintos están entre L/10 y L/14); losa de Ilo 2, 3 y 7 (con 20 cm no llega a luz/25, E.060).
- **Pendiente:** columnas de Ilo 5 (eje 11´) y Vinchos 4, techo de Vinchos 12 y 13, 8 m de muro en el eje Y´ de Ilo 11, marca de corte «5» de Ilo 5, puertas 18/23 y muros 18/22.
