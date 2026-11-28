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
    try {
      const res = await pedir(urlLote, {method: "POST", headers: cabeceras(), cache: "no-store", body: JSON.stringify({items: lote.map((x) => x.payload)})});
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success && Array.isArray(body.results) && body.results.length === lote.length) resultados = body.results;
    } catch { /* abajo: una por una */ }
    if (!resultados) {
      for (const x of lote) sola(x.payload).then(x.ok, x.error);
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
