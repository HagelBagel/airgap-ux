import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createSession, validateSession } from './sessions.ts'
import { createUserWithPassword } from './users.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

async function setup() {
  const devUser = await insertUser(db(), 'dev@example.test')
  const me = await createUserWithPassword(db(), 'me@example.test', 'correct horse battery')
  const { token } = await createSession(db(), me)
  const app = createApp({ db: db(), devUserId: devUser })
  return { app, me, token }
}

function signOut(app: ReturnType<typeof createApp>, token?: string, origin = 'http://localhost') {
  const headers: Record<string, string> = { Origin: origin }
  if (token !== undefined) headers.Cookie = `__Host-session=${token}`
  return app.request('/api/auth/sign-out', { method: 'POST', headers })
}

describe('POST /api/auth/sign-out', () => {
  it('deletes the session row and clears the __Host-session cookie', async () => {
    const { app, token } = await setup()

    const res = await signOut(app, token)

    expect(res.ok).toBe(true)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/__Host-session=;/)
    expect(cookie).toMatch(/Max-Age=0/i)
    expect(await validateSession(db(), token)).toBeNull()
    const { rows } = await db().query('SELECT 1 FROM sessions')
    expect(rows).toHaveLength(0)
  })

  it('succeeds and still clears the cookie when the cookie is missing or unknown', async () => {
    const { app, token } = await setup()

    const none = await signOut(app)
    const unknown = await signOut(app, 'not-a-real-token')

    for (const res of [none, unknown]) {
      expect(res.ok).toBe(true)
      expect(res.headers.get('set-cookie') ?? '').toMatch(/__Host-session=;/)
    }
    // The real session of the test User is untouched.
    expect(await validateSession(db(), token)).not.toBeNull()
  })

  it('rejects a POST whose Origin is not our origin and keeps the session', async () => {
    const { app, token } = await setup()

    const res = await signOut(app, token, 'https://evil.example')

    expect(res.status).toBe(403)
    expect(await validateSession(db(), token)).not.toBeNull()
  })
})

describe('GET /api/auth/me', () => {
  it('returns exactly the id and email of the session User', async () => {
    const { app, me, token } = await setup()

    const res = await app.request('/api/auth/me', { headers: { Cookie: `__Host-session=${token}` } })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: me, email: 'me@example.test' })
  })
})
