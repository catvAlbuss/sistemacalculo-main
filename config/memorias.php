<?php

// Memoria de Cálculo guardada en el servidor (MemoriaCalculoController).
// Se lee siempre con un valor por defecto (config('memorias.x', N)): si la
// configuración del servidor está cacheada y aún no incluye este archivo,
// rige el mismo valor.
return [
    // Memorias de cálculo por usuario (incluye las creadas desde el CAD).
    'max_por_usuario' => (int) env('MEMORIAS_CALCULO_MAX', 5),

    // Tope de imágenes por memoria (suma de lo guardado, en MB). Las imágenes
    // llegan ya comprimidas desde el navegador (utils/optimizarImagen.js).
    'max_mb_imagenes' => (int) env('MEMORIAS_CALCULO_MAX_MB_IMAGENES', 30),

    // Tope por imagen (KB del data URI ya comprimido).
    'max_kb_imagen' => (int) env('MEMORIAS_CALCULO_MAX_KB_IMAGEN', 4096),
];
