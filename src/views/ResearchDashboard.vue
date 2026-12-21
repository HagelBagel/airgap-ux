<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useResearchStore, MOCK_MODE } from '../stores/useResearchStore'
import { useProjectsStore } from '../stores/useProjectsStore'
import { useTranscriptsStore } from '../stores/useTranscriptsStore'
import { MAX_TEXT_BYTES } from '../services/api/transcriptsApi'
import type { UploadInput } from '../services/api/transcriptsApi'
import { messageOf } from '../services/api/messageOf'
import type { SpeakerSegment } from '../domain/types'
import { UNKNOWN_SPEAKER } from '../domain/transcript/parsePlainTextTranscript'
import { MOCK_SEGMENTS } from '../services/ai/mockData'
import ResearchWorkbench from '../components/ResearchWorkbench.vue'
import ProcessingStatus from '../components/ProcessingStatus.vue'
import AppHeader from '../components/AppHeader.vue'
import FileDropzone from '../components/upload/FileDropzone.vue'
import TranscriptUploadPreview from '../components/upload/TranscriptUploadPreview.vue'
import TranscriptUploadResult from '../components/upload/TranscriptUploadResult.vue'

const props = defineProps<{ id: string }>()

const store = useResearchStore()
const projects = useProjectsStore()
const transcripts = useTranscriptsStore()

// ── Open Project ─────────────────────────────────────────────────────────────
// There is no GET /api/projects/:id yet, so the name comes from the list.

const project = computed(() => projects.byId(props.id))

/** The id `store.openProject` last ran for; the dashboard waits for it. */
const openedId = ref<string | null>(null)
const isOpen = computed(() => openedId.value === props.id && project.value !== undefined)

async function openFromList(id: string, refresh = false): Promise<void> {
  await (refresh ? projects.load() : projects.ensureLoaded())
  const found = projects.byId(id)
  // Ignore a lookup that finished after the route moved on to another id.
  if (!found || id !== props.id) return
  // Opening a different Project discards the in-memory analysis.
  refusal.value = null
  store.openProject(found)
  openedId.value = id
  void transcripts.load(id)
}

/** The file chosen but not yet sent. The text is personal data: memory only. */
const pending = ref<UploadInput | null>(null)
const fileNotice = ref<string | null>(null)
// Bumped when the Project changes, so a file read that finishes late is dropped.
let fileToken = 0

watch(() => props.id, (id) => {
  // Nothing of the previous Project's transcripts, name list or chosen file may linger.
  transcripts.reset()
  pending.value = null
  fileNotice.value = null
  fileToken++
  return openFromList(id)
}, { immediate: true })

// The name list is personal data held in memory only: drop it when leaving the page.
onBeforeUnmount(() => {
  fileToken++
  transcripts.reset()
})

// ── Derived UI state ──────────────────────────────────────────────────────────

const transcriptBlocks = computed(() =>
  (store.currentProject?.segments ?? []).map((s) => ({ segmentId: s.id, speakerId: s.speakerId, text: s.text })))
const isIdle     = computed(() => store.processingStage === 'idle')
const hasResults = computed(() =>
  (store.currentProject?.jobCards?.length ?? 0) > 0,
)

// ── Actions ───────────────────────────────────────────────────────────────────

/** Set when a run is refused because another analysis is still running. */
const refusal = ref<string | null>(null)

/** Runs the analysis; a refused run (another one is active) is shown instead of thrown. */
async function runAnalysis(segments: SpeakerSegment[]): Promise<void> {
  if (!project.value) return
  refusal.value = null
  try {
    await store.analyzeSegments(segments, project.value.name)
  } catch (e) {
    refusal.value = messageOf(e)
  }
}

// In Mock Mode the sample transcript keeps the analysis UI usable without an upload.
function analyzeSampleTranscript(): Promise<void> {
  return runAnalysis(MOCK_SEGMENTS)
}

const uploading = computed(() => transcripts.uploadStatus === 'uploading')

/** "Try again" after a failed analysis: clears the analysis only. */
function resetAnalysis(): void {
  refusal.value = null
  store.resetProject()
}

