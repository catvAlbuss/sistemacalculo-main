<?php

namespace App\Support;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIStatusException;
use GuzzleHttp\Client as GuzzleClient;
use Psr\Http\Client\ClientInterface;

/**
 * Claude para el agente, con el SDK oficial de Anthropic. El panel habla en el formato de
 * chat/completions con todos los proveedores: aquí se traduce la ida y la vuelta.
 *
 * Reglas de la API que explican este código:
 *  - No acepta temperature ni obligar una herramienta: se manda tool_choice auto (el agente ya
 *    escribe la exigencia en la conversación).
 *  - El razonamiento cuenta en max_tokens; su profundidad es `effort`.
 *  - Los bloques de razonamiento vuelven tal como llegaron (`bloques_claude`) o no vuelven: si la API
 *    dice que el historial cambió, se quitan y se repite una vez.
 */
class AgenteClaude
{
    /** El razonamiento gasta de aquí: con los 1500 de otros proveedores la respuesta llegaría cortada. */
    private const MIN_TOKENS = 8000;

    private const BETA_RESPALDO = 'server-side-fallback-2026-07-01';

    private const BLOQUES = ['thinking', 'redacted_thinking', 'text', 'tool_use'];

    public function __construct(private readonly ?ClientInterface $transporte = null) {}

    /** `vendor` no viaja con Git: sin `composer install` en el servidor el SDK no está. */
    public static function disponible(): bool
    {
        return class_exists(Client::class);
    }

    /**
     * @param  array  $c  configuración efectiva (AgenteLlmController::configuracion)
     * @param  array  $mensajes  objetos tal como llegaron del panel
     * @param  array  $herramientas  ídem
     * @return array respuesta con la forma de chat/completions
     */
    public function responder(array $c, string $modelo, array $mensajes, array $herramientas = [], mixed $eleccion = null): array
    {
        $cliente = new Client(apiKey: (string) $c['key'], baseUrl: $c['url'], requestOptions: [
            'transporter' => $this->transporte ?? new GuzzleClient(['timeout' => $c['timeout'], 'connect_timeout' => 10]),
            'maxRetries' => 1,
        ]);
        [$sistema, $conversacion] = self::mensajes($mensajes);
        $pedido = [
            'model' => $modelo,
            'maxTokens' => max(self::MIN_TOKENS, (int) $c['max_tokens']),
            'messages' => $conversacion,
            // Lo ya enviado se cobra a precio de caché: las instrucciones y herramientas, y la conversación.
            'cacheControl' => ['type' => 'ephemeral'],
            // Si el modelo rechaza por política un pedido legítimo, la API lo pasa a otro modelo de Claude.
            'fallbacks' => 'default',
            'betas' => [self::BETA_RESPALDO],
        ];
        if ($sistema !== '') {
            $pedido['system'] = [['type' => 'text', 'text' => $sistema, 'cacheControl' => ['type' => 'ephemeral']]];
        }
        if ($herramientas) {
            $pedido['tools'] = self::herramientas($herramientas);
            $pedido['toolChoice'] = ['type' => $eleccion === 'none' ? 'none' : 'auto'];
        }
        // Los 4.5 no conocen `effort`.
        if (! preg_match('/-4-5\b/', $modelo)) {
            $pedido['outputConfig'] = ['effort' => in_array($c['razonamiento'], ['low', 'medium', 'high', 'xhigh', 'max'], true) ? $c['razonamiento'] : 'low'];
        }

        $r = $this->crear($cliente, $pedido);
        // Cortada a media herramienta: sus argumentos no sirven. Una vez más con el doble de espacio.
        if (in_array($r->stop_reason ?? '', ['max_tokens', 'model_context_window_exceeded'], true) && self::tiene($r, 'tool_use')) {
            $gastado = self::uso($r);
            $r = $this->crear($cliente, ['maxTokens' => $pedido['maxTokens'] * 2] + $pedido);

            return self::respuesta($r, $modelo, $gastado);
        }

        return self::respuesta($r, $modelo);
    }

