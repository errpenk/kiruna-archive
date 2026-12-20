<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { CornerDownLeft } from "@lucide/vue";
import type { Suggestion } from "./suggestions";

const value = defineModel<string>({required:true});
const props = defineProps<{
  field: "q" | "year";
  options: Suggestion[];
  ready: boolean;
}>();
const emit = defineEmits<{load: []; select: []}>();
const isYear = computed(() => props.field === "year");
const name = computed(() => isYear.value ? "Year" : "Keywords");
const listId = "suggestions-" + props.field;
const active = ref(-1);
const expanded = ref(false);
const list = ref<HTMLElement>();
const open = computed(() => expanded.value && !!value.value.trim() && props.ready);
watch(() => props.options, () => {
  active.value = -1;
  if (list.value) list.value.scrollTop = 0;
});

function matchParts(title: string) {
  const keyword = value.value.trim();
  const start = isYear.value ? -1 : title.toLowerCase().indexOf(keyword.toLowerCase());
  if (start < 0) return [title];
  return [title.slice(0,start), title.slice(start,start+keyword.length), title.slice(start+keyword.length)];
}

function show() {
  expanded.value = true;
  if (!props.ready) emit("load");
}
function close() {
  expanded.value = false;
  active.value = -1;
}
function choose(item: Suggestion) {
  close();
  value.value = isYear.value ? String(item.year) : item.title;
  emit("select");
}
function keydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Escape" && open.value) {
    event.preventDefault();
    close();
  } else if (event.key === "Enter") {
    const item = props.options[active.value];
    if (open.value && item) {
      event.preventDefault();
      choose(item);
    } else close();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const count = props.options.length;
    if (!count) return;
    event.preventDefault();
    show();
    const down = event.key === "ArrowDown";
    active.value = active.value < 0 ? (down ? 0 : count-1) : (active.value + (down ? 1 : -1) + count) % count;
    nextTick(() => list.value?.children[active.value]?.scrollIntoView({block:"nearest"}));
  }
}
</script>

<template>
  <div class="catalogue-field">
    <label :for="field">{{ name }}</label>
    <input :id="field" v-model="value" :type="isYear ? 'text' : 'search'"
           :placeholder="isYear ? 'All years' : 'Search names, descriptions, sources…'"
           :inputmode="isYear ? 'numeric' : 'search'" :maxlength="isYear ? 4 : 200"
           :pattern="isYear ? '[0-9]{1,4}' : undefined" autocomplete="off"
           role="combobox" aria-autocomplete="list" :aria-expanded="open" :aria-controls="listId"
           :aria-activedescendant="open && active >= 0 ? listId+'-'+active : undefined"
           @focus="show" @input="show" @click="show" @blur="close" @keydown="keydown">
    <div v-show="open" class="catalogue-popup" @mousedown.prevent>
      <div :id="listId" ref="list" role="listbox" :aria-label="name+' suggestions'">
        <div v-for="(item,i) in options" :id="listId+'-'+i" :key="item.source+item.id"
             role="option" :aria-selected="active===i"
             @mousemove="active=i" @click="choose(item)">
          <span class="suggestion-year">{{ item.year }}</span>
          <div class="suggestion-text">
            <span v-for="(part,j) in matchParts(item.title)" :key="j" :class="{matched:j===1}">{{ part }}</span>
            <small v-if="isYear">{{ item.count }} {{ item.count === 1 ? 'record' : 'records' }}</small>
            <small v-else>{{ item.source }}</small>
          </div>
          <CornerDownLeft :size="14" aria-hidden="true"/>
        </div>
      </div>
      <p v-if="!options.length" role="status">No matching records</p>
    </div>
  </div>
</template>
