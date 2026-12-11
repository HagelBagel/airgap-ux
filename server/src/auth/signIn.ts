import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { setCookie } from 'hono/cookie'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import type { Db } from '../db/pool.ts'
import { getDummyHash, passwordTooLong, verifyPassword } from './passwords.ts'
import { createRateLimiter, type RateLimiter } from './rateLimiter.ts'
import { createSession, SESSION_COOKIE } from './sessions.ts'
import { findPasswordCredential, normaliseEmail } from './users.ts'

const BAD_CREDENTIALS = { error: 'Email or password is incorrect' }
const MAX_BODY_BYTES = 8 * 1024

/**
 * Verifies a password. With no hash (unknown email) it still runs a verification against a dummy hash, so timing doesn't
 * show whether the account exists, and returns false.
 */
async function checkPassword(hash: string | null, password: string): Promise<boolean> {
  if (hash === null) {
    await verifyPassword(await getDummyHash(), password)
    return false
  }
  return verifyPassword(hash, password)
}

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
  // Computed up front so the first unknown-email sign-in isn't slower than the rest.
  getDummyHash().catch((error: unknown) => console.error(error))

  routes.post(
    '/sign-in',
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'Request too large.' }, 413) }),
    async (c) => {
      const body: unknown = await c.req.json().catch(() => null)
      const { email, password } = (body ?? {}) as { email?: unknown; password?: unknown }
      if (typeof email !== 'string' || typeof password !== 'string') {
        return c.json({ error: 'Email and password are required.' }, 400)
      }

      const emailKey = `email:${normaliseEmail(email)}`
      const ip = clientIp(c)
      // Counted before the slow hash check; released again on success.
      const attempt = limiter.tryAttempt(ip ? [emailKey, `ip:${ip}`] : [emailKey])
      if (!attempt) {
        return c.json({ error: 'Too many attempts. Try again later.' }, 429)
      }

      // A password over the cap is wrong by definition and never reaches the hasher.
      if (passwordTooLong(password)) {
        return c.json(BAD_CREDENTIALS, 401)
      }

      // A wrong password keeps its attempt counted. A server error (database,
      // hasher) must not count towards a lockout, so it releases the attempt.
      try {
        const credential = await findPasswordCredential(db, email)
        const ok = await checkPassword(credential?.passwordHash ?? null, password)
        if (!credential || !ok) {
          return c.json(BAD_CREDENTIALS, 401)
        }

        const session = await createSession(db, credential.userId)
        attempt.release()
        setCookie(c, SESSION_COOKIE, session.token, {
          httpOnly: true,
          secure: true,
          sameSite: 'Strict',
          path: '/',
          expires: session.absoluteExpiresAt,
        })
        return c.json({ userId: credential.userId })
      } catch (error) {
        attempt.release()
        throw error
      }
    },
  )

  return routes
}
