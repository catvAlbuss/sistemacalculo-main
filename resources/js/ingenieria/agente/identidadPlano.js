// De qué plano es cada cosa guardada. Los datos del proyecto se guardan por nombre de archivo y el diseño de
// Análisis Estructural en un solo lugar del navegador: sin comprobar el plano, dos DWG con el mismo nombre
// compartían rótulo, vista y cambios, y el acero de un módulo se aplicaba a otro. El plano se reconoce por
// su contenido (módulo escrito y ejes), no por el nombre del archivo.
import {numeroModulo} from "./referenciasProyecto.js";

const EN_COMUN = 0.3; // parte de los ejes que se repite: agregar o renombrar algunos no cambia de plano

export function identidadDelPlano(vistas = []) {
  const modulos = [...new Set(vistas.map((v) => numeroModulo(v.titulo)).filter(Boolean))].sort((a, b) => a - b);
  const ejes = [...new Set(vistas.flatMap((v) => (v.ejes ?? []).map((e) => e.nombre)).filter(Boolean))].sort();
  return modulos.length || ejes.length ? {modulos, ejes} : null;
}

export function identidadDe(ctx) {
  try { const p = ctx.readPlan(); return identidadDelPlano(p.vistas ?? []); } catch { return null; }
}

// Sin identidad en alguno no se puede negar que sea el mismo.
export function mismoPlano(a, b) {
  if (!a || !b) return true;
  if (a.modulos?.length && b.modulos?.length && !a.modulos.some((m) => b.modulos.includes(m))) return false;
  if (a.ejes?.length && b.ejes?.length) return a.ejes.filter((e) => b.ejes.includes(e)).length >= EN_COMUN * Math.min(a.ejes.length, b.ejes.length);
  return true;
}

export const nombreDelPlano = (id) => (id?.modulos?.length ? `módulo ${id.modulos.join(", ")}` : id?.ejes?.length ? `ejes ${id.ejes.slice(0, 6).join(", ")}` : "otro plano");

// Datos guardados antes de llevar identidad: el módulo que dejaron escrito en el rótulo o en la vista pedida.
const moduloDeDatos = (d) => numeroModulo(d?.decisionesAgente?.args?.vista) ?? numeroModulo(d?.proyecto);

// Antes de usar los datos del proyecto: si son de otro plano, se empieza de cero y se avisa.
export function revisarIdentidad(ctx) {
  const id = identidadDe(ctx);
  if (!id || ctx.memoria?.identidadRevisada) return id;
  const datos = ctx.datosProyecto?.() ?? {}, viejo = moduloDeDatos(datos);
  const ajeno = datos.identidadPlano ? !mismoPlano(datos.identidadPlano, id) : Boolean(viejo && id.modulos.length && !id.modulos.includes(viejo));
  if (ajeno) {
    ctx.reiniciarDatosProyecto?.();
    ctx.memoria.avisoIdentidad = `Los datos guardados con este nombre de archivo eran de otro plano (${datos.identidadPlano ? nombreDelPlano(datos.identidadPlano) : `módulo ${viejo}`}): no los usé. Completa los de este plano.`;
  }
  ctx.memoria.identidadRevisada = true;
  if (ajeno || !datos.identidadPlano) ctx.guardarDatosProyecto?.({identidadPlano: id});
  return id;
}

// El rótulo lo escribe el ingeniero: si nombra otro módulo, se avisa (no se cambia solo).
export function avisoRotulo(datos, id) {
  const m = numeroModulo(datos?.proyecto);
  return m && id?.modulos?.length && !id.modulos.includes(m) ? `El rótulo dice «${datos.proyecto}» y el plano es el ${nombreDelPlano(id)}: corrígelo en Datos del proyecto.` : null;
}
