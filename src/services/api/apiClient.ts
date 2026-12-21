// Shared HTTP helpers for our own API under /api.

export class ApiError extends Error {
  readonly status: number
  /**
   * The parsed JSON body of the error answer, if any. For callers that need
   * more than the message; never put it in a message or a log.
   */
  declare readonly body: unknown

  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    // Not enumerable, so it stays out of logs and error dumps.
    Object.defineProperty(this, 'body', { value: body, enumerable: false })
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
    const { message, body } = await readError(res)
    throw new ApiError(res.status, message, body)
  }
  // 204 No Content has no body to parse; callers of such endpoints use T = void.
  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

/** The API sends `{ error: string }`; fall back to the status text. */
async function readError(res: Response): Promise<{ message: string; body?: unknown }> {
  let message = `Request failed (${res.status} ${res.statusText}).`
  let body: unknown
  try {
    body = await res.json()
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      message = body.error
    }
  } catch {
    // Not JSON (e.g. the proxy's error page when the API isn't running).
  }
  return { message, body }
}
