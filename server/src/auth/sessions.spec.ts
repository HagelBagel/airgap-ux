import { describe, expect, it } from 'vitest'
import { createSession, validateSession } from './sessions.ts'
import { insertUser, useTestTransaction } from '../test/testDb.ts'

const { db } = useTestTransaction()

describe('createSession', () => {
  it('returns a token that decodes to 32 bytes', async () => {
    const userId = await insertUser(db(), 'me@example.test')

    const { token } = await createSession(db(), userId)

    // 32 bytes base64url-encoded without padding is exactly 43 characters from
    // the URL-safe alphabet. Buffer's decoder skips characters it doesn't
    // know, so checking the shape first keeps the length check honest.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
  })
})

// now() is fixed for the whole transaction, so these tests place a session in
// time by writing its timestamps as SQL intervals relative to now(), and
// compare results the same way, in SQL, without any clock drift.
describe('validateSession', () => {
  async function sessionAt(times: { created: string; lastSeen: string; expires: string }) {
    const userId = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), userId)
    await db().query(
      `UPDATE sessions SET
         created_at = now() + $2::interval,
         last_seen_at = now() + $3::interval,
         expires_at = now() + $4::interval
       WHERE user_id = $1`,
      [userId, times.created, times.lastSeen, times.expires],
    )
    return { userId, token }
  }

  async function sessionRow(userId: string) {
    const { rows } = await db().query<{ last_seen_mins_ago: number; expires_in_hours: number }>(
      `SELECT (extract(epoch FROM now() - last_seen_at) / 60)::int AS last_seen_mins_ago,
              (extract(epoch FROM expires_at - now()) / 3600)::int AS expires_in_hours
       FROM sessions WHERE user_id = $1`,
      [userId],
    )
    return rows[0]
  }

  it('returns the User for a session that was just created', async () => {
    const userId = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), userId)

    expect(await validateSession(db(), token)).toEqual({ userId })
  })

  it('returns null for a token that matches no session', async () => {
    const userId = await insertUser(db(), 'me@example.test')
    const { token } = await createSession(db(), userId)
    const otherToken = Buffer.alloc(32).toString('base64url')

    expect(otherToken).not.toBe(token)
    expect(await validateSession(db(), otherToken)).toBeNull()
  })

  it('returns null for an expired session and deletes its row', async () => {
    const { userId, token } = await sessionAt({ created: '-8 days', lastSeen: '-8 days', expires: '-1 day' })

    expect(await validateSession(db(), token)).toBeNull()
    expect(await sessionRow(userId)).toBeUndefined()
  })

  it('treats a session as expired at the exact moment expires_at is reached', async () => {
    const { userId, token } = await sessionAt({ created: '-7 days', lastSeen: '-7 days', expires: '0' })

    expect(await validateSession(db(), token)).toBeNull()
    expect(await sessionRow(userId)).toBeUndefined()
  })

  it('does not write when last_seen_at is less than an hour old', async () => {
    const { userId, token } = await sessionAt({ created: '-1 day', lastSeen: '-30 minutes', expires: '+6 days' })

    expect(await validateSession(db(), token)).toEqual({ userId })
    expect(await sessionRow(userId)).toEqual({ last_seen_mins_ago: 30, expires_in_hours: 144 })
  })

  it('bumps last_seen_at and extends expiry to 7 days once an hour has passed', async () => {
    const { userId, token } = await sessionAt({ created: '-1 day', lastSeen: '-1 hour', expires: '+6 days' })

    expect(await validateSession(db(), token)).toEqual({ userId })
    expect(await sessionRow(userId)).toEqual({ last_seen_mins_ago: 0, expires_in_hours: 168 })
  })

  it('never extends expiry past 30 days after sign-in', async () => {
    const { userId, token } = await sessionAt({ created: '-25 days', lastSeen: '-2 hours', expires: '+3 days' })

    expect(await validateSession(db(), token)).toEqual({ userId })
    // created_at + 30 days is 5 days (120 hours) from now, sooner than 7 days.
    expect(await sessionRow(userId)).toEqual({ last_seen_mins_ago: 0, expires_in_hours: 120 })
  })
})
