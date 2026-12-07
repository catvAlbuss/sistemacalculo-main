<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Corrections are appended to private storage as pending review events. Only approved
 * corrections are returned to agent proposals; legacy events without a status remain approved.
 * File: storage/app/private/aprendizaje/eventos.jsonl (outside public and git).
 */
class AgenteAprendizajeController extends Controller
{
    private const ARCHIVO = 'aprendizaje/eventos.jsonl';

    // Decisiones que el agente propone (resources/js/ingenieria/aprendizaje/casos.js).
    private const CLAVES = [
        'cimentacion', 'cimientoCorrido', 'hz', 'df', 'losa', 'espesorLosa', 'losaDeTecho', 'techoDosAguas',
        'fcColumnas', 'fcColumnetas', 'estribos', 'columnasComoArquitectura', 'niveles',
        // Decisiones que pregunta la construcción guiada (consultas.js): losa maciza en baños y
        // malla completa vs. solo bastones en la cimentación. Sin ellas el POST daba 422 y no se aprendía.
        'losaMaciza', 'mallaCimentacion',
        // Diámetro y separación del acero de la cimentación pedidos en el chat ('5/8"', '1/2" @0.20').
        'aceroCimentacion', 'espesorMuro',
        // Materiales del proyecto que fija el ingeniero en el chat (resources/js/ingenieria/criterios/materiales.js):
        // f'c por elemento (kg/cm²), fy (kg/cm²) y recubrimientos por elemento (m). El rango de norma se valida
        // en el agente; aquí solo se exige que sean números.
        'fcVigas', 'fcLosa', 'fcCimentacion', 'fy',
        'recubrimientoCimentacion', 'recubrimientoColumnas', 'recubrimientoVigas', 'recubrimientoLosa', 'recubrimientoColumnetas',
        // Corrección de una fila del metrado en la vista previa (partida, fila y campo) y nombre que
        // el despacho le da a un tipo de elemento en la planilla (terminología).
        'metrado', 'termino',
        // Medida de un elemento puntual que el ingeniero cambió en el chat (cambiar_elemento): lo propuesto
        // por el agente y lo que puso él, con el contexto numérico del elemento. Datos para entrenar el dibujo.
        'elemento',
    ];

    // Claves cuyo valor es un número (f'c, fy, recubrimientos): un texto ahí no es una corrección válida.
    private const CLAVES_NUMERICAS = [
        'fcColumnas', 'fcColumnetas', 'fcVigas', 'fcLosa', 'fcCimentacion', 'fy',
        'recubrimientoCimentacion', 'recubrimientoColumnas', 'recubrimientoVigas', 'recubrimientoLosa', 'recubrimientoColumnetas',
    ];

    private const TIPOS_ELEMENTO = ['viga', 'columna', 'zapata', 'viga_cimentacion'];

    // Contexto numérico de un elemento corregido (luces, niveles, cargas): nada que identifique el proyecto.
    private const CONTEXTO_ELEMENTO = ['luz', 'luzLibre', 'niveles', 'cruces', 'tramos', 'areaTributaria', 'bPropuesto', 'hPropuesto', 'b', 'h', 'zona', 'cumple'];

    // Tipos de elemento con nombre en la planilla (resources/js/ingenieria/metrado/terminologia.js).
    private const TERMINOS = ['platea', 'zapata', 'cimientoEje', 'cimiento', 'sobrecimientoEje', 'sobrecimiento', 'columna', 'areaInterior'];

    // Campos de una fila del metrado que el especialista puede corregir.
    private const CAMPOS_METRADO = ['simil', 'largo', 'ancho', 'alto', 'veces', 'longitud', 'gancho', 'empalme', 'varillas', 'parcial'];

    // Rasgos numéricos o lógicos del plano: lo único del proyecto que se guarda.
    private const RASGOS = ['niveles', 'luzLosa', 'luzMax', 'largo', 'ancho', 'area', 'columnas', 'columnetas', 'placas', 'techoLiviano', 'cubierta', 'falsoCielo', 'deportivo', 'agua', 'banos'];

