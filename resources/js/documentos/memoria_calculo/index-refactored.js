// index.js - Memoria de Cálculo - Versión Refactorizada con Arquitectura de Componentes
import { buildContentStructure, DEFAULT_MC_STRUCTURE } from "./content-structure-mc.js";
import { ContentProcessorMC } from "./content-processor-mc.js";
import ubigeoData from "./ubigeo.json";
import { calcularParametros } from "./utils/e030.js";
import { crearAutoguardado, ambitoDe } from "./utils/autoguardado.js";
import {
    crearApi, crearSincronizador, restaurarTexto, restaurarImagenes,
    casillas, ponerCasilla, leerClave, huella,
} from "./utils/sincronizacion.js";
import { optimizarImagen, UMBRAL_CARACTERES } from "./utils/optimizarImagen.js";
import { recogerItems, resumirProgreso, irAlPendiente } from "./utils/progreso.js";

// Importar store y componentes
import { createMemoriaCalculoStore } from "./stores/memoriaCalculoStore.js";
import { createGeneralidadesComponent } from "./components/GeneralidadesComponent.js";
import { createAnalisisCargasComponent } from "./components/AnalisisCargasComponent.js";
import { createAnalisisSismicoComponent } from "./components/AnalisisSismicoComponent.js";
import { createDisenoElementosComponent } from "./components/DisenoElementosComponent.js";
import {createEstructuraMetalicaComponent} from "./components/EstructuraMetalicaComponent.js";
import {
    createConclusionesComponent
} from "./components/SimpleSectionComponent.js";

// Importar transformador de documentos
import { DocumentTransformer } from "./processors/documentTransformer.js";


/**
 * Componente principal Alpine.js para Memoria de Cálculo
 * Orquesta todos los componentes de secciones
 */
