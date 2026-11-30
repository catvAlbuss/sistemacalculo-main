# Identidad visual de las páginas públicas

**Objetivo:** aplicar la dirección visual original aprobada a inicio, programas, servicios, planes y contacto; revisar sus imágenes y hacer visible el apartado de experiencias sin inventar testimonios.

**Diseño:** mantener los renders técnicos tridimensionales, la paleta y las fuentes geométricas propias. Preparar cuatro piezas de servicios y una de contacto; utilizar las imágenes originales de programas como referencias visuales en los planes y páginas informativas. Conservar textos, precios, navegación, cotizaciones y pagos existentes.

## Tareas

- [x] Añadir pruebas de imágenes públicas originales y opiniones vacías con invitación a compartir experiencias.
- [x] Generar arte propio específico para servicios y contacto, registrar procedencia y sustituir referencias antiguas en planes y páginas informativas.
- [x] Mostrar el apartado de experiencias en inicio y una invitación en contacto. Publicar solamente comentarios completos, autorizados y seleccionados; solicitar al usuario los testimonios reales faltantes.
- [x] Verificar imágenes, rutas públicas, formularios y presentación en móvil/escritorio; compilar en una salida aislada y añadir solo los recursos públicos afectados.

## Ajustes autorizados durante el trabajo

El usuario solicitó expresamente ejemplos ficticios para presentar el avance al cliente mientras sus ingenieros envían las opiniones reales. Se añadieron cuatro ejemplos claramente identificados como contenido de demostración, con perfiles ficticios. La sección prioriza automáticamente las opiniones reales autorizadas y permite desactivar las muestras por configuración.

La revisión de medios publicados detectó un video de inicio que sustituía la animación propia, con un poster de procedencia no registrada. Se priorizó la animación original mediante `welcome.original_hero`, conservando los registros, archivos, rutas y flujo de publicación anterior. La administración explica la prioridad de la animación original.

## Verificación

- 64 pruebas y 1904 aserciones correctas, sin omisiones: identidad visual, opiniones ficticias y reales, recursos de producción, portada, biblioteca de videos, navegación, páginas informativas, contacto, planes y Vite. Las pruebas de base de datos utilizan SQLite en memoria; FFmpeg local configura las pruebas de procesamiento de video.
- Compilación de `showcase.js`, `app_begin.js` y `engineering.css` en salida aislada. Se añadieron cinco imágenes al manifiesto y se actualizaron únicamente las referencias a los dos estilos de presentación. Se compararon las entradas anteriores para preservar los recursos ajenos.
- Chrome revisó diez páginas a 1440 px en claro y 390 px en oscuro: 20 escenarios, imágenes cargadas, sin desbordamiento de documento ni errores JavaScript. Se comprobaron búsqueda y filtros del catálogo, cuatro opiniones ficticias con aviso visible y fuentes originales de video en el inicio.
- Se inspeccionaron las capturas de opiniones, servicios, planes y contacto. El desplazamiento horizontal de la fila de planes ya formaba parte del diseño y se conserva.
- Evidencia visual y resultados en `storage/app/brand-artwork-build/`. Auditoría de procedencia y cambios en `docs/artwork/auditoria-paginas-publicas.md`.
- Sintaxis PHP/JavaScript y revisión de espacios de los archivos afectados correctas. No se modificaron cálculos, precios, pagos, rutas ni cambios concurrentes del agente.

## Límites

Sin cambios en cálculos, base de datos de trabajo, rutas, pagos o archivos concurrentes del agente. Los enlaces de correo y WhatsApp son canales de contacto, no imágenes externas. Las fuentes tipográficas y componentes de terceros conservan sus licencias. Las demostraciones de video se revisan como contenido administrado, sin presumir su autoría ni borrar publicaciones.
