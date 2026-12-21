<script setup lang="ts">
import { computed } from 'vue'
import { analyzeSpeakerText, detectSpeakers } from '../../domain/transcript/speakerPrefix'

const props = defineProps<{
  filename: string
  text: string
  /** An upload is running: the confirm button is off. */
  busy?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

// The same recognition the server uses to replace names, so this list covers
// every prefix that will be replaced. The names stay in memory only.
const speakers = computed(() => detectSpeakers(props.text))
const analysis = computed(() => analyzeSpeakerText(props.text))

function confirm(): void {
  if (!props.busy) emit('confirm')
}
</script>

<template>
  <section class="upload-preview" aria-labelledby="upload-preview-title">
    <h2 id="upload-preview-title" class="upload-preview__title">Check before uploading</h2>
    <p class="upload-preview__file">File: {{ filename }}</p>

    <h3 class="upload-preview__subtitle">Speakers found</h3>
    <ul v-if="speakers.length" class="upload-preview__speakers">
      <li v-for="s in speakers" :key="s.key" class="upload-preview__speaker" data-testid="detected-speaker">{{ s.name }}</li>
    </ul>
    <p v-else class="upload-preview__none">No speakers found. The text is stored as one block without a speaker.</p>
    <p class="upload-preview__hint">
      Each of these names is replaced by a label such as P1 before the transcript is stored.
      <template v-if="!analysis.timestamped">
        A line like "What I need: speed" counts as a speaker too, and its words are lost.
      </template>
    </p>

    <div v-if="analysis.metadataBlock" class="upload-preview__block" data-testid="metadata-block">
      <h3 class="upload-preview__subtitle">Text before the first speaker (not stored)</h3>
      <pre class="upload-preview__block-text">{{ analysis.metadataBlock }}</pre>
    </div>

    <div v-if="analysis.untimestampedLines.length" class="upload-preview__warning">
      <p data-testid="untimestamped-speaker-warning">
        These lines look like a speaker but have no timestamp, so they are stored as written:
      </p>
      <ul>
        <li v-for="(line, i) in analysis.untimestampedLines" :key="i" data-testid="untimestamped-speaker-line">{{ line }}</li>
      </ul>
    </div>

    <p class="upload-preview__warning" data-testid="stored-as-written-warning">
      Names said inside the text, and names in the file name or the title, are stored as written. So are
      speaker formats we do not recognise, for example "[00:01] Ana:" or "Ana (Acme):". Edit the file first if
      that is a problem.
    </p>

    <div class="upload-preview__actions">
      <button class="upload-preview__confirm" type="button" data-testid="confirm-upload" :disabled="busy" @click="confirm">
        {{ busy ? 'Uploading…' : 'Upload' }}
      </button>
      <button class="upload-preview__cancel" type="button" data-testid="cancel-upload" :disabled="busy" @click="emit('cancel')">Cancel</button>
    </div>
  </section>
</template>

<style scoped>
.upload-preview {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.upload-preview__title {
  font-size: var(--text-lg);
  font-weight: 700;
}

.upload-preview__file {
  overflow-wrap: anywhere;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.upload-preview__subtitle {
  font-size: var(--text-base);
  font-weight: 600;
}

.upload-preview__speakers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
  padding: 0;
}

.upload-preview__speaker {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.upload-preview__hint,
.upload-preview__none {
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.upload-preview__block {
  display: grid;
  gap: var(--space-2);
}

.upload-preview__block-text {
  max-height: 10rem;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.upload-preview__warning {
  padding: var(--space-3);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  background: var(--color-danger-bg);
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.upload-preview__actions {
  display: flex;
  gap: var(--space-3);
}

.upload-preview__confirm,
.upload-preview__cancel {
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 600;
}

.upload-preview__confirm {
  background: var(--color-accent);
  color: var(--c-white);

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
}

.upload-preview__cancel {
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}
</style>
