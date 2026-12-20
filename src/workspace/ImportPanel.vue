<script setup lang="ts">
import { ref } from "vue";
import { RotateCcw } from "@lucide/vue";
import SheetGuide from "./SheetGuide.vue";

const props = defineProps<{
  catalogue?: boolean;
  busy: boolean;
  selection?: string;
  canReset: boolean;
}>();
const emit = defineEmits<{ choose: [files: File[]]; example: []; reset: [] }>();
const input = ref<HTMLInputElement>();

function select(files?: FileList | null) {
  if (!files?.length || props.busy) return;
  const selected = Array.from(files);
  if (input.value) input.value.value = "";
  emit("choose", selected);
}
</script>

<template>
  <div class="drop" @dragover.prevent @drop.stop.prevent="select($event.dataTransfer?.files)">
    <SheetGuide v-if="!selection" :catalogue="catalogue" />
    <h2>{{ selection || 'Drop CSV / XLSX here' }}</h2>
    <div v-if="!selection" class="drop-instructions">
      <template v-if="catalogue">
        <p>Each row needs a name and a year. <span>Use a year from 1800 to 2199.</span></p>
        <p>Include latitude and longitude for Inside Map. <span>Leave both blank for Outside Map.</span></p>
      </template>
      <template v-else>
        <p>Include one text column with any name. <span>Put each post or comment on its own row.</span></p>
        <p>The server processes your file in memory. <span>It does not save your file or results.</span></p>
      </template>
      <p>Up to 2 MiB and 2,000 rows per import · First worksheet only</p>
    </div>
    <input hidden ref="input" type="file" accept=".csv,.xlsx" :multiple="catalogue" @change="select(input?.files)">
    <div class="drop-actions">
      <button :disabled="busy" @click="input?.click()">Import</button>
      <button :disabled="busy" @click="emit('example')">Example</button>
      <button class="icon" :aria-label="catalogue ? 'Reset import' : 'Reset analysis'" title="Reset"
              :disabled="busy || !canReset" @click="emit('reset')">
        <RotateCcw :size="18" aria-hidden="true"/>
      </button>
    </div>
  </div>
</template>
