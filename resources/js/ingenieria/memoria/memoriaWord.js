// Pasa la memoria de cálculo (memoriaCalculo.js) a Word. Las figuras son las primitivas de las láminas, no otro dibujo.

const AZUL = "1F3864", GRIS = "D9E2F3", FUENTE = "Arial";
const ANCHO = 9638; // A4 con márgenes de 2 cm, en twips

// Colores de las capas en papel blanco: acero en rojo, el resto en tinta oscura.
const color = (capa) => (/ACERO/.test(capa) ? "#b42318" : /COTAS/.test(capa) ? "#475467" : "#101828");

/** Dibuja un contenido {primitivas, marco} en un lienzo y devuelve {datos (PNG), ancho, alto}; null si no hay lienzo. */
export async function figuraPng(contenido, {ancho = 1800, crear = null} = {}) {
  const ps = contenido?.primitivas ?? [], m = contenido?.marco ?? cajaDe(ps);
  if (!ps.length || !m || !(m.x1 > m.x0) || !(m.y1 > m.y0)) return null;
  const k = Math.min(ancho / (m.x1 - m.x0), 2300 / (m.y1 - m.y0)), W = Math.ceil((m.x1 - m.x0) * k), H = Math.ceil((m.y1 - m.y0) * k);
  const lienzo = crear ? crear(W, H) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), {width: W, height: H}) : null;
  const g = lienzo?.getContext?.("2d");
  if (!g) return null;
  const X = (x) => (x - m.x0) * k, Y = (y) => (m.y1 - y) * k;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.lineWidth = Math.max(1, W / 1200); g.lineJoin = "round";
  for (const p of ps) {
    g.strokeStyle = g.fillStyle = color(p.layer ?? "");
    g.beginPath();
    if (p.type === "line") { g.moveTo(X(p.a[0]), Y(p.a[1])); g.lineTo(X(p.b[0]), Y(p.b[1])); g.stroke(); }
    else if (p.type === "pline") { p.points.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); if (p.closed) g.closePath(); g.stroke(); }
    else if (p.type === "circle") { g.arc(X(p.c[0]), Y(p.c[1]), p.r * k, 0, 2 * Math.PI); if (/ACERO/.test(p.layer)) g.fill(); else g.stroke(); }
    else if (p.type === "arc") { g.arc(X(p.c[0]), Y(p.c[1]), p.r * k, -p.a0, -p.a1, true); g.stroke(); }
    else if (p.type === "hatch" && p.solido) { p.points.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.closePath(); g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1; }
    else if (p.type === "text") {
      const renglones = String(p.value).replace(/%%[cC]/g, "Ø").replace(/\{?\\[A-Za-z][^;\\]*;|\}/g, "").split("\\P"), h = p.h * k;
      g.save(); g.translate(X(p.at[0]), Y(p.at[1])); g.rotate((-(p.rot ?? 0) * Math.PI) / 180);
      g.font = `${h * 1.25}px Arial`; g.textAlign = p.align === "izq" ? "left" : "center"; g.textBaseline = p.align === "izq" ? "alphabetic" : "middle";
      renglones.forEach((t, i) => g.fillText(t, 0, (i - (p.align === "izq" ? 0 : (renglones.length - 1) / 2)) * h * 1.6));
      g.restore();
    }
  }
  const blob = await new Promise((ok) => lienzo.toBlob(ok, "image/png"));
  return blob ? {datos: new Uint8Array(await blob.arrayBuffer()), ancho: W, alto: H} : null;
}
function cajaDe(ps) {
  const pts = ps.flatMap((p) => p.points ?? (p.a && p.b ? [p.a, p.b] : p.c ? [[p.c[0] - p.r, p.c[1] - p.r], [p.c[0] + p.r, p.c[1] + p.r]] : p.at ? [p.at] : []));
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), g = 0.05 * Math.max(Math.max(...xs) - Math.min(...xs), 0.1);
  return {x0: Math.min(...xs) - g, y0: Math.min(...ys) - g, x1: Math.max(...xs) + g, y1: Math.max(...ys) + g};
}