/** "Start over": the analysis, the chosen file, a file being read and the upload outcome. */
function reset(): void {
  if (uploading.value) return
  fileToken++
  pending.value = null
  fileNotice.value = null
  transcripts.clearUpload()
  resetAnalysis()
}

// -- Transcript upload ---------------------------------------------------------

async function onFilesSelected(files: File[]): Promise<void> {
  if (uploading.value) return
  const token = ++fileToken
  const file = files[0]
  if (!file) return
  transcripts.clearUpload()
  pending.value = null
  fileNotice.value = files.length > 1 ? 'Only the first file was used: upload one transcript at a time.' : null
  if (file.size > MAX_TEXT_BYTES) {
    fileNotice.value = `${file.name} is larger than 1 MB, which is the limit for one transcript.`
    return
  }
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    if (token !== fileToken) return
    fileNotice.value = `Could not read ${file.name}.`
    return
  }
  if (token !== fileToken) return
  try {
    // Strict: a Windows-1252 file would otherwise turn its names into U+FFFD. A byte order mark is stripped.
    pending.value = { filename: file.name, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } catch {
    fileNotice.value = `${file.name} is not valid UTF-8. Save the file as UTF-8 and choose it again.`
  }
}

function onFilesRejected(): void {
  fileToken++
  pending.value = null
  fileNotice.value = 'Only plain-text (.txt) transcripts can be uploaded.'
}

async function confirmUpload(): Promise<void> {
  const file = pending.value
  const projectId = props.id
  if (!file || transcripts.uploadStatus === 'uploading') return
  await transcripts.upload(projectId, file)
  if (projectId !== props.id) return
  // Keep the preview on an error so the researcher can try again.
  if (transcripts.uploadStatus === 'done' || transcripts.uploadStatus === 'duplicate') pending.value = null
}

function cancelUpload(): void {
  if (uploading.value) return
  fileToken++
  pending.value = null
  fileNotice.value = null
  transcripts.clearUpload()
}

async function chooseTranscript(id: string): Promise<void> {
  refusal.value = null
  await transcripts.select(props.id, id)
}

// Segments before the first speaker have no label; analysis still needs an id.
function analyzeSelected(): Promise<void> {
  const transcript = transcripts.selected
  if (!transcript) return Promise.resolve()
  return runAnalysis(transcript.segments.map((s) => ({ id: s.id, speakerId: s.speakerLabel ?? UNKNOWN_SPEAKER, text: s.text })))
}

</script>

