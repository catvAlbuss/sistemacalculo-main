<?php

namespace App\Console\Commands;

use App\Support\DiagnosticoAgente;
use Illuminate\Console\Command;

/** Comprueba en el servidor todo lo que el agente necesita (App\Support\DiagnosticoAgente). */
class VerificarAgente extends Command
{
    protected $signature = 'agente:verificar {--rapido : Sin correr el análisis de prueba}';

    protected $description = 'Dice qué le falta al agente en este servidor: motor, biblioteca, IA, cron, límites y persistencia';

    public function handle(DiagnosticoAgente $diagnostico): int
    {
        if (! $this->option('rapido')) {
            $this->line('Corriendo un análisis real para comprobar el motor…');
        }
        $filas = $diagnostico->revisar(! $this->option('rapido'));
        $marca = ['ok' => '<info>  OK  </info>', 'aviso' => '<comment>AVISO </comment>', 'falla' => '<error>FALLA </error>'];
        foreach ($filas as $f) {
            $this->line("{$marca[$f['nivel']]} {$f['tema']}: {$f['detalle']}");
            if ($f['arreglo'] !== '') {
                $this->line("         → {$f['arreglo']}");
            }
        }
        $n = array_count_values(array_column($filas, 'nivel'));
        $fallas = $n['falla'] ?? 0;
        $avisos = $n['aviso'] ?? 0;
        $this->newLine();
        $this->line($fallas ? "<error>NO LISTO: {$fallas} falla(s) y {$avisos} aviso(s).</error>" : "<info>Listo: sin fallas, {$avisos} aviso(s).</info>");

        return $fallas ? self::FAILURE : self::SUCCESS;
    }
}
