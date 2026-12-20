import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from '../auth/sessions.ts'
import { insertProject, insertUser, useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const { db } = useTestTransaction()

const SAME_ORIGIN = { Origin: 'http://localhost' }

interface SegmentJson {
  id: string
  ordinal: number
  participantId: string | null
  speakerLabel: string | null
  text: string
  startChar: number
  endChar: number
}
interface UploadJson {
  transcript: { id: string; title: string; originalFilename: string; createdAt: string; segments: SegmentJson[] }
  speakers: { name: string; label: string }[]
}

async function setup() {
  const me = await insertUser(db(), 'me@example.test')
  const other = await insertUser(db(), 'other@example.test')
  const app = createApp({ db: db() })
  const { token } = await createSession(db(), me)
  const asMe = { Cookie: sessionCookieHeader(token) }
  const projectId = await insertProject(db(), me, 'Onboarding study')
  return { app, me, other, asMe, projectId }
}

function upload(
  app: ReturnType<typeof createApp>,
  asMe: Record<string, string>,
  projectId: string,
  body: unknown,
) {
  return app.request(`/api/projects/${projectId}/transcripts`, {
    method: 'POST',
    headers: { ...SAME_ORIGIN, ...asMe, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function uploadOk(...args: Parameters<typeof upload>): Promise<UploadJson> {
  const res = await upload(...args)
  expect(res.status).toBe(201)
  return (await res.json()) as UploadJson
}

const normalise = (s: string) => s.replace(/\s+/g, ' ').trim()

// Text before the first speaker, a continuation line, a case/space variant of
// one speaker ("ANA :"), and a speaker whose only line has no text ("Cleo:").
const SAMPLE = [
  'Intro line before.',
  'Ana: How are you today?',
  'It is a long day.',
  'Ben: Fine thanks.',
  'Cleo:',
  'ANA : Last one.',
].join('\n')

describe('POST /api/projects/:id/transcripts', () => {
  it('stores the transcript, parses it into segments and returns it with the speaker list', async () => {
    const { app, asMe, projectId } = await setup()

    const res = await upload(app, asMe, projectId, { filename: 'ana-interview.txt', text: SAMPLE })

    expect(res.status).toBe(201)
    const body = (await res.json()) as UploadJson
    expect(body.transcript).toMatchObject({
      id: expect.any(String),
      title: 'ana-interview',
      originalFilename: 'ana-interview.txt',
      createdAt: expect.any(String),
    })
    expect(body.speakers).toEqual([
      { name: 'Ana', label: 'P1' },
      { name: 'Ben', label: 'P2' },
      { name: 'Cleo', label: 'P3' },
    ])
    expect(body.transcript.segments.map((s) => [s.ordinal, s.speakerLabel, s.text])).toEqual([
      [0, null, 'Intro line before.'],
      [1, 'P1', 'How are you today? It is a long day.'],
      [2, 'P2', 'Fine thanks.'],
      [3, 'P1', 'Last one.'],
    ])
    expect(body.transcript.segments[0]!.participantId).toBeNull()

    const t = await db().query(
      'SELECT project_id, title, original_filename, source, raw_text, content_hash FROM transcripts WHERE id = $1',
      [body.transcript.id],
    )
    expect(t.rows).toEqual([
      {
        project_id: projectId,
        title: 'ana-interview',
        original_filename: 'ana-interview.txt',
        source: 'upload',
        raw_text: SAMPLE.replace('Ana:', 'P1:').replace('Ben:', 'P2:').replace('Cleo:', 'P3:').replace('ANA :', 'P1:'),
        content_hash: createHash('sha256').update(SAMPLE, 'utf8').digest('hex'),
      },
    ])

    // One new Participant per speaker, empty display_name, role participant.
    await db().query('SET CONSTRAINTS ALL IMMEDIATE')
    const p = await db().query('SELECT project_id, label, display_name, role FROM participants ORDER BY label')
    expect(p.rows).toEqual(
      ['P1', 'P2', 'P3'].map((label) => ({ project_id: projectId, label, display_name: null, role: 'participant' })),
    )
    const s = await db().query(
      `SELECT s.project_id, s.speaker_label, p.label AS participant_label
       FROM segments s LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.transcript_id = $1 ORDER BY s.ordinal`,
      [body.transcript.id],
    )
    expect(s.rows.map((r) => [r.project_id, r.speaker_label, r.participant_label])).toEqual([
      [projectId, null, null],
      [projectId, 'P1', 'P1'],
      [projectId, 'P2', 'P2'],
      [projectId, 'P1', 'P1'],
    ])
  })

  it('stores offsets into the stored raw_text that cut out each segment text', async () => {
    const { app, asMe, projectId } = await setup()
    const body = await uploadOk(app, asMe, projectId, { filename: 'a.txt', text: SAMPLE })

    const { rows } = await db().query<{ raw_text: string }>('SELECT raw_text FROM transcripts WHERE id = $1', [
      body.transcript.id,
    ])
    const raw = rows[0]!.raw_text
    for (const seg of body.transcript.segments) {
      expect(normalise(raw.slice(seg.startChar, seg.endChar))).toBe(normalise(seg.text))
    }
  })

  it('stores no speaker name from a prefix in any table, log or error response', async () => {
    const { app, asMe, projectId } = await setup()
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    const text = 'Zelda Quimby: Hello.\nZelda Quimby: Again.\nYoyo Nemo:'

    const firstBody = await uploadOk(app, asMe, projectId, { filename: 'notes.txt', text })
    // Only the upload response may carry the name.
    expect(firstBody.speakers.map((x) => x.name).sort()).toEqual(['Yoyo Nemo', 'Zelda Quimby'])

    const duplicate = await upload(app, asMe, projectId, { filename: 'notes.txt', text })
    const empty = await upload(app, asMe, projectId, { filename: 'notes.txt', text: '' })
    const get = await app.request(`/api/projects/${projectId}/transcripts`, { headers: asMe })
    for (const res of [duplicate, empty, get]) {
      expect(await res.text()).not.toMatch(/Zelda|Quimby|Yoyo|Nemo/)
    }

    for (const table of ['participants', 'transcripts', 'segments']) {
      const { rows } = await db().query<{ row: string }>(`SELECT t::text AS row FROM ${table} t`)
      expect(rows.length).toBeGreaterThan(0)
      for (const r of rows) expect(r.row).not.toMatch(/Zelda|Quimby|Yoyo|Nemo/)
    }
    for (const spy of logs) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Zelda|Quimby|Yoyo|Nemo/)
      spy.mockRestore()
    }
  })

  it('stores no name from prefixes in files with lone \\r line breaks, U+2028 or a decomposed accent', async () => {
    const { app, asMe, projectId } = await setup()
    const text = 'Zelda: one\rYoyo: two\u2028more\rJose\u0301: three\nJos\u00e9: four'

    const body = await uploadOk(app, asMe, projectId, { filename: 'odd.txt', text })

    expect(body.speakers.map((x) => x.label)).toEqual(['P1', 'P2', 'P3'])
    const { rows } = await db().query<{ raw_text: string }>('SELECT raw_text FROM transcripts WHERE id = $1', [
      body.transcript.id,
    ])
    const stored = JSON.stringify([rows[0]!.raw_text, body.transcript.segments])
    expect(stored).not.toMatch(/Zelda|Yoyo|Jose|Jos\u00e9/)
    expect(rows[0]!.raw_text).toBe('P1: one\rP2: two\u2028more\rP3: three\nP3: four')
  })

  it('gives every upload new Participants with labels that stay unique in the Project', async () => {
    const { app, asMe, projectId } = await setup()
    await uploadOk(app, asMe, projectId, { filename: 'one.txt', text: 'Ana: One.\nBen: Two.' })
    const body = await uploadOk(app, asMe, projectId, { filename: 'two.txt', text: 'Ana: Different.' })
    expect(body.speakers).toEqual([{ name: 'Ana', label: 'P3' }])
    const { rows } = await db().query('SELECT count(*)::int AS n, count(DISTINCT label)::int AS d FROM participants')
    expect(rows).toEqual([{ n: 3, d: 3 }])
  })

  it('returns 409 with the existing transcript and stores nothing when the content hash is already in the Project', async () => {
    const { app, asMe, projectId } = await setup()
    const first = await uploadOk(app, asMe, projectId, { filename: 'a.txt', text: SAMPLE })
    const before = await db().query('SELECT (SELECT count(*) FROM transcripts) AS t, (SELECT count(*) FROM participants) AS p')

    const res = await upload(app, asMe, projectId, { filename: 'renamed.txt', text: SAMPLE })

    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: expect.any(String),
      existing: { id: first.transcript.id, title: 'a' },
    })
    const after = await db().query('SELECT (SELECT count(*) FROM transcripts) AS t, (SELECT count(*) FROM participants) AS p')
    expect(after.rows).toEqual(before.rows)
  })

  it('stores the same filename with different text as a separate transcript', async () => {
    const { app, asMe, projectId } = await setup()
    await upload(app, asMe, projectId, { filename: 'a.txt', text: 'Ana: One.' })
    const res = await upload(app, asMe, projectId, { filename: 'a.txt', text: 'Ana: Two.' })
    expect(res.status).toBe(201)
  })

  it.each([
    ['empty text', { filename: 'a.txt', text: '' }],
    ['whitespace-only text', { filename: 'a.txt', text: '  \n ' }],
    ['text over 1,000,000 bytes of UTF-8', { filename: 'a.txt', text: 'Ana: ' + 'é'.repeat(500_000) }],
    ['missing filename', { text: 'Ana: Hi.' }],
  ])('returns 400 for %s', async (_label, body) => {
    const { app, asMe, projectId } = await setup()
    const res = await upload(app, asMe, projectId, body)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: expect.any(String) })
  })

  it('accepts text of exactly 1,000,000 bytes', async () => {
    const { app, asMe, projectId } = await setup()
    const text = 'Ana: ' + 'x'.repeat(999_995)
    const res = await upload(app, asMe, projectId, { filename: 'big.txt', text })
    expect(res.status).toBe(201)
  })

  it("returns 404 for another User's Project and an unknown Project, 400 for a malformed id", async () => {
    const { app, asMe, other } = await setup()
    const theirs = await insertProject(db(), other, 'Theirs')
    const body = { filename: 'a.txt', text: 'Ana: Hi.' }

    expect((await upload(app, asMe, theirs, body)).status).toBe(404)
    expect((await upload(app, asMe, '9b2f6a8e-1111-4000-8000-000000000000', body)).status).toBe(404)
    expect((await upload(app, asMe, 'not-a-uuid', body)).status).toBe(400)
    const { rows } = await db().query('SELECT count(*)::int AS n FROM transcripts')
    expect(rows).toEqual([{ n: 0 }])
  })
})

