import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useResearchStore, setAnalysisProviderFactory } from './useResearchStore'
import type { AnalysisProvider, AnalysisProgress, AnalysisResult } from '../services/ai/analysisProvider'
import type { JobCard, SpeakerSegment } from '../domain/types'

vi.mock('../featureFlags', () => ({ MOCK_MODE: false }))

interface Run {
  segments: SpeakerSegment[]
  onProgress: (_p: AnalysisProgress) => void
  resolve: (_r: AnalysisResult) => void
  reject: (_e: Error) => void
}

class FakeProvider implements AnalysisProvider {
  runs: Run[] = []
  cancel = vi.fn()
  analyze = vi.fn((segments: SpeakerSegment[], onProgress: (_p: AnalysisProgress) => void) =>
    new Promise<AnalysisResult>((resolve, reject) => {
      this.runs.push({ segments, onProgress, resolve, reject })
    }))
}

let provider: FakeProvider

function installFakeProvider(): void {
  setActivePinia(createPinia())
  provider = new FakeProvider()
  setAnalysisProviderFactory(() => provider)
}

const segments: SpeakerSegment[] = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days.', startTime: 0, endTime: 3 },
]

const card: JobCard = {
  id: 'jc-1',
  description: 'Get approvals faster',
  averageImportance: 9,
  averageSatisfaction: 2,
  opportunityScore: 16,
  hasTension: false,
  evidence: [{ segmentId: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days.', startOffset: 0, endOffset: 20, startTime: 0, endTime: 3 }],
  speakerOutcomes: [],
}

describe('useResearchStore.analyzeSegments', () => {
  beforeEach(installFakeProvider)

  it('hands the segments to the provider and shows the loading state', () => {
    const store = useResearchStore()

    void store.analyzeSegments(segments, 'Interview 1')

    expect(provider.analyze).toHaveBeenCalledWith(segments, expect.any(Function))
    expect(store.processingStage).toBe('loading-models')
    expect(store.processingStartedAt).not.toBeNull()
    expect(store.currentProject?.name).toBe('Interview 1')
    expect(store.currentProject?.segments).toEqual(segments)
  })

  it('applies progress reported by the provider', () => {
    const store = useResearchStore()
    void store.analyzeSegments(segments, 'Interview 1')

    provider.runs[0]!.onProgress({ stage: 'extracting', progress: 0.4, detail: 'Batch 1 of 3' })

    expect(store.processingStage).toBe('extracting')
    expect(store.loadProgress).toBe(0.4)
    expect(store.processingDetail).toBe('Batch 1 of 3')
  })

  it('stores job cards and usedFallback and marks the run done', async () => {
    const store = useResearchStore()
    const run = store.analyzeSegments(segments, 'Interview 1')

    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: true })
    await run

    expect(store.processingStage).toBe('done')
    expect(store.loadProgress).toBe(1)
    expect(store.usedFallback).toBe(true)
    expect(store.currentProject?.jobCards).toHaveLength(1)
  })

  it('shows a provider failure as an error', async () => {
    const store = useResearchStore()
    const run = store.analyzeSegments(segments, 'Interview 1')

    provider.runs[0]!.reject(new Error('Out of memory'))
    await run

    expect(store.processingStage).toBe('error')
    expect(store.error).toMatch(/Out of memory/)
  })

  it('refuses a second call while one is running and leaves the first run alone', async () => {
    const store = useResearchStore()
    const first = store.analyzeSegments(segments, 'Interview 1')
    provider.runs[0]!.onProgress({ stage: 'extracting', progress: 0.4 })
    const other: SpeakerSegment[] = [{ id: 'seg-2', speakerId: 'Speaker_02', text: 'Other.', startTime: 0, endTime: 1 }]

    await expect(store.analyzeSegments(other, 'Interview 2')).rejects.toThrow(/already running/i)

    expect(store.currentProject?.segments).toEqual(segments)
    expect(store.currentProject?.name).toBe('Interview 1')
    expect(store.processingStage).toBe('extracting')
    expect(store.loadProgress).toBe(0.4)
    expect(store.error).toBeNull()

    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: false })
    await first
    expect(store.processingStage).toBe('done')
    expect(store.currentProject?.jobCards).toHaveLength(1)
  })

  it('allows a new run once the previous one has finished', async () => {
    const store = useResearchStore()
    const first = store.analyzeSegments(segments, 'Interview 1')
    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: false })
    await first

    void store.analyzeSegments(segments, 'Interview 2')

    expect(provider.analyze).toHaveBeenCalledTimes(2)
  })

  it('cancels the provider on reset and ignores a late result', async () => {
    const store = useResearchStore()
    const run = store.analyzeSegments(segments, 'Interview 1')

    store.resetProject()
    provider.runs[0]!.onProgress({ stage: 'extracting', progress: 0.9 })
    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: true })
    await run

    expect(provider.cancel).toHaveBeenCalled()
    expect(store.currentProject).toBeNull()
    expect(store.processingStage).toBe('idle')
    expect(store.usedFallback).toBe(false)
    expect(store.loadProgress).toBe(0)
  })

  it('ignores a late failure from a cancelled run', async () => {
    const store = useResearchStore()
    const run = store.analyzeSegments(segments, 'Interview 1')

    store.resetProject()
    provider.runs[0]!.reject(new Error('Analysis cancelled'))
    await run

    expect(store.error).toBeNull()
    expect(store.processingStage).toBe('idle')
  })
})

