import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMe, signIn, signOut } from './authApi'

const fetchMock = vi.fn<typeof fetch>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('authApi', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('signs in with a JSON body on POST /api/auth/sign-in', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ userId: 'u1' }))

    await signIn('ada@example.com', 'correct horse battery')
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ada@example.com', password: 'correct horse battery' }),
    })
  })

  it('throws an ApiError carrying the server message on a failed sign-in', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Email or password is incorrect' }, 401))

    await expect(signIn('ada@example.com', 'wrong')).rejects.toMatchObject({
      status: 401,
      message: 'Email or password is incorrect',
    })
  })

  it('signs out with POST /api/auth/sign-out', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await signOut()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/sign-out', { method: 'POST' })
  })

  it('getMe returns the user, or null on 401', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'u1', email: 'ada@example.com' }))
    await expect(getMe()).resolves.toEqual({ id: 'u1', email: 'ada@example.com' })

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'Not signed in.' }, 401))
    await expect(getMe()).resolves.toBeNull()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/me', undefined)
  })
})
