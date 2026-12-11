import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import SignInView from './SignInView.vue'
import * as authApi from '../services/api/authApi'
import { ApiError } from '../services/api/projectsApi'
import { useAuthStore } from '../stores/useAuthStore'

vi.mock('../services/api/authApi', () => ({ getMe: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))

async function mountView(url = '/sign-in') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/projects/:id', component: { template: '<div />' } },
      { path: '/sign-in', component: SignInView },
    ],
  })
  await router.push(url)
  const wrapper = mount(SignInView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

async function submit(wrapper: Awaited<ReturnType<typeof mountView>>['wrapper']) {
  await wrapper.get('input[type="email"]').setValue('ada@example.com')
  await wrapper.get('input[type="password"]').setValue('correct horse battery')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('SignInView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(authApi.signIn).mockReset()
    vi.mocked(authApi.getMe).mockReset()
    vi.mocked(authApi.getMe).mockResolvedValue({ id: 'u1', email: 'ada@example.com' })
  })

  it('has a single h1 and labelled email and password fields', async () => {
    const { wrapper } = await mountView()

    expect(wrapper.findAll('h1')).toHaveLength(1)
    const email = wrapper.get('input[type="email"]')
    const password = wrapper.get('input[type="password"]')
    expect(wrapper.get(`label[for="${email.attributes('id')}"]`).text()).toBe('Email')
    expect(wrapper.get(`label[for="${password.attributes('id')}"]`).text()).toBe('Password')
  })

  it('submits the credentials and goes to the project list', async () => {
    vi.mocked(authApi.signIn).mockResolvedValue(undefined)
    const { wrapper, router } = await mountView()

    await submit(wrapper)
    expect(authApi.signIn).toHaveBeenCalledWith('ada@example.com', 'correct horse battery')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('goes back to where the user was headed (?redirect=)', async () => {
    vi.mocked(authApi.signIn).mockResolvedValue(undefined)
    const { wrapper, router } = await mountView('/sign-in?redirect=/projects/p1')

    await submit(wrapper)
    expect(router.currentRoute.value.path).toBe('/projects/p1')
  })

  it('shows the server error in a role="alert" and stays on the screen', async () => {
    vi.mocked(authApi.signIn).mockRejectedValue(new ApiError(401, 'Email or password is incorrect'))
    const { wrapper, router } = await mountView()

    await submit(wrapper)
    expect(wrapper.get('[role="alert"]').text()).toBe('Email or password is incorrect')
    expect(router.currentRoute.value.path).toBe('/sign-in')
  })

  it('stays on the screen with an alert when sign-in succeeds but /me says not signed in', async () => {
    vi.mocked(authApi.signIn).mockResolvedValue(undefined)
    vi.mocked(authApi.getMe).mockResolvedValue(null)
    const { wrapper, router } = await mountView()

    await submit(wrapper)
    expect(router.currentRoute.value.path).toBe('/sign-in')
    expect(wrapper.get('[role="alert"]').text()).not.toBe('')
  })

  it.each(['//evil.com', 'https://evil.com'])('ignores the external redirect %s and goes to /', async (target) => {
    vi.mocked(authApi.signIn).mockResolvedValue(undefined)
    const { wrapper, router } = await mountView(`/sign-in?redirect=${encodeURIComponent(target)}`)

    await submit(wrapper)
    expect(router.currentRoute.value.fullPath).toBe('/')
  })

  it('shows a status notice when the last sign-out may not have finished', async () => {
    const { wrapper } = await mountView()
    expect(wrapper.find('[role="status"]').exists()).toBe(false)

    vi.mocked(authApi.signOut).mockRejectedValue(new Error('Network down'))
    await useAuthStore().signOut().catch(() => undefined)
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).not.toBe('')
  })
})
