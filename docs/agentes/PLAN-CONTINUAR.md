# Plan para continuar (28/11, actualizado 08/12/2026)

> **Empieza por la sección «08/12».** Lo que sigue después (02/12 y anteriores) es historia: sirve
> para entender por qué el código es como es, no para decidir qué hacer ahora.

## 09/12 — AVANCE DE LA LISTA B (leer antes que «08/12»)

| Punto B | Estado | Commit |
|---|---|---|
| B.1 Empalmes de vigas | **Hecho**: detalle «EMPALMES TRASLAPADOS PARA VIGAS» con tabla VALORES DE "M" (E.060 12.15, 21.5.2.3, 12.2.4) | `127283ad` |
| B.2 Nombres de placas | **Hecho**: el tipo toma el rótulo del ingeniero (PL1/PL2/C3); sin rótulo, numeración sin repetir | `127283ad` |
| B.3 Marcas 1-1 / 2-2 | **Hecho**: en la viga típica del pórtico, lejos de columnetas | `127283ad` |
| B.4 Viga chata | **Hecho**: VCH en bordes de vacío/escalera/ducto y maciza paralela a viguetas; ducto y ascensor como vacío; entra al cuadro de vigas | `127283ad` |
| B.5 Cimentación alta | **En parte**: el paso a paso pregunta el qadm (E.050 art. 17); con zapatas > 50 % de la planta propone platea (`91a12334`). Zapata corrida bajo placas y losa de la cisterna: en un agente (rama de worktree), por integrar | `127283ad`, `91a12334` |
| B.6 Sótano | En un agente (rama de worktree), por integrar | — |
| B.7 Cuadro de irregularidad | **Hecho**: 9 irregularidades E.030 (Tablas 8 y 9) en las especificaciones; del análisis (con R = Ro·Ia·Ip) o POR VERIFICAR | `127283ad` |
| B.8 Maciza del semisótano | En el mismo agente de B.6 | — |
| B.9 Estribos por piso | **Hecho**: el CAD manda V2/V3 por tipo y piso; el resto se abre/cierra con E.060 11.3.1.1, 11.5.7.2, 21.4.5.4, 21.6.4.5 (tope despacho 0.25); sin análisis 0.20 | `0e842b40` |
| B.10 Encimados previos | En un agente (rama de worktree), por integrar | — |
| B.11 pressure-chart | **Hecho**: la prueba usa CDP (browserFixture) en vez de --dump-dom; el gráfico estaba bien | `127283ad` |

**Tarde del 09/12 (Emes `3ed38985`, en producción tras `git pull` + `optimize:clear`):** B.5 zapata corrida y
cisterna, B.6/B.8 sótano y muros de sótano, B.10 encimados en 0; observaciones del ingeniero del cliente (reunión
09/12): cortes de vigas numerados por tramo «1·2·1» (columnas y placas sin marca: su nombre remite al cuadro),
cada zapata con su Hz («no siempre son máximas»); aceros en planos nuevos: bastones de vigas con sismo aproximado
(E.030 estático + portal, solo pórticos sin placas y sin análisis; no agranda secciones), acero de columnas en el
pórtico (llamada, empalmes en la mitad central E.060 21.6.3.2, gancho en la cimentación); cuadro de viga de
cimentación, corte de cisterna, escalera completa; paquete de detalles como edificio9 (isométrico y recubrimiento
de losa maciza, ganchos, tablas generales en cada lámina). La biblioteca publicable cambió (estándar 95 piezas):
copiar `storage/app/private/agente/biblioteca-publicable/` al servidor. Pendiente: 1 par de traslapes que solo
quita la limpieza final en PLANTAS GENERALES con zapatas; altura de agua de la cisterna como dato del proyecto;
marca A-A de la cisterna en planta; restos («3», «A», «V») en el isométrico del aligerado de la biblioteca; ver
edificio9 en el visor real (DXF de 171 MB); rol de la cuenta del especialista (sin rol «cliente» no ve detalles).

**Noche del 09/12 (segunda ronda del especialista, PLANTAS GENERALES en producción):** pórticos solo con acero
corrido (`CRITERIOS.vigas.soloCorridas`; bastones solo si la sección no lo toma en una capa) y el rótulo de la viga
no queda cruzado por la cota del traslape; bastones de vigueta ln/3 iguales a ambos lados del apoyo (también en
el extremo); nombre de la viga dentro de la viga, en cada tramo y fuera de la línea del eje; tabiquería lineal
(muros continuos, sin ventanas ni puertas: `murosLineales`); zapata aislada antes que platea fuera de suelo S3/S4
(la recomendación ya no toma un «confírmalo» como corrección del ingeniero); cortes de cimiento de la biblioteca con
cotas (cimiento, sobrecimiento y muro) y el ancho del ladrillo de este proyecto (0.13 soga / 0.24 cabeza).
Pruebas en `tests/agente/observaciones-especialista-0912.test.mjs`.

