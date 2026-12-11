import { Hono } from 'hono'
import { deleteCookie, getCookie } from 'hono/cookie'
import type { Db } from '../db/pool.ts'
import { deleteSession, SESSION_COOKIE } from './sessions.ts'

/** POST /sign-out: always succeeds, with or without a valid cookie. */
export function signOutRoutes({ db }: { db: Db }) {
  const routes = new Hono()

  routes.post('/sign-out', async (c) => {
    const token = getCookie(c, SESSION_COOKIE)
    if (token) {
      await deleteSession(db, token)
    }
    // Same attributes as sign-in, or the browser won't clear a __Host- cookie.
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true })
    return c.json({ ok: true })
  })

  return routes
}
