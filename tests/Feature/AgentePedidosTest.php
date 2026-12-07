<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// Lo que el agente no supo dibujar queda registrado para enseñárselo; la lista no dice quién lo pidió.
class AgentePedidosTest extends TestCase
{
    use RefreshPaymentsDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->withoutMiddleware();
        $this->actingAs(User::factory()->create());
    }

    public function test_an_unmet_drawing_request_is_stored_and_listed_without_the_user(): void
    {
        $this->postJson(route('software.etabs.agente.pedidos.guardar'), [
            'texto' => 'dibuja el despiece de la escalera con sus longitudes',
            'herramientas' => ['editar_laminas', 'anotar_lamina'],
            'errores' => ['No encontré en mis láminas nada con ese texto.'],
        ])->assertOk()->assertJson(['ok' => true])->assertJsonStructure(['pedido_id']);
        $this->postJson(route('software.etabs.agente.pedidos.guardar'), ['texto' => 'pon el corte 4-4'])->assertOk();

        $r = $this->getJson(route('software.etabs.agente.pedidos.listar'))->assertOk();
        $this->assertSame(2, $r->json('total'));
        $pedidos = $r->json('pedidos');
        $this->assertSame('pon el corte 4-4', $pedidos[0]['texto']);   // el más reciente primero
        $this->assertSame(['editar_laminas', 'anotar_lamina'], $pedidos[1]['herramientas']);
        $this->assertArrayNotHasKey('usuario', $pedidos[0]);
        $this->assertStringContainsString('"usuario"', Storage::disk('local')->get('aprendizaje/pedidos.jsonl'));
    }

    public function test_invalid_requests_are_rejected(): void
    {
        $this->postJson(route('software.etabs.agente.pedidos.guardar'), ['texto' => ''])->assertStatus(422);
        $this->postJson(route('software.etabs.agente.pedidos.guardar'), ['texto' => str_repeat('a', 501)])->assertStatus(422);
        $this->postJson(route('software.etabs.agente.pedidos.guardar'), ['texto' => 'x', 'herramientas' => ['<script>']])->assertStatus(422);
        $this->assertFalse(Storage::disk('local')->exists('aprendizaje/pedidos.jsonl'));
    }
}