describe('useResearchStore.createManualCard', () => {
  beforeEach(installFakeProvider)

  it('points the evidence at the segment the selection comes from', () => {
    const store = useResearchStore()
    void store.analyzeSegments(segments, 'Interview 1')

    store.createManualCard('take days', 'Speaker_01')

    const card = store.currentProject!.jobCards[0]!
    expect(card.evidence).toMatchObject([{ segmentId: 'seg-1', speakerId: 'Speaker_01', text: 'take days', startOffset: 10, endOffset: 19 }])
    expect(card.speakerOutcomes[0]!.evidence).toEqual(card.evidence)
  })

  it('stores no evidence for a selection that is in no segment', () => {
    const store = useResearchStore()

    store.createManualCard('Approvals take days.', 'Speaker_01')

    expect(store.currentProject!.jobCards[0]!.evidence).toEqual([])
  })
})

describe('useResearchStore.openProject', () => {
  beforeEach(installFakeProvider)

  it('names the analysis after the open Project', () => {
    const store = useResearchStore()
    store.openProject({ id: 'p1', name: 'Onboarding' })

    void store.analyzeSegments(segments, 'ignored')

    expect(store.currentProject).toMatchObject({ id: 'p1', name: 'Onboarding' })
  })

  it('keeps the analysis when the same Project is opened again', () => {
    const store = useResearchStore()
    store.openProject({ id: 'p1', name: 'Onboarding' })
    void store.analyzeSegments(segments, 'ignored')

    store.openProject({ id: 'p1', name: 'Onboarding' })

    expect(store.currentProject?.segments).toEqual(segments)
    expect(provider.cancel).not.toHaveBeenCalled()
  })

  it('resets the analysis when a different Project is opened', () => {
    const store = useResearchStore()
    store.openProject({ id: 'p1', name: 'Onboarding' })
    void store.analyzeSegments(segments, 'ignored')

    store.openProject({ id: 'p2', name: 'Pilot' })

    expect(store.currentProject).toBeNull()
    expect(store.processingStage).toBe('idle')
    expect(provider.cancel).toHaveBeenCalled()
  })
})

