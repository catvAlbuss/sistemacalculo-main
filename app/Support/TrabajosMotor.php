<?php

namespace App\Support;

use App\Http\Controllers\PythonEngineController;
use Illuminate\Support\Facades\Log;

/**
 * Cálculos largos del motor sin depender del tiempo que el hosting deja abierta una petición.
 *
 * El hosting compartido corta la conexión a los pocos minutos (el ingeniero veía «HTTP 504») y PHP
 * moría con ella, pero el motor seguía gastando CPU. Aquí la petición responde enseguida con un
 * número de trabajo y el cálculo corre DESPUÉS de enviada la respuesta, en el mismo proceso de PHP
 * (como la instalación del motor en MotorPython: un proceso suelto con nohup lo mata el hosting).
 * El navegador pregunta cada pocos segundos por el resultado, que queda en un archivo del usuario.
 */
class TrabajosMotor
{
    private const VIDA = 3600;        // s: resultado que nadie recogió
    private const PERDIDO = 1200;     // s: trabajo que no terminó (PHP reiniciado, servidor caído)

    public static function carpeta(): string
    {
        return storage_path('app/motor-trabajos');
    }

    private static function ruta(int $usuario, string $id, string $ext): string
    {
        return self::carpeta()."/{$usuario}-{$id}.{$ext}";
    }

    /** Programa el cálculo para después de la respuesta. null si no se puede (se calcula en la petición). */
    public static function iniciar(string $modo, array $payload, int $usuario, ?int $limite = null): ?string
    {
        $dir = self::carpeta();
        if (! is_dir($dir) && ! @mkdir($dir, 0700, true) && ! is_dir($dir)) {
            return null;
        }
        self::limpiar();
        $id = bin2hex(random_bytes(12));
        if (@file_put_contents(self::ruta($usuario, $id, 'pendiente'), $modo) === false) {
            return null;
        }
        $limite ??= max(60, (int) config('services.python_backend.timeout_trabajo', 900));
        app()->terminating(function () use ($modo, $payload, $usuario, $id, $limite) {
            @ignore_user_abort(true);
            @set_time_limit(0);
            try {
                [$estado, $cuerpo] = PythonEngineController::run($modo, $payload, $limite);
            } catch (\Throwable $e) {
                Log::error("TrabajosMotor [{$modo}]: ".$e->getMessage());
                [$estado, $cuerpo] = [500, json_encode(['success' => false, 'error' => 'El cálculo falló en el servidor.'])];
            }
            // Primero a un temporal: quien pregunta no debe leer un archivo a medio escribir.
            $final = self::ruta($usuario, $id, 'json');
            @file_put_contents($final.'.tmp', json_encode(['estado' => $estado, 'cuerpo' => $cuerpo]));
            @rename($final.'.tmp', $final);
            @unlink(self::ruta($usuario, $id, 'pendiente'));
        });

        return $id;
    }

    /**
     * Resultado del trabajo del usuario: [estado, cuerpo JSON]. Mientras corre, [202, {pendiente}].
     * Solo lo ve quien lo pidió (el archivo lleva su id) y se borra al entregarlo.
     */
    public static function leer(string $id, int $usuario): array
    {
        if (! preg_match('/^[a-f0-9]{24}$/', $id)) {
            return [404, json_encode(['success' => false, 'error' => 'Trabajo desconocido.'])];
        }
        clearstatcache();
        $final = self::ruta($usuario, $id, 'json');
        if (is_file($final)) {
            $r = json_decode((string) file_get_contents($final), true);
            @unlink($final);

            return [(int) ($r['estado'] ?? 500), (string) ($r['cuerpo'] ?? json_encode(['success' => false, 'error' => 'Resultado dañado.']))];
        }
        $pendiente = self::ruta($usuario, $id, 'pendiente');
        if (is_file($pendiente)) {
            $segundos = time() - (int) filemtime($pendiente);
            if ($segundos > self::PERDIDO) {
                @unlink($pendiente);

                return [504, json_encode(['success' => false, 'tiempo' => true, 'error' => 'El cálculo no terminó en el servidor. Vuelve a analizar; si se repite, reduce los modos o los casos.'], JSON_UNESCAPED_UNICODE)];
            }

            return [202, json_encode(['success' => true, 'pendiente' => true, 'segundos' => $segundos])];
        }

        return [404, json_encode(['success' => false, 'error' => 'El resultado ya se entregó o el trabajo no existe. Vuelve a analizar.'], JSON_UNESCAPED_UNICODE)];
    }

    private static function limpiar(): void
    {
        foreach ((array) @glob(self::carpeta().'/*') as $f) {
            if (is_file($f) && time() - (int) @filemtime($f) > self::VIDA) {
                @unlink($f);
            }
        }
    }
}
