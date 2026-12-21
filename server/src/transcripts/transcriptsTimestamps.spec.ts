import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from '../auth/sessions.ts'
import { insertProject, insertUser, useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const { db } = useTestTransaction()

interface UploadJson {
  transcript: { id: string; segments: { speakerLabel: string | null; text: string; startChar: number; endChar: number }[] }
  speakers: { name: string; label: string }[]
}

const TEXT =
  '# Interview with Quentin Zorba\nStatus: source is good tape\nSource: Quentin Zorba full.wav\n\n' +
  'Interviewer [00:00]:\nHow do you plan?\n\nMG [00:07]:\nI use Trello.\nOne thing: it is slow\n'

async function uploadTimestamped(text = TEXT) {
  const me = await insertUser(db(), 'me@example.test')
  const app = createApp({ db: db() })
  const { token } = await createSession(db(), me)
  const projectId = await insertProject(db(), me, 'Study')
  const res = await app.request(`/api/projects/${projectId}/transcripts`, {
    method: 'POST',
    headers: { Origin: 'http://localhost', Cookie: sessionCookieHeader(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: 'mg.txt', text }),
  })
  expect(res.status).toBe(201)
  return (await res.json()) as UploadJson
}

describe('POST transcripts with timestamped speakers', () => {
  it('stores P labels with the timestamp kept, no metadata block anywhere, and offsets into the stored text', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    const body = await uploadTimestamped()

    expect(body.speakers).toEqual([
      { name: 'Interviewer', label: 'P1' },
      { name: 'MG', label: 'P2' },
    ])
    const { rows } = await db().query<{ raw_text: string; content_hash: string }>(
      'SELECT raw_text, content_hash FROM transcripts WHERE id = $1',
      [body.transcript.id],
    )
    const raw = rows[0]!.raw_text
    expect(raw).toBe('P1 [00:00]:\nHow do you plan?\n\nP2 [00:07]:\nI use Trello.\nOne thing: it is slow\n')
    expect(rows[0]!.content_hash).toBe(createHash('sha256').update(TEXT, 'utf8').digest('hex'))

    expect(body.transcript.segments.map((s) => [s.speakerLabel, s.text])).toEqual([
      ['P1', 'How do you plan?'],
      ['P2', 'I use Trello. One thing: it is slow'],
    ])
    expect(raw.slice(body.transcript.segments[0]!.startChar, body.transcript.segments[0]!.endChar)).toBe('How do you plan?')

    for (const table of ['participants', 'transcripts', 'segments']) {
      const all = await db().query<{ row: string }>(`SELECT t::text AS row FROM ${table} t`)
      for (const r of all.rows) expect(r.row).not.toMatch(/Quentin|Zorba|Interview with|good tape/)
    }
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Quentin|Zorba/)
      spy.mockRestore()
    }
  })

  it('still stores text before the first speaker as a segment without a speaker in a file without timestamps', async () => {
    const body = await uploadTimestamped('Intro line.\nAna: hi\n')
    expect(body.transcript.segments.map((s) => [s.speakerLabel, s.text])).toEqual([
      [null, 'Intro line.'],
      ['P1', 'hi'],
    ])
  })
})
