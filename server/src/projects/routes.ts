import { Hono } from 'hono'
import type { Db } from '../db/pool.ts'
import { parseProjectName, toProjectDto } from './dto.ts'
import { createProject, deleteProject, listProjects } from './queries.ts'
import type { Env } from '../auth/sessionMiddleware.ts'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ProjectRoutesDeps {
  db: Db
}

export function projectRoutes({ db }: ProjectRoutesDeps): Hono<Env> {
  const routes = new Hono<Env>()

  routes.get('/', async (c) => {
    const rows = await listProjects(db, c.get('userId'))
    return c.json(rows.map(toProjectDto))
  })

  routes.post('/', async (c) => {
    const body: unknown = await c.req.json().catch(() => undefined)
    const parsed = parseProjectName(isObject(body) ? body.name : undefined)
    if (!parsed.ok) {
      return c.json({ error: parsed.error }, 400)
    }
    const row = await createProject(db, c.get('userId'), parsed.name)
    return c.json(toProjectDto(row), 201)
  })

  routes.delete('/:id', async (c) => {
    const id = c.req.param('id')
    // Postgres rejects a malformed UUID with an error, which would surface as
    // a 500. Check it here so a bad id is the client's mistake (400).
    if (!UUID_PATTERN.test(id)) {
      return c.json({ error: 'id must be a UUID.' }, 400)
    }
    const deleted = await deleteProject(db, c.get('userId'), id)
    // Another User's Project answers 404, not 403: a 403 would confirm that
    // the id exists.
    if (!deleted) {
      return c.json({ error: 'Project not found.' }, 404)
    }
    return c.body(null, 204)
  })

  return routes
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
