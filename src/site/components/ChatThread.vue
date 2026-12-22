<script setup lang="ts">
import type { ChatTurn, ChatSource } from './types';
const props = defineProps<{
  turns: ChatTurn[];
  page: boolean;
  hidePrompt: boolean;
  temporary: boolean;
  limit: number;
  formatSeenDate: (date: string) => string;
}>();

function metadata(source: ChatSource) {
  return [source.domain || 'Source', source.locationLabel,
    source.seendate && props.formatSeenDate(source.seendate), source.language].filter(Boolean).join(' · ');
}
</script>

<template>
  <div v-if="!turns.length && !hidePrompt" class="chat-empty">
    <div class="chat-empty-card">
      <div class="chat-empty-title">Ask anything</div>
      <div v-if="temporary" class="chat-empty-copy">AI receives your question and public archive records. Your temporary Workplace records and chat history stay in this tab. Web search can supplement the archive. Google opens only if you choose it.</div>
      <div v-else-if="page" class="chat-empty-copy">AI uses your question, recent conversation and archive records. Web search can supplement the archive. Google opens only if you choose it. Open an archive source to see the matching content <span class="chat-lead-highlight">highlighted in yellow</span>.</div>
      <div v-else class="chat-empty-copy">Use the floating dot on any page or type here. Questions and replies are temporary and disappear after refresh.</div>
    </div>
  </div>
  <div v-for="turn in turns" :key="turn.id" class="chat-turn" :class="turn.role" :data-turn-id="turn.id">
    <div class="chat-bubble">
      <div v-if="turn.pending" class="chat-loading"><span v-for="i in 3" :key="i" class="chat-loading-dot"></span></div>
      <p v-else>{{ turn.text }}</p>
    </div>
    <template v-if="turn.role === 'assistant' && !turn.pending">
      <div v-if="turn.actions?.length" class="chat-turn-actions">
        <button v-for="(action,i) in turn.actions" :key="i" class="chat-turn-action"
                :class="{primary: action.style === 'primary'}" type="button" :data-turn-id="turn.id"
                :data-action-index="i" :disabled="action.disabled">{{ action.label || 'Action' }}<template v-if="action.external"> <span class="icon-out" aria-hidden="true"></span></template></button>
      </div>
      <div v-if="turn.sources?.length" class="chat-source-grid">
        <component v-for="(source,index) in turn.sources.slice(0,limit)" :key="index"
                   :is="source.url ? 'a' : 'button'" class="chat-source-card"
                   v-bind="source.url ? { href: source.url, target: '_blank', rel: 'noopener noreferrer' } :
                     { type: 'button', class: 'chat-source-card-static chat-source-jump', 'data-turn-id': turn.id, 'data-source-index': index }">
          <span class="chat-source-meta">{{ metadata(source) }}</span>
          <span class="chat-source-title">{{ source.title }}</span>
          <span v-if="source.snippet" class="chat-source-snippet">{{ source.snippet }}</span>
          <span v-if="source.url" class="chat-source-link">Open source <span class="icon-out" aria-hidden="true"></span></span>
          <span v-else class="chat-source-link">{{ source.jumpLabel || (source.locator?.type === 'event' ? 'Locate on map →' : 'Locate in index →') }}</span>
        </component>
      </div>
    </template>
  </div>
</template>
