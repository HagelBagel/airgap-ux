<template>
  <div class="research-workbench">
    <div class="transcript-column">
      <div class="transcript-container">
        <div v-for="block in transcriptBlocks" :key="block.segmentId" class="transcript-block" :data-segment-id="block.segmentId">
          <span class="speaker-id">{{ block.speakerId }}</span>
          <!-- Keep the contents of this <p> on one line: whitespace between the <mark>/<span> nodes would render as extra spaces in the transcript text. -->
          <p ref="transcriptParagraphs" tabindex="0" @mouseup="handleSelection($event, block.speakerId)" @keyup="handleKeyboardSelection($event, block.speakerId)"><component :is="segment.highlighted ? 'mark' : 'span'" v-for="(segment, segmentIndex) in highlightSegments(block)" :key="segmentIndex" :class="{ 'highlight-active': segment.highlighted }">{{ segment.text }}</component></p>
        </div>
      </div>
    </div>
    <div class="job-cards-column">
      <div class="job-cards-column__header">
        <h2 class="job-cards-column__title">Desired Outcomes</h2>
        <span class="job-cards-column__count">{{ outcomeCountLabel }}</span>
      </div>
      <JobCardsTable
        :cards="jobCards" 
        :active-card-id="activeCardId" 
        @card-hover="activeCardId = $event" 
        @card-click="scrollToEvidence"
      />
    </div>
    
    <!-- Floating menu for text selection -->
    <div 
      v-if="showFloatingMenu" 
      class="floating-menu"
      role="toolbar"
      aria-label="Selection actions"
      @keydown.esc="closeMenuToTranscript"
      @focusout="handleMenuFocusOut"
      :style="{ 
        left: floatingMenuPosition.x + 'px', 
        top: floatingMenuPosition.y + 'px'
      }"
    >
      <button ref="createCardButton" @click="createCard" class="create-card-btn">
        Create Card
      </button>
    </div>
    <div class="research-workbench__announcer" role="status" aria-live="polite">{{ announcement }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import JobCardsTable from './job-cards/JobCardsTable.vue'
import { useResearchStore } from '../stores/useResearchStore'
import { splitByRanges, type HighlightSegment } from '../domain/transcript/splitHighlights'

interface TranscriptBlock {
  segmentId: string
  speakerId: string
  text: string
}

interface Props {
  transcriptBlocks: readonly TranscriptBlock[]
}

defineProps<Props>()

const store = useResearchStore()
const jobCards = computed(() => store.currentProject?.jobCards ?? [])
const outcomeCountLabel = computed(() => {
  const count = jobCards.value.length
  return `${count} ${count === 1 ? 'outcome' : 'outcomes'}`
})

// Card hover sync state
const activeCardId = ref<string | null>(null)

// Text selection state
const showFloatingMenu = ref(false)
const floatingMenuPosition = ref({ x: 0, y: 0 })
const selectedText = ref('')
const selectedSpeakerId = ref('')
const createCardButton = ref<HTMLButtonElement | null>(null)
const transcriptParagraphs = ref<HTMLElement[]>([])
const announcement = ref('')
let focusReturnTarget: HTMLElement | null = null
let dismissedText = ''

// Evidence counts only if its offsets still slice the segment text back to the cached text
function evidenceRanges(block: TranscriptBlock, evidence: readonly { segmentId: string, startOffset: number, endOffset: number, text: string }[]): Array<[number, number]> {
  return evidence
    .filter(e => e.segmentId === block.segmentId && block.text.slice(e.startOffset, e.endOffset) === e.text)
    .map(e => [e.startOffset, e.endOffset])
}

// Mark the active card's evidence by its offsets in this block's segment; the segments are rendered as text nodes, never as HTML
function highlightSegments(block: TranscriptBlock): HighlightSegment[] {
  const text = block.text
  const activeCard = activeCardId.value
    ? jobCards.value.find(card => card.id === activeCardId.value)
    : undefined
  if (!activeCard) return [{ text, highlighted: false }]

  return splitByRanges(text, evidenceRanges(block, activeCard.evidence))
}

// Scroll-to-Source functionality
function scrollToEvidence(cardId: string): void {
  const card = jobCards.value.find(c => c.id === cardId)
  if (!card) return
  
  // Find the first transcript block that is the segment of one of the card's evidence items
  const evidenceSegmentIds = new Set(card.evidence.map(e => e.segmentId))
  if (evidenceSegmentIds.size === 0) return

  const blockElements = document.querySelectorAll<HTMLElement>('.transcript-block')

  for (const block of blockElements) {
    if (evidenceSegmentIds.has(block.dataset.segmentId ?? '')) {
      // Scroll to the transcript block smoothly
      block.scrollIntoView({ 
        behavior: 'smooth',
        block: 'start'
      })
      
      // Briefly highlight the found block
      block.classList.add('transcript-block--highlighted')
      setTimeout(() => {
        block.classList.remove('transcript-block--highlighted')
      }, 2000)
      
      break
    }
  }
}

// Text of the selection limited to the paragraph, so other blocks' text is never attributed to this speaker
function selectedTextWithin(selection: Selection, paragraph: HTMLElement): string {
  if (!selection.rangeCount) return selection.toString().trim()
  const range = selection.getRangeAt(0).cloneRange()
  const bounds = document.createRange()
  bounds.selectNodeContents(paragraph)
  if (range.compareBoundaryPoints(Range.START_TO_START, bounds) < 0) range.setStart(bounds.startContainer, bounds.startOffset)
  if (range.compareBoundaryPoints(Range.END_TO_END, bounds) > 0) range.setEnd(bounds.endContainer, bounds.endOffset)
  return range.toString().trim()
}

// Shared by mouse and keyboard: read the selection inside the paragraph and open the menu. Returns false if nothing is selected.
function openMenuForSelection(speakerId: string, paragraph: HTMLElement, position: () => { x: number, y: number }): boolean {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed) {
    showFloatingMenu.value = false
    dismissedText = ''
    return false
  }

  const text = selectedTextWithin(selection, paragraph)
  if (!text) return false

  selectedText.value = text
  selectedSpeakerId.value = speakerId
  floatingMenuPosition.value = position()
  showFloatingMenu.value = true
  return true
}

