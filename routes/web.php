<?php

use App\Http\Controllers\VigaCaptureController;

use App\Http\Controllers\BlogController;
use App\Http\Controllers\CimientoCorridoController;
use App\Http\Controllers\ColumnaController;
use App\Http\Controllers\ContactPaymentController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DesingLosaController;
use App\Http\Controllers\enviarCotizacionController;
use App\Http\Controllers\GestionUserRolSuscripcion;
use App\Http\Controllers\OctavePlotController;
use App\Http\Controllers\MuroAlbanieriaController;
use App\Http\Controllers\MuroContencionPlanoController;
use App\Http\Controllers\OpenSeesController;
use App\Http\Controllers\PythonEngineController;
use App\Http\Controllers\SubscriptionPlanController;
// use App\Http\Controllers\VigaCaptureController;
use App\Http\Controllers\ZapatacombinadaController;
use App\Http\Controllers\ZapataconectadaController;
use App\Http\Controllers\ZapatageneralController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Response;
use Illuminate\Support\Facades\Route;

Route::get('/', [App\Http\Controllers\ShowcaseController::class, 'home'])->name("landing.home");
Route::get('/portada/video/{variant}.{format}', App\Http\Controllers\HomeVideoController::class)
    ->where(['variant' => 'desktop|mobile', 'format' => 'mp4|webm'])->name('showcase.home-video');

Route::get('/programas', [App\Http\Controllers\ShowcaseController::class, 'index'])->name('showcase.index');
Route::get('/programas/{slug}', [App\Http\Controllers\ShowcaseController::class, 'show'])->name('showcase.show');
Route::get('/prueba-gratuita', [App\Http\Controllers\ShowcaseController::class, 'trial'])->name('showcase.trial');

Route::get('/terminos-y-condiciones', [App\Http\Controllers\LegalController::class, 'show'])->defaults('document', 'terminos')->name('legal.terminos');
Route::get('/politica-de-cambios-y-devoluciones', [App\Http\Controllers\LegalController::class, 'show'])->defaults('document', 'devoluciones')->name('legal.devoluciones');
Route::get('/politica-de-privacidad', [App\Http\Controllers\LegalController::class, 'show'])->defaults('document', 'privacidad')->name('legal.privacidad');
Route::get('/libro-de-reclamaciones', [App\Http\Controllers\ComplaintController::class, 'create'])->name('complaints.create');
Route::post('/libro-de-reclamaciones', [App\Http\Controllers\ComplaintController::class, 'store'])->middleware('throttle:5,10,complaints')->name('complaints.store');
Route::get('/libro-de-reclamaciones/hojas/{complaint}', [App\Http\Controllers\ComplaintController::class, 'copy'])
    ->middleware('signed')->name('complaints.copy');

Route::get('/api/opensees/status', function () {
    [$status, $body] = PythonEngineController::run('opensees-status', []);

    return response($body, $status)->header('Content-Type', 'application/json');
})->middleware(['auth','check.subscription','throttle:30,1,engine-status'])->name('opensees.status');

// Ruta POST para análisis (con autenticación)
Route::post('/api/opensees/analyze', [OpenSeesController::class, 'analyze'])->middleware(['auth', 'check.subscription', 'throttle:calculation']);

//=======================Landing=========================================//
Route::view('/servicios/diseno_estructural', 'landing.structural_design')->name('landing.services.structural_design');
Route::view('/servicios/software_estructural', 'landing.structural_software')->name('landing.services.structural_software');
Route::view('/servicios/planos_estructurales', 'landing.structural_blueprint')->name('landing.services.structural_blueprint');
Route::view('/servicios/metrados', 'landing.metrados')->name('landing.services.metrados');
//Route::view('/contacto', 'landing.contact')->name('landing.contact');
Route::post('/cotizarplano', [enviarCotizacionController::class, 'enviarCotizacion'])->middleware(['throttle:3,10,contact-quote', App\Http\Middleware\UploadRedirectAsJson::class])->name('cotizarplano');
// Route::post('/capturar-viga-fragmento', [VigaCaptureController::class, 'capturarFragmento']);

// Route::post('/capturar-viga-descarga', [VigaCaptureController::class, 'descargar']);

Route::post('/capturar-viga-fragmento', [VigaCaptureController::class, 'capturarFragmento'])->middleware(['auth', 'check.subscription', 'throttle:5,1,capture']);

//==========================RUTA PARA LAS PRUEBAS PREDIM==================//
Route::view('/info/arco_techo', 'landing.arco_techo')->name('landing.info.arco_techo');
Route::view('/info/predim', 'landing.predim')->name('landing.info.predim');
Route::view('/predim_v2', 'predim.predim-new')->middleware(['auth', 'verified', 'check.subscription'])->name("predim_v2");
//==========================RUTAS PÚBLICAS================================//
Route::view('/arco_techo', 'hcalculo.arco_techo')->middleware(['auth', 'verified', 'check.subscription'])->name("calculadora.estudiante.arco_techo");

