// Índice espacial por rejilla para cajas {x0, y0, x1, y1}. Revisar «ningún texto encima de otro»
// comparando cada texto con todos era cuadrático: en un plano grande (≈10 000 textos) generar las
// láminas tardaba 104 s y la pestaña dejaba de responder («La página no responde»). Con la rejilla
// cada caja solo se compara con las de sus celdas: mismos resultados (solo se descartan pares que no
// pueden tocarse), en una fracción del tiempo.

// Tamaño de celda: el doble de la mediana del lado mayor de las cajas (las de la muestra).
export function celdaPara(cajas, minimo = 1e-6) {
  const lados = cajas.slice(0, 400).map((c) => Math.max(c.x1 - c.x0, c.y1 - c.y0)).filter((v) => v > 0).sort((a, b) => a - b);
  return Math.max(minimo, 2 * (lados[Math.floor(lados.length / 2)] ?? 1));
}

export function crearIndice(celda = 1) {
  const celdas = new Map();
  let consulta = 0;
  // Clave numérica (más rápida que "i,j" en un Map): única mientras |j| < 2^20 celdas, de sobra.
  const clave = (i, j) => i * 2097152 + j;
  const rango = (c, m) => [Math.floor((c.x0 - m) / celda), Math.floor((c.y0 - m) / celda), Math.floor((c.x1 + m) / celda), Math.floor((c.y1 + m) / celda)];
  let n = 0;
  return {
    get tamano() { return n; },
    // margen: lo que la caja puede crecer al compararla (holguras, colas y acentos de las letras).
    agregar(caja, dato = caja, margen = 0) {
      const [i0, j0, i1, j1] = rango(caja, margen);
      const item = {caja, dato, id: n++};
      // Una caja enorme (un MTEXT de párrafo) en muchas celdas: tope para no recorrer miles.
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4096) { (celdas.get("*") ?? celdas.set("*", []).get("*")).push(item); return; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = clave(i, j); const l = celdas.get(k); if (l) l.push(item); else celdas.set(k, [item]); }
    },
    // ¿Algún ítem cerca cumple pred? Corta en el primero y no arma listas (es lo que se llama miles de
    // veces al buscar el hueco de un rótulo).
    alguno(caja, margen, pred) {
      const marca = ++consulta;
      const ver = (l) => { if (l) for (const it of l) { if (it.marca === marca) continue; it.marca = marca; if (pred(it)) return true; } return false; };
      if (ver(celdas.get("*"))) return true;
      const [i0, j0, i1, j1] = rango(caja, margen);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4096) { for (const l of celdas.values()) if (ver(l)) return true; return false; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (ver(celdas.get(clave(i, j)))) return true;
      return false;
    },
    // Ítems cuyas celdas tocan la caja (ampliada en margen); cada uno una sola vez.
    cerca(caja, margen = 0) {
      const [i0, j0, i1, j1] = rango(caja, margen), vistos = new Set(), out = [];
      const tomar = (l) => { for (const it of l ?? []) if (!vistos.has(it.id)) { vistos.add(it.id); out.push(it); } };
      tomar(celdas.get("*"));
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4096) { for (const l of celdas.values()) tomar(l); return out; }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) tomar(celdas.get(clave(i, j)));
      return out;
    },
  };
}

// Pares (i < j) de cajas que pueden tocarse con el margen de cada una (margen(caja) → número).
export function paresCercanos(cajas, margen = () => 0) {
  const indice = crearIndice(celdaPara(cajas.filter(Boolean)));
  cajas.forEach((c, i) => { if (c) indice.agregar(c, i, margen(c)); });
  const pares = [];
  cajas.forEach((c, i) => {
    if (!c) return;
    for (const it of indice.cerca(c, margen(c))) if (it.dato > i) pares.push([i, it.dato]);
  });
  return pares;
}

// Índice que se actualiza solo: para listas que crecen con push (lo ya colocado en una lámina).
// Se guarda por arreglo; si el arreglo se achicó o cambió, se rehace.
const porLista = new WeakMap();
export function indiceDeLista(lista, cajaDe = (x) => x, margen = () => 0) {
  let r = porLista.get(lista);
  if (!r || r.n > lista.length || r.cajaDe !== cajaDe) {
    const cajas = lista.map(cajaDe).filter(Boolean);
    r = {indice: crearIndice(celdaPara(cajas.length ? cajas : [{x0: 0, y0: 0, x1: 1, y1: 1}])), n: 0, cajaDe};
    porLista.set(lista, r);
  }
  for (; r.n < lista.length; r.n++) { const c = cajaDe(lista[r.n]); if (c) r.indice.agregar(c, lista[r.n], margen(c)); }
  return r.indice;
}