function handleSelection(event: MouseEvent, speakerId: string): void {
  openMenuForSelection(speakerId, event.currentTarget as HTMLElement, () => ({
    // Position floating menu near mouse
    x: event.clientX + 10,
    y: event.clientY - 40
  }))
}

// Keyboard selection (Shift+arrows, Ctrl+A, ...): open the menu next to the selection and move focus into it
function handleKeyboardSelection(event: KeyboardEvent, speakerId: string): void {
  // Leaving the menu (Esc) or tabbing through must not reopen it
  if (event.key === 'Escape' || event.key === 'Tab') return

  const paragraph = event.currentTarget as HTMLElement
  const selection = window.getSelection()
  // After the menu was dismissed, only an actual change of the selection reopens it
  if (selection && !selection.isCollapsed && dismissedText && selectedTextWithin(selection, paragraph) === dismissedText) return

  const opened = openMenuForSelection(speakerId, paragraph, () => {
    const rangeRect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null
    const rect = rangeRect && (rangeRect.width || rangeRect.height) ? rangeRect : paragraph.getBoundingClientRect()
    return { x: rect.left, y: rect.bottom + 4 }
  })
  if (!opened) return
  dismissedText = ''
  focusReturnTarget = paragraph
  void nextTick(() => createCardButton.value?.focus())
}

function resetMenu(): void {
  showFloatingMenu.value = false
  selectedText.value = ''
  selectedSpeakerId.value = ''
  focusReturnTarget = null
}

function closeMenuToTranscript(): void {
  const target = focusReturnTarget ?? transcriptParagraphs.value[0]
  dismissedText = selectedText.value
  resetMenu()
  void nextTick(() => target?.focus())
}

// Tabbing out of the menu closes it; a null relatedTarget (e.g. a click on a button in Safari) is ignored
function handleMenuFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (!next || (event.currentTarget as HTMLElement).contains(next)) return
  dismissedText = selectedText.value
  resetMenu()
}

function createCard(): void {
  const returnTarget = document.activeElement === createCardButton.value ? focusReturnTarget : null
  store.createManualCard(selectedText.value, selectedSpeakerId.value)
  // Clear first so that screen readers announce every creation, not just the first
  announcement.value = ''
  void nextTick(() => { announcement.value = 'Job card created from the selected text' })

  dismissedText = ''
  resetMenu()
  window.getSelection()?.removeAllRanges()
  if (returnTarget) void nextTick(() => returnTarget.focus())
}
</script>

<style scoped>
.research-workbench {
  display: grid;
  grid-template-columns: 40% 60%;
  height: 100vh;
}

.transcript-column {
  overflow-y: auto;
  padding: 1rem;
  border-right: 1px solid var(--color-border);
}

.job-cards-column {
  overflow-y: auto;
  padding: 1rem;
}

.job-cards-column__header {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.job-cards-column__title {
  margin: 0;
  font-size: var(--text-xl);
  color: var(--color-text);
}

.job-cards-column__count {
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.transcript-container {
  max-height: calc(100vh - 2rem);
}

.transcript-block {
  margin-bottom: 1rem;
}

.speaker-id {
  /* Must stay at least 4.5:1 on the selected block's background, which --color-text-muted does not reach */
  display: inline-block;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--c-slate-600);
  margin-bottom: 0.25rem;
}

.transcript-block p {
  margin: 0;
  line-height: 1.5;
  cursor: text;
  user-select: text;
}

.transcript-block p:hover {
  background-color: var(--color-accent-bg);
}

.research-workbench__announcer {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.floating-menu {
  position: fixed;
  z-index: 1000;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  box-shadow: var(--shadow-lg);
  padding: 4px;
}

.create-card-btn {
  background: var(--color-accent);
  color: var(--color-on-accent);
  border: none;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  &:hover {
    background: var(--color-accent-hover);
  }

  &:active {
    background: var(--color-accent-active);
  }
}

/* Transcript highlighting */
.highlight-active {
  background-color: var(--color-highlight-bg);
  color: var(--color-text);
  /* The fill alone is too faint to be the cue, so the underline carries it and must stay at least 3:1 against --color-highlight-bg and the block backgrounds */
  text-decoration: underline;
  text-decoration-color: var(--color-accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
  padding: 1px 2px;
  border-radius: 2px;
  transition: background-color 0.2s ease-in-out;
}

/* Scroll-to-Source highlighting */
.transcript-block--highlighted {
  background-color: var(--c-forest-100);
  border-left: 3px solid var(--color-accent);
  transition: all 0.3s ease-in-out;
}
</style>