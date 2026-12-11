import { Hono } from 'hono'
import type { Db } from './db/pool.ts'
import { projectRoutes } from './projects/routes.ts'
import { sessionMiddleware } from './auth/sessionMiddleware.ts'
import { signInRoutes } from './auth/signIn.ts'
import { meRoutes } from './auth/me.ts'
import { signOutRoutes } from './auth/signOut.ts'
import { originCheck } from './http/originCheck.ts'

export interface AppDeps {
  db: Db
  devUserId: string
}

/**
 * Builds the API without starting a server, so tests can call
 * `app.request(...)` directly with a database connection they control.
 */
export function createApp({ db, devUserId }: AppDeps): Hono {
  const app = new Hono().basePath('/api')

  app.use('*', originCheck())
  app.route('/auth', signInRoutes({ db }))

  app.route('/auth', signOutRoutes({ db }))
  app.use('/auth/me', sessionMiddleware({ db, devUserId }))
  app.route('/auth', meRoutes({ db }))

  app.use('/projects/*', sessionMiddleware({ db, devUserId }))
  app.route('/projects', projectRoutes({ db }))

  app.onError((error, c) => {
    // Log the details on the server; never send SQL errors to the client.
    console.error(error)
    return c.json({ error: 'Internal server error.' }, 500)
  })

  return app
}
