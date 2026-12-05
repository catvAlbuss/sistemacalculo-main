# Enviar resultados de las hojas de cálculo a la Memoria de Cálculo

**Propuesta para revisión** · 04/12/2026

---

## 1. El problema

La Memoria de Cálculo reúne resultados de varias hojas: vigas, columnas, zapatas, losas, espectro sísmico y otras. Hoy, para llevar un resultado a la memoria, hay que:
.
1. Calcular en la hoja (por ejemplo, una viga).
2. Exportar el resultado como imagen y descargarla.
3. Abrir la memoria, buscar la sección y la casilla correctas.
4. Subir la imagen a mano.

Con decenas de elementos por proyecto, esto toma tiempo y se presta a errores: una imagen en la casilla equivocada, una versión vieja o un resultado olvidado.

## 2. Lo que ya existe y se puede aprovechar

- **Todas las hojas ya generan la imagen** del resultado dentro del navegador antes de descargarla. Solo falta enviarla a la memoria en lugar de, o además de, descargarla.
- **Ya hay un caso que funciona así:** el diseño de losa aligerada del modelador (CAD) tiene un botón **"Enviar a Memoria"** que coloca sus imágenes y tablas en la sección 4.2 sin descargar nada. La propuesta extiende ese mismo mecanismo a las demás hojas.
- **Las memorias ya se guardan en el servidor**, por usuario (hasta 5), con su avance. Una imagen enviada desde una hoja queda guardada igual que una subida a mano.

## 3. Cómo funcionaría para el usuario

1. Calcula en la hoja, por ejemplo **Vigas**.
2. Pulsa **"Enviar a memoria"**, junto al botón de exportar que ya existe.
3. Se abre una ventana corta, con todo ya propuesto según la hoja:
   - **Memoria:** la última que usó; puede cambiarla por otra de sus memorias o crear una nueva.
   - **Sección:** para vigas, *4.5 Diseño de vigas*.
   - **Elemento:** *Viga nueva* (con su nombre, por ejemplo **V-101**) o una viga que ya está en la memoria, para reemplazarla.
   - **Imagen:** qué casilla de ese elemento ocupa.
4. Confirma. La imagen queda en la memoria y el avance se actualiza.
5. Si la memoria está abierta en otra pestaña, la imagen aparece sola, sin recargar.

El botón de descargar sigue existiendo para quien prefiera hacerlo como siempre.

## 4. Qué hoja alimenta qué parte de la memoria

| Hoja de cálculo | Sección de la memoria |
|---|---|
| Predimensionamiento | 4.1 Predimensionamiento de elementos |
| Losas aligeradas / viguetas | 4.2 Diseño de losa aligerada (*ya funciona desde el CAD*) |
| Losas macizas | 4.3 Diseño de losa maciza |
| Vigas (general, viga T, vigas continuas) | 4.5 Diseño de vigas (por viga) |
| Columna / columna II | 4.6 Diseño de columna (por columna) |
| Placas L | 4.7 Diseño de placa |
| Muros de contención | 4.8 Diseño de muro de concreto |
| Escaleras | 4.9 Diseño de escalera |
| Cimiento corrido | 4.11 Diseño de cimiento corrido |
| Zapatas (general, combinada, conectada) | 4.12 Diseño de cimentación |
| Muros de albañilería | 4.13 Diseño de albañilería |
| Espectro sísmico | Análisis de cargas: espectro de pseudoaceleraciones |
| Irregularidades | 3.2 Irregularidades (E.030) |
| Metrados | Análisis de cargas: metrado |
| Diseño en acero (columna, correas, compresión, tracción) | 5. Estructura metálica |

## 5. Plan por etapas

Cada etapa se entrega probada y publicada para revisarla antes de pasar a la siguiente.

### Etapa 1: base común
Se construye una sola vez y la usan todas las hojas:
- el botón "Enviar a memoria" y la ventana para elegir memoria, sección, elemento y casilla;
- la compresión de la imagen (el documento Word no se vuelve pesado);
- la recepción en el servidor, con las mismas reglas de hoy: cada usuario solo ve y modifica sus memorias, máximo 5 memorias, límite de peso de imágenes.

### Etapa 2: piloto con tres hojas
**Vigas, columnas y zapatas** (a confirmar en el punto 6). Se prueba el recorrido completo: calcular una viga, enviarla y verla en la memoria con su nombre, sin descargar nada. **El cliente lo prueba en producción antes de seguir.**

### Etapa 3: resto de hojas
Losas, placas, escaleras, muros, cimiento corrido, espectro, irregularidades, predimensionamiento, metrados y acero. Con la base hecha, sumar cada hoja es un trabajo menor.

