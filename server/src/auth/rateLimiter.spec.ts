import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './rateLimiter.ts'

const MINUTE = 60 * 1000

function setup() {
  let now = 1_000_000
  const limiter = createRateLimiter(() => now)
  return {
    limiter,
    advance: (ms: number) => {
      now += ms
    },
    attempt: (keys: string[], times: number) => {
      for (let i = 0; i < times; i++) limiter.tryAttempt(keys)
    },
  }
}

describe('rate limiter', () => {
  it('locks a key after 10 attempts, not after 9', () => {
    const { limiter, attempt } = setup()
    attempt(['email:a'], 9)
    expect(limiter.isLocked('email:a')).toBe(false)
    attempt(['email:a'], 1)
    expect(limiter.isLocked('email:a')).toBe(true)
  })

  it('unlocks 15 minutes after the lock began', () => {
    const { limiter, attempt, advance } = setup()
    attempt(['email:a'], 10)
    advance(14 * MINUTE)
    expect(limiter.isLocked('email:a')).toBe(true)
    advance(1 * MINUTE + 1)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it('does not count attempts older than 15 minutes', () => {
    const { limiter, attempt, advance } = setup()
    attempt(['email:a'], 9)
    advance(16 * MINUTE)
    attempt(['email:a'], 1)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it("does not let one key's attempts lock another key", () => {
    const { limiter, attempt } = setup()
    attempt(['email:a'], 10)
    expect(limiter.isLocked('email:b')).toBe(false)
  })

  it('returns null and counts nothing when any key is locked', () => {
    const { limiter, attempt, advance } = setup()
    attempt(['ip:1'], 10)

    expect(limiter.tryAttempt(['email:a', 'ip:1'])).toBeNull()

    // email:a was not counted: 10 more attempts are needed to lock it after the ip lock ends.
    advance(15 * MINUTE + 1)
    attempt(['email:a'], 9)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it('counts an attempt on every key', () => {
    const { limiter, attempt } = setup()
    attempt(['email:a', 'ip:1'], 5)
    attempt(['email:b', 'ip:1'], 5)

    expect(limiter.isLocked('ip:1')).toBe(true)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it('release removes only its own attempt', () => {
    const { limiter, attempt } = setup()
    const first = limiter.tryAttempt(['email:a', 'email:b'])
    limiter.tryAttempt(['email:a'])
    first!.release()

    // email:a keeps 1 attempt (the second one); 8 more make 9, the 10th locks.
    attempt(['email:a'], 8)
    expect(limiter.isLocked('email:a')).toBe(false)
    attempt(['email:a'], 1)
    expect(limiter.isLocked('email:a')).toBe(true)
    // email:b lost its only attempt.
    attempt(['email:b'], 9)
    expect(limiter.isLocked('email:b')).toBe(false)
  })

  it('unlocks the key when the released attempt was the 10th', () => {
    const { limiter, attempt } = setup()
    attempt(['email:a'], 9)
    const tenth = limiter.tryAttempt(['email:a'])
    expect(limiter.isLocked('email:a')).toBe(true)

    tenth!.release()

    expect(limiter.isLocked('email:a')).toBe(false)
    expect(limiter.tryAttempt(['email:a'])).not.toBeNull()
  })
})
