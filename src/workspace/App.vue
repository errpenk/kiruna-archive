<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ArrowLeft } from "@lucide/vue";
import Catalogue from "./Catalogue.vue";
import Analysis from "./Analysis.vue";
import { request } from "./api";

const tabs = ["Catalogue", "Text analysis"];
const tab = ref(0);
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
check();
</script>

<template>
  <header><div class="wrap line">
    <a href="/" class="brand">
      <picture>
        <source media="(max-width: 600px)" srcset="/images/brand/kiruna-mark.svg">
        <img src="/images/brand/kiruna-archive-logo.png" alt="Kiruna Archive" width="119">
      </picture>
    </a>
    <a href="/" class="back"><ArrowLeft :size="16" aria-hidden="true"/>Back to archive</a>
  </div></header>
  <main class="wrap" aria-label="Research Workspace">
    <div class="workspace-nav">
      <nav aria-label="Workspace">
        <button v-for="(label,i) in tabs" :key="label" :aria-current="tab === i ? 'page' : undefined" @click="tab = i">{{ label }}</button>
      </nav>
      <span class="status" :class="{online}" role="status" :title="status">{{ status }}</span>
    </div>
    <Catalogue v-show="tab === 0" />
    <Analysis v-show="tab === 1" :online="online" @retry="check" />
  </main>
</template>
