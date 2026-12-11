// Sign-in, sign-out and "who am I" against our own API (see server/src/auth).
import { ApiError, request } from './projectsApi'

export interface Me {
  id: string
  email: string
}

export async function signIn(email: string, password: string): Promise<void> {
  await request<unknown>('/api/auth/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

export async function signOut(): Promise<void> {
  await request<void>('/api/auth/sign-out', { method: 'POST' })
}

/** The signed-in user, or null when nobody is signed in (401). */
export async function getMe(): Promise<Me | null> {
  try {
    return await request<Me>('/api/auth/me')
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}
