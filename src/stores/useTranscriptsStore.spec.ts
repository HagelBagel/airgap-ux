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

const summary = { id: 't1', title: 'ana-interview', originalFilename: 'ana-interview.txt', createdAt: '2026-12-20T09:00:00.000Z' }
const segment = { id: 's1', ordinal: 0, participantId: 'x', speakerLabel: 'P1', text: 'hi', startChar: 0, endChar: 6 }
const full = { ...summary, segments: [segment] }
const upload = { filename: 'ana-interview.txt', text: 'Ana: hi' }

describe('useTranscriptsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(transcriptsApi.listTranscripts).mockReset()
    vi.mocked(transcriptsApi.getTranscript).mockReset()
    vi.mocked(transcriptsApi.uploadTranscript).mockReset()
  })

  it('loads the Project\'s transcripts, and select loads one with its segments', async () => {
    vi.mocked(transcriptsApi.listTranscripts).mockResolvedValue([summary])
    vi.mocked(transcriptsApi.getTranscript).mockResolvedValue(full)
    const store = useTranscriptsStore()

    await store.load('p1')
    await store.select('p1', 't1')

    expect(store.transcripts).toEqual([summary])
    expect(store.selected).toEqual(full)
  })

  it('is pending while uploading, then keeps the speaker list and adds the transcript', async () => {
    let finish!: (_v: transcriptsApi.UploadResult) => void
    vi.mocked(transcriptsApi.uploadTranscript).mockReturnValue(new Promise((r) => { finish = r }))
    const store = useTranscriptsStore()

    const pending = store.upload('p1', upload)
    expect(store.uploadStatus).toBe('uploading')

    finish({ transcript: full, speakers: [{ name: 'Ana', label: 'P1' }] })
    await pending

    expect(store.uploadStatus).toBe('done')
    expect(store.lastSpeakers).toEqual([{ name: 'Ana', label: 'P1' }])
    expect(store.transcripts.map((t) => t.id)).toContain('t1')
  })

  it('records a duplicate with the existing transcript, and other errors as a message', async () => {
    const store = useTranscriptsStore()
    const dup = Object.assign(new transcriptsApi.ApiError(409, 'This transcript is already uploaded.'), {
      existing: { id: 't1', title: 'ana-interview' },
    })
    vi.mocked(transcriptsApi.uploadTranscript).mockRejectedValueOnce(dup)

    await store.upload('p1', upload)

    expect(store.uploadStatus).toBe('duplicate')
    expect(store.duplicate).toEqual({ id: 't1', title: 'ana-interview' })

    vi.mocked(transcriptsApi.uploadTranscript).mockRejectedValueOnce(new transcriptsApi.ApiError(400, 'text must not be empty.'))
    await store.upload('p1', upload)

    expect(store.uploadStatus).toBe('error')
    expect(store.error).toBe('text must not be empty.')
  })
})
