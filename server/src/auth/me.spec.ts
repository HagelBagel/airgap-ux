import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createSession } from './sessions.ts'
import { createUserWithPassword } from './users.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

describe('GET /api/auth/me', () => {
  it('returns exactly the id and email of the session User', async () => {
    const devUser = await insertUser(db(), 'dev@example.test')
    const me = await createUserWithPassword(db(), 'me@example.test', 'correct horse battery')
    const { token } = await createSession(db(), me)
    const app = createApp({ db: db(), devUserId: devUser })

    const res = await app.request('/api/auth/me', { headers: { Cookie: `__Host-session=${token}` } })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: me, email: 'me@example.test' })
  })

  it('returns 401 when the resolved userId has no users row', async () => {
    // No cookie, so the middleware falls back to a dev User id that does not exist.
    const app = createApp({ db: db(), devUserId: '00000000-0000-4000-8000-000000000000' })

    const res = await app.request('/api/auth/me')

    expect(res.status).toBe(401)
  })
})