Las ramas de los agentes están en `.claude/worktrees/agent-*` (junctions a `node_modules` y `storage/app/private`:
borrar SOLO con `cmd /c rmdir`, nunca `rm -rf`). Se integran a `Emes` revisando cada diff, pruebas y flujo completo.

## 08/12 — DÓNDE ESTAMOS Y POR DÓNDE SEGUIR

### A. Estado

- **Rama única: `Emes`** (la de producción). `entrenamiento-90` está cerrada: no usarla. Todo se trabaja en
  la carpeta principal del repo y va directo a `Emes`.
- **Producción (ryaie.com) = `Emes` `4c3155aa`**, desplegado el 08/12 a las 19:05 (manifest comprobado).
- **Qué pidió el ingeniero del cliente (observaciones del 08/12)** y cómo quedó:

| Observación | Estado | Commit |
|---|---|---|
| «Aligerado siempre aligerado» (pidió solo aligerado y salió también maciza) | **Hecho**: la losa es aligerada salvo que el ingeniero pida maciza; el chat ya no lee «sin losa maciza» como «con maciza» | `fc7e1e2b` |
| Acero en zapatas | **Hecho**: detalle por tipo de zapata (corte A-A con parrilla real, planta con malla, gancho 90° de 12db E.060 7.1, recubrimiento 7.5 cm E.060 7.7.1) y detalle de platea | `906582ae` |
| Cortes de viga | **Hecho**: «CORTES DE VIGAS» 1-1 (apoyo) y 2-2 (centro de luz) por sección, con segunda capa cuando no entran (E.060 7.6.1) | `906582ae` |
| Detalles de ladrillo en paredes | **Hecho**: muros achurados en los pórticos y detalles de albañilería del despacho legibles | `2abe01b1`, `db84a62e` |
| Cortes de columna y placa | **Hecho para placas**: el lector suma placas/columnas rotuladas fuera de los cruces (núcleo en U, L de esquina, columna junto a la cisterna); cuadro de placas con núcleos Ø5/8" y alma Ø1/2" @0.15 en dos capas | `6157f0c6` |
| Más presentación | **A medias**: ver la lista B | — |

- **Proyecto de referencia: `edificio9`** (código anónimo del manifiesto `pares.json`; 9 pisos + sótano y
  semisótano; arquitectura y estructuras del ingeniero en el mismo DWG). El usuario lo eligió como el
  expediente más completo: **la meta es que el agente lo resuelva al 100 % y detallado**, pero con
  reglas generales (cualquier plano de arquitectura que llegue), nunca tallado a ese proyecto.
- **Métricas de hoy** (internas, NO son la nota del ingeniero, no venderlas como calidad):
  - Lectura (27 módulos, `node scripts/agente/evaluar-lectura.mjs`): F1 de columnas 96.7 %, misma sección 91.4 %,
    placa/columna como el ingeniero 96.0 %. `edificio9`: 15/15.
  - Flujo completo (`node scripts/agente/probar-flujo-completo.mjs`): 37/39 planos llegan a láminas + metrado +
    Excel. Los 2 restantes paran a propósito (módulo con postes metálicos → pregunta; `dc04` no es arquitectura).
    `edificio9`: 11 láminas, 9 niveles, 0 encimados, 80 s.

### B. Lo que falta (comparado contra las láminas del ingeniero en `edificio9`), en el orden a seguir

Cada punto: qué falta → dónde se toca → con qué se sustenta → cómo se verifica.

1. **Empalmes de vigas («VALORES DE "M"»)** — fácil, primero.
   - El ingeniero pone DOS detalles de empalmes: el de columnas (ya sale) y el de vigas: tabla «VALORES DE "M"»
     (M inferior / M superior según H < .30, H > .30, por diámetro) + «No empalmar más del 50 % del área total».
   - La pieza ya está en la biblioteca del despacho (`storage/app/private/entrenamiento/biblioteca/estandar/`, clave
     `empalmes`), pero `laminas/detallesEstandar.js` elige **una sola pieza por clave**. Separar la clave en
     `empalmes_columnas` y `empalmes_vigas` (por el texto «PARA COLUMNAS» / «M Inferior») en `scripts/agente/extraer-biblioteca.mjs`
     y en `ORDEN`/`FAMILIA_ESTANDAR` (vigas → familia `portico`), y republicar la biblioteca
     (`php artisan agente:publicar-biblioteca` en el servidor).
   - Verificar: `edificio9` muestra los dos detalles; `node --test tests/agente/*.test.mjs`.
2. **Nombres de placas como el ingeniero.** Hoy el agente numera PL1 = la L y PL2 = la U; el ingeniero, al revés.
   Cuando la lectura trae `rotulo` (campo nuevo en `lectura/lectorPlano.js`), `tiposDeColumna` debe usar ese
   nombre para el tipo. Sin rótulo (arquitectura pura), se queda la numeración actual.
