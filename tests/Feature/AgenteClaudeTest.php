<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\AgenteClaude;
use GuzzleHttp\Client;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Request;
use GuzzleHttp\Psr7\Response;
use Tests\Concerns\RefreshPaymentsDatabase;
use Tests\TestCase;

// Claude por el SDK oficial: el panel sigue hablando en formato chat/completions.
class AgenteClaudeTest extends TestCase
{
    use RefreshPaymentsDatabase;

    private const CLAVE = 'sk-ant-prueba-no-real';

    private array $enviados = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware();
        $this->actingAs(User::factory()->create());
        config(['services.agente_llm' => ['proveedor' => 'claude', 'key' => self::CLAVE, 'model' => 'auto', 'max_tokens' => 1500, 'timeout' => 30, 'por_minuto' => 50]]);
    }

    private function responde(mixed ...$respuestas): void
    {
        $this->enviados = [];
        $pila = HandlerStack::create(new MockHandler($respuestas));
        $pila->push(Middleware::history($this->enviados));
        $this->app->instance(AgenteClaude::class, new AgenteClaude(new Client(['handler' => $pila, 'http_errors' => false])));
    }

    private static function mensaje(array $contenido, string $fin = 'end_turn', array $uso = ['input_tokens' => 100, 'output_tokens' => 20]): Response
    {
        return new Response(200, ['Content-Type' => 'application/json'], json_encode(['id' => 'msg_1', 'type' => 'message', 'role' => 'assistant', 'model' => 'claude-opus-5-6', 'content' => $contenido, 'stop_reason' => $fin, 'stop_sequence' => null, 'usage' => $uso]));
    }

    private static function falla(int $estado, string $mensaje): Response
    {
        return new Response($estado, ['Content-Type' => 'application/json', 'x-should-retry' => 'false'], json_encode(['type' => 'error', 'error' => ['type' => 'invalid_request_error', 'message' => $mensaje]]));
    }

    private function cuerpo(int $i = 0): object
    {
        return json_decode((string) $this->enviados[$i]['request']->getBody());
    }

    private function pedir(array $mensajes, array $extra = [])
    {
        return $this->postJson(route('software.etabs.agente.llm'), ['messages' => $mensajes, 'temperature' => 0.2, 'tool_choice' => 'required',
            'tools' => [['type' => 'function', 'function' => ['name' => 'plano_estructuras', 'description' => 'Genera', 'parameters' => ['type' => 'object', 'properties' => new \stdClass]]]]] + $extra);
    }

    public function test_translates_the_request_and_the_answer(): void
    {
        $bloques = [['type' => 'thinking', 'thinking' => '', 'signature' => 'firma=='], ['type' => 'tool_use', 'id' => 'toolu_1', 'name' => 'plano_estructuras', 'input' => new \stdClass]];
        $this->responde(self::mensaje($bloques, 'tool_use', ['input_tokens' => 10, 'cache_read_input_tokens' => 900, 'cache_creation_input_tokens' => 90, 'output_tokens' => 20]));
        $r = $this->pedir([['role' => 'system', 'content' => 'Eres el Agente'], ['role' => 'user', 'content' => [['type' => 'text', 'text' => 'genera'], ['type' => 'image_url', 'image_url' => ['url' => 'data:image/png;base64,AAAA']]]], ['role' => 'system', 'content' => 'Estado']]);

        $r->assertOk()->assertJsonPath('choices.0.message.tool_calls.0.function.name', 'plano_estructuras')
            ->assertJsonPath('choices.0.message.tool_calls.0.function.arguments', '{}')
            ->assertJsonPath('usage.prompt_tokens', 1000)->assertJsonPath('usage.prompt_tokens_details.cached_tokens', 900);
        $this->assertStringContainsString('"input":{}', $r->getContent());
        $this->assertStringNotContainsString(self::CLAVE, $r->getContent());

        $pedido = $this->enviados[0]['request'];
        $this->assertSame('Bearer ' . self::CLAVE, $pedido->getHeaderLine('Authorization'));
        $this->assertStringContainsString('server-side-fallback-2026-07-01', $pedido->getHeaderLine('anthropic-beta'));
        $c = $this->cuerpo();
        $this->assertSame('claude-opus-5-6', $c->model);
        $this->assertSame('Eres el Agente', $c->system[0]->text);
        $this->assertSame('ephemeral', $c->system[0]->cache_control->type);
        $this->assertSame('low', $c->output_config->effort);
        $this->assertSame('default', $c->fallbacks);
        $this->assertSame('auto', $c->tool_choice->type);
        $this->assertObjectNotHasProperty('temperature', $c);
        $this->assertGreaterThanOrEqual(8000, $c->max_tokens);
        $this->assertStringContainsString('"properties":{}', (string) $pedido->getBody());
        $this->assertCount(1, $c->messages);
        $this->assertSame('image/png', $c->messages[0]->content[1]->source->media_type);
        $this->assertStringContainsString('Estado', $c->messages[0]->content[2]->text);
    }

    public function test_sends_back_the_reasoning_untouched_and_joins_the_tool_results(): void
    {
        $bloques = [['type' => 'thinking', 'thinking' => '', 'signature' => 'firma=='], ['type' => 'tool_use', 'id' => 'toolu_1', 'name' => 'plano_estructuras', 'input' => new \stdClass], ['type' => 'tool_use', 'id' => 'toolu_2', 'name' => 'plano_estructuras', 'input' => ['x' => 1]]];
        $historial = [['role' => 'user', 'content' => 'genera'],
            ['role' => 'assistant', 'content' => '', 'tool_calls' => [['id' => 'toolu_1', 'type' => 'function', 'function' => ['name' => 'plano_estructuras', 'arguments' => '{}']]], 'bloques_claude' => $bloques],
            ['role' => 'tool', 'tool_call_id' => 'toolu_1', 'content' => '{"ok":true}'], ['role' => 'tool', 'tool_call_id' => 'toolu_2', 'content' => '{"ok":true}']];
        $this->responde(self::mensaje([['type' => 'text', 'text' => 'Listo']]));
        $this->pedir($historial)->assertOk()->assertJsonPath('choices.0.message.content', 'Listo');
        $m = $this->cuerpo()->messages;
        $this->assertCount(3, $m);
        $this->assertSame(json_encode($bloques), json_encode($m[1]->content));
        $this->assertSame(['toolu_1', 'toolu_2'], array_map(fn ($b) => $b->tool_use_id, $m[2]->content));

        // La API dice que el historial cambió: una vez más sin los bloques de razonamiento.
        $this->responde(self::falla(400, 'messages.1.content.0: thinking block does not match the conversation'), self::mensaje([['type' => 'text', 'text' => 'Listo']]));
        $this->pedir($historial)->assertOk();
        $this->assertSame(['tool_use', 'tool_use'], array_map(fn ($b) => $b->type, $this->cuerpo(1)->messages[1]->content));
    }

    public function test_a_cut_or_refused_answer_never_runs_a_tool(): void
    {
        $cortada = fn () => self::mensaje([['type' => 'tool_use', 'id' => 'toolu_1', 'name' => 'plano_estructuras', 'input' => new \stdClass]], 'max_tokens');
        $this->responde($cortada(), $cortada());
        $r = $this->pedir([['role' => 'user', 'content' => 'genera']])->assertOk()->assertJsonMissingPath('choices.0.message.tool_calls');
        $this->assertStringContainsString('cortada', $r->json('choices.0.message.content'));
        $this->assertSame(200, $r->json('usage.prompt_tokens'));
        $this->assertSame(2 * $this->cuerpo(0)->max_tokens, $this->cuerpo(1)->max_tokens);

        $this->responde(self::mensaje([], 'refusal'));
        $this->assertStringContainsString('no aceptó', $this->pedir([['role' => 'user', 'content' => 'x']])->json('choices.0.message.content'));
    }

    public function test_errors_are_clear_and_never_show_the_key(): void
    {
        foreach ([[401, 'invalid x-api-key ' . self::CLAVE, 502], [400, 'Your credit balance is too low', 503], [429, 'rate limit', 429]] as [$estado, $mensaje, $espera]) {
            $this->responde(self::falla($estado, $mensaje), self::falla($estado, $mensaje));
            $r = $this->pedir([['role' => 'user', 'content' => 'x']])->assertStatus($espera);
            $this->assertStringNotContainsString(self::CLAVE, $r->getContent());
        }
        $corte = fn () => new ConnectException('tiempo agotado', new Request('POST', 'https://api.anthropic.com'));
        $this->responde($corte(), $corte());
        $this->pedir([['role' => 'user', 'content' => 'x']])->assertStatus(504);
    }

    public function test_models_left_from_another_provider_are_ignored(): void
    {
        config(['services.agente_llm.model' => 'gpt-4.1', 'services.agente_llm.modelos' => 'gpt-4.1-mini,claude-haiku-5-5']);
        $this->assertSame(['claude-haiku-5-5'], \App\Http\Controllers\AgenteLlmController::configuracion()['cadena']);
        config(['services.agente_llm.modelos' => 'gpt-4.1-mini']);
        $this->assertSame(['claude-opus-5-6'], \App\Http\Controllers\AgenteLlmController::configuracion()['cadena']);
    }
}
