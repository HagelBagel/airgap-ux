import { createMiddleware } from 'hono/factory'

const SAFE_METHOD = /^(GET|HEAD|OPTIONS)$/

/**
 * CSRF defence for state-changing requests (ADR 0006). Hono's built-in csrf()
 * only looks at form content types, so a cross-site JSON POST would pass it;
 * this checks Origin for every method that can change data.
 *
 * A state-changing request without an Origin header is rejected too:
 * browsers always send one on these requests.
 */
export function originCheck() {
  return createMiddleware(async (c, next) => {
    if (!SAFE_METHOD.test(c.req.method)) {
      const origin = c.req.header('origin')
      if (origin !== new URL(c.req.url).origin) return c.json({ error: 'Forbidden.' }, 403)
    }
    await next()
  })
}
