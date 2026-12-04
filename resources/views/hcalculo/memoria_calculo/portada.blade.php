<x-calc-layout title="">
    {{-- Portada "Mis memorias" (MemoriaCalculoController::portada, resources/js/documentos/memoria_calculo/portada.js) --}}
    <script>
        window.RZ_MEMORIAS_PORTADA = @json(array_merge($portada, ['urlEditar' => route('calculadora.asistente.memoria-calculo.editar')]));
    </script>

    <div class="py-4" x-data="memoriasPortada">
        <div class="container mx-auto px-3 max-w-6xl">

            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
                <div>
                    <h1 class="text-3xl font-extrabold text-blue-600 dark:text-blue-400 tracking-tight">Memorias de cálculo</h1>
                    <p class="text-gray-500 dark:text-gray-400 mt-1">
                        Sus memorias guardadas en el servidor. Ábralas desde cualquier computadora; se guardan solas mientras escribe.
                    </p>
                </div>
                <div class="flex items-center gap-3">
                    <span class="text-sm text-gray-500 dark:text-gray-400" data-rz-contador
                        x-text="`${lista.length} de ${maximo} memorias`">{{ count($portada['lista']) }} de {{ $portada['maximo'] }} memorias</span>
                    <button type="button" @click="nueva()" data-rz-nueva
                        :class="puedeCrear ? 'bg-blue-600 hover:bg-blue-700 text-white shadow' : 'bg-gray-200 dark:bg-gray-700 text-gray-500 cursor-not-allowed'"
                        class="px-4 py-2.5 rounded-xl font-semibold text-sm">
                        + Nueva memoria
                    </button>
                </div>
            </div>

            <div x-show="aviso" x-cloak class="mb-4 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 text-sm"
                x-text="aviso"></div>
            <div x-show="error" x-cloak class="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-sm"
                x-text="error"></div>
            <p x-show="!puedeCrear" x-cloak class="mb-4 text-sm text-gray-600 dark:text-gray-300"
                x-text="`Llegó al máximo de ${maximo} memorias por usuario: elimine una para crear otra.`"></p>

            {{-- Borrador de una memoria nueva que no llegó al servidor (sin conexión o al llegar al límite) --}}
            <template x-if="borradorNueva">
                <div class="mb-4 p-4 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/60 dark:bg-amber-900/20 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div class="flex-1 min-w-0">
                        <p class="font-semibold text-gray-800 dark:text-gray-100 truncate" x-text="borradorNueva.nombre"></p>
                        <p class="text-xs text-gray-600 dark:text-gray-300"
                            x-text="`Solo en este navegador, sin subir al servidor · ${fecha(borradorNueva.savedAt)}`"></p>
                    </div>
                    <div class="flex gap-2">
                        <a :href="urlNueva" class="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold">Continuar</a>
                        <button type="button" @click="descartarBorradorNueva()"
                            class="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 text-sm">Descartar</button>
                    </div>
                </div>
            </template>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <template x-for="m in lista" :key="m.id">
                    <article class="flex flex-col p-5 rounded-2xl bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700 hover:border-blue-400 transition-colors"
                        data-rz-memoria :data-id="m.id">
                        <div class="flex items-start gap-2">
                            <a :href="urlAbrir(m.id)" class="flex-1 min-w-0" :title="m.nombre">
                                <h2 class="font-bold text-gray-900 dark:text-gray-100 truncate" x-text="m.nombre"></h2>
                            </a>
                            <span x-show="m.cadModelId" class="flex-shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300"
                                title="Ligada a un modelo del CAD">CAD</span>
                        </div>
                        <p class="text-xs text-gray-500 dark:text-gray-400 mt-1" x-text="`Editada ${fecha(m.actualizado)}`"></p>

                        <div class="mt-4">
                            <div class="flex items-center justify-between text-xs mb-1">
                                <span class="text-gray-600 dark:text-gray-300">Avance</span>
                                <span class="font-bold tabular-nums" data-rz-avance
                                    :class="(m.progreso || 0) >= 100 ? 'text-green-600 dark:text-green-400' : 'text-gray-800 dark:text-gray-100'"
                                    x-text="`${m.progreso || 0} %`"></span>
                            </div>
                            <div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden" role="progressbar"
                                aria-valuemin="0" aria-valuemax="100" :aria-valuenow="m.progreso || 0">
                                <div class="h-full rounded-full" :class="claseBarra(m.progreso || 0)" :style="`width: ${m.progreso || 0}%`"></div>
                            </div>
                        </div>

                        <p class="text-xs text-gray-500 dark:text-gray-400 mt-3" x-text="`${m.imagenes} imágenes · ${m.mb} MB`"></p>

                        <div class="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-2">
                            <a :href="urlAbrir(m.id)" data-rz-abrir
                                class="flex-1 text-center px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">Abrir</a>
                            <button type="button" @click="eliminar(m)" :disabled="eliminando === m.id" data-rz-eliminar
                                class="px-3 py-2 rounded-lg border border-red-200 dark:border-red-800 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 text-sm disabled:opacity-50"
                                x-text="eliminando === m.id ? 'Eliminando…' : 'Eliminar'"></button>
                        </div>
                    </article>
                </template>

                {{-- Tarjeta para crear --}}
                <button type="button" @click="nueva()" x-show="puedeCrear"
                    class="flex flex-col items-center justify-center min-h-[14rem] p-5 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:border-blue-400 hover:text-blue-600 transition-colors">
                    <span class="text-4xl leading-none">+</span>
                    <span class="mt-2 font-semibold" x-text="lista.length ? 'Nueva memoria' : 'Crear su primera memoria'"></span>
                    <span class="mt-1 text-xs">Se guarda en el servidor al empezar a escribir</span>
                </button>
            </div>
        </div>
    </div>

    @pushOnce('initscripts')
        @vite('resources/js/documentos/memoria_calculo/portada.js')
    @endPushOnce
</x-calc-layout>
