// Exportar a Excel lo que el ingeniero ve en un diálogo de resultados (diseño de vigas…): cada tabla del
// diálogo va a una hoja, con los valores tal como están en pantalla (lo elegido en los selectores incluido).
// Puro en lo que toca a los datos; ExcelJS se carga solo al exportar.

// Tabla del DOM → {filas, combinadas}: filas de celdas ya extendidas (colspan/rowspan) y las celdas a combinar.
export function tablaDelDom(tabla) {
  const filas = [], combinadas = [], ocupado = new Set();
  const texto = (celda) => {
    const sel = celda.querySelector?.("select");
    if (sel) return (sel.options?.[sel.selectedIndex]?.textContent ?? sel.value ?? "").trim();
    const inp = celda.querySelector?.("input");
    if (inp) return String(inp.value ?? "").trim();
    return String(celda.textContent ?? "").replace(/\s+/g, " ").trim();
  };
  [...tabla.querySelectorAll("tr")].forEach((tr, f) => {
    filas[f] ??= [];
    let c = 0;
    for (const celda of tr.children) {
      if (!/^(TD|TH)$/i.test(celda.tagName)) continue;
      while (ocupado.has(`${f},${c}`)) c++;
      const cs = Math.max(1, Number(celda.getAttribute("colspan")) || 1), rs = Math.max(1, Number(celda.getAttribute("rowspan")) || 1);
      const t = texto(celda), n = t !== "" && /^-?\d+(?:[.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) {
        ocupado.add(`${f + i},${c + j}`);
        (filas[f + i] ??= [])[c + j] = i === 0 && j === 0 ? (n ?? t) : null;
      }
      if (cs > 1 || rs > 1) combinadas.push({f, c, f1: f + rs - 1, c1: c + cs - 1});
      if (/^TH$/i.test(celda.tagName)) (filas[f].encabezados ??= new Set()).add(c);
      c += cs;
    }
  });
  const ancho = Math.max(0, ...filas.map((r) => r.length));
  return {filas: filas.map((r) => Object.assign(Array.from({length: ancho}, (_, i) => r[i] ?? null), {encabezados: r.encabezados ?? new Set()})), combinadas};
}

// Nombre de hoja válido para Excel (31 caracteres, sin []:*?/\) y sin repetir.
export function nombreDeHoja(titulo, usados = new Set()) {
  const base = (String(titulo ?? "").replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || "Tabla").slice(0, 31);
  let nombre = base;
  for (let i = 2; usados.has(nombre.toLowerCase()); i++) nombre = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  usados.add(nombre.toLowerCase());
  return nombre;
}

// hojas: [{titulo, filas, combinadas}] → archivo .xlsx (ArrayBuffer).
export async function libroDeTablas(hojas, {ExcelJS = null, autor = "NovaCad"} = {}) {
  const X = ExcelJS ?? (await import("exceljs")).default;
  const libro = new X.Workbook();
  libro.creator = autor;
  const usados = new Set();
  for (const h of hojas) {
    if (!h.filas?.length) continue;
    const hoja = libro.addWorksheet(nombreDeHoja(h.titulo, usados));
    hoja.addRow([h.titulo]).font = {bold: true, size: 12};
    hoja.addRow([]);
    const base = 3;
    h.filas.forEach((fila, f) => {
      const row = hoja.addRow([...fila]);
      row.eachCell({includeEmpty: true}, (celda, c) => {
        celda.border = {top: {style: "thin"}, left: {style: "thin"}, bottom: {style: "thin"}, right: {style: "thin"}};
        celda.alignment = {vertical: "middle", horizontal: c === 1 ? "left" : "center", wrapText: true};
        if (fila.encabezados?.has(c - 1)) { celda.font = {bold: true}; celda.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FFE5E7EB"}}; }
      });
      void f;
    });
    for (const m of h.combinadas ?? []) hoja.mergeCells(base + m.f, m.c + 1, base + m.f1, m.c1 + 1);
    const ancho = Math.max(...h.filas.map((r) => r.length));
    for (let c = 1; c <= ancho; c++) hoja.getColumn(c).width = c === 1 ? 38 : 14;
  }
  return libro.xlsx.writeBuffer();
}

// Todas las tablas visibles de un diálogo → descarga del .xlsx. Devuelve cuántas tablas exportó.
export async function exportarTablasDelDialogo(raiz, nombreArchivo, opciones = {}) {
  const hojas = [...raiz.querySelectorAll("table")].filter((t) => t.querySelector("tr") && (t.offsetParent !== null || opciones.incluirOcultas)).map((t, i) => {
    // El título es la barra que está justo encima de la tabla (o dentro de su contenedor).
    const caja = t.closest(".rounded-lg") ?? t.parentElement;
    const barra = caja?.querySelector?.(".font-bold, h3, h4, caption");
    const titulo = String(barra?.childNodes?.[0]?.textContent ?? barra?.textContent ?? "").replace(/\s+/g, " ").trim() || `Tabla ${i + 1}`;
    return {titulo, ...tablaDelDom(t)};
  });
  if (!hojas.length) return 0;
  const datos = await libroDeTablas(hojas, opciones);
  const url = URL.createObjectURL(new Blob([datos], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const a = Object.assign(document.createElement("a"), {href: url, download: nombreArchivo});
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return hojas.length;
}
