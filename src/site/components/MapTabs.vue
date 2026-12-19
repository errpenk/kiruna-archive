<script setup lang="ts">
type View = 'inside' | 'outside';
defineProps<{view: View}>();
const emit = defineEmits<{change: [view: View]}>();
</script>

<template>
  <button class="map-tab" :class="{on: view === 'inside'}" id="map-tab-inside" data-view="inside" @click="emit('change','inside')">Inside Map</button>
  <button class="map-tab" :class="{on: view === 'outside'}" id="map-tab-outside" data-view="outside" @click="emit('change','outside')">Outside Map</button>
</template>
