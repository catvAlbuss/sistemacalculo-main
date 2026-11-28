<?php

namespace App\Console\Commands;

use App\Support\MotorPython;
use Illuminate\Console\Command;

/**
 * Verifica el motor Python (OpenSeesPy) y lo instala o repara si falta o si cambió requirements.txt.
 * Programado cada 10 minutos (routes/console.php): tras un deploy que lo deje sin venv, vuelve solo.
 * A mano por SSH: php artisan motor:instalar [--forzar]
 */
class InstalarMotorPython extends Command
{
    protected $signature = 'motor:instalar {--forzar : Reinstalar aunque esté al día}';

    protected $description = 'Instala o repara el motor de cálculo Python (OpenSeesPy) fuera de la carpeta que borra el deploy';

    public function handle(): int
    {
        if (PHP_OS_FAMILY === 'Windows') {
            $this->info('En Windows el motor local se instala con python -m venv python-backend/venv (ver requirements.txt).');

            return self::SUCCESS;
        }
        if (! $this->option('forzar') && MotorPython::alDia()) {
            $this->line('Motor al día: '.MotorPython::venv());

            return self::SUCCESS;
        }

        $this->info('Instalando el motor en '.MotorPython::venv().' ...');
        $cmd = MotorPython::comandoInstalacion().($this->option('forzar') ? ' --forzar' : '').' 2>&1';
        $p = proc_open($cmd, [1 => ['pipe', 'w']], $pipes, MotorPython::home(), MotorPython::entornoInstalacion());
        if (! is_resource($p)) {
            $this->error('No se pudo ejecutar el script de instalación.');

            return self::FAILURE;
        }
        $salida = stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        $codigo = proc_close($p);
        $this->line(trim((string) $salida));
        if ($codigo === 0) {
            MotorPython::terminoInstalacion();
        }

        return $codigo === 0 ? self::SUCCESS : self::FAILURE;
    }
}
