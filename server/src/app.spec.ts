import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app.ts'
import { createSession } from './auth/sessions.ts'
import { insertUser, useTestTransaction } from './test/testDb.ts'
import { sessionCookieHeader } from './test/sessionCookie.ts'

const { db } = useTestTransaction()

describe('createApp error handler', () => {
  it('does not log row values from a database error', async () => {
    const me = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), me)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = createApp({
      db: {
        query: () =>
          Promise.reject(
            Object.assign(new Error('boom Zelda'), {
              code: '23505',
              severity: 'ERROR',
              detail: 'Key (x)=(Zelda) exists',
            }),
          ),
      } as never,
    })

    const res = await broken.request('/api/projects', { headers: { Cookie: sessionCookieHeader(token) } })

    expect(res.status).toBe(500)
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Zelda/)
    spy.mockRestore()
  })
})