//==========================RUTAS AUTENTICADAS============================//
// Route::view('dashboard', 'dashboard')
//     ->middleware(['auth', 'verified'])
//     ->name('dashboard');
Route::get('dashboard', [DashboardController::class, 'index']) // Cambiamos a un controlador
    ->middleware(['auth', 'verified'])
    ->name('dashboard');

Route::view('profile', 'profile')
    ->middleware(['auth'])
    ->name('profile');

Route::get('/contacto', [ContactPaymentController::class, 'index'])->name('contacto.index');
Route::post('/contacto', [ContactPaymentController::class, 'store'])->middleware('throttle:10,10,checkout')->name('contacto.store');
Route::get('/planes', [App\Http\Controllers\PlanesController::class, 'index'])->name('landing.plans');
Route::get('/mi-plan', App\Http\Controllers\MyPlanController::class)->middleware('auth')->name('plans.mine');
Route::get('/mi-cuenta/sesion', fn () => response()->json(['active' => true])->header('Cache-Control', 'private, no-store'))->middleware('auth')->name('account.session');
Route::get('/mi-plan/contratar', [App\Http\Controllers\PlanesController::class, 'index'])->middleware('auth')->name('plans.catalog');
Route::view('/mi-cuenta/soporte', 'landing.contact', ['internal' => true])->middleware('auth')->name('account.support');
Route::post('/mi-plan/pagos/{paymentRequest}/cancelar', [App\Http\Controllers\CulqiController::class, 'cancel'])
    ->middleware(['auth', 'throttle:10,10,unpaid-cancel'])->name('payments.cancel-unpaid');
Route::middleware(['auth', \App\Http\Middleware\RequireFeature::class.':project_backups', 'throttle:30,1,project-backups'])->group(function () {
    Route::get('/mis-respaldos', [App\Http\Controllers\ProjectBackupController::class, 'index'])->name('backups.index');
    Route::post('/mis-respaldos', [App\Http\Controllers\ProjectBackupController::class, 'store'])->middleware('throttle:3,10,backup-create')->name('backups.store');
    Route::get('/mis-respaldos/{backup}/revisar', [App\Http\Controllers\ProjectBackupController::class, 'preview'])->name('backups.preview');
    Route::get('/mis-respaldos/{backup}/descargar', [App\Http\Controllers\ProjectBackupController::class, 'download'])->name('backups.download');
    Route::post('/mis-respaldos/{backup}/restaurar', [App\Http\Controllers\ProjectBackupController::class, 'restore'])->middleware('throttle:3,10,backup-restore')->name('backups.restore');
});
Route::get('/planes/registro', [App\Http\Controllers\PlanesController::class, 'register'])->name('planes.register');
Route::post('/planes/registro', [App\Http\Controllers\PlanesController::class, 'store'])->middleware('throttle:10,10,checkout')->name('planes.store');
Route::post('/planes/consultar-documento', App\Http\Controllers\DocumentLookupController::class)
    ->middleware('throttle:10,10,planes.document.lookup')->name('planes.document.lookup');
Route::get('/comprobantes/{receipt}', [App\Http\Controllers\BillingReceiptController::class, 'show'])->name('billing.ticket');
Route::get('/pagos/culqi/{paymentRequest}', [App\Http\Controllers\CulqiController::class, 'pay'])
    ->middleware('signed')->name('culqi.pay.legacy');
Route::post('/pagos/culqi/{paymentRequest}/cobrar', [App\Http\Controllers\CulqiController::class, 'charge'])
    ->middleware(['signed', 'throttle:culqi-charge'])->name('culqi.charge.legacy');
Route::get('/planes/pagar/{paymentRequest}', [App\Http\Controllers\CulqiController::class, 'pay'])
    ->middleware('signed')->name('culqi.pay');
Route::post('/planes/pagar/{paymentRequest}/cobrar', [App\Http\Controllers\CulqiController::class, 'charge'])
    ->middleware(['signed', 'throttle:culqi-charge'])->name('culqi.charge');
Route::post('/webhooks/culqi/{token}', [App\Http\Controllers\CulqiController::class, 'webhook'])
    ->middleware('throttle:120,1,culqi.webhook')->name('culqi.webhook');