3. **Marcas de corte 1-1 / 2-2 en los pórticos.** Los cortes de vigas ya existen (`laminas/cuadroColumnas.js` →
   `cortesVigas`), pero el pórtico no dice dónde se cortó. Poner las marcas en `planos/porticoPlano.js`: 1-1 a
   una distancia ~h del apoyo, 2-2 a media luz, en la viga de cada sección que tiene corte. Sin solapar
   cotas ni textos (`revisar_laminas` debe dar 0 encimados).
4. **Viga chata en el cuadro de vigas.** El ingeniero hace cuadro «VIGA CHATA» (h = espesor de losa) aparte.
   El código ya la nombra (`cuadroVigas`: `VCH` → «VIGA CHATA»), pero solo si la planta trae vigas `VCH`: revisar
   que las vigas chatas bajo tabiques (E.060 / criterio del despacho) se generen en edificios y entren al cuadro.
5. **Cimentación de un edificio alto.** Con qadm = 1.50 kg/cm² ASUMIDO y 9 pisos, las zapatas salen enormes
   (Z1 14.02x8.46, 86 % de la planta) y 5 no cumplen cortante/punzonamiento; 3 vigas de cimentación no cumplen.
   - Pedir el qadm del EMS **antes** de dibujar (pregunta del agente, no aviso al final); con área de zapatas > 50 %
     de la planta, proponer platea (y decirlo con su porqué).
   - El ingeniero usa además **zapata corrida bajo placas** («ZAPATA CORRIDA Hz = 0.70 m Df = -5.75 m») y
     **zapata de la cisterna**: hoy no se generan. Placa → zapata corrida a lo largo de la placa (mismo diseño de
     `diseno/zapata.js` por metro lineal); cisterna → losa de fondo (leer «CISTERNA» en la planta de sótano).
6. **Sótano y semisótano.** El agente lee la planta del 1er nivel; las plantas de sótano traen la cisterna, la C3 y
   los muros perimetrales (muros de sótano / contención, 0.25 m). Falta: elegir esas vistas como niveles bajo
   tierra, metrar muros de sótano y dibujar su detalle (empuje de tierra: E.050 / E.060, leer la norma antes).
7. **Cuadro de irregularidad (E.030)** — el ingeniero lo pone en las especificaciones («VER CUADRO DE
   IRREGULARIDAD»). Generarlo con las irregularidades que ya calcula el análisis; si no hubo análisis, marcar «por
   verificar», no inventar valores.
8. **Losa maciza donde el ingeniero la pone (semisótano, isométrico de maciza)** — SOLO si el cliente no pidió «solo
   aligerado». La regla vigente: aligerada salvo pedido explícito (no romper `tests/agente/siempre-aligerado.test.mjs`).
9. **Estribaje por nivel en columnas/placas.** El ingeniero abre el resto de 0.20 → 0.225 → 0.25 en pisos altos;
   sale de SU análisis, no de la norma. No copiarlo a ciegas: hacerlo solo cuando el diseño de Análisis Estructural
   lo justifique por piso. Mientras tanto, 0.20 en todos (lado seguro).
10. **Encimados que ya existían**: dos planos sueltos del grupo `nuevo` dan 67 y 6 encimados en
    `probar-flujo-completo` (las líneas con «encimados» distinto de 0). No los introdujo
    el trabajo del 08/12 (medido antes y después), pero frente al cliente se ven igual.
11. **Pruebas rojas previas**: la de `pressure-chart` (falla desde antes del 08/12, no es de estos cambios).

Después (de la historia de abajo, siguen vigentes): sismo vertical U3, diferencia con ETABS (pedir «Mass Summary by
Story» y «Story Stiffness» del MISMO modelo), análisis por bloque con junta sísmica.

### C. Preparar la otra PC

1. `git fetch origin && git checkout Emes && git pull` (comprobar `git log -1` = este commit o posterior).
2. `composer install` y `npm install`. Copiar `.env` a mano (las claves de IA van solo en `.env`, nunca en Git ni en
   mensajes).
3. **Datos privados — NO están en Git, copiarlos a mano (USB/red), y nunca subirlos ni mandarlos a una IA:**
   - `storage/app/private/entrenamiento/` completo: `estructuras/` (DWG y `pares.json`), `cache/` (JSON aplanados; sin
     ella cada lectura tarda minutos: `node scripts/agente/volcar-planos.mjs` la regenera), `biblioteca/`, `casas3d/`.
   - `storage/app/private/normas/` (textos de E.030, E.050, E.060, E.070, ACI 318-14, EC2): los números del agente se
     comprueban contra estos textos.
   - `storage/app/private/agente/` (biblioteca publicable).
