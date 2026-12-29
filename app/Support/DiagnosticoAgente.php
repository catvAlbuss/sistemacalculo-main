<?php

namespace App\Support;

use App\Http\Controllers\PythonEngineController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;

/**
 * ¿El agente tiene en ESTE servidor todo lo que necesita? Lo que no viaja con Git (biblioteca del
 * despacho, base de aprendizaje, claves, cron, límites de PHP, motor) puede faltar sin dar error: las
 * láminas salen más pobres o el análisis se corta. No muestra claves ni datos de clientes.
 *
 * Cada fila: [nivel (ok | aviso | falla), tema, detalle, qué hacer].
 */
class DiagnosticoAgente
{
    /** Modelo de prueba versionado con su resultado conocido (N): el servidor debe dar lo mismo. */
    private const MODELO_PRUEBA = 'python-backend/tests/payload_seismic.json';

    private const CORTANTE_ESPERADO = 322336.76903219474;

    private const TESTIGO = 'agente/testigo.json';

    private array $filas = [];

    /** @param bool $calcular corre un análisis real (tarda; solo por consola) */
    public function revisar(bool $calcular = false): array
    {
        $this->filas = [];
        $this->entorno();
        $this->limitesPhp();
        $this->publicado();
        $this->motor($calcular);
        $this->datosDelAgente();
        $this->ia();
        $this->programador();
        $this->persistencia();

        return $this->filas;
    }

    private function fila(string $nivel, string $tema, string $detalle, string $arreglo = ''): void
    {
        $this->filas[] = ['nivel' => $nivel, 'tema' => $tema, 'detalle' => $detalle, 'arreglo' => $nivel === 'ok' ? '' : $arreglo];
    }

    private function entorno(): void
    {
        $this->fila(app()->isProduction() ? 'ok' : 'aviso', 'Entorno', 'APP_ENV='.app()->environment(), 'En el servidor: APP_ENV=production en .env y php artisan config:clear.');
        if (config('app.debug')) {
            $this->fila('falla', 'Depuración', 'APP_DEBUG=true muestra código y rutas ante un error.', 'APP_DEBUG=false en .env y php artisan config:clear.');
        }
    }

    private function limitesPhp(): void
    {
        // El lote sísmico de un modelo con muros usó 101 MB de pico y devuelve ~9 MB.
        $memoria = self::bytes((string) ini_get('memory_limit'));
        $this->fila($memoria < 0 || $memoria >= 256 << 20 ? 'ok' : 'falla', 'Memoria de PHP ('.PHP_SAPI.')', 'memory_limit='.ini_get('memory_limit'), 'Sube memory_limit a 256M o más en hPanel → PHP.');
        $post = self::bytes((string) ini_get('post_max_size'));
        $this->fila($post === 0 || $post >= 16 << 20 ? 'ok' : 'aviso', 'Tamaño de envío', 'post_max_size='.ini_get('post_max_size'), 'Sube post_max_size a 16M o más: un modelo grande no llegaría completo.');
        $this->fila(function_exists('proc_open') ? 'ok' : 'falla', 'Subprocesos', function_exists('proc_open') ? 'proc_open disponible' : 'proc_open está deshabilitado', 'Quita proc_open de disable_functions: sin él no hay motor de cálculo.');
    }

    private function publicado(): void
    {
        $ruta = collect(Route::getRoutes()->getRoutes())->contains(fn ($r) => str_ends_with($r->uri(), 'backend/seismic/analyze-batch'));
        $this->fila($ruta ? 'ok' : 'falla', 'Rutas', $ruta ? 'al día' : 'falta seismic/analyze-batch', 'Hay rutas viejas en caché: php artisan route:clear.');
        $manifiesto = json_decode((string) @file_get_contents(public_path('build/manifest.json')), true) ?: [];
        $faltan = array_filter($manifiesto, fn ($e) => ! is_file(public_path('build/'.($e['file'] ?? ''))));
        $this->fila($manifiesto && ! $faltan ? 'ok' : 'falla', 'Compilado', $manifiesto ? count($manifiesto).' entradas, '.count($faltan).' sin archivo' : 'no hay public/build/manifest.json', 'Vuelve a publicar public/build.');
        if (is_file(public_path('hot'))) {
            $this->fila('falla', 'Compilado', 'existe public/hot: el sitio buscaría el servidor de desarrollo.', 'Borra public/hot.');
        }
    }

