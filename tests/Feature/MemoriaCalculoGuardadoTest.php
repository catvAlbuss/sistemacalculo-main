<?php

namespace Tests\Feature;

use App\Models\CadModel;
use App\Models\MemoriaCalculo;
use App\Models\MemoriaImagen;
use App\Models\User;
use Spatie\Permission\Models\Role;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// Memoria de Cálculo guardada en el servidor (MemoriaCalculoController):
// dueño, límite por usuario, guardado por partes, imágenes en lotes y borrado completo.
class MemoriaCalculoGuardadoTest extends TestCase
{
    use RefreshPaymentsDatabase;

    private const BASE = '/software/memorias-calculo';

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        config(['memorias.max_por_usuario' => 5, 'memorias.max_mb_imagenes' => 30, 'memorias.max_kb_imagen' => 4096]);
    }

    private function usuario(): User
    {
        Role::findOrCreate('root', 'web');
        $user = User::factory()->create();
        $user->assignRole('root');

        return $user;
    }

    private function png(string $relleno = 'x'): string
    {
        return 'data:image/png;base64,'.base64_encode(str_repeat($relleno, 30));
    }

    private function crear(User $user, string $proyecto = 'EDIFICIO A', array $extra = []): int
    {
        return $this->actingAs($user)->postJson(self::BASE, array_merge([
            'partes' => ['cover' => ['project' => $proyecto, 'normaE030' => '2026'], 'generalidades' => ['floors' => 4]],
        ], $extra))->assertCreated()->json('id');
    }

    public function test_crea_la_memoria_del_usuario_con_su_nombre_y_partes(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user, "  EDIFICIO   DE 5 PISOS\n CLIENTE X ");

        $m = MemoriaCalculo::findOrFail($id);
        $this->assertSame($user->id, $m->user_id);
        $this->assertSame('EDIFICIO DE 5 PISOS CLIENTE X', $m->project_name);
        $this->assertSame('2026', $m->cover_data['normaE030']);
        $this->assertSame(4, $m->generalidades['floors']);
        $this->assertNotNull($m->last_saved_at);
    }

    public function test_limite_de_cinco_memorias_por_usuario_incluido_el_cad(): void
    {
        $user = $this->usuario();
        for ($i = 1; $i <= 5; $i++) {
            $this->crear($user, "M$i");
        }
        $this->postJson(self::BASE, ['partes' => ['cover' => ['project' => 'M6']]])
            ->assertStatus(422)->assertJsonPath('code', 'limite_memorias');
        $this->assertSame(5, MemoriaCalculo::where('user_id', $user->id)->count());

        // El CAD tampoco crea una sexta
        $cad = CadModel::create(['user_id' => $user->id, 'name' => 'Modelo', 'data' => '{}', 'is_compressed' => false, 'node_count' => 0, 'version' => 1, 'last_saved_at' => now()]);
        $this->postJson('/software/memoria-calculo/resolve', ['cad_model_id' => $cad->id])
            ->assertStatus(422)->assertJsonPath('code', 'limite_memorias');

        // Otro usuario tiene su propio cupo
        $this->crear($this->usuario(), 'Ajena');

        // Al eliminar una, se libera el lugar
        $primera = MemoriaCalculo::where('user_id', $user->id)->orderBy('id')->value('id');
        $this->actingAs($user)->deleteJson(self::BASE."/$primera")->assertOk()->assertJsonCount(4, 'lista');
        $this->crear($user, 'M6');
    }

    public function test_desde_el_cad_reutiliza_la_memoria_del_proyecto_sin_duplicar(): void
    {
        $user = $this->usuario();
        $cad = CadModel::create(['user_id' => $user->id, 'name' => 'Modelo', 'data' => '{}', 'is_compressed' => false, 'node_count' => 0, 'version' => 1, 'last_saved_at' => now()]);
        $idCad = $this->actingAs($user)->postJson('/software/memoria-calculo/resolve', ['cad_model_id' => $cad->id])->assertOk()->json('id');

        $r = $this->postJson(self::BASE, ['partes' => ['cover' => ['project' => 'Desde formulario']], 'cad_model_id' => $cad->id])->assertOk();
        $this->assertSame($idCad, $r->json('id'));
        $this->assertSame(1, MemoriaCalculo::where('user_id', $user->id)->count());
    }

    public function test_actualiza_solo_las_partes_enviadas_y_conserva_lo_que_escribe_el_cad(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user);
        MemoriaCalculo::whereKey($id)->update(['diseno_elementos' => json_encode(['losa' => 2, 'losaAreaIds' => ['0' => ['7']]])]);

        $this->patchJson(self::BASE."/$id", ['partes' => ['disenoElementos' => ['losa' => 3, 'lista' => "A\nB\nC"]]])->assertOk();
        $m = MemoriaCalculo::findOrFail($id);
        $this->assertSame(3, $m->diseno_elementos['losa']);
        $this->assertSame(['0' => ['7']], $m->diseno_elementos['losaAreaIds']);
        $this->assertSame(4, $m->generalidades['floors']); // no enviada: intacta

        $this->patchJson(self::BASE."/$id", ['partes' => ['inventada' => ['x' => 1]]])->assertStatus(422);
        $this->patchJson(self::BASE."/$id", ['partes' => ['cover' => 'texto']])->assertStatus(422);
    }

    public function test_nadie_ve_ni_toca_la_memoria_de_otro(): void
    {
        $duena = $this->usuario();
        $id = $this->crear($duena);
        $otro = $this->usuario();

        $this->actingAs($otro);
        $this->patchJson(self::BASE."/$id", ['partes' => ['cover' => ['project' => 'robo']]])->assertNotFound();
        $this->getJson(self::BASE."/$id/imagenes")->assertNotFound();
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png()]]])->assertNotFound();
        $this->deleteJson(self::BASE."/$id")->assertNotFound();
        $this->getJson(self::BASE)->assertOk()->assertJsonCount(0, 'lista');
        $this->assertSame('EDIFICIO A', MemoriaCalculo::findOrFail($id)->project_name);

        // ?memoria=ID ajena: no la abre, vuelve a la portada con un aviso
        $this->get(route('calculadora.asistente.memoria-calculo.editar', ['memoria' => $id]))
            ->assertRedirect(route('calculadora.asistente.memoria-calculo'))->assertSessionHas('aviso_memoria');
        $this->get(route('calculadora.asistente.memoria-calculo'))->assertOk()
            ->assertViewHas('portada', fn ($d) => $d['lista'] === [] && $d['aviso'] !== null);
    }

    public function test_imagenes_en_lote_guardar_reemplazar_y_quitar(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user);
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [
            ['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png('a')],
            ['grupo' => 'losaImages', 'indice' => 1, 'sub' => 2, 'base64' => $this->png('b')],
            ['grupo' => 'floorImages', 'indice' => 3, 'base64' => $this->png('c')],
        ]])->assertOk();
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [
            ['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png('z')],
            ['grupo' => 'floorImages', 'indice' => 3, 'base64' => null],
        ]])->assertOk();

        $imgs = collect($this->getJson(self::BASE."/$id/imagenes")->assertOk()->json('imagenes'));
        $this->assertCount(2, $imgs);
        $this->assertSame($this->png('z'), $imgs->firstWhere('grupo', 'coverImage')['base64']);
        $losa = $imgs->firstWhere('grupo', 'losaImages');
        $this->assertSame([1, 2], [$losa['indice'], $losa['sub']]);
        $this->assertSame(2, MemoriaImagen::where('memoria_calculo_id', $id)->count());

        $lista = $this->getJson(self::BASE)->json('lista');
        $this->assertSame(2, $lista[0]['imagenes']);

        // Solo imágenes (nada de HTML ni scripts) y nombres de grupo limpios
        foreach (['data:text/html;base64,PHNjcmlwdD4=', 'data:image/png;base64,AAA"><script>'] as $malo) {
            $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'coverImage', 'indice' => 0, 'base64' => $malo]]])->assertStatus(422);
        }
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => '../x', 'indice' => 0, 'base64' => $this->png()]]])->assertStatus(422);
    }

    public function test_tope_de_peso_por_imagen_y_por_memoria(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user);
        config(['memorias.max_kb_imagen' => 1]);
        $grande = 'data:image/png;base64,'.base64_encode(str_repeat('g', 100 * 1024)); // el mínimo es 64 KB
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'coverImage', 'indice' => 0, 'base64' => $grande]]])
            ->assertStatus(422)->assertJsonValidationErrors('cambios.0.base64');

        config(['memorias.max_kb_imagen' => 4096, 'memorias.max_mb_imagenes' => 1]);
        $mb = 'data:image/png;base64,'.base64_encode(str_repeat('m', 600 * 1024));
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'materialImages', 'indice' => 0, 'base64' => $mb]]])->assertOk();
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'materialImages', 'indice' => 1, 'base64' => $mb]]])
            ->assertStatus(422)->assertJsonPath('code', 'limite_imagenes');
        // Reemplazar la misma casilla no suma dos veces
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'materialImages', 'indice' => 0, 'base64' => $mb]]])->assertOk();
        // Quitar siempre se puede
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'materialImages', 'indice' => 0, 'base64' => null]]])->assertOk();
    }

    public function test_eliminar_borra_la_memoria_y_todas_sus_imagenes(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user);
        $otra = $this->crear($user, 'OTRA');
        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [
            ['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png('a')],
            ['grupo' => 'losaImages', 'indice' => 0, 'sub' => 0, 'base64' => $this->png('b')],
        ]])->assertOk();
        $this->putJson(self::BASE."/$otra/imagenes", ['cambios' => [['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png('c')]]])->assertOk();

        $this->deleteJson(self::BASE."/$id")->assertOk()->assertJsonCount(1, 'lista');
        $this->assertNull(MemoriaCalculo::find($id));
        $this->assertSame(0, MemoriaImagen::where('memoria_calculo_id', $id)->count());
        $this->assertSame(1, MemoriaImagen::where('memoria_calculo_id', $otra)->count());
    }

    public function test_portada_lista_las_memorias_del_usuario_con_su_avance(): void
    {
        $user = $this->usuario();
        $vieja = $this->crear($user, 'VIEJA', ['progreso' => 40]);
        $nueva = $this->crear($user, 'RECIENTE');
        MemoriaCalculo::whereKey($vieja)->update(['updated_at' => now()->subDay()]);
        $this->crear($this->usuario(), 'AJENA');

        $this->actingAs($user)->get(route('calculadora.asistente.memoria-calculo'))->assertOk()
            ->assertViewIs('hcalculo.memoria_calculo.portada')
            ->assertViewHas('portada', fn ($d) => array_column($d['lista'], 'id') === [$nueva, $vieja]
                && $d['lista'][1]['progreso'] === 40 && $d['lista'][0]['progreso'] === 0 && $d['maximo'] === 5)
            ->assertSee('window.RZ_MEMORIAS_PORTADA', false)
            ->assertSee(json_encode(route('calculadora.asistente.memoria-calculo.editar')), false)
            ->assertDontSee('AJENA');
    }

    public function test_enlaces_viejos_con_la_memoria_en_la_direccion_pasan_al_formulario(): void
    {
        $user = $this->usuario();
        $this->actingAs($user);
        $portada = fn ($q = []) => route('calculadora.asistente.memoria-calculo', $q);
        $editar = fn ($q = []) => route('calculadora.asistente.memoria-calculo.editar', $q);

        // El CAD abre .../memoria-calculo?cad_model_id=N
        $this->get($portada(['cad_model_id' => 7]))->assertRedirect($editar(['cad_model_id' => 7]));
        $this->get($portada(['memoria' => 3]))->assertRedirect($editar(['memoria' => 3]));
        $this->get($portada(['nueva' => 1]))->assertRedirect($editar(['nueva' => 1]));
        // El formulario sin decir cuál: a la portada, a elegir
        $this->get($editar())->assertRedirect($portada());
    }

    public function test_el_formulario_abre_la_pedida_la_del_cad_o_una_nueva(): void
    {
        $user = $this->usuario();
        $vieja = $this->crear($user, 'VIEJA', ['progreso' => 55]);
        $ruta = fn ($q = []) => route('calculadora.asistente.memoria-calculo.editar', $q);

        $this->get($ruta(['memoria' => $vieja]))->assertOk()->assertViewHas('memoriaInicial', fn ($d) => $d['id'] === $vieja
            && $d['partes']['cover']['project'] === 'VIEJA' && $d['progreso'] === 55 && count($d['lista']) === 1 && $d['maximo'] === 5
            && $d['portada'] === route('calculadora.asistente.memoria-calculo'))
            ->assertSee('window.RZ_MEMORIA_CALCULO', false);
        $this->get($ruta(['nueva' => 1]))->assertOk()->assertViewHas('memoriaInicial', fn ($d) => $d['id'] === null && $d['progreso'] === null);

        $cad = CadModel::create(['user_id' => $user->id, 'name' => 'Modelo', 'data' => '{}', 'is_compressed' => false, 'node_count' => 0, 'version' => 1, 'last_saved_at' => now()]);
        $this->get($ruta(['cad_model_id' => $cad->id]))->assertViewHas('memoriaInicial', fn ($d) => $d['id'] === null && $d['cadModelId'] === $cad->id);
        MemoriaCalculo::whereKey($vieja)->update(['cad_model_id' => $cad->id]);
        $this->get($ruta(['cad_model_id' => $cad->id]))->assertViewHas('memoriaInicial', fn ($d) => $d['id'] === $vieja);
    }

    public function test_el_avance_se_guarda_con_cada_envio_y_solo_el_avance_no_cuenta_como_edicion(): void
    {
        $user = $this->usuario();
        $id = $this->crear($user, 'A', ['progreso' => 10]);
        $this->assertSame(10, MemoriaCalculo::findOrFail($id)->completion_percentage);

        $this->patchJson(self::BASE."/$id", ['partes' => ['cover' => ['project' => 'A']], 'progreso' => 35])->assertOk();
        $this->assertSame(35, MemoriaCalculo::findOrFail($id)->completion_percentage);

        $this->putJson(self::BASE."/$id/imagenes", ['cambios' => [['grupo' => 'coverImage', 'indice' => 0, 'base64' => $this->png()]], 'progreso' => 60])->assertOk();
        $this->assertSame(60, MemoriaCalculo::findOrFail($id)->completion_percentage);

        // Solo el avance (al abrir y medir): no cambia la fecha de edición
        MemoriaCalculo::whereKey($id)->update(['updated_at' => now()->subDays(3)]);
        $antes = MemoriaCalculo::findOrFail($id)->updated_at;
        $this->patchJson(self::BASE."/$id", ['partes' => [], 'progreso' => 100])->assertOk();
        $m = MemoriaCalculo::findOrFail($id);
        $this->assertSame(100, $m->completion_percentage);
        $this->assertTrue($antes->equalTo($m->updated_at));

        $this->patchJson(self::BASE."/$id", ['progreso' => 101])->assertStatus(422);
        $this->patchJson(self::BASE."/$id", ['progreso' => -1])->assertStatus(422);
    }
}