    private function crear(Client $cliente, array $pedido): object
    {
        try {
            $cuerpo = (string) $cliente->beta->messages->raw->create($pedido)->getBody();
        } catch (APIStatusException $e) {
            $limpio = self::sinRazonamiento($pedido['messages']);
            if ($e->status !== 400 || $limpio === $pedido['messages'] || ! preg_match('/thinking|signature|prefix/i', (string) $e->getAPIMessage())) {
                throw $e;
            }
            $cuerpo = (string) $cliente->beta->messages->raw->create(['messages' => $limpio] + $pedido)->getBody();
        }

        // Objetos, no arreglos: un `{}` vacío debe seguir siendo `{}` cuando el panel lo devuelva.
        return json_decode($cuerpo) ?? (object) [];
    }

    /** @return array{0: string, 1: array} instrucciones del sistema y conversación */
    private static function mensajes(array $mensajes): array
    {
        $sistema = [];
        $salida = [];
        $agregar = function (string $rol, array $partes) use (&$salida) {
            if (! $partes) {
                return;
            }
            $ultimo = array_key_last($salida);
            if ($ultimo !== null && $salida[$ultimo]['role'] === $rol) {
                array_push($salida[$ultimo]['content'], ...$partes);
            } else {
                $salida[] = ['role' => $rol, 'content' => $partes];
            }
        };
        foreach ($mensajes as $m) {
            $rol = $m->role ?? 'user';
            if ($rol === 'system') {
                $texto = self::texto($m->content ?? '');
                if (! $salida) {
                    $sistema[] = $texto;
                } elseif (trim($texto) !== '') {
                    // Instrucción del programa a media conversación: en su sitio, para no invalidar la caché.
                    $agregar('user', [['type' => 'text', 'text' => "<instruccion_del_sistema>\n{$texto}\n</instruccion_del_sistema>"]]);
                }
            } elseif ($rol === 'tool') {
                $agregar('user', [['type' => 'tool_result', 'toolUseID' => self::id($m->tool_call_id ?? ''), 'content' => self::texto($m->content ?? '') ?: '(sin resultado)']]);
            } elseif ($rol === 'assistant') {
                $agregar('assistant', self::delAsistente($m));
            } else {
                $agregar('user', self::delUsuario($m->content ?? ''));
            }
        }

        return [implode("\n\n", array_filter($sistema)), $salida];
    }

    private static function delAsistente(object $m): array
    {
        $bloques = is_array($m->bloques_claude ?? null) ? $m->bloques_claude : [];
        $propios = array_filter($bloques, fn ($b) => is_object($b) && in_array($b->type ?? '', self::BLOQUES, true));
        if ($bloques && count($propios) === count($bloques)) {
            return array_values($bloques);
        }
        $texto = self::texto($m->content ?? '');
        $partes = trim($texto) !== '' ? [['type' => 'text', 'text' => $texto]] : [];
        foreach ($m->tool_calls ?? [] as $tc) {
            $args = json_decode((string) ($tc->function->arguments ?? '{}'));
            $partes[] = ['type' => 'tool_use', 'id' => self::id($tc->id ?? ''), 'name' => (string) ($tc->function->name ?? ''), 'input' => is_object($args) ? $args : (object) []];
        }

        return $partes;
    }

    private static function delUsuario(mixed $contenido): array
    {
        if (! is_array($contenido)) {
            return trim((string) $contenido) !== '' ? [['type' => 'text', 'text' => (string) $contenido]] : [];
        }
        $partes = [];
        foreach ($contenido as $p) {
            $url = (string) ($p->image_url->url ?? '');
            if (($p->type ?? '') === 'text' && trim((string) ($p->text ?? '')) !== '') {
                $partes[] = ['type' => 'text', 'text' => (string) $p->text];
            } elseif (preg_match('#^data:(image/(?:jpeg|png|gif|webp));base64,(.+)$#s', $url, $x)) {
                $partes[] = ['type' => 'image', 'source' => ['type' => 'base64', 'mediaType' => $x[1], 'data' => $x[2]]];
            }
        }

        return $partes;
    }

