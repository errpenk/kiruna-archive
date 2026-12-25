<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef } from "vue";
import { ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, Search, Pencil, Trash2 } from "@lucide/vue";
import { request } from "./api";
import ImportPanel from "./ImportPanel.vue";
import CatalogueInput from "./CatalogueInput.vue";
import { suggestions, type IndexedRecord } from "./suggestions";
import type { Sheet } from "./sheets";
import { changeSession, clearSessionImports, previewSession, readSession } from '../session-imports';
import type { Imported as RecordData, previewRows } from '../../lib/import-data.mjs';

type Preview = ReturnType<typeof previewRows>;
const emit = defineEmits<{ ready: [] }>();
const defaults = {q:"",source:"",year:""};
const filters = ref({...defaults}), applied = ref({...defaults});
const data = shallowRef<RecordData[]>([]);
const temporary = ref(false), loaded = ref(false), busy = ref(false);
const message = ref(""), error = ref("");
const page = ref(1), pageSize = 12;
const form = ref<HTMLFormElement>(), notice = ref<HTMLParagraphElement>();
const editor = ref<HTMLDialogElement>(), editing = ref<RecordData>();
const removing = ref(false);
const sheets = ref<(Sheet & {needsMapping:boolean})[]>([]), preview = shallowRef<Preview>();
const reader = shallowRef<typeof import("./sheets")>();
const inside = computed(()=>preview.value?.valid.filter(r=>r.latitude!==null).length??0);
const index = computed(()=>data.value.map(r=>({...r,
  source:(r.latitude===null?"outside":"inside") as IndexedRecord["source"],
  terms:[r.title,r.year,r.description,r.reference,r.file].join(" ").toLowerCase()
})));
const options = computed(()=>suggestions(index.value,filters.value));
const matches = computed(()=>{
  const {q,year,source}=applied.value;
  return index.value.filter(r=>(!source || r.source===source) && String(r.year).startsWith(year)
    && r.terms.includes(q.trim().toLowerCase()));
});
const rows = computed(()=>matches.value.slice((page.value-1)*pageSize,page.value*pageSize));
function apply(reset=false) {
  if(reset) filters.value={...defaults};
  applied.value={...filters.value};
  page.value=1;
}
function move(n:number) {
  page.value=n;
  form.value?.scrollIntoView();
}
function path(r:IndexedRecord) {
  return r.source==="inside" ? "/map/event/"+r.id+"?details=1"
    : "/time/outside/overview?year="+r.year+"&event="+r.id;
}
function setRecords(records:RecordData[]) {
  data.value=records;
  page.value=Math.min(page.value,Math.max(1,Math.ceil(matches.value.length/pageSize)));
}
async function load() {
  try {
    const result=await request<RecordData[]|null>("imports");
    temporary.value=result===null;
    setRecords(result??readSession());
    loaded.value=true;
  } catch(e) {error.value=String(e);}
}
const channel = typeof BroadcastChannel!=="undefined" ? new BroadcastChannel("kiruna-imports") : null;
if(channel) channel.onmessage=()=>{ if(!temporary.value) load(); };
onUnmounted(()=>channel?.close());
load().then(()=>emit("ready"));

async function demo() {
  if(busy.value) return;
  clear();
  await save([
    {title:"Kiruna Church",year:2025,latitude:67.851,longitude:20.23,
      description:"Sample record with coordinates",reference:"Example",file:"example.csv",row:2},
    {title:"City Hall",year:2018,latitude:null,longitude:null,
      description:"Sample record without coordinates",reference:"Example",file:"example.csv",row:3}
  ]);
  await nextTick();
  notice.value?.scrollIntoView({block:"start"});
}
function clear() {
  sheets.value=[];preview.value=undefined;error.value="";message.value="";
}
function resetImport() {
  if (busy.value) return;
  if (temporary.value && data.value.length) {
    try { clearSessionImports(); }
    catch { error.value="Could not clear imports from this tab."; return; }
    setRecords([]);
  }
  clear();
  apply(true);
}
function submit<T>(url:string, rows:unknown[], method="POST") {
  return request<T>("imports"+url,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify({rows})});
}
async function inspect() {
  busy.value=true;error.value="";preview.value=undefined;
  try {
    const inputRows=reader.value!.collect(sheets.value);
    preview.value=temporary.value ? previewSession(inputRows) : await submit<Preview>("/preview",inputRows);
  } catch(e) {error.value=String(e);}
  finally {busy.value=false;}
}
async function choose(files:FileList|File[]|null) {
  if(!files?.length || busy.value) return;
  const list=Array.from(files);
  clear();busy.value=true;
  try {
    if(list.reduce((sum,f)=>sum+f.size,0)>2*1024*1024) throw new Error("Choose up to 2 MiB of files at a time.");
    reader.value=await import("./sheets");
    const result:Sheet[]=[];
    for(const f of list) {
      try { result.push(await reader.value.sheet(f)); }
      catch(e) {throw new Error(f.name+" — "+String(e));}
    }
    sheets.value=result.map(sheet=>({
      ...sheet, needsMapping:sheet.mapping.title<0 || sheet.mapping.year<0
    }));
    await inspect();
  } catch(e) {error.value=String(e);}
  finally {busy.value=false;}
}
function edit(record:RecordData,remove=false) {
  error.value="";message.value="";
  removing.value=remove;editing.value={...record};
  editor.value?.showModal();
}
async function save(input=preview.value?.valid) {
  if(busy.value) return;
  busy.value=true;error.value="";
  try {
    const item=editing.value;
    if(item) {
      if(temporary.value) changeSession([item],item.id,removing.value);
      else await submit("/"+item.id,[item],removing.value?"DELETE":"PUT");
      editor.value?.close();
      message.value=removing.value?"Record deleted.":"Record updated.";
    } else if(input) {
      const result=temporary.value ? changeSession(input)
        : await submit<{saved:number;duplicates:number}>("",input);
      clear();apply(true);
      message.value=result.saved+" imported."+(result.duplicates?" "+result.duplicates+" duplicates skipped.":"");
    } else return;
    message.value+=" Maps and local Chat updated.";
    if(temporary.value) {
      setRecords(readSession());
    } else {
      channel?.postMessage("updated");
      await load();
    }
  } catch(e) {error.value=String(e);}
  finally {busy.value=false;}
}
</script>

<template>
  <section @dragover.prevent @drop.prevent="loaded && choose($event.dataTransfer?.files??null)">
    <ImportPanel v-if="loaded" catalogue :busy="busy" :can-reset="!!(sheets.length || error || message || (temporary && data.length))"
                 :selection="sheets.length ? (sheets.length === 1 ? sheets[0].file : sheets.length + ' files selected') : undefined"
                 @choose="choose" @example="demo" @reset="resetImport" />
    <p v-if="loaded" class="storage-note">
      <template v-if="temporary">Imports are temporary until you close this tab. Only self-hosted installations with storage enabled save your records.</template>
      <template v-else>This installation saves imports in its local database.</template>
    </p>
    <div v-if="sheets.length && reader" class="import-preview">
      <details v-for="(sheet,i) in sheets" :key="i" :open="sheet.needsMapping">
        <summary>Match columns<span v-if="sheets.length > 1"> · {{ sheet.file }}</span></summary>
        <div class="mapping">
          <label v-for="key in reader.keys" :key="key">{{ reader.fields[key][0] }}{{ ['title','year'].includes(key)?' *':'' }}
            <select v-model="sheet.mapping[key]" :disabled="busy" @change="inspect">
              <option :value="-1">Select column</option>
              <option v-for="(h,j) in sheet.headers" :key="j" :value="j"
                      :disabled="reader.keys.some(k=>k!==key && sheet.mapping[k]===j)">{{ h }}</option>
            </select>
          </label>
        </div>
      </details>
      <template v-if="preview">
        <p class="note">{{ inside }} Inside Map · {{ preview.valid.length-inside }} Outside Map · {{ preview.duplicates }} duplicates skipped</p>
        <div v-if="preview.errors.length" class="issues" role="alert">
          <p>Correct these rows and select the files again.</p>
          <p v-for="(issue,i) in preview.errors" :key="i">{{ issue }}</p>
        </div>
        <div v-if="preview.valid.length" class="scroll">
          <table><thead><tr><th>Name</th><th>Year</th><th>Latitude</th><th>Longitude</th><th>Collection</th></tr></thead>
          <tbody><tr v-for="(r,i) in preview.valid.slice(0,10)" :key="i">
            <td>{{ r.title }}</td><td>{{ r.year }}</td><td>{{ r.latitude??'—' }}</td><td>{{ r.longitude??'—' }}</td><td>{{ r.latitude===null?'Outside':'Inside' }}</td>
          </tr></tbody></table>
          <p v-if="preview.valid.length>10" class="count">Showing the first 10 records</p>
        </div>
      </template>
      <p class="note">{{ temporary ? 'Maps and the timeline will show these records. Chat searches these records locally. AI receives your question and public archive records only.' : 'These records will appear in the maps, timeline and local Chat.' }}</p>
      <div class="actions">
        <button class="primary" :disabled="busy || !preview?.valid.length || !!preview.errors.length" @click="save()">Import {{ preview?.valid.length||'' }}</button>
        <button :disabled="busy" @click="clear">Cancel</button>
      </div>
    </div>
    <p v-if="error && !editing" role="alert">{{ error }}</p>
    <p v-if="message" ref="notice" class="note" role="status">{{ message }}</p>
    <form v-if="data.length" class="filters" ref="form" @submit.prevent="apply()">
      <CatalogueInput field="q" v-model="filters.q" :options="options.titles" :ready="loaded" @select="apply()" />
      <CatalogueInput field="year" v-model="filters.year" :options="options.years" :ready="loaded" @select="apply()" />
      <label>Collection<select v-model="filters.source">
        <option value="">All collections</option><option value="inside">Inside Map</option><option value="outside">Outside Map</option>
      </select></label>
      <button class="icon reset" type="button" aria-label="Reset filters" title="Reset filters" @click="apply(true)">
        <RotateCcw :size="18" aria-hidden="true"/>
      </button>
      <button class="icon search" type="submit" aria-label="Search" title="Search"><Search :size="18"/></button>
    </form>
    <p v-if="data.length" class="count" aria-live="polite">{{ matches.length }} {{ matches.length === 1 ? 'record' : 'records' }}</p>
    <p v-if="data.length && !rows.length" class="empty">No records found. Try fewer keywords or clear the year.</p>
    <div v-for="r in rows" :key="r.id" class="record-row">
      <a :href="path(r)" class="entry" :target="temporary ? '_self' : '_blank'" rel="noopener">
        <span class="year">{{ r.year }}</span>
        <div><small>{{ r.source }} Map</small><h2>{{ r.title }}</h2><p>{{ r.description }}</p>
          <p>{{ [r.reference,r.file,'row '+r.row].filter(Boolean).join(' · ') }}</p>
        </div>
        <ArrowUpRight :size="18" aria-hidden="true"/>
      </a>
      <button class="plain" title="Edit" :aria-label="'Edit '+r.title" @click="edit(r)"><Pencil :size="16"/></button>
      <button class="plain" title="Delete" :aria-label="'Delete '+r.title" @click="edit(r,true)"><Trash2 :size="16"/></button>
    </div>
    <div class="pager" v-if="matches.length > pageSize">
      <button class="icon" aria-label="Previous" :disabled="page===1" @click="move(page-1)"><ChevronLeft :size="20"/></button>
      <span>{{ page }}/{{ Math.ceil(matches.length/pageSize) }}</span>
      <button class="icon" aria-label="Next" :disabled="page*pageSize>=matches.length" @click="move(page+1)"><ChevronRight :size="20"/></button>
    </div>
    <dialog ref="editor" @close="editing=undefined;error=''" @cancel="busy && $event.preventDefault()">
      <form v-if="editing" @submit.prevent="save()">
        <h2>{{ removing?'Delete record?':'Edit record' }}</h2>
        <p v-if="removing" class="note">“{{ editing.title }}” will be removed from the catalogue, maps, timeline and local Chat search.</p>
        <div v-else class="edit-fields">
          <label>Name *<input required v-model="editing.title" maxlength="240"></label>
          <label>Year *<input required type="number" min="1800" max="2199" v-model="editing.year"></label>
          <label>Latitude<input type="number" step="any" min="-90" max="90" v-model="editing.latitude"></label>
          <label>Longitude<input type="number" step="any" min="-180" max="180" v-model="editing.longitude"></label>
          <label>Description<textarea rows="4" v-model="editing.description" maxlength="5000"></textarea></label>
          <label>Source<input v-model="editing.reference" maxlength="500"></label>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <div class="actions"><button type="button" :disabled="busy" @click="editor?.close()">Cancel</button>
          <button class="primary" :disabled="busy">{{ removing?'Delete':'Save changes' }}</button></div>
      </form>
    </dialog>
  </section>
</template>
