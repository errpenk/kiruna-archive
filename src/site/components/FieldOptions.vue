<script setup lang="ts">
import type { Fields } from '../../../lib/records.d.mts';
defineProps<{fields: Fields; selected: string}>();
const emit = defineEmits<{choose: [field: string]}>();
</script>

<template>
  <div class="yf-option" :class="{selected: selected === 'All'}" role="option" @click="emit('choose', 'All')">
    <span class="yf-opt-dot" style="background:var(--g4)"></span><span>All fields</span>
  </div>
  <div v-for="(field,name) in fields" :key="name" class="yf-option" :class="{selected: selected === name}"
       role="option" @click="emit('choose', String(name))">
    <span class="yf-opt-dot" :style="{background: field.color}"></span><span>{{ name }}</span>
  </div>
</template>
