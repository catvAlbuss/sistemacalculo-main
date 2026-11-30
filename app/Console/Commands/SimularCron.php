<?php

namespace App\Console\Commands;

use App\Models\PaymentTask;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Console\Output\BufferedOutput;

/**
 * Qué haría el cron en su próxima corrida, SIN hacerlo. Un cron que estuvo meses apagado tiene trabajo
 * acumulado: puede dar de baja cuentas vencidas (que no recibieron su aviso previo, porque el aviso
 * también lo manda el cron) y enviar correos atrasados. Solo lee y usa las simulaciones de cada comando.
 */
class SimularCron extends Command
{
    protected $signature = 'produccion:simular-cron';

    protected $description = 'Dice qué haría el cron al encenderse (bajas, correos, pagos), sin ejecutar nada';

    public function handle(): int
    {
        $bajas = $this->simular('accounts:expire', 'Cuentas con plan vencido');
        $this->simular('subscriptions:remind', 'Recordatorios de renovación');
        $this->simular('payments:reconcile', 'Pagos por conciliar');

        $tareas = PaymentTask::whereIn('status', ['pending', 'processing'])->selectRaw('kind, count(*) n, min(created_at) desde')->groupBy('kind')->get();
        $this->line('Tareas que se enviarían (correos, conciliaciones):'.($tareas->isEmpty() ? ' ninguna' : ''));
        foreach ($tareas as $t) {
            $this->line("   {$t->kind}: {$t->n} (la más antigua, {$t->desde})");
        }
        $this->line('Videos en cola: '.DB::table('jobs')->where('queue', 'media')->count());

        $this->newLine();
        // Solo se tranquiliza con un número leído: una salida vacía o distinta no significa «ninguna».
        $apagada = ! config('subscriptions.baja_automatica', true);
        $n = preg_match('/Bajas: (\d+)/', $bajas, $m) ? (int) $m[1] : ($apagada ? 0 : null);
        if ($n === null) {
            $this->error('NO PUDE SABER cuántas cuentas daría de baja: no enciendas el cron hasta revisarlo.');

            return self::FAILURE;
        }
        if ($n > 0) {
            $this->error("El cron daría de baja {$n} cuenta(s). Revisa antes de encenderlo: con SUBSCRIPTIONS_BAJA_AUTOMATICA=false en .env (y php artisan config:clear) no da de baja a nadie.");

            return self::FAILURE;
        }
        $this->info('El cron no daría de baja ninguna cuenta'.($apagada ? ' (la baja automática está apagada).' : '.'));

        return self::SUCCESS;
    }

    private function simular(string $comando, string $titulo): string
    {
        $salida = new BufferedOutput;
        Artisan::call($comando, ['--dry-run' => true], $salida);
        $salida = trim($salida->fetch());
        $this->line("{$titulo}: ".str_replace("\n", ' ', $salida));

        return $salida;
    }
}
