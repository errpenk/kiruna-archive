<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, Search } from "@lucide/vue";
import { request } from "./api";
import CatalogueInput from "./CatalogueInput.vue";
import { suggestions, type IndexedRecord } from "./suggestions";

interface RecordItem extends Omit<IndexedRecord,"terms"> {
  description: string;
  category: string;
}
interface Page { rows: RecordItem[]; page: number; pageSize: number; total: number }
const defaults = {q:"", source:"", year:""};
const filters = ref({...defaults});
const records = ref<Page>();
const index = shallowRef<IndexedRecord[]>();
const options = computed(() => suggestions(index.value ?? [], filters.value));
let loading = false;
async function loadIndex() {
  if (index.value || loading) return;
  loading = true;
  try { index.value = await request<IndexedRecord[]>("suggestions"); }
  catch { /* Search still works if suggestions are unavailable. Retry on the next input. */ }
  finally { loading = false; }
}
const form = ref<HTMLFormElement>();
const error = ref("");
let applied = {...defaults};
let sequence = 0;
async function search(page = 1) {
  const id = ++sequence;
  error.value = "";
  const query = new URLSearchParams({page:String(page)});
  const {q,year,source} = applied;
  if (q) query.set("q",q);
  if (source) query.set("source",source);
  if (year) {
    // Enter without selecting a year searches the entire matching range.
    const from = Math.max(1800, Number(year.padEnd(4,"0")));
    const to = Math.min(2199, Number(year.padEnd(4,"9")));
    if (!/^[0-9]{1,4}$/.test(year) || from > to) {
      records.value = undefined;
      error.value = "Enter a year between 1800 and 2199, or the first digits of a year.";
      return;
    }
    query.set("from",String(from));
    query.set("to",String(to));
  }
  try {
    const result = await request<Page>("records?" + query);
    if (id === sequence) records.value = result;
  } catch (e) {
    if (id === sequence) { records.value = undefined; error.value = String(e); }
  }
}
function apply(reset = false) {
  if (reset) filters.value = {...defaults};
  applied = {...filters.value};
  search();
}
function move(page: number) {
  search(page);
  form.value?.scrollIntoView();
}
function path(r:RecordItem) {
  return r.source === "inside" ? "/map/event/" + r.id + "?details=1"
    : "/time/outside/overview?year=" + r.year + "&event=" + r.id;
}
search();
</script>

<template>
  <section>
    <form class="filters" ref="form" @submit.prevent="apply()">
      <CatalogueInput field="q" v-model="filters.q" :options="options.titles"
                      :ready="!!index" @load="loadIndex" @select="apply()" />
      <CatalogueInput field="year" v-model="filters.year" :options="options.years"
                      :ready="!!index" @load="loadIndex" @select="apply()" />
      <label>Collection<select v-model="filters.source">
        <option value="">All collections</option><option value="inside">Inside</option><option value="outside">Outside</option>
      </select></label>
      <button class="icon reset" type="button" aria-label="Reset filters" title="Reset filters" @click="apply(true)">
        <RotateCcw :size="18" aria-hidden="true"/>
      </button>
      <button class="icon search" type="submit" aria-label="Search" title="Search">
        <Search :size="18" aria-hidden="true"/>
      </button>
    </form>
    <p class="count" aria-live="polite">{{ records ? records.total + (records.total === 1 ? ' record' : ' records') : error ? '' : 'Searching…' }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="records">
      <p v-if="!records.rows.length" class="empty">No records found. Try fewer keywords or clear the year.</p>
      <a v-for="r in records.rows" :key="r.source+r.id" :href="path(r)" class="entry" target="_blank" rel="noopener">
        <img :src="'/previews/'+r.source+'-'+String(r.id).padStart(3,'0')+'.webp'" loading="lazy" alt="" @error="($event.target as HTMLImageElement).style.visibility = 'hidden'">
        <span class="year">{{ r.year }}</span>
        <div><small>{{ r.source }} · {{ r.category }}</small><h2>{{ r.title }}</h2><p>{{ r.description }}</p></div>
        <ArrowUpRight :size="18" aria-hidden="true"/>
      </a>
      <div class="pager" v-if="records.total > records.pageSize">
        <button class="icon" aria-label="Previous" title="Previous" :disabled="records.page === 1" @click="move(records.page-1)">
          <ChevronLeft :size="20" aria-hidden="true"/>
        </button>
        <span aria-live="polite">{{ records.page }}/{{ Math.ceil(records.total / records.pageSize) }}</span>
        <button class="icon" aria-label="Next" title="Next" :disabled="records.page * records.pageSize >= records.total" @click="move(records.page+1)">
          <ChevronRight :size="20" aria-hidden="true"/>
        </button>
      </div>
    </template>
  </section>
</template>
