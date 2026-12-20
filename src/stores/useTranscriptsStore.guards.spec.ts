import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTranscriptsStore } from './useTranscriptsStore'
import * as transcriptsApi from '../services/api/transcriptsApi'

vi.mock('../services/api/transcriptsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof transcriptsApi>()),
  listTranscripts: vi.fn(),
  getTranscript: vi.fn(),
  uploadTranscript: vi.fn(),
}))

const summary = { id: 't1', title: 'a', originalFilename: 'a.txt', createdAt: '2026-12-20T09:00:00.000Z' }
const full = { ...summary, segments: [] }
const input = { filename: 'a.txt', text: 'Ana: hi' }

function deferred<T>() {
  let resolve!: (_v: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

describe('useTranscriptsStore guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(transcriptsApi.listTranscripts).mockReset()
    vi.mocked(transcriptsApi.getTranscript).mockReset()
    vi.mocked(transcriptsApi.uploadTranscript).mockReset()
  })

  it('drops a list or transcript answer that arrives after reset()', async () => {
    const list = deferred<transcriptsApi.TranscriptSummary[]>()
    const one = deferred<transcriptsApi.Transcript>()
    vi.mocked(transcriptsApi.listTranscripts).mockReturnValue(list.promise)
    vi.mocked(transcriptsApi.getTranscript).mockReturnValue(one.promise)
    const store = useTranscriptsStore()

    const loading = store.load('p1')
    const selecting = store.select('p1', 't1')
    store.reset()
    list.resolve([summary])
    one.resolve(full)
    await Promise.all([loading, selecting])

    expect(store.transcripts).toEqual([])
    expect(store.selected).toBeNull()
  })

  it('lets only the latest select win', async () => {
    const first = deferred<transcriptsApi.Transcript>()
    vi.mocked(transcriptsApi.getTranscript)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ...full, id: 't2' })
    const store = useTranscriptsStore()

    const a = store.select('p1', 't1')
    await store.select('p1', 't2')
    first.resolve(full)
    await a

    expect(store.selected?.id).toBe('t2')
  })

  it('ignores a second upload while one is running', async () => {
    const pending = deferred<transcriptsApi.UploadResult>()
    vi.mocked(transcriptsApi.uploadTranscript).mockReturnValue(pending.promise)
    const store = useTranscriptsStore()

    const first = store.upload('p1', input)
    await store.upload('p1', input)
    pending.resolve({ transcript: full, speakers: [] })
    await first

    expect(transcriptsApi.uploadTranscript).toHaveBeenCalledTimes(1)
  })

  it('keeps no name list after reset(), including one still in flight', async () => {
    const pending = deferred<transcriptsApi.UploadResult>()
    vi.mocked(transcriptsApi.uploadTranscript).mockReturnValueOnce(pending.promise)
    const store = useTranscriptsStore()
    const inFlight = store.upload('p1', input)
    store.reset()
    pending.resolve({ transcript: full, speakers: [{ name: 'Ana', label: 'P1' }] })
    await inFlight
    expect(store.lastSpeakers).toEqual([])
    expect(store.uploadStatus).toBe('idle')

    vi.mocked(transcriptsApi.uploadTranscript).mockResolvedValueOnce({ transcript: full, speakers: [{ name: 'Ana', label: 'P1' }] })
    await store.upload('p1', input)
    expect(store.lastSpeakers).toHaveLength(1)
    store.reset()
    expect(store.lastSpeakers).toEqual([])
  })
})
