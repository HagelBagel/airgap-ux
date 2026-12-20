// Shared HTTP helpers for our own API under /api.

export class ApiError extends Error {
  readonly status: number
  /** Set on a 409 from the transcript upload: the transcript that is already stored. */
  existing?: { id: string; title: string }

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let unauthorizedHandler: (() => void) | null = null

/**
 * Registers what happens when an API call (other than the /api/auth ones,
 * where a 401 is an expected answer) comes back 401. Used by the auth guard.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

/** The shared fetch wrapper: throws ApiError on a non-2xx answer. */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      unauthorizedHandler?.()
    }
    const { message, existing } = await readError(res)
    const error = new ApiError(res.status, message)
    if (existing) error.existing = existing
    throw error
  }
  // 204 No Content has no body to parse; callers of such endpoints use T = void.
  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

/** The API sends `{ error: string }` (a 409 upload adds `existing`); fall back to the status text. */
async function readError(res: Response): Promise<{ message: string; existing?: { id: string; title: string } }> {
  let message = `Request failed (${res.status} ${res.statusText}).`
  let existing: { id: string; title: string } | undefined
  try {
    const body: unknown = await res.json()
    if (typeof body === 'object' && body !== null) {
      if ('error' in body && typeof body.error === 'string') message = body.error
      if ('existing' in body) {
        const e = body.existing
        if (typeof e === 'object' && e !== null && 'id' in e && 'title' in e && typeof e.id === 'string' && typeof e.title === 'string') {
          existing = { id: e.id, title: e.title }
        }
      }
    }
  } catch {
    // Not JSON (e.g. the proxy's error page when the API isn't running).
  }
  return { message, existing }
}