<template>
  <div class="dashboard">

    <AppHeader>
      <button
        v-if="isOpen && store.currentProject"
        class="dashboard__reset-btn"
        type="button"
        :disabled="uploading"
        @click="reset"
      >
        ↺ Start over
      </button>
    </AppHeader>

    <main class="dashboard__body">
      <div class="dashboard__page-heading">
        <RouterLink class="dashboard__back" to="/">← Projects</RouterLink>
        <!-- The page's one <h1>: the Project name, or a generic label until it is known. -->
        <h1 class="dashboard__title">{{ project?.name ?? 'Project' }}</h1>
      </div>

      <!-- ── Project lookup states ───────────────────────────────────────────── -->
      <template v-if="!isOpen">
        <div v-if="projects.status === 'error'" class="dashboard__error" role="alert">
          <p class="dashboard__error-text">Could not load the project: {{ projects.error }}</p>
          <button class="dashboard__error-retry" type="button" @click="openFromList(props.id, true)">Try again</button>
        </div>
        <div v-else-if="projects.status === 'ready' && !project" class="dashboard__lookup">
          <p>Project not found.</p>
          <RouterLink to="/">Back to projects</RouterLink>
        </div>
        <p v-else class="dashboard__lookup">Loading project…</p>
      </template>

      <!-- ── Main content ────────────────────────────────────────────────────── -->
      <template v-else>

        <!-- Processing status strip -->
        <ProcessingStatus
          :stage="store.processingStage"
          :load-progress="store.loadProgress"
          :progress-detail="store.processingDetail"
          :used-fallback="store.usedFallback"
          :started-at="store.processingStartedAt"
          :allow-calibration-learning="!MOCK_MODE"
        />

        <!-- Transcript upload and list -->
        <section class="dashboard__section" aria-labelledby="transcripts-title">
          <h2 id="transcripts-title" class="dashboard__section-title">Transcripts</h2>

          <FileDropzone :disabled="uploading" @files-selected="onFilesSelected" @files-rejected="onFilesRejected" />

          <p v-if="fileNotice" class="dashboard__error-text" role="alert">{{ fileNotice }}</p>

          <TranscriptUploadPreview
            v-if="pending"
            :filename="pending.filename"
            :text="pending.text"
            :busy="transcripts.uploadStatus === 'uploading'"
            @confirm="confirmUpload"
            @cancel="cancelUpload"
          />

          <!-- One live region, always in the DOM, so changes are announced. -->
          <div role="status" aria-live="polite">
            <p v-if="uploading">Uploading…</p>
            <p v-if="transcripts.listStatus === 'loading'">Loading transcripts…</p>
            <p v-if="transcripts.selectStatus === 'loading'">Loading transcript…</p>
          </div>
          <p v-if="transcripts.uploadStatus === 'error'" class="dashboard__error-text" role="alert">
            Upload failed: {{ transcripts.error }}
          </p>
          <div v-if="transcripts.uploadStatus === 'duplicate'" class="dashboard__warning" role="alert" data-testid="duplicate-warning">
            This transcript is already uploaded as "{{ transcripts.duplicate?.title }}". Nothing was added.
          </div>
          <TranscriptUploadResult
            v-if="transcripts.uploadStatus === 'done'"
            :speakers="transcripts.lastSpeakers"
            @dismiss="transcripts.clearUpload()"
          />

          <div v-if="transcripts.listStatus === 'error'" class="dashboard__error" role="alert">
            <p class="dashboard__error-text">Could not load the transcripts: {{ transcripts.listError }}</p>
            <button class="dashboard__error-retry" type="button" @click="transcripts.load(props.id)">Try again</button>
          </div>
          <ul v-else-if="transcripts.transcripts.length" class="dashboard__transcripts">
            <li v-for="t in transcripts.transcripts" :key="t.id">
              <button
                class="dashboard__transcript"
                :class="{ 'dashboard__transcript--selected': transcripts.selected?.id === t.id }"
                type="button"
                data-testid="transcript-item"
                :aria-pressed="transcripts.selected?.id === t.id"
                @click="chooseTranscript(t.id)"
              >
                {{ t.title }}
              </button>
            </li>
          </ul>
          <p v-else-if="transcripts.listStatus === 'ready'" class="dashboard__hint">No transcripts yet. Upload a .txt file to start.</p>

          <p v-if="transcripts.selectStatus === 'error'" class="dashboard__error-text" role="alert">
            Could not load the transcript: {{ transcripts.selectError }}
          </p>
          <div v-else-if="transcripts.selected" class="dashboard__selected">
            <p>{{ transcripts.selected.title }}: {{ transcripts.selected.segments.length }} segments</p>
            <button
              class="dashboard__import-btn"
              type="button"
              data-testid="analyze-transcript"
              :disabled="!isIdle || transcripts.selected.segments.length === 0"
              @click="analyzeSelected"
            >
              Analyse this transcript
            </button>
            <p v-if="!isIdle" class="dashboard__hint" data-testid="analyze-hint">
              An analysis is running or done. Use Start over to analyse again.
            </p>
          </div>

          <button
            v-if="MOCK_MODE && isIdle"
            class="dashboard__import-btn"
            type="button"
            @click="analyzeSampleTranscript"
          >
            Analyse sample transcript
          </button>
        </section>

        <p v-if="refusal" class="dashboard__error-text" role="alert">{{ refusal }}</p>

        <!-- Error state -->
        <section v-if="store.processingStage === 'error'" class="dashboard__section">
          <div class="dashboard__error" role="alert">
            <svg class="dashboard__error-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"/>
            </svg>
            <p class="dashboard__error-text">{{ store.error }}</p>
            <button class="dashboard__error-retry" type="button" @click="resetAnalysis">
              Try again
            </button>
          </div>
        </section>


        <!-- Results grid: stays visible after processing is done -->
        <section v-if="hasResults" class="dashboard__section">
          <ResearchWorkbench :transcriptBlocks="transcriptBlocks" />
        </section>

        <!-- Empty state after successful processing with no results -->
        <section
          v-if="store.processingStage === 'done' && !hasResults"
          class="dashboard__section"
        >
          <div class="dashboard__empty">
            <p>No outcomes could be extracted from this transcript.</p>
            <p class="dashboard__empty-hint">Try a longer interview, or check the transcript in the store.</p>
            <button class="dashboard__reset-btn" type="button" :disabled="uploading" @click="reset">
              Start over
            </button>
          </div>
        </section>

      </template>
    </main>
  </div>