4. Comprobar:
   - `node --test tests/agente/*.test.mjs tests/frontend/etabs-*.test.mjs` → 649 pruebas, todas en verde salvo las
     previas que dependan del navegador local.
   - `node --max-old-space-size=8000 scripts/agente/evaluar-lectura.mjs` → los números de la sección A.
   - `php artisan test` (solo con SQLite en memoria; hay una barrera en `TestCase`, no quitarla).

### D. Cómo se trabaja (reglas que el usuario fijó; la otra PC no tiene la memoria de esta sesión)

- **Cada número de ingeniería sale de la norma leída** (`storage/app/private/normas/<norma>/norma.utf8.txt`, citar
  artículo) **o de un criterio del despacho medido en sus planos** (decir de dónde). Nada «de memoria».
- **General, no tallado**: cada regla debe servir para cualquier arquitectura. Probar siempre con todos los planos
  (`evaluar-lectura`, `probar-flujo-completo`) y comparar antes/después (sin regresiones).
- **Verificar lo que se dibuja mirándolo**: `node scripts/agente/ver-contenido.mjs` (un cuadro o detalle suelto a
  PNG) y `node scripts/agente/ver-recorte.mjs` (el dibujo original del ingeniero alrededor de un texto) para comparar;
  y el visor real antes de decirle al usuario que está listo. Cero encimados, cero símbolos rotos, rótulo completo.
- **Git**: `git add` archivo por archivo (varias sesiones editan el repo), nunca por carpeta. Commits en español con
  `Co-Authored-By`. Build (`npm run build`) + commit de `public/build` + push a `Emes` **una sola sesión, la última**.
  Después del push, darle al usuario los comandos para el servidor:
  `cd ~/domains/ryaie.com/public_html && git log -3 --oneline && php artisan optimize:clear` y Ctrl+F5 en `/software/predim2`.
- **Sin nombres de clientes ni datos de proyectos en lo que se sube** (usar los códigos del manifiesto: `edificio9`, …).
- **Pocos tokens, resultados profesionales**: el usuario lo pidió explícitamente. Un benchmark fijo (`edificio9`),
  diagnósticos con scripts sobre la caché, nada de exploraciones largas sin resultado.
- La calificación que vale es la del ingeniero del cliente, no las métricas internas.

### E. Archivos clave del trabajo del 08/12

- `resources/js/ingenieria/lectura/lectorPlano.js`: `columnasEnVista` (cruces + rotulados), `rotulosDeElementos`,
  `formaDeContorno` (L/T/U), `espesorDeContorno`, `contornos` (cierre con 5 mm de luz).
- `resources/js/ingenieria/laminas/cuadroColumnas.js`: `tramosDePlaca`, `armadoDePlaca`, `dibujarPlaca`, `cortesVigas`.
- `resources/js/ingenieria/criterios/criteriosEstructurales.js`: `CRITERIOS.placas` (con sus fuentes).
- `resources/js/ingenieria/laminas/detallesTipicos.js`: `detalleZapata`, `detallePlatea`, `leerAcero`.
- `resources/js/ingenieria/laminas/laminasPlantilla.js`: lista de contenidos de las láminas (dónde entra cada detalle).
- Pruebas: `tests/agente/placas-rotuladas.test.mjs`, `tests/agente/detalles-acero.test.mjs`,
  `tests/agente/siempre-aligerado.test.mjs`.

## 0. Estado al 02/12 (lo de abajo es historia hasta el 30/11)

- **Producción (`Emes` `d253584`)**: todo lo de `entrenamiento-90` hasta `afd1313`. Incluye el análisis en segundo plano (`X-Motor-Async`, `GET api/backend/trabajo/{id}`, plazo en `proc_open`), la casilla «con análisis estructural», exportar a Excel el diseño de vigas, textos girados medidos, viga embebida en muro, rótulo de paño que esquiva líneas y notas de cortes legibles.
- **Orden acordado con el usuario**: (1) cruce pregunta/modal/alerta + casilla de análisis — hecho; (2) dibujo por reglas generales, no tallado a un módulo — a medias; (3) normativa por elemento (E.060, ACI 318, Eurocódigo 2; no citar artículos no leídos) — hecho: herramienta `norma_elemento`, 47 citas comprobadas contra los textos privados (`node scripts/agente/verificar-citas-norma.mjs`). ACI leído en la edición 2014 (318-19/25 no disponibles); Eurocódigo sin EN 1990 ni EN 1998-1. Es comparación y revisión de medidas: el diseño sigue con la E.060.
- **Pendiente del punto 2, visto en el visor real (VINCHOS XIV)**: tipo de columna («C2») pegado al rótulo vertical de la viga; contorno de columnas poco visible sobre la malla de la platea; llamadas de acero de la platea en azul oscuro sobre rojo; medir textos inclinados (solo se miden los de 0° y 90°).
- **Motor vs ETABS (edificio de muros, 4 pisos)**: el motor sale más flexible (periodo en X 0.547 s contra 0.374 s; derivas +31–39 %). Descartado: masa, material, viga variable, malla, losas, ejes de vigas. Las tablas de ETABS recibidas traen puntos que no existen en el `.e2k` (re-exportado después): pedir `.e2k` y tablas (Story Stiffness, desplazamientos por piso) del **mismo** modelo antes de seguir.
- **Sin hacer**: sismo vertical (U3), análisis por bloque con junta sísmica, secciones Z, f'c/estribos/malla que no redibujan.
- La nota que vale es la del ingeniero del cliente, no las métricas internas (dibujo 70 %, metrado 19 % a ±5 %).

