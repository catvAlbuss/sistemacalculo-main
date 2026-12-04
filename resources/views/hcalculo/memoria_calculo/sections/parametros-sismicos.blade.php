{{-- sections/parametros-sismicos.blade.php --}}
<section id="section-parametros" x-data="createGeneralidadesComponent()"
    class="scroll-mt-6 rounded-3xl bg-white p-8 shadow-xl dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
    <div class="flex items-center gap-3 mb-6">
        <div class="h-10 w-10 rounded-xl bg-red-100 dark:bg-red-900/40 flex items-center justify-center text-red-600">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
        </div>
        <div>
            <h2 class="text-2xl font-bold text-gray-900 dark:text-gray-100">Parámetros Sísmicos</h2>
            <p class="text-sm text-gray-500 dark:text-gray-400">Configuración estructural del proyecto</p>
        </div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <div class="col-span-2 md:col-span-3 lg:col-span-5 space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Norma E.030</label>
            <select x-model="cover.normaE030" class="w-full appearance-none bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 px-4 py-3 pr-10 rounded-xl shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 transition duration-200 outline-none">
                <option value="2026">E.030-2026 (proyecto nuevo, RM 183-2026-VIVIENDA)</option>
                <option value="2018">E.030-2018 (licencia o expediente aprobado antes de la RM 183-2026)</option>
            </select>
            <p class="text-xs text-gray-500 dark:text-gray-400" x-show="sismo.version === '2026'">
                Suelo y factor C según la E.030-2026, iguales a los del Espectro Sísmico del CAD. Ro, U e irregularidades se mantienen como en la 2018.
            </p>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Factor Suelo</label>
            <select x-model="cover.soilFactor"
                class="w-full appearance-none bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 px-4 py-3 pr-10 rounded-xl shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 transition duration-200 outline-none">
                <option value="S0">S0</option>
                <option value="S1">S1</option>
                <option value="S2">S2</option>
                <option value="S3">S3</option>
            </select>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Zona / Z / S</label>
            <div class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl outline-none" x-text="`Z${sismo.zona} · Z=${fmt(sismo.Z)} · S=${fmt(sismo.S)}`"></div>
            <p class="text-xs text-amber-600" x-show="!sismo.zonaEncontrada">Elija provincia y distrito: zona por defecto.</p>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Periodos Tp / TL</label>
            <div class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl outline-none" x-text="`Tp=${fmt(sismo.Tp)} s · TL=${fmt(sismo.TL)} s`"></div>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Categoría</label>
            <select x-model="cover.buildingCategory" @change="updateBuildingCategory()"
                class="w-full appearance-none bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 px-4 py-3 pr-10 rounded-xl shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 transition duration-200 outline-none">
                <option value="A1">A1</option>
                <option value="A2">A2</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
            </select>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Factor U</label>
            <input type="text" x-model="cover.importanceFactorU" readonly
                class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl outline-none cursor-not-allowed">
            <p class="text-xs text-amber-600" x-show="sismo.categoria === 'D'">Categoría D: U a criterio del proyectista (Nota 2); el espectro no se cuantifica.</p>
            <p class="text-xs text-amber-600" x-show="sismo.permitidos.aislamiento">A1 en zona 3 o 4: requiere aislamiento sísmico (E.031); este espectro convencional no aplica.</p>
        </div>

        <div class="col-span-2 md:col-span-2 lg:col-span-3 space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Sistema Estructural en X (Tabla N°7)</label>
            <select x-model="cover.sistemaX" @change="onSistemaChange('X')" class="w-full appearance-none bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 px-4 py-3 pr-10 rounded-xl shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 transition duration-200 outline-none">
                <template x-for="g in gruposSistemas" :key="g.grupo">
                    <optgroup :label="g.grupo">
                        <template x-for="s in g.sistemas" :key="s.id">
                            <option :value="s.id" x-text="`${s.nombre} (R₀=${s.r0})`" :selected="s.id === cover.sistemaX"></option>
                        </template>
                    </optgroup>
                </template>
            </select>
            <p class="text-xs text-red-600" x-show="!sismo.x.permitido"
                x-text="`Tabla N°6: para categoría ${sismo.categoria} en zona ${sismo.zona} este sistema no figura entre los permitidos. Verifique.`"></p>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">R₀ en X</label>
            <input type="number" step="0.5" min="1" x-model.number="cover.r0X" class="w-full bg-gray-50 dark:bg-gray-700/50 border-2 border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-200 p-3 rounded-xl focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-all outline-none">
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">R y Sa/g en X</label>
            <div class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl outline-none" x-text="`R=${fmt(sismo.x.R)} · Sa=${sismo.x.SaMax == null ? 'n.a.' : fmt(sismo.x.SaMax, 4) + ' g'}`"></div>
        </div>

        <div class="col-span-2 md:col-span-2 lg:col-span-3 space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Sistema Estructural en Y (Tabla N°7)</label>
            <select x-model="cover.sistemaY" @change="onSistemaChange('Y')" class="w-full appearance-none bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 px-4 py-3 pr-10 rounded-xl shadow-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 transition duration-200 outline-none">
                <template x-for="g in gruposSistemas" :key="g.grupo">
                    <optgroup :label="g.grupo">
                        <template x-for="s in g.sistemas" :key="s.id">
                            <option :value="s.id" x-text="`${s.nombre} (R₀=${s.r0})`" :selected="s.id === cover.sistemaY"></option>
                        </template>
                    </optgroup>
                </template>
            </select>
            <p class="text-xs text-red-600" x-show="!sismo.y.permitido"
                x-text="`Tabla N°6: para categoría ${sismo.categoria} en zona ${sismo.zona} este sistema no figura entre los permitidos. Verifique.`"></p>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">R₀ en Y</label>
            <input type="number" step="0.5" min="1" x-model.number="cover.r0Y" class="w-full bg-gray-50 dark:bg-gray-700/50 border-2 border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-200 p-3 rounded-xl focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-all outline-none">
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">R y Sa/g en Y</label>
            <div class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl outline-none" x-text="`R=${fmt(sismo.y.R)} · Sa=${sismo.y.SaMax == null ? 'n.a.' : fmt(sismo.y.SaMax, 4) + ' g'}`"></div>
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Ia (Tabla N°8)</label>
            <input type="number" step="0.05" min="0.4" max="1" x-model.number="cover.irregularidadAltura" class="w-full bg-gray-50 dark:bg-gray-700/50 border-2 border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-200 p-3 rounded-xl focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-all outline-none">
        </div>

        <div class="space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Ip (Tabla N°9)</label>
            <input type="number" step="0.05" min="0.4" max="1" x-model.number="cover.irregularidadPlanta" class="w-full bg-gray-50 dark:bg-gray-700/50 border-2 border-gray-200 dark:border-gray-600 text-gray-800 dark:text-gray-200 p-3 rounded-xl focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-all outline-none">
            <p class="text-xs text-red-600" x-show="sismo.avisoIrregularidad" x-text="sismo.avisoIrregularidad"></p>
        </div>

        <div class="col-span-2 md:col-span-3 lg:col-span-3 space-y-2">
            <label class="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Sistemas permitidos (Tabla N°6)</label>
            <div class="w-full bg-gray-100 dark:bg-gray-700/60 border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 p-3 rounded-xl text-sm"
                x-text="`Categoría ${sismo.categoria}, zona ${sismo.zona}: ${sismo.permitidos.texto}`"></div>
        </div>
    </div>
</section>