# Welcome: imágenes propias y testimonios — plan

**Objetivo:** completar el diseño aprobado en `docs/superpowers/specs/2026-11-30-welcome-imagenes-testimonios-design.md`.

**Arquitectura:** configuración exclusiva del welcome, ilustraciones SVG locales y una vista parcial para testimonios seleccionados. Laravel Blade y CSS existentes, sin dependencias nuevas. Ejecución directa en esta sesión, autorizada por el usuario.

## Restricciones

- No modificar rutas, API pública, cálculos ni el archivo previamente modificado `cicloEjecucion.js`.
- Usar únicamente información del catálogo del sistema e ilustraciones originales.
- No inventar comentarios ni atribuciones; publicar solo entradas completas, aprobadas y destacadas.
- Conservar tipografía, paleta, modo oscuro y adaptación móvil.

## Tareas

- [x] Añadir y ejecutar pruebas de renderizado del welcome: seis imágenes propias incluso con un poster configurado; ausencia de testimonios sin contenido; selección, orden y escape de testimonios de ambos grupos.
- [x] Añadir `config/welcome.php` con seis portadas y lista vacía documentada de testimonios. Crear cuatro SVG en `resources/img/marketing/`, siguiendo las dos ilustraciones existentes.
- [x] Actualizar la portada para usar exclusivamente las ilustraciones configuradas. Añadir `resources/views/partials/welcome-testimonials.blade.php` con selección editorial y estilos acotados en `resources/css/homepage.css`.
- [x] Ejecutar pruebas relacionadas y compilar a una carpeta temporal sin plugins que sobrescriban archivos públicos. Revisar el diff final y conservar los cambios ajenos.
- [x] Actualizar el generador y regenerar el video de fondo y posters en ambos tamaños con las seis ilustraciones propias.

## Revisión

Comprobar grupos desconocidos, entradas incompletas, textos HTML, listas vacías y posters de videos ajenos a las portadas. Verificar que las ilustraciones existen y que ninguna tarjeta vuelve a los recursos antiguos. Los comentarios reales siguen pendientes de suministro; la sección vacía permanece oculta.

## Resultados de verificación

- PHPUnit: `WelcomePresentationTest`, `ProductShowcaseTest` y `LandingNavigationTest`: 34 pruebas, 1209 aserciones, una omitida por falta de rutas FFmpeg en configuración. Esa prueba se ejecutó por separado con los binarios locales: una prueba y 10 aserciones correctas.
- Vite: compilación de `showcase.js` y `app_begin.js`, que incorpora los recursos de imagen, en `storage/app/welcome-verification/build`; 171 módulos compilados. Se excluyó el plugin que copia workers públicos. Advertencias existentes por tamaño de chunks y avisos de componentes de terceros.
- Vista Blade renderizada y revisada en Chrome a 1440 y 390 píxeles, con modo claro y oscuro en móvil: seis imágenes cargadas y sin desbordamiento horizontal. Capturas de revisión en `storage/app/welcome-verification/`.
- `php -l` en configuración y prueba nuevas; `node --check` en el generador: correctos.
- El único aviso de `git diff --check` global corresponde a espacios en el cambio previo de `cicloEjecucion.js`; se conserva intacto.
