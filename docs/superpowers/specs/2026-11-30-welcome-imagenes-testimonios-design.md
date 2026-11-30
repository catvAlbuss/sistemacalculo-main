# Welcome: imágenes propias y testimonios

Estado: aprobado por el usuario e implementado el 2026-11-30.

## Objetivo y alcance

Dar identidad propia a los seis programas destacados del welcome y presentar comentarios reales de ingenieros y clientes. Mantener el estilo actual, las rutas públicas y el funcionamiento de las hojas de cálculo. No agregar librerías.

## Diagnóstico

`resources/views/welcome.blade.php` presenta seis programas. Solo Aligerados y Cimentación tienen `homepage_image` con ilustraciones SVG propias. Los otros cuatro recurren a imágenes antiguas del catálogo. Las tarjetas también pueden usar el poster de un video publicado, por encima de la imagen configurada. No se encontró contenido de testimonios en app, config, database, resources ni tests.

Existe una modificación previa en `resources/js/ingenieria/agente/cicloEjecucion.js`; queda fuera del trabajo.

## Enfoques considerados

- **Ilustraciones técnicas SVG propias (recomendado):** continuar el lenguaje de Aligerados y Cimentación, crear imágenes para NovaCad, Vigas, Predim y Arco Techo y usar explícitamente estas seis portadas en el welcome. Son ligeras, editables y no necesitan ejecutar programas. Identificarlas como ilustraciones, sin hacerlas pasar por capturas de interfaz.
- **Capturas reales:** muestran el producto con mayor fidelidad, pero requieren preparar cada herramienta, revisar los datos visibles y actualizar las imágenes cuando cambie la interfaz. No se necesitan para esta intervención aislada.

## Diseño propuesto

Conservar Figtree, la paleta azul y las tarjetas actuales. Las ilustraciones usarán el fondo #EDF3FB, líneas #3479D5, texto #2E5D97 y superficies #FFFFFF ya presentes en las piezas existentes. Mantener proporción 16:9 y carga diferida. El video principal y los enlaces a demostraciones se mantienen; los posters de videos de programas no reemplazan las ilustraciones del welcome.

Añadir una sección después de los beneficios y antes de la invitación de prueba:

```text
Experiencias con Rizabal
  Nuestros ingenieros        Nuestros clientes
  Comentarios destacados    Comentarios destacados
```

Cada comentario tendrá texto, nombre, cargo o relación con Rizabal y permiso de publicación confirmado. Selección editorial mediante configuración dedicada: grupo, indicador de destacado y orden. Sin formulario público, nuevas tablas ni puntuaciones inventadas. Mostrar únicamente comentarios aprobados y destacados; ocultar grupos vacíos y toda la sección cuando no haya contenido publicable. En móvil, presentar los grupos en una columna. Mantener el contraste y los estilos de modo oscuro existentes.

## Archivos previstos

- `resources/views/welcome.blade.php`: imágenes propias y sección de testimonios.
- `resources/img/marketing/`: cuatro ilustraciones nuevas, junto a las dos existentes.
- `config/welcome.php`: portadas y comentarios exclusivos del welcome, sin cambiar el catálogo compartido.
- `resources/css/homepage.css`: estilos acotados para la nueva sección.
- `tests/Feature/WelcomePresentationTest.php`: portadas, selección de comentarios, escape del texto y ausencia de testimonios sin aprobación.

## Verificación y aislamiento

Revisar primero la configuración de la base de datos de pruebas para no usar datos de trabajo. Ejecutar pruebas de presentación y navegación relacionadas con la portada. Comprobar compilación con salida temporal y configuración sin efectos de copia sobre los recursos públicos en uso. No reiniciar servicios, limpiar cachés compartidas, ejecutar migraciones ni modificar las hojas. Revisar el diff final para confirmar el alcance.

## Pendiente del usuario

Proporcionar o indicar dónde están los comentarios reales autorizados para escoger los destacados. La estructura está implementada vacía y permanece oculta hasta contar con ellos.

## Ajuste durante la implementación

El usuario confirmó que toda la información e imágenes deben corresponder al sistema. Se comprobó que la animación de fondo también reutilizaba las imágenes antiguas: `scripts/build-home-overview.mjs` ahora toma las seis ilustraciones de `config/welcome.php`. Se regeneraron MP4, WebM y posters del fondo, en escritorio y móvil. Se conservaron el reproductor, las rutas y la administración de videos existentes.
