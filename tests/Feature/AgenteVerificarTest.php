<?php

namespace Tests\Feature;

use App\Support\DiagnosticoAgente;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

// El verificador sirve si DETECTA lo que falta: cada prueba rompe algo y exige que lo diga.
class AgenteVerificarTest extends TestCase
{
    private string $latido;

    private ?string $latidoPrevio;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->latido = storage_path('app/latido-programador');
        $this->latidoPrevio = is_file($this->latido) ? file_get_contents($this->latido) : null;
        config(['services.python_backend.venv' => storage_path('framework/testing/no-hay-motor')]);
    }

    protected function tearDown(): void
    {
        $this->latidoPrevio === null ? @unlink($this->latido) : file_put_contents($this->latido, $this->latidoPrevio);
        parent::tearDown();
    }

    private function fila(string $tema, string $contiene = ''): array
    {
        foreach ((new DiagnosticoAgente)->revisar() as $f) {
            if ($f['tema'] === $tema && ($contiene === '' || str_contains($f['detalle'], $contiene))) {
                return $f;
            }
        }
        $this->fail("No informó «{$tema}» {$contiene}");
    }

    public function test_detecta_la_biblioteca_que_falta_vacia_o_danada(): void
    {
        $this->assertSame('falla', $this->fila('Biblioteca del despacho', 'estandar: no está')['nivel']);
        $base = config('agente.biblioteca_publicable');
        Storage::disk('local')->put("{$base}/estandar.json", '{"piezas": []}');
        $this->assertSame('falla', $this->fila('Biblioteca del despacho', 'estandar: vacía')['nivel']);
        Storage::disk('local')->put("{$base}/estandar.json", 'esto no es json');
        $this->assertSame('falla', $this->fila('Biblioteca del despacho', 'estandar: vacía o dañada')['nivel']);
        Storage::disk('local')->put("{$base}/estandar.json", '{"piezas": [{"id": "estandar-001"}]}');
        $this->assertSame('ok', $this->fila('Biblioteca del despacho', 'estandar: 1 piezas')['nivel']);
    }

    public function test_avisa_si_los_clientes_no_reciben_los_detalles_o_si_la_biblioteca_queda_abierta(): void
    {
        $this->assertSame('ok', $this->fila('Quién ve la biblioteca', 'clientes: estandar, corte_cimiento')['nivel']);
        config(['agente.biblioteca_roles' => ['*']]);
        $this->assertSame('aviso', $this->fila('Quién ve la biblioteca', 'CUALQUIER')['nivel']);
        config(['agente.biblioteca_roles' => ['root'], 'agente.biblioteca_tipos_cliente' => []]);
        $this->assertSame('aviso', $this->fila('Quién ve la biblioteca', 'clientes: nada')['nivel']);
    }

    public function test_detecta_el_motor_que_falta_y_no_muestra_la_clave_de_ia(): void
    {
        $this->assertSame('falla', $this->fila('Motor de cálculo')['nivel']);
        config(['services.agente_llm.key' => '']);
        $this->assertSame('aviso', $this->fila('IA del agente')['nivel']);
        config(['services.agente_llm.key' => 'clave-secreta-de-prueba', 'services.agente_llm.tokens_dia' => 0]);
        $this->assertSame('ok', $this->fila('IA del agente')['nivel']);
        $this->assertSame('aviso', $this->fila('Gasto de IA')['nivel']);
        $this->assertStringNotContainsString('clave-secreta', json_encode((new DiagnosticoAgente)->revisar()));
    }

    public function test_detecta_el_cron_parado(): void
    {
        @unlink($this->latido);
        $this->assertSame('falla', $this->fila('Cron (schedule:run)', 'no ha corrido')['nivel']);
        file_put_contents($this->latido, (string) (time() - 3600));
        $this->assertSame('falla', $this->fila('Cron (schedule:run)', '60 min')['nivel']);
        DiagnosticoAgente::latido();
        $this->assertSame('ok', $this->fila('Cron (schedule:run)', '0 min')['nivel']);
    }

    public function test_el_testigo_cuenta_los_despliegues_que_sobrevive(): void
    {
        $this->assertSame('aviso', $this->fila('Persistencia', 'testigo creado')['nivel']);
        $this->assertSame('ok', $this->fila('Persistencia', 'sin despliegues')['nivel']);
        Storage::disk('local')->put('agente/testigo.json', json_encode(['desde' => '2026-11-30', 'version' => 'otra', 'despliegues' => 0]));
        $this->assertStringContainsString('1 despliegue', $this->fila('Persistencia')['detalle']);
        $this->assertStringContainsString('1 despliegue', $this->fila('Persistencia')['detalle'], 'sin otro despliegue no vuelve a contar');
    }

    public function test_detecta_rutas_y_compilado_y_el_comando_falla_si_algo_falta(): void
    {
        $this->assertSame('ok', $this->fila('Rutas')['nivel']);
        $this->app['router']->setRoutes(new \Illuminate\Routing\RouteCollection);
        $this->assertSame('falla', $this->fila('Rutas')['nivel']);
        $this->app->usePublicPath(storage_path('framework/testing/sin-publico'));
        $this->assertSame('falla', $this->fila('Compilado')['nivel']);
        $this->artisan('agente:verificar', ['--rapido' => true])->expectsOutputToContain('NO LISTO')->assertFailed();
    }

    public function test_la_pagina_de_estado_es_solo_para_administradores(): void
    {
        $ruta = $this->app['router']->getRoutes()->getByName('software.etabs.agente.estado-produccion');
        $this->assertNotNull($ruta);
        $this->assertContains('role_or_permission:root|gerencia', $ruta->gatherMiddleware());
        $this->assertContains('auth', $ruta->gatherMiddleware());
    }
}
