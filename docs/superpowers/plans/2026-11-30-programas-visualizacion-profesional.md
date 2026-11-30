# Programas: visualización profesional original

**Objetivo:** sustituir las imágenes antiguas y los dibujos esquemáticos por una colección de visualizaciones de ingeniería civil específica para los 49 programas, conforme a la corrección del usuario.

**Diseño:** renders tridimensionales con geometría, armaduras, secciones, apoyos y cargas según el objeto del programa. Fondo azul profundo, concreto mineral, acero metálico y refuerzo cobrizo; iluminación de estudio, proyección ortográfica y anotaciones técnicas legibles. No recrear interfaces de aplicaciones ajenas ni inventar resultados calculados. Fuentes geométricas propias y reproducibles, sin modelos ni texturas de terceros. Mantener las funciones y las hojas intactas.

**Enfoques:** capturas de las hojas propias requieren preparar datos y no ofrecen una dirección visual homogénea; imágenes generadas por IA dificultan controlar geometría y armaduras; se elige renderizado local con Three.js ya instalado para conservar fuentes editables y control técnico. Son visualizaciones explicativas, no capturas de interfaz ni planos ejecutivos.

## Ejecución directa

- [x] Pruebas: todos los programas deben usar un recurso original existente y distinto; los posters no sustituyen el arte en tarjetas; las fichas identifican las ilustraciones correctamente.
- [x] Crear definiciones por programa, generador local y escenas con geometrías específicas. Exportar WebP y registrar procedencia y aviso propietario de la colección.
- [x] Unificar el catálogo, las fichas y el welcome sobre los mismos recursos. Actualizar presentación del catálogo sin afectar búsqueda, filtros ni accesos.
- [x] Regenerar el fondo del welcome con los nuevos recursos; comprobar las imágenes en navegador, pruebas relacionadas y compilación aislada.

## Verificación

Usar pruebas sin la base de datos de trabajo y salida de compilación temporal. No reiniciar servicios, cambiar cálculos, instalar librerías ni modificar `cicloEjecucion.js`.

## Resultados

- 49 escenas exportadas a WebP de 1600 × 900 en `resources/img/programs/`, con nombres y anotaciones específicos. Colección de aproximadamente 8.7 MB. Fuentes editables en `scripts/artwork/scenes.mjs` y `config/program-artwork.php`.
- Procedencia y SHA-256 en `docs/artwork/provenance.json`; aviso propietario acotado al material original en `docs/artwork/LICENCIA.md`. No se utilizaron imágenes generadas por IA, capturas de otros programas, modelos o texturas descargados.
- Se revisaron las 49 imágenes en una hoja de contacto; se corrigieron encuadres, geometrías de escaleras, cargas axiales, perfiles I, zapata excéntrica y representación de esfuerzos del suelo.
- Compilación de los recursos del welcome y catálogo verificada en `storage/app/program-artwork-build/verified-build`, sin ejecutar el plugin que copia workers compartidos. Persisten los avisos de tamaño de chunks y licencias de dependencias ya presentes.
- Se añadieron al manifiesto público las 49 imágenes compiladas y el nuevo CSS del catálogo. Se conservaron todas las demás entradas y todos los bundles JavaScript existentes. Verificado por comparación con la copia del manifiesto anterior en almacenamiento temporal.
- PHPUnit: 41 pruebas y 1635 aserciones correctas, sin omisiones; incluye imágenes fuente y compiladas, SHA-256, Vite sin servidor de desarrollo, portada, catálogo, navegación y procesamiento de video con FFmpeg local. Las pruebas con base de datos utilizan SQLite en memoria.
- Chrome: catálogo a 1440 px y 390 px, modo claro y oscuro, y ficha de Vigas en escritorio y móvil. Imágenes cargadas, sin desbordamiento ni errores JavaScript; búsqueda, filtro de especialidad y estado vacío verificados. Evidencia en `storage/app/program-artwork-build/`.
- Se regeneraron fondos y videos de presentación en escritorio y móvil usando las nuevas imágenes.
- Los cambios concurrentes detectados en archivos del agente, paneles y rutas se conservaron fuera de esta intervención.