### Etapa 4: memoria abierta en vivo
Si la memoria está abierta en otra pestaña, lo enviado aparece de inmediato.

### Etapa 5 (opcional, mayor valor): datos además de imágenes
Hoy la memoria recibe **imágenes** de los resultados. Un paso más es que hojas como vigas y columnas envíen también sus **datos**: sección, f'c, acero, verificaciones. En el Word saldrían como tablas editables y no como fotos, igual que ya hace la losa aligerada del CAD.

Más adelante, los datos de la hoja podrían guardarse junto con la memoria, para **recalcular y reenviar** un elemento sin volver a escribir todo.

## 6. Decisiones que necesitamos del cliente

1. **Hojas del piloto.** Proponemos vigas, columnas y zapatas. ¿Son las que más usan, o prefieren otras?
2. **Casilla ya ocupada.** Al enviar a un elemento o casilla que ya tiene imagen, ¿preguntar antes de reemplazar (recomendado) o reemplazar directamente, como hace hoy el CAD?
3. **Imágenes o datos.** ¿Empezamos solo con imágenes (más rápido, mantiene el aspecto actual) o planificamos desde ya la etapa 5 para vigas y columnas?
4. **Nombres de los elementos.** ¿El nombre (V-101, C-1, Z-2) lo escribe el usuario al enviar, o debe tomarse de un dato de la hoja?

## 7. Alcance y límites

- **Quién lo usa.** El botón solo aparece a los usuarios que pueden tener memorias de cálculo (roles gerencia, asistente y administración), igual que hoy la memoria.
- **Imágenes claras siempre.** Si el usuario trabaja en modo oscuro, la imagen enviada sale igual en fondo claro, para que el Word sea legible e impreso.
- **No cambia cómo se calcula.** Las hojas siguen calculando igual; solo cambia cómo llega el resultado a la memoria.
- **Las secciones sin hoja** (por ejemplo, cisterna) se siguen llenando a mano.
- **Las imágenes del análisis sísmico** (figuras 26 a 40 y modelo estructural) vienen del modelo de ETABS o del CAD. Conectarlas queda fuera de este plan y puede evaluarse después.

---

### Anexo técnico (para el equipo de desarrollo)

- **Precedente:** `MemoriaSyncController` (`resolveCalculo`, `storeCalculoImage`, `replaceLosaAligerada`) y `resources/js/cad/mixins/analysis/rcAligeradoDesign.js`.
- **Captura actual por hoja:**
  - `html2canvas` → `toDataURL` → descarga en `adm_desing_columnas.js`, `adm_desing_placasL.js`, `adm_losas_macisas.js`, `adm_zapata_*.js`, `adm_cimiento_corrido.js`, `cav2/adm_escaleras.js`, `cav2/adm_viguetas.js`, `predim/app/shared-runtime.js`, `irregularidades/tables.js`, `espectro-sismico/exportPDF.js`, `muros-contencion/capture.js`.
  - `Plotly.toImage` en aligerados v1/v2 y cimentación v2.
  - Vigas generales captura en el servidor (`VigaCaptureController`, `/capturar-viga-fragmento`, `sheets/export.js`).
- **Por hacer en cada hoja:** separar "generar imagen" (devuelve la imagen como data URL) de "descargar", para reutilizar la primera al enviar.
- **Nuevo:**
  - módulo compartido `resources/js/memoria-enlace/` (botón, ventana, compresión con `utils/optimizarImagen.js`, envío);
  - endpoint "recibir de hoja" sobre `MemoriaCalculo::saveImage()`, que además actualice la cantidad de elementos y sus nombres en `diseno_elementos` (`viga`, `nameVigas`, etc.) y el avance;
  - aviso a la pestaña de la memoria abierta con `BroadcastChannel`.
- **Reglas que se mantienen:** dueño por `user_id`, `memorias.max_por_usuario` (5), `max_kb_imagen` y `max_mb_imagenes`, middleware `role:root|gerencia|asistente`.
- **Casillas de la memoria:** `vigaImages[i][0..3]`, `columnaImages[i][0..2]`, `placaImages`, `cimentacionImages`, `predimImages[0..15]`, `losaImages` (CAD), `disenoLosaMacizaImages`, `disenoMuroConcretoImages`, `disenoEscaleraImages`, `disenoSimientoCorridoImages`, `disenoAlbanileria`, `espectroPseudoaceleracionesImages`, `metradoCargasImages`, `irregularidadImages`, y las de la sección 5 (`disenoColumnaMetalica`, `disenoCorreaMetalica`, …).
