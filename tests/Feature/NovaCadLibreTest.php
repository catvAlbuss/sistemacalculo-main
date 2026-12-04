<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Vite;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

/** NovaCad (visor + agente) es libre para cualquier cuenta activa; el resto del software sigue con plan. */
class NovaCadLibreTest extends TestCase
{
    use RefreshPaymentsDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Vite::useHotFile(storage_path('framework/testing/predim2-no-hot'));
    }

    public function test_an_account_without_a_plan_uses_novacad_and_its_agent(): void
    {
        $user = User::factory()->create();
        $this->assertFalse($user->hasActiveSubscription());

        $this->actingAs($user)->get(route('software.etabs2'))->assertOk()->assertSee('id="cad-viewer-app"', false);
        $this->getJson(route('software.etabs.agente.llm.estado'))->assertOk();
        // Las calculadoras de pago siguen cerradas.
        $this->get(route('software.cimentacion-v2'))->assertRedirect(route('plans.mine'));
    }

    public function test_it_can_be_closed_again_and_suspended_accounts_stay_out(): void
    {
        $user = User::factory()->create();
        config(['subscriptions.novacad_libre' => false]);
        $this->actingAs($user)->get(route('software.etabs2'))->assertRedirect(route('plans.mine'));

        config(['subscriptions.novacad_libre' => true]);
        $user->forceFill(['is_active' => false])->save();
        $this->actingAs($user->fresh())->get(route('software.etabs2'))->assertRedirect(route('plans.mine'));
        auth()->logout();
        $this->get(route('software.etabs2'))->assertRedirect(route('login'));
    }
}
