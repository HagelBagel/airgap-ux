import { createMiddleware } from 'hono/factory'
import { getCookie } from 'hono/cookie'
import type { Db } from '../db/pool.ts'
import { SESSION_COOKIE, validateSession } from './sessions.ts'

export type Env = { Variables: { userId: string } }

interface SessionMiddlewareDeps {
  db: Db
}

/**
 * Reads the session cookie and validates it. With a valid session it sets
 * `userId` and carries on; without one it answers 401 and stops.
 */
export function sessionMiddleware({ db }: SessionMiddlewareDeps) {
  return createMiddleware<Env>(async (c, next) => {
    const cookie = getCookie(c, SESSION_COOKIE)
    const session = cookie ? await validateSession(db, cookie) : null
    if (!session) {
      return c.json({ error: 'Not signed in.' }, 401)
    }
    c.set('userId', session.userId)
    await next()
  })
}
