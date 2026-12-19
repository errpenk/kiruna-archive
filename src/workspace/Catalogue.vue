<script setup lang="ts">
import { ref } from "vue";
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
const defaults = {q:"", source:"", from:"", to:""};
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
      <label>Collection<select v-model="filters.source">
        <option value="">All collections</option><option value="inside">Inside</option><option value="outside">Outside</option>
      </select></label>
      <label>From<input type="number" v-model="filters.from" min="1800" max="2199" placeholder="1800"></label>
      <label>To<input type="number" v-model="filters.to" min="1800" max="2199" placeholder="2199"></label>
      <button class="primary">Search</button>
    </form>
    <div class="line count">
      <span aria-live="polite">{{ records ? records.total + (records.total === 1 ? ' record' : ' records') : error ? '' : 'Searching…' }}</span>
      <button class="plain" @click="apply(true)">Reset filters</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="records">
      <p v-if="!records.rows.length" class="empty">No records found. Try fewer keywords or a wider year range.</p>
      <a v-for="r in records.rows" :key="r.source+r.id" :href="path(r)" class="entry" target="_blank" rel="noopener">
        <img :src="'/previews/'+r.source+'-'+String(r.id).padStart(3,'0')+'.webp'" loading="lazy" alt="" @error="($event.target as HTMLImageElement).style.visibility = 'hidden'">
        <span class="year">{{ r.year }}</span>
        <div><small>{{ r.source }} · {{ r.category }}</small><h2>{{ r.title }}</h2><p>{{ r.description }}</p></div>
        <span aria-hidden="true">↗</span>
      </a>
      <div class="line pager" v-if="records.total > records.pageSize">
        <button :disabled="records.page === 1" @click="move(records.page-1)">Previous</button>
        Page {{ records.page }} of {{ Math.ceil(records.total / records.pageSize) }}
        <button :disabled="records.page * records.pageSize >= records.total" @click="move(records.page+1)">Next</button>
      </div>
    </template>
  </section>
</template>
