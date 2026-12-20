import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from '../auth/sessions.ts'
import { insertProject, insertUser, useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const SAME_ORIGIN = { Origin: 'http://localhost' }

function post(app: ReturnType<typeof createApp>, cookie: string, projectId: string, body: string) {
  return app.request(`/api/projects/${projectId}/transcripts`, {
    method: 'POST',
    headers: { ...SAME_ORIGIN, Cookie: cookie, 'Content-Type': 'application/json' },
    body,
  })
}

describe('upload input Postgres or the body limit would otherwise turn into a 500', () => {
  const { db } = useTestTransaction()

  async function setup() {
    const me = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), me)
    const projectId = await insertProject(db(), me, 'P')
    return { app: createApp({ db: db() }), cookie: sessionCookieHeader(token), projectId }
  }

  it('returns 400 for a NUL character in the text or the filename', async () => {
    const { app, cookie, projectId } = await setup()
    const a = await post(app, cookie, projectId, JSON.stringify({ filename: 'a.txt', text: 'Ana: hi\u0000there' }))
    const b = await post(app, cookie, projectId, JSON.stringify({ filename: 'a\u0000.txt', text: 'Ana: hi' }))
    expect([a.status, b.status]).toEqual([400, 400])
  })

  it('returns 400 for malformed JSON and a body far over the limit, without reading it all', async () => {
    const { app, cookie, projectId } = await setup()
    expect((await post(app, cookie, projectId, '{nope')).status).toBe(400)
    const huge = JSON.stringify({ filename: 'a.txt', text: 'x'.repeat(8_000_000) })
    expect((await post(app, cookie, projectId, huge)).status).toBe(400)
  })

  it('accepts a 1,000,000 byte text that JSON escapes to about six times its size', async () => {
    const { app, cookie, projectId } = await setup()
    const text = 'Ana: ' + '\u0001'.repeat(999_995)
    const res = await post(app, cookie, projectId, JSON.stringify({ filename: 'a.txt', text }))
    expect(res.status).toBe(201)
  })

  it('keeps text that is not a recognised prefix exactly as written', async () => {
    const { app, cookie, projectId } = await setup()
    const text = '[00:01] Ana: hi\nAna (Acme): there\n' + 'N'.repeat(41) + ': long\nBo:  spaced   out \r\n'
    const res = await post(app, cookie, projectId, JSON.stringify({ filename: 'a.txt', text }))
    const body = (await res.json()) as { speakers: unknown[]; transcript: { id: string } }
    expect(body.speakers).toEqual([{ name: 'Bo', label: 'P1' }])
    const { rows } = await db().query('SELECT raw_text FROM transcripts WHERE id = $1', [body.transcript.id])
    expect(rows[0].raw_text).toBe(text.replace('Bo:', 'P1:'))
  })
})

// The real Pool path: commits for real, so it cleans up by deleting its User
// (which cascades to the Project, transcripts, participants and segments).
describe('uploads through a pg.Pool', () => {
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL })
  afterAll(() => pool.end())

  it('commits and serialises concurrent uploads to one Project', async () => {
    const email = `pool-${Date.now()}@example.test`
    const me = await insertUser(pool as unknown as pg.Client, email)
    try {
      const { token } = await createSession(pool, me)
      const cookie = sessionCookieHeader(token)
      const projectId = await insertProject(pool as unknown as pg.Client, me, 'Pool')
      const app = createApp({ db: pool })
      const send = (filename: string, text: string) =>
        post(app, cookie, projectId, JSON.stringify({ filename, text }))

      // Ten concurrent uploads of different texts, plus two of the same text.
      const results = await Promise.all([
        ...Array.from({ length: 10 }, (_, i) => send(`f${i}.txt`, `Ana: one ${i}\nBen: two ${i}`)),
        send('same-a.txt', 'Zed: same'),
        send('same-b.txt', 'Zed: same'),
      ])
      const statuses = results.map((r) => r.status).sort()
      expect(statuses).toEqual([...Array(11).fill(201), 409])

      const { rows } = await pool.query(
        'SELECT count(*)::int AS n, count(DISTINCT label)::int AS d FROM participants WHERE project_id = $1',
        [projectId],
      )
      expect(rows).toEqual([{ n: 21, d: 21 }])
      const seg = await pool.query('SELECT count(*)::int AS n FROM segments WHERE project_id = $1', [projectId])
      expect(seg.rows).toEqual([{ n: 21 }])
    } finally {
      await pool.query('DELETE FROM users WHERE id = $1', [me])
    }
  })
})