    private function motor(bool $calcular): void
    {
        if (! MotorPython::instalado()) {
            $this->fila('falla', 'Motor de cálculo', 'no está instalado en '.MotorPython::venv(), 'php artisan motor:instalar --forzar');

            return;
        }
        $this->fila(PHP_OS_FAMILY === 'Windows' || MotorPython::alDia() ? 'ok' : 'aviso', 'Motor de cálculo', MotorPython::venv(), 'Instalado pero no coincide con requirements.txt: php artisan motor:instalar');
        $archivo = base_path(self::MODELO_PRUEBA);
        if (! $calcular || ! is_file($archivo)) {
            return;
        }
        $modelo = json_decode((string) file_get_contents($archivo), true);
        $propias = array_flip(['spectrum_x', 'spectrum_y', 'seismicCaseName']);
        $caso = array_intersect_key($modelo, $propias);
        $inicio = microtime(true);
        [$estado, $cuerpo] = PythonEngineController::run('seismic-analyze-batch', [
            'comun' => array_diff_key($modelo, $propias),
            'items' => [$caso + ['seismicCaseName' => 'A'], $caso + ['seismicCaseName' => 'B']],
        ]);
        $segundos = round(microtime(true) - $inicio, 1);
        $r = json_decode((string) $cuerpo, true);
        $v = array_map(fn ($x) => (float) ($x['seismic']['x']['base_shear'] ?? 0), $r['results'] ?? []);
        $bien = $estado === 200 && count($v) === 2 && max(array_map(fn ($x) => abs($x / self::CORTANTE_ESPERADO - 1), $v)) < 1e-6;
        $this->fila($bien ? 'ok' : 'falla', 'Análisis real', $bien
            ? "2 casos en {$segundos} s, cortante igual al de referencia (".number_format(self::CORTANTE_ESPERADO, 1).' N)'
            : "estado {$estado}, cortantes ".json_encode($v).': '.mb_substr((string) ($r['error'] ?? $r['results'][0]['error'] ?? ''), 0, 160),
            'El motor responde distinto al de referencia: no uses sus resultados hasta revisarlo.');
    }

    private function datosDelAgente(): void
    {
        $disco = Storage::disk('local');
        $base = trim((string) config('agente.biblioteca_publicable'), '/');
        if (config('agente.estandar_activa')) {
            foreach (['estandar' => 'los detalles típicos (estribos, empalmes, nudos)', 'corte_cimiento' => 'los cortes de cimiento'] as $tipo => $que) {
                $n = $disco->exists("{$base}/{$tipo}.json") ? count(json_decode((string) $disco->get("{$base}/{$tipo}.json"), true)['piezas'] ?? []) : null;
                $this->fila($n ? 'ok' : 'falla', 'Biblioteca del despacho', $n ? "{$tipo}: {$n} piezas" : "{$tipo}: ".($n === 0 ? 'vacía o dañada' : 'no está'), "Sin ella las láminas salen sin {$que}. Sube la carpeta storage/app/private/{$base} (no viaja con Git).");
            }
        }
        $roles = (array) config('agente.biblioteca_roles', []);
        $tipos = (array) config('agente.biblioteca_tipos_cliente', []);
        $reciben = in_array('cliente', (array) config('agente.biblioteca_roles_cliente', []), true) && in_array('estandar', $tipos, true);
        $todos = in_array('*', $roles, true);
        $this->fila($reciben && ! $todos ? 'ok' : 'aviso', 'Quién ve la biblioteca',
            $todos ? 'CUALQUIER usuario, completa' : 'completa: '.implode(', ', array_diff($roles, ['cliente'])).' · clientes: '.($reciben ? implode(', ', $tipos) : 'nada'),
            $todos ? 'AGENTE_BIBLIOTECA_ROLES=* abre a todos los pórticos reales del despacho: quítalo del .env.' : 'Los clientes reciben láminas sin los detalles del despacho: revisa config/agente.php.');
        $dibujo = $disco->exists('agente/dibujo/base-muro-cimentacion.json');
        $this->fila($dibujo ? 'ok' : 'aviso', 'Base de aprendizaje', $dibujo ? 'presente' : 'no está', 'Sin ella el agente aprende solo de las correcciones de cada usuario. Sube storage/app/private/agente/dibujo/base-muro-cimentacion.json.');
        $usuarios = count($disco->directories('agente/dibujo/usuarios'));
        $this->fila('ok', 'Aprendizaje guardado', "{$usuarios} usuario(s) con correcciones o estilo");
    }

