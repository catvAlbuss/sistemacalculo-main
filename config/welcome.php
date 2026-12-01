<?php

return [
    // Keep the published homepage video, as requested by the owner.
    // The original animation remains available as a fallback or optional mode.
    'original_hero' => false,
    // Original engineering renders shared with the program catalog.
    'images' => [
        'modelador-estructural' => 'resources/img/programs/modelador-estructural.webp',
        'aligerados-v2' => 'resources/img/programs/aligerados-v2.webp',
        'vigas' => 'resources/img/programs/vigas.webp',
        'cimentacion-v2' => 'resources/img/programs/cimentacion-v2.webp',
        'predim' => 'resources/img/programs/predim.webp',
        'arco-techo' => 'resources/img/programs/arco-techo.webp',
    ],

    // Add only real comments whose authors have authorized publication.
    // Each entry: group ('engineers' or 'clients'), name, role, quote,
    // approved (bool), featured (bool), order (int, lowest appears first).
    // Only real, authorized comments belong here.
    'testimonials' => [
        [
            'group' => 'clients',
            'name' => 'Ing. Aldo Bardales Salazar',
            'initials' => 'AB',
            'role' => 'Ingeniero · usuario del sistema',
            'quote' => 'El sitio Ryaie se presenta como un portal especializado en el campo de la ingeniería estructural, ofreciendo una muy buena serie de soporte de operadores de análisis y diseño estructural. Cumpliendo con el objetivo de brindar soporte y versatilidad, y dirigido principalmente a ingenieros de estudio o campo.',
            'approved' => true,
            'featured' => true,
            'order' => 1,
        ],
    ],

    // Presentation samples requested by the owner. Always labelled as fictional.
    // Approved real comments take priority; disable this flag when launching them.
    'show_demo_testimonials' => (bool) env('WELCOME_TESTIMONIALS_DEMO', true),
    'demo_testimonials' => [
        ['group' => 'engineers', 'name' => 'Ing. Elena Rivas', 'initials' => 'ER', 'role' => 'Ingeniera estructural · perfil ficticio', 'quote' => 'Tener la geometría, las cargas y el detalle de refuerzo en un mismo flujo facilita la revisión del elemento y la conversación técnica del equipo.'],
        ['group' => 'engineers', 'name' => 'Ing. Martín Salas', 'initials' => 'MS', 'role' => 'Ingeniero proyectista · perfil ficticio', 'quote' => 'La organización por especialidad permite pasar del predimensionamiento a la revisión de vigas y cimentaciones con una referencia clara de los datos que necesita cada herramienta.'],
        ['group' => 'clients', 'name' => 'Carla Mendoza', 'initials' => 'CM', 'role' => 'Usuaria del sistema · perfil ficticio', 'quote' => 'Poder conocer las entradas y los resultados de cada programa antes de empezar me ayuda a elegir la herramienta que corresponde a mi proyecto.'],
        ['group' => 'clients', 'name' => 'Diego Torres', 'initials' => 'DT', 'role' => 'Usuario del sistema · perfil ficticio', 'quote' => 'Me resulta práctico encontrar las herramientas de concreto, cimentaciones y modelado en un mismo espacio y acceder a ellas desde el navegador.'],
    ],
];
