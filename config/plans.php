<?php

// Imagen representativa de cada plan en /planes (requisito de catálogo de Culqi: cada producto con su imagen).
// Clave: slug del plan. 'image' es una ruta de resources/img (se publica con Vite).
return [
    'images' => [
        'prueba-gratuita' => ['image' => 'resources/img/programs/predim.webp', 'alt' => 'Visualización original de predimensionamiento de Rizabal'],
        'plan-mensual' => ['image' => 'resources/img/programs/vigas.webp', 'alt' => 'Visualización original de vigas de concreto armado de Rizabal'],
        'plan-trimestral' => ['image' => 'resources/img/programs/columnas.webp', 'alt' => 'Visualización original de columnas de concreto armado de Rizabal'],
        'plan-semestral' => ['image' => 'resources/img/programs/cimentacion-v2.webp', 'alt' => 'Visualización original de cimentaciones de Rizabal'],
        'plan-anual' => ['image' => 'resources/img/programs/modelador-estructural.webp', 'alt' => 'Visualización original de modelado estructural de Rizabal'],
        'de-por-vida' => ['image' => 'resources/img/programs/metrados.webp', 'alt' => 'Visualización original de elementos estructurales de Rizabal'],
    ],
    'default_image' => ['image' => 'resources/img/programs/modelador-estructural.webp', 'alt' => 'Visualización original de las herramientas estructurales de Rizabal'],
];
