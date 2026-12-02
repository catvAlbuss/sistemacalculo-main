import Swal from "sweetalert2";

// Llamadas al motor de cálculo (/api/backend/...). Tras una actualización del servidor el motor
// Python se reinstala solo (app/Support/MotorPython.php) y mientras tanto responde 503 con
// {instalando: true}: aquí se espera y se reintenta en vez de mostrar un error al ingeniero.
const ESPERA_MS = 20000;
const MAXIMO_MS = 8 * 60 * 1000;

// El aviso va a la ventana abierta (la de «Ejecutando análisis…») para que lo vea el ingeniero;
// sin ventana, a la consola.
const avisoPorDefecto = (texto) => {
  const caja = Swal.isVisible?.() ? Swal.getHtmlContainer?.() : null;
  if (caja) caja.textContent = texto;
  else console.info(texto);
};

export async function fetchMotor(url, opciones = {}, {alEsperar = avisoPorDefecto, esperaMs = ESPERA_MS, maximoMs = MAXIMO_MS, dormir = (ms) => new Promise((r) => setTimeout(r, ms))} = {}) {
  const inicio = Date.now();
  for (;;) {
    const resp = await fetch(url, opciones);
    if (resp.status !== 503) return resp;
    const datos = await resp.clone().json().catch(() => null);
    if (!datos?.instalando || Date.now() - inicio + esperaMs > maximoMs) return resp;
    const min = Math.max(1, Math.round((Date.now() - inicio) / 60000));
    alEsperar(`El motor de cálculo se está instalando en el servidor tras una actualización (${min} min). Reintento solo en ${Math.round(esperaMs / 1000)} s; no cierres esta ventana.`);
    await dormir(esperaMs);
  }
}

// La respuesta del motor como JSON. Cuando el servidor contesta con una página (sesión vencida que
// redirige al login, o el hosting que corta un cálculo largo) el ingeniero veía «Unexpected token '<'»:
// aquí se dice qué pasó y qué hacer. error.sesion / error.tiempo distinguen el caso.
export async function leerRespuestaMotor(res) {
  const texto = await res.text();
  try { return JSON.parse(texto); } catch { /* no es JSON: abajo se explica */ }
  const falla = (mensaje, marca) => Object.assign(new Error(mensaje), {[marca]: true, estado: res.status});
  if (res.status === 401 || res.status === 419 || (res.redirected && /\/login/.test(res.url || "")) || /name="password"|\/login/.test(texto.slice(0, 4000))) {
    throw falla("Tu sesión venció. Guarda el modelo (Archivo ▸ Guardar), recarga la página, inicia sesión y vuelve a analizar.", "sesion");
  }
  if (res.status === 429) throw falla("Demasiados cálculos seguidos. Espera un minuto y vuelve a analizar.", "limite");
  if ([408, 500, 502, 503, 504, 508, 524].includes(res.status) || !texto.trim()) {
    throw falla(`El servidor cortó el cálculo por tiempo (HTTP ${res.status}). El modelo es pesado para el servidor: reduce los modos o analiza un caso a la vez.`, "tiempo");
  }
  throw falla(`El servidor respondió algo inesperado (HTTP ${res.status}). Recarga la página y vuelve a intentar.`, "inesperado");
}

// Un cálculo largo no cabe en una petición: el hosting la corta a los pocos minutos. Se pide con
// X-Motor-Async, el servidor responde 202 {trabajo} y calcula después de responder; aquí se pregunta
// cada pocos segundos hasta que el resultado esté. Si el servidor responde de frente (versión anterior
// o sin dónde guardar el trabajo), esa respuesta es el resultado. Devuelve {status, ok, body}.
export async function pedirConEspera(url, opciones, {urlTrabajo, pedir = fetchMotor, consultar = (u, o) => fetch(u, o), dormir = (ms) => new Promise((r) => setTimeout(r, ms)),
  cadaMs = 3000, maximoMs = 20 * 60 * 1000, alEsperar = avisoPorDefecto} = {}) {
  const res = await pedir(url, urlTrabajo ? {...opciones, headers: {...opciones.headers, "X-Motor-Async": "1"}} : opciones);
  const body = await leerRespuestaMotor(res);
  if (res.status !== 202 || !body?.trabajo || !urlTrabajo) return {status: res.status, ok: res.ok, body};
  const inicio = Date.now();
  for (let fallos = 0; ;) {
    await dormir(cadaMs);
    const seg = Math.round((Date.now() - inicio) / 1000);
    if (Date.now() - inicio > maximoMs) throw Object.assign(new Error(`El cálculo lleva ${Math.round(seg / 60)} min sin terminar. Reduce los modos o los casos y vuelve a analizar.`), {tiempo: true});
    let r, b;
    try {
      r = await consultar(`${urlTrabajo}/${body.trabajo}`, {headers: {Accept: "application/json"}, cache: "no-store", credentials: "same-origin"});
      b = await leerRespuestaMotor(r);
    } catch (error) {
      // Un corte de red o un 5xx suelto mientras se espera no pierde el cálculo: se vuelve a preguntar.
      if (error?.sesion || ++fallos > 5) throw error;
      continue;
    }
    fallos = 0;
    if (r.status === 202) { alEsperar(`Calculando en el servidor… ${seg} s. Puedes esperar con esta ventana abierta.`); continue; }
    return {status: r.status, ok: r.ok, body: b};
  }
}

