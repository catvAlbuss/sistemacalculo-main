// Portada "Mis memorias" (MemoriaCalculoController::portada): las memorias de
// cálculo del usuario con su avance, para abrir, crear o eliminar. El
// formulario está en index-refactored.js (ruta .../memoria-calculo/editar).
import { Alpine } from "../../../../vendor/livewire/livewire/dist/livewire.esm";
import { crearApi } from "./utils/sincronizacion.js";
import { borrarBorrador, claveBorrador } from "./utils/autoguardado.js";

const api = crearApi();

function memoriasPortada() {
  const datos = { lista: [], maximo: 5, aviso: null, urlEditar: "", ...(window.RZ_MEMORIAS_PORTADA || {}) };
  const usuario = window.RZ_AUTH_USER_ID;

  return {
    lista: datos.lista || [],
    maximo: datos.maximo || 5,
    aviso: datos.aviso || null,
    error: null,
    eliminando: null,
    borradorNueva: null,

    init() {
      this.borradorNueva = this.leerBorradorNueva();
    },

    /** Memoria nueva escrita en este navegador que aún no llegó al servidor (sin conexión o al llegar al límite). */
    leerBorradorNueva() {
      try {
        const b = JSON.parse(localStorage.getItem(`${claveBorrador(usuario, "nueva")}:texto`) || "null");
        if (!b || b.editado === false) return null;
        return { nombre: (b.cover?.project || "").trim() || "Memoria sin nombre", savedAt: b.savedAt || null };
      } catch (e) {
        return null;
      }
    },

    get puedeCrear() { return this.lista.length < this.maximo; },

    urlAbrir(id) { return `${datos.urlEditar}?memoria=${encodeURIComponent(id)}`; },
    get urlNueva() { return `${datos.urlEditar}?nueva=1`; },

    fecha(iso) {
      return iso ? new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    },

    claseBarra(p) { return p >= 100 ? "bg-green-500" : p >= 50 ? "bg-blue-600" : "bg-amber-500"; },

    async confirmar(titulo, texto, boton) {
      if (window.Swal) {
        const r = await window.Swal.fire({ title: titulo, text: texto, icon: "warning", showCancelButton: true,
          confirmButtonText: boton, cancelButtonText: "Cancelar", confirmButtonColor: "#DC2626" });
        return r.isConfirmed;
      }
      return window.confirm(`${titulo}\n\n${texto}`);
    },

    avisar(titulo, texto) {
      if (window.Swal) window.Swal.fire({ title: titulo, text: texto, icon: "info" });
      else window.alert(`${titulo}\n\n${texto}`);
    },

    nueva() {
      if (!this.puedeCrear) {
        this.avisar("Límite de memorias", `Ya tiene ${this.maximo} memorias guardadas, el máximo por usuario. Elimine una para crear otra.`);
        return;
      }
      window.location.href = this.urlNueva;
    },

    /** Elimina la memoria del servidor con todo su texto e imágenes, y su borrador en este navegador. */
    async eliminar(m) {
      const ok = await this.confirmar("¿Eliminar esta memoria?",
        `Se eliminará «${m.nombre}» con todo su texto e imágenes, del servidor y de este navegador. No se puede deshacer. Exporte antes a Word si lo necesita.`,
        "Sí, eliminar");
      if (!ok) return;
      this.eliminando = m.id;
      this.error = null;
      try {
        const r = await api.eliminar(m.id);
        await borrarBorrador({ usuario, ambito: `m${m.id}` });
        this.lista = r.lista || this.lista.filter((x) => x.id !== m.id);
        if (r.maximo) this.maximo = r.maximo;
      } catch (err) {
        this.error = err?.message || "No se pudo eliminar la memoria.";
      } finally {
        this.eliminando = null;
      }
    },

    async descartarBorradorNueva() {
      const ok = await this.confirmar("¿Descartar este borrador?",
        "Nunca llegó al servidor: se borrará lo escrito en este navegador.", "Sí, descartar");
      if (!ok) return;
      await borrarBorrador({ usuario, ambito: "nueva" });
      this.borradorNueva = null;
    },
  };
}

Alpine.data("memoriasPortada", memoriasPortada);
