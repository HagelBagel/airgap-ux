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

const older = { id: 't0', title: 'older', originalFilename: 'older.txt', createdAt: '2026-12-19T09:00:00.000Z' }
const newer = { id: 't1', title: 'newer', originalFilename: 'newer.txt', createdAt: '2026-12-20T09:00:00.000Z' }
const input = { filename: 'newer.txt', text: 'Ana: hi' }
const created = { transcript: { ...newer, segments: [] }, speakers: [{ name: 'Ana', label: 'P1' }] }

function deferred<T>() {
  let resolve!: (_value: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}

describe('useTranscriptsStore upload and list races', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(transcriptsApi.listTranscripts).mockReset()
    vi.mocked(transcriptsApi.getTranscript).mockReset()
    vi.mocked(transcriptsApi.uploadTranscript).mockReset()
  })

  it('P1: clearUpload() does nothing while an upload runs, but reset() still works', async () => {
    const run = deferred<transcriptsApi.UploadResult>()
    vi.mocked(transcriptsApi.uploadTranscript).mockReturnValue(run.promise)
    const store = useTranscriptsStore()
    void store.upload('p1', input)

    store.clearUpload()
    expect(store.uploadStatus).toBe('uploading')

    store.reset()
    expect(store.uploadStatus).toBe('idle')
  })

  it('P6: a list request in flight when an upload succeeds does not remove the new transcript', async () => {
    const list = deferred<transcriptsApi.TranscriptSummary[]>()
    vi.mocked(transcriptsApi.listTranscripts).mockReturnValue(list.promise)
    vi.mocked(transcriptsApi.uploadTranscript).mockResolvedValue(created)
    const store = useTranscriptsStore()

    const loading = store.load('p1')
    await store.upload('p1', input)
    list.resolve([older])
    await loading

    expect(store.transcripts.map((t) => t.id)).toContain('t1')
  })

  it('P6: a new upload goes first in the list, because the server sorts newest first', async () => {
    vi.mocked(transcriptsApi.listTranscripts).mockResolvedValue([older])
    vi.mocked(transcriptsApi.uploadTranscript).mockResolvedValue(created)
    const store = useTranscriptsStore()
    await store.load('p1')

    await store.upload('p1', input)

    expect(store.transcripts.map((t) => t.id)).toEqual(['t1', 't0'])
  })
})
