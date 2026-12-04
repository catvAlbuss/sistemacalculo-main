// utils/optimizarImagen.js - Achica las imágenes de la Memoria de Cálculo antes de guardarlas
//
// Una captura de pantalla o foto suele llegar en 1–5 MB. Para el Word basta
// con 2000 px en el lado mayor (≈ 25 cm a 200 ppp, más que el ancho útil de
// la hoja). Se prueba JPEG y PNG y se queda el más liviano: JPEG gana en
// fotos y capturas con degradados, PNG en planos y gráficos de líneas. Las
// transparencias se pintan sobre blanco, que es el fondo de la hoja. Si no se
// ahorra al menos un 10 %, se deja la imagen original.

export const LADO_MAXIMO = 2000;
export const CALIDAD_JPEG = 0.85;
// Por debajo de esto (caracteres del data URI, ≈ 260 KB) no vale la pena recomprimir.
export const UMBRAL_CARACTERES = 350_000;

function cargar(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("imagen ilegible"));
    img.src = src;
  });
}

/**
 * @param {string} dataUrl data:image/...;base64,...
 * @returns {Promise<string>} la versión más liviana (o la misma si no conviene)
 */
export async function optimizarImagen(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return dataUrl;
  if (dataUrl.length <= UMBRAL_CARACTERES) return dataUrl;
  if (typeof document === "undefined") return dataUrl;

  let img;
  try {
    img = await cargar(dataUrl);
  } catch {
    return dataUrl;
  }
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return dataUrl;

  const escala = Math.min(1, LADO_MAXIMO / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * escala));
  canvas.height = Math.max(1, Math.round(h * escala));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const candidatas = [canvas.toDataURL("image/jpeg", CALIDAD_JPEG)];
  // PNG solo si la original ya era PNG (planos, gráficos): en fotos nunca gana.
  if (dataUrl.startsWith("data:image/png")) candidatas.push(canvas.toDataURL("image/png"));
  const mejor = candidatas.reduce((a, b) => (b.length < a.length ? b : a));

  return mejor.length < dataUrl.length * 0.9 ? mejor : dataUrl;
}