describe('GET /api/projects/:id/transcripts', () => {
  it("lists the Project's transcripts without their text, and 404s for another User's Project", async () => {
    const { app, asMe, other, projectId } = await setup()
    const up = await uploadOk(app, asMe, projectId, { filename: 'a.txt', text: 'Ana: Hi.' })
    const theirs = await insertProject(db(), other, 'Theirs')

    const res = await app.request(`/api/projects/${projectId}/transcripts`, { headers: asMe })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      { id: up.transcript.id, title: 'a', originalFilename: 'a.txt', createdAt: expect.any(String) },
    ])
    expect((await app.request(`/api/projects/${theirs}/transcripts`, { headers: asMe })).status).toBe(404)
    expect((await app.request('/api/projects/not-a-uuid/transcripts', { headers: asMe })).status).toBe(400)
  })
})

describe('GET /api/projects/:id/transcripts/:tid', () => {
  it('returns one transcript with its segments and no speaker list', async () => {
    const { app, asMe, projectId } = await setup()
    const up = await uploadOk(app, asMe, projectId, { filename: 'a.txt', text: SAMPLE })

    const res = await app.request(`/api/projects/${projectId}/transcripts/${up.transcript.id}`, { headers: asMe })

    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    expect(body).toEqual(up.transcript)
    expect(body).not.toHaveProperty('speakers')
  })

  it("returns 404 for another User's transcript, an unknown one, or one from another Project; 400 for a malformed id", async () => {
    const { app, asMe, me, other, projectId } = await setup()
    const up = await uploadOk(app, asMe, projectId, { filename: 'a.txt', text: 'Ana: Hi.' })
    const theirs = await insertProject(db(), other, 'Theirs')
    const mineElsewhere = await insertProject(db(), me, 'Elsewhere')
    const get = (pid: string, tid: string) => app.request(`/api/projects/${pid}/transcripts/${tid}`, { headers: asMe })

    expect((await get(theirs, up.transcript.id)).status).toBe(404)
    expect((await get(mineElsewhere, up.transcript.id)).status).toBe(404)
    expect((await get(projectId, '9b2f6a8e-1111-4000-8000-000000000000')).status).toBe(404)
    expect((await get(projectId, 'not-a-uuid')).status).toBe(400)
  })
})