    public function guardar(Request $request): JsonResponse
    {
        $data = $request->validate([
            'tipo' => 'required|in:correccion,confirmacion',
            'clave' => 'required|in:'.implode(',', self::CLAVES),
            'valor' => 'present',
            'propuesto' => 'nullable',
            'motivo' => 'nullable|string|max:300',
            'rasgos' => 'present|array',
            'partida' => 'required_if:clave,metrado|nullable|string|max:24|regex:/^[0-9.]+$/',
            'fila' => 'required_if:clave,metrado|nullable|string|max:140',
            'campo' => 'required_if:clave,metrado|nullable|in:'.implode(',', self::CAMPOS_METRADO),
            'termino' => 'required_if:clave,termino|nullable|in:'.implode(',', self::TERMINOS),
            'tipoElemento' => 'required_if:clave,elemento|nullable|in:'.implode(',', self::TIPOS_ELEMENTO),
            'contexto' => 'nullable|array',
        ]);
        if ($data['clave'] === 'termino' && ! (is_string($data['valor']) && trim($data['valor']) !== '' && mb_strlen($data['valor']) <= 140)) {
            return response()->json(['ok' => false, 'error' => 'nombre no válido'], 422);
        }
        if (in_array($data['clave'], self::CLAVES_NUMERICAS, true) && ! (is_int($data['valor']) || is_float($data['valor']) || (is_string($data['valor']) && is_numeric($data['valor'])))) {
            return response()->json(['ok' => false, 'error' => 'valor no válido'], 422);
        }
        // Rango físico (el de la norma lo valida el agente con su artículo): que una llamada directa a la API
        // no deje un f'c de 1e9 esperando aprobación.
        if (in_array($data['clave'], self::CLAVES_NUMERICAS, true)) {
            $v = (float) $data['valor'];
            [$min, $max] = str_starts_with($data['clave'], 'fc') ? [140, 1000] : ($data['clave'] === 'fy' ? [2000, 7000] : [0.01, 0.15]);
            if ($v < $min || $v > $max) {
                return response()->json(['ok' => false, 'error' => 'valor fuera de rango'], 422);
            }
        }
        if ($data['clave'] === 'metrado' && ! is_numeric($data['valor'])) {
            return response()->json(['ok' => false, 'error' => 'valor no válido'], 422);
        }
        $largo = $data['clave'] === 'termino' ? 140 : 60;
        foreach (['valor', 'propuesto'] as $campo) {
            $v = $data[$campo] ?? null;
            if (! (is_null($v) || is_bool($v) || is_int($v) || is_float($v) || (is_string($v) && mb_strlen($v) <= $largo))) {
                return response()->json(['ok' => false, 'error' => "$campo no válido"], 422);
            }
        }
        $rasgos = [];
        foreach (self::RASGOS as $r) {
            $v = $data['rasgos'][$r] ?? null;
            if (is_bool($v) || is_int($v) || is_float($v)) {
                $rasgos[$r] = $v;
            }
        }
        $evento = [
            'evento_id' => (string) Str::uuid(),
            'fecha' => now()->toIso8601String(),
            'usuario' => $request->user()->id, // solo para auditar; no sale en el entrenamiento
            'estado' => 'pendiente',
            'tipo' => $data['tipo'],
            'clave' => $data['clave'],
            'valor' => $data['valor'],
            'propuesto' => $data['propuesto'] ?? null,
            'motivo' => $data['motivo'] ?? null,
            'rasgos' => $rasgos,
        ];
        if ($data['clave'] === 'metrado') {
            $evento += ['partida' => $data['partida'], 'fila' => $data['fila'], 'campo' => $data['campo']];
        }
        if ($data['clave'] === 'termino') {
            $evento['termino'] = $data['termino'];
        }
        if ($data['clave'] === 'elemento') {
            $contexto = [];
            foreach (self::CONTEXTO_ELEMENTO as $c) {
                $v = $data['contexto'][$c] ?? null;
                if (is_bool($v) || is_int($v) || is_float($v)) {
                    $contexto[$c] = $v;
                }
            }
            $evento += ['tipoElemento' => $data['tipoElemento'], 'contexto' => $contexto];
        }
        Storage::disk('local')->append(self::ARCHIVO, json_encode($evento, JSON_UNESCAPED_UNICODE));

        return response()->json(['ok' => true, 'evento_id' => $evento['evento_id'], 'estado' => 'pendiente']);
    }

    // Approved events only; the submitter identity is never shared with the agent.
    public function listar(): JsonResponse
    {
        if (! Storage::disk('local')->exists(self::ARCHIVO)) {
            return response()->json(['eventos' => []]);
        }
        $lineas = array_slice(preg_split('/\R/', trim(Storage::disk('local')->get(self::ARCHIVO))), -500);
        [$eventosBase, $estadoPorId] = $this->resolverEstados($lineas);
        $eventos = [];
        foreach ($eventosBase as $e) {
            $id = $e['evento_id'] ?? null;
            if ($id !== null) {
                $estado = $estadoPorId[$id] ?? ($e['estado'] ?? 'pendiente');
                if ($estado !== 'aprobado') {
                    continue;
                }
            }
            // Legacy rows without event status or id remain approved.
            unset($e['usuario']);
            $eventos[] = $e;
        }

        return response()->json(['eventos' => $eventos]);
    }

    public function pendientes(Request $request): JsonResponse
    {
        $this->autorizarRevision($request);
        if (! Storage::disk('local')->exists(self::ARCHIVO)) {
            return response()->json(['eventos' => []]);
        }
        $lineas = preg_split('/\R/', trim(Storage::disk('local')->get(self::ARCHIVO)));
        [$eventosBase, $estadoPorId] = $this->resolverEstados($lineas);
        $eventos = [];
        foreach ($eventosBase as $e) {
            $id = $e['evento_id'] ?? null;
            if ($id === null) {
                continue;
            }
            $estado = $estadoPorId[$id] ?? ($e['estado'] ?? 'pendiente');
            if ($estado === 'pendiente') {
                unset($e['usuario']);
                $eventos[] = $e;
            }
        }

        return response()->json(['eventos' => $eventos]);
    }

    public function aprobar(Request $request, string $id): JsonResponse
    {
        $this->autorizarRevision($request);

        return $this->resolver($request, $id, 'aprobado');
    }

    public function rechazar(Request $request, string $id): JsonResponse
    {
        $this->autorizarRevision($request);

        return $this->resolver($request, $id, 'rechazado');
    }

    private function autorizarRevision(Request $request): void
    {
        $u = $request->user();
        abort_unless(self::esRevisor($u), 403);
    }

    /** ¿Puede revisar el aprendizaje? Roles de config('agente.roles_revisores') o el permiso. */
    public static function esRevisor($u): bool
    {
        return (bool) ($u && ($u->hasAnyRole((array) config('agente.roles_revisores', ['root'])) || $u->can('agente.aprendizaje.aprobar')));
    }

    private function resolver(Request $request, string $id, string $estado): JsonResponse
    {
        if (! Storage::disk('local')->exists(self::ARCHIVO)) {
            abort(404);
        }
        $encontrado = false;
        foreach (preg_split('/\R/', trim(Storage::disk('local')->get(self::ARCHIVO))) as $linea) {
            $e = json_decode($linea, true);
            if (is_array($e) && ($e['evento_id'] ?? null) === $id && isset($e['clave'])) {
                $encontrado = true;
                break;
            }
        }
        abort_unless($encontrado, 404);
        Storage::disk('local')->append(self::ARCHIVO, json_encode([
            'evento_id' => $id,
            'estado' => $estado,
            'revisado_por' => $request->user()->id,
            'fecha' => now()->toIso8601String(),
        ], JSON_UNESCAPED_UNICODE));

        return response()->json(['ok' => true, 'estado' => $estado]);
    }

    private function resolverEstados(array $lineas): array
    {
        $eventosBase = [];
        $estadoPorId = [];
        foreach ($lineas as $linea) {
            $e = json_decode($linea, true);
            if (! is_array($e)) {
                continue;
            }
            if (isset($e['evento_id']) && isset($e['estado']) && ! isset($e['clave'])) {
                $estadoPorId[$e['evento_id']] = $e['estado'];
            } elseif (isset($e['evento_id']) || ! isset($e['estado'])) {
                $eventosBase[] = $e;
            }
        }

        return [$eventosBase, $estadoPorId];
    }
}
