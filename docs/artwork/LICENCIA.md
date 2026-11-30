# Colección de visualizaciones técnicas de Rizabal

© 2026 Rizabal & Asociados Ingenieros Estructurales S.A.C.

Estas visualizaciones y sus definiciones geométricas originales forman parte de los recursos propietarios del sistema Rizabal & Asociados. Todos los derechos reservados. No se concede una licencia pública para copiar, redistribuir, revender o incorporar las imágenes y sus fuentes originales en otros productos sin autorización del titular.

## Procedencia

- Encargo: colección específica para los programas del sistema Rizabal.
- Geometría y composición: `scripts/artwork/scenes.mjs`.
- Definiciones de cada programa: `config/program-artwork.php`.
- Generador reproducible: `node scripts/build-program-artwork.mjs`.
- Recursos de servicios y contacto: `node scripts/build-program-artwork.mjs --brand`, con definiciones en `config/brand-artwork.php` y archivos en `resources/img/brand/`.
- Resolución: 1600 × 900, formato WebP.
- No se incorporaron modelos 3D, imágenes de interfaces, fotografías, texturas descargadas ni material de bancos de pago. Las texturas de concreto y madera se generan por código.
- Los nombres y especialidades proceden del catálogo del sistema. Las anotaciones describen componentes; no representan resultados de una ejecución real ni detalles constructivos para obra.
- Three.js y Chrome se utilizan como herramientas de renderizado y conservan sus respectivas licencias. Este aviso se refiere a los recursos originales de Rizabal y no cambia las licencias de esas herramientas ni de otros componentes del software.

`docs/artwork/provenance.json` registra las escenas y huellas SHA-256 de las imágenes exportadas para identificar esta colección. Los renders se guardan en `resources/img/programs/`.

`docs/artwork/brand-provenance.json` registra las cinco imágenes originales de servicios y contacto bajo las mismas condiciones.
