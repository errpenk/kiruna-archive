<script setup lang="ts">
import type { Page } from './types';
defineProps<{ active: Page }>();
const emit = defineEmits<{ navigate: [page: Page] }>();
const tabs: Record<Page, string> = {
  home: 'Home', archive: 'Map', timeline2: 'Time', gallery: 'Gallery', discourse: 'Discourse', chat: 'Chat'
};
</script>

<template>
  <div v-for="(label, page) in tabs" :key="page" :id="'ntab-' + page"
       class="ntab" :class="{ on: active === page }" @click="emit('navigate',page)">{{ label }}</div>
</template>
