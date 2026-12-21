import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getTranscript, listTranscripts, uploadTranscript } from './transcriptsApi'

const fetchMock = vi.fn<typeof fetch>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const summary = { id: 't1', title: 'ana-interview', originalFilename: 'ana-interview.txt', createdAt: '2026-12-20T09:00:00.000Z' }

describe('transcriptsApi', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists and gets transcripts under the Project', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([summary]))
    await expect(listTranscripts('p1')).resolves.toEqual([summary])
    expect(fetchMock).toHaveBeenLastCalledWith('/api/projects/p1/transcripts', undefined)

    const full = { ...summary, segments: [] }
    fetchMock.mockResolvedValueOnce(jsonResponse(full))
    await expect(getTranscript('p1', 't1')).resolves.toEqual(full)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/projects/p1/transcripts/t1', undefined)
  })

  it('posts filename and text and returns the transcript with the speaker list', async () => {
    const created = { transcript: { ...summary, segments: [] }, speakers: [{ name: 'Ana', label: 'P1' }] }
    fetchMock.mockResolvedValue(jsonResponse(created, 201))

    await expect(uploadTranscript('p1', { filename: 'ana-interview.txt', text: 'Ana: hi' })).resolves.toEqual(created)
    expect(fetchMock).toHaveBeenCalledWith('/api/projects/p1/transcripts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'ana-interview.txt', text: 'Ana: hi' }),
    })
  })

  it('throws an ApiError with status 409 and the existing transcript on a duplicate', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: 'This transcript is already uploaded.', existing: { id: 't1', title: 'ana-interview' } }, 409),
    )

    const error = await uploadTranscript('p1', { filename: 'a.txt', text: 'Ana: hi' }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, existing: { id: 't1', title: 'ana-interview' } })
  })
})
