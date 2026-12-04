// index.js - Memoria de Cálculo - Versión Refactorizada con Arquitectura de Componentes
import { buildContentStructure, DEFAULT_MC_STRUCTURE } from "./content-structure-mc.js";
import { ContentProcessorMC } from "./content-processor-mc.js";
import ubigeoData from "./ubigeo.json";
import { calcularParametros } from "./utils/e030.js";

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

            this.loadFromCadModel();

            console.log('✅ Inicialización completa');
        },

        /**
         * AGREGADO (ver conversación): si se llega con ?cad_model_id=N en la
         * URL (el CAD agrega ese link tras "Enviar a Memoria" en un módulo de
         * diseño -- losa aligerada primero, ver rcAligeradoDesign.js), carga
         * las imágenes YA guardadas en el servidor para ese proyecto y las
         * vuelca directo al store -- así el usuario NO tiene que volver a
         * subirlas a mano. Sin el parámetro, se comporta exactamente igual
         * que antes (hoja en blanco).
         */
        async loadFromCadModel() {
            const params = new URLSearchParams(window.location.search);
            const cadModelId = params.get('cad_model_id');
            if (!cadModelId) return;

            try {
                const resp = await fetch(`/software/memoria-calculo/by-cad-model/${cadModelId}`, {
                    headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
                });
                if (!resp.ok) return;
                const out = await resp.json();
                if (!out?.exists) return;

                const store = this.$store.memoriaCalculo;

                // losa/lista de la sección 4.2 (ver MemoriaSyncController::
                // storeLosaAligeradaSection) -- solo se pisan si el servidor
                // trae algo real, para no borrar lo que el usuario ya haya
                // tipeado a mano en esta misma sesión antes de que esto cargue.
                if (out.disenoElementos?.losa != null) {
                    store.sections.disenoElementos.losa = out.disenoElementos.losa;
                }
                if (out.disenoElementos?.lista != null) {
                    store.sections.disenoElementos.lista = out.disenoElementos.lista;
                }
                if (out.disenoElementos?.losaTablas != null) {
                    store.sections.disenoElementos.losaTablas = out.disenoElementos.losaTablas;
                }
                if (out.disenoElementos?.datosGeneralesAligerado != null) {
                    store.sections.disenoElementos.datosGeneralesAligerado = out.disenoElementos.datosGeneralesAligerado;
                }

                Object.entries(out.imagesByGroup || {}).forEach(([groupKey, byKey]) => {
                    if (!Array.isArray(store.previews[groupKey])) store.previews[groupKey] = [];
                    if (!Array.isArray(store.images[groupKey])) store.images[groupKey] = [];
                    // AGREGADO (ver conversación: Word estiraba las imágenes a una
                    // caja fija sin respetar su proporción real) -- ancho/alto real
                    // en px, en una estructura PARALELA a previews (misma forma,
                    // [index][subIndex] o [index]) -- documentTransformer.js la usa
                    // para calcular el alto correcto dado un ancho fijo.
                    const dimsKey = groupKey + "Dims";
                    if (!store.previews[dimsKey]) store.previews[dimsKey] = [];
                    Object.values(byKey).forEach((img) => {
                        const dims = img.width && img.height ? { width: img.width, height: img.height } : null;
                        if (img.subIndex !== null && img.subIndex !== undefined) {
                            if (!Array.isArray(store.previews[groupKey][img.index])) store.previews[groupKey][img.index] = [];
                            store.previews[groupKey][img.index][img.subIndex] = img.base64;
                            if (dims) {
                                if (!Array.isArray(store.previews[dimsKey][img.index])) store.previews[dimsKey][img.index] = [];
                                store.previews[dimsKey][img.index][img.subIndex] = dims;
                            }
                        } else {
                            store.previews[groupKey][img.index] = img.base64;
                            if (dims) store.previews[dimsKey][img.index] = dims;
                        }
                    });
                });
                console.log(`📥 Memoria de Cálculo cargada desde el proyecto #${cadModelId} (${out.projectName || 'sin nombre'}).`);
            } catch (err) {
                console.warn('No se pudo cargar Memoria de Cálculo desde el proyecto CAD:', err);
            }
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
const registerWithAlpine = () => {
    if (!Alpine.store('memoriaCalculo')) {
        Alpine.store('memoriaCalculo', createMemoriaCalculoStore());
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