<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],
    'culqi' => [
        'enabled' => (bool) env('CULQI_ENABLED', false),
        'public_key' => env('CULQI_PUBLIC_KEY'),
        'secret_key' => env('CULQI_SECRET_KEY'),
        'webhook_token' => env('CULQI_WEBHOOK_TOKEN'),
        // Revisión de Culqi: permite llaves de integración en producción solo para las cuentas listadas.
        'review_mode' => (bool) env('CULQI_REVIEW_MODE', false),
        'reviewer_emails' => array_values(array_filter(array_map(fn ($e) => strtolower(trim($e)), explode(',', (string) env('CULQI_REVIEWER_EMAILS', ''))))),
        'api_url' => 'https://api.culqi.com/v2',
    ],
    'apiperu' => [
        'token' => env('API_PERU_TOKEN'),
    ],
    'cad_api' => [
        'url' => env('CAD_API_URL'),
        'token' => env('CAD_API_TOKEN'),
        // Render detiene el plan gratuito por inactividad: despertar tarda cerca de un minuto.
        'timeout' => (int) env('CAD_API_TIMEOUT', 90),
    ],
    // Motor de lenguaje del Agente NovaCad. Todo se configura aquí desde el .env (proveedor,
    // URL, clave, modelo): el navegador habla con /software/etabs/agente/llm y nunca ve nada
    // de esto. Proveedores con API compatible con OpenAI: openai, gemini, grok, ollama.
    'agente_llm' => [
        'proveedor' => env('AGENTE_LLM_PROVEEDOR', 'openai'), // openai, claude, gemini, grok u ollama
        'url' => env('AGENTE_LLM_URL'), // vacío: la URL del proveedor
        'key' => in_array(env('AGENTE_LLM_PROVEEDOR'), ['claude', 'anthropic'], true)
            ? (env('ANTHROPIC_API_KEY') ?: env('AGENTE_LLM_KEY'))
            : env('AGENTE_LLM_KEY', env('OPENAI_API_KEY')),
        // 'auto': el servidor elige (económico primero, el más capaz solo si hace falta).
        'model' => env('AGENTE_LLM_MODEL', 'auto'),
        'modelos' => env('AGENTE_LLM_MODELOS'),            // cadena del modo auto, ej. "gpt-4.1-mini,gpt-4.1"
        'razonamiento' => env('AGENTE_LLM_RAZONAMIENTO', 'low'),
        'tokens_dia' => (int) env('AGENTE_LLM_TOKENS_DIA', 2000000), // tope diario de tokens (0 = sin tope)
        'tokens_dia_usuario' => (int) env('AGENTE_LLM_TOKENS_DIA_USUARIO', 500000), // tope diario por persona (0 = sin tope)
        // auto: memoria completa del agente salvo en modelos locales chicos (Ollama 4B).
        'memoria' => env('AGENTE_LLM_MEMORIA', 'auto'),
        // ¿El modelo ve fotos? auto: sí en la nube; en Ollama solo si se indica.
        'vision' => env('AGENTE_LLM_VISION', 'auto'),
        'max_tokens' => (int) env('AGENTE_LLM_MAX_TOKENS', 1500),
        'timeout' => (int) env('AGENTE_LLM_TIMEOUT', 90),
        'por_minuto' => (int) env('AGENTE_LLM_POR_MINUTO', 20),
    ],
    'python_backend' => [
        'url' => env('PYTHON_BACKEND_URL', 'http://127.0.0.1:5001'),
        // Carpeta del motor CLI en producción Linux (venv + cli_entry.py).
        // null → PythonEngineController usa base_path('python-backend').
        'engine_home' => env('PYTHON_ENGINE_HOME'),
        // venv del motor. null → en Linux ~/domains/<sitio>/motor-python/venv (fuera de lo que borra
        // el deploy de Git); en Windows python-backend/venv. Ver App\Support\MotorPython.
        'venv' => env('PYTHON_ENGINE_VENV'),
        // Segundos que puede durar un cálculo antes de cortarlo con un mensaje claro. Debe ser menor
        // que el corte del hosting (que devuelve una página de error y deja el proceso huérfano).
        'timeout' => (int) env('PYTHON_ENGINE_TIMEOUT', 240),
        // Plazo de un cálculo que corre después de responder (App\Support\TrabajosMotor): no depende
        // del corte del hosting, solo evita un proceso eterno.
        'timeout_trabajo' => (int) env('PYTHON_ENGINE_TIMEOUT_TRABAJO', 900),
    ],

];
