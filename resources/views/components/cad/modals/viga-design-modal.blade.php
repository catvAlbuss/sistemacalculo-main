{{-- resources/views/components/cad/modals/viga-design-modal.blade.php
     Resultados de "Diseñar Viga Seleccionada" (menú Diseñar → Diseño de
     Concreto Armado). Solo lectura salvo el acero real de Flexión.
     cadSystem.openRcBeamDesignDialog() dispara 'open-viga-design-modal' con
     { input, results, rebarState, rebarOptions } (ver
     resources/js/cad/mixins/analysis/rcBeamDesign.js). Elegir acero real
     dispara 'rc-beam-design-updated' con { results, rebarState } — este
     modal solo actualiza su copia local, no recalcula nada (todo el cálculo
     vive en el mixin, que reusa tal cual resources/js/vigas/calculators/*.js). --}}
<div x-data="vigaDesignModal()"
     x-show="open" x-cloak @keydown.esc.window="close()"
     style="position:fixed; inset:0; z-index:9999; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.5)">

    <div class="bg-gray-800 rounded-lg shadow-xl border border-gray-700" style="width:min(1400px, 96vw); max-height:92vh; display:flex; flex-direction:column">
        <div class="flex items-center justify-between px-4 py-2 border-b border-gray-700 bg-gray-900 rounded-t-lg">
            <h3 class="text-sm font-semibold text-white">Diseño de Viga de Concreto Armado (E.060)</h3>
            <button @click="close()" class="text-gray-400 hover:text-white text-lg leading-none">&times;</button>
        </div>

        <div class="p-4 text-sm text-gray-200 overflow-auto">
            <p class="text-[11px] text-amber-400 mb-3">
                Geometría y fuerzas (CM/CV/ENV) tomadas directamente del modelo y del último análisis de fuerzas de barra.
                Verifica el resultado con criterio de ingeniería antes de usarlo en producción.
            </p>

            {{-- ================= 0. DATOS DE ENTRADA (misma forma que vigas-general) =================
                 Se muestra ANTES de calcular — mismos campos que pide
                 resources/js/vigas (LUZ/BASE/ALTURA/CAPAS + CM/CV/ENV max/ENV
                 min × M3/V3/T por tramo/estación) para poder comparar/pegar
                 en esa calculadora sin tener que sacarlos de la consola. --}}
            <div class="mb-6 overflow-x-auto rounded-lg border border-gray-700 shadow-lg">
                <div class="bg-gray-900 px-4 py-2 text-white font-bold flex items-center justify-between">
                    <span>0.- Datos de entrada</span>
                    <span class="flex items-center gap-2">
                    <label class="text-[11px] font-normal text-gray-300">Sistema estructural (E.060)
                        <select x-model="sistema" class="ml-1 text-[11px] p-1 rounded border border-gray-600 bg-gray-700 text-white">
                            <option value="porticos">Pórticos o dual tipo II (21.5)</option>
                            <option value="muros">Muros estructurales o dual tipo I (21.4)</option>
                        </select>
                    </label>
                    <button @click="diseñar()" :disabled="loading || !input"
                            class="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded text-xs font-bold">
                        <span x-show="!loading">DISEÑAR</span>
                        <span x-show="loading">Calculando...</span>
                    </button>
                    </span>
                </div>
                <table class="min-w-full border-collapse text-xs">
                    <thead class="bg-gray-700 text-white">
                        <tr>
                            <th rowspan="2" class="px-3 py-2 text-left border border-gray-600">Descripción</th>
                            <template x-for="tramo in inputTramoRange()" :key="'ith'+tramo">
                                <th colspan="3" class="px-3 py-2 text-center border border-gray-600 bg-gray-600" x-text="'TRAMO ' + tramo"></th>
                            </template>
                        </tr>
                        <tr>
                            <template x-for="tramo in inputTramoRange()" :key="'its'+tramo">
                                <template x-for="sub in ['Inicio','Medio','Final']" :key="'its'+tramo+sub">
                                    <th class="px-2 py-1 text-center text-[10px] uppercase border border-gray-600" x-text="sub"></th>
                                </template>
                            </template>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-700 bg-gray-800">
                        <template x-for="row in ['luz','base','altura']" :key="'geo'+row">
                            <tr>
                                <td class="px-3 py-2 border-r border-gray-700 font-bold uppercase" x-text="row"></td>
                                <template x-for="tramo in inputTramoRange()" :key="'geov'+row+tramo">
                                    <td colspan="3" class="px-2 py-2 text-center border-r border-gray-700" x-text="inputSingleValue(row, tramo)"></td>
                                </template>
                            </tr>
                        </template>
                    </tbody>

                    {{-- Un <tbody> por mainGroup (negativo/positivo) — tiene que ser
                         hermano del <tbody> de arriba, no anidado dentro, para que el
                         HTML quede válido (un <template x-for> solo puede envolver UN
                         elemento raíz, por eso cada iteración produce su propio <tbody>
                         con las filas de CAPAS + CM/CV/ENV max/ENV min adentro). --}}
                    <template x-for="mainGroup in ['negativo','positivo']" :key="'mg'+mainGroup">
                        <tbody class="divide-y divide-gray-700 bg-gray-800">
                            <tr :class="mainGroup === 'positivo' ? 'bg-green-900/40' : 'bg-red-900/40'">
                                <td class="px-3 py-2 font-bold uppercase" x-text="mainGroup"
                                    :colspan="1 + inputTramoRange().length * 3"></td>
                            </tr>
                            <tr>
                                <td class="px-3 py-2 border-r border-gray-700 font-bold">CAPAS</td>
                                <template x-for="tramo in inputTramoRange()" :key="'cap'+mainGroup+tramo">
                                    <td colspan="3" class="px-2 py-2 text-center border-r border-gray-700" x-text="inputCapas(mainGroup, tramo)"></td>
                                </template>
                            </tr>
                            <template x-for="g in inputForceGroups(mainGroup)" :key="mainGroup+g.grupo">
                                <template x-for="concepto in g.conceptos" :key="mainGroup+g.grupo+concepto">
                                    <tr class="bg-sky-950/40">
                                        <td class="px-3 py-2 border-r border-gray-700" x-text="g.grupo + ' — ' + (concepto === 'V3' ? 'V2' : concepto)"></td>
                                        <template x-for="tramo in inputTramoRange()" :key="mainGroup+g.grupo+concepto+tramo">
                                            <template x-for="station in ['a','b','c']" :key="mainGroup+g.grupo+concepto+tramo+station">
                                                <td class="px-2 py-2 text-center border-r border-gray-700"
                                                    x-text="inputForceValue(mainGroup, g.grupo, concepto, tramo, station)"></td>
                                            </template>
                                        </template>
                                    </tr>
                                </template>
                            </template>
                        </tbody>
                    </template>
                </table>
            </div>

            {{-- ================= 1. REQUISITOS DE DISEÑO ================= --}}
            <template x-if="results.requirements">
                <div x-html="renderGenericTable(results.requirements)"></div>
            </template>

            {{-- ================= 2. FLEXIÓN (interactivo) ================= --}}
            <template x-if="results.flexion?.sistemaNombre">
                <div class="mb-3 text-[11px] text-gray-300">
                    <p>Sistema estructural: <strong x-text="results.flexion.sistemaNombre"></strong>. Apoyos: momento en la cara con la menor dimensión de la columna (E.060 8.7.4).</p>
                    <template x-for="aviso in (results.flexion.avisos || [])" :key="aviso">
                        <p class="text-amber-400" x-text="'Aviso: ' + aviso"></p>
                    </template>
                </div>
            </template>
            <template x-for="sectionType in ['negativo', 'positivo']" :key="sectionType">
                <div class="mb-8 overflow-x-auto rounded-lg border border-gray-700 shadow-lg" x-show="results.flexion?.[sectionType]">
                    <div class="bg-gray-900 px-4 py-2 text-white font-bold" x-text="results.flexion?.[sectionType]?.title"></div>

                    <table class="min-w-full border-collapse text-xs">
                        <thead class="bg-gray-700 text-white">
                            <tr>
                                <th rowspan="2" class="px-3 py-2 text-left border border-gray-600">Descripción</th>
                                <th rowspan="2" class="px-3 py-2 text-center border border-gray-600">Símb.</th>
                                <template x-for="(group, gi) in (results.flexion?.columnGroups || [])" :key="gi">
                                    <th :colspan="group.columns.length" class="px-3 py-2 text-center border border-gray-600 bg-gray-600" x-text="group.title"></th>
                                </template>
                            </tr>
                            <tr>
                                <template x-for="(group, gi) in (results.flexion?.columnGroups || [])" :key="'sub'+gi">
                                    <template x-for="(col, ci) in group.columns" :key="gi+'-'+ci">
                                        <th class="px-2 py-1 text-center text-[10px] uppercase border border-gray-600" x-text="col"></th>
                                    </template>
                                </template>
                            </tr>
                        </thead>

                        <tbody class="divide-y divide-gray-700 bg-gray-800">
                            <template x-for="row in flexionRows(sectionType)" :key="row.key">
                                <tr>
                                    <td class="px-3 py-2 border-r border-gray-700" x-text="row.name"></td>
                                    <td class="px-3 py-2 text-center border-r border-gray-700" x-text="row.symbol"></td>
                                    <template x-for="(v, vi) in row.values" :key="row.key+'-'+vi">
                                        <td class="px-2 py-2 text-center border-r border-gray-700" :class="row.clase || ''" x-text="v"></td>
                                    </template>
                                </tr>
                            </template>

                            {{-- Acero real (interactivo) --}}
                            <tr class="bg-slate-900/50">
                                <td class="px-3 py-2 border-r border-gray-700">Acero Real</td>
                                <td class="px-3 py-2 text-center border-r border-gray-700"></td>
                                <template x-for="idx in cellCount()" :key="'sel'+sectionType+idx">
                                    <td class="px-1 py-1 border-r border-gray-700">
                                        <select class="w-full text-[11px] p-1 rounded border border-gray-600 bg-gray-700 text-white"
                                            :value="rebarState[sectionType]?.asReal?.[idx-1] ?? 0"
                                            @change="onRebarChange(sectionType, idx-1, $event.target.value, $event.target)">
                                            <template x-for="opt in allRebarOptions()" :key="opt.value">
                                                <option :value="opt.value" x-text="opt.text"></option>
                                            </template>
                                        </select>
                                    </td>
                                </template>
                            </tr>

                            <tr class="bg-gray-900/60">
                                <td class="px-3 py-2 font-bold border-r border-gray-700">Acero Real</td>
                                <td class="px-3 py-2 text-center border-r border-gray-700">As</td>
                                <template x-for="idx in cellCount()" :key="'asr'+sectionType+idx">
                                    <td class="px-2 py-2 text-center border-r border-gray-700" x-text="fmt(rebarState[sectionType]?.asReal?.[idx-1]) + ' cm²'"></td>
                                </template>
                            </tr>
                            <tr class="bg-gray-900/60">
                                <td class="px-3 py-2 font-bold border-r border-gray-700">Momento resistente</td>
                                <td class="px-3 py-2 text-center border-r border-gray-700">ФMn</td>
                                <template x-for="idx in cellCount()" :key="'phi'+sectionType+idx">
                                    <td class="px-2 py-2 text-center border-r border-gray-700" x-text="fmt(rebarState[sectionType]?.phiMn?.[idx-1]) + ' tonf-m'"></td>
                                </template>
                            </tr>
                            <tr class="bg-gray-900/60">
                                <td class="px-3 py-2 font-bold border-r border-gray-700">Verificación</td>
                                <td class="px-3 py-2 text-center border-r border-gray-700">Verif.</td>
                                <template x-for="idx in cellCount()" :key="'ver'+sectionType+idx">
                                    <td class="px-2 py-2 text-center font-bold border-r border-gray-700"
                                        :class="verifClass(sectionType, idx-1)"
                                        x-text="verifText(sectionType, idx-1)"></td>
                                </template>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </template>

            {{-- ================= 3-5. CORTANTE / CAPACIDAD / DEFLEXIÓN ================= --}}
            <template x-if="results.shear">
                <div x-html="renderGenericTable(results.shear)"></div>
            </template>
            <template x-if="results.capacidad">
                <div x-html="renderGenericTable(results.capacidad)"></div>
            </template>
            <template x-if="results.deflection">
                <div x-html="renderGenericTable(results.deflection)"></div>
            </template>
        </div>

        <div class="flex justify-center gap-2 px-4 py-3 border-t border-gray-700">
            {{-- Las tablas del diálogo, tal como están en pantalla, a un .xlsx (una hoja por tabla). --}}
            <button @click="exportar()" :disabled="exportando || !tieneResultados()"
                    class="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded text-sm"
                    title="Descarga los datos de entrada y los resultados del diseño en Excel">
                <span x-text="exportando ? 'Exportando…' : 'Exportar a Excel'"></span>
            </button>
            <button @click="close()" class="px-4 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm">Cerrar</button>
        </div>
    </div>

    {{-- Combinación personalizada de acero (como en el programa de diseño de vigas):
         cantidad de barras por diámetro → área acumulada → se aplica a la celda elegida. --}}
    <div x-show="custom.open" x-cloak @keydown.esc.stop="custom.open = false"
         style="position:fixed; inset:0; z-index:10000; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.55)">
        <div class="bg-gray-800 rounded-lg shadow-xl border border-gray-600 w-[360px] text-sm text-gray-200" role="dialog" aria-modal="true" aria-labelledby="rc-custom-rebar-title">
            <div class="flex items-center justify-between px-4 py-2 border-b border-gray-700 bg-gray-900 rounded-t-lg">
                <h4 id="rc-custom-rebar-title" class="text-sm font-semibold text-white">Combinación personalizada de acero</h4>
                <button @click="custom.open = false" class="text-gray-400 hover:text-white text-lg leading-none" aria-label="Cerrar">&times;</button>
            </div>
            <div class="p-4">
                <p class="text-[11px] text-gray-400 mb-2" x-text="customTarget()"></p>
                <table class="w-full text-xs">
                    <thead><tr class="text-gray-400"><th class="text-left py-1">Diámetro</th><th class="text-left py-1">Área cm²</th><th class="text-left py-1">Cantidad</th></tr></thead>
                    <tbody>
                        <template x-for="(bar, i) in barSizes" :key="bar[0]">
                            <tr>
                                <td class="py-0.5" x-text="bar[0]"></td>
                                <td class="py-0.5" x-text="Number(bar[1]).toFixed(3)"></td>
                                <td class="py-0.5">
                                    <input type="number" min="0" step="1" x-model.number="custom.counts[i]"
                                        :aria-label="'Cantidad de barras ' + bar[0]"
                                        class="w-20 p-1 rounded border border-gray-600 bg-gray-700 text-white">
                                </td>
                            </tr>
                        </template>
                    </tbody>
                </table>
                <div class="font-bold py-2" aria-live="polite">
                    Área acumulada: <span x-text="customArea().toFixed(2)"></span> cm²
                    <span class="font-normal text-gray-400" x-show="customLabel()" x-text="'(' + customLabel() + ')'"></span>
                </div>
                <p class="text-[11px] text-red-400" x-show="custom.error" x-text="custom.error"></p>
                <div class="flex justify-end gap-2 pt-2">
                    <button @click="custom.open = false" class="px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded text-xs">Cancelar</button>
                    <button @click="applyCustomRebar()" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs">Aplicar</button>
                </div>
            </div>
        </div>
    </div>
</div>

<script>
    function vigaDesignModal() {
        return {
            open: false,
            loading: false,
            sistema: 'porticos',
            input: null,
            results: {},
            rebarState: { negativo: { asReal: [], phiMn: [] }, positivo: { asReal: [], phiMn: [] } },
            rebarOptions: [],
            barSizes: [],
            // Combinaciones de acero que armó el usuario (se suman a la lista del selector).
            customOptions: [],
            custom: {open: false, sectionType: null, flatIdx: null, counts: [], error: ''},
            groupsConfig: {},

            init() {
                window.addEventListener('open-viga-design-modal', (e) => {
                    this.input = e.detail?.input || null;
                    this.results = e.detail?.results || {};
                    this.rebarState = e.detail?.rebarState || this.rebarState;
                    this.rebarOptions = e.detail?.rebarOptions || [];
                    this.barSizes = e.detail?.barSizes || [];
                    this.groupsConfig = e.detail?.groupsConfig || {};
                    this.loading = false;
                    this.open = true;
                });

                window.addEventListener('rc-beam-design-updated', (e) => {
                    if (!this.open) return;
                    this.results = e.detail?.results || this.results;
                    this.rebarState = e.detail?.rebarState || this.rebarState;
                    this.loading = false;
                });
            },

            close() {
                this.open = false;
            },

            exportando: false,
            tieneResultados() {
                return Boolean(this.results?.flexion || this.results?.shear || this.results?.requirements);
            },
            async exportar() {
                this.exportando = true;
                try { await window.cadSystem?.rcBeamDesignExportar?.(this.$root); } finally { this.exportando = false; }
            },

            diseñar() {
                this.loading = true;
                window.cadSystem?.rcBeamDesignRun?.({ sistema: this.sistema });
            },

            fmt(value) {
                const n = Number(value);
                return Number.isFinite(n) ? n.toFixed(2) : (value ?? '-');
            },

            // ---- Tabla "0.- Datos de entrada" (misma forma que vigas-general) ----

            inputTramoRange() {
                const n = Number(this.input?.parametros?.numTramos || 0);
                return Array.from({ length: n }, (_, i) => i + 1);
            },

            inputSingleValue(kind, tramo) {
                const v = this.input?.datos?.[kind]?.[`tramo${tramo}`];
                return (v === undefined || v === null || v === '') ? '-' : this.fmt(v);
            },

            inputCapas(mainGroup, tramo) {
                const v = this.input?.datos?.capas?.[mainGroup]?.[`tramo${tramo}`];
                return (v === undefined || v === null || v === '') ? '-' : v;
            },

            inputForceGroups(mainGroup) {
                return this.groupsConfig?.[mainGroup] || [];
            },

            inputForceValue(mainGroup, grupo, concepto, tramo, station) {
                const v = this.input?.datos?.fuerzas?.[mainGroup]?.[grupo]?.[concepto]?.[`tramo${tramo}`]?.[station];
                return this.fmt(v);
            },

            cellCount() {
                const n = Number(this.input?.parametros?.numTramos || 0) * 3;
                return Array.from({ length: n }, (_, i) => i + 1);
            },

            // Filas de flexión ya formateadas: momento del análisis → cara → mínimos sísmicos → diseño.
            flexionRows(sectionType) {
                const data = this.results.flexion?.[sectionType]?.data;
                if (!data) return [];
                const num = (key) => (data[key] || []).map((v) => this.fmt(v));
                const txt = (key) => (data[key] || []).map((v) => v || '—');
                const hay = (key) => (data[key] || []).some((v) => (typeof v === 'string' ? v : Number(v) > 0));
                const signo = sectionType === 'negativo' ? '−' : '+';
                const rows = [
                    ['Mu_eje', 'Momento último en el eje (M' + signo + ', tonf-m)', 'Mu eje', num('Mu_eje')],
                    ['origen', 'Tomado de', '', txt('origen')],
                ];
                if (hay('apoyo')) {
                    rows.push(['apoyo', 'Ancho del apoyo (cm)', 'c', num('apoyo')]);
                    rows.push(['Mu_cara', 'Momento en la cara del apoyo (E.060 8.7.4, tonf-m)', 'Mu cara', num('Mu_cara')]);
                }
                if (hay('motivo')) rows.push(['motivo', 'Mínimo sísmico aplicado', '', txt('motivo'), 'text-amber-400']);
                rows.push(
                    ['Mu_final', 'Momento de diseño (tonf-m)', 'Mu', num('Mu_final')],
                    ['d', 'Peralte efectivo (cm)', 'd', num('d')],
                    ['a', 'Altura del bloque comprimido (cm)', 'a', num('a')],
                    ['As', 'Refuerzo calculado (cm²)', 'As', num('As')],
                    ['As_min', 'Refuerzo mínimo (' + ((data.As_min_gobierna || [])[0] || 'E.060 10.5') + ', cm²)', 'As mín', num('As_min')],
                    ['As_bal', 'Acero balanceado (cm²)', 'Asb', num('As_bal')],
                    ['As_max', 'Refuerzo máximo (' + ((data.As_max_gobierna || [])[0] || 'E.060 10.3.4') + ', cm²)', 'As máx', num('As_max')],
                    ['As_usar', 'Acero a usar (cm²)', 'As usar', num('As_usar')],
                );
                if (hay('estado')) rows.push(['estado', 'Estado', '', txt('estado'), 'text-red-400 font-bold']);
                return rows.map(([key, name, symbol, values, clase]) => ({ key: sectionType + key, name, symbol, values, clase }));
            },

            onRebarChange(sectionType, flatIdx, value, el) {
                if (value === 'custom') {
                    // El selector vuelve a mostrar el acero que tenía hasta que se aplique la combinación.
                    if (el) el.value = String(this.rebarState[sectionType]?.asReal?.[flatIdx] ?? 0);
                    this.openCustomRebar(sectionType, flatIdx);
                    return;
                }
                this.setRebar(sectionType, flatIdx, value);
            },

            setRebar(sectionType, flatIdx, value) {
                const tramoIdx = Math.floor(flatIdx / 3) + 1;
                const posIdx = flatIdx % 3;
                // El rótulo ("2Ø5/8"+1Ø1/2"") da los diámetros con los que se calcula el peralte real.
                const texto = this.allRebarOptions().find((o) => String(o.value) === String(value))?.text ?? null;
                window.cadSystem?.rcBeamDesignSetRebar?.(sectionType, tramoIdx, posIdx, value, texto);
            },

            // Lista del selector: las predeterminadas, las que armó el usuario y la opción para crear una.
            allRebarOptions() {
                return [...this.rebarOptions, ...this.customOptions, {value: 'custom', text: 'Combinación personalizada…'}];
            },

            openCustomRebar(sectionType, flatIdx) {
                this.custom = {open: true, sectionType, flatIdx, counts: this.barSizes.map(() => 0), error: ''};
            },

            customTarget() {
                const {sectionType, flatIdx} = this.custom;
                if (flatIdx === null || flatIdx === undefined) return '';
                const tramo = Math.floor(flatIdx / 3) + 1;
                const pos = ['izquierda', 'centro', 'derecha'][flatIdx % 3];
                return 'Acero ' + (sectionType === 'positivo' ? 'positivo (inferior)' : 'negativo (superior)') + ' · tramo ' + tramo + ' · ' + pos;
            },

            customArea() {
                return this.barSizes.reduce((sum, bar, i) => {
                    const n = Number(this.custom.counts[i] ?? 0);
                    return sum + (Number.isInteger(n) && n > 0 ? n * Number(bar[1]) : 0);
                }, 0);
            },

            // "2Ø5/8"+1Ø1/2"", como las opciones del selector.
            customLabel() {
                return this.barSizes.map((bar, i) => {
                    const n = Number(this.custom.counts[i] ?? 0);
                    return Number.isInteger(n) && n > 0 ? n + 'Ø' + bar[0] : null;
                }).filter(Boolean).reverse().join('+'); // el diámetro mayor primero, como en los planos
            },

            applyCustomRebar() {
                const counts = this.custom.counts.map((n) => Number(n ?? 0));
                if (counts.some((n) => !Number.isInteger(n) || n < 0)) {
                    this.custom.error = 'Ingrese cantidades enteras mayores o iguales a cero.';
                    return;
                }
                const area = this.customArea();
                if (!(area > 0)) {
                    this.custom.error = 'Agregue al menos una barra.';
                    return;
                }
                const value = String(Number(area.toFixed(3)));
                if (!this.allRebarOptions().some((o) => String(o.value) === value)) {
                    this.customOptions.push({value, text: this.customLabel() + ' (' + area.toFixed(2) + ' cm²)'});
                }
                const sectionType = this.custom.sectionType, flatIdx = this.custom.flatIdx;
                this.custom.open = false;
                this.setRebar(sectionType, flatIdx, value);
            },

            // ΦMn ≥ Mu (E.060 10.2), As ≥ As mín (10.5) y As ≤ As máx (10.3.4 / 21.5.2.1), con el acero real.
            verifText(sectionType, flatIdx) {
                const meta = this.results.flexion?.[sectionType]?.data?.meta?.[flatIdx];
                if (!meta) return '-';
                if (meta.insuficiente) return 'SECCIÓN INSUFICIENTE';
                const asReal = Number(this.rebarState[sectionType]?.asReal?.[flatIdx] || 0);
                const phiMn = Number(this.rebarState[sectionType]?.phiMn?.[flatIdx] || 0);
                const Mu = Math.abs(Number(meta.Mu) || 0) / 100000;
                const ok = phiMn + 1e-9 >= Mu && asReal + 1e-9 >= (meta.As_min || 0) && asReal <= (meta.As_max ?? Infinity) + 1e-9;
                return ok ? 'CUMPLE' : 'NO CUMPLE';
            },

            verifClass(sectionType, flatIdx) {
                return this.verifText(sectionType, flatIdx) === 'CUMPLE'
                    ? 'bg-green-900/40 text-green-400'
                    : 'bg-red-900/40 text-red-400';
            },

            renderGenericTable(table) {
                if (!table) return '';

                const headerGroups = (table.columnGroups || []).map((g) =>
                    `<th colspan="${g.columns.length}" class="px-3 py-2 text-center border border-gray-600 bg-gray-600">${g.title}</th>`
                ).join('');

                const headerCols = (table.columnGroups || []).flatMap((g) => g.columns).map((c) =>
                    `<th class="px-2 py-1 text-center text-[10px] uppercase border border-gray-600">${c}</th>`
                ).join('');

                const rows = (table.rows || []).map((row) => {
                    const cells = (row.values || []).map((v) => {
                        const colSpan = v?.colSpan ? ` colspan="${v.colSpan}"` : '';
                        // El valor YA viene redondeado con la precisión correcta por el
                        // calculador (StructuralUtils.round(val, decimals) — 2, 4 o 5
                        // decimales según la fila, ej. εcu/εy). Forzar toFixed(2) acá
                        // truncaba εcu=0.003/εy≈0.00204 a "0.00" — se muestra tal cual.
                        const val = v?.value ?? '-';
                        const unit = v?.unit ? `<div class="text-[10px] text-gray-400">${v.unit}</div>` : '';
                        return `<td${colSpan} class="px-2 py-2 text-center border-r border-gray-700">${val}${unit}</td>`;
                    }).join('');

                    return `<tr><td class="px-3 py-2 border-r border-gray-700">${row.name || ''}</td><td class="px-3 py-2 text-center border-r border-gray-700">${row.symbol || ''}</td>${cells}</tr>`;
                }).join('');

                return `
                    <div class="mb-8 overflow-x-auto rounded-lg border border-gray-700 shadow-lg">
                        <div class="bg-gray-900 px-4 py-2 text-white font-bold">${table.title || ''}</div>
                        <table class="min-w-full border-collapse text-xs">
                            <thead class="bg-gray-700 text-white">
                                <tr>
                                    <th rowspan="2" class="px-3 py-2 text-left border border-gray-600">Descripción</th>
                                    <th rowspan="2" class="px-3 py-2 text-center border border-gray-600">Símb.</th>
                                    ${headerGroups}
                                </tr>
                                <tr>${headerCols}</tr>
                            </thead>
                            <tbody class="divide-y divide-gray-700 bg-gray-800">${rows}</tbody>
                        </table>
                    </div>
                `;
            },
        };
    }
</script>
