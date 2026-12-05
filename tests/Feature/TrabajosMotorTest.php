<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\TrabajosMotor;
use Illuminate\Http\Request;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

/** Un cálculo largo corre después de responder y su resultado solo lo recoge quien lo pidió. */
class TrabajosMotorTest extends TestCase
{
    use RefreshPaymentsDatabase;

    protected function tearDown(): void
    {
        foreach ((array) glob(TrabajosMotor::carpeta().'/9000*') as $f) {
            @unlink($f);
        }
        parent::tearDown();
    }

    public function test_el_trabajo_queda_pendiente_y_su_resultado_se_entrega_una_sola_vez_a_su_dueno(): void
    {
        $id = TrabajosMotor::iniciar('health', [], 90001);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{24}$/', (string) $id);

        // Antes de que la petición termine todavía no hay resultado.
        [$estado, $cuerpo] = TrabajosMotor::leer($id, 90001);
        $this->assertSame(202, $estado);
        $this->assertTrue(json_decode($cuerpo, true)['pendiente']);
        // Otro usuario no lo ve, ni con el número correcto.
        $this->assertSame(404, TrabajosMotor::leer($id, 90002)[0]);

        // El cálculo corre al terminar la petición (respuesta ya enviada).
        $this->app->terminate();

        $this->assertSame(404, TrabajosMotor::leer($id, 90002)[0]);
        [$estado, $cuerpo] = TrabajosMotor::leer($id, 90001);
        $this->assertNotSame(202, $estado);
        $this->assertIsArray(json_decode($cuerpo, true)); // la respuesta del motor (o su aviso de que no está instalado)
        // Entregado: no queda en el servidor.
        $this->assertSame(404, TrabajosMotor::leer($id, 90001)[0]);
        $this->assertSame([], glob(TrabajosMotor::carpeta().'/90001-*'));
    }

    public function test_un_numero_de_trabajo_no_puede_salir_de_su_carpeta_y_un_trabajo_perdido_se_avisa(): void
    {
        foreach (['../../.env', 'abc', str_repeat('g', 24), str_repeat('a', 23)] as $malo) {
            $this->assertSame(404, TrabajosMotor::leer($malo, 90001)[0], $malo);
        }
        // PHP se reinició a mitad del cálculo: no se espera para siempre.
        $id = str_repeat('a', 24);
        @mkdir(TrabajosMotor::carpeta(), 0700, true);
        $marca = TrabajosMotor::carpeta()."/90001-{$id}.pendiente";
        file_put_contents($marca, 'seismic-analyze');
        touch($marca, time() - 1300);
        [$estado, $cuerpo] = TrabajosMotor::leer($id, 90001);
        $this->assertSame(504, $estado);
        $this->assertTrue(json_decode($cuerpo, true)['tiempo']);
        $this->assertFileDoesNotExist($marca);
    }

    public function test_la_consulta_del_resultado_exige_sesion_y_no_gasta_el_limite_de_calculos(): void
    {
        $ruta = app('router')->getRoutes()->match(Request::create('/api/backend/trabajo/'.str_repeat('a', 24), 'GET'));
        $middleware = $ruta->gatherMiddleware();
        $this->assertContains('auth', $middleware);
        $this->assertContains('check.subscription', $middleware);
        $this->assertNotContains('throttle:30,1,calculation-engine', $middleware);
        $this->get('/api/backend/trabajo/'.str_repeat('a', 24))->assertRedirect('/login');
    }

    public function test_las_fuerzas_internas_se_calculan_en_segundo_plano_para_que_el_hosting_no_las_corte(): void
    {
        Role::findOrCreate('root', 'web');
        $user = User::factory()->create();
        $user->assignRole('root');

        // Con X-Motor-Async la petición responde enseguida con el número de trabajo (antes: 504 del hosting).
        $id = $this->actingAs($user)->postJson('/api/backend/frame-forces', ['frames' => []], ['X-Motor-Async' => '1'])
            ->assertStatus(202)->assertJsonPath('success', true)->json('trabajo');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{24}$/', (string) $id);

        // El cálculo corrió después de responder (en la prueba, al cerrar la petición): la consulta
        // entrega la respuesta del motor (o su aviso de que aquí no está instalado). Que se entregue una
        // sola vez lo prueba el primer caso: aquí la app de pruebas repite el cálculo en cada petición.
        $r = $this->getJson('/api/backend/trabajo/'.$id);
        $this->assertNotSame(202, $r->status());
        $this->assertArrayHasKey('success', $r->json());

        // Sin la cabecera (versión anterior del CAD) sigue respondiendo de frente.
        $this->assertNotSame(202, $this->postJson('/api/backend/frame-forces', ['frames' => []])->status());
    }
}