// Agrupa en UNA petición las llamadas al motor que llegan casi a la vez (el diseño pide la
// interacción y el cortante de todas las columnas en paralelo). En el servidor eran N procesos
// de Python compitiendo por la CPU compartida y recalculando la misma superficie; en lote es
// uno solo, con las cachés reutilizadas. Si la ruta por lotes no existe o falla entera, cada
// llamada va sola por su ruta de siempre.
export function crearLote({urlLote, urlSola, cabeceras = () => ({"Content-Type": "application/json"}), ventanaMs = 25, maximo = 10, pedir = fetchMotor}) {
  let cola = [];
  let reloj = null;
  const sola = async (payload) => {
    const res = await pedir(urlSola, {method: "POST", headers: cabeceras(), cache: "no-store", body: JSON.stringify(payload)});
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.success) throw new Error(body?.error || `HTTP ${res.status}`);
    return body;
  };
  const enviar = async () => {
    const lote = cola.splice(0, maximo);
    reloj = cola.length ? setTimeout(enviar, 0) : null;
    if (lote.length === 1) {
      sola(lote[0].payload).then(lote[0].ok, lote[0].error);
      return;
    }
    let resultados = null;
    let sinMotor = null;
    try {
      const res = await pedir(urlLote, {method: "POST", headers: cabeceras(), cache: "no-store", body: JSON.stringify({items: lote.map((x) => x.payload)})});
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success && Array.isArray(body.results) && body.results.length === lote.length) resultados = body.results;
      else if (res.status === 503) sinMotor = body?.error || "Motor de cálculo no disponible.";
    } catch { /* abajo: una por una */ }
    if (sinMotor) {
      for (const x of lote) x.error(new Error(sinMotor));
      return;
    }
    if (!resultados) {
      // Una tras otra: en paralelo serían N procesos en la CPU compartida justo cuando ya no daba.
      for (const x of lote) await sola(x.payload).then(x.ok, x.error);
      return;
    }
    lote.forEach((x, i) => {
      const r = resultados[i];
      if (r?.success) x.ok(r);
      else x.error(new Error(r?.error || "Error en el motor de cálculo."));
    });
  };
  return (payload) => new Promise((ok, error) => {
    cola.push({payload, ok, error});
    if (!reloj) reloj = setTimeout(enviar, ventanaMs);
  });
}

// Lo común a todos los casos (el modelo) y lo propio de cada uno (espectros, nombre, excentricidad…):
// el modelo viaja una sola vez.
export function separarComun(payloads) {
  const comun = {}, propias = [];
  for (const k of Object.keys(payloads[0] ?? {})) {
    const texto = JSON.stringify(payloads[0][k]);
    if (texto !== undefined && payloads.every((p) => JSON.stringify(p[k]) === texto)) comun[k] = payloads[0][k];
  }
  for (const p of payloads) propias.push(Object.fromEntries(Object.entries(p).filter(([k]) => !(k in comun))));
  return {comun, items: propias};
}

// Analiza los casos espectrales de un modelo en una sola llamada. Devuelve un resultado por payload, en
// el mismo orden ({success: false, error} si ese caso falla). Si la ruta por lotes no está o no responde,
// los casos van de uno en uno; si el motor no está disponible (503) se informa sin repetir la espera.
export async function analizarCasosSismicos(payloads, {urlLote, urlSola, urlTrabajo = null, cabeceras = () => ({"Content-Type": "application/json"}), pedir = fetchMotor, espera = {}}) {
  const enviar = (url, cuerpo) => pedirConEspera(url, {method: "POST", cache: "no-store", headers: cabeceras(), body: JSON.stringify(cuerpo)}, {urlTrabajo, pedir, ...espera});
  if (payloads.length > 1) {
    try {
      const res = await enviar(urlLote, separarComun(payloads)), body = res.body;
      if (res.ok && body?.success && Array.isArray(body.results) && body.results.length === payloads.length) return body.results;
      if (res.status === 503) return payloads.map(() => ({success: false, error: body?.error || "Motor de cálculo no disponible."}));
    } catch (error) {
      // Sesión vencida o límite de pedidos: repetir caso por caso daría lo mismo.
      if (error?.sesion || error?.limite) throw error;
      /* lo demás (también un corte por tiempo del lote): de uno en uno, que cada llamada es más corta */
    }
  }
  const out = [];
  for (const p of payloads) out.push((await enviar(urlSola, p)).body);
  return out;
}
