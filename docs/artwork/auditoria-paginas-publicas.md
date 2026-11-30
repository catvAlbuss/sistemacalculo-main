# Revisión de imágenes de páginas públicas — 2026-11-30

## Resultado por apartado

| Apartado | Situación encontrada | Cambio |
| --- | --- | --- |
| Inicio | Las tarjetas ya usaban renders propios; existe además un video publicado con su poster. | Se conserva el video publicado y su poster por petición expresa del usuario. La animación reproducible de Rizabal queda como alternativa y respaldo. |
| Programas | Los 49 programas utilizan la colección original registrada en la intervención anterior. | Se verifican recursos, procedencia, compilados, filtros y búsqueda. |
| Diseño estructural | Imagen antigua de un entorno de diseño. | Render original específico del sistema resistente, cimentación y sección reforzada. |
| Software estructural | Imagen antigua de desarrollo de software, sin procedencia documentada en la colección propia. | Modelo original de nudos, barras y solicitaciones. |
| Planos estructurales | Imagen antigua de documentación técnica. | Lámina original con planta de cimentaciones y detalles geométricos. |
| Metrados | Imagen antigua de planificación. | Ensamble original que distingue niveles, concreto y refuerzo. |
| Planes | Seis imágenes y una alternativa mezclaban capturas antiguas y un SVG esquemático. | Todas las referencias usan WebP de la colección original de programas. Sin cambios en precios, períodos, beneficios ni pagos. |
| Contacto | No había fotografía propia; los canales eran enlaces de correo y WhatsApp. | Pieza original del modelo y su documentación. Se mantienen los canales y datos de empresa. |
| Información de Predim y Arco Techo | Las páginas informativas conservaban las capturas antiguas. | Se emplean los renders originales de sus programas. |
| Login | Usaba el logotipo de Rizabal y un esquema SVG definido en el código; no se encontraron fotografías externas. | Se reemplazó el esquema por el render original de NovaCad, manteniendo el formulario y los accesos. |

Las cinco piezas nuevas se encuentran en `resources/img/brand/`. Sus fuentes están en `scripts/artwork/scenes.mjs` y `config/brand-artwork.php`; sus huellas y procedencia, en `docs/artwork/brand-provenance.json`. Se aplica `docs/artwork/LICENCIA.md` al material original.

## Medios administrados y recursos compartidos

La consulta de publicaciones se realizó en modo de lectura. Se encontró un video de inicio publicado, de tipo archivo. Se revisaron su poster y un fotograma; la procedencia de todas sus escenas no está registrada. No se lo reclasificó como material propio ni se borraron archivos o registros.

`welcome.original_hero = true` da prioridad a la animación de Rizabal en el inicio y evita que el video publicado o un iframe de YouTube la sustituyan. El archivo anterior queda disponible en administración, donde se explica la prioridad actual. Con `false` se conserva el flujo anterior de publicación. Las rutas y las pruebas de ese flujo se mantienen.

**Configuración vigente tras la última instrucción del usuario:** `welcome.original_hero = false`. El propietario pidió expresamente mantener el video de portada que ya estaba publicado. Se verificó mediante renderizado con los medios publicados reales que la portada vuelve a seleccionar el poster y las versiones de escritorio y móvil existentes, sin modificar sus archivos ni registros. La autoría del contenido del video no se reclasifica por este cambio.

El login se revisó también en sus componentes de acceso, pruebas públicas y estilos. No se encontraron imágenes remotas. El único recurso añadido es `resources/img/programs/modelador-estructural.webp`, que ya pertenece a la colección propia registrada. Se comprobó en escritorio y móvil y se compiló su estilo sin sustituir los bundles JavaScript compartidos.

Los logos de la empresa y los iconos SVG existentes se conservan. Los enlaces de WhatsApp y correo son canales de contacto; no son imágenes de terceros. La tipografía y las bibliotecas existentes conservan sus licencias. Esta revisión no atribuye a Rizabal la propiedad de herramientas, fuentes o plataformas de terceros.

## Opiniones para la presentación

El usuario pidió expresamente opiniones inventadas mientras llegan las reales. Se añadieron cuatro ejemplos con nombres y perfiles ficticios, dos de ingenieros y dos de usuarios. El apartado muestra un aviso visible de contenido de demostración, y cada perfil se identifica como ficticio. No se incorporaron fotos de personas, estrellas, puntuaciones ni resultados cuantitativos de clientes.

Las opiniones reales se cargan exclusivamente en `welcome.testimonials` con autorización y selección editorial. Si existe al menos una opinión real publicable, se retiran automáticamente los ejemplos. También puede desactivarse la muestra con `WELCOME_TESTIMONIALS_DEMO=false`. En ausencia de contenido, se muestra una invitación a compartir una experiencia por el canal de contacto existente. El enlace de correo solicita nombre, relación con Rizabal, herramienta y autorización de publicación; no envía mensajes automáticamente.

## Aislamiento

La compilación se realiza en `storage/app/brand-artwork-build/verified-build`. Se añaden cinco imágenes compiladas y se actualizan únicamente los estilos del catálogo/welcome y de presentación general. Se preservan las demás entradas del manifiesto y los bundles JavaScript. No se modifican cálculos, rutas, base de datos de trabajo ni cambios concurrentes del agente.
