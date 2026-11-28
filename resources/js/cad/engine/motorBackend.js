// Llamadas al motor de cálculo (/api/backend/...). Tras una actualización del servidor el motor
// Python se reinstala solo (app/Support/MotorPython.php) y mientras tanto responde 503 con
// {instalando: true}: aquí se espera y se reintenta en vez de mostrar un error al ingeniero.
const ESPERA_MS = 20000;
const MAXIMO_MS = 8 * 60 * 1000;

const avisoPorDefecto = (texto) => {
  const Swal = globalThis.Swal;
  const caja = Swal?.isVisible?.() ? Swal.getHtmlContainer?.() : null;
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
