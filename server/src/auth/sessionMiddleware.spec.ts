import { describe, expect, it } from 'vitest'
import { Hono } from 'hono'
import { createSession } from './sessions.ts'
import { sessionMiddleware, type Env } from './sessionMiddleware.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const { db } = useTestTransaction()

// A throwaway app with one route that echoes whoever the middleware decided
// the request belongs to. Built inside each test, because db() only exists
// once useTestTransaction has connected (in beforeAll).
function setup() {
  const app = new Hono<Env>()
  app.use('*', sessionMiddleware({ db: db() }))
  app.get('/whoami', (c) => c.json({ userId: c.get('userId') }))
  return { app }
}

function withSessionCookie(token: string) {
  return { headers: { Cookie: sessionCookieHeader(token) } }
}

describe('sessionMiddleware', () => {
  it('answers 401 and does not reach the route when there is no cookie', async () => {
    const { app } = setup()

    const res = await app.request('/whoami')

    expect(res.status).toBe(401)
    expect(await res.text()).not.toContain('userId')
  })

  it('answers 401 when the cookie holds an unknown token', async () => {
    const { app } = setup()
    const unknownToken = Buffer.alloc(32).toString('base64url')

    const res = await app.request('/whoami', withSessionCookie(unknownToken))

    expect(res.status).toBe(401)
  })

  it('answers 401 when the session has expired', async () => {
    const { app } = setup()
    const me = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), me)
    await db().query("UPDATE sessions SET expires_at = now() - interval '1 minute'")

    const res = await app.request('/whoami', withSessionCookie(token))

    expect(res.status).toBe(401)
  })

  it("uses the session's User when the cookie holds a valid token", async () => {
    const { app } = setup()
    const me = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), me)

    const res = await app.request('/whoami', withSessionCookie(token))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ userId: me })
  })
})
