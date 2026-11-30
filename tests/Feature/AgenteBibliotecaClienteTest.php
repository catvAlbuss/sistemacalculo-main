<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// El cliente que paga recibe los detalles genéricos de sus láminas y NADA más de la biblioteca.
class AgenteBibliotecaClienteTest extends TestCase
{
    use RefreshPaymentsDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        foreach (config('agente.biblioteca_tipos') as $t) {
            Storage::disk('local')->put(config('agente.biblioteca_publicable')."/{$t}.json", json_encode(['piezas' => [['id' => "{$t}-001"]]]));
        }
        $this->withoutMiddleware([\App\Http\Middleware\CheckSubscription::class, \App\Http\Middleware\ProjectDataLock::class]);
    }

    private function con(string ...$roles): User
    {
        $u = User::factory()->create();
        foreach ($roles as $r) {
            $u->assignRole(Role::findOrCreate($r, 'web'));
        }

        return $u;
    }

    private function ve(User $u): array
    {
        return array_values(array_filter(config('agente.biblioteca_tipos'), function ($t) use ($u) {
            $estado = $this->actingAs($u)->getJson(route('software.etabs.agente.biblioteca', $t))->getStatusCode();
            $this->assertContains($estado, [200, 403], "{$t}: {$estado}");

            return $estado === 200;
        }));
    }

    private function esperado(array $tipos): array
    {
        return array_values(array_intersect(config('agente.biblioteca_tipos'), $tipos));
    }

    public function test_el_cliente_ve_solo_los_detalles_que_usan_sus_laminas(): void
    {
        $this->assertSame($this->esperado(['estandar', 'corte_cimiento']), $this->ve($this->con('cliente')));
    }

    public function test_agregar_cliente_a_los_roles_de_la_biblioteca_no_le_abre_los_proyectos(): void
    {
        config(['agente.biblioteca_roles' => ['root', 'gerencia', 'asistente', 'cliente']]);
        $this->assertSame($this->esperado(['estandar', 'corte_cimiento']), $this->ve($this->con('cliente')));
    }

    public function test_el_personal_sigue_viendo_todo_y_quien_no_tiene_rol_nada(): void
    {
        foreach (['root', 'gerencia', 'asistente'] as $rol) {
            $this->assertSame(config('agente.biblioteca_tipos'), $this->ve($this->con($rol)), $rol);
        }
        $this->assertSame(config('agente.biblioteca_tipos'), $this->ve($this->con('cliente', 'gerencia')));
        $this->assertSame([], $this->ve($this->con()));
        $this->assertSame([], $this->ve($this->con('otro')));
    }

    public function test_el_panel_del_cliente_activa_los_detalles_pero_no_los_porticos(): void
    {
        config(['agente.biblioteca_activa' => true]);
        $this->actingAs($this->con('cliente'))->getJson(route('software.etabs.agente.llm.estado'))
            ->assertJson(['estandar' => true, 'biblioteca' => false]);
        $this->actingAs($this->con('gerencia'))->getJson(route('software.etabs.agente.llm.estado'))
            ->assertJson(['estandar' => true, 'biblioteca' => true]);
        $this->actingAs($this->con('otro'))->getJson(route('software.etabs.agente.llm.estado'))
            ->assertJson(['estandar' => false, 'biblioteca' => false]);
    }
}
