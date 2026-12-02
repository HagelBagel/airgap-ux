import { createMiddleware } from 'hono/factory'
import { getCookie } from 'hono/cookie'
import type { Db } from '../db/pool.ts'

export type Env = { Variables: { userId: string } }

interface SessionMiddlewareDeps {
    db: Db,
    devUserId: string
}

export function sessionMiddleware({db, devUserId}: SessionMiddlewareDeps) {
    return createMiddleware<Env>(async (c, next) => {
        const cookie = getCookie(c, '__Host-session')
        c.set('userId', cookie ?? devUserId)
        await next()
    })
}