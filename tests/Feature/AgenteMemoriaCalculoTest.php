<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// Memoria de cálculo del agente: por ahora solo root; a los demás el servidor no les da folio.
class AgenteMemoriaCalculoTest extends TestCase
{
    use RefreshPaymentsDatabase;

    private const DATOS = ['firma' => '0A8B23763BBBE25A', 'proyecto' => 'CASA', 'no_cumple' => 1, 'pendientes' => 3];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    private function con(string $rol): User
    {
        Role::findOrCreate($rol, 'web');

        return User::factory()->create()->assignRole($rol);
    }

    public function test_root_recibe_folios_seguidos_y_queda_registro(): void
    {
        $root = $this->con('root');
        $ruta = route('software.etabs.agente.memoria-calculo');
        $anio = now()->format('Y');
        $this->actingAs($root)->postJson($ruta, self::DATOS)->assertOk()->assertJson(['folio' => "MC-$anio-0001"]);
        $this->actingAs($root)->postJson($ruta, self::DATOS)->assertOk()->assertJson(['folio' => "MC-$anio-0002"]);
        $registro = json_decode(Storage::disk('local')->get('agente/memorias-calculo.json'), true);
        $this->assertCount(2, $registro['memorias']);
        $this->assertSame($root->id, $registro['memorias'][0]['usuario']);
        $this->actingAs($root)->postJson($ruta, ['firma' => 'x'] + self::DATOS)->assertUnprocessable();
    }

    public function test_los_demas_no_la_pueden_emitir(): void
    {
        $ruta = route('software.etabs.agente.memoria-calculo');
        $this->postJson($ruta, self::DATOS)->assertUnauthorized();
        foreach (['gerencia', 'asistente', 'cliente'] as $rol) {
            $this->actingAs($this->con($rol))->postJson($ruta, self::DATOS)->assertForbidden();
        }
        Storage::disk('local')->assertMissing('agente/memorias-calculo.json');
    }

    public function test_el_estado_dice_si_el_usuario_la_tiene(): void
    {
        $this->withoutMiddleware();
        $ruta = route('software.etabs.agente.llm.estado');
        $this->assertTrue($this->actingAs($this->con('root'))->getJson($ruta)->assertOk()->json('memoria_calculo'));
        $this->assertFalse($this->actingAs($this->con('cliente'))->getJson($ruta)->assertOk()->json('memoria_calculo'));
    }
}