describe('useResearchStore.currentProject', () => {
  beforeEach(installFakeProvider)

  it('is readonly: writes from outside the store are ignored', () => {
    const store = useResearchStore()
    void store.analyzeSegments(segments, 'Interview 1')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    ;(store.currentProject as { name: string }).name = 'Hacked'

    expect(store.currentProject?.name).toBe('Interview 1')
    warn.mockRestore()
  })
})

describe('useResearchStore reset vs sign-out', () => {
  beforeEach(installFakeProvider)

  it('resetProject keeps the open Project for the next analysis', () => {
    const store = useResearchStore()
    store.openProject({ id: 'p1', name: 'Onboarding' })

    store.resetProject()
    void store.analyzeSegments(segments, 'ignored')

    expect(store.currentProject).toMatchObject({ id: 'p1', name: 'Onboarding' })
  })

  it('clearForSignOut forgets the open Project and the analysis', () => {
    const store = useResearchStore()
    store.openProject({ id: 'p1', name: 'Onboarding' })
    void store.analyzeSegments(segments, 'ignored')

    store.clearForSignOut()
    expect(store.currentProject).toBeNull()
    void store.analyzeSegments(segments, 'Interview 1')

    expect(store.currentProject?.id).not.toBe('p1')
    expect(store.currentProject?.name).toBe('Interview 1')
  })
})

describe('useResearchStore retry, late settlement and sign-out', () => {
  beforeEach(installFakeProvider)

  it('runs a new analysis after a failed one: the error clears and the cards arrive', async () => {
    const store = useResearchStore()
    const failed = store.analyzeSegments(segments, 'Interview 1')
    provider.runs[0]!.reject(new Error('Out of memory'))
    await failed
    expect(store.processingStage).toBe('error')

    const retry = store.analyzeSegments(segments, 'Interview 1')
    expect(store.error).toBeNull()
    provider.runs[1]!.resolve({ jobCards: [card], usedFallback: false })
    await retry

    expect(store.error).toBeNull()
    expect(store.processingStage).toBe('done')
    expect(store.currentProject?.jobCards).toHaveLength(1)
  })

  it('a late settlement of a reset run leaves the new run and its running guard alone', async () => {
    const store = useResearchStore()
    const old = store.analyzeSegments(segments, 'Interview 1')
    store.resetProject()
    const next = store.analyzeSegments(segments, 'Interview 2')
    provider.runs[1]!.onProgress({ stage: 'extracting', progress: 0.4 })

    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: true })
    await old

    expect(store.processingStage).toBe('extracting')
    expect(store.loadProgress).toBe(0.4)
    expect(store.usedFallback).toBe(false)
    expect(store.currentProject?.jobCards).toHaveLength(0)
    await expect(store.analyzeSegments(segments, 'Interview 3')).rejects.toThrow(/already running/i)

    provider.runs[1]!.resolve({ jobCards: [card], usedFallback: false })
    await next
    expect(store.processingStage).toBe('done')
  })

  it('a late failure of a reset run does not release the guard of the new run', async () => {
    const store = useResearchStore()
    const old = store.analyzeSegments(segments, 'Interview 1')
    store.resetProject()
    const next = store.analyzeSegments(segments, 'Interview 2')

    provider.runs[0]!.reject(new Error('Analysis cancelled'))
    await old

    expect(store.error).toBeNull()
    expect(store.processingStage).toBe('loading-models')
    await expect(store.analyzeSegments(segments, 'Interview 3')).rejects.toThrow(/already running/i)

    provider.runs[1]!.resolve({ jobCards: [card], usedFallback: false })
    await next
  })

  it('clearForSignOut cancels the running analysis', async () => {
    const store = useResearchStore()
    const run = store.analyzeSegments(segments, 'Interview 1')

    store.clearForSignOut()
    provider.runs[0]!.resolve({ jobCards: [card], usedFallback: true })
    await run

    expect(provider.cancel).toHaveBeenCalled()
    expect(store.processingStage).toBe('idle')
    expect(store.currentProject).toBeNull()
  })
})
