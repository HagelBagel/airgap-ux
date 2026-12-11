import { Hono } from 'hono'
import { setCookie } from 'hono/cookie'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import type { Db } from '../db/pool.ts'
import { originCheck } from '../http/originCheck.ts'
import { getDummyHash, MAX_PASSWORD_LENGTH, verifyPassword } from './passwords.ts'
import { createRateLimiter, type RateLimiter } from './rateLimiter.ts'
import { createSession, SESSION_COOKIE } from './sessions.ts'
import { findPasswordCredential, normaliseEmail } from './users.ts'

const BAD_CREDENTIALS = { error: 'Email or password is incorrect' }

/**
 * The client address from the TCP connection. X-Forwarded-For is not used: a
 * client can set it to anything. Null when there is no Node connection (tests
 * that call app.request), in which case only the per-email limit applies.
 * Behind a reverse proxy this is the proxy's address; revisit with hosting.
 */
function clientIp(c: Context): string | null {
  try {
    return getConnInfo(c).remote.address ?? null
  } catch {
    return null
  }
}

export function signInRoutes({ db, limiter = createRateLimiter() }: { db: Db; limiter?: RateLimiter }) {
  const routes = new Hono()

  routes.post('/sign-in', originCheck({ requireOrigin: true }), async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown }
    if (typeof email !== 'string' || typeof password !== 'string') {
      return c.json({ error: 'Email and password are required.' }, 400)
    }

    const emailKey = `email:${normaliseEmail(email)}`
    const ip = clientIp(c)
    const keys = ip ? [emailKey, `ip:${ip}`] : [emailKey]
    if (keys.some((key) => limiter.isLocked(key))) {
      return c.json({ error: 'Too many attempts. Try again later.' }, 429)
    }

    // A password over the cap is wrong by definition; don't feed it to the hasher.
    const credential = [...password].length <= MAX_PASSWORD_LENGTH ? await findPasswordCredential(db, email) : null
    // Unknown email: verify against a dummy hash so the timing matches.
    const ok = credential
      ? await verifyPassword(credential.passwordHash, password)
      : (await verifyPassword(await getDummyHash(), password), false)

    if (!credential || !ok) {
      for (const key of keys) limiter.recordFailure(key)
      return c.json(BAD_CREDENTIALS, 401)
    }

    const session = await createSession(db, credential.userId)
    setCookie(c, SESSION_COOKIE, session.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      expires: session.expiresAt,
    })
    return c.json({ userId: credential.userId })
  })

  return routes
}