## 1. Estado al salir

| Qué | Dónde está |
|---|---|
| Motor Python en producción | **Funcionando.** Instalado por SSH en `~/motor-python/venv` como *envoltorio* (el hosting ya no deja crear `venv`). Las subidas no lo borran. |
| Producción (rama `Emes`, ryaie.com) | `d611226`: instalación del motor que termina, nudos sueltos sin alterar el análisis, Check Model como ETABS, diseño de columnas en lote, planos nuevos. |
| **Sin subir a Emes** (solo en `entrenamiento-90`) | `c8f9a36` espectros de norma E.030 del .e2k + casos solo-X sin sismo fantasma en Y · `b720b08` caché de respuestas por modo |

Los dos commits sin subir están probados en local; **se suben juntos con el paso 3.1** (sin el modo por lotes, la caché no ayuda en el servidor, pero tampoco estorba).

## 2. Preparar la otra PC

1. `git fetch && git checkout entrenamiento-90 && git pull`.
2. `composer install`, `npm install`.
3. Motor local: `cd python-backend && python -m venv venv && venv\Scripts\python -m pip install -r requirements.txt` (Python 3.11; con 3.12+ `numpy==1.24.3` no instala).
4. **Datos privados (no están en Git, copiarlos a mano, nunca subirlos):**
   - `storage/app/private/entrenamiento/` (planos DWG de entrenamiento y su caché),
   - `storage/app/private/agente/biblioteca-publicable/`,
   - el `.e2k` de prueba del usuario: `MODULO 15.e2k` (estaba en Descargas).
5. Comprobar: `php artisan test --filter MotorPython` y
   `node --test tests/agente/*.test.mjs tests/frontend/etabs-*.test.mjs` (la de interfaz a 1480 px ya fallaba antes: no es de estos cambios).

## 3. Siguiente trabajo, en orden

### 3.1 Análisis sísmico en lote — HECHO y en producción (Emes bb1e8b1, 30/11)
- `seismic-analyze-batch`: los casos en una llamada, el modelo viaja una vez. MODULO 15: motor 73 → 27 s, CAD completo 235 → 60 s, los 6 casos idénticos. **En el servidor no está medido.** Si el proxy corta la petición larga, el CAD cae a un caso por vez.
- Queda margen: el modal corre 2 veces por caso (~1.9 s).

### 3.2 Componente vertical (U3)
- El aviso ya es uno solo. Falta la dirección Z en el motor. El «≈0.4 %» que decía venía de otro modelo; un comentario de `core.js` mide ahí mismo 40.99 contra 44.93 t de ETABS (~9 %): **medirlo antes de llamarlo chico**.

### 3.3 Nudos sueltos — corregido y en producción (Emes bb1e8b1, 30/11)
- **`d611226` tenía un error:** un nudo suelto CON MASA se fija pero su masa sigue contando en el cortante (+3.6 % en la prueba) y no vibra. Corregido en `seismic/inputs.py`; prueba con referencia independiente en `tests/test_nudos_sueltos.py`.
- MODULO 15 no está afectado: 0 nudos aislados, resultados iguales antes y después. Los 47 avisos eran falsa alarma.

### 3.4 Dibujo / entrenamiento (lo que venía antes)
- Métrica interna de dibujo: 70 % global, 56 % por elemento (`node scripts/agente/evaluar-dibujo.mjs --json=<archivo>`). Lo que falta son decisiones por módulo del ingeniero (no reglas): pedir al ingeniero que califique y pruebe «aprende mi estilo de este plano» con 2–3 planos suyos.
- Planos nuevos: `node scripts/agente/probar-flujo-completo.mjs` (todos los planos, incluidos los sueltos). Hoy: 36 OK, `dc04` reconocido como cuadro de refuerzo, ILO 11 con «columnas de 0.25x0.25 en todos los cruces».

