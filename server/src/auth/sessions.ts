// Sessions per ADR 0006: the browser gets 32 random bytes (base64url), the
// database stores only their SHA-256, so a leaked dump holds no usable tokens.

import { createHash, randomBytes } from 'node:crypto'
import type { Db } from '../db/pool.ts'

// Name of the session cookie (the __Host- prefix makes browsers require Secure, Path=/ and no Domain).
export const SESSION_COOKIE = '__Host-session'

const TOKEN_BYTES = 32

// A new session expires after the 7-day idle window. The hourly last_seen_at
// bump moves expires_at to least(now() + 7 days, created_at + 30 days), so use
// extends a session but never past the 30-day absolute cap (ADR 0006).
const CREATE_SESSION_SQL = `INSERT INTO sessions (token_hash, user_id, expires_at)
VALUES ($1, $2, now() + interval '7 days')
RETURNING expires_at, created_at + interval '30 days' AS absolute_expires_at;`

// The database does the time arithmetic, so every decision uses Postgres's
// clock, the same one that wrote created_at and last_seen_at.
const FIND_SESSION_SQL = `SELECT user_id,
  expires_at > now() AS is_live,
  last_seen_at <= now() - interval '1 hour' AS needs_bump
FROM sessions
WHERE token_hash = $1;`

const DELETE_SESSION_SQL = `DELETE FROM sessions WHERE token_hash = $1;`

const BUMP_SESSION_SQL = `UPDATE sessions SET
  last_seen_at = now(),
  expires_at = least(now() + interval '7 days', created_at + interval '30 days')
WHERE token_hash = $1;`

export interface NewSession {
  /** Goes in the cookie; never stored on the server. */
  token: string
  expiresAt: Date
  /** created_at + 30 days: the latest the session can ever last. */
  absoluteExpiresAt: Date
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest()
}

export async function createSession(db: Db, userId: string): Promise<NewSession> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url')
  const result = await db.query<{ expires_at: Date; absolute_expires_at: Date }>(
    CREATE_SESSION_SQL,
    [hashToken(token), userId],
  )
  const row = result.rows[0]
  if (!row) {
    throw new Error('CREATE_SESSION_SQL returned no row; does it end with RETURNING?')
  }
  return { token, expiresAt: row.expires_at, absoluteExpiresAt: row.absolute_expires_at }
}

/** Deletes the session for a cookie token. Does nothing when there is none. */
export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.query(DELETE_SESSION_SQL, [hashToken(token)])
}

/**
 * Looks up the session for a cookie token. Returns null when there is none or
 * it has expired (and deletes an expired row). Writes at most once an hour per
 * session: the bump that moves last_seen_at and extends expires_at.
 */
export async function validateSession(db: Db, token: string): Promise<{ userId: string } | null> {
  const tokenHash = hashToken(token)
  const { rows } = await db.query<{ user_id: string; is_live: boolean; needs_bump: boolean }>(
    FIND_SESSION_SQL,
    [tokenHash],
  )
  const row = rows[0]
  if (!row) return null
  if (!row.is_live) {
    await db.query(DELETE_SESSION_SQL, [tokenHash])
    return null
  }
  if (row.needs_bump) {
    await db.query(BUMP_SESSION_SQL, [tokenHash])
  }
  return { userId: row.user_id }
}
