<?php

namespace App\Http\Controllers;

use App\Models\CadModel;
use App\Models\MemoriaCalculo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

// Memoria de Cálculo guardada en el servidor, por usuario.
//
// El formulario (resources/js/documentos/memoria_calculo) guarda primero en
// el navegador (utils/autoguardado.js) y sube en segundo plano
// (utils/sincronizacion.js) solo lo que cambió: por partes de texto (portada
// y cada sección, una columna JSON cada una) y por imagen (una fila de
// memoria_imagenes por casilla). Las imágenes van a la base de datos y no a
// archivos: así entran en los respaldos (ProjectBackups, que solo copian la
// base) y se borran junto con la memoria en una sola transacción.
//
// Dueño: cada consulta filtra por user_id; una memoria ajena responde 404.
// Límite: config('memorias.max_por_usuario') al crear (aquí y en
// MemoriaSyncController::resolveCalculo, que la crea desde el CAD).
class MemoriaCalculoController extends Controller
{
    /** Parte del formulario → columna JSON de memoria_calculos. */
    public const PARTES = [
        'cover' => 'cover_data',
        'generalidades' => 'generalidades',
        'analisisCargas' => 'analisis_cargas',
        'analisisSismico' => 'analisis_sismico',
        'disenoElementos' => 'diseno_elementos',
        'estructuraMetalica' => 'estructura_metalica',
        'conclusiones' => 'conclusiones',
        'recomendaciones' => 'recomendaciones',
    ];

    /** Claves que escribe solo el CAD (replaceLosaAligerada) y el formulario no conoce: se conservan. */
    private const SOLO_SERVIDOR = ['disenoElementos' => ['losaAreaIds']];

    /** Texto de una parte, como máximo (las imágenes van aparte). */
    private const MAX_BYTES_PARTE = 2_000_000;

    public static function maximo(): int
    {
        return max(1, (int) config('memorias.max_por_usuario', 5));
    }

    private static function maxBytesImagenes(): int
    {
        return max(1, (int) config('memorias.max_mb_imagenes', 30)) * 1024 * 1024;
    }

    private static function maxCaracteresImagen(): int
    {
        return max(64, (int) config('memorias.max_kb_imagen', 4096)) * 1024;
    }

    /** Mensaje de límite (también lo usa el envío desde el CAD). */
    public static function mensajeLimite(): string
    {
        return 'Ya tienes '.self::maximo().' memorias de cálculo guardadas, el máximo por usuario. Elimina una desde "Mis memorias" para crear otra.';
    }

    public static function alcanzoLimite(int $userId): bool
    {
        return MemoriaCalculo::where('user_id', $userId)->count() >= self::maximo();
    }

    /** Memorias del usuario para el panel "Mis memorias". */
    public static function lista(int $userId): array
    {
        $pesos = DB::table('memoria_imagenes')
            ->join('memoria_calculos', 'memoria_calculos.id', '=', 'memoria_imagenes.memoria_calculo_id')
            ->where('memoria_calculos.user_id', $userId)
            ->groupBy('memoria_imagenes.memoria_calculo_id')
            ->select('memoria_imagenes.memoria_calculo_id as id', DB::raw('COUNT(*) as imagenes'), DB::raw('SUM(LENGTH(memoria_imagenes.image_base64)) as bytes'))
            ->get()->keyBy('id');

        return MemoriaCalculo::where('user_id', $userId)
            ->orderByDesc('updated_at')->orderByDesc('id')
            ->get(['id', 'project_name', 'cad_model_id', 'completion_percentage', 'updated_at'])
            ->map(fn (MemoriaCalculo $m) => [
                'id' => $m->id,
                'nombre' => $m->project_name ?: 'Sin nombre',
                'cadModelId' => $m->cad_model_id,
                'progreso' => (int) $m->completion_percentage,
                'actualizado' => $m->updated_at?->toIso8601String(),
                'imagenes' => (int) ($pesos[$m->id]->imagenes ?? 0),
                'mb' => round(((int) ($pesos[$m->id]->bytes ?? 0)) / 1048576, 1),
            ])->all();
    }

