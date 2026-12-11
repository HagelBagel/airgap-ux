import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { installAuthGuard } from './authGuard'
import * as authApi from '../services/api/authApi'
import { listProjects } from '../services/api/projectsApi'
import { setUnauthorizedHandler } from '../services/api/apiClient'
import { useAuthStore } from '../stores/useAuthStore'

vi.mock('../services/api/authApi', () => ({ getMe: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))

const blank = { template: '<div />' }

function makeRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: blank },
      { path: '/projects/:id', component: blank },
      { path: '/sign-in', component: blank },
    ],
  })
  installAuthGuard(router)
  return router
}

describe('installAuthGuard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(authApi.getMe).mockReset()
    vi.unstubAllGlobals()
  })
  afterEach(() => {
    setUnauthorizedHandler(null)
    vi.unstubAllGlobals()
  })

  it('sends a signed-out user to /sign-in, remembering where they were headed', async () => {
    vi.mocked(authApi.getMe).mockResolvedValue(null)
    const router = makeRouter()

    await router.push('/projects/p1')
    expect(router.currentRoute.value.path).toBe('/sign-in')
    expect(router.currentRoute.value.query.redirect).toBe('/projects/p1')
  })

  it('checks /me only once and lets a signed-in user through', async () => {
    vi.mocked(authApi.getMe).mockResolvedValue({ id: 'u1', email: 'ada@example.com' })
    const router = makeRouter()

    await router.push('/')
    await router.push('/projects/p1')
    expect(router.currentRoute.value.path).toBe('/projects/p1')
    expect(authApi.getMe).toHaveBeenCalledTimes(1)
  })

  it('does not check /me for the sign-in screen itself', async () => {
    const router = makeRouter()

    await router.push('/sign-in')
    expect(router.currentRoute.value.path).toBe('/sign-in')
    expect(authApi.getMe).not.toHaveBeenCalled()
  })

  it('sends the user to /sign-in when any API call returns 401', async () => {
    vi.mocked(authApi.getMe).mockResolvedValue({ id: 'u1', email: 'ada@example.com' })
    const router = makeRouter()
    await router.push('/projects/p1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Not signed in.' }), { status: 401 })),
    )

    await expect(listProjects()).rejects.toMatchObject({ status: 401 })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/sign-in')
    expect(router.currentRoute.value.query.redirect).toBe('/projects/p1')
    expect(useAuthStore().isSignedIn).toBe(false)
  })

  it('does not navigate when a 401 arrives while already on /sign-in', async () => {
    const router = makeRouter()
    await router.push('/sign-in?redirect=/projects/p1')
    const push = vi.spyOn(router, 'push')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Not signed in.' }), { status: 401 })),
    )

    await expect(listProjects()).rejects.toMatchObject({ status: 401 })
    await flushPromises()
    expect(push).not.toHaveBeenCalled()
    expect(router.currentRoute.value.fullPath).toBe('/sign-in?redirect=/projects/p1')
  })
})
