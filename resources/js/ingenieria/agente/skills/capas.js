// Capas con nombres propios de otro despacho: qué leyó el agente en cada una y cómo corregirlo. Lo que
// el ingeniero confirma se recuerda por nombre de capa: el siguiente plano del mismo dibujante ya entra
// bien. Sin IA: la propuesta sale de la red propia (lectura/capasPorForma.js).
import {PAPELES, papelPorNombre} from "../../lectura/capasPorForma.js";

const CLAVE = "novacad:capasConfirmadas";
const MAXIMO = 400;
let sesion = {}; // respaldo si el navegador no deja guardar

export function capasConfirmadas() {
  try {
    const g = JSON.parse(globalThis.localStorage?.getItem(CLAVE) ?? "null");
    if (g && typeof g === "object") return Object.fromEntries(Object.entries(g).filter(([, p]) => PAPELES.includes(p)));
  } catch { /* sin almacenamiento */ }
  return sesion;
}
function guardar(mapa) {
  sesion = Object.fromEntries(Object.entries(mapa).slice(-MAXIMO));
  try { globalThis.localStorage?.setItem(CLAVE, JSON.stringify(sesion)); } catch { /* queda en la sesión */ }
}

const DICHO = {eje: "ejes", columna: "columnas y placas", muro: "muros", puerta: "puertas", ventana: "ventanas", texto: "textos", cota: "cotas", mueble: "muebles y equipos", piso: "pisos y achurados", proyeccion: "proyecciones", otro: "otra cosa (no se usa)"};
const PALABRAS = [["eje", /\bejes?\b/], ["columna", /\bcolumnas?\b|\bplacas?\b/], ["muro", /\bmuros?\b|\btabiques?\b/], ["puerta", /\bpuertas?\b/], ["ventana", /\bventanas?\b|\bvidrios?\b/], ["texto", /\btextos?\b/],
  ["cota", /\bcotas?\b/], ["mueble", /\bmuebles?\b|\bmobiliario\b|\bequipos?\b|\bsanitarios?\b/], ["piso", /\bpisos?\b|\bachurados?\b/], ["proyeccion", /\bproyecci\w+/], ["otro", /\b(nada|otra cosa|ignora\w*|no (la )?uses)\b/]];
const normal = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const papelDeTexto = (t) => PALABRAS.find(([, re]) => re.test(normal(t)))?.[0] ?? null;

// «la capa CAPA-07 son muebles», «los ejes están en la capa 49», «la capa "A 3" es de muros».
export function capaDelTexto(texto) {
  const t = String(texto ?? "").trim();
  if (t.length > 160 || !/\bcapas?\b/i.test(t) || /^[¿]?\s*(qu[eé]|cu[aá]l|por\s?qu[eé]|c[oó]mo)\b/i.test(t)) return null;
  const fin = /\b(?:est[aá]n?|van|son|es)\s+(?:dibujad[oa]s\s+)?en\s+la\s+capa\s+["«“]?(.+?)["»”]?\s*[.!]?$/i.exec(t);
  if (fin) { const papel = papelDeTexto(t.slice(0, fin.index)); return papel ? {capa: fin[1].trim(), papel} : null; }
  const m = /\bla\s+capa\s+(?:["«“](.+?)["»”]|(.+?))\s+(?:son|es|tiene|contiene|dibuja)\s+(.+)$/i.exec(t);
  const papel = m && papelDeTexto(m[3]);
  return papel ? {capa: (m[1] ?? m[2]).trim(), papel} : null;
}

// Resumen para el chat y para la confirmación de la lectura (vacío si los nombres se entendieron).
export function textoDeCapas(papeles = []) {
  const claves = papeles.filter((p) => ["eje", "columna"].includes(p.papel) && p.confianza < 1);
  if (!claves.length) return "";
  const de = (papel) => claves.filter((p) => p.papel === papel).map((p) => `«${p.capa}»${p.dudosa ? " (dudosa)" : ""}`).join(", ");
  return [["eje", "los ejes"], ["columna", "las columnas"]].filter(([p]) => de(p)).map(([p, n]) => `${n} en ${de(p)}`).join(" y ");
}

export const CAPAS_SKILLS = [{
  name: "capas_plano",
  description: "Capas del plano abierto cuando otro despacho usa nombres propios: sin argumentos dice qué se leyó en cada una; con capa y papel la corrige (y lo recuerda para los próximos planos). Solo con lo que diga el ingeniero.",
  parameters: {type: "object", properties: {
    capa: {type: "string", description: "nombre de la capa, tal como está en el plano"}, papel: {type: "string", enum: PAPELES},
    olvidar: {type: "boolean", description: "borra lo confirmado antes"},
  }},
  async run(args, ctx) {
    const plan = ctx.readPlan(), cuenta = new Map();
    for (const it of plan.itemsArquitectura ?? plan.items) { const c = it.capaOriginal ?? it.capa; cuenta.set(c, (cuenta.get(c) ?? 0) + 1); }
    const releer = () => { delete ctx.memoria.lectura; delete ctx.memoria.estructura; delete ctx.memoria.propuesta; return ctx.readPlan(); };
    if (args.olvidar) { guardar({}); releer(); return {ok: true, mensaje: "Olvidé las capas que me habías confirmado; volví a leer el plano."}; }
    if (args.capa) {
      const capa = [...cuenta.keys()].find((c) => c === args.capa) ?? [...cuenta.keys()].find((c) => normal(c) === normal(args.capa));
      if (!capa) return {ok: false, error: `no hay una capa «${args.capa}» con dibujo en este plano. Las que más tienen: ${[...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c]) => c).join(", ")}`};
      if (!PAPELES.includes(args.papel)) return {ok: false, error: `dime qué hay en la capa «${capa}»: ${PAPELES.map((p) => DICHO[p]).join(", ")}`};
      if (capa === "0") return {ok: false, error: "la capa 0 mezcla de todo y no la puedo asignar a una sola cosa"};
      const {[capa]: _, ...resto} = capasConfirmadas();
      guardar({...resto, [capa]: args.papel});
      const nuevo = releer(), vistas = nuevo.vistas.length;
      return {ok: true, vistas, mensaje: `Listo: la capa «${capa}» se lee como ${DICHO[args.papel]}, en este plano y en los próximos que la usen. Volví a leer: ${vistas ? `${vistas} planta(s) con ejes ${nuevo.vistas[0].ejes.map((e) => e.nombre).join(", ")}` : "todavía no encuentro ejes con su burbuja; dime en qué capa están"}. Las láminas ya dibujadas no cambian hasta que las vuelvas a generar.`};
    }
    const leidas = new Map((plan.papelesDeCapas ?? []).map((p) => [p.capa, p]));
    const filas = [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([c, n]) => {
      const p = leidas.get(c), porNombre = papelPorNombre(c);
      return `- ${c} (${n}): ${p ? `${DICHO[p.papel]}${p.confianza === 1 ? ", confirmado por ti" : `, por su forma (${Math.round(p.confianza * 100)} %)`}` : porNombre ? DICHO[porNombre] : "sin identificar"}`;
    });
    return {ok: true, sinCambios: true, total: cuenta.size, mensaje: `Capas del plano (${cuenta.size}${cuenta.size > 25 ? ", van las 25 con más dibujo" : ""}):\n${filas.join("\n")}\nSi alguna está mal, dime por ejemplo «la capa ${[...cuenta.keys()].find((c) => c !== "0") ?? "X"} son muebles».`};
  },
}];
