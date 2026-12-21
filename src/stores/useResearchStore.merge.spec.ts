import { describe, it, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useResearchStore, setAnalysisProviderFactory } from './useResearchStore'
import type { Evidence, JobCard, SpeakerOutcome, SpeakerSegment } from '../domain/types'

vi.mock('../featureFlags', () => ({ MOCK_MODE: false }))

const segments: SpeakerSegment[] = [{ id: 'seg-1', speakerId: 'P1', text: 'text' }]

function ev(id: string, speakerId: string): Evidence {
  return { segmentId: id, speakerId, startOffset: 0, endOffset: 4, text: 'text', match: 'exact' }
}

function outcome(speakerId: string, importance: number, satisfaction: number, evidence: Evidence[]): SpeakerOutcome {
  return { speakerId, description: 'd', importance, satisfaction, opportunityScore: 0, evidence }
}

function card(id: string, outcomes: SpeakerOutcome[]): JobCard {
  // The stored card-level numbers are deliberately wrong: they must be derived from the ratings.
  return {
    id, description: 'd', averageImportance: 1, averageSatisfaction: 1, opportunityScore: 1,
    hasTension: false, evidence: outcomes.flatMap(o => o.evidence), speakerOutcomes: outcomes,
  }
}

const eA1 = ev('seg-a1', 'P1')
const eA2 = ev('seg-a2', 'P2')
const eB1 = ev('seg-b1', 'P1')
const eB3 = ev('seg-b3', 'P3')

async function storeWithTwoCards() {
  setActivePinia(createPinia())
  const jobCards = [
    card('A', [outcome('P1', 8, 2, [eA1]), outcome('P2', 6, 4, [eA2])]),
    card('B', [outcome('P1', 2, 9, [eB1]), outcome('P3', 4, 6, [eB3])]),
  ]
  setAnalysisProviderFactory(() => ({
    analyze: () => Promise.resolve({ jobCards, usedFallback: false }),
    cancel: vi.fn(),
  }) as never)
  const store = useResearchStore()
  await store.analyzeSegments(segments, 'Interview 1')
  return store
}

describe('useResearchStore.mergeCards (ADR 0004)', () => {
  it('keeps the primary rating per participant and moves the other card\'s evidence onto it', async () => {
    const store = await storeWithTwoCards()

    store.mergeCards(['A', 'B'])

    const merged = store.currentProject!.jobCards
    expect(merged).toHaveLength(1)
    const p1 = merged[0]!.speakerOutcomes.filter(o => o.speakerId === 'P1')
    expect(p1).toHaveLength(1)
    expect(p1[0]!.importance).toBe(8)
    expect(p1[0]!.satisfaction).toBe(2)
    expect(p1[0]!.evidence).toEqual([eA1, eB1])
  })

  it('moves a participant who is only on the merged card over to the primary card', async () => {
    const store = await storeWithTwoCards()

    store.mergeCards(['A', 'B'])

    const p3 = store.currentProject!.jobCards[0]!.speakerOutcomes.find(o => o.speakerId === 'P3')
    expect(p3).toMatchObject({ importance: 4, satisfaction: 6, evidence: [eB3] })
  })

  it('derives averages and opportunity score from the per-participant ratings', async () => {
    const store = await storeWithTwoCards()

    store.mergeCards(['A', 'B'])

    // P1 8/2, P2 6/4, P3 4/6: I = 18/3 = 6, S = 12/3 = 4, score = 6 + (6 - 4) = 8
    const merged = store.currentProject!.jobCards[0]!
    expect(merged.averageImportance).toBe(6)
    expect(merged.averageSatisfaction).toBe(4)
    expect(merged.opportunityScore).toBe(8)
  })

  it('lets a slider override win over the computed value after the merge', async () => {
    const store = await storeWithTwoCards()
    store.updateCardScore('A', { importance: 9 })

    store.mergeCards(['A', 'B'])

    // Importance is the override (9); satisfaction is computed (4); score = 9 + 5 = 14
    const merged = store.currentProject!.jobCards[0]!
    expect(merged.averageImportance).toBe(9)
    expect(merged.averageSatisfaction).toBe(4)
    expect(merged.opportunityScore).toBe(14)
  })
})