</template>

<style scoped>
/* ── Layout ──────────────────────────────────────────────────────────────────── */
.dashboard {
  min-height: 100dvh;
  display: grid;
  grid-template-rows: auto 1fr;
}

/* ── Page heading ────────────────────────────────────────────────────────────── */
.dashboard__page-heading {
  display: grid;
  gap: var(--space-2);
}

.dashboard__back {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-muted);
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: var(--color-accent);
  }
}

.dashboard__lookup {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  padding: var(--space-8);
  text-align: center;
  color: var(--color-text-muted);
}

.dashboard__logo {
  width: 28px;
  height: 28px;
  color: var(--color-accent);
}

.dashboard__title {
  font-size: var(--text-2xl);
  font-weight: 700;
  overflow-wrap: anywhere;
  letter-spacing: -0.03em;
  color: var(--color-text);
}

.dashboard__mock-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  background: var(--c-forest-50);
  color: var(--c-forest-700);
  border: 1px solid var(--c-forest-200);
  border-radius: var(--radius-full);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}


.dashboard__mock-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-forest-500);
  /* Slow pulse to draw attention without being distracting */
  animation: pulse 2.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0.4; }
}

.dashboard__reset-btn {
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-muted);
  transition:
    border-color var(--duration-fast),
    color        var(--duration-fast);
}

.dashboard__reset-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* ── Body ────────────────────────────────────────────────────────────────────── */
.dashboard__body {
  padding: var(--space-8) var(--space-6);
  max-width: 1200px;
  width: 100%;
  margin-inline: auto;
  display: grid;
  gap: var(--space-8);
  align-content: start;
}

.dashboard__section {
  display: grid;
  gap: var(--space-4);
}

/* ── Error state ─────────────────────────────────────────────────────────────── */
.dashboard__error {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: var(--radius-lg);
  color: #991b1b;
}

.dashboard__error-icon {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: #dc2626;
}

.dashboard__error-text {
  flex: 1;
  font-size: var(--text-sm);
}

.dashboard__error-retry {
  padding: var(--space-1) var(--space-3);
  border: 1px solid #fca5a5;
  border-radius: var(--radius-md);
  font-size: var(--text-xs);
  font-weight: 600;
  color: #991b1b;
  background: var(--c-white);
  transition: background var(--duration-fast);
}

.dashboard__error-retry:hover {
  background: #fef2f2;
}



/* -- Transcripts ---------------------------------------------------------------- */
.dashboard__section-title {
  font-size: var(--text-lg);
  font-weight: 700;
}

.dashboard__hint {
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.dashboard__warning {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  background: var(--color-danger-bg);
  color: var(--color-danger);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.dashboard__transcripts {
  list-style: none;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.dashboard__transcript {
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;

  &:hover,
  &.dashboard__transcript--selected {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }
}

.dashboard__selected {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.dashboard__import-btn {
  justify-self: start;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-accent);
  transition:
    background var(--duration-fast),
    color      var(--duration-fast);
}

.dashboard__import-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dashboard__import-btn:hover:not(:disabled) {
  background: var(--color-accent);
  color: var(--c-white);
}

/* ── Empty state ─────────────────────────────────────────────────────────────── */
.dashboard__empty {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-8);
  text-align: center;
  color: var(--color-text-muted);
}

.dashboard__empty-hint {
  font-size: var(--text-sm);
}
</style>
