<?php

// Ciclo de vida de las cuentas de clientes cuando su plan vence sin renovarse.
return [
    // Baja lógica automática (account_status = deleted; no se borran proyectos ni datos).
    'baja_automatica' => env('SUBSCRIPTIONS_BAJA_AUTOMATICA', true),
    // Días después del vencimiento del plan para dar de baja la cuenta (se avisa un día antes).
    'dias_para_baja' => (int) env('SUBSCRIPTIONS_DIAS_PARA_BAJA', 7),
    // El personal interno nunca se da de baja automáticamente.
    'roles_protegidos' => ['root', 'gerencia', 'asistente'],
    // NovaCad libre: cualquier cuenta activa usa el visor y el agente sin plan pagado (sigue
    // pidiendo iniciar sesión: el agente gasta tokens de IA). NOVACAD_LIBRE=false lo vuelve a cerrar.
    'novacad_libre' => (bool) env('NOVACAD_LIBRE', true),
    'rutas_novacad' => ['software.etabs2', 'software.etabs.agente.*'],
];
