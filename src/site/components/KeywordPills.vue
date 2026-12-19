<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';

const props = defineProps<{container: HTMLElement; items: {w:string;c:number}[]; color: string}>();
const hovered = ref<number>();
const revealed = ref(0);
const pills = computed(() => {
  const list = props.items.slice(0,25);
  const max = Math.max(1,...list.map(item => item.c));
  return list.map(item => {
    const weight = item.c / max;
    const height = Math.round(20 + weight * 18);
    return {
      ...item, height:height + 'px', radius:Math.round(height / 2) + 'px',
      padding:'0 ' + Math.round(9 + weight * 9) + 'px', size:Math.round(12 + weight * 2) + 'px',
      opacity:(0.22 + weight * 0.78).toFixed(2)
    };
  });
});

let observer: IntersectionObserver;
let timer: number;
onMounted(() => {
  observer = new IntersectionObserver(([entry]) => {
    clearInterval(timer);
    revealed.value = 0;
    if (!entry.isIntersecting) return;
    revealed.value = 1;
    timer = window.setInterval(() => {
      if (++revealed.value >= pills.value.length) clearInterval(timer);
    },22);
  }, {threshold:0.05});
  observer.observe(props.container);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  observer.disconnect();
});
</script>

<template>
  <span v-for="(item,i) in pills" :key="i" :title="item.w + ': ' + item.c"
        style="display:inline-flex;align-items:center;gap:4px;cursor:default;transition:opacity .22s ease,transform .22s cubic-bezier(.4,0,.2,1)"
        :style="{height:item.height, padding:item.padding, borderRadius:item.radius, background:color,
          opacity:hovered === i ? 1 : i < revealed ? item.opacity : 0,
          transform:i < revealed || hovered === i ? 'translateY(0) scale(1)' : 'translateY(8px) scale(.92)'}"
        :data-op="item.opacity" :data-delay="i * 22" @mouseover="hovered = i" @mouseout="hovered = undefined">
    <span style="color:#fff;font-weight:500;letter-spacing:-.01em;line-height:1;opacity:1" :style="{fontSize:item.size}">{{ item.w }}</span>
    <span style="font-size:var(--text-small);color:#fff;font-family:var(--font-text);line-height:1;opacity:.78">{{ item.c }}</span>
  </span>
</template>
