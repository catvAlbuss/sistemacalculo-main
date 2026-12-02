<?php

namespace Tests\Feature;

use App\Mail\SolicitudAdmin;
use App\Mail\SolicitudCliente;
use App\Models\PaymentTask;
use App\Models\Subscription;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

/**
 * En el hosting compartido no hay worker permanente: con el cron apagado la cola `payments` no la
 * vaciaba nadie y una compra no mandaba ningún correo. Ahora la tarea corre al terminar la petición.
 */
class PaymentMailWithoutWorkerTest extends TestCase
{
    use RefreshPaymentsDatabase;

    private function comprar(): void
    {
        $plan = Subscription::create(['name' => 'Mensual', 'slug' => 'monthly', 'type' => 'monthly',
            'price' => 50, 'duration_days' => 30, 'is_active' => true]);
        $this->post(route('planes.store'), ['checkout_key' => (string) Str::uuid(), 'subscription_plan_id' => $plan->id,
            'name' => 'Cliente', 'email' => 'cliente@example.com', 'phone' => '999999999',
            'receipt_type' => 'boleta', 'document_type' => 'DNI', 'document_number' => '12345678'])
            ->assertSessionHasNoErrors();
    }

    protected function setUp(): void
    {
        parent::setUp(); $this->withoutVite(); Mail::fake(); Queue::fake(); Http::preventStrayRequests();
        Role::findOrCreate('cliente', 'web');
        config(['payments.queue_connection' => 'payments', 'mail.admin_email' => 'admin@example.com']);
    }

    public function test_the_purchase_mails_go_out_after_the_response_even_if_no_worker_ever_runs(): void
    {
        config(['payments.run_after_response' => true]);
        $this->comprar();

        Mail::assertSent(SolicitudCliente::class, fn ($m) => $m->hasTo('cliente@example.com'));
        Mail::assertSent(SolicitudAdmin::class, fn ($m) => $m->hasTo('admin@example.com'));
        $this->assertSame(['completed'], PaymentTask::whereIn('kind', ['signup_client', 'signup_admin'])->pluck('status')->unique()->values()->all());
        // El job sigue encolado como respaldo; si un worker lo corre después, no reenvía nada.
        Queue::assertPushed(\App\Jobs\ProcessPaymentTask::class);
        $task = PaymentTask::where('kind', 'signup_client')->firstOrFail();
        app(\App\Services\PaymentTasks::class)->run($task->id);
        Mail::assertSent(SolicitudCliente::class, 1);
    }

    public function test_it_can_be_turned_off_and_then_only_the_queue_sends(): void
    {
        config(['payments.run_after_response' => false]);
        $this->comprar();

        Mail::assertNothingSent();
        $this->assertSame(['pending'], PaymentTask::whereIn('kind', ['signup_client', 'signup_admin'])->pluck('status')->unique()->values()->all());
    }

    public function test_an_administrator_sends_the_stuck_mails_once_and_only_once(): void
    {
        config(['payments.run_after_response' => false]);
        $this->comprar();
        $fallida = PaymentTask::where('kind', 'signup_admin')->firstOrFail();
        $fallida->update(['status' => 'failed', 'attempts' => 5, 'result' => 'retry_required']);
        Role::findOrCreate('root', 'web');
        $admin = \App\Models\User::factory()->create(); $admin->assignRole('root');

        $this->actingAs(PaymentTask::firstOrFail()->payment->user)->post(route('payments.admin.send-stuck'))->assertForbidden();
        $this->actingAs($admin)->get(route('payments.admin.index'))->assertSee('Enviar correos pendientes');
        $this->post(route('payments.admin.send-stuck'))->assertSessionHas('success', fn ($m) => str_contains($m, '2 completadas'));

        Mail::assertSent(SolicitudCliente::class, 1);
        Mail::assertSent(SolicitudAdmin::class, 1);
        $this->post(route('payments.admin.send-stuck'))->assertSessionHas('success', 'No había correos ni confirmaciones pendientes.');
        Mail::assertSent(SolicitudCliente::class, 1);
        $this->get(route('payments.admin.index'))->assertDontSee('Enviar correos pendientes');
    }

    public function test_uncertain_deliveries_are_left_for_manual_review(): void
    {
        config(['payments.run_after_response' => false]);
        $this->comprar();
        PaymentTask::where('kind', 'signup_client')->update(['status' => 'failed', 'result' => 'delivery_uncertain']);
        $done = app(\App\Services\PaymentMailRecovery::class)->processStuck();
        $this->assertSame(['signup_admin'], array_column($done, 'kind'));
        Mail::assertNotSent(SolicitudCliente::class);
    }

    public function test_the_scheduler_also_works_the_payments_queue(): void
    {
        $comandos = collect(app(Schedule::class)->events())->map(fn ($e) => (string) $e->command)->implode("\n");
        $this->assertMatchesRegularExpression('/queue:work .*--queue=payments/', $comandos);
    }
}
