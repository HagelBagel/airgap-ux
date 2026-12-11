import { createMiddleware } from 'hono/factory'

const SAFE_METHOD = /^(GET|HEAD|OPTIONS)$/

interface OriginCheckOptions {
  /** Refuse state-changing requests that carry no Origin header at all. */
  requireOrigin?: boolean
}

/**
 * CSRF defence for state-changing requests (ADR 0006). Hono's built-in csrf()
 * only looks at form content types, so a cross-site JSON POST would pass it;
 * this checks Origin for every method that can change data.
 *
 * A request without Origin comes from a non-browser client or a very old
 * browser. It is allowed unless `requireOrigin` is set, because the session
 * cookie is SameSite=Strict and the request then can't carry it cross-site.
 */
export function originCheck({ requireOrigin = false }: OriginCheckOptions = {}) {
  return createMiddleware(async (c, next) => {
    if (!SAFE_METHOD.test(c.req.method)) {
      const origin = c.req.header('origin')
      const allowed = origin === undefined ? !requireOrigin : origin === new URL(c.req.url).origin
      if (!allowed) return c.json({ error: 'Forbidden.' }, 403)
    }
    await next()
  })
}
