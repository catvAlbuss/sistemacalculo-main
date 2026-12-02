<?php

namespace App\Http\Controllers;

use App\Support\MotorPython;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Ejecuta el motor de calculo estructural (Flask/OpenSeesPy) para un modo
 * dado y devuelve [statusCode, jsonBody].
 *
 * Mismo patron que OctavePlotController::runOctave() usa en produccion para
 * el motor Octave (ver /home/u112634954/domains/ryaie.com/octave): en Linux
 * no se levanta ningun servidor ni se abre ningun puerto -- se invoca un
 * subproceso corto por request via proc_open(), lo que si esta permitido en
 * hosting compartido (a diferencia de un daemon HTTP persistente).
 *
 * En Windows (desarrollo local), si existe python-backend/venv (python -m venv venv +
 * pip install -r requirements.txt), se usa el mismo subproceso que en producción; si no,
 * el backend Flask/exe que corre en PYTHON_BACKEND_URL (por defecto http://127.0.0.1:5001).
 */
class PythonEngineController extends Controller
{
    private const HTTP_ENDPOINTS = [
        'health' => ['GET', '/health'],
        'opensees-status' => ['GET', '/api/opensees/status'],
        'analyze' => ['POST', '/api/analyze'],
        'analyze-3d' => ['POST', '/api/analyze-3d'],
        'seismic-analyze' => ['POST', '/api/seismic/analyze'],
        'seismic-analyze-batch' => ['POST', '/api/seismic/analyze-batch'],
        'seismic-modal' => ['POST', '/api/seismic/modal'],
        'frame-forces' => ['POST', '/api/frame-forces'],
        'column-interaction' => ['POST', '/api/column-interaction'],
        'column-shear' => ['POST', '/api/column-shear'],
        'column-interaction-batch' => ['POST', '/api/column-interaction-batch'],
        'column-shear-batch' => ['POST', '/api/column-shear-batch'],
        'wall-interaction' => ['POST', '/api/wall-interaction'],
        'seismic-parse-spectrum' => ['POST', '/api/seismic/parse-spectrum'],
        'zapata-shell-design' => ['POST', '/api/zapata/shell-design'],
        'zapata-shell-combined-design' => ['POST', '/api/zapata/shell-combined-design'],
        'zapata-shell-trapezoidal-design' => ['POST', '/api/zapata/shell-trapezoidal-design'],
        'zapata-shell-l-design' => ['POST', '/api/zapata/shell-l-design'],
        'zapata-shell-poligono-design' => ['POST', '/api/zapata/shell-poligono-design'],
        'zapata-shell-poligono-combinada-design' => ['POST', '/api/zapata/shell-poligono-combinada-design'],
    ];

    /**
     * @return array{0:int,1:string} [statusCode, jsonBody]
     */
    public static function run(string $mode, array $payload, ?int $limite = null): array
    {
        // En Windows (desarrollo local) se usa el MISMO camino que producción si existe el venv
        // del motor (python-backend/venv, ver requirements.txt): un subproceso por análisis, sin
        // ventana ni puerto que mantener abiertos. Sin venv, el backend Flask/exe de siempre.
        if (PHP_OS_FAMILY === 'Windows' && !is_file(MotorPython::python())) {
            return self::runViaHttp($mode, $payload);
        }

        return self::runViaCli($mode, $payload, $limite);
    }

    private static function runViaHttp(string $mode, array $payload): array
    {
        if (!isset(self::HTTP_ENDPOINTS[$mode])) {
            return [400, json_encode(['success' => false, 'error' => "Modo desconocido: {$mode}"])];
        }

        [$method, $path] = self::HTTP_ENDPOINTS[$mode];
        $url = rtrim(config('services.python_backend.url', 'http://127.0.0.1:5001'), '/') . $path;

        try {
            $response = $method === 'GET'
                ? Http::timeout(10)->get($url)
                : Http::timeout(300)->withBody(json_encode($payload), 'application/json')->post($url);

            return [$response->status(), $response->body()];
        } catch (\Throwable $e) {
            Log::warning("PythonEngine HTTP no disponible [{$mode}]: " . $e->getMessage());

            return [503, json_encode([
                'success' => false,
                'error' => 'Motor Python local no disponible (127.0.0.1:5001). Inicia EJECUTAR_BACKEND_WINDOWS.bat.',
            ])];
        }
    }

    private static function runViaCli(string $mode, array $payload, ?int $plazo = null): array
    {
        // El código del motor (python-backend/) llega con el deploy; el venv vive fuera de lo que el
        // deploy borra y se autorrepara (App\Support\MotorPython).
        $engineHome = MotorPython::home();
        $python = MotorPython::python();
        $cliEntry = "{$engineHome}/cli_entry.py";

        if (!is_file($python) || !is_file($cliEntry)) {
            Log::error("PythonEngine no instalado: venv=" . MotorPython::venv() . ' (python: ' . (is_file($python) ? 'ok' : 'falta') . ', cli_entry: ' . (is_file($cliEntry) ? 'ok' : 'falta') . ')');

            return self::motorNoDisponible(is_file($cliEntry));
        }

        // stderr va a un archivo temporal, no a una tubería: aquí se lee stdout hasta el final y la
        // tubería de stderr se llena a los 64 KB; el motor quedaba esperando que alguien la leyera y
        // PHP esperando al motor, para siempre (un lote o un análisis que no converge escriben mucho).
        $errores = tmpfile();
        $descriptorSpec = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'wb'],
            2 => $errores ?: ['file', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null', 'w'],
        ];

        $command = escapeshellarg($python) . ' ' . escapeshellarg($cliEntry) . ' ' . escapeshellarg($mode);
        $process = proc_open($command, $descriptorSpec, $pipes, $engineHome, MotorPython::entorno());

        if (!is_resource($process)) {
            return [500, json_encode(['success' => false, 'error' => 'No se pudo iniciar el motor Python.'])];
        }

        // El cálculo no cuenta para max_execution_time, pero el pedido sí debe poder esperarlo.
        @set_time_limit(0);
        $inicio = microtime(true);
        $limite = max(10, $plazo ?? (int) config('services.python_backend.timeout', 240));

        fwrite($pipes[0], json_encode($payload));
        fclose($pipes[0]);

        // Lectura con plazo: sin él, un cálculo largo lo cortaba el hosting con una página de error
        // (el ingeniero veía «Unexpected token '<'») y el proceso seguía gastando CPU.
        // En Windows las tuberías de proc_open no admiten espera con plazo: allí se lee hasta el final.
        $conPlazo = PHP_OS_FAMILY !== 'Windows';
        $stdout = '';
        $vencido = false;
        $salida = null; // consultar el estado de un proceso ya terminado hace que proc_close devuelva -1
        if (!$conPlazo) {
            $stdout = (string) stream_get_contents($pipes[1]);
        } else {
            stream_set_blocking($pipes[1], false);
        }
        while ($conPlazo && !feof($pipes[1])) {
            $leer = [$pipes[1]];
            $nada = null;
            $falta = $limite - (microtime(true) - $inicio);
            if ($falta <= 0) {
                $vencido = true;
                break;
            }
            if (@stream_select($leer, $nada, $nada, (int) min(5, ceil($falta))) > 0) {
                $stdout .= (string) fread($pipes[1], 1 << 16);
            } else {
                $estado = proc_get_status($process);
                if (!($estado['running'] ?? false)) {
                    $salida = $estado['exitcode'] ?? null;
                    $stdout .= (string) stream_get_contents($pipes[1]);
                    break;
                }
            }
        }
        fclose($pipes[1]);

        if ($vencido) {
            proc_terminate($process, 9);
            proc_close($process);
            if ($errores) {
                fclose($errores);
            }
            Log::warning("PythonEngine [{$mode}] cortado a los {$limite} s");

            return [504, json_encode(['success' => false, 'tiempo' => true,
                'error' => "El cálculo pasó de {$limite} s y se detuvo. El modelo es pesado para el servidor: reduce el número de modos o analiza un caso a la vez."], JSON_UNESCAPED_UNICODE)];
        }

        $exitCode = proc_close($process);
        if ($exitCode === -1 && $salida !== null && $salida >= 0) {
            $exitCode = $salida;
        }
        $segundos = round(microtime(true) - $inicio, 1);
        if ($segundos >= 20) {
            Log::info("PythonEngine [{$mode}] tardó {$segundos} s");
        }
        $stderr = '';
        if ($errores) {
            rewind($errores);
            $stderr = (string) stream_get_contents($errores);
            fclose($errores);
        }

        if ($exitCode !== 0 || trim((string) $stdout) === '') {
            Log::error("PythonEngine CLI error [{$mode}]: exit={$exitCode} stderr={$stderr}");
            // venv a medias (falta un paquete o su librería): se reinstala, como si faltara.
            if (preg_match('/No module named|ModuleNotFoundError|cannot open shared object|ImportError/i', (string) $stderr)) {
                return self::motorNoDisponible(true);
            }

            return [500, json_encode([
                'success' => false,
                'error' => 'Error en el motor de calculo.',
                'detail' => $stderr,
            ])];
        }

        return [200, trim((string) $stdout)];
    }

    /** Sin motor: en el servidor se instala solo en segundo plano y el usuario recibe un aviso claro. */
    private static function motorNoDisponible(bool $reparable): array
    {
        // El último intento falló: se dice, en vez de hacer esperar al ingeniero hasta que se canse.
        if ($reparable && PHP_OS_FAMILY !== 'Windows' && ($f = MotorPython::fallo())) {
            $detalle = implode(' ', array_slice($f['ultimas'] ?? [], -2));

            return [503, json_encode(['success' => false, 'instalando' => false, 'error' => 'No se pudo instalar el motor de cálculo en el servidor'.($detalle !== '' ? " ({$detalle})" : '').'. Reintento automático en unos minutos; el administrador puede verlo en /api/backend/motor-estado o correr php artisan motor:instalar --forzar.'], JSON_UNESCAPED_UNICODE)];
        }
        if ($reparable && PHP_OS_FAMILY !== 'Windows' && (MotorPython::instalando() || MotorPython::instalarEnSegundoPlano())) {
            return [503, json_encode(['success' => false, 'instalando' => true, 'error' => MotorPython::mensajeInstalando()])];
        }

        return [503, json_encode([
            'success' => false,
            'error' => 'Motor de cálculo no instalado en el servidor. Ejecuta php artisan motor:instalar (ver ETABS2_BACKEND_RELEASE/docs/README_DEPLOY_HOSTINGER.md).',
        ])];
    }
}
