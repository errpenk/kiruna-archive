<script setup lang="ts">
interface PopupRecord {
  id: number;
  year: number;
  title: string;
  desc: string;
  loc: string;
  coords: string;
  docType?: string;
  tags: string[];
  stakeholders: string[];
  sources?: {t: string}[];
}
const props = defineProps<{
  record: PopupRecord;
  category: string;
  related: {event: Pick<PopupRecord, 'id' | 'year' | 'title'>; topic: string}[];
}>();
const emit = defineEmits<{select: [id:number]; details: [pid:string, button:HTMLElement]; gallery: [id:number]}>();
const pid = 'ppx-' + props.record.id;
const stakeholders = props.record.stakeholders || (props.record.sources || []).map(s => s.t.split(/[,.(]/)[0].trim()).filter(Boolean);
</script>

<template>
  <div class="popup-inner">
    <div class="popup-yr">{{ record.year }} · {{ category }}</div>
    <div class="popup-title">{{ record.title }}</div>
    <div class="popup-cat">{{ record.loc || record.docType || '' }}</div>
    <div class="popup-short-desc">{{ record.desc }}</div>
    <div v-if="related.length" class="popup-related">
      <div class="popup-related-heading">Related by topic</div>
      <button v-for="{event,topic} in related" :key="event.id" class="popup-related-link" type="button" @click.stop="emit('select',event.id)">
        <span>{{ event.year }} · {{ event.title }}</span><small>{{ topic }} →</small>
      </button>
    </div>
  </div>
  <div class="popup-expand" :id="pid">
    <div class="popup-expand-inner">
      <div class="popup-expand-desc">{{ record.desc }}</div>
      <div class="popup-expand-loc">
        <span style="font-size:14px;flex-shrink:0">◎</span>
        <div><div class="popup-expand-loc-name">{{ record.docType || record.loc }}</div><div class="popup-expand-loc-coords">{{ record.coords }}</div></div>
      </div>
      <template v-if="stakeholders.length">
        <div class="popup-stakeholder-label">Stakeholders</div>
        <div class="popup-stakeholders-row"><span v-for="(person,i) in stakeholders" :key="i" class="popup-stakeholder-pill">{{ person }}</span></div>
      </template>
      <div class="popup-expand-tags"><span v-for="(tag,i) in record.tags" :key="i" class="popup-expand-tag">{{ tag }}</span></div>
      <div class="popup-expand-pad"></div>
    </div>
  </div>
  <div class="popup-btn-row">
    <button class="popup-btn" @click="emit('details',pid,$event.currentTarget as HTMLElement)">View Details</button>
    <button v-if="category!=='Imported'" class="popup-btn popup-btn-sec" @click="emit('gallery',record.id)">View in Gallery</button>
  </div>
</template>
