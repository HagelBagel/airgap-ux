import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from '../auth/sessions.ts'
import { insertProject, insertUser, useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const { db } = useTestTransaction()

describe('POST transcripts: same-line text and empty timestamped turn', () => {
  it('returns the speakers the preview lists and stores the same-line text as segments', async () => {
    const me = await insertUser(db(), 'me@example.test')
    const app = createApp({ db: db() })
    const { token } = await createSession(db(), me)
    const projectId = await insertProject(db(), me, 'Study')
    const text = 'Source: tape\n\nMG [00:07]: I use Trello.\nIt is fine.\nInterviewer [00:20]:\n'
    const res = await app.request(`/api/projects/${projectId}/transcripts`, {
      method: 'POST',
      headers: { Origin: 'http://localhost', Cookie: sessionCookieHeader(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'mg.txt', text }),
    })
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      transcript: { id: string; segments: { speakerLabel: string | null; text: string }[] }
      speakers: { name: string; label: string }[]
    }
    expect(body.speakers.map((s) => s.name)).toEqual(['MG', 'Interviewer'])
    expect(body.transcript.segments.map((s) => [s.speakerLabel, s.text])).toEqual([['P1', 'I use Trello. It is fine.']])
    const { rows } = await db().query<{ raw_text: string }>('SELECT raw_text FROM transcripts WHERE id = $1', [body.transcript.id])
    expect(rows[0]!.raw_text).toBe('P1 [00:07]: I use Trello.\nIt is fine.\nP2 [00:20]:\n')
  })
})
