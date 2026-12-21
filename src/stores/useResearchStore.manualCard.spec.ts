import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useResearchStore, setAnalysisProviderFactory } from './useResearchStore'
import type { SpeakerSegment } from '../domain/types'

vi.mock('../featureFlags', () => ({ MOCK_MODE: false }))

const segments: SpeakerSegment[] = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days.', startTime: 0, endTime: 3 },
  { id: 'seg-2', speakerId: 'Speaker_01', text: 'Approvals take days. Approvals take days.' },
]

function storeWithSegments() {
  setActivePinia(createPinia())
  setAnalysisProviderFactory(() => ({ analyze: () => new Promise(() => {}), cancel: vi.fn() }) as never)
  const store = useResearchStore()
  void store.analyzeSegments(segments, 'Interview 1')
  return store
}

describe('useResearchStore.createManualCard with a location', () => {
  beforeEach(() => vi.clearAllMocks())

  it('places the card by the given segment and offsets, not by searching the text', () => {
    const store = storeWithSegments()

    // The second occurrence in seg-2: a text search would find the first.
    store.createManualCard('Approvals take days.', 'Speaker_01', { segmentId: 'seg-2', startOffset: 21, endOffset: 41 })

    const card = store.currentProject!.jobCards[0]!
    expect(card.evidence).toEqual([
      { segmentId: 'seg-2', speakerId: 'Speaker_01', text: 'Approvals take days.', startOffset: 21, endOffset: 41, match: 'exact' },
    ])
    expect(card.speakerOutcomes[0]!.evidence).toEqual(card.evidence)
  })

  it('gives evidence without timestamps for a segment without timestamps', () => {
    const store = storeWithSegments()

    store.createManualCard('take days', 'Speaker_01', { segmentId: 'seg-2', startOffset: 10, endOffset: 19 })

    const [ev] = store.currentProject!.jobCards[0]!.evidence
    expect(ev).toEqual({ segmentId: 'seg-2', speakerId: 'Speaker_01', text: 'take days', startOffset: 10, endOffset: 19, match: 'exact' })
  })

  it('creates no card without a location', () => {
    const store = storeWithSegments()

    store.createManualCard('Approvals take days.', 'Speaker_01')

    expect(store.currentProject!.jobCards).toEqual([])
  })
})