Route::view('/landing/success', 'landing.success')->name('landing.success');
//==========================GESTIÓN DE USUARIOS (Root y Gerencia)=========//
Route::middleware(['auth', 'verified', 'role:root|gerencia'])->group(function () {
    Route::get('/usuarios', fn () => redirect()->route('planUser.index'))->name('users.index');
});
// Gestión de Planes (Solo Root y Gerencia)
Route::middleware(['auth', 'verified', 'role:root|gerencia'])->group(function () {
    Route::get('/administracion/videos', [App\Http\Controllers\ShowcaseVideoController::class, 'index'])->name('showcase.admin');
    Route::post('/administracion/videos', [App\Http\Controllers\ShowcaseVideoController::class, 'store'])->middleware(['throttle:10,10', App\Http\Middleware\UploadRedirectAsJson::class])->name('showcase.upload');
    Route::put('/administracion/videos/{video}', [App\Http\Controllers\ShowcaseVideoController::class, 'update'])->name('showcase.update');
    Route::delete('/administracion/videos/{video}', [App\Http\Controllers\ShowcaseVideoController::class, 'destroy'])->name('showcase.destroy');
    Route::post('/administracion/videos/{video}/publicar', [App\Http\Controllers\ShowcaseVideoController::class, 'publish'])->name('showcase.publish');
    Route::post('/administracion/videos/{video}/retirar', [App\Http\Controllers\ShowcaseVideoController::class, 'unpublish'])->name('showcase.unpublish');
    Route::post('/administracion/videos/{video}/reintentar', [App\Http\Controllers\ShowcaseVideoController::class, 'retry'])->middleware('throttle:5,1')->name('showcase.retry');
    Route::view('/administracion', 'workspace.administration')->name('administration.index');
    Route::get('/administracion/reclamaciones', [App\Http\Controllers\ComplaintController::class, 'index'])->name('complaints.admin.index');
    Route::get('/administracion/reclamaciones/{complaint}', [App\Http\Controllers\ComplaintController::class, 'show'])->name('complaints.admin.show');
    Route::post('/administracion/reclamaciones/{complaint}/responder', [App\Http\Controllers\ComplaintController::class, 'answer'])
        ->middleware('throttle:30,1,complaints.answer')->name('complaints.admin.answer');
    Route::get('/administracion/pagos', [App\Http\Controllers\PaymentAdminController::class, 'index'])->name('payments.admin.index');
    Route::post('/administracion/pagos/correos-pendientes', [App\Http\Controllers\PaymentAdminController::class, 'sendStuck'])
        ->middleware('throttle:6,10,payment-stuck')->name('payments.admin.send-stuck');
    Route::get('/administracion/usuarios/{user}/plan-vitalicio', [App\Http\Controllers\LifetimeQuoteController::class, 'create'])->name('lifetime-quotes.create');
    Route::post('/administracion/usuarios/{user}/plan-vitalicio', [App\Http\Controllers\LifetimeQuoteController::class, 'store'])->middleware('throttle:5,10,lifetime-quote')->name('lifetime-quotes.store');
    Route::get('/administracion/pagos/{paymentRequest}', [App\Http\Controllers\PaymentAdminController::class, 'show'])->name('payments.admin.show');
    Route::post('/administracion/pagos/{paymentRequest}/correos/{task}/reintentar', [App\Http\Controllers\PaymentAdminController::class, 'retryMail'])
        ->middleware('throttle:10,10,payment-mail')->name('payments.admin.retry-mail');
    Route::post('/administracion/pagos/{paymentRequest}/correos', [App\Http\Controllers\PaymentAdminController::class, 'resendMail'])
        ->middleware('throttle:10,10,payment-mail')->name('payments.admin.resend-mail');
    Route::post('/administracion/pagos/eventos/{event}/revisar', [App\Http\Controllers\PaymentAdminController::class, 'review'])
        ->middleware('throttle:30,1,payments.review')->name('payments.admin.review');

    Route::resource('suscripciones', SubscriptionPlanController::class);
    Route::patch('suscripciones/{suscripcion}/toggle-status', [SubscriptionPlanController::class, 'toggleStatus'])->name('suscripciones.toggle-status');

    // Rutas de Gestión de Usuarios (Ej: /planUser/{planUser})
    Route::resource('planUser', GestionUserRolSuscripcion::class); // Mantener CRUD del usuario si lo necesitas
    Route::post('planUser/{planUser}/subscription', [GestionUserRolSuscripcion::class, 'assignSubscription'])->name('planUser.assignSubscription');
    Route::patch('planUser/{planUser}/account-status', [GestionUserRolSuscripcion::class, 'accountStatus'])->name('planUser.accountStatus');

    Route::prefix('subscription')->name('subscription.')->group(function () {
        Route::delete('{subscription}', [GestionUserRolSuscripcion::class, 'cancelSubscription'])->name('cancel');
        Route::patch('{subscription}/suspend', [GestionUserRolSuscripcion::class, 'suspendSubscription'])->name('suspend');
        Route::patch('{subscription}/reactivate', [GestionUserRolSuscripcion::class, 'reactivateSubscription'])->name('reactivate');
        Route::patch('{subscription}/extend', [GestionUserRolSuscripcion::class, 'extendSubscription'])->name('extend');
    });
});

