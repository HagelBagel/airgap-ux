import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import type { Db } from "../db/pool.ts";
import { SESSION_COOKIE, validateSession } from "./sessions.ts";

export type Env = { Variables: { userId: string } };

interface SessionMiddlewareDeps {
  db: Db;
  devUserId: string;
}
/**
 * Middleware role: read the token → validate it → on null, fall back to dev user (in part 2, we return a 401 and stop); otherwise c.set('userId', result.userId) and next().
 */
export function sessionMiddleware({ db, devUserId }: SessionMiddlewareDeps) {
  return createMiddleware<Env>(async (c, next) => {
    const cookie = getCookie(c, SESSION_COOKIE);
    const session = cookie ? await validateSession(db, cookie) : null;
    c.set("userId", session?.userId ?? devUserId); 
    await next();
  });
}
