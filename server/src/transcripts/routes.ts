import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Db } from '../db/pool.ts'
import type { Env } from '../auth/sessionMiddleware.ts'
import { parseUpload } from './dto.ts'
import { getTranscript, listTranscripts, uploadTranscript } from './queries.ts'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The text may be 1,000,000 bytes. JSON can write one byte as a 6-character
// escape (\u0000-style), so the body may legitimately be about six times
// larger; the rest is the envelope. The middleware stops reading beyond this.
const MAX_BODY_BYTES = 6_100_000

export interface TranscriptRoutesDeps {
  db: Db
}

export function transcriptRoutes({ db }: TranscriptRoutesDeps): Hono<Env> {
  const routes = new Hono<Env>()

  routes.get('/:id/transcripts', async (c) => {
    const id = c.req.param('id')
    if (!UUID_PATTERN.test(id)) return c.json({ error: 'id must be a UUID.' }, 400)
    const rows = await listTranscripts(db, c.get('userId'), id)
    if (!rows) return c.json({ error: 'Project not found.' }, 404)
    return c.json(rows)
  })

  routes.get('/:id/transcripts/:tid', async (c) => {
    const id = c.req.param('id')
    const tid = c.req.param('tid')
    if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(tid)) return c.json({ error: 'id must be a UUID.' }, 400)
    const transcript = await getTranscript(db, c.get('userId'), id, tid)
    if (!transcript) return c.json({ error: 'Transcript not found.' }, 404)
    return c.json(transcript)
  })

  routes.post(
    '/:id/transcripts',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: 'Request body is too large.' }, 400),
    }),
    async (c) => {
      const id = c.req.param('id')
      if (!UUID_PATTERN.test(id)) return c.json({ error: 'id must be a UUID.' }, 400)
      const body: unknown = await c.req.json().catch(() => undefined)
      const parsed = parseUpload(body)
      if (!parsed.ok) return c.json({ error: parsed.error }, 400)

      const result = await uploadTranscript(db, c.get('userId'), id, parsed.filename, parsed.text)
      switch (result.kind) {
        case 'not_found':
          return c.json({ error: 'Project not found.' }, 404)
        case 'duplicate':
          return c.json({ error: 'This transcript is already uploaded.', existing: result.existing }, 409)
        case 'created':
          return c.json({ transcript: result.transcript, speakers: result.speakers }, 201)
      }
    },
  )

  return routes
}
