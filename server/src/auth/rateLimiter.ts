// In-memory sign-in rate limit (ADR 0006): 10 failures in 15 minutes locks a
// key (an email or an IP address) out for 15 minutes. One instance per app, so
// it only works while the API runs as a single process and resets on restart.
// Nothing here is written to logs or disk.

const MAX_FAILURES = 10
const WINDOW_MS = 15 * 60 * 1000
const PRUNE_EVERY_MS = 60 * 1000

interface Entry {
  failures: number[]
  lockedUntil: number
}

export interface Attempt {
  /** Call on a successful sign-in: the attempt then no longer counts. */
  release(): void
}

export interface RateLimiter {
  isLocked(key: string): boolean
  recordFailure(key: string): void
  /**
   * Counts an attempt on every key right now, before the slow password check,
   * so a burst of concurrent requests can't get more than 10 tries. Returns
   * null (and counts nothing) if any key is locked.
   */
  tryAttempt(keys: string[]): Attempt | null
}

export function createRateLimiter(now: () => number = Date.now): RateLimiter {
  const entries = new Map<string, Entry>()
  let lastPrune = now()

  function prune(): void {
    const t = now()
    if (t - lastPrune < PRUNE_EVERY_MS) return
    lastPrune = t
    for (const [key, entry] of entries) {
      if (entry.lockedUntil <= t && !entry.failures.some((at) => t - at < WINDOW_MS)) {
        entries.delete(key)
      }
    }
  }

  function add(key: string): number {
    const t = now()
    const entry = entries.get(key) ?? { failures: [], lockedUntil: 0 }
    entry.failures = entry.failures.filter((at) => t - at < WINDOW_MS)
    entry.failures.push(t)
    if (entry.failures.length >= MAX_FAILURES && entry.lockedUntil <= t) {
      entry.lockedUntil = t + WINDOW_MS
    }
    entries.set(key, entry)
    return t
  }

  function remove(key: string, at: number): void {
    const entry = entries.get(key)
    if (!entry) return
    const index = entry.failures.indexOf(at)
    if (index !== -1) entry.failures.splice(index, 1)
    // The attempt that tipped the key into a lock was a success after all.
    if (entry.failures.length < MAX_FAILURES) entry.lockedUntil = 0
  }

  function isLocked(key: string): boolean {
    const entry = entries.get(key)
    return entry !== undefined && entry.lockedUntil > now()
  }

  return {
    isLocked,
    recordFailure(key) {
      prune()
      add(key)
    },
    tryAttempt(keys) {
      prune()
      if (keys.some(isLocked)) return null
      const times = keys.map((key) => [key, add(key)] as const)
      return {
        release() {
          for (const [key, at] of times) remove(key, at)
        },
      }
    },
  }
}
