<script setup lang="ts">
import { ref, shallowRef } from "vue";
import { ChevronLeft, ChevronRight } from "@lucide/vue";

const props = defineProps<{file:File}>();
const table = shallowRef<string[][]>();
const loading = ref(false), error = ref("");
const start = ref(1), size = 25;
const viewport = ref<HTMLDivElement>();

async function toggle(event:Event) {
  if (!(event.currentTarget as HTMLDetailsElement).open || table.value || loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const { readTable } = await import("./sheets");
    table.value = await readTable(props.file);
  } catch {
    error.value = "Could not display the original data.";
  } finally {
    loading.value = false;
  }
}
function move(offset:number) {
  start.value += offset;
  if (viewport.value) viewport.value.scrollTop = 0;
}
</script>

<template>
  <details @toggle="toggle">
    <summary>Original data</summary>
    <p v-if="loading" role="status">Loading…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="table">
      <div class="scroll" ref="viewport">
        <table aria-label="Original data">
          <thead><tr><th>Row</th><th v-for="(header,j) in table[0]" :key="j">{{ header }}</th></tr></thead>
          <tbody><tr v-for="(row,i) in table.slice(start,start+size)" :key="start+i">
            <td>{{ start+i+1 }}</td>
            <td v-for="(_,j) in table[0]" :key="j" :class="{long:(row[j]?.length ?? 0)>24}">{{ row[j] }}</td>
          </tr></tbody>
        </table>
      </div>
      <div class="pager" v-if="table.length-1 > size">
        <button class="icon" aria-label="Previous rows" :disabled="start===1" @click="move(-size)"><ChevronLeft :size="20"/></button>
        <span aria-live="polite">{{ start }}–{{ Math.min(start+size-1,table.length-1) }} / {{ table.length-1 }}</span>
        <button class="icon" aria-label="Next rows" :disabled="start+size>=table.length" @click="move(size)"><ChevronRight :size="20"/></button>
      </div>
    </template>
  </details>
</template>

<style scoped>
th,td { border:0; vertical-align:top; white-space:pre-wrap; overflow-wrap:anywhere }
th:first-child,td:first-child { width:1%; white-space:nowrap }
th:not(:first-child) { min-width:4rem }
td.long { min-width:min(13rem,55vw) }
tr:nth-child(even) { background:#fafafa }
.pager { padding:0 0 16px }
</style>
