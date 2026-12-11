import { Hono } from 'hono'
import type { Db } from '../db/pool.ts'
import type { Env } from './sessionMiddleware.ts'
import { findUserById, type UserSummary } from './users.ts'

/** GET /me: expects sessionMiddleware to have set userId. */
export function meRoutes({ db }: { db: Db }) {
  const routes = new Hono<Env>()

  routes.get('/me', async (c) => {
    const user = await findUserById(db, c.get('userId'))
    if (!user) {
      return c.json({ error: 'Not signed in.' }, 401)
    }
    const summary: UserSummary = { id: user.id, email: user.email }
    return c.json(summary)
  })

  return routes
}
