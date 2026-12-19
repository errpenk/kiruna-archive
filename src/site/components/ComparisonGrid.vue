<script setup lang="ts">
import { keywordPhrase, phraseNote } from '../discourse/keyword-phrasing';
import type { Comparison } from './types';
defineProps<{module: Comparison; fullscreen: boolean}>();
const width = (value: number, max = 100) => Math.round(value / max * 100);
const opacity = (value: number, highest: number) => (0.35 + value / highest * 0.65).toFixed(2);
</script>

<template>
  <div class="cmp-viz-grid">
    <div v-for="section in module.sections" :key="section.label" class="cmp-viz-card">
      <div class="cmp-viz-label">{{ section.label }}</div>
      <template v-if="section.type === 'pills'">
        <div v-if="section.tone" class="dc-chart-desc">{{ phraseNote }}</div>
        <div v-for="set in section.sets" :key="set.name" :style="{marginBottom: fullscreen ? '14px' : '12px'}">
          <div style="font-size:var(--text-small);font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#909098"
               :style="{marginBottom: fullscreen ? '8px' : '6px'}">{{ set.name }}</div>
          <div class="cmp-bubble-row">
            <span v-for="(word,i) in set.words" :key="word.w" class="cmp-pill"
                  :title="word.w + ' · ' + word.c"
                  :style="{background: set.color, color:'#fff', opacity: opacity(word.c,set.words[0].c),
                    transform: fullscreen ? undefined : 'translateY(6px) scale(.9)',
                    transition: fullscreen ? undefined : 'opacity .28s ease '+i*40+'ms,transform .28s cubic-bezier(.4,0,.2,1) '+i*40+'ms'}"
                  :data-cmp-pill-delay="fullscreen ? undefined : i*40"
                  :data-cmp-pill-op="fullscreen ? undefined : opacity(word.c,set.words[0].c)">
              {{ section.tone ? keywordPhrase(word.w, section.tone) : word.w }} <span style="opacity:.7;font-size:var(--text-small)">{{ word.c }}</span>
            </span>
          </div>
        </div>
      </template>
      <template v-else>
        <div v-for="(row,i) in section.rows" :key="row.name" class="cmp-viz-row">
          <span class="cmp-viz-name">{{ row.name }}</span>
          <div v-if="!row.noBar" class="cmp-viz-bar-wrap">
            <div class="cmp-viz-bar" :data-w="fullscreen ? undefined : width(row.n,section.max)"
                 :style="{background:row.color, width: fullscreen ? width(row.n,section.max)+'%' : undefined,
                   transition:'width .7s cubic-bezier(.22,1,.36,1) '+i*(fullscreen?60:80)+'ms'}"></div>
          </div>
          <div v-else style="flex:1"></div>
          <span class="cmp-viz-val">{{ row.val }}</span>
        </div>
      </template>
    </div>
  </div>
</template>
