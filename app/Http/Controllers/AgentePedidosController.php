<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Pedidos de dibujo que el agente no supo hacer (la lámina quedó igual). Es la lista real de lo que
 * le falta: se revisa para darle la herramienta o el ejemplo que necesita. No entra al entrenamiento
 * por sí sola ni se comparte con el agente.
 * File: storage/app/private/aprendizaje/pedidos.jsonl (outside public and git).
 */
class AgentePedidosController extends Controller
{
    private const ARCHIVO = 'aprendizaje/pedidos.jsonl';

    public function guardar(Request $request): JsonResponse
    {
        $data = $request->validate([
            'texto' => 'required|string|max:500',
            'herramientas' => 'nullable|array|max:10',
            'herramientas.*' => 'string|max:40|regex:/^[a-z_]+$/',
            'errores' => 'nullable|array|max:3',
            'errores.*' => 'string|max:200',
        ]);
        $pedido = [
            'pedido_id' => (string) Str::uuid(),
            'fecha' => now()->toIso8601String(),
            'usuario' => $request->user()->id, // solo para auditar; no sale en la lista
            'texto' => trim($data['texto']),
            'herramientas' => array_values($data['herramientas'] ?? []),
            'errores' => array_values($data['errores'] ?? []),
        ];
        Storage::disk('local')->append(self::ARCHIVO, json_encode($pedido, JSON_UNESCAPED_UNICODE));

        return response()->json(['ok' => true, 'pedido_id' => $pedido['pedido_id']]);
    }

    // Los últimos pedidos, del más reciente al más antiguo, sin quién los hizo.
    public function listar(): JsonResponse
    {
        if (! Storage::disk('local')->exists(self::ARCHIVO)) {
            return response()->json(['pedidos' => [], 'total' => 0]);
        }
        $lineas = preg_split('/\R/', trim(Storage::disk('local')->get(self::ARCHIVO)));
        $pedidos = [];
        foreach (array_reverse(array_slice($lineas, -300)) as $linea) {
            $p = json_decode($linea, true);
            if (! is_array($p) || ! isset($p['texto'])) {
                continue;
            }
            unset($p['usuario']);
            $pedidos[] = $p;
        }

        return response()->json(['pedidos' => $pedidos, 'total' => count($lineas)]);
    }
}