### 3.5 Para producción (30/11)
- `php artisan agente:verificar` en el servidor: motor (análisis real), biblioteca, IA, cron, límites, persistencia. Página equivalente: `/software/etabs/agente/estado-produccion` (root o gerencia).
- **Decidido y en producción (Emes d8fd936):** el rol `cliente` recibe solo `estandar` y `corte_cimiento`. NO usar `AGENTE_BIBLIOTECA_ROLES=…,cliente` para abrir más: los otros tipos son proyectos reales completos.
- **Cron:** antes de encenderlo, `php artisan produccion:simular-cron`. Tras meses apagado puede dar de baja cuentas vencidas sin su aviso previo (el aviso también lo manda el cron).
- La prueba de interfaz a 1480 px falla porque su compilado pierde los estilos de `App.vue`; producción los tiene. Arreglar la prueba, no la interfaz.

### 3.6 Diseño que antes no existía (30/11, tarde; en producción, Emes 6192621)
- **Error de seguridad corregido:** las zapatas cargaban los pisos del formulario (1 si estaba vacío) aunque el agente hubiera leído 2, 3 o 9 niveles.
- `diseno/zapata.js` y `diseno/vigueta.js` (E.060, artículos leídos en el texto): acero y verificaciones; se dibuja y se metra el mismo acero. Si el ingeniero no fijó Hz, el agente sube el peralte hasta que cumplan.
- `agente/estadoDeUso.js`: NO USAR / BORRADOR / LISTO PARA REVISIÓN, en el resumen del chat.
- Metrado contra los Excel del ingeniero: 18 → 19 % de partidas dentro de ±5 % (33 → 37 % dentro de ±15 %). Partidas que faltaban: 46 → 20. Medianas: cimentación concreto −14 → 0, solado −36 → −3, cimiento +29 → +3, eliminación −72 → −17.
- **Siguiente, por peso:** 1) diseño de vigas con las fuerzas del análisis (su acero sale −40 %); 2) platea; 3) losa maciza; 4) columnas con diseño por defecto. VSa, sobrecimiento y área de losa (neta o bruta) dependen del criterio de cada proyecto: preguntarlo.

### 3.7 Vigas, platea y losa maciza (30/11, noche; en producción, Emes e7bee72)
- `diseno/viga.js`: corridas por sección y bastones por apoyo (E.060 21.5), cortante por capacidad. Demanda del análisis (`vigas` en el paquete del CAD, envolventes ENV Max/Min) o, sin él, de la gravedad. Solo usa fuerzas de la MISMA sección. Si la sección no alcanza, se peralta de 5 en 5 cm y se avisa.
- `diseno/platea.js`: platea (método rígido) y losa maciza.
- Estado de uso: exige además la revisión E.030 en regla. **VINCHOS 8 llega a LISTO** con el ciclo completo (motor real, datos supuestos). Los módulos con zapatas aún no: falta diseñar la viga de cimentación; tampoco los que tienen vigas chatas, de borde o cumbrera.
- Metrado: acero de vigas −40 → −28 %, concreto −10 → −6 %. Global igual: 19 % a ±5 %, 36 % a ±15 %.
- Ciclo en un módulo con placas (ILO 7): no terminó en 10 min en local; medir y acelerar el diseño de columnas.

### 3.8 Vigas de cimentación, secundarias y velocidad (30/11, noche; en producción, Emes 741f432)
- `diseno/viga.js`: viga de cimentación con Pu·e de cada zapata (E.060 21.12.3) y secundarias (volado, chata, cumbrera). Bajo una zapata excéntrica nunca va cimiento ciclópeo. La medianera se alarga junto al lindero.
- Dos ejes con el mismo nombre (ILO 7): `distinguirRepetidos` los separa («14A») y avisa; antes salían vigas en diagonal.
- Velocidad del diseño de columnas (`_refinar_las_que_gobiernan`): solo refina los signos que pueden gobernar. Resultado IDÉNTICO (50 982 números, diferencia 0). VINCHOS 8: 95 → 43 s el ciclo; ILO 7: de no terminar en 10 min a 3 min 26 s. En el servidor no está medido.
- Corregido: dos L de la misma caja y distinto espesor compartían la superficie DIBUJADA en un lote (el D/C no estaba afectado).
- ILO 7 con el motor real: no cumple deriva (0.0165) ni columnas (1.80): falta proponer placas o secciones mayores.
- **Siguiente:** que el agente proponga el sistema resistente cuando no cumple deriva (placas/secciones) y repita el ciclo; vigas internas sobre muros; metrado (19 % a ±5 %).