function memoriaCalculo() {
    return {
        // ============================================
        // GETTERS PARA COMPATIBILIDAD CON VISTAS
        // ============================================
        get cover() { return this.$store?.memoriaCalculo?.cover || {}; },
        get sections() { return this.$store?.memoriaCalculo?.sections || {}; },
        get images() { return this.$store?.memoriaCalculo?.images || {}; },
        get previews() { return this.$store?.memoriaCalculo?.previews || {}; },
        get ui() { return this.$store?.memoriaCalculo?.ui || { errors: [] }; },
        get errors() { return this.ui.errors; },
        get isExporting() { return this.ui.isExporting; },

        // Proxies para compatibilidad con sidebar y otros partials
        get floors() { return this.sections.generalidades?.floors || 1; },
        get structuralDetails() {
            return this.sections.generalidades?.structuralDetails || {
                materialDesign: {
                    aceroEstructural: {},
                    aceroCorrugado: {},
                    concreto: {}
                }
            };
        },

        get losa() { return this.sections.disenoElementos?.losa || 1; },

        document: JSON.parse(JSON.stringify(DEFAULT_MC_STRUCTURE.document)),
        showErrorModal: false,
        validationErrors: [],

        // ============================================
        // INICIALIZACIÓN
        // ============================================
        init() {
            console.log('🚀 Inicializando Memoria de Cálculo');

            // Asegurar que el store tenga los datos de ubigeo
            if (this.$store.memoriaCalculo && ubigeoData) {
                this.$store.memoriaCalculo.ubigeoData = ubigeoData;
            }

            // El avance se mide cuando ya están las imágenes (si no, empezaría bajo y subiría solo).
            this.iniciarAutoguardado()
                .catch((err) => console.warn('⚠️ Guardado:', err))
                .finally(() => this.iniciarProgreso());

            console.log('✅ Inicialización completa');
        },

        // ============================================
        // GUARDADO: navegador (utils/autoguardado.js) + servidor (utils/sincronizacion.js)
        // ============================================

        /**
         * El texto ya se restauró al crear el store (registerWithAlpine). Aquí:
         * imágenes (servidor + las del navegador que no alcanzaron a subir) y
         * recién entonces se activa el guardado, para no escribir los valores
         * vacíos del arranque encima del borrador.
         */
        async iniciarAutoguardado() {
            const store = this.$store.memoriaCalculo;
            const P = persistencia;
            if (!P) return;
            const { autoguardado, inicial } = P;

            if (P.textoEnIDB) {
                const b = await autoguardado.leerTextoIDB();
                if (b) P.sync = restaurarTexto(store, { inicial, borrador: b }).sync;
            }
            const previewsLocales = await autoguardado.leerImagenes();
            let imagenesLocales = 0;
            try {
                imagenesLocales = await restaurarImagenes(store, { id: inicial.id, api, previewsLocales, sync: P.sync });
            } catch (err) {
                console.warn('⚠️ No se pudieron traer las imágenes del servidor:', err);
                if (previewsLocales) for (const [k, v] of Object.entries(previewsLocales)) if (v !== undefined) store.previews[k] = v;
                store.ui.nube = { estado: 'sin-conexion', mensaje: 'No se pudieron traer las imágenes del servidor; se muestran las de este navegador.' };
            }
            if (imagenesLocales > 0 && !store.ui.borrador?.restaurado) {
                store.ui.borrador = { ...store.ui.borrador, restaurado: new Date().toISOString() };
            }

            autoguardado.habilitar();
            const sinc = crearSincronizador({
                store, api, sync: P.sync, id: inicial.id, cadModelId: inicial.cadModelId,
                alCrear: async (r) => {
                    store.ui.memorias = { ...store.ui.memorias, actualId: r.id, lista: r.lista || store.ui.memorias.lista };
                    const url = new URL(window.location.href);
                    ['nueva', 'cad_model_id', 'memoria'].forEach((k) => url.searchParams.delete(k));
                    url.searchParams.set('memoria', r.id);
                    window.history.replaceState(null, '', url);
                    await autoguardado.cambiarAmbito(`m${r.id}`, store);
                },
                alSubir: () => autoguardado.programarTexto(store, 300),
            });
            P.sincronizador = sinc;

            const alCambiarTexto = () => { autoguardado.programarTexto(store); sinc.programar(); };
            this.$watch('$store.memoriaCalculo.cover', alCambiarTexto);
            this.$watch('$store.memoriaCalculo.sections', alCambiarTexto);
            this.$watch('$store.memoriaCalculo.previews', () => {
                autoguardado.programarImagenes(store);
                this.optimizarImagenes();
                sinc.programar();
            });

            // La memoria nueva se crea en el servidor cuando el usuario hace algo, no por abrir la página.
            const alEditar = () => { autoguardado.marcarEditado(); sinc.permitirCrear(); };
            ['input', 'change', 'paste', 'drop'].forEach((ev) => this.$el.addEventListener(ev, alEditar, true));
            if (P.restauradoLocal) autoguardado.marcarEditado();
            if (P.restauradoLocal && !inicial.id) sinc.permitirCrear(); // ya había escrito antes, en este navegador

            // Deja el borrador al día con lo restaurado y sube lo pendiente.
            await autoguardado.guardarTexto(store);
            await autoguardado.guardarImagenes(store);
            this.optimizarImagenes();
            if (inicial.id && sinc.hayPendientes()) sinc.programar(1000);

            const pendiente = () => {
                autoguardado.guardarPendiente(store);
                if (sinc.hayPendientes()) sinc.subir();
            };
            window.addEventListener('pagehide', pendiente);
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') pendiente();
            });
            window.addEventListener('beforeunload', (e) => {
                autoguardado.guardarPendiente(store);
                // Solo avisa si hay cambios que aún no llegaron ni al navegador.
                if (store.ui.borrador?.estado === 'error') { e.preventDefault(); e.returnValue = ''; }
            });
            window.addEventListener('online', () => sinc.reintentar());
        },

        /** Achica las imágenes grandes (utils/optimizarImagen.js) en cuanto entran, por cualquier vía. */
        optimizarImagenes() {
            clearTimeout(this._timerOptimizar);
            this._timerOptimizar = setTimeout(async () => {
                const store = this.$store.memoriaCalculo;
                for (const [clave, valor] of casillas(store.previews)) {
                    if (valor.length <= UMBRAL_CARACTERES) continue;
                    const h = huella(valor);
                    if (imagenesRevisadas.has(h)) continue;
                    imagenesRevisadas.add(h);
                    const nuevo = await optimizarImagen(valor);
                    if (nuevo === valor) continue;
                    imagenesRevisadas.add(huella(nuevo));
                    // Solo si la casilla no cambió mientras tanto.
                    if (casillas(store.previews).get(clave) === valor) {
                        const { grupo, indice, sub } = leerClave(clave);
                        ponerCasilla(store.previews, grupo, indice, sub, nuevo);
                        console.log(`🗜️ Imagen ${clave}: ${Math.round(valor.length / 1024)} → ${Math.round(nuevo.length / 1024)} KB`);
                    }
                }
            }, 300);
        },

        // ============================================
        // AVANCE (utils/progreso.js)
        // ============================================

        iniciarProgreso() {
            const medir = () => this.programarProgreso();
            this.$watch('$store.memoriaCalculo.cover', medir);
            this.$watch('$store.memoriaCalculo.sections', medir);
            this.$watch('$store.memoriaCalculo.previews', medir);
            ['input', 'change'].forEach((ev) => this.$el.addEventListener(ev, medir, true));
            this.medirProgreso();
        },

        /** Espera a que Alpine dibuje (x-if/x-for) lo que cambió antes de contar. */
        programarProgreso(ms = 400) {
            clearTimeout(this._timerProgreso);
            this._timerProgreso = setTimeout(() => this.medirProgreso(), ms);
        },

        evaluarEn(el, expresion) {
            return window.Alpine.evaluate(el, expresion);
        },

        medirProgreso() {
            const store = this.$store.memoriaCalculo;
            const items = recogerItems(this.$el, (el, e) => this.evaluarEn(el, e));
            const r = resumirProgreso(items);
            const antes = store.ui.progreso?.porcentaje;
            store.ui.progreso = { ...r, listo: true };
            if (antes !== r.porcentaje) persistencia?.sincronizador?.programar();
            return items;
        },

        get progreso() { return this.ui.progreso || { porcentaje: 0, faltan: 0, total: 0, secciones: {} }; },

        get textoProgreso() {
            const p = this.progreso;
            if (!p.listo) return 'Midiendo…';
            if (p.faltan === 0) return 'Todo lo aplicable está lleno.';
            return `Faltan ${p.faltan} de ${p.total} campos e imágenes.`;
        },

        textoSeccion(id) {
            const s = this.progreso.secciones?.[id];
            if (!s) return '';
            return s.porcentaje === null ? 'Opcional' : `${s.porcentaje} %`;
        },

        claseSeccion(id) {
            const s = this.progreso.secciones?.[id];
            if (!s || s.porcentaje === null) return 'text-gray-400';
            if (s.porcentaje >= 100) return 'text-green-600 dark:text-green-400';
            return s.porcentaje >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-red-500 dark:text-red-400';
        },

        /** Abre y muestra el primer campo o imagen que falta (de una sección o de toda la memoria). */
        irAPendiente(seccion) {
            const items = this.medirProgreso();
            if (!irAlPendiente(items, (el, e) => this.evaluarEn(el, e), { seccion })) {
                const msg = seccion ? 'Esta sección está completa.' : 'Todo lo aplicable está lleno.';
                if (window.Swal) window.Swal.fire({ title: '100 %', text: msg, icon: 'success', timer: 1800, showConfirmButton: false });
            }
        },

        get memorias() { return this.ui.memorias || { lista: [], maximo: 5 }; },
        get memoriaActualId() { return this.memorias.actualId || null; },
        get puedeCrearMemoria() { return (this.memorias.lista || []).length < (this.memorias.maximo || 5); },

        formatoFecha(iso) {
            return iso ? new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
        },

        get textoBorrador() {
            const b = this.ui.borrador || {};
            const hora = (iso) => iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
            if (b.estado === 'error') return 'No se pudo guardar en este navegador';
            if (b.estado === 'pendiente') return 'Guardando en este navegador…';
            if (b.estado === 'guardado') return `Guardado en este navegador (${hora(b.savedAt)})`;
            return 'Se guarda solo mientras escribe';
        },

        get textoNube() {
            const n = this.ui.nube || {};
            const hora = n.hora ? new Date(n.hora).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
            switch (n.estado) {
                case 'nueva': return 'Aún no está en el servidor: se guarda al empezar a escribir';
                case 'pendiente': return 'Cambios por subir al servidor…';
                case 'subiendo': return 'Subiendo al servidor…';
                case 'ok': return hora ? `Guardada en el servidor (${hora})` : 'Guardada en el servidor';
                default: return n.mensaje || '';
            }
        },

        get textoRestaurado() {
            const r = this.ui.borrador?.restaurado;
            return r ? `Se recuperaron cambios de este navegador que no habían subido (${this.formatoFecha(r)})` : '';
        },

        async confirmar(titulo, texto, boton) {
            if (window.Swal) {
                const r = await window.Swal.fire({ title: titulo, text: texto, icon: 'warning', showCancelButton: true,
                    confirmButtonText: boton, cancelButtonText: 'Cancelar', confirmButtonColor: '#DC2626' });
                return r.isConfirmed;
            }
            return window.confirm(`${titulo}\n\n${texto}`);
        },

        /** Sube lo pendiente antes de salir de esta memoria (máx. ~5 s). */
        async subirAntesDeSalir() {
            const sinc = persistencia?.sincronizador;
            persistencia?.autoguardado.guardarPendiente(this.$store.memoriaCalculo);
            if (sinc?.hayPendientes()) await Promise.race([sinc.subir(), new Promise((r) => setTimeout(r, 5000))]);
        },

        get urlPortada() { return persistencia?.inicial?.portada || window.RZ_MEMORIA_CALCULO?.portada || '/calculadora/asistente/memoria-calculo'; },

        /** Vuelve a "Mis memorias" después de subir lo pendiente. */
        async volverAPortada() {
            await this.subirAntesDeSalir();
            window.location.href = this.urlPortada;
        },

        /** Memoria que aún no está en el servidor: descarta lo escrito en este navegador. */
        async descartarBorrador() {
            const ok = await this.confirmar('¿Descartar esta memoria?',
                'Aún no está en el servidor: se borrará lo escrito en este navegador y empezará en blanco.', 'Sí, descartar');
            if (!ok) return;
            persistencia?.sincronizador?.detener();
            await persistencia?.autoguardado.borrar();
            window.location.reload();
        },

        // ============================================
        // MÉTODOS - Validación de Campos de Texto
        // ============================================
        
        /**
         * Valida todos los campos de texto requeridos
         * @returns {object} { valid: boolean, errors: string[] }
         */
        validateTextFields() {
            const errors = [];
            const sections = this.$store.memoriaCalculo.sections;
            const store = this.$store.memoriaCalculo;
            
            // 1. Validar Uso por Pisos (Sección 1.4)
            // Solo obligatorio: el texto va entero a la celda "USO" de la tabla
            // resumen (los saltos de línea se respetan en el Word), así que una
            // descripción de piso puede ocupar varias líneas.
            const usageText = sections.generalidades.structuralDetails.usage || "";
            if (usageText.trim() === "") {
                errors.push({
                    field: "Descripción de Pisos",
                    message: "El campo de descripcion de Pisos es obligatorio"
                });
            }
            
            // 1b. Parámetros sísmicos: sin distrito la zona sería un supuesto, y un
            // sistema fuera de la Tabla N°6 haría que la 1.3.5 se contradiga.
            const sismo = calcularParametros(store.cover, ubigeoData);
            if (!sismo.zonaEncontrada) {
                errors.push({
                    field: "Ubicación",
                    message: "Seleccione provincia y distrito: la zona sísmica (Z) se toma del distrito."
                });
            }
            [["X", sismo.x], ["Y", sismo.y]].forEach(([eje, d]) => {
                if (!d.permitido) {
                    errors.push({
                        field: `Sistema estructural en ${eje}`,
                        message: `${d.sistema.nombre} no figura en la Tabla N°6 para la categoría ${sismo.categoria} en zona ${sismo.zona}. Permitidos: ${sismo.permitidos.texto}.`
                    });
                }
            });

            // 2. Validar Descripción de Losas Aligeradas (Sección 4.2)
            const losaDescripcion = sections.disenoElementos?.lista;
            const losas = sections.disenoElementos.losa || 1;
            const losaLines = losaDescripcion.split('\n').filter(line => line.trim() !== '').length;
            if (!losaDescripcion || losaDescripcion.trim() === "") {
                errors.push({
                    field: "Descripción de Losas Aligeradas",
                    message: "El campo de losas aligeradas es obligatorio"
                });
            }else if (losaLines !== losas) {
                errors.push({
                    field: "Descripcion Losas",
                    message: `El campo de descripcion de losas debe tener ${losas} líneas (una por cada seccion). Actualmente tiene ${losaLines}.`
                });
            }
            
            // 3. Validar Descripción de Vigas (Sección 4.4)
            const vigaDescripcion = sections.disenoElementos?.nameVigas;
            const vigas = sections.disenoElementos.viga || 1;
            const vigaLines = vigaDescripcion.split('\n').filter(line => line.trim() !== '').length;

            if (!vigaDescripcion || vigaDescripcion.trim() === "") {
                errors.push({
                    field: "Descripción de Vigas",
                    message: "El campo de vigas es obligatorio"
                });
            }else if (vigaLines !== vigas) {
                errors.push({
                    field: "Descripcion Vigas",
                    message: `El campo de descripcion de vigas debe tener ${vigas} líneas (una por cada seccion). Actualmente tiene ${vigaLines}.`
                });
            }
            
            // 4. Validar Descripción de Columnas (Sección 4.5)
            const columnaDescripcion = sections.disenoElementos?.nameColumna;
            const columna = sections.disenoElementos.columna || 1;
            const columnaLines = columnaDescripcion.split('\n').filter(line => line.trim() !== '').length;
            
            if (!columnaDescripcion || columnaDescripcion.trim() === "") {
                errors.push({
                    field: "Descripción de Columnas",
                    message: "El campo de columnas es obligatorio"
                });
            }else if (columnaLines !== columna) {
                errors.push({
                    field: "Descripcion Columna",
                    message: `El campo de descripcion de columnas debe tener ${columna} líneas (una por cada seccion). Actualmente tiene ${columnaLines}.`
                });
            }            
            
            // 5. Validar Descripción de Placas (Sección 4.6)
            const placaDescripcion = sections.disenoElementos?.namePlaca;
            const placas = sections.disenoElementos.placa || 1;
            const placaLines = placaDescripcion.split('\n').filter(line => line.trim() !== '').length;
            if (!placaDescripcion || placaDescripcion.trim() === "") {
                errors.push({
                    field: "Descripción de Placas",
                    message: "El campo de placas es obligatorio"
                });
            }else if (placaLines !== placas) {
                errors.push({
                    field: "Descripcion Placa",
                    message: `El campo de descripcion de placas debe tener ${placas} líneas (una por cada seccion). Actualmente tiene ${placaLines}.`
                });
            }   
            
            // 6. Validar Descripción de Cimentaciones (Sección 4.11)
            const cimentacionDescripcion = sections.disenoElementos?.nameCimentacion;
            const cimentaciones = sections.disenoElementos.cimentacion || 1;
            const cimentacionLines = cimentacionDescripcion.split('\n').filter(line => line.trim() !== '').length;
            if (!cimentacionDescripcion || cimentacionDescripcion.trim() === "") {
                errors.push({
                    field: "Descripción de Cimentaciones",
                    message: "Este campo de cimentaciones es obligatorio"
                });
            }else if (cimentacionLines !== cimentaciones) {
                errors.push({
                    field: "Descripcion Cimentacion",
                    message: `El campo de descripcion de cimentacion debe tener ${cimentaciones} líneas (una por cada seccion). Actualmente tiene ${cimentacionLines}.`
                });
            }   
            
            
            // Limpiar errores anteriores y agregar nuevos
            this.$store.memoriaCalculo.clearErrorsByCategory("validation");
            errors.forEach((error) => {
                this.$store.memoriaCalculo.addError("validation", error.message);
            });
            
            return {
                valid: errors.length === 0,
                errors: errors
            };
        },

        /**
         * Muestra el modal con los errores
         */
        showValidationModal() {
            const validation = this.validateTextFields();
            
            if (!validation.valid) {
                this.validationErrors = validation.errors;
                this.showErrorModal = true;
                console.log('❌ Errores encontrados:', validation.errors);
            } else {
                // Si no hay errores, exportar directamente
                this.exportWord();
            }
        },
        
        /**
         * Cierra el modal de errores
         */
        closeErrorModal() {
            this.showErrorModal = false;
            this.validationErrors = [];
        },
        
        // /**
        //  * Exportar después de cerrar el modal (si se corrigieron errores)
        //  */
        // retryExport() {
        //     this.closeErrorModal();
        //     // Pequeño delay para que el modal se cierre antes de reintentar
        //     setTimeout(() => {
        //         this.showValidationModal();
        //     }, 100);
        // },

        // ============================================
        // EXPORTACIÓN WORD
        // ============================================

        /**
         * Exporta el documento a Word
         */
        async exportWord() {
            try {
                console.log('📄 Iniciando exportación a Word...');

                // VALIDAR ANTES DE EXPORTAR
                const validation = this.validateTextFields();
                
                if (!validation.valid) {
                    console.warn('⚠️ Validación fallida:', validation.errors);
                    // Los errores ya se agregaron al store, se mostrarán en la UI
                    this.$store.memoriaCalculo.ui.isExporting = false;
                    return; // 👈 SALIR SIN EXPORTAR, SIN RECARGAR PÁGINA
                }

                this.$store.memoriaCalculo.startExport();

                // Validar librerías requeridas
                if (!window.docx) {
                    this.$store.memoriaCalculo.addError("libs", "La librería 'docx' no se ha cargado correctamente.");
                    this.$store.memoriaCalculo.endExport();
                    return;
                }

                if (!window.saveAs) {
                    this.$store.memoriaCalculo.addError("libs", "La librería 'FileSaver' no está disponible.");
                    this.$store.memoriaCalculo.endExport();
                    return;
                }

                // Obtener datos desde el store
                const exportData = this.$store.memoriaCalculo.getExportData();

                // Construir estructura para procesador
                const structure = buildContentStructure({
                    cover: exportData.cover,
                    sections: exportData.sections,
                    document: JSON.parse(JSON.stringify(this.document))
                });

                // Aplicar transformaciones dinámicas usando el transformer
                console.log('🔄 Aplicando transformaciones dinámicas...');
                const transformer = new DocumentTransformer(exportData, ubigeoData);
                transformer.applyAll(structure);

                // Procesar y generar documento
                console.log('📝 Generando documento Word...');
                const processor = new ContentProcessorMC(window.docx, exportData);
                const allImages = {
                    ...exportData.images,
                    ...exportData.previews
                };

                const doc = await processor.buildDocument(structure, allImages);

                // Generar y descargar
                console.log('💾 Descargando archivo...');
                const blob = await window.docx.Packer.toBlob(doc);
                const fileName = this.generateFileName(exportData.cover);
                window.saveAs(blob, fileName);

                console.log('✅ Exportación completada');
                this.$store.memoriaCalculo.endExport();

            } catch (error) {
                console.error('❌ Error en exportación:', error);
                this.$store.memoriaCalculo.addError('export', `Error al generar documento: ${error.message}`);
                this.$store.memoriaCalculo.endExport();
            }
        },

        /**
         * Genera nombre de archivo para exportación
         */
        generateFileName(cover) {
            const projectName = cover.project || 'memoria_calculo';
            const sanitized = projectName
                .toLowerCase()
                .replace(/[áàäâã]/g, 'a')
                .replace(/[éèëê]/g, 'e')
                .replace(/[íìïî]/g, 'i')
                .replace(/[óòöôõ]/g, 'o')
                .replace(/[úùüû]/g, 'u')
                .replace(/ñ/g, 'n')
                .replace(/[^a-z0-9]+/g, '_')
                .substring(0, 50);

            const date = new Date().toISOString().split('T')[0];
            return `${sanitized}_${date}.docx`;
        }
    };
}

