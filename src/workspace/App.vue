<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { followBrandLink } from "../brand-navigation";
import { readPosition, savePosition } from "../visit-position";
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
  // Reuse live views (including Chat) only when the previous entry is the exact archive URL.
  const nav = (window as Window & {navigation?: {
    currentEntry: {index:number}; entries(): {url:string}[];
  }}).navigation;
  // Embedded views share their parent's history. Follow the link in that frame.
  const goBack = window === window.top && nav?.entries()[nav.currentEntry.index - 1]?.url === new URL(archivePath.value, location.origin).href;
  followBrandLink(event, goBack);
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
  <header class="workplace-header">
    <span class="workplace-identity">
      <span class="brand-name">
        <img class="workplace-brand" src="/images/brand/workplace.svg" alt="Workplace">
      </span>
    </span>
    <a :href="archivePath" class="back" aria-label="Back to archive" @click="returnToArchive">
      <span class="brand-action">
        <span class="brand-destination">Back to archive</span>
        <img class="archive-symbol" src="/images/brand/kiruna-mark.svg" alt="">
      </span>
    </a>
  </header>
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