### 3.9 Columnas mal orientadas en el modelo y planta mal leída (01/12; en la rama, sin subir a Emes)
- **Error grave en producción (741f432 y anteriores):** `modeloE2k` ponía la medida en Y como peralte D, que en ETABS y en el motor va sobre X: toda columna o placa no cuadrada entraba girada 90°, y las L/T todas mirando igual. Derivas, torsión, ratios y reacciones no valen. Corregido con `analisis/orientacionColumna.js` (D/B y ANG desde el contorno). Comprobado: 16 posiciones de L y T contra el contorno dibujado, y ANG = espejo en el motor. Torsión falsa: VINCHOS 1 1.55 → 1.12, VINCHOS 5 1.65 → 1.02.
- El paquete de diseño pasa a `version: 2`; el agente rechaza los de la 1 (modelo girado).
- **Compuerta** `analisis/fidelidad.js`: ejes de la arquitectura que no se leyeron (línea quebrada antes de la burbuja), junta sísmica y secciones sin orientar dejan el módulo en NO USAR. ILO 1, 2, 7 y 8 pierden ejes; VINCHOS 1, 3, 5, 14 e ILO 8 tienen una sección Z o irregular.
- **ILO 7 no fallaba por falta de placas:** el agente no leía los ejes 17 y 18 con sus columnas. El arreglo de lectura está guardado en `storage/app/private/entrenamiento/parches/ejes-con-quiebre-junta-sismica.patch`: lee bien, pero las láminas aún no dibujan dos ejes a 5 cm (textos encimados en ILO 1, 2 y 7).
- **Barrido (30 planos, datos de sitio supuestos):** 13 cumplen deriva, 17 no; de los 17, 7 tienen la planta mal leída. De los 10 bien leídos probé 4: alargar las placas 0.50 m por ala hace cumplir 4 de 4; vigas +10 cm, 1 de 4; columnas rectangulares +10 cm, 1 de 4.
- **Siguiente:** 1) dibujar y analizar por bloques la junta sísmica (aplicar el parche); 2) secciones Z; 3) escalar solo el cortante dinámico/estático; 4) proponer alargar placas y repetir el análisis.

### 3.10 El agente dibuja los cambios (01/12; en producción, Emes a273963)
- En producción (Emes 9f1894d): `corregir_estructura` y `datos_proyecto` rehacen las láminas; `editar_laminas`; panel nuevo; juntas sísmicas por bloques.
- En la rama, SIN subir: `cambiar_elemento` (viga de un eje o tramo, columna/placa, zapata, viga de cimentación): `agente/cambiosElementos.js` (entiende el pedido sin IA y lo aplica) y `skills/elementos.js`. La medida del ingeniero se respeta y se dice si cumple; quita el análisis anterior; se guarda con el proyecto; «quita mi cambio» lo deshace.
- Corregido en la rama (errores que están en producción): al rehacer, el agente leía sus propias láminas como arquitectura (podía cambiar el techo a dos aguas); un cambio abría el formulario; al recargar la página se perdían las decisiones; la losa maciza del baño cubría toda la franja entre apoyos.
- Probado en el visor real con `VISOR_PASOS` (pedir por el panel, seleccionar, mover, borrar, deshacer): `window.__novacadPrueba.textos(parte, seleccionar)`.
- **Siguiente:** análisis por bloque (`storage/app/private/entrenamiento/parches/paquetesPorBloque.js`), secciones Z, proponer alargar placas cuando no cumple deriva (ya hay con qué aplicarlo: `cambiar_elemento` en placas), f'c/estribos/malla, conservar las ediciones a mano al rehacer.

### 3.11 Propuesta de placas, motor de L y encuadre (01/12; en producción, Emes 0af170f)
- **Error del motor en producción:** toda L de lados distintos se analizaba con los ejes fuerte y débil intercambiados (`seismic/section_principal.py`). Las L de lados iguales, las contrastadas con ETABS, no lo revelan. 81 pruebas contra teoría y voladizo de OpenSees. **El barrido de 3.9 (13/17 y «alargar placas 4 de 4») no vale:** con el motor corregido cumplen 13 de 30, pero con otras derivas. El ejecutable local `ETABS2_BACKEND_RELEASE` no tiene el arreglo. El paquete de diseño pasa a `version: 3`; los anteriores se rechazan.
- **Propuesta:** si no cumple la deriva, Análisis Estructural prueba con análisis reales cuánto alargar las placas sin tapar vanos (`analisis/holguraPlacas.js`), luego vigas y columnas, y recorta a lo mínimo (`cad/engine/propuestaRigidez.js`). Viaja con el diseño; el ingeniero acepta con un botón (`aplicar_rigidez`), se redibuja y se vuelve a analizar. La propuesta lleva la firma de la estructura: no se aplica dos veces.
- Probado de punta a punta (proponer → aplicar → redibujar → reanalizar) en ILO 3, 4, 5, 6 y VINCHOS 2, 5, 10: cumplen y el reanálisis da la deriva prometida, 0 encimados (ILO 3: reanálisis no terminó en la prueba). 6–13 análisis, 20–110 s en local.
- **Errores de producción hallados en el visor:** `zoomTo` recibía una distancia donde va un factor y la vista se alejaba tras dibujar (parecía que la lámina no cambiaba); «aplica el diseño» volvía a abrir el formulario y dejaba el ciclo esperando; la deriva se comparaba redondeada a 4 decimales.
- **Pendiente visto:** en la planta de tabiquería el visor pinta a medias el relleno de las placas (los achurados están completos en el dibujo; partirlos en rectángulos no lo cambia). La propuesta no corrige la torsión (ILO 6 sigue en 3.2).