// Registrar con Alpine (store + componente)
// Guardado: borrador local por usuario y memoria + servidor (ver utils/sincronizacion.js).
const api = crearApi();
const imagenesRevisadas = new Set(); // huellas de imágenes ya pasadas por optimizarImagen
let persistencia = null;

const registerWithAlpine = () => {
    if (!Alpine.store('memoriaCalculo')) {
        const store = createMemoriaCalculoStore();
        const inicial = { id: null, cadModelId: null, partes: {}, lista: [], maximo: 5, ...(window.RZ_MEMORIA_CALCULO || {}) };
        store.ui.memorias = { lista: inicial.lista || [], maximo: inicial.maximo || 5, actualId: inicial.id, aviso: inicial.aviso || null };
        store.ui.nube = { estado: inicial.id ? 'ok' : 'nueva' };
        try {
            const usuario = window.RZ_AUTH_USER_ID;
            persistencia = { inicial, usuario, sync: { partes: {}, imagenes: {} }, sincronizador: null, restauradoLocal: false, textoEnIDB: false };
            persistencia.autoguardado = crearAutoguardado({ usuario, ambito: ambitoDe(inicial), obtenerSync: () => persistencia.sync });
            let borrador = persistencia.autoguardado.leerTexto();
            if (borrador?.enIDB) { persistencia.textoEnIDB = true; borrador = null; }
            // Síncrono y antes de registrar: los componentes arrancan ya con el texto.
            const r = restaurarTexto(store, { inicial, borrador });
            persistencia.sync = r.sync;
            // Avance que el servidor ya tiene: no se vuelve a mandar si no cambió.
            if (inicial.id && Number.isFinite(inicial.progreso)) persistencia.sync.progreso = inicial.progreso;
            persistencia.restauradoLocal = r.restauradoLocal;
            if (r.restauradoLocal) {
                store.ui.borrador = { ...store.ui.borrador, restaurado: borrador?.savedAt || null };
                console.log('📂 Memoria de Cálculo: cambios recuperados del navegador');
            }
        } catch (err) {
            console.warn('⚠️ Guardado no disponible:', err);
            persistencia = null;
        }
        Alpine.store('memoriaCalculo', store);
    }
    Alpine.data('memoriaCalculo', memoriaCalculo);
};

if (typeof Alpine !== 'undefined' && Alpine.store) {
    registerWithAlpine();
} else {
    document.addEventListener('alpine:init', registerWithAlpine);
}

// Mantener exports globales para compatibilidad con otros módulos
window.memoriaCalculo = memoriaCalculo;
window.createGeneralidadesComponent = createGeneralidadesComponent;
window.createAnalisisCargasComponent = createAnalisisCargasComponent;
window.createAnalisisSismicoComponent = createAnalisisSismicoComponent;
window.createDisenoElementosComponent = createDisenoElementosComponent;
window.createEstructuraMetalicaComponent = createEstructuraMetalicaComponent;
window.createConclusionesComponent = createConclusionesComponent;

export default memoriaCalculo;