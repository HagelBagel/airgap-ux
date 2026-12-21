import { describe, it, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useResearchStore, setAnalysisProviderFactory } from './useResearchStore'
import type { Evidence, JobCard, SpeakerOutcome, SpeakerSegment } from '../domain/types'

vi.mock('../featureFlags', () => ({ MOCK_MODE: false }))

const segments: SpeakerSegment[] = [{ id: 'seg-1', speakerId: 'P1', text: 'text' }]

function ev(id: string, speakerId: string, startOffset = 0, endOffset = 4): Evidence {
  return { segmentId: id, speakerId, startOffset, endOffset, text: 'text', match: 'exact' }
}

function outcome(speakerId: string, importance: number, satisfaction: number, evidence: Evidence[]): SpeakerOutcome {
  return { speakerId, description: 'd', importance, satisfaction, opportunityScore: 0, evidence }
}

function card(id: string, outcomes: SpeakerOutcome[]): JobCard {
  return {
    id, description: 'd', averageImportance: 1, averageSatisfaction: 1, opportunityScore: 1,
    hasTension: false, evidence: outcomes.flatMap(o => o.evidence), speakerOutcomes: outcomes,
  }
}

async function storeWith(jobCards: JobCard[]) {
  setActivePinia(createPinia())
  setAnalysisProviderFactory(() => ({
    analyze: () => Promise.resolve({ jobCards, usedFallback: false }),
    cancel: vi.fn(),
  }) as never)
  const store = useResearchStore()
  await store.analyzeSegments(segments, 'Interview 1')
  return store
}

describe('useResearchStore.mergeCards, fix round', () => {
  it('keeps an excerpt cited by both cards once on the rating and once on the card', async () => {
    const shared = ev('seg-s', 'P1', 2, 9)
    const store = await storeWith([
      card('A', [outcome('P1', 8, 2, [shared, ev('seg-a', 'P1')])]),
      card('B', [outcome('P1', 2, 9, [{ ...shared }, ev('seg-b', 'P1')])]),
    ])

    store.mergeCards(['A', 'B'])

    const merged = store.currentProject!.jobCards[0]!
    const keyOf = (e: Evidence) => `${e.segmentId}:${e.startOffset}:${e.endOffset}`
    expect(merged.speakerOutcomes[0]!.evidence.map(keyOf)).toEqual(['seg-s:2:9', 'seg-a:0:4', 'seg-b:0:4'])
    expect(merged.evidence.map(keyOf).filter(k => k === 'seg-s:2:9')).toHaveLength(1)
  })

  it('drops an override that only a merged card has: the field is computed and the override is null', async () => {
    const store = await storeWith([
      card('A', [outcome('P1', 8, 2, [ev('seg-a', 'P1')]), outcome('P2', 6, 4, [ev('seg-a2', 'P2')])]),
      card('B', [outcome('P3', 4, 6, [ev('seg-b', 'P3')])]),
    ])
    store.updateCardScore('B', { importance: 9, satisfaction: 7 })

    store.mergeCards(['A', 'B'])

    // Computed: I = (8+6+4)/3 = 6, S = (2+4+6)/3 = 4
    const merged = store.currentProject!.jobCards[0]!
    expect(merged.importanceOverride).toBeNull()
    expect(merged.satisfactionOverride).toBeNull()
    expect(merged.averageImportance).toBe(6)
    expect(merged.averageSatisfaction).toBe(4)
  })

  it('follows the order of cardIds, not the table order, when three cards are merged', async () => {
    // Table order A, B, C; cardIds order A, C, B: C is listed before B, so C's P3 wins.
    const store = await storeWith([
      card('A', [outcome('P1', 5, 5, [ev('seg-a', 'P1')])]),
      card('B', [outcome('P3', 1, 1, [ev('seg-b3', 'P3')])]),
      card('C', [outcome('P3', 9, 9, [ev('seg-c3', 'P3')])]),
    ])

    store.mergeCards(['A', 'C', 'B'])

    const p3 = store.currentProject!.jobCards[0]!.speakerOutcomes.filter(o => o.speakerId === 'P3')
    expect(p3).toHaveLength(1)
    expect(p3[0]!.importance).toBe(9)
    expect(p3[0]!.satisfaction).toBe(9)
    expect(p3[0]!.evidence.map(e => e.segmentId)).toEqual(['seg-c3', 'seg-b3'])
  })
})
