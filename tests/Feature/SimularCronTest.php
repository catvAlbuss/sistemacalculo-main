<?php

namespace Tests\Feature;

use App\Models\PaymentTask;
use App\Models\Subscription;
use App\Models\User;
use App\Models\UserSubscription;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// Simular el cron no puede cambiar nada: ni cuentas, ni tareas, ni correos.
class SimularCronTest extends TestCase
{
    use RefreshPaymentsDatabase;

    /** Sin la consola simulada de las pruebas: en el servidor el comando corre así. */
    private function correr(): array
    {
        $this->withoutMockingConsoleOutput();
        $salida = new \Symfony\Component\Console\Output\BufferedOutput;
        $codigo = \Illuminate\Support\Facades\Artisan::call('produccion:simular-cron', [], $salida);

        return [$codigo, $salida->fetch()];
    }

    public function test_avisa_de_las_bajas_y_no_toca_nada(): void
    {
        Mail::fake();
        \Illuminate\Support\Facades\Queue::fake();
        $u = User::factory()->create(['account_status' => 'enabled', 'is_active' => true]);
        $plan = Subscription::create(['name' => 'Mensual', 'slug' => 'monthly', 'type' => 'monthly', 'price' => 49.90, 'duration_days' => 30, 'is_active' => true]);
        UserSubscription::create(['user_id' => $u->id, 'subscription_plan_id' => $plan->id, 'starts_at' => now()->subDays(90), 'ends_at' => now()->subDays(30), 'status' => 'active', 'amount_paid' => 49.90]);
        $foto = fn () => json_encode([DB::table('users')->get(), DB::table('user_subscriptions')->get(), DB::table('payment_tasks')->get(), DB::table('payment_events')->get()]);
        $antes = $foto();
        [$codigo, $texto] = $this->correr();
        $this->assertSame(1, $codigo, $texto);
        $this->assertStringContainsString('daría de baja 1 cuenta', $texto);
        $this->assertSame($antes, $foto());
        Mail::assertNothingOutgoing();
        $this->assertSame(0, PaymentTask::count());
        // El comando real sí la daría de baja: la simulación dice la verdad.
        \Illuminate\Support\Facades\Artisan::call('accounts:expire');
        $this->assertSame('deleted', $u->fresh()->account_status);
        [$codigo, $texto] = $this->correr();
        $this->assertSame(0, $codigo, $texto);
        $this->assertStringContainsString('no daría de baja ninguna', $texto);
    }

    public function test_si_no_puede_leer_la_simulacion_no_tranquiliza(): void
    {
        $this->app->make(\Illuminate\Contracts\Console\Kernel::class)->command('accounts:expire {--dry-run}', fn () => null);
        [$codigo, $texto] = $this->correr();
        $this->assertSame(1, $codigo, $texto);
        $this->assertStringContainsString('NO PUDE SABER', $texto);
    }

    public function test_con_la_baja_automatica_apagada_no_anuncia_bajas(): void
    {
        config(['subscriptions.baja_automatica' => false]);
        [$codigo, $texto] = $this->correr();
        $this->assertSame(0, $codigo, $texto);
        $this->assertStringContainsString('no daría de baja ninguna', $texto);
    }
}
