<?php

namespace App\Support;

use Illuminate\Support\Facades\Log;

/**
 * Dónde vive y cómo se instala el motor Python (OpenSeesPy) en el servidor.
 *
 * El autodeploy de Git en Hostinger hace un checkout limpio de public_html y borra lo que no está
 * versionado: un venv dentro de python-backend/ desaparecía en cada push y el análisis sísmico
 * fallaba hasta que alguien lo reconstruía a mano. Por eso en Linux el venv vive FUERA de lo que
 * se despliega (~/domains/<sitio>/motor-python/venv, junto a public_html) y se autorrepara:
 *   · la primera petición que lo encuentra faltante lanza la instalación en segundo plano y responde
 *     «se está instalando» (en vez de un error técnico);
 *   · el programador (motor:instalar cada 10 min) lo verifica y lo instala si falta o si cambió
 *     requirements.txt;
 *   · el mismo script sirve como «Build command» de hPanel y por SSH.
 * En Windows (desarrollo local) sigue en python-backend/venv.
 */
class MotorPython
{
    /** Carpeta del código del motor (cli_entry.py, requirements.txt, deploy/). */
    public static function home(): string
    {
        return rtrim(config('services.python_backend.engine_home') ?: base_path('python-backend'), '/\\');
    }

    /** Carpeta del venv: la configurada; en Linux, fuera de lo que borra el deploy. */
    public static function venv(): string
    {
        $configurado = config('services.python_backend.venv');
        if ($configurado) {
            return rtrim($configurado, '/\\');
        }
        if (PHP_OS_FAMILY === 'Windows') {
            return self::home().'/venv';
        }
        $externo = dirname(base_path()).'/motor-python/venv';
        // Instalaciones anteriores (venv dentro del repo) siguen sirviendo mientras existan.
        $antiguo = self::home().'/venv';

        return ! is_file("{$externo}/bin/python3") && is_file("{$antiguo}/bin/python3") ? $antiguo : $externo;
    }

    public static function python(?string $venv = null): string
    {
        $venv ??= self::venv();

        return PHP_OS_FAMILY === 'Windows' ? "{$venv}/Scripts/python.exe" : "{$venv}/bin/python3";
    }

    public static function instalado(): bool
    {
        return is_file(self::python()) && is_file(self::home().'/cli_entry.py');
    }

    /** Huella de requirements.txt: si cambia, hay que volver a instalar. */
    public static function huellaRequisitos(): string
    {
        $req = self::home().'/requirements.txt';

        return is_file($req) ? sha1_file($req) : '';
    }

    /** El build terminó bien con los requisitos actuales (marca que deja el script). */
    public static function alDia(): bool
    {
        $marca = self::venv().'/.motor-ok';

        return self::instalado() && is_file($marca) && trim((string) file_get_contents($marca)) === self::huellaRequisitos();
    }

    /** Entorno del subproceso: OpenSeesPy necesita su libblas empaquetada en LD_LIBRARY_PATH. */
    public static function entorno(): ?array
    {
        $libDirs = glob(self::venv().'/lib/python*/site-packages/openseespylinux/lib');
        if (empty($libDirs)) {
            return null;
        }
        $env = getenv();
        $existente = $env['LD_LIBRARY_PATH'] ?? '';
        $env['LD_LIBRARY_PATH'] = $existente !== '' ? "{$libDirs[0]}:{$existente}" : $libDirs[0];

        return $env;
    }

    private static function marcaInstalando(): string
    {
        return storage_path('app/motor-python-instalando');
    }

    /**
     * Una instalación lanzada hace menos de 20 minutos sigue en curso. Una marca sin registro de
     * estado es de la versión anterior (nohup, que el hosting mataba): no cuenta.
     */
    public static function instalando(): bool
    {
        $m = self::marcaInstalando();
        clearstatcache(true, $m);

        return is_file($m) && time() - filemtime($m) < 20 * 60 && self::ultimoEstado() !== null;
    }

    public static function comandoInstalacion(): string
    {
        return 'sh '.escapeshellarg(self::home().'/deploy/hostinger_build.sh');
    }

    public static function entornoInstalacion(): array
    {
        return array_merge(getenv(), ['MOTOR_VENV' => self::venv()]);
    }

    /**
     * Instala sin bloquear la petición: la respuesta («se está instalando») sale primero y la
     * instalación corre DESPUÉS, en el mismo proceso de PHP (Laravel `terminating`, tras
     * litespeed_finish_request/fastcgi_finish_request). Un proceso suelto con nohup lo mataba el
     * hosting al terminar la petición y la instalación nunca acababa. Devuelve true si la programó.
     */
    public static function instalarEnSegundoPlano(): bool
    {
        if (PHP_OS_FAMILY === 'Windows' || self::instalando() || ! function_exists('proc_open')) {
            return false;
        }
        @touch(self::marcaInstalando());
        app()->terminating(fn () => self::instalarAhora('petición'));
        Log::warning('MotorPython: venv faltante o dañado; se instala al terminar la petición ('.self::venv().').');

        return true;
    }

