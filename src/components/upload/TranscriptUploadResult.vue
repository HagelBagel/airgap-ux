<script setup lang="ts">
import type { SpeakerLabel } from '../../services/api/transcriptsApi'

defineProps<{ speakers: readonly SpeakerLabel[] }>()
const emit = defineEmits<{ (e: 'dismiss'): void }>()
</script>

<template>
  <section class="upload-result" aria-labelledby="upload-result-title">
    <h2 id="upload-result-title" class="upload-result__title">Transcript uploaded</h2>
    <p class="upload-result__note">
      Names in the transcript were replaced by these labels. This list will not be shown again: note it down
      now if you need it.
    </p>
    <ul v-if="speakers.length" class="upload-result__list">
      <li v-for="s in speakers" :key="s.label" class="upload-result__row" data-testid="speaker-label">
        {{ s.name }} → {{ s.label }}
      </li>
    </ul>
    <p v-else class="upload-result__note">No speakers were found in this transcript.</p>
    <button class="upload-result__dismiss" type="button" @click="emit('dismiss')">Done, hide the list</button>
  </section>
</template>

<style scoped>
.upload-result {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-6);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-lg);
  background: var(--color-accent-bg);
}

.upload-result__title {
  font-size: var(--text-lg);
  font-weight: 700;
}

.upload-result__note {
  font-size: var(--text-sm);
}

.upload-result__list {
  list-style: none;
  padding: 0;
  display: grid;
  gap: var(--space-1);
}

.upload-result__row {
  overflow-wrap: anywhere;
  font-weight: 600;
}

.upload-result__dismiss {
  justify-self: start;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 600;
}
</style>
