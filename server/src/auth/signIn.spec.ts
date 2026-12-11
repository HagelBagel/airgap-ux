import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.ts'
import { validateSession } from './sessions.ts'
import { verifyPassword } from './passwords.ts'
import { createUserWithPassword } from './users.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'

// Real hashing, but spied on so a test can see whether the hasher was reached.
vi.mock('./passwords.ts', async (importActual) => {
  const actual = await importActual<typeof import('./passwords.ts')>()
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) }
})

const { db } = useTestTransaction()

const PASSWORD = 'correct horse battery'

async function setup() {
  const devUser = await insertUser(db(), 'dev@example.test')
  const me = await createUserWithPassword(db(), 'me@example.test', PASSWORD)
  // app.request('/api/...') resolves against http://localhost, so a matching
  // Origin header is 'http://localhost'.
  const app = createApp({ db: db(), devUserId: devUser })
  return { app, me }
}

function signIn(
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
  origin = 'http://localhost',
) {
  return app.request('/api/auth/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email, password }),
  })
}

function tokenFrom(res: Response): string {
  const match = /__Host-session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')
  return match?.[1] ?? ''
}

describe('POST /api/auth/sign-in', () => {
  it('sets a __Host-session cookie for a valid session of that User, new on every sign-in', async () => {
    const { app, me } = await setup()

    const first = await signIn(app, 'me@example.test', PASSWORD)
    const second = await signIn(app, 'me@example.test', PASSWORD)

    expect(first.status).toBe(200)
    const cookie = first.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
    expect(cookie).toMatch(/Path=\//i)
    expect(cookie).not.toMatch(/Domain/i)
    expect(await validateSession(db(), tokenFrom(first))).toEqual({ userId: me })
    expect(tokenFrom(second)).not.toBe('')
    expect(tokenFrom(second)).not.toBe(tokenFrom(first))
  })

  it('answers a wrong password and an unknown email identically, without a cookie', async () => {
    const { app } = await setup()

    const wrong = await signIn(app, 'me@example.test', 'not the password!')
    const unknown = await signIn(app, 'nobody@example.test', PASSWORD)

    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(await unknown.text()).toBe(await wrong.text())
    expect(wrong.headers.get('set-cookie')).toBeNull()
    expect(unknown.headers.get('set-cookie')).toBeNull()
  })

  it('refuses with 429 after 10 failures for one email, even with the right password', async () => {
    const { app } = await setup()
    for (let i = 0; i < 10; i++) {
      await signIn(app, 'me@example.test', 'not the password!')
    }

    const res = await signIn(app, 'me@example.test', PASSWORD)

    expect(res.status).toBe(429)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('rejects a JSON POST whose Origin is not our origin', async () => {
    const { app } = await setup()

    const res = await signIn(app, 'me@example.test', PASSWORD, 'https://evil.example')

    expect(res.status).toBe(403)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('sets the cookie to expire at the 30-day absolute limit, not 7 days', async () => {
    const { app, me } = await setup()

    const res = await signIn(app, 'me@example.test', PASSWORD)

    const expires = /Expires=([^;]+)/i.exec(res.headers.get('set-cookie') ?? '')?.[1]
    const { rows } = await db().query<{ created_at: Date }>(
      'SELECT created_at FROM sessions WHERE user_id = $1',
      [me],
    )
    const expected = rows[0]!.created_at.getTime() + 30 * 24 * 60 * 60 * 1000
    expect(Math.abs(new Date(expires ?? '').getTime() - expected)).toBeLessThan(60_000)
  })

  it('answers a password over 128 characters like a wrong one, without hashing it', async () => {
    const { app } = await setup()
    const wrong = await signIn(app, 'me@example.test', 'not the password!')
    vi.mocked(verifyPassword).mockClear()

    const res = await signIn(app, 'me@example.test', 'x'.repeat(129))

    expect(res.status).toBe(401)
    expect(await res.text()).toBe(await wrong.text())
    expect(verifyPassword).not.toHaveBeenCalled()
  })

  it('returns 400 when the email or the password is missing', async () => {
    const { app } = await setup()
    const post = (body: unknown) =>
      app.request('/api/auth/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
        body: JSON.stringify(body),
      })

    expect((await post({ password: PASSWORD })).status).toBe(400)
    expect((await post({ email: 'me@example.test' })).status).toBe(400)
  })

  it('returns 413 for a body of 64 KB', async () => {
    const { app } = await setup()

    const res = await signIn(app, 'me@example.test', 'x'.repeat(64 * 1024))

    expect(res.status).toBe(413)
  })

  it('lets at most 10 of 15 concurrent wrong-password attempts answer 401', async () => {
    const { app } = await setup()

    const results = await Promise.all(
      Array.from({ length: 15 }, () => signIn(app, 'me@example.test', 'not the password!')),
    )

    const statuses = results.map((r) => r.status)
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(10)
    expect(statuses.filter((s) => s === 429).length).toBe(15 - statuses.filter((s) => s === 401).length)
  })

  it('does not count requests that fail with an error towards the lockout', async () => {
    const { app } = await setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (let i = 0; i < 10; i++) {
      vi.mocked(verifyPassword).mockRejectedValueOnce(new Error('hasher failed'))
      const res = await signIn(app, 'me@example.test', PASSWORD)
      expect(res.status).toBe(500)
    }

    const res = await signIn(app, 'me@example.test', PASSWORD)

    expect(res.status).toBe(200)
  })
})