//==========================RUTAS CON SUSCRIPCIÓN ACTIVA==================//
Route::middleware(["auth", "verified", "check.subscription", "throttle:calculation", App\Http\Middleware\ValidateLegacyCalculation::class])->group(function () {
    Route::prefix("calculadora")->name("calculadora.")->group(function () {
        Route::prefix("estudiante")->name("estudiante.")->group(function () {
            Route::prefix("cav2")->name("cav2.")->group(function () {
                // CA V2.0
                Route::view('/metrados', 'hcalculo.CAV2.admMetrados')->name("metrados");
                Route::view('/escaleras', 'hcalculo.CAV2.admEscaleras')->name("escaleras");
                Route::view('/zapatas', 'hcalculo.CAV2.admZapatas')->name("zapatas");
                Route::view('/combinacion-de-cargas', 'hcalculo.CAV2.admCombCargas')->name("combinacion-de-cargas");
                Route::view('/viguetas', 'hcalculo.CAV2.admViguetas')->name("viguetas");
                Route::view('/voladitos', 'hcalculo.CAV2.admVoladitos')->name("voladitos");
                Route::view('/verificacion-de-deflexiones', 'hcalculo.CAV2.admVerificacionDeflexiones')->name("verificacion-de-deflexiones");
                Route::view('/aligerados', 'hcalculo.CAV2.admAligerados')->name("aligerados");
                Route::view('/distribucion-del-acero', 'hcalculo.CAV2.admDistribucionDelAcero')->name("distribucion-del-acero");
                Route::view('/vigas-continuas', 'hcalculo.CAV2.admVigasContinuas')->name("vigas-continuas");
                Route::view('/hoja2', 'hcalculo.CAV2.admHoja2')->name("hoja2");
                Route::view('/viga-t', 'hcalculo.adm_vigas_T')->name("viga-t");
            });
        });

        //==================CALCULADORA ASISTENTE (Root, Gerencia, Asistente)//
        // Calculation sheets are available through the active trial/paid coverage
        // checked above. Document-management privileges remain role restricted.
        Route::group([], function () {
            Route::prefix('asistente')->name('asistente.')->group(function () {

                // Memoria de cálculo: portada "Mis memorias" y formulario (MemoriaCalculoController).
                Route::get('/memoria-calculo', [\App\Http\Controllers\MemoriaCalculoController::class, 'portada'])->middleware('role:root|gerencia|asistente')->name('memoria-calculo');
                Route::get('/memoria-calculo/editar', [\App\Http\Controllers\MemoriaCalculoController::class, 'editar'])->middleware('role:root|gerencia|asistente')->name('memoria-calculo.editar');


                // Vigas
                Route::view('/vigas', 'hcalculo.admdesingvigas')->name('vigas');
                Route::view('/vigas-general', 'hcalculo.admvigageneral')->name('vigas-general');

                // Escaleras
                Route::view('/escaleras', 'hcalculo.admDesingEscaleras')->name('escaleras');

                // Losas
                Route::view('/losas-macizas', 'hcalculo.admlosasmacizas')->name('losas-macizas');
                Route::view('/losas-aligeradas', 'hcalculo.admlosasaligeradas')->name('losas-aligeradas');

                // Diseño en madera
                Route::view('/diseno-en-madera', 'hcalculo.diseno_en_madera.flexo_compresion')->name('diseno-en-madera');

                // Muros
                Route::view('/muros-de-contencionv2', 'muros-contencion.index')->name('muros-de-contencionv2');
                Route::view('/muros-de-contencion', 'hcalculo.admMurosContencion')->name('muros-de-contencion');
                Route::view('/muros-de-albanieria', 'hcalculo.admMurosAlbanieria')->name('muros-de-albanieria');

                // Cimiento
                Route::view('/cimiento-corrido', 'hcalculo.admCimientoCorrido')->name('cimiento-corrido');

                // Columnas
                Route::view('/columna-de-acero', 'hcalculo.admdesingcolumnaAcero')->name('columna-de-acero');
                Route::view('/columna', 'hcalculo.admdesingcolumna')->name('columna');
                Route::view('/columna-ii', 'hcalculo.adm_columnaII')->name('columna-ii');

                // Zapata
                Route::view('/zapata-combinada', 'hcalculo.admZapataCombinada')->name('zapata-combinada');
                Route::view('/zapata-conectada', 'hcalculo.admZapataConectada')->name('zapata-conectada');
                Route::view('/zapata-general', 'hcalculo.admdesingZapataGeneral')->name('zapata-general');

                // Placas
                Route::view('/placas-L', 'hcalculo.admdesingPlacasL')->name('placas-L');

                // Cerco
                Route::view('/cerco-perimetrico', 'hcalculo.adm_CercoPerimetrico')->name('cerco-perimetrico');

                // Irregularidades
                Route::view('/irregularidades', 'hcalculo.admIrregularidades')->name('irregularidades');

                // Espectro Sísmico
                Route::view('/espectro-sismico', 'hcalculo.espectro-sismico')->name('espectro-sismico');

                // Diseño en madera
                Route::prefix('diseno-en-madera')->name('diseno-en-madera.')->group(function () {
                    Route::view('/correas', 'hcalculo.admdesingcorreas')->name('correas');
                    Route::view('/flexo-compresion', 'hcalculo.diseno_en_madera.flexo_compresion')->name('flexo-compresion');
                    Route::view('/compresion', 'hcalculo.diseno_en_madera.compresion')->name('compresion');
                    Route::view('/traccion', 'hcalculo.diseno_en_madera.traccion')->name('traccion');
                    Route::view('/flexo-traccion', 'hcalculo.diseno_en_madera.flexo_traccion')->name('flexo-traccion');
                });

                // Diseño en acero
                Route::prefix('diseno-en-acero')->name('diseno-en-acero.')->group(function () {
                    Route::view('/compresion', 'hcalculo.diseno_en_acero.compresion')->name('compresion');
                    Route::view('/traccion', 'hcalculo.diseno_en_acero.traccion')->name('traccion');
                });
            });
        });
    });
    Route::prefix("software")->name("software.")->middleware(\App\Http\Middleware\ProjectDataLock::class)->group(function () {
        Route::view('/analisis-estructural-de-armaduras', 'matlab.admAnalisisEstructuralDeArmaduras')->name("analisis-estructural-de-armaduras");
        Route::view('/predim2', 'etabs.index')->name("etabs2");
        Route::view('/etabs', 'matlab.admAnalisisEstructuralDeArmaduras')->name("etabs");
        // Autoguardado del modelo CAD a la BD (por usuario). Complementa IndexedDB.
        Route::post('/etabs/model/autosave', [\App\Http\Controllers\CadModelController::class, 'autosave'])->name('etabs.model.autosave');
        Route::get('/etabs/model/latest', [\App\Http\Controllers\CadModelController::class, 'latest'])->name('etabs.model.latest');
        // Aprendizaje del agente por uso: correcciones del ingeniero a las decisiones del agente.
        Route::post('/etabs/agente/aprendizaje', [\App\Http\Controllers\AgenteAprendizajeController::class, 'guardar'])->name('etabs.agente.aprendizaje.guardar');
        Route::get('/etabs/agente/aprendizaje', [\App\Http\Controllers\AgenteAprendizajeController::class, 'listar'])->name('etabs.agente.aprendizaje.listar');
        // Qué le falta al agente en este servidor, con los límites de PHP de la web (no los de consola).
        Route::get('/etabs/agente/estado-produccion', fn (\App\Support\DiagnosticoAgente $d) => response()->json(['filas' => $d->revisar()]))
            ->middleware('role_or_permission:root|gerencia')->name('etabs.agente.estado-produccion');
        // Revisores del aprendizaje: config('agente.roles_revisores') o el permiso.
        $revisores = 'role_or_permission:'.implode('|', [...(array) config('agente.roles_revisores', ['root']), 'agente.aprendizaje.aprobar']);
        $revisoresYGerencia = $revisores.'|gerencia';
        // Tablero de progreso del agente (métricas internas + nota del ingeniero).
        Route::get('/etabs/agente/progreso', [\App\Http\Controllers\AgenteProgresoController::class, 'index'])
            ->middleware($revisoresYGerencia)->name('etabs.agente.progreso');
        Route::post('/etabs/agente/progreso/nota', [\App\Http\Controllers\AgenteProgresoController::class, 'guardarNota'])
            ->middleware($revisoresYGerencia)->name('etabs.agente.progreso.nota');
        // Aprendizaje del dibujo con el cliente (correcciones del ingeniero a las láminas, por usuario).
        Route::post('/etabs/agente/aprendizaje/dibujo', [\App\Http\Controllers\AgenteAprendizajeDibujoController::class, 'guardar'])->name('etabs.agente.aprendizaje.dibujo.guardar');
        Route::get('/etabs/agente/aprendizaje/dibujo', [\App\Http\Controllers\AgenteAprendizajeDibujoController::class, 'datos'])->name('etabs.agente.aprendizaje.dibujo.datos');
        Route::delete('/etabs/agente/aprendizaje/dibujo', [\App\Http\Controllers\AgenteAprendizajeDibujoController::class, 'olvidar'])->name('etabs.agente.aprendizaje.dibujo.olvidar');
        Route::post('/etabs/agente/aprendizaje/estilo', [\App\Http\Controllers\AgenteEstiloDespachoController::class, 'guardar'])->name('etabs.agente.aprendizaje.estilo.guardar');
        Route::get('/etabs/agente/aprendizaje/estilo', [\App\Http\Controllers\AgenteEstiloDespachoController::class, 'datos'])->name('etabs.agente.aprendizaje.estilo.datos');
        Route::delete('/etabs/agente/aprendizaje/estilo', [\App\Http\Controllers\AgenteEstiloDespachoController::class, 'olvidar'])->name('etabs.agente.aprendizaje.estilo.olvidar');
        Route::get('/etabs/agente/aprendizaje/pendientes', [\App\Http\Controllers\AgenteAprendizajeController::class, 'pendientes'])
            ->middleware($revisores)->name('etabs.agente.aprendizaje.pendientes');
        // Pedidos de dibujo que el agente no supo hacer: lo que le falta aprender.
        Route::post('/etabs/agente/pedidos', [\App\Http\Controllers\AgentePedidosController::class, 'guardar'])->name('etabs.agente.pedidos.guardar');
        Route::get('/etabs/agente/pedidos', [\App\Http\Controllers\AgentePedidosController::class, 'listar'])
            ->middleware($revisoresYGerencia)->name('etabs.agente.pedidos.listar');
        Route::post('/etabs/agente/aprendizaje/{id}/aprobar', [\App\Http\Controllers\AgenteAprendizajeController::class, 'aprobar'])
            ->middleware($revisores)->name('etabs.agente.aprendizaje.aprobar');
        Route::post('/etabs/agente/aprendizaje/{id}/rechazar', [\App\Http\Controllers\AgenteAprendizajeController::class, 'rechazar'])
            ->middleware($revisores)->name('etabs.agente.aprendizaje.rechazar');
        // Memoria de cálculo del agente: solo root (los demás la ven como «disponible pronto»).
        Route::post('/etabs/agente/memoria-calculo', [\App\Http\Controllers\AgenteMemoriaController::class, 'emitir'])
            ->middleware(['role:root', 'throttle:20,1'])->name('etabs.agente.memoria-calculo');
        // Agente con GPT: el navegador pasa por aquí; la clave queda en el servidor.
        Route::post('/etabs/agente/llm/chat/completions', [\App\Http\Controllers\AgenteLlmController::class, 'chat'])->name('etabs.agente.llm');
        Route::get('/etabs/agente/llm/estado', [\App\Http\Controllers\AgenteLlmController::class, 'estado'])->name('etabs.agente.llm.estado');
        // Biblioteca de detalles del despacho (anónima): solo lectura, por rol (config/agente.php).
        Route::get('/etabs/agente/biblioteca/{tipo}', [\App\Http\Controllers\AgenteBibliotecaController::class, 'mostrar'])
            ->where('tipo', '[a-z_]{1,40}')->name('etabs.agente.biblioteca');
        // Observaciones del ingeniero con fotos (para revisar y entrenar al agente).
        Route::post('/etabs/agente/observaciones', [\App\Http\Controllers\AgenteObservacionesController::class, 'guardar'])->name('etabs.agente.observaciones.guardar');
        Route::get('/etabs/agente/observaciones', [\App\Http\Controllers\AgenteObservacionesController::class, 'listar'])->name('etabs.agente.observaciones.listar');
        Route::get('/etabs/agente/observaciones/foto/{ruta}', [\App\Http\Controllers\AgenteObservacionesController::class, 'foto'])->where('ruta', '.*')->name('etabs.agente.observaciones.foto');
        // Fase 2 — "Mis modelos": listar / abrir / guardar como / renombrar / borrar.
        Route::get('/etabs/models', [\App\Http\Controllers\CadModelController::class, 'index'])->name('etabs.models.index');
        Route::post('/etabs/models', [\App\Http\Controllers\CadModelController::class, 'store'])->name('etabs.models.store');
        Route::get('/etabs/models/{id}', [\App\Http\Controllers\CadModelController::class, 'show'])->whereNumber('id')->name('etabs.models.show');
        Route::put('/etabs/models/{id}', [\App\Http\Controllers\CadModelController::class, 'update'])->whereNumber('id')->name('etabs.models.update');
        Route::delete('/etabs/models/{id}', [\App\Http\Controllers\CadModelController::class, 'destroy'])->whereNumber('id')->name('etabs.models.destroy');
        // Puente CAD -> Memoria de Cálculo/Descriptiva (ver conversación: enviar
        // directo un reporte de diseño -- losa aligerada primero -- en vez de
        // subirlo a mano después). Un solo controlador para ambos destinos.
        Route::post('/memoria-calculo/resolve', [\App\Http\Controllers\MemoriaSyncController::class, 'resolveCalculo'])->name('memoria-calculo.resolve');
        Route::post('/memoria-calculo/{memoriaCalculo}/images', [\App\Http\Controllers\MemoriaSyncController::class, 'storeCalculoImage'])->whereNumber('memoriaCalculo')->name('memoria-calculo.images.store');
        Route::post('/memoria-calculo/{memoriaCalculo}/losa-aligerada', [\App\Http\Controllers\MemoriaSyncController::class, 'replaceLosaAligerada'])->whereNumber('memoriaCalculo')->name('memoria-calculo.losa-aligerada.replace');
        Route::get('/memoria-calculo/by-cad-model/{cadModelId}', [\App\Http\Controllers\MemoriaSyncController::class, 'showCalculoByCadModel'])->whereNumber('cadModelId')->name('memoria-calculo.by-cad-model');
        // Memoria de Cálculo guardada por usuario (máx. config memorias.max_por_usuario):
        // el formulario sube solo lo que cambia, por partes de texto y por imagen.
        Route::middleware('role:root|gerencia|asistente')->controller(\App\Http\Controllers\MemoriaCalculoController::class)->group(function () {
            Route::get('/memorias-calculo', 'index')->name('memoria-calculo.lista');
            Route::post('/memorias-calculo', 'store')->name('memoria-calculo.crear');
            Route::patch('/memorias-calculo/{id}', 'update')->whereNumber('id')->name('memoria-calculo.actualizar');
            Route::delete('/memorias-calculo/{id}', 'destroy')->whereNumber('id')->name('memoria-calculo.eliminar');
            Route::get('/memorias-calculo/{id}/imagenes', 'imagenes')->whereNumber('id')->name('memoria-calculo.imagenes');
            Route::put('/memorias-calculo/{id}/imagenes', 'guardarImagenes')->whereNumber('id')->name('memoria-calculo.imagenes.guardar');
        });
        Route::post('/memoria-descriptiva/resolve', [\App\Http\Controllers\MemoriaSyncController::class, 'resolveDescriptiva'])->name('memoria-descriptiva.resolve');
        Route::post('/memoria-descriptiva/{memoriaDescriptiva}/attachments', [\App\Http\Controllers\MemoriaSyncController::class, 'storeDescriptivaAttachment'])->whereNumber('memoriaDescriptiva')->name('memoria-descriptiva.attachments.store');
        Route::view('/aligerados-v2', 'matlab.admAligeradosGrafico')->name("aligerados-v2");
        Route::view('/aligerados-v1', 'matlab.admFuerzasCortantesGrafico')->name("aligerados-v1");
        Route::view('/cimentacion-v2', 'matlab.admSafecito')->name("cimentacion-v2");
        Route::view('/cimentacion-v1', 'matlab.admZapatasGrafico')->name("cimentacion-v1");
        Route::prefix("suelos")->name("suelos.")->group(function () {
            Route::view('/distribucion-de-esfuerzos', 'matlab.distribucion_de_esfuerzos')->name("distribucion-de-esfuerzos");
        });
        //=============
        Route::view('/anclaje-v1', 'hcalculo.verificaciones.admAnclaje')->name("anclaje-v1");
        Route::view('/base-dinamica-v1', 'hcalculo.verificaciones.admBasesdinamicas')->name("base-dinamica-v1");
        Route::view('/estribo-columna-placa-v1', 'hcalculo.verificaciones.admEstribocolumnaplaca')->name("estribo-columna-placa-v1");
        Route::view('/estribo-placa-v1', 'hcalculo.verificaciones.admEstriboplacas')->name("estribo-placa-v1");
        Route::view('/predim-viga-v1', 'hcalculo.verificaciones.admPredimviga')->name("predim-viga-v1");
        Route::view('/verificacion-viga-v1', 'hcalculo.verificaciones.admVigaverifica')->name("verificacion-viga-v1");


        Route::view('/predimv2', 'predim.predim-new')->name('predimv2');
    });

    //===================RUTA DE LOSAS========================================//
    Route::post('/desingLosa', [DesingLosaController::class, 'losasAligeradas'])->name('desingLosa');
    //===================RUTA DE CIMIENTO CORRIDO=============================//
    Route::post('/cimientocorrido', [CimientoCorridoController::class, 'cimientocorrido'])->name('cimientocorrido');
    //===================RUTA DE COLUMNA======================================//
    Route::post('/columacon', [ColumnaController::class, 'columna'])->name('columacon');
    //===================RUTA DE zapata=======================================//
    Route::post('/zapatacombCon', [ZapatacombinadaController::class, 'zapataCombinada'])->name('zapatacombCon');
    Route::post('/zapataconectadaCon', [ZapataconectadaController::class, 'zapataConectada'])->name('zapataconectadaCon');
    //===================Z general============================================//
    Route::post('/zapataGenCon', [ZapatageneralController::class, 'zapataGeneral'])->name('zapataGenCon');
    //===================RUTAS PARA MUROS DE ALBAÑIERIA=======================//
    Route::post('/malbaCont', [MuroAlbanieriaController::class, 'muroAlbanieria'])->name('malbaCont');
    //===================RUTA DEL PLANO DE MURO DE CONTENCIÓN=================//
    Route::post('/muros-contencion/plano', MuroContencionPlanoController::class)->name('murosContencion.plano');
    //===================RUTAS PARA SAFECITO==================================//
    Route::post('/zapatas2', [OctavePlotController::class, 'graficarZapatas2'])->name('zapatas2');
    //===================RUTAS PARA SUELOS==================================//
    Route::post('/suelos', [OctavePlotController::class, 'calcularSuelos'])->name('suelos');
    //===================OCTAVE===============================================//
    Route::post('/calcularFuerzasArmaduras', [OctavePlotController::class, 'calcularFuerzasArmaduras'])->name('calcularFuerzasArmaduras');
    Route::post('/calcularFuerzasArmaduras3d', [OctavePlotController::class, 'calcularFuerzasArmaduras3d'])->name('calcularFuerzasArmaduras3d');
    Route::post('/fuerzasCortantes', [OctavePlotController::class, 'graficarFC'])->name('fuerzasCortantes');
    Route::post('/aligerados', [OctavePlotController::class, 'graficarAligerados'])->name('aligerados');
    Route::post('/zapatas', [OctavePlotController::class, 'graficarZapatas'])->name('zapatas');
});