    /** Texto guardado de una memoria, con las claves del formulario. */
    public static function partes(MemoriaCalculo $memoria): array
    {
        $partes = [];
        foreach (self::PARTES as $parte => $columna) {
            $valor = $memoria->{$columna};
            if (is_array($valor) && $valor !== []) {
                $partes[$parte] = $valor;
            }
        }

        return $partes;
    }

    private function propia(Request $request, int $id): MemoriaCalculo
    {
        return MemoriaCalculo::where('user_id', $request->user()->id)->findOrFail($id);
    }

    /**
     * Portada "Mis memorias": las memorias del usuario con su avance, para
     * abrir, crear o eliminar. Los enlaces viejos que traían la memoria en la
     * dirección (?memoria=, ?cad_model_id=, ?nueva=1; el CAD usa
     * ?cad_model_id=) siguen funcionando: pasan al formulario.
     */
    public function portada(Request $request)
    {
        $consulta = array_filter($request->only(['memoria', 'cad_model_id', 'nueva']), fn ($v) => $v !== null && $v !== '');
        if ($consulta) {
            return redirect()->route('calculadora.asistente.memoria-calculo.editar', $consulta);
        }

        return view('hcalculo.memoria_calculo.portada', ['portada' => [
            'lista' => self::lista($request->user()->id),
            'maximo' => self::maximo(),
            'aviso' => session('aviso_memoria'),
        ]]);
    }

    /**
     * Formulario de una memoria. Decide qué memoria abrir y la entrega dentro
     * de la página (texto, no imágenes) para que el formulario arranque ya con
     * ella, sin esperar una petición:
     *   ?memoria=ID      esa memoria (si es del usuario; si no, vuelve a la portada)
     *   ?cad_model_id=N  la del proyecto CAD; si no hay, una nueva ligada a él
     *   ?nueva=1         una nueva en blanco (se crea en el servidor al escribir)
     *   sin parámetros   a la portada, a elegir
     */
    public function editar(Request $request)
    {
        $user = $request->user();
        $memoria = null;
        $cadModelId = null;

        if ($request->filled('memoria')) {
            $memoria = MemoriaCalculo::where('user_id', $user->id)->find((int) $request->query('memoria'));
            if (! $memoria) {
                return redirect()->route('calculadora.asistente.memoria-calculo')
                    ->with('aviso_memoria', 'La memoria que buscaba no existe o fue eliminada.');
            }
        } elseif ($request->filled('cad_model_id')) {
            $cadModelId = CadModel::where('user_id', $user->id)->whereKey((int) $request->query('cad_model_id'))->value('id');
            if ($cadModelId) {
                $memoria = MemoriaCalculo::where('user_id', $user->id)->where('cad_model_id', $cadModelId)->first();
            }
        } elseif (! $request->boolean('nueva')) {
            return redirect()->route('calculadora.asistente.memoria-calculo');
        }

        return view('hcalculo.admMemoriaCalculo', ['memoriaInicial' => [
            'id' => $memoria?->id,
            'cadModelId' => $memoria?->cad_model_id ?? $cadModelId,
            'nombre' => $memoria?->project_name,
            'progreso' => $memoria ? (int) $memoria->completion_percentage : null,
            'partes' => $memoria ? self::partes($memoria) : (object) [],
            'lista' => self::lista($user->id),
            'maximo' => self::maximo(),
            'portada' => route('calculadora.asistente.memoria-calculo'),
        ]]);
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json(['lista' => self::lista($request->user()->id), 'maximo' => self::maximo()]);
    }

    private function validarPartes(Request $request): array
    {
        // Sin partes es válido: solo cambió el avance (progreso).
        $reglas = ['partes' => ['sometimes', 'array'], 'progreso' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:100']];
        foreach (array_keys(self::PARTES) as $parte) {
            $reglas["partes.$parte"] = ['sometimes', 'array'];
        }
        $request->validate($reglas);
        // validated() omite las claves sin regla: se revisa lo recibido tal cual.
        $partes = (array) $request->input('partes', []);
        $desconocidas = array_diff(array_keys($partes), array_keys(self::PARTES));
        if ($desconocidas) {
            abort(422, 'Parte desconocida: '.implode(', ', $desconocidas));
        }
        foreach ($partes as $parte => $valor) {
            if (strlen(json_encode($valor)) > self::MAX_BYTES_PARTE) {
                abort(413, "La parte «{$parte}» es demasiado grande.");
            }
        }

        return $partes;
    }

    /** Avance del formulario (0–100), medido en el navegador (utils/progreso.js). */
    private function aplicarProgreso(MemoriaCalculo $memoria, Request $request): void
    {
        if ($request->filled('progreso')) {
            $memoria->completion_percentage = (int) $request->input('progreso');
        }
    }

    private function aplicarPartes(MemoriaCalculo $memoria, array $partes): void
    {
        foreach ($partes as $parte => $valor) {
            $columna = self::PARTES[$parte];
            foreach (self::SOLO_SERVIDOR[$parte] ?? [] as $clave) {
                $actual = $memoria->{$columna}[$clave] ?? null;
                if ($actual !== null && ! array_key_exists($clave, $valor)) {
                    $valor[$clave] = $actual;
                }
            }
            $memoria->{$columna} = $valor;
        }
        if (isset($partes['cover'])) {
            $nombre = trim((string) ($partes['cover']['project'] ?? ''));
            $memoria->project_name = $nombre === '' ? null : Str::limit(preg_replace('/\s+/', ' ', $nombre), 250, '…');
        }
        $memoria->last_saved_at = now();
    }

    /** Crea la memoria la primera vez que el formulario tiene algo que guardar. */
    public function store(Request $request): JsonResponse
    {
        $partes = $this->validarPartes($request);
        $data = $request->validate(['cad_model_id' => ['nullable', 'integer']]);
        $user = $request->user();

        $cadModelId = null;
        if (! empty($data['cad_model_id'])) {
            $cadModelId = CadModel::where('user_id', $user->id)->whereKey($data['cad_model_id'])->value('id');
            // Ya hay una memoria para ese proyecto: se actualiza esa (no se duplica).
            $existente = $cadModelId ? MemoriaCalculo::where('user_id', $user->id)->where('cad_model_id', $cadModelId)->first() : null;
            if ($existente) {
                $this->aplicarPartes($existente, $partes);
                $this->aplicarProgreso($existente, $request);
                $existente->save();

                return response()->json(['id' => $existente->id, 'existente' => true, 'lista' => self::lista($user->id)]);
            }
        }

        if (self::alcanzoLimite($user->id)) {
            return response()->json(['message' => self::mensajeLimite(), 'code' => 'limite_memorias', 'maximo' => self::maximo()], 422);
        }

        $memoria = new MemoriaCalculo(['user_id' => $user->id, 'cad_model_id' => $cadModelId, 'status' => 'borrador']);
        $this->aplicarPartes($memoria, $partes);
        $this->aplicarProgreso($memoria, $request);
        $memoria->save();

        return response()->json(['id' => $memoria->id, 'lista' => self::lista($user->id)], 201);
    }

    /** Guarda solo las partes que cambiaron. */
    public function update(Request $request, int $id): JsonResponse
    {
        $memoria = $this->propia($request, $id);
        $partes = $this->validarPartes($request);
        if ($partes) {
            $this->aplicarPartes($memoria, $partes);
        } else {
            // Solo cambió el avance: no cuenta como edición (no la sube en "Mis memorias").
            $memoria->timestamps = false;
        }
        $this->aplicarProgreso($memoria, $request);
        $memoria->save();

        return response()->json(['ok' => true, 'actualizado' => $memoria->updated_at?->toIso8601String()]);
    }

    /** Imágenes de la memoria (al abrirla). */
    public function imagenes(Request $request, int $id): JsonResponse
    {
        $memoria = $this->propia($request, $id);

        $imagenes = $memoria->images()->orderBy('group_key')->orderBy('index')->orderBy('sub_index')
            ->get(['group_key', 'index', 'sub_index', 'image_base64', 'metadata'])
            ->map(fn ($img) => [
                'grupo' => $img->group_key,
                'indice' => $img->index,
                'sub' => $img->sub_index,
                'base64' => $img->image_base64,
                'ancho' => $img->metadata['dimensions']['width'] ?? null,
                'alto' => $img->metadata['dimensions']['height'] ?? null,
            ])->all();

        return response()->json(['imagenes' => $imagenes]);
    }

    /**
     * Guarda, reemplaza o quita (base64 = null) varias imágenes en una sola
     * petición: el formulario las manda en lotes de pocos MB, para no gastar
     * el límite de escrituras por minuto (throttle:calculation) imagen por imagen.
     */
    public function guardarImagenes(Request $request, int $id): JsonResponse
    {
        $memoria = $this->propia($request, $id);
        $data = $request->validate([
            'cambios' => ['required', 'array', 'min:1', 'max:200'],
            'cambios.*.grupo' => ['required', 'string', 'max:60', 'regex:/\A[A-Za-z0-9_]+\z/'],
            'cambios.*.indice' => ['required', 'integer', 'min:0', 'max:999'],
            'cambios.*.sub' => ['nullable', 'integer', 'min:0', 'max:999'],
            'cambios.*.base64' => ['nullable', 'string', 'max:'.self::maxCaracteresImagen(),
                'regex:/\Adata:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}\z/'],
            'progreso' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:100'],
        ], [
            'cambios.*.base64.max' => 'Una imagen pesa más de '.round(self::maxCaracteresImagen() / 1024).' KB incluso comprimida.',
        ]);

        $clave = fn ($grupo, $indice, $sub) => $grupo.'|'.$indice.'|'.($sub ?? '');
        $actuales = $memoria->images()->selectRaw('group_key, `index`, sub_index, LENGTH(image_base64) as b')->get()
            ->mapWithKeys(fn ($r) => [$clave($r->group_key, $r->index, $r->sub_index) => (int) $r->b])->all();
        $total = $antes = array_sum($actuales);
        foreach ($data['cambios'] as $c) {
            $k = $clave($c['grupo'], $c['indice'], $c['sub'] ?? null);
            $total += strlen($c['base64'] ?? '') - ($actuales[$k] ?? 0);
            $actuales[$k] = strlen($c['base64'] ?? '');
        }
        // Quitar o achicar imágenes siempre se permite, aunque la memoria ya esté sobre el tope.
        if ($total > self::maxBytesImagenes() && $total > $antes) {
            return response()->json([
                'message' => 'La memoria superaría '.round(self::maxBytesImagenes() / 1048576).' MB de imágenes. Quite o reemplace imágenes que ya no use.',
                'code' => 'limite_imagenes',
            ], 422);
        }

        $this->aplicarProgreso($memoria, $request);

        DB::transaction(function () use ($memoria, $data) {
            foreach ($data['cambios'] as $c) {
                $sub = $c['sub'] ?? null;
                $casilla = $memoria->images()->where('group_key', $c['grupo'])->where('index', $c['indice']);
                $casilla = $sub === null ? $casilla->whereNull('sub_index') : $casilla->where('sub_index', $sub);
                if (empty($c['base64'])) {
                    $casilla->delete();
                    continue;
                }
                $dims = null;
                $binario = base64_decode(substr($c['base64'], strpos($c['base64'], ',') + 1), true);
                if ($binario !== false && ($info = @getimagesizefromstring($binario))) {
                    $dims = ['width' => $info[0], 'height' => $info[1]];
                }
                $memoria->saveImage($c['grupo'], $c['indice'], $c['base64'], $sub, null, ['dimensions' => $dims]);
            }
            $memoria->isDirty() ? $memoria->save() : $memoria->touch();
        });

        return response()->json(['ok' => true]);
    }

    /** Elimina la memoria con todas sus imágenes. */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $memoria = $this->propia($request, $id);
        DB::transaction(function () use ($memoria) {
            $memoria->images()->delete();
            $memoria->delete();
        });

        return response()->json(['ok' => true, 'lista' => self::lista($request->user()->id), 'maximo' => self::maximo()]);
    }
}
