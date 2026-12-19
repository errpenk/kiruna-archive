<script setup lang="ts">
import type { SearchResult } from './types';
defineProps<{ items: SearchResult[]; query: string; openResult: (item: SearchResult) => void }>();
</script>

<template>
  <div v-if="!items.length" class="srd-empty">No results for "{{ query }}"</div>
  <button v-for="item in items" :key="item.key" type="button" class="srd-item" @click="openResult(item)">
    <span class="srd-dot" :style="{background:item.color}"></span>
    <span class="srd-copy">
      <span class="srd-meta"><span class="srd-yr">{{ item.meta }}</span><span class="srd-source">{{ item.sourceLabel }}</span></span>
      <span class="srd-title">{{ item.title }}</span>
    </span>
  </button>
</template>
