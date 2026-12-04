{{-- partials/sidebar-nav.blade.php - Sidebar de navegación --}}
<nav class="sticky top-6 flex flex-col gap-2" x-data="{ activeSection: 'section-info-general' }">

    {{-- Volver a la portada "Mis memorias" (MemoriaCalculoController::portada) --}}
    <button type="button" @click="volverAPortada()"
        class="px-4 py-2 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700 hover:border-blue-500 text-sm font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        <span>Mis memorias</span>
        <span class="ml-auto text-xs font-normal text-gray-500 dark:text-gray-400"
            x-text="`${(memorias.lista || []).length} de ${memorias.maximo}`"></span>
    </button>

    {{-- Avance (utils/progreso.js): 100 % cuando todo lo aplicable está lleno --}}
    <div class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-gray-200 dark:border-gray-700" data-rz-progreso>
        <div class="flex items-center justify-between text-sm">
            <span class="font-semibold text-gray-800 dark:text-gray-100">Avance de la memoria</span>
            <span class="font-bold tabular-nums" data-rz-progreso-porcentaje
                :class="progreso.porcentaje >= 100 ? 'text-green-600 dark:text-green-400' : 'text-blue-700 dark:text-blue-300'"
                x-text="`${progreso.porcentaje} %`"></span>
        </div>
        <div class="mt-2 h-2.5 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden" role="progressbar"
            aria-label="Avance de la memoria" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progreso.porcentaje">
            <div class="h-full rounded-full transition-all duration-500"
                :class="progreso.porcentaje >= 100 ? 'bg-green-500' : 'bg-blue-600'"
                :style="`width: ${progreso.porcentaje}%`"></div>
        </div>
        <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400" x-text="textoProgreso"></p>
        <button type="button" x-show="progreso.listo && progreso.faltan > 0" x-cloak @click="irAPendiente()"
            class="mt-2 w-full px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 text-xs font-semibold">
            Ir a lo que falta
        </button>
    </div>

    <a href="#section-info-general" @click="activeSection = 'section-info-general'"
        :class="activeSection === 'section-info-general' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-blue-100 dark:bg-blue-900/40 text-blue-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
        </span>
        <span>Información General</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-info-general')" x-text="textoSeccion('section-info-general')"
            @click.stop.prevent="irAPendiente('section-info-general')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-ubicacion" @click="activeSection = 'section-ubicacion'"
        :class="activeSection === 'section-ubicacion' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-green-100 dark:bg-green-900/40 text-green-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
        </span>
        <span>Ubicación</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-ubicacion')" x-text="textoSeccion('section-ubicacion')"
            @click.stop.prevent="irAPendiente('section-ubicacion')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-parametros" @click="activeSection = 'section-parametros'"
        :class="activeSection === 'section-parametros' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-purple-100 dark:bg-purple-900/40 text-purple-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
        </span>
        <span>Parámetros Sísmicos</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-parametros')" x-text="textoSeccion('section-parametros')"
            @click.stop.prevent="irAPendiente('section-parametros')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-tabla-resumen" @click="activeSection = 'section-tabla-resumen'"
        :class="activeSection === 'section-tabla-resumen' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
        </span>
        <span>Tabla Resumen (1.4)</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-tabla-resumen')" x-text="textoSeccion('section-tabla-resumen')"
            @click.stop.prevent="irAPendiente('section-tabla-resumen')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-material-diseno" @click="activeSection = 'section-material-diseno'"
        :class="activeSection === 'section-material-diseno' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-teal-100 dark:bg-teal-900/40 text-teal-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
        </span>
        <span>Material de Diseño</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-material-diseno')" x-text="textoSeccion('section-material-diseno')"
            @click.stop.prevent="irAPendiente('section-material-diseno')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-analisis-cargas" @click="activeSection = 'section-analisis-cargas'"
        :class="activeSection === 'section-analisis-cargas' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-amber-100 dark:bg-amber-900/40 text-amber-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
            </svg>
        </span>
        <span>Análisis de Cargas</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-analisis-cargas')" x-text="textoSeccion('section-analisis-cargas')"
            @click.stop.prevent="irAPendiente('section-analisis-cargas')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-analisis-sismico" @click="activeSection = 'section-analisis-sismico'"
        :class="activeSection === 'section-analisis-sismico' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-red-100 dark:bg-red-900/40 text-red-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
        </span>
        <span>Análisis Sísmico</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-analisis-sismico')" x-text="textoSeccion('section-analisis-sismico')"
            @click.stop.prevent="irAPendiente('section-analisis-sismico')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <a href="#section-diseno-elementos" @click="activeSection = 'section-diseno-elementos'"
        :class="activeSection === 'section-diseno-elementos' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
        </span>
        <span>Diseño de Elementos</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-diseno-elementos')" x-text="textoSeccion('section-diseno-elementos')"
            @click.stop.prevent="irAPendiente('section-diseno-elementos')" title="Ir a lo que falta en esta sección"></span>
    </a>
    <!-- DISEÑO DE ESTRUCTURA METÁLICA -->

    <!-- DISEÑO DE ESTRUCTURA METÁLICA -->
    <a href="#section-diseno-estructura" @click="activeSection = 'section-diseno-estructura'"
        :class="activeSection === 'section-diseno-estructura' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
        </span>
        <span>Diseño de Estructura Metálica</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-diseno-estructura')" x-text="textoSeccion('section-diseno-estructura')"
            @click.stop.prevent="irAPendiente('section-diseno-estructura')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <!-- CONCLUSIONES Y RECOMENDACIONES -->
    <a href="#section-conclusiones-recomendaciones" @click="activeSection = 'section-conclusiones-recomendaciones'"
        :class="activeSection === 'section-conclusiones-recomendaciones' ? 'section-active' : ''"
        class="px-4 py-3 rounded-xl bg-white dark:bg-gray-800 shadow-sm border border-transparent hover:border-blue-500 transition-all font-medium text-gray-700 dark:text-gray-300 flex items-center gap-3">
        <span class="icon-container p-1.5 bg-cyan-100 dark:bg-cyan-900/40 text-cyan-600 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24"
                stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
            </svg>
        </span>
        <span>Conclusiones y Recomendaciones</span>
        <span class="ml-auto pl-2 text-xs font-semibold tabular-nums whitespace-nowrap" x-cloak
            :class="claseSeccion('section-conclusiones-recomendaciones')" x-text="textoSeccion('section-conclusiones-recomendaciones')"
            @click.stop.prevent="irAPendiente('section-conclusiones-recomendaciones')" title="Ir a lo que falta en esta sección"></span>
    </a>

    <div class="mt-8 flex justify-center">
        <button @click="showValidationModal()" :disabled="isExporting"
            :style="isExporting ? 'background-color: #9CA3AF; color: white;' : 'background: linear-gradient(135deg, #3B82F6, #4F46E5); color: white;'"
            class="group px-8 py-4 rounded-2xl font-bold text-lg shadow-2xl transition-all duration-300 transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100">
            <div class="flex items-center gap-3">
                <template x-if="!isExporting">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24"
                        stroke="currentColor" stroke-width="2">
                        <path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                    </svg>
                </template>
                <template x-if="isExporting">
                    <svg class="animate-spin h-6 w-6" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                </template>
                <span x-text="isExporting ? 'Exportando...' : 'Exportar a Word'"></span>
            </div>
        </button>
    </div>

    {{-- Guardado (utils/autoguardado.js + utils/sincronizacion.js); la lista de memorias está en la portada --}}
    <div class="mt-4 px-3 py-3 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm space-y-2">
        <div class="flex items-center gap-2"
            :class="['error', 'limite', 'sesion'].includes(ui.nube?.estado) ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-200'">
            <span class="inline-block h-2 w-2 rounded-full flex-shrink-0"
                :class="{
                    'bg-green-500': ui.nube?.estado === 'ok',
                    'bg-amber-400 animate-pulse': ['pendiente', 'subiendo'].includes(ui.nube?.estado),
                    'bg-red-500': ['error', 'limite', 'sesion'].includes(ui.nube?.estado),
                    'bg-gray-400': !ui.nube || ['nueva', 'sin-conexion'].includes(ui.nube.estado)
                }"></span>
            <span class="font-medium" x-text="textoNube"></span>
        </div>
        <div class="flex items-center gap-2 text-xs"
            :class="ui.borrador?.estado === 'error' ? 'text-red-600' : 'text-gray-500 dark:text-gray-400'">
            <span class="inline-block h-1.5 w-1.5 rounded-full flex-shrink-0"
                :class="ui.borrador?.estado === 'guardado' ? 'bg-green-500' : (ui.borrador?.estado === 'error' ? 'bg-red-500' : 'bg-gray-400')"></span>
            <span x-text="textoBorrador"></span>
        </div>
        <p x-show="textoRestaurado" x-cloak class="text-xs text-blue-700 dark:text-blue-300" x-text="textoRestaurado"></p>
        <p x-show="memorias.aviso" x-cloak class="text-xs text-amber-700 dark:text-amber-300" x-text="memorias.aviso"></p>
        <button type="button" x-show="!memoriaActualId" x-cloak @click="descartarBorrador()"
            class="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-xs">
            Descartar esta memoria (empezar en blanco)
        </button>
    </div>

    {{-- Resumen Card --}}
    <div
        class="mt-8 p-6 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-xl shadow-blue-500/20">
        <h3 class="font-bold text-lg mb-2">Resumen</h3>
        <div class="space-y-3 text-sm opacity-90">
            <div class="flex justify-between">
                <span>Secciones:</span>
                <span class="font-bold" x-text="document.sections.length"></span>
            </div>
            <div class="flex justify-between">
                <span>Pisos:</span>
                <span class="font-bold" x-text="floors"></span>
            </div>
        </div>
    </div>
</nav>