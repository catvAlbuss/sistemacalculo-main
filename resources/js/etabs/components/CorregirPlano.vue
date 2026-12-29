<template>
  <form class="cp" @submit.prevent="aplicar">
    <div class="cp-grupos" role="group" aria-label="Qué corregir">
      <button v-for="g in grupos" :key="g.id" type="button" :aria-pressed="g.id === grupo?.id" @click="elegirGrupo(g.id)">{{ g.titulo }}</button>
    </div>
    <div class="cp-fila">
      <label>Elemento
        <select v-model="elementoId"><option v-for="e in grupo?.elementos ?? []" :key="e.id" :value="e.id">{{ e.texto }}</option></select>
      </label>
      <label>Valor nuevo
        <select v-if="elemento?.pedir === 'opcion'" v-model="valor"><option value="" disabled>Elige…</option><option v-for="o in elemento.opciones" :key="o" :value="o">{{ o }}</option></select>
        <input v-else v-model="valor" type="text" :placeholder="elemento?.ejemplo" autocomplete="off" />
      </label>
    </div>
    <p class="cp-pie">
      <span v-if="error" class="cp-error" role="alert">{{ error }}</span>
      <span v-else>{{ elemento?.actual ? `Ahora en el plano: ${elemento.actual}` : "Se aplica directo al plano, sin usar la IA." }}</span>
      <button type="submit" class="cp-aplicar" :disabled="ocupado || !valor">Aplicar al plano</button>
    </p>
  </form>
</template>

<script setup>
import {computed, ref, watch} from "vue";
import {errorDeCorreccion} from "../../ingenieria/agente/correccionesPanel.js";

const props = defineProps({grupos: {type: Array, required: true}, ocupado: Boolean});
const emit = defineEmits(["aplicar"]);
const grupoId = ref(props.grupos[0]?.id ?? ""), elementoId = ref(props.grupos[0]?.elementos[0]?.id ?? ""), valor = ref(""), error = ref("");
const grupo = computed(() => props.grupos.find((g) => g.id === grupoId.value) ?? props.grupos[0]);
const elemento = computed(() => grupo.value?.elementos.find((e) => e.id === elementoId.value) ?? grupo.value?.elementos[0]);
function elegirGrupo(id) { grupoId.value = id; elementoId.value = grupo.value?.elementos[0]?.id ?? ""; }
watch(elementoId, () => { valor.value = ""; error.value = ""; });
watch(valor, () => { error.value = ""; });
function aplicar() {
  if (!elemento.value) return;
  error.value = errorDeCorreccion(elemento.value, valor.value) ?? "";
  if (error.value) return;
  emit("aplicar", elemento.value.armar(valor.value.trim()));
  valor.value = "";
}
</script>

<style scoped>
.cp { display:grid;gap:10px;padding:12px;border:1px solid var(--pr-line);border-radius:10px;background:var(--pr-soft);font-size:12.5px; }
.cp-grupos { display:flex;flex-wrap:wrap;gap:6px; }
.cp-grupos button { padding:5px 10px;border:1px solid var(--pr-line);border-radius:8px;background:var(--pr-panel);color:var(--pr-text);font:inherit;font-size:12px;cursor:pointer; }
.cp-grupos button[aria-pressed="true"] { border-color:var(--ag-a);background:color-mix(in srgb,var(--ag-a) 16%,var(--pr-panel));font-weight:600; }
.cp-fila { display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:10px; }
.cp-fila label { display:grid;gap:4px;min-width:0;color:var(--pr-muted);font-size:11.5px; }
.cp-fila :is(select,input) { width:100%;height:34px;box-sizing:border-box;padding:0 8px;border:1px solid var(--pr-line);border-radius:8px;background:var(--pr-panel);color:var(--pr-text);font:inherit;font-size:13px; }
.cp :is(button,select,input):focus-visible { outline:2px solid var(--ag-a);outline-offset:2px; }
.cp-pie { display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;color:var(--pr-muted);line-height:1.35; }
.cp-error { color:#ef4444; }
.cp-aplicar { flex:none;height:34px;padding:0 14px;border:0;border-radius:8px;background:var(--ag-a);color:#fff;font:inherit;font-weight:600;cursor:pointer; }
.cp-aplicar:disabled { opacity:.5;cursor:default; }
</style>
