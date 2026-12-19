import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from './sessions.ts'
import { createUserWithPassword } from './users.ts'
import { useTestTransaction } from '../test/testDb.ts'
import { sessionCookieHeader } from '../test/sessionCookie.ts'

const { db } = useTestTransaction()

describe('GET /api/auth/me', () => {
  it('returns exactly the id and email of the session User', async () => {
    const me = await createUserWithPassword(db(), 'me@example.test', 'correct horse battery')
    const { token } = await createSession(db(), me)
    const app = createApp({ db: db() })

    const res = await app.request('/api/auth/me', { headers: { Cookie: sessionCookieHeader(token) } })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: me, email: 'me@example.test' })
  })

  it('returns 401 with no cookie, with an unknown token and with an expired session', async () => {
    const me = await createUserWithPassword(db(), 'me@example.test', 'correct horse battery')
    const { token } = await createSession(db(), me)
    await db().query("UPDATE sessions SET expires_at = now() - interval '1 minute'")
    const app = createApp({ db: db() })
    const unknown = Buffer.alloc(32).toString('base64url')

    const none = await app.request('/api/auth/me')
    const unknownRes = await app.request('/api/auth/me', { headers: { Cookie: sessionCookieHeader(unknown) } })
    const expired = await app.request('/api/auth/me', { headers: { Cookie: sessionCookieHeader(token) } })

    expect([none.status, unknownRes.status, expired.status]).toEqual([401, 401, 401])
  })

  // The old "no users row for the resolved userId" case is dropped: sessions.user_id
  // is a foreign key with ON DELETE CASCADE, so a live session always has a User
  // and the `!user` branch in me.ts cannot be reached through the API.
})