require __DIR__ . '/auth.php';

// =============================================
// RUTAS MEMORIA DESCRIPTIVA - VERSIÓN SIMPLE
// =============================================

// Ruta principal del menú
Route::middleware(['auth', 'verified', 'check.subscription', 'role:root|gerencia|asistente'])->group(function () {
Route::get('/calculadora/asistente/memoria-descriptiva', function () {
    return redirect()->to('/calculadora/asistente/memoria-descriptiva/portada');
})->name('calculadora.asistente.memoria-descriptiva');

// Rutas directas SIN grupos anidados
Route::get('/calculadora/asistente/memoria-descriptiva/portada', function () {
    return view('hcalculo.memoria_descriptiva.sections.portada');
})->name('calculadora.asistente.memoria-descriptiva.portada');

Route::get('/calculadora/asistente/memoria-descriptiva/generalidades', function () {
    return view('hcalculo.memoria_descriptiva.sections.generalidades-md');
})->name('calculadora.asistente.memoria-descriptiva.generalidades');

Route::get('/calculadora/asistente/memoria-descriptiva/consideraciones', function () {
    return view('hcalculo.memoria_descriptiva.sections.consideraciones');
})->name('calculadora.asistente.memoria-descriptiva.consideraciones');

Route::get('/calculadora/asistente/memoria-descriptiva/predimensionamiento', function () {
    return view('hcalculo.memoria_descriptiva.sections.predimensionamiento');
})->name('calculadora.asistente.memoria-descriptiva.predimensionamiento');

Route::get('/calculadora/asistente/memoria-descriptiva/demolicion', function () {
    return view('hcalculo.memoria_descriptiva.sections.demolicion');
})->name('calculadora.asistente.memoria-descriptiva.demolicion');
});
// Las rutas públicas storage/profile y storage/firmas se retiraron: no se usaban y servían archivos por nombre sin sesión.

