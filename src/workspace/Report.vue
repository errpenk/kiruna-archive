<script setup lang="ts">
import { computed } from "vue";
import { Download } from "@lucide/vue";
import { download, type Summary, type Counts } from "./api";

const props = defineProps<{summary: Summary}>();
const groups = computed(() => {
  const s = props.summary;
  function group(label:string, counts:Counts) {
    const rows = Object.entries(counts).sort((a,b) => b[1] - a[1]);
    return {label, rows, max:Math.max(label === "Frequent words" ? 1 : s.total, rows[0]?.[1] || 0)};
  }
  return [
    group("Sentiment",s.sentiment), group("Kiruna relevance",s.relevance),
    group("Languages",s.languages), group("Topics",s.topics), group("Frequent words",s.keywords)
  ];
});
</script>

<template>
  <div class="report">
    <div class="line">
      <h2>{{ summary.total }} rows · {{ summary.scored }} scored</h2>
      <button class="download" aria-label="Download JSON" title="Download JSON"
              @click="download('kiruna-summary.json', JSON.stringify(summary,null,2), 'application/json')">
        <Download :size="17" aria-hidden="true"/>JSON
      </button>
    </div>
    <p class="note">VADER scores English text. This report includes {{ summary.translated ?? 0 }} translated {{ summary.translated === 1 ? "row" : "rows" }}. Language detection and translation can affect scores. Relevance and topics use keyword lists. A row can match several topics. Word counts include repeated words.</p>
    <div class="charts">
      <article v-for="g in groups" :key="g.label">
        <h3>{{ g.label }}</h3>
        <p v-if="!g.rows.length">No matches</p>
        <div class="bar" v-for="[name,n] in g.rows" :key="name" :data-sentiment="g.label === 'Sentiment' ? name : undefined">
          <span>{{ name }}</span><div><i :style="{width: n/g.max*100 + '%'}"></i></div><b>{{ n }}</b>
        </div>
      </article>
    </div>
  </div>
</template>
