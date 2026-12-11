import { SESSION_COOKIE } from '../auth/sessions.ts'

// The Cookie header value a browser would send for a session token.
export function sessionCookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${token}`
}
