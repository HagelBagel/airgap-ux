import { Hono } from 'hono'
import type { Db } from './db/pool.ts'
import { projectRoutes } from './projects/routes.ts'
import { sessionMiddleware } from './auth/sessionMiddleware.ts'
import { transcriptRoutes } from './transcripts/routes.ts'
import { signInRoutes } from './auth/signIn.ts'
import { meRoutes } from './auth/me.ts'
import { signOutRoutes } from './auth/signOut.ts'
import { originCheck } from './http/originCheck.ts'

export interface AppDeps {
  db: Db
}

/**
 * Builds the API without starting a server, so tests can call
 * `app.request(...)` directly with a database connection they control.
 */
export function createApp({ db }: AppDeps): Hono {
  const app = new Hono().basePath('/api')

  app.use('*', originCheck())
  app.route('/auth', signInRoutes({ db }))

  app.route('/auth', signOutRoutes({ db }))
  app.use('/auth/me', sessionMiddleware({ db }))
  app.route('/auth', meRoutes({ db }))

  app.use('/projects/*', sessionMiddleware({ db }))
  app.route('/projects', projectRoutes({ db }))
  app.route('/projects', transcriptRoutes({ db }))

  app.onError((error, c) => {
    // Log on the server; never send SQL errors to the client. A Postgres
    // error can carry row values (in `detail`, or quoted in `message`), and
    // rows can hold text from a transcript, so log only its identifying fields.
    console.error(isPostgresError(error) ? describePostgresError(error) : error)
    return c.json({ error: 'Internal server error.' }, 500)
  })

  return app
}

function isPostgresError(error: unknown): error is Error & { code: string } {
  return error instanceof Error && typeof (error as { code?: unknown }).code === 'string' && 'severity' in error
}

function describePostgresError(error: Error & { code: string }): Record<string, unknown> {
  const { code, constraint, table, routine } = error as unknown as Record<string, unknown>
  return { postgresError: error.name, code, constraint, table, routine }
}
