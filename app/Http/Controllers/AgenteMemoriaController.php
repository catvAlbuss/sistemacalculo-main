<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;

/**
 * Memoria de cálculo del agente. Por ahora solo para root (la ruta lleva role:root); el resto ve la opción
 * con «disponible pronto». Autoriza cada emisión, le da folio y deja registro de quién la sacó.
 */
class AgenteMemoriaController extends Controller
{
    private const ARCHIVO = 'agente/memorias-calculo.json';

    public static function puedeVer(?User $usuario): bool
    {
        return (bool) $usuario?->hasRole('root');
    }

    public function emitir(Request $request): JsonResponse
    {
        abort_unless(self::puedeVer($request->user()), 403);
        $data = $request->validate([
            'firma' => ['required', 'string', 'regex:/^[0-9A-F]{16}$/'],
            'proyecto' => 'required|string|max:150',
            'no_cumple' => 'required|integer|min:0|max:10000',
            'pendientes' => 'required|integer|min:0|max:10000',
        ]);

        // Dos emisiones a la vez no pueden llevar el mismo folio.
        $folio = Cache::lock('agente-memoria-folio', 10)->block(5, function () use ($data, $request) {
            $disco = Storage::disk('local');
            $r = $disco->exists(self::ARCHIVO) ? json_decode((string) $disco->get(self::ARCHIVO), true) : null;
            $numero = (int) ($r['ultimo'] ?? 0) + 1;
            $folio = sprintf('MC-%s-%04d', now()->format('Y'), $numero);
            $lista = array_slice([...($r['memorias'] ?? []), $data + ['folio' => $folio, 'fecha' => now()->toIso8601String(), 'usuario' => $request->user()->id]], -1000);
            $disco->put(self::ARCHIVO, json_encode(['ultimo' => $numero, 'memorias' => $lista], JSON_UNESCAPED_UNICODE));

            return $folio;
        });

        return response()->json(['folio' => $folio]);
    }
}
