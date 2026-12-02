<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Schedule::command('payments:dispatch-pending')->everyMinute()->withoutOverlapping();
Schedule::command('payments:reconcile')->everyFiveMinutes()->withoutOverlapping();
// Sin daemons en hosting compartido: cada minuto se vacía la cola y el proceso termina.
Schedule::command('queue:work', ['media', '--queue=media', '--stop-when-empty', '--tries=2', '--timeout=900'])->everyMinute()->withoutOverlapping(20)->runInBackground();
// Pagos (confirmación por webhook y sus correos): basta la entrada de schedule:run; ya no hace falta
// una segunda línea de cron en hPanel para esta cola.
Schedule::command('queue:work', [config('payments.queue_connection'), '--queue=payments', '--stop-when-empty', '--max-time=50', '--tries=5', '--timeout=45'])->everyMinute()->withoutOverlapping(5)->runInBackground();
// Latido: agente:verificar lo mira para saber si el cron del servidor está vivo.
Schedule::call(fn () => \App\Support\DiagnosticoAgente::latido())->everyMinute()->name('agente-latido');
// Motor de cálculo (OpenSeesPy): si un deploy lo dejó sin venv o cambió requirements.txt, se reinstala solo.
Schedule::command('motor:instalar')->everyTenMinutes()->withoutOverlapping(30)->runInBackground();
Schedule::command('subscriptions:remind')->dailyAt('08:30')->timezone('America/Lima')->withoutOverlapping();
Schedule::command('accounts:expire')->dailyAt('08:45')->timezone('America/Lima')->withoutOverlapping();
Schedule::command('tipo-cambio:actualizar')->dailyAt('09:15')->timezone('America/Lima')->withoutOverlapping();
Schedule::command('project-backups:daily')->dailyAt('02:00')->timezone('America/Lima')->withoutOverlapping()->when(fn () => config('features.project_backups'));
Schedule::command('model:prune', ['--model' => [\App\Models\DocumentRecord::class]])->dailyAt('03:00')->timezone('America/Lima')->withoutOverlapping();

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');
