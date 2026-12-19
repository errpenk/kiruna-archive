<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ArrowLeft } from "@lucide/vue";
import Catalogue from "./Catalogue.vue";
import Analysis from "./Analysis.vue";
import Report from "./Report.vue";
import { request, type Study } from "./api";

const tabs = ["Catalogue", "Text analysis", "Saved studies"];
const tab = ref(0);
const online = ref<boolean>();
const status = computed(() => online.value === undefined ? "Checking service" : online.value ? "Analysis online" : "Analysis offline");
const studies = ref<Study[]>([]);
const current = ref<Study>();
const error = ref("");

async function check() {
  online.value = undefined;
  try { online.value = (await request<{research:boolean}>("status")).research; }
  catch { online.value = false; }
}
async function refresh() {
  error.value = "";
  try {
    studies.value = await request<Study[]>("studies");
    current.value = studies.value.find(s => s.id === current.value?.id) || studies.value[0];
  } catch (e) { error.value = String(e); }
}
async function remove(study: Study) {
  if (!confirm('Delete the saved summary “' + study.title + '”?')) return;
  try {
    await request("studies/" + study.id, {method: "DELETE"});
    await refresh();
  } catch (e) { error.value = String(e); }
}
watch(tab, value => {
  if (value === 2) refresh();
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
  <main class="wrap" aria-label="Research workspace">
    <div class="workspace-nav">
      <nav aria-label="Workspace">
        <button v-for="(label,i) in tabs" :key="label" :aria-current="tab === i ? 'page' : undefined" @click="tab = i">{{ label }}</button>
      </nav>
      <span class="status" :class="{online}" role="status" :title="status">{{ status }}</span>
    </div>
    <Catalogue v-show="tab === 0" />
    <Analysis v-show="tab === 1" :online="online" @retry="check" />
    <section v-if="tab === 2">
      <p v-if="error" role="alert">{{ error }}</p>
      <div v-else-if="!studies.length" class="empty">
        <h2>No saved studies yet</h2>
        <p>Choose “Save summary” before running an analysis to keep its results here.</p>
        <button class="primary" @click="tab = 1">Open text analysis</button>
      </div>
      <template v-else-if="current">
        <div class="actions">
          <label class="grow">Study
            <select v-model="current">
              <option v-for="study in studies" :key="study.id" :value="study">{{ study.title }} · {{ new Date(study.created).toLocaleString() }}</option>
            </select>
          </label>
          <button class="danger" @click="remove(current)">Delete summary</button>
        </div>
        <Report :summary="current.summary"/>
      </template>
    </section>
  </main>
</template>
