// In-memory sign-in rate limit (ADR 0006): 10 failures in 15 minutes locks a
// key (an email or an IP address) out for 15 minutes. One instance per app, so
// it only works while the API runs as a single process and resets on restart.
// Nothing here is written to logs or disk.

const MAX_FAILURES = 10
const WINDOW_MS = 15 * 60 * 1000

interface Entry {
  failures: number[]
  lockedUntil: number
}

export interface RateLimiter {
  isLocked(key: string): boolean
  recordFailure(key: string): void
}

export function createRateLimiter(now: () => number = Date.now): RateLimiter {
  const entries = new Map<string, Entry>()

  function prune(): void {
    const t = now()
    for (const [key, entry] of entries) {
      const live = entry.failures.some((at) => t - at < WINDOW_MS)
      if (entry.lockedUntil <= t && !live) entries.delete(key)
    }
  }

  return {
    isLocked(key) {
      const entry = entries.get(key)
      return entry !== undefined && entry.lockedUntil > now()
    },
    recordFailure(key) {
      prune()
      const t = now()
      const entry = entries.get(key) ?? { failures: [], lockedUntil: 0 }
      entry.failures = entry.failures.filter((at) => t - at < WINDOW_MS)
      entry.failures.push(t)
      if (entry.failures.length >= MAX_FAILURES) {
        entry.lockedUntil = t + WINDOW_MS
        entry.failures = []
      }
      entries.set(key, entry)
    },
  }
}
