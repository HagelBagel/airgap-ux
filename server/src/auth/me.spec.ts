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

  it('returns 401 with no cookie', async () => {
    const app = createApp({ db: db() })

    const res = await app.request('/api/auth/me')

    expect(res.status).toBe(401)
  })

  // The old "no users row for the resolved userId" case is dropped: sessions.user_id
  // is a foreign key with ON DELETE CASCADE, so a live session always has a User
  // and the `!user` branch in me.ts cannot be reached through the API.
})
