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

    /** Una instalación lanzada hace menos de 20 minutos sigue en curso. */
    public static function instalando(): bool
    {
        $m = self::marcaInstalando();
        clearstatcache(true, $m);

        return is_file($m) && time() - filemtime($m) < 20 * 60;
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
     * Lanza la instalación en segundo plano (no bloquea la petición). Solo en Linux y una a la vez;
     * el script además se protege con su propio candado. Devuelve true si la lanzó.
     */
    public static function instalarEnSegundoPlano(): bool
    {
        if (PHP_OS_FAMILY === 'Windows' || self::instalando() || ! function_exists('proc_open')) {
            return false;
        }
        @touch(self::marcaInstalando());
        $log = storage_path('logs/motor-python-build.log');
        $cmd = 'nohup '.self::comandoInstalacion().' > '.escapeshellarg($log).' 2>&1 &';
        $p = @proc_open($cmd, [0 => ['file', '/dev/null', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, self::home(), self::entornoInstalacion());
        if (! is_resource($p)) {
            @unlink(self::marcaInstalando());
            Log::error('MotorPython: no se pudo lanzar la instalación en segundo plano.');

            return false;
        }
        proc_close($p);
        Log::warning('MotorPython: venv faltante o dañado; instalación lanzada en segundo plano ('.self::venv().').');

        return true;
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
