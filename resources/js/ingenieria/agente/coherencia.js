// Lo que dice el agente lo dice el plano: cada dato del mensaje de plano_estructuras se busca en
// los textos que quedaron dibujados en las láminas. Lo que no aparece no se afirma en el chat: se
// informa como diferencia (y es un error a corregir en el generador, no en el mensaje).

// Texto plano de un MTEXT: sin saltos (\P), formatos ({\f…;}, \L, \l) ni llaves.
export function textoLimpio(t) {
  return String(t ?? "")
    .replace(/\\P/g, " ")
    .replace(/\\[A-Za-z][^;\\{}]*;/g, "")
    .replace(/\\[LlOoKk]/g, "")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 0.60 → "0.60" o ".60"; 2 decimales como los dibuja el despacho.
const numero = (v) => { const t = Number(v).toFixed(2); return `(?:${esc(t)}|${esc(t.replace(/^0/, ""))})`; };

// «0.70» o, si cada zapata lleva su Hz, «0.70 a 1.20».
export const textoHz = (s) => { const x = s.hzs?.length ? s.hzs : [s.hz]; return x.length > 1 ? `${x[0].toFixed(2)} a ${x.at(-1).toFixed(2)}` : x[0].toFixed(2); };

// Afirmaciones verificables del resumen de laminasConPlantilla: {dato, prueba(textos)}.
export function afirmaciones(s) {
  if (!s) return [];
  const lista = [];
  const hay = (dato, re) => lista.push({dato, prueba: (ts) => ts.some((t) => re.test(t))});
  const platea = s.cimentacion === "platea";
  hay(`cimentación con ${s.cimentacion}`, platea ? /PLATEA/i : /ZAPATA/i);
  // Con un solo Hz, en su rótulo; con varios, también vale la columna «h» del cuadro de zapatas.
  const hzs = s.hzs?.length ? s.hzs : Number.isFinite(s.hz) ? [s.hz] : [];
  for (const hz of hzs) hay(`Hz = ${hz.toFixed(2)} m`, new RegExp(`\\bHz\\s*=\\s*${numero(hz)}${hzs.length > 1 ? `|^${numero(hz)}$` : ""}`, "i"));
  if (Number.isFinite(s.df)) hay(`Df = ${s.df.toFixed(2)} m`, new RegExp(`(\\bDf\\s*=\\s*-?\\s*${numero(s.df)}|N\\.?F\\.?Z\\.?\\s*=\\s*-\\s*${numero(s.df)})`, "i"));
  if (s.cimientoCorrido > 0) hay("cimiento corrido", /CIMIENTO\s+CORRIDO/i);
  // Cada losa dibujada con su espesor; las viguetas, la suma de los rótulos de paño de todas.
  const losas = s.losas ?? (s.aligerado ? [s.aligerado] : []);
  for (const l of losas) {
    if (!(l.espesor > 0)) continue;
    const cm = Math.round(l.espesor * 100);
    hay(`${l.titulo ? l.titulo.replace(/^PLANO DE /, "").toLowerCase() : "aligerado"} e=${l.espesor.toFixed(2)} m`, new RegExp(`(\\b[eEhH]\\s*=\\s*${numero(l.espesor)}|\\bE\\s*=\\s*${cm}\\s*CM)`, "i"));
  }
  const total = losas.reduce((acc, l) => acc + (l.viguetas ?? 0), 0);
  if (total > 0) lista.push({dato: `${total} viguetas`, prueba: (ts) => {
    const n = ts.reduce((acc, t) => acc + [...t.matchAll(/\((\d+)\s+VIG(?:UETAS?|\.)\)/gi)].reduce((a, m) => a + Number(m[1]), 0), 0);
    return n === 0 || n === total; // sin rótulos de paño no hay con qué contar
  }});
  // Sin losa: el plano no debe traer planta de aligerado.
  if (!losas.length) lista.push({dato: "techo sin losa (cobertura liviana)", prueba: (ts) => !ts.some((t) => /PLANO DE LOSA ALIGERADA/i.test(t))});
  for (const eje of s.porticos ?? []) hay(`pórtico del eje ${eje}`, new RegExp(`P[OÓ]RTICOS?\\s+(?:DEL\\s+)?EJE\\s+${esc(eje)}(?:\\s|-|$)`, "i"));
  if (s.techo) {
    // El plano puede escribirla entera o con decimales (42.74 % es el 43 % del resumen): se compara el número.
    const pte = s.techo.pendiente * 100;
    lista.push({dato: `techo a dos aguas PTE ${Math.round(pte)}%`, prueba: (ts) => ts.some((t) => [...t.matchAll(/PTE\.?\s*=?\s*(\d+(?:[.,]\d+)?)\s*%/gi)].some((m) => Math.abs(Number(m[1].replace(",", ".")) - pte) <= 0.51))});
    hay(`cumbrera +${s.techo.cumbrera.toFixed(2)}`, new RegExp(`\\+\\s*${numero(s.techo.cumbrera)}`));
  }
  if (Number.isFinite(s.altura)) hay(`${s.techo ? "alero" : "techo"} +${s.altura.toFixed(2)}`, new RegExp(`\\+\\s*${numero(s.altura)}`));
  for (const c of s.columnas ?? []) {
    hay(`columna ${c.tipo}`, new RegExp(`^${esc(c.tipo)}$`));
    if (c.refuerzo) hay(`${c.tipo} ${c.refuerzo}`, new RegExp(esc(String(c.refuerzo).replace(/\s+/g, "")).replace(/Ø|\\\+/g, "\\s*$&\\s*"))); // «8Ø3/4" + 2Ø5/8"», con o sin espacios
  }
  for (const [k, v] of Object.entries(s.sismo ?? {})) {
    if (!["Z", "U", "S", "Tp"].includes(k) || v === undefined || v === null) continue;
    const t = typeof v === "number" ? String(v) : String(v);
    hay(`${k}=${t}`, new RegExp(`\\b${k}\\s*=\\s*${esc(t)}(?:0)?\\b`));
  }
  for (const z of s.niveles > 1 ? s.entrepisos ?? [] : []) hay(`entrepiso NPT +${z.toFixed(2)}`, new RegExp(`\\+\\s*${numero(z)}`));
  return lista;
}

// Decisiones del ingeniero en el chat que se ven en el plano (losa maciza en baños), con los paños
// macizos que el generador dice haber dibujado (por motivo) y los rótulos que quedaron en el plano.
export function afirmacionesDeDecisiones(decisiones = {}, resumen = {}) {
  const lista = [];
  const macizas = {};
  for (const l of resumen?.losas ?? []) for (const [m, n] of Object.entries(l.macizas ?? {})) macizas[m] = (macizas[m] ?? 0) + n;
  // Las que el modelo lleva fuera de las plantas de losa (techo de cisterna): se cuentan, no se callan. Una maciza
  // rotulada que no está en ninguno de los dos sigue saliendo como diferencia.
  const aparte = Object.values(resumen?.macizasAparte ?? {}).reduce((a, n) => a + n, 0);
  const total = Object.values(macizas).reduce((a, n) => a + n, 0) + aparte;
  const rotulos = (ts) => ts.reduce((a, t) => a + (/(LOSA\s+)?MACIZA\s+E\s*=\s*\d/i.test(t) ? 1 : 0), 0);
  if ((resumen?.losas ?? []).length || aparte) lista.push({dato: `${total} paño(s) de losa maciza rotulados`, prueba: (ts) => rotulos(ts) === total});
  if (decisiones.losaMaciza === false) lista.push({dato: "sin losa maciza en baños (lo que decidiste)", prueba: () => !macizas["baños"]});
  if (decisiones.losaMaciza === true) lista.push({dato: "losa maciza en baños (lo que decidiste)", prueba: () => macizas["baños"] > 0});
  return lista;
}

// textos: contenidos de los textos dibujados por el agente. Devuelve {verificados, faltan}.
export function verificarCoherencia(resumen, textos, decisiones = {}) {
  const ts = (textos ?? []).map(textoLimpio).filter(Boolean);
  const verificados = [], faltan = [];
  for (const a of [...afirmaciones(resumen), ...afirmacionesDeDecisiones(decisiones, resumen)]) (a.prueba(ts) ? verificados : faltan).push(a.dato);
  return {verificados, faltan};
}
