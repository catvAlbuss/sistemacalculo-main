<?php

namespace App\Services;

use App\Models\PaymentEvent;
use App\Models\PaymentRequest;
use App\Models\PaymentTask;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PaymentMailRecovery
{
    public const KINDS = ['signup_client', 'signup_admin', 'paid_client', 'paid_admin', 'access_client',
        'renewal_reminder', 'complaint_copy', 'complaint_admin', 'complaint_answer', 'account_deletion_notice', 'account_deleted'];

    public function retry(PaymentTask $task): bool
    {
        if (!in_array($task->kind, self::KINDS, true)) { return false; }
        $updated = PaymentTask::whereKey($task->id)->where('status', 'failed')->update([
            'status' => 'pending', 'attempts' => 0, 'available_at' => now(), 'dispatched_at' => null,
            'locked_at' => null, 'completed_at' => null, 'result' => null,
        ]);
        if (!$updated) { return false; }
        if ($task->payment) {
            PaymentEvent::record($task->payment, 'mail_retry_requested', $task->id.':'.now()->format('U.u'),
                ['task_id' => $task->id, 'requested_by' => auth()->id()]);
        }
        app(PaymentTasks::class)->dispatch($task->fresh());

        return true;
    }

    /**
     * Tareas atascadas porque nadie vació la cola (cron apagado): confirmaciones de Culqi y correos
     * pendientes, y correos fallidos. No incluye los completados ni los de entrega incierta (podrían
     * haber llegado: se revisan en Enviados y se reintentan uno por uno).
     */
    public function stuck(int $days = 30)
    {
        return PaymentTask::whereIn('kind', [...self::KINDS, 'webhook', 'reconcile'])
            ->where('created_at', '>=', now()->subDays($days))
            ->where(fn ($q) => $q->where(fn ($p) => $p->where('status', 'pending')->where('available_at', '<=', now()))
                ->orWhere(fn ($f) => $f->where('status', 'failed')->where(fn ($r) => $r->whereNull('result')->orWhere('result', '!=', 'delivery_uncertain'))))
            ->orderByRaw("case when kind in ('webhook', 'reconcile') then 0 else 1 end")->orderBy('id');
    }

    /** Procesa ahora, en esta petición, hasta $limit tareas atascadas. Devuelve el resultado por tarea. */
    public function processStuck(int $limit = 25): array
    {
        $tasks = app(PaymentTasks::class);
        $done = [];
        // Primero las confirmaciones: al confirmar un pago se crean sus correos (paid_client/paid_admin).
        foreach (['confirmaciones', 'correos'] as $fase) {
            $query = $this->stuck();
            $fase === 'confirmaciones' ? $query->whereIn('kind', ['webhook', 'reconcile']) : $query->whereIn('kind', self::KINDS);
            foreach ($query->limit(max(0, $limit - count($done)))->get() as $task) {
                if ($task->status === 'failed') {
                    PaymentTask::whereKey($task->id)->where('status', 'failed')->update(['status' => 'pending', 'attempts' => 0,
                        'available_at' => now(), 'dispatched_at' => null, 'locked_at' => null, 'result' => null]);
                }
                try {
                    $tasks->run($task->id);
                } catch (\Throwable) {
                    // run() deja la tarea con su reintento o fallida y el motivo en `result`.
                }
                $row = $task->fresh();
                $done[] = ['id' => $row->id, 'kind' => $row->kind, 'payment' => $row->payment_request_id,
                    'status' => $row->status, 'result' => $row->result];
            }
        }

        return $done;
    }

    public function resend(PaymentRequest $payment, string $kind, string $key): PaymentTask
    {
        if (!in_array($kind, ['signup_client', 'paid_client', 'paid_admin', 'access_client'], true)) {
            throw ValidationException::withMessages(['kind' => 'Selecciona un correo disponible.']);
        }
        $task = DB::transaction(function () use ($payment, $kind, $key) {
            $payment = PaymentRequest::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            if (in_array($kind, ['paid_client', 'paid_admin'], true)
                && ($payment->status !== 'approved' || !$payment->gateway_charge_id || !$payment->receipt()->exists()
                    || !$payment->user->subscriptions()->where('transaction_id', $payment->gateway_charge_id)->exists())) {
                throw ValidationException::withMessages(['kind' => 'Solo se reenvían tickets de pagos confirmados con comprobante.']);
            }
            if ($kind === 'access_client' && (!$payment->user->is_active || $payment->user->account_status !== 'enabled')) {
                throw ValidationException::withMessages(['kind' => 'La cuenta no está habilitada para recibir un enlace de acceso.']);
            }
            $task = app(PaymentTasks::class)->create($kind, $payment, [], 'resend:'.$payment->id.':'.$key);
            if ($task->kind !== $kind) {
                throw ValidationException::withMessages(['resend_key' => 'Actualiza la página antes de solicitar otro correo.']);
            }
            PaymentEvent::record($payment, 'mail_resend_requested', (string) $task->id,
                ['task_id' => $task->id, 'kind' => $kind, 'requested_by' => auth()->id()]);

            return $task;
        });
        app(PaymentTasks::class)->dispatch($task);

        return $task;
    }
}
