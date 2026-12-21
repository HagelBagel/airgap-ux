import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { WorkerAnalysisProvider } from './workerAnalysisProvider'
import type { SpeakerSegment, JobCard } from '../../domain/types'
import type { WorkerInMessage, WorkerOutMessage } from '../../workers/messages'

vi.mock('../../featureFlags', () => ({ MOCK_MODE: false }))

class MockWorker {
  static instances: MockWorker[] = []
  onmessage: ((_event: MessageEvent<WorkerOutMessage>) => void) | null = null
  onerror: ((_event: ErrorEvent) => void) | null = null
  postMessage = vi.fn<(_msg: WorkerInMessage) => void>()
  terminate = vi.fn()

  constructor() {
    MockWorker.instances.push(this)
  }

  emit(msg: WorkerOutMessage): void {
    this.onmessage?.({ data: msg } as MessageEvent<WorkerOutMessage>)
  }
}

const segments: SpeakerSegment[] = [
  { id: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days.', startTime: 0, endTime: 3 },
]

const jobCards: JobCard[] = [{
  id: 'jc-1',
  description: 'Get approvals faster',
  averageImportance: 9,
  averageSatisfaction: 2,
  opportunityScore: 16,
  hasTension: false,
  evidence: [{ segmentId: 'seg-1', speakerId: 'Speaker_01', text: 'Approvals take days.', startOffset: 0, endOffset: 20, match: 'exact', startTime: 0, endTime: 3 }],
  speakerOutcomes: [],
}]

const ready: WorkerOutMessage = { type: 'MODELS_READY', payload: { mockMode: false } }
const complete: WorkerOutMessage = {
  type: 'ANALYSIS_COMPLETE',
  payload: { jobCards, usedFallback: true },
}

describe('WorkerAnalysisProvider', () => {
  beforeEach(() => {
    MockWorker.instances = []
    vi.stubGlobal('Worker', MockWorker)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads models first and runs the analysis once the worker is ready', async () => {
    const provider = new WorkerAnalysisProvider()
    const result = provider.analyze(segments, () => {})
    const worker = MockWorker.instances[0]!

    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    expect(worker.postMessage).toHaveBeenCalledWith({
      type: 'LOAD_MODELS',
      payload: { mockMode: false },
    })

    worker.emit(ready)
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'RUN_JTBD_ANALYSIS',
      payload: { segments, mockMode: false },
    })

    worker.emit(complete)
    await expect(result).resolves.toEqual({ jobCards, usedFallback: true })
  })

  it('reuses a loaded worker for the next run', async () => {
    const provider = new WorkerAnalysisProvider()
    const first = provider.analyze(segments, () => {})
    const worker = MockWorker.instances[0]!
    worker.emit(ready)
    worker.emit(complete)
    await first
    worker.postMessage.mockClear()

    const second = provider.analyze(segments, () => {})

    expect(MockWorker.instances).toHaveLength(1)
    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    expect(worker.postMessage).toHaveBeenCalledWith({
      type: 'RUN_JTBD_ANALYSIS',
      payload: { segments, mockMode: false },
    })
    worker.emit(complete)
    await second
  })

  it('passes worker progress on to the caller', () => {
    const provider = new WorkerAnalysisProvider()
    const onProgress = vi.fn()
    void provider.analyze(segments, onProgress).catch(() => {})

    MockWorker.instances[0]!.emit({
      type: 'PROGRESS',
      payload: { stage: 'extracting', progress: 0.4, detail: 'Batch 1 of 3' },
    })

    expect(onProgress).toHaveBeenCalledWith({
      stage: 'extracting',
      progress: 0.4,
      detail: 'Batch 1 of 3',
    })
  })

  it('rejects with the worker message on an ERROR message', async () => {
    const provider = new WorkerAnalysisProvider()
    const result = provider.analyze(segments, () => {})

    MockWorker.instances[0]!.emit({
      type: 'ERROR',
      payload: { stage: 'RUN_JTBD_ANALYSIS', message: 'Out of memory' },
    })

    await expect(result).rejects.toThrow(/Out of memory/)
  })

  it('rejects when the worker itself fails', async () => {
    const provider = new WorkerAnalysisProvider()
    const result = provider.analyze(segments, () => {})

    MockWorker.instances[0]!.onerror?.({ message: 'Worker crashed' } as ErrorEvent)

    await expect(result).rejects.toThrow(/Worker crashed/)
  })

  it('refuses a second call while one is running and leaves the first untouched', async () => {
    const provider = new WorkerAnalysisProvider()
    const first = provider.analyze(segments, () => {})
    const worker = MockWorker.instances[0]!

    await expect(provider.analyze(segments, () => {})).rejects.toThrow(/already running/i)

    expect(MockWorker.instances).toHaveLength(1)
    expect(worker.postMessage).toHaveBeenCalledTimes(1) // only LOAD_MODELS
    worker.emit(ready)
    worker.emit(complete)
    await expect(first).resolves.toEqual({ jobCards, usedFallback: true })
  })

  it('cancel terminates the worker and rejects the pending run', async () => {
    const provider = new WorkerAnalysisProvider()
    const result = provider.analyze(segments, () => {})
    const worker = MockWorker.instances[0]!

    provider.cancel()
    worker.emit(ready) // a late message must not start anything
    worker.emit(complete)

    expect(worker.terminate).toHaveBeenCalled()
    expect(worker.postMessage).toHaveBeenCalledTimes(1) // only LOAD_MODELS
    await expect(result).rejects.toThrow(/cancel/i)

    // a new run starts from a fresh worker
    void provider.analyze(segments, () => {}).catch(() => {})
    expect(MockWorker.instances).toHaveLength(2)
  })

  it('discards a crashed worker: the retry starts fresh and ignores late messages from the old one', async () => {
    const provider = new WorkerAnalysisProvider()
    const first = provider.analyze(segments, () => {})
    const crashed = MockWorker.instances[0]!
    crashed.emit(ready)
    crashed.onerror?.({ message: 'Worker crashed' } as ErrorEvent)
    await expect(first).rejects.toThrow(/Worker crashed/)
    expect(crashed.terminate).toHaveBeenCalled()

    const retry = provider.analyze(segments, () => {})
    let settled = false
    void retry.then(() => { settled = true }, () => { settled = true })

    expect(MockWorker.instances).toHaveLength(2)
    const fresh = MockWorker.instances[1]!
    expect(fresh.postMessage).toHaveBeenCalledTimes(1)
    expect(fresh.postMessage).toHaveBeenCalledWith({
      type: 'LOAD_MODELS',
      payload: { mockMode: false },
    })

    // late messages from the crashed worker must not touch the new run
    crashed.emit(ready)
    crashed.emit(complete)
    await Promise.resolve()
    expect(settled).toBe(false)
    expect(fresh.postMessage).toHaveBeenCalledTimes(1)

    fresh.emit(ready)
    fresh.emit(complete)
    await expect(retry).resolves.toEqual({ jobCards, usedFallback: true })
  })

  it('rejects with the error when the Worker cannot be created, and allows the next call', async () => {
    const provider = new WorkerAnalysisProvider()
    vi.stubGlobal('Worker', class {
      constructor() { throw new Error('Worker blocked') }
    })

    await expect(provider.analyze(segments, () => {})).rejects.toThrow(/Worker blocked/)

    vi.stubGlobal('Worker', MockWorker)
    const next = provider.analyze(segments, () => {})
    next.catch(() => {})
    expect(MockWorker.instances).toHaveLength(1)
    const worker = MockWorker.instances[0]!
    worker.emit(ready)
    worker.emit(complete)
    await expect(next).resolves.toEqual({ jobCards, usedFallback: true })
  })

  it('rejects with the error when postMessage throws, and allows the next call', async () => {
    const provider = new WorkerAnalysisProvider()
    vi.stubGlobal('Worker', class extends MockWorker {
      constructor() {
        super()
        this.postMessage.mockImplementation(() => { throw new Error('Cannot clone message') })
      }
    })

    await expect(provider.analyze(segments, () => {})).rejects.toThrow(/Cannot clone message/)

    vi.stubGlobal('Worker', MockWorker)
    const next = provider.analyze(segments, () => {})
    next.catch(() => {})
    expect(MockWorker.instances).toHaveLength(2)
    const worker = MockWorker.instances[1]!
    worker.emit(ready)
    worker.emit(complete)
    await expect(next).resolves.toEqual({ jobCards, usedFallback: true })
  })
})
