import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppHeader from './AppHeader.vue'
import * as authApi from '../services/api/authApi'
import { useAuthStore } from '../stores/useAuthStore'

vi.mock('../services/api/authApi', () => ({ getMe: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))

describe('AppHeader sign-out', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(authApi.signOut).mockReset()
    vi.mocked(authApi.getMe).mockResolvedValue({ id: 'u1', email: 'ada@example.com' })
  })

  it('signs out on the server and goes to /sign-in', async () => {
    vi.mocked(authApi.signOut).mockResolvedValue(undefined)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/sign-in', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    await useAuthStore().ensureChecked()
    const wrapper = mount(AppHeader, { global: { plugins: [router] } })

    await wrapper.get('button.app-header__sign-out').trigger('click')
    await flushPromises()
    expect(authApi.signOut).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/sign-in')
  })

  it('still lands on /sign-in when the sign-out request fails', async () => {
    vi.mocked(authApi.signOut).mockRejectedValue(new Error('Network down'))
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/sign-in', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    await useAuthStore().ensureChecked()
    const wrapper = mount(AppHeader, { global: { plugins: [router] } })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)

    await wrapper.get('button.app-header__sign-out').trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
    process.off('unhandledRejection', unhandled)
    expect(router.currentRoute.value.path).toBe('/sign-in')
    expect(useAuthStore().isSignedIn).toBe(false)
    expect(unhandled).not.toHaveBeenCalled()
  })
})