    private function ia(): void
    {
        $c = (array) config('services.agente_llm', []);
        $hay = filled($c['key'] ?? null);
        $this->fila($hay ? 'ok' : 'aviso', 'IA del agente', $hay ? 'clave configurada ('.($c['proveedor'] ?? '?').', modelo '.($c['model'] ?? '?').')' : 'sin clave', 'Sin clave el agente atiende solo los pedidos directos. Define AGENTE_LLM_KEY en .env del servidor (nunca en Git).');
        if (in_array(strtolower((string) ($c['proveedor'] ?? '')), ['claude', 'anthropic'], true) && ! AgenteClaude::disponible()) {
            $this->fila('falla', 'IA del agente', 'proveedor Claude sin su librería (anthropic-ai/sdk)', 'composer install --no-dev --optimize-autoloader en el servidor.');
        }
        if ($hay && ! (int) ($c['tokens_dia'] ?? 0)) {
            $this->fila('aviso', 'Gasto de IA', 'sin tope diario de tokens', 'Define AGENTE_LLM_TOKENS_DIA para acotar el gasto.');
        }
    }

    public static function latido(): void
    {
        @file_put_contents(storage_path('app/latido-programador'), (string) time());
    }

    private function programador(): void
    {
        $f = storage_path('app/latido-programador');
        clearstatcache(true, $f);
        $min = is_file($f) ? (int) floor((time() - (int) file_get_contents($f)) / 60) : null;
        $this->fila($min !== null && $min <= 15 ? 'ok' : 'falla', 'Cron (schedule:run)', $min === null ? 'no ha corrido desde esta versión' : "último latido hace {$min} min",
            'Sin cron no se reparan el motor, ni corren pagos, respaldos y videos. hPanel → Cron: cada minuto, /usr/bin/php '.base_path('artisan').' schedule:run');
    }

    /** Un archivo testigo fuera de Git: si sobrevive a un despliegue, lo aprendido también. */
    private function persistencia(): void
    {
        $disco = Storage::disk('local');
        $version = substr(sha1((string) @file_get_contents(public_path('build/manifest.json'))), 0, 12);
        $previo = $disco->exists(self::TESTIGO) ? json_decode((string) $disco->get(self::TESTIGO), true) : null;
        if (! is_array($previo)) {
            $ok = $disco->put(self::TESTIGO, json_encode(['desde' => now()->toIso8601String(), 'version' => $version, 'despliegues' => 0]));
            $this->fila($ok ? 'aviso' : 'falla', 'Persistencia', $ok ? 'testigo creado ahora' : 'no se puede escribir en storage/app/private', $ok ? 'Vuelve a correr este comando después del próximo despliegue: dirá si lo aprendido sobrevive.' : 'Da permiso de escritura a storage/.');

            return;
        }
        if (($previo['version'] ?? '') !== $version) {
            $previo = ['desde' => $previo['desde'] ?? now()->toIso8601String(), 'version' => $version, 'despliegues' => (int) ($previo['despliegues'] ?? 0) + 1];
            $disco->put(self::TESTIGO, json_encode($previo));
        }
        $n = (int) ($previo['despliegues'] ?? 0);
        $this->fila('ok', 'Persistencia', $n ? "los datos sobrevivieron a {$n} despliegue(s) desde {$previo['desde']}" : "testigo desde {$previo['desde']}, sin despliegues aún");
    }

    private static function bytes(string $v): int
    {
        $n = (int) $v;

        return match (strtoupper(substr(trim($v), -1))) {
            'G' => $n << 30, 'M' => $n << 20, 'K' => $n << 10, default => $n,
        };
    }
}