// Resultado de un cálculo en segundo plano. Fuera del límite de 30 cálculos por minuto: preguntar cada
// pocos segundos no es calcular.
Route::get('api/backend/trabajo/{id}', function (string $id) {
    [$status, $body] = \App\Support\TrabajosMotor::leer($id, (int) request()->user()->id);

    return response($body, $status)->header('Content-Type', 'application/json')->header('Cache-Control', 'no-store');
})->middleware(['auth', 'check.subscription', 'throttle:120,1']);

Route::prefix('api/backend')
    ->middleware(['auth', 'check.subscription', 'throttle:30,1,calculation-engine'])
    ->group(function () {

        $jsonPayload = fn () => json_decode(request()->getContent(), true) ?? [];

        // Estado del motor de cálculo en el servidor (instalación, último intento, log) sin SSH.
        // El detalle (rutas y log) solo para root/gerencia.
        Route::get('/motor-estado', function () {
            $u = request()->user();
            $detalle = $u && method_exists($u, 'hasAnyRole') && $u->hasAnyRole(['root', 'gerencia']);

            return response()->json(\App\Support\MotorPython::diagnostico($detalle));
        });

        Route::get('/health', function () {
            [$status, $body] = PythonEngineController::run('health', []);

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::get('/opensees/status', function () {
            [$status, $body] = PythonEngineController::run('opensees-status', []);

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/analyze', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('analyze', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/analyze-3d', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('analyze-3d', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        // Cálculos largos: todos los casos espectrales del modelo en una llamada (un proceso, el modelo
        // viaja una vez) y las fuerzas internas de todo el modelo (gravedad + sismo).
        // Con X-Motor-Async el cálculo corre después de responder y el navegador pregunta por el resultado
        // (GET api/backend/trabajo/{id}): un análisis largo ya no depende del corte del hosting (504).
        $conEspera = function (string $modo) use ($jsonPayload) {
            if (request()->header('X-Motor-Async') === '1') {
                $id = \App\Support\TrabajosMotor::iniciar($modo, $jsonPayload(), (int) request()->user()->id);
                if ($id !== null) {
                    return response()->json(['success' => true, 'trabajo' => $id], 202);
                }
            }
            [$status, $body] = PythonEngineController::run($modo, $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        };
        Route::post('/seismic/analyze-batch', fn () => $conEspera('seismic-analyze-batch'));
        Route::post('/seismic/analyze', fn () => $conEspera('seismic-analyze'));

        Route::post('/seismic/parse-spectrum', function () {
            if (request()->files && request()->hasFile('file')) {
                $file = request()->file('file');
                $payload = [
                    'filename' => $file->getClientOriginalName(),
                    'content_base64' => base64_encode(file_get_contents($file->getRealPath())),
                ];
            } else {
                $payload = json_decode(request()->getContent(), true) ?? [];
            }

            [$status, $body] = PythonEngineController::run('seismic-parse-spectrum', $payload);

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/frame-forces', fn () => $conEspera('frame-forces'));

        Route::post('/column-interaction', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('column-interaction', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        // Todas las columnas en una sola llamada (un proceso del motor, no uno por columna).
        Route::post('/column-interaction-batch', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('column-interaction-batch', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/column-shear-batch', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('column-shear-batch', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/column-shear', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('column-shear', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/wall-interaction', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('wall-interaction', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/seismic/modal', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('seismic-modal', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-combined-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-combined-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-trapezoidal-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-trapezoidal-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-l-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-l-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-poligono-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-poligono-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });

        Route::post('/zapata/shell-poligono-combinada-design', function () use ($jsonPayload) {
            [$status, $body] = PythonEngineController::run('zapata-shell-poligono-combinada-design', $jsonPayload());

            return response($body, $status)->header('Content-Type', 'application/json');
        });
    });