// Ancho de cada columna según lo que lleva: así «4Ø5/8" + 3Ø5/8": 38.35 / 39.77» no se parte en cuatro renglones.
function anchos(cols, filas) {
  const largo = cols.map((c, i) => Math.max(6, Math.min(24, Math.max(...String(c).split(" ").map((x) => x.length + 1), ...filas.map((f) => String(f[i] ?? "").length * 0.85)))));
  const total = largo.reduce((s, x) => s + x, 0), out = largo.map((x) => Math.floor((ANCHO * x) / total));
  out[0] += ANCHO - out.reduce((s, x) => s + x, 0);
  return out;
}

export async function documentoMemoria(memoria, {figuras = {}, folio = null, crearLienzo = null} = {}) {
  const D = await import("docx");
  const {AlignmentType: Al, BorderStyle, WidthType, ShadingType, HeadingLevel} = D;
  const run = (text, o = {}) => new D.TextRun({text: String(text), font: FUENTE, size: 20, ...o});
  const linea = {style: BorderStyle.SINGLE, size: 4, color: "A6A6A6"}, bordes = {top: linea, bottom: linea, left: linea, right: linea};
  const parrafo = (texto, o = {}, r = {}) => new D.Paragraph({spacing: {after: 120}, alignment: Al.JUSTIFIED, ...o, children: [run(texto, r)]});
  const fecha = new Date(memoria.fecha).toLocaleDateString("es-PE", {day: "2-digit", month: "long", year: "numeric"});
  const portada = [
    new D.Paragraph({spacing: {before: 3200, after: 300}, alignment: Al.CENTER, children: [run(memoria.titulo, {bold: true, size: 40, color: AZUL})]}),
    new D.Paragraph({spacing: {after: 900}, alignment: Al.CENTER, children: [run(memoria.proyecto, {bold: true, size: 28})]}),
    new D.Paragraph({spacing: {after: 120}, alignment: Al.CENTER, children: [run(fecha, {size: 22})]}),
    ...(folio ? [new D.Paragraph({spacing: {after: 120}, alignment: Al.CENTER, children: [run(`Folio ${folio}`, {size: 20})]})] : []),
    new D.Paragraph({spacing: {after: 600}, alignment: Al.CENTER, children: [run(`Identificación de la estructura: ${memoria.firma}`, {size: 18, color: "595959"})]}),
    new D.Paragraph({alignment: Al.CENTER, children: [run("PROPUESTA – NO VÁLIDA PARA CONSTRUCCIÓN SIN LA FIRMA DEL INGENIERO RESPONSABLE", {bold: true, size: 20, color: "B42318"})]}),
  ];
  const cuerpo = [];
  let primero = true;
  for (const b of memoria.bloques) {
    if (b.t === "h1") { cuerpo.push(new D.Paragraph({heading: HeadingLevel.HEADING_1, pageBreakBefore: primero, keepNext: true, spacing: {before: 320, after: 140}, children: [run(b.texto, {bold: true, size: 26, color: AZUL})]})); primero = false; }
    else if (b.t === "h2") cuerpo.push(new D.Paragraph({heading: HeadingLevel.HEADING_2, keepNext: true, spacing: {before: 200, after: 100}, children: [run(b.texto, {bold: true, size: 22, color: AZUL})]}));
    else if (b.t === "p") cuerpo.push(parrafo(b.texto));
    else if (b.t === "nota") cuerpo.push(parrafo(b.texto, {}, {italics: true, size: 17, color: "595959"}));
    else if (b.t === "aviso") cuerpo.push(parrafo(b.texto, {border: {left: {style: BorderStyle.SINGLE, size: 18, color: "B54708", space: 8}}, spacing: {before: 120, after: 160}}, {bold: true, size: 19}));
    else if (b.t === "lista") for (const x of b.items) cuerpo.push(new D.Paragraph({bullet: {level: 0}, spacing: {after: 60}, children: [run(x)]}));
    else if (b.t === "tabla") {
      const chico = b.cols.length > 7 ? 13 : b.cols.length > 5 ? 15 : 18, w = anchos(b.cols, b.filas);
      const celda = (v, i, cab) => {
        // «V-101» y «31.23 / 35.76» no se parten entre dos renglones.
        v = String(v ?? "—").replace(/-/g, "\u2011").replace(/ \/ /g, "\u00a0/\u00a0");
        const mal = !cab && i === b.estado && /^NO /.test(v);
        return new D.TableCell({width: {size: w[i], type: WidthType.DXA}, borders: bordes, margins: {top: 40, bottom: 40, left: 60, right: 60}, ...(cab ? {shading: {fill: GRIS, type: ShadingType.CLEAR}} : mal ? {shading: {fill: "FDE4E1", type: ShadingType.CLEAR}} : {}),
          children: [new D.Paragraph({alignment: i === 0 ? Al.LEFT : Al.CENTER, children: [run(v, {size: chico, bold: cab || mal, ...(mal ? {color: "B42318"} : {})})]})]});
      };
      cuerpo.push(new D.Paragraph({keepNext: true, spacing: {before: 160, after: 80}, children: [run(b.titulo, {bold: true, size: 19})]}));
      cuerpo.push(new D.Table({width: {size: ANCHO, type: WidthType.DXA}, columnWidths: w, rows: [new D.TableRow({tableHeader: true, cantSplit: true, children: b.cols.map((c, i) => celda(c, i, true))}),
        ...b.filas.map((f) => new D.TableRow({cantSplit: true, children: b.cols.map((_, i) => celda(String(f[i] ?? "—"), i, false))}))]}));
      cuerpo.push(new D.Paragraph({spacing: {after: 120}, children: []}));
    } else if (b.t === "figura") {
      const f = await figuraPng(figuras[b.clave], {crear: crearLienzo}).catch(() => null);
      if (!f) continue;
      const k = Math.min(640 / f.ancho, 800 / f.alto);
      cuerpo.push(new D.Paragraph({alignment: Al.CENTER, keepNext: true, spacing: {before: 120}, children: [new D.ImageRun({type: "png", data: f.datos, transformation: {width: Math.round(f.ancho * k), height: Math.round(f.alto * k)}})]}));
      cuerpo.push(new D.Paragraph({alignment: Al.CENTER, spacing: {after: 160}, children: [run(b.titulo, {italics: true, size: 17})]}));
    } else if (b.t === "firma") {
      cuerpo.push(new D.Paragraph({spacing: {before: 1400}, alignment: Al.CENTER, children: [run("______________________________________")]}));
      cuerpo.push(new D.Paragraph({alignment: Al.CENTER, children: [run(b.nombre ?? "Ingeniero civil responsable", {bold: true})]}));
      cuerpo.push(new D.Paragraph({alignment: Al.CENTER, children: [run(`CIP ${b.cip ?? "____________"}`)]}));
    }
  }
  const pie = new D.Footer({children: [new D.Paragraph({alignment: Al.CENTER, children: [run(`${memoria.proyecto} · ${memoria.firma} · Página `, {size: 15, color: "7F7F7F"}), new D.TextRun({children: [D.PageNumber.CURRENT], font: FUENTE, size: 15, color: "7F7F7F"})]})]});
  return new D.Document({creator: "NovaCad", title: memoria.titulo, sections: [{properties: {titlePage: true, page: {size: {width: 11906, height: 16838}, margin: {top: 1134, bottom: 1134, left: 1134, right: 1134}}}, footers: {default: pie}, children: [...portada, ...cuerpo]}]});
}

/** En el navegador descarga el .docx; fuera de él devuelve los datos. */
export async function descargarMemoria(memoria, nombre, opciones = {}) {
  const {Packer} = await import("docx"), doc = await documentoMemoria(memoria, opciones);
  if (typeof document === "undefined") return Packer.toBuffer(doc);
  const url = URL.createObjectURL(await Packer.toBlob(doc)), a = Object.assign(document.createElement("a"), {href: url, download: nombre});
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
