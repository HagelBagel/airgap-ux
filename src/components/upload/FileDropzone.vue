<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{ disabled?: boolean }>()

const emit = defineEmits<{
  (e: 'files-selected', files: File[]): void
  /** Files were chosen or dropped, but none was a .txt file. */
  (e: 'files-rejected'): void
}>()

const ACCEPTED_TYPES = '.txt'

const isDragging  = ref(false)
const fileInputEl = ref<HTMLInputElement | null>(null)

function onDrop(e: DragEvent): void {
  isDragging.value = false
  if (props.disabled) return
  select(Array.from(e.dataTransfer?.files ?? []))
}

function onDragEnter(): void { if (!props.disabled) isDragging.value = true }
function onDragLeave(): void { isDragging.value = false }

function openBrowser(): void {
  if (props.disabled) return
  fileInputEl.value?.click()
}

function onInputChange(e: Event): void {
  select(Array.from((e.target as HTMLInputElement).files ?? []))
  // Reset so the same file can be re-selected after a reset.
  ;(e.target as HTMLInputElement).value = ''
}

function select(dropped: File[]): void {
  if (!dropped.length) return
  const files = dropped.filter(isTextFile)
  if (files.length) emit('files-selected', files)
  else emit('files-rejected')
}

// The browser's MIME type for .txt is unreliable, so go by the name.
function isTextFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.txt')
}
</script>

<template>
  <div
    class="dropzone"
    :class="{ 'dropzone--active': isDragging, 'dropzone--disabled': disabled }"
    :aria-disabled="disabled || undefined"
    role="region"
    aria-label="Transcript drop zone"
    @dragenter.prevent="onDragEnter"
    @dragleave.prevent="onDragLeave"
    @dragover.prevent
    @drop.prevent="onDrop"
  >
    <!-- Hidden file input — triggered by the Browse button -->
    <input
      ref="fileInputEl"
      class="dropzone__input"
      type="file"
      :accept="ACCEPTED_TYPES"
      :disabled="disabled"
      aria-hidden="true"
      tabindex="-1"
      @change="onInputChange"
    />

    <div class="dropzone__content">
      <!-- Upload icon -->
      <svg
        class="dropzone__icon"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        <polyline points="16 6 12 2 8 6" />
        <line x1="12" y1="2" x2="12" y2="15" />
      </svg>

      <p class="dropzone__title">
        {{ isDragging ? 'Release to upload' : 'Drop a transcript here' }}
      </p>
      <p class="dropzone__subtitle">Plain text (.txt), up to 1 MB</p>

      <button
        class="dropzone__browse-btn"
        type="button"
        :disabled="disabled"
        @click="openBrowser"
      >
        Browse files
      </button>
    </div>
  </div>
</template>

<style scoped>
.dropzone {
  border: 2px dashed var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-12) var(--space-8);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-surface);
  cursor: default;
  transition:
    border-color var(--duration-base) var(--ease-out),
    background   var(--duration-base) var(--ease-out);

  &.dropzone--disabled {
    opacity: 0.6;
  }

  &.dropzone--active {
    border-color: var(--color-accent);
    background: var(--color-accent-bg);

    .dropzone__icon {
      color: var(--color-accent);
      transform: translateY(-4px);
    }

    .dropzone__title {
      color: var(--color-accent);
    }
  }
}

.dropzone__input {
  display: none;
}

.dropzone__content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  text-align: center;
  pointer-events: none;
}

.dropzone__icon {
  width: 48px;
  height: 48px;
  color: var(--color-text-muted);
  transition:
    color     var(--duration-base) var(--ease-out),
    transform var(--duration-base) var(--ease-out);
}

.dropzone__title {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--color-text);
  letter-spacing: -0.01em;
  transition: color var(--duration-base) var(--ease-out);
}

.dropzone__subtitle {
  font-size: var(--text-sm);
  color: var(--color-text-muted);
  letter-spacing: 0.04em;
}

.dropzone__browse-btn {
  pointer-events: all;
  margin-top: var(--space-1);
  padding: var(--space-2) var(--space-5);
  background: var(--color-accent);
  color: var(--c-white);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.02em;
  transition:
    background var(--duration-fast) var(--ease-out),
    transform  var(--duration-fast) var(--ease-out);

  &:hover {
    background: var(--c-forest-800);
    transform: translateY(-1px);
  }

  &:active {
    transform: translateY(0);
  }
}
</style>