### 3.12 Contaminación entre planos (01/12; en producción, Emes 21bffce)
- Reporte del usuario: abre el módulo 14 y la lámina sale como módulo VIII. No se reprodujo abriendo VIII y luego XIV con sus nombres (28 planos dan su módulo). Sí se reprodujeron dos causas: dos DWG con el mismo nombre compartían datos (rótulo «MODULO VIII», vista y cambios) y «aplica el diseño» tomaba el último diseño del navegador sin mirar de qué plano era.
- `agente/identidadPlano.js`: el plano se reconoce por su módulo y sus ejes. Los datos, el modelo y el diseño llevan `plan`/`identidadPlano`. Un diseño sin plano (modelo abierto a mano en Análisis Estructural) pide confirmación.
- **Pendiente:** captura del usuario para saber si era una de esas dos; al alternar dos archivos con el mismo nombre se vuelven a pedir los datos.

### 3.13 Escala según el tamaño del módulo (01/12; en la rama, sin subir a Emes)
- La captura del usuario del módulo XIV aclaró el reporte de 3.12: la geometría era del XIV, pero compuesta con la escala de un módulo grande (tope fijo 1/50). Medido en 27 módulos: hasta 4.9 m entre ejes extremos el ingeniero usa 1/25 (VINCHOS 14 y 15, ILO 10; ILO 9 a 1/20), de 6.1 m en adelante 1/50 y más de 25 m 1/75. `factorModuloChico` en `laminasPlantilla.js`; a 1/25 cimentación, cimiento y losa van juntos.
- **En producción faltan los detalles estándar:** `storage/app/private/agente/biblioteca-publicable` no viaja con Git. Paquete listo en `storage/app/private/agente/biblioteca-para-servidor.zip`.
- **Pendiente visto en el XIV:** malla de la platea (el ingeniero la dibuja; hoy depende de la consulta), rótulos C2/C3 sobre columnetas en cimiento corrido, texto del paño cruzado por los fierros.

## 4. Cómo verificar en local
- Análisis completo en el navegador real: `npx vite --port 5173 --strictPort` y
  `node scripts/agente/probar-analisis-cad.mjs "<modelo.e2k>" --sin-diseno` (imprime `MOTOR …` con tiempo por llamada; `GUARDAR_LLAMADAS=<carpeta>` guarda los payloads; `DIAG_CHECK=1 … --captura=x.png` revisa la conectividad y el Check Model).
- Láminas en el visor real: `AGENTE_DXF=x.dxf node scripts/agente/probar-laminas.mjs "<arq.dwg>" "primer nivel" x.svg` y `VISOR_DEV=1 node scripts/agente/ver-en-visor.mjs x.dxf <carpeta>`.

## 5. Subir a producción (solo cuando el usuario lo pida)
Compilar en una copia aparte, NUNCA en la carpeta principal: ahí otras sesiones tienen trabajo sin commit que se publicaría, y `git clean public/build` borraría su compilado.
1. `git worktree add C:/laragon/www/_emes-deploy Emes`; dentro: `git merge --ff-only origin/Emes` y `git merge --no-ff entrenamiento-90`.
2. Junctions a `node_modules` y `vendor` (PowerShell `New-Item -ItemType Junction`), `npm run build`.
3. Comparar con el compilado anterior (entradas, archivos, tamaños) y correr pytest. `app.css` sale ~12 KB menor: son clases de la pantalla de errores de Laravel que venían de vistas en caché.
4. `git add public/build`, commit, `git push origin Emes`.
5. Quitar SOLO los enlaces (`[System.IO.Directory]::Delete(ruta, $false)`) y después `git worktree remove`. Nunca `rm -rf` con los enlaces puestos: borra los originales.
6. Comprobar que `https://ryaie.com/build/manifest.json` coincide con el publicado y, en el servidor, `php artisan agente:verificar`.

## 6. Reglas que no hay que olvidar
- Las pruebas PHP ya solo corren con sqlite en memoria (`phpunit.xml` + barrera en `tests/TestCase.php`); no quitar ninguna de las dos.
- Commits archivo por archivo (`git add <archivo>`), nunca por carpeta: otras sesiones editan el repo.
- Nada de datos de clientes ni DWG en Git ni a proveedores de IA; claves solo en el `.env` del servidor.
- No presentar métricas internas como calidad: la nota que vale es la del ingeniero.
- Verificar láminas en el visor real antes de reportarlas.
