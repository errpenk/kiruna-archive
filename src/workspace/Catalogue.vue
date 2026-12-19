<script setup lang="ts">
import { ref } from "vue";
import { ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, Search } from "@lucide/vue";
import { request } from "./api";

interface RecordItem {
  source: "inside" | "outside";
  id: number;
  year: number;
  title: string;
  description: string;
  category: string;
}
interface Page { rows: RecordItem[]; page: number; pageSize: number; total: number }
const defaults = {q:"", source:"", year:""};
const filters = ref({...defaults});
const records = ref<Page>();
const form = ref<HTMLFormElement>();
const error = ref("");
let applied = {...defaults};
let sequence = 0;
async function search(page = 1) {
  const id = ++sequence;
  error.value = "";
  const query = new URLSearchParams({page:String(page)});
  for (const [k,v] of Object.entries(applied)) if (v !== "") query.set(k,String(v));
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
      <label>Keywords<input type="search" v-model="filters.q" maxlength="200" placeholder="Search titles, people, places…"></label>
      <label>Year<input type="number" inputmode="numeric" v-model="filters.year" min="1800" max="2199" placeholder="All years"></label>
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