    private static function herramientas(array $herramientas): array
    {
        $salida = [];
        foreach ($herramientas as $t) {
            $f = $t->function ?? null;
            if (! $f) {
                continue;
            }
            $esquema = $f->parameters ?? null;
            $salida[] = ['name' => $f->name, 'description' => (string) ($f->description ?? ''), 'inputSchema' => is_object($esquema) && isset($esquema->type) ? $esquema : (object) ['type' => 'object', 'properties' => (object) []]];
        }

        return $salida;
    }

    private static function sinRazonamiento(array $mensajes): array
    {
        return array_values(array_filter(array_map(function (array $m) {
            $m['content'] = array_values(array_filter($m['content'], fn ($b) => ! in_array(is_object($b) ? ($b->type ?? '') : ($b['type'] ?? ''), ['thinking', 'redacted_thinking'], true)));

            return $m;
        }, $mensajes), fn (array $m) => $m['content'] !== []));
    }

    private static function respuesta(object $r, string $modelo, array $previo = [0, 0, 0]): array
    {
        $bloques = $r->content ?? [];
        $texto = '';
        $llamadas = [];
        foreach ($bloques as $b) {
            if (($b->type ?? '') === 'text') {
                $texto .= $b->text;
            } elseif (($b->type ?? '') === 'tool_use') {
                $llamadas[] = ['id' => $b->id, 'type' => 'function', 'function' => ['name' => $b->name, 'arguments' => json_encode($b->input ?? (object) [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]];
            }
        }
        $fin = $r->stop_reason ?? '';
        if ($fin !== 'tool_use') {
            $llamadas = []; // cortada o rechazada: una herramienta a medias no se ejecuta
        }
        if ($fin === 'refusal') {
            $texto = 'El motor de IA no aceptó este pedido. Escríbelo de otra forma o usa las acciones directas del panel.';
        } elseif (! $llamadas && trim($texto) === '') {
            $texto = 'La respuesta de la IA llegó cortada. Pide el cambio en partes más pequeñas.';
        }
        // Con otro modelo de respaldo hay bloques ajenos: ese turno se reenvía sin razonamiento.
        $reenviables = $llamadas && ! array_filter($bloques, fn ($b) => ! in_array($b->type ?? '', self::BLOQUES, true));
        [$entrada, $salida, $cache] = array_map(fn ($a, $b) => $a + $b, self::uso($r), $previo);

        return [
            'model' => $r->model ?? $modelo,
            'choices' => [['message' => ['role' => 'assistant', 'content' => $texto]
                + ($llamadas ? ['tool_calls' => $llamadas] : [])
                + ($reenviables ? ['bloques_claude' => $bloques] : [])]],
            'usage' => ['prompt_tokens' => $entrada, 'completion_tokens' => $salida, 'prompt_tokens_details' => ['cached_tokens' => $cache]],
        ];
    }

    /** @return array{0: int, 1: int, 2: int} entrada (con caché), salida, leído de caché */
    private static function uso(object $r): array
    {
        $u = $r->usage ?? (object) [];
        $cache = (int) ($u->cache_read_input_tokens ?? 0);

        return [(int) ($u->input_tokens ?? 0) + $cache + (int) ($u->cache_creation_input_tokens ?? 0), (int) ($u->output_tokens ?? 0), $cache];
    }

    private static function tiene(object $r, string $tipo): bool
    {
        return (bool) array_filter($r->content ?? [], fn ($b) => ($b->type ?? '') === $tipo);
    }

    private static function texto(mixed $contenido): string
    {
        return is_string($contenido) ? $contenido : (string) json_encode($contenido, JSON_UNESCAPED_UNICODE);
    }

    private static function id(string $id): string
    {
        return preg_replace('/[^a-zA-Z0-9_-]/', '_', $id) ?: 'llamada';
    }
}
