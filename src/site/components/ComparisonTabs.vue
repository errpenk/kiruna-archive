<script setup lang="ts">
defineProps<{modules: string[]; active: string | null; fullscreen: boolean}>();
const emit = defineEmits<{select: [key: string]; toggle: []}>();
</script>

<template>
  <button v-for="key in modules" :key="key" class="cmp-mtab" :class="{on: active === key}"
          :style="fullscreen ? {fontSize:'12px', padding:'6px 14px'} : undefined"
          @click.stop="emit('select',key)">{{ key }}</button>
  <button id="cmp-fs-close" v-if="fullscreen" @click="emit('toggle')" title="Close">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
        </button>
  <button id="cmp-fullscreen-btn" title="Expand fullscreen" v-else @click="emit('toggle')">
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
              <path d="M1 4.5V1.5h3M9 1.5h3v3M12 8.5v3h-3M4 12H1V9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
</template>
