# Plan para continuar en otra PC (28/11/2026)

## 1. Estado al salir

| Qué | Dónde está |
|---|---|
| Motor Python en producción | **Funcionando.** Instalado por SSH en `~/motor-python/venv` como *envoltorio* (el hosting ya no deja crear `venv`). Las subidas no lo borran. |
| Producción (rama `Emes`, ryaie.com) | `d611226`: instalación del motor que termina, nudos sueltos sin alterar el análisis, Check Model como ETABS, diseño de columnas en lote, planos nuevos. |
| **Sin subir a Emes** (solo en `entrenamiento-90`) | `c8f9a36` espectros de norma E.030 del .e2k + casos solo-X sin sismo fantasma en Y · `b720b08` caché de respuestas por modo |

Los dos commits sin subir están probados en local; **se suben juntos con el paso 3.1** (sin el modo por lotes, la caché no ayuda en el servidor, pero tampoco estorba).

## 2. Preparar la otra PC

1. `git fetch && git checkout entrenamiento-90 && git pull`.
2. `composer install`, `npm install`.
3. Motor local: `cd python-backend && python -m venv venv && venv\Scripts\python -m pip install -r requirements.txt` (Python 3.11; con 3.12+ `numpy==1.24.3` no instala).
4. **Datos privados (no están en Git, copiarlos a mano, nunca subirlos):**
   - `storage/app/private/entrenamiento/` (planos DWG de entrenamiento y su caché),
   - `storage/app/private/agente/biblioteca-publicable/`,
   - el `.e2k` de prueba del usuario: `MODULO 15.e2k` (estaba en Descargas).
5. Comprobar: `php artisan test --filter MotorPython` y
   `node --test tests/agente/*.test.mjs tests/frontend/etabs-*.test.mjs` (la de interfaz a 1480 px ya fallaba antes: no es de estos cambios).

## 3. Siguiente trabajo, en orden

### 3.1 Análisis sísmico en lote (lo que el usuario siente lento) — PRIORIDAD
- **Problema medido** (MODULO 15, 6 casos espectrales): cada caso es una llamada aparte (~13 s en local, más en el servidor) y repite modelo, modal y ~100 estáticos por modo.
- **Ya hecho:** `seismic/cache_modal.py` guarda la respuesta por modo con Sa = 1 (reacciones, pier, torsión) y la escala por el Sa de cada caso. Solo sirve si los casos corren **en el mismo proceso**.
- **Falta:**
  1. Modo `seismic-analyze-batch` en `python-backend/cli_entry.py` (y ruta Flask en `app.py`): `{items: [payload…]}` → `{success, results: [...]}`, corriendo cada caso con la misma validación que `seismic-analyze`. Copiar el patrón de `_run_lote` (columnas).
  2. `PythonEngineController::HTTP_ENDPOINTS` + ruta `/api/backend/seismic/analyze-batch` en `routes/web.php`.
  3. En `resources/js/cad/mixins/analysis/seismic/core.js` (`runSeismicAnalysis`, bucle `for (const rc of runCases)`): armar todos los payloads y enviarlos con `crearLote` (`resources/js/cad/engine/motorBackend.js`), igual que `rcColumnDesign.js`. Ojo: hoy se procesan en serie; mantener el orden de `order`/`byCase`.
  4. Medir: `scratchpad/medir6.py` (o reescribirlo): 6 payloads de `probar-analisis-cad.mjs` con `GUARDAR_LLAMADAS=<carpeta>`, sin y con caché. Esperado: de ~80 s a ~25 s en local.
  5. Pruebas: `python-backend/tests` (regresión a 1e-9) + una prueba del lote como `tests/test_lote_columnas.py`.
- Subir a Emes **con permiso del usuario** (pasos de la sección 5).

### 3.2 Componente vertical (U3) de los casos espectrales
- Hoy se avisa en 5 líneas casi iguales ("Se analizaron con una salvedad"). Mínimo: **agrupar en un solo aviso** (`_seismicCaseWarnings` en `core.js`).
- Completo: dirección Z en el motor (RSA con masas verticales). Medido en C2 de MODULO 01: aporta ~0.4 % del axial; no urgente.

### 3.3 Check Model contra el modelo del usuario
- Correr Check Model en MODULO 15 en ryaie.com después de subir: los 47 "Isolated joint" deben desaparecer o salir como "Unused points" (info). Si salen como puntos sueltos, el análisis viejo de ese modelo estaba afectado (ver `tests/test_nudos_sueltos.py`).

### 3.4 Dibujo / entrenamiento (lo que venía antes)
- Métrica interna de dibujo: 70 % global, 56 % por elemento (`node scripts/agente/evaluar-dibujo.mjs --json=<archivo>`). Lo que falta son decisiones por módulo del ingeniero (no reglas): pedir al ingeniero que califique y pruebe «aprende mi estilo de este plano» con 2–3 planos suyos.
- Planos nuevos: `node scripts/agente/probar-flujo-completo.mjs` (todos los planos, incluidos los sueltos). Hoy: 36 OK, `dc04` reconocido como cuadro de refuerzo, ILO 11 con «columnas de 0.25x0.25 en todos los cruces».

## 4. Cómo verificar en local
- Análisis completo en el navegador real: `npx vite --port 5173 --strictPort` y
  `node scripts/agente/probar-analisis-cad.mjs "<modelo.e2k>" --sin-diseno` (imprime `MOTOR …` con tiempo por llamada; `GUARDAR_LLAMADAS=<carpeta>` guarda los payloads; `DIAG_CHECK=1 … --captura=x.png` revisa la conectividad y el Check Model).
- Láminas en el visor real: `AGENTE_DXF=x.dxf node scripts/agente/probar-laminas.mjs "<arq.dwg>" "primer nivel" x.svg` y `VISOR_DEV=1 node scripts/agente/ver-en-visor.mjs x.dxf <carpeta>`.

## 5. Subir a producción (solo cuando el usuario lo pida)
Paso a paso (un comando combinado lo bloquea el modo automático):
1. `npm run build` en `entrenamiento-90`.
2. `git fetch origin Emes` · `git worktree add <temporal> Emes` · en el worktree: `git merge --ff-only origin/Emes` y `git merge --no-ff entrenamiento-90`.
3. Copiar `public/build` al worktree, verificar el manifiesto, `git add -A public/build`, commit, `git push origin Emes`.
4. En la carpeta principal: `git checkout -- public/build && git clean -fdq public/build` · `git worktree remove <temporal>`.
5. En el servidor el motor no se reinstala (sigue en `~/motor-python`). Si cambia `requirements.txt`: `php artisan motor:instalar --forzar` por SSH. Estado: `/api/backend/motor-estado` (root o gerencia).

## 6. Reglas que no hay que olvidar
- Commits archivo por archivo (`git add <archivo>`), nunca por carpeta: otras sesiones editan el repo.
- Nada de datos de clientes ni DWG en Git ni a proveedores de IA; claves solo en el `.env` del servidor.
- No presentar métricas internas como calidad: la nota que vale es la del ingeniero.
- Verificar láminas en el visor real antes de reportarlas.