    /**
     * Corre el script de instalación y espera a que termine (petición ya respondida, programador o
     * artisan). Deja el resultado en storage/app/motor-python-estado.json para la página de estado
     * y para que el CAD deje de esperar si falló.
     */
    public static function instalarAhora(string $origen, bool $forzar = false): array
    {
        @ignore_user_abort(true);
        @set_time_limit(0);
        @touch(self::marcaInstalando());
        $inicio = now()->toIso8601String();
        self::guardarEstado(['estado' => 'instalando', 'origen' => $origen, 'inicio' => $inicio, 'venv' => self::venv()]);
        $cmd = self::comandoInstalacion().($forzar ? ' --forzar' : '').' 2>&1';
        $nulo = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
        $p = @proc_open($cmd, [0 => ['file', $nulo, 'r'], 1 => ['pipe', 'w']], $pipes, self::home(), self::entornoInstalacion());
        if (! is_resource($p)) {
            $r = ['estado' => 'fallo', 'origen' => $origen, 'inicio' => $inicio, 'fin' => now()->toIso8601String(), 'codigo' => -1, 'ultimas' => ['No se pudo ejecutar el script (proc_open).']];
            self::guardarEstado($r);

            return $r + ['salida' => ''];
        }
        $salida = (string) stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        $codigo = proc_close($p);
        @file_put_contents(storage_path('logs/motor-python-build.log'), "[{$inicio}] origen={$origen} código={$codigo}\n{$salida}\n", FILE_APPEND);
        clearstatcache();
        if ($codigo === 75) {
            // Otra instalación (petición, programador o hPanel) sigue en curso: no es un fallo.
            return ['estado' => 'instalando', 'origen' => $origen, 'inicio' => $inicio, 'codigo' => 75, 'salida' => $salida];
        }
        $ok = $codigo === 0 && self::instalado();
        $lineas = array_values(array_filter(array_map('trim', explode("\n", $salida)), fn ($l) => $l !== ''));
        $r = ['estado' => $ok ? 'listo' : 'fallo', 'origen' => $origen, 'inicio' => $inicio, 'fin' => now()->toIso8601String(),
            'codigo' => $codigo, 'venv' => self::venv(), 'ultimas' => array_slice($lineas, -25)];
        self::guardarEstado($r);
        if ($ok) {
            self::terminoInstalacion();
        } else {
            // Un fallo no se reintenta en cada petición: la marca (20 min) espera al siguiente intento.
            @touch(self::marcaInstalando());
            Log::error('MotorPython: la instalación falló (código '.$codigo.'): '.implode(' | ', array_slice($lineas, -5)));
        }

        return $r + ['salida' => $salida];
    }

    private static function archivoEstado(): string
    {
        return storage_path('app/motor-python-estado.json');
    }

    private static function guardarEstado(array $estado): void
    {
        @file_put_contents(self::archivoEstado(), json_encode($estado, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    public static function ultimoEstado(): ?array
    {
        $f = self::archivoEstado();
        clearstatcache(true, $f);

        return is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    }

    /** El último intento falló y todavía no toca reintentar. */
    public static function fallo(): ?array
    {
        $e = self::ultimoEstado();

        return ($e['estado'] ?? null) === 'fallo' && self::instalando() ? $e : null;
    }

    /** Diagnóstico para la página de estado (sin SSH): dónde está, si se ve y qué dijo el último intento. */
    public static function diagnostico(bool $detalle): array
    {
        $venv = self::venv();
        $ultimo = self::ultimoEstado();
        $base = [
            'listo' => self::instalado(), 'alDia' => self::alDia(), 'instalando' => self::instalando() && ! self::fallo(),
            'ultimo' => $ultimo ? array_intersect_key($ultimo, array_flip(['estado', 'origen', 'inicio', 'fin', 'codigo'])) : null,
        ];
        if (! $detalle) {
            return $base;
        }
        $log = storage_path('logs/motor-python-build.log');

        return $base + [
            'venv' => $venv, 'python' => self::python(), 'pythonExiste' => is_file(self::python()),
            'carpetaEscribible' => is_dir(dirname($venv)) ? is_writable(dirname($venv)) : is_writable(dirname(dirname($venv))),
            'openBasedir' => ini_get('open_basedir') ?: null, 'procOpen' => function_exists('proc_open'),
            'ultimas' => $ultimo['ultimas'] ?? [],
            'log' => is_file($log) ? array_slice(file($log, FILE_IGNORE_NEW_LINES) ?: [], -40) : [],
        ];
    }

    public static function terminoInstalacion(): void
    {
        @unlink(self::marcaInstalando());
    }

    public static function mensajeInstalando(): string
    {
        return 'El motor de cálculo se está instalando en el servidor (pasa tras cada actualización y tarda unos 3 a 5 minutos). Vuelve a intentarlo en unos minutos.';
    }
}
