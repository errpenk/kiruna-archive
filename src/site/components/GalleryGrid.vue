<script setup lang="ts">
import type { GalleryGroup } from './types';
defineProps<{ groups: GalleryGroup[]; activeYear: string | null }>();
const emit = defineEmits<{ open: [tile: HTMLElement]; jump: [year: string] }>();
function jumpYear(year: string) {
  const group = document.querySelector<HTMLElement>('.gallery-year-group[data-year="' + year + '"]');
  const scroll = document.getElementById('gallery-scroll');
  if (group && scroll) scroll.scrollTo({top: Math.max(0,group.offsetTop - 24), behavior: 'smooth'});
  emit('jump', year);
  document.querySelector('.gallery-rail-node[data-year="' + year + '"]')?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
}
function openTile(event: Event) {
  if (event.currentTarget instanceof HTMLElement) emit('open', event.currentTarget);
}
</script>

<template>
  <teleport to="#gallery-year-rail-nodes">
    <div v-for="group in groups" :key="group.year" class="gallery-rail-node"
      :class="{active:activeYear===group.year}" :data-year="group.year"
      tabindex="0" role="button" :aria-label="'Jump to '+group.label"
      @click="jumpYear(group.year)" @keydown.enter.prevent="jumpYear(group.year)"
      @keydown.space.prevent="jumpYear(group.year)">
      <div class="gallery-rail-dot"></div>
      <div class="gallery-rail-year">{{ group.label }}</div>
    </div>
  </teleport>
  <div v-for="group in groups" :key="group.year" class="gallery-year-group" :data-year="group.year">
    <div class="gallery-year-label">{{ group.label }}</div>
    <div class="gallery-grid">
      <div v-for="item in group.items" :key="item.id" class="gallery-tile"
        :data-gallery-id="item.id" :data-gallery-title="item.title"
        :data-gallery-meta="item.meta" :data-gallery-color="item.color || ''"
        :data-gallery-gradient="item.gradient" :data-gallery-img-url="item.imgUrl || ''"
        tabindex="0" :aria-label="item.title"
        @click="openTile($event)" @keydown.enter.prevent="openTile($event)" @keydown.space.prevent="openTile($event)">
        <div class="gallery-tile-bg" :style="{background:item.gradient}">
          <img v-if="item.imgUrl" class="gallery-tile-image" :src="item.previewUrl" @error.once="($event.target as HTMLImageElement).src=item.imgUrl" alt="" loading="lazy" decoding="async">
        </div>
        <div class="gallery-tile-source-dot" :style="{background:item.color}"></div>
        <div class="gallery-tile-label">
          <div class="gallery-tile-title">{{ item.title }}</div>
          <div class="gallery-tile-meta">{{ item.meta }}</div>
        </div>
      </div>
    </div>
  </div>
</template>
