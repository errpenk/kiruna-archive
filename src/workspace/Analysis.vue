<script setup lang="ts">
import { ref } from "vue";
import { ArrowUpRight, Download, RotateCcw } from "@lucide/vue";
import { download, request, type Result } from "./api";
import Report from "./Report.vue";
import SheetGuide from "./SheetGuide.vue";

defineProps<{online?:boolean}>();
defineEmits<{retry:[]}>();
const input = ref<HTMLInputElement>();
const file = ref<File>();
const headers = ref<string[]>([]);
const total = ref(0);
const column = ref("");
const save = ref(false);
const title = ref("");
const busy = ref(false);
const error = ref("");
const result = ref<Result>();
const preview = ref(10);

function demo() {
  const csv = [
    "id,text",
    "1,I love the beautiful new library in Kiruna and I am very happy with the bright reading rooms.",
    "2,I am terribly sad and angry that the old buildings in Kiruna are being destroyed.",
    "3,The mine and railway are located in the northern part of the country.",
    "4,Kiruna ligger i norra Sverige och staden har genomgått stora förändringar under de senaste åren.",
    "5,"
  ].join("\n");
  inspect(new File([csv], "example.csv", {type:"text/csv"}));
}
function upload<T>(file:File, fields:Record<string,string>) {
  const fmt = file.name.split(".").pop()!.toLowerCase();
  return request<T>("analyze?" + new URLSearchParams({fmt,...fields}), {
    method:"POST", headers:{"Content-Type":"application/octet-stream"}, body:file
  });
}
function resetAnalysis() {
  if (input.value) input.value.value = "";
  error.value = "";
  result.value = undefined;
  file.value = undefined;
  headers.value = [];
  save.value = false;
  title.value = "";
  column.value = "";
  total.value = 0;
  preview.value = 10;
}
async function inspect(selected?:File) {
  if (!selected || busy.value) return;
  resetAnalysis();
  if (!/\.(csv|xlsx)$/i.test(selected.name) || !selected.size || selected.size > 2*1024*1024) {
    error.value = "Choose a non-empty CSV or XLSX file up to 2 MiB.";
    return;
  }
  busy.value = true;
  try {
    const data = await upload<{headers:string[]; textColumns?:string[]; total:number}>(selected, {});
    headers.value = data.textColumns ?? data.headers;
    total.value = data.total;
    column.value = headers.value.find(h => /^(text|content|description|body|post|comment|正文|内容)$/i.test(h)) || headers.value[0];
    file.value = selected;
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
async function run() {
  if (!file.value || busy.value) return;
  busy.value = true;
  error.value = "";
  result.value = undefined;
  preview.value = 10;
  try {
    const fields: Record<string,string> = {column:column.value};
    if (save.value) fields.title = title.value.trim();
    result.value = await upload<Result>(file.value, fields);
    save.value = false;
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
function exportRows() {
  if (!result.value) return;
  const rows = result.value.rows;
  const names = Object.keys(rows[0]);
  const quote = (v:unknown) => '"' + String(v ?? "").replaceAll('"','""') + '"';
  const lines = rows.map(r => names.map(k => quote(r[k])).join(","));
  download("kiruna-scores.csv", [names.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
}
</script>

<template>
  <section>
    <div v-if="!online" class="empty">
      <template v-if="online === false">
        <h2>Start the analysis service</h2>
        <p>Run this command in the project folder, then check again.</p>
        <code>docker compose --profile research up -d --build</code>
        <button @click="$emit('retry')">Check again</button>
      </template>
      <p v-else>Connecting to the analysis service…</p>
    </div>
    <div v-else class="drop" @dragover.prevent @drop.prevent="inspect($event.dataTransfer?.files[0])">
      <SheetGuide v-if="!file"/>
      <h2>{{ file ? file.name + ' · ' + total + ' rows' : 'Drop CSV / XLSX HERE' }}</h2>
      <p v-if="!file">Include one text column with a name of your choice. Put each post or comment on its own row.</p>
      <p>Up to 2 MiB and 2,000 rows.</p>
      <input hidden ref="input" type="file" accept=".csv,.xlsx" @change="inspect(input?.files?.[0])">
      <div class="drop-actions">
        <button :disabled="busy" @click="input?.click()">{{ file ? 'Change file' : 'Choose file' }}</button>
        <button :disabled="busy" @click="demo">Try example data</button>
        <button class="icon" aria-label="Reset analysis" title="Reset analysis" :disabled="busy || (!file && !error)" @click="resetAnalysis">
          <RotateCcw :size="18" aria-hidden="true"/>
        </button>
      </div>
    </div>
    <a class="method" href="https://github.com/errpenk/KirunaMediaData_Analysis_Visualization#readme" target="_blank" rel="noopener noreferrer">
      View analysis methods on GitHub <ArrowUpRight :size="16" aria-hidden="true"/>
    </a>
    <template v-if="online">
      <form class="actions" v-if="file" @submit.prevent="run">
        <label class="grow">Text column
          <select v-model="column" :disabled="busy" @change="result = undefined"><option v-for="name in headers" :key="name">{{ name }}</option></select>
        </label>
        <label class="check"><input type="checkbox" v-model="save" :disabled="busy"> Save summary</label>
        <label v-if="save" class="grow">Study title<input v-model="title" required maxlength="100" :disabled="busy"></label>
        <button class="primary" :disabled="busy || (save && !title.trim())">Run analysis</button>
      </form>
      <p v-if="headers.includes('text_for_vader')" class="note">
        To include translations from the Python toolkit, select <strong>text_for_vader</strong>. Workspace checks the language of this column again.
      </p>
      <p v-if="busy" role="status">Processing spreadsheet…</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="result">
        <p v-if="result.id" role="status">Summary saved in Saved studies.</p>
        <Report :summary="result.summary"/>
        <div class="line">
          <h2>Row scores</h2>
          <button class="download" aria-label="Download CSV" title="Download CSV" @click="exportRows">
            <Download :size="17" aria-hidden="true"/>CSV
          </button>
        </div>
        <div class="scroll"><table>
          <thead><tr><th>Row</th><th>Language</th><th>Sentiment</th><th>Compound</th><th>Relevance</th><th>Topics</th></tr></thead>
          <tbody><tr v-for="row in result.rows.slice(0,preview)" :key="String(row.row)">
            <td>{{ row.row }}</td><td>{{ row.language }}</td><td>{{ row.sentiment }}</td><td>{{ row.compound ?? '—' }}</td><td>{{ row.relevance }}</td><td>{{ row.topics || '—' }}</td>
          </tr></tbody>
        </table></div>
        <button v-if="preview < result.rows.length" @click="preview += 50">Show more rows</button>
      </template>
    </template>
  </section>
</template>
