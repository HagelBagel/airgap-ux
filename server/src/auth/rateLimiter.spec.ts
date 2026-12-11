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
    fail: (key: string, times: number) => {
      for (let i = 0; i < times; i++) limiter.recordFailure(key)
    },
  }
}

describe('rate limiter', () => {
  it('locks a key after 10 failures, not after 9', () => {
    const { limiter, fail } = setup()
    fail('email:a', 9)
    expect(limiter.isLocked('email:a')).toBe(false)
    fail('email:a', 1)
    expect(limiter.isLocked('email:a')).toBe(true)
  })

  it('unlocks 15 minutes after the lock began', () => {
    const { limiter, fail, advance } = setup()
    fail('email:a', 10)
    advance(14 * MINUTE)
    expect(limiter.isLocked('email:a')).toBe(true)
    advance(1 * MINUTE + 1)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it('does not count failures older than 15 minutes', () => {
    const { limiter, fail, advance } = setup()
    fail('email:a', 9)
    advance(16 * MINUTE)
    fail('email:a', 1)
    expect(limiter.isLocked('email:a')).toBe(false)
  })

  it("does not let one key's failures lock another key", () => {
    const { limiter, fail } = setup()
    fail('email:a', 10)
    expect(limiter.isLocked('email:b')).toBe(false)
  })
})
