<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { readPosition, savePosition } from "../visit-position";
import { ArrowLeft } from "@lucide/vue";
import Catalogue from "./Catalogue.vue";
import Analysis from "./Analysis.vue";
import { request } from "./api";

const tabs = ["Catalogue", "Sentiment analysis"];
const archivePath = ref(readPosition("archive")?.path ?? "/");
const previous = readPosition("workplace");
const tab = ref(previous?.path === "analysis" ? 1 : 0);
window.addEventListener("pagehide", () => {
  savePosition("workplace", tab.value ? "analysis" : "catalogue", window.scrollY);
});
window.addEventListener("pageshow", () => {
  archivePath.value = readPosition("archive")?.path ?? "/";
});
function restoreScroll(section: string) {
  if (previous?.path === section && previous.top) nextTick(() => window.scrollTo(0, previous.top));
}

function returnToArchive(event: MouseEvent) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // Reuse live views (including Chat) only when the previous entry is the exact archive URL.
  const nav = (window as Window & {navigation?: {
    currentEntry: {index:number}; entries(): {url:string}[];
  }}).navigation;
  if (nav && nav.entries()[nav.currentEntry.index - 1]?.url === new URL(archivePath.value, location.origin).href) {
    event.preventDefault();
    history.back();
  }
}
const online = ref<boolean>();
const status = computed(() => online.value === undefined ? "Checking service" : online.value ? "Analysis online" : "Analysis offline");
async function check() {
  online.value = undefined;
  try { online.value = (await request<{research:boolean}>("status")).research; }
  catch { online.value = false; }
}
watch(tab, value => {
  if (value === 1 && !online.value) check();
});
check().then(() => { if (tab.value === 1) restoreScroll("analysis"); });
</script>

<template>
  <header><div class="wrap line">
    <a :href="archivePath" class="brand" @click="returnToArchive">
      <picture>
        <source media="(max-width: 600px)" srcset="/images/brand/kiruna-mark.svg">
        <img src="/images/brand/kiruna-archive-logo.png" alt="Kiruna Archive" width="119">
      </picture>
    </a>
    <a :href="archivePath" class="back" @click="returnToArchive"><ArrowLeft :size="16" aria-hidden="true"/>Back to archive</a>
  </div></header>
  <main class="wrap" aria-label="Workplace">
    <div class="workspace-nav">
      <nav aria-label="Workplace">
        <button v-for="(label,i) in tabs" :key="label" :aria-current="tab === i ? 'page' : undefined" @click="tab = i">{{ label }}</button>
      </nav>
      <span class="status" :class="{online}" role="status" :title="status">{{ status }}</span>
    </div>
    <Catalogue v-show="tab === 0" @ready="tab === 0 && restoreScroll('catalogue')" />
    <Analysis v-show="tab === 1" :online="online" @retry="check" />
  </main>
</template>
