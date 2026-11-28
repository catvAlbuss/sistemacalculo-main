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
        if (! $this->option('forzar') && MotorPython::instalando() && ! MotorPython::fallo()) {
            $this->line('Ya hay una instalación en curso.');

            return self::SUCCESS;
        }
        if (! $this->option('forzar') && MotorPython::alDia()) {
            $this->line('Motor al día: '.MotorPython::venv());

            return self::SUCCESS;
        }

        $this->info('Instalando el motor en '.MotorPython::venv().' ...');
        $r = MotorPython::instalarAhora('artisan', (bool) $this->option('forzar'));
        $this->line(trim((string) $r['salida']));
        $codigo = in_array($r['estado'], ['listo', 'instalando'], true) ? 0 : 1;
        if ($codigo) {
            $this->error('La instalación falló (código '.$r['codigo'].').');
        }

        return $codigo === 0 ? self::SUCCESS : self::FAILURE;
    }
}
