import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from './useAuthStore'
import { useProjectsStore } from './useProjectsStore'
import { useResearchStore } from './useResearchStore'
import { useTranscriptsStore } from './useTranscriptsStore'
import * as authApi from '../services/api/authApi'
import * as projectsApi from '../services/api/projectsApi'

vi.mock('../services/api/authApi', () => ({ getMe: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('../services/api/projectsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof projectsApi>()),
  listProjects: vi.fn(),
}))

const ada = { id: 'u1', email: 'ada@example.com' }

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(authApi.getMe).mockReset().mockResolvedValue(ada)
    vi.mocked(authApi.signIn).mockReset().mockResolvedValue(undefined)
    vi.mocked(authApi.signOut).mockReset().mockResolvedValue(undefined)
    vi.mocked(projectsApi.listProjects).mockReset()
  })

  async function loadedProjects() {
    vi.mocked(projectsApi.listProjects).mockResolvedValue([
      { id: 'p1', name: 'Onboarding', createdAt: '2026-11-06T09:30:00.000Z' },
    ])
    const projects = useProjectsStore()
    await projects.load()
    expect(projects.projects).toHaveLength(1)
    return projects
  }

  it('ensureChecked calls getMe once and caches the answer', async () => {
    const auth = useAuthStore()
    await auth.ensureChecked()
    await auth.ensureChecked()
    expect(authApi.getMe).toHaveBeenCalledTimes(1)
    expect(auth.isSignedIn).toBe(true)
  })

  it('retries getMe on the next ensureChecked after a network error', async () => {
    vi.mocked(authApi.getMe).mockRejectedValueOnce(new Error('Network down'))
    const auth = useAuthStore()
    await expect(auth.ensureChecked()).rejects.toThrow('Network down')

    await auth.ensureChecked()
    expect(authApi.getMe).toHaveBeenCalledTimes(2)
    expect(auth.isSignedIn).toBe(true)
  })

  it('stays signed out after signOut, even when ensureChecked is called again', async () => {
    const auth = useAuthStore()
    await auth.ensureChecked()

    await auth.signOut()
    await auth.ensureChecked()
    expect(authApi.signOut).toHaveBeenCalledTimes(1)
    expect(auth.isSignedIn).toBe(false)
    expect(authApi.getMe).toHaveBeenCalledTimes(1)
  })

  it('re-checks /me after signIn', async () => {
    vi.mocked(authApi.getMe).mockResolvedValueOnce(null)
    const auth = useAuthStore()
    await auth.ensureChecked()
    expect(auth.isSignedIn).toBe(false)

    await auth.signIn('ada@example.com', 'correct horse battery')
    await auth.ensureChecked()
    expect(authApi.getMe).toHaveBeenCalledTimes(2)
    expect(auth.isSignedIn).toBe(true)
  })

  it('markSignedOut signs the store out', async () => {
    const auth = useAuthStore()
    await auth.ensureChecked()

    auth.markSignedOut()
    expect(auth.isSignedIn).toBe(false)
  })

  it('clears the projects store on signOut and on markSignedOut', async () => {
    const auth = useAuthStore()
    const projects = await loadedProjects()
    await auth.signOut()
    expect(projects.projects).toHaveLength(0)
    expect(projects.status).toBe('idle')

    await projects.load()
    expect(projects.projects).toHaveLength(1)
    auth.markSignedOut()
    expect(projects.projects).toHaveLength(0)
    expect(projects.status).toBe('idle')
  })

  it('still ends signed out and clears projects when the sign-out request fails', async () => {
    vi.mocked(authApi.signOut).mockRejectedValue(new Error('Network down'))
    const auth = useAuthStore()
    await auth.ensureChecked()
    const projects = await loadedProjects()

    await auth.signOut().catch(() => undefined)
    expect(auth.isSignedIn).toBe(false)
    expect(projects.projects).toHaveLength(0)
    expect(projects.status).toBe('idle')
  })

  it('signOutFailed is true after a failed signOut, false after a successful signOut or signIn', async () => {
    const auth = useAuthStore()
    expect(auth.signOutFailed).toBe(false)

    vi.mocked(authApi.signOut).mockRejectedValueOnce(new Error('Network down'))
    await auth.signOut().catch(() => undefined)
    expect(auth.signOutFailed).toBe(true)

    await auth.signIn('ada@example.com', 'correct horse battery')
    expect(auth.signOutFailed).toBe(false)

    vi.mocked(authApi.signOut).mockRejectedValueOnce(new Error('Network down'))
    await auth.signOut().catch(() => undefined)
    expect(auth.signOutFailed).toBe(true)
    await auth.signOut()
    expect(auth.signOutFailed).toBe(false)
  })

  it('signOut and markSignedOut clear the research store with clearForSignOut', async () => {
    const auth = useAuthStore()
    const clear = vi.spyOn(useResearchStore(), 'clearForSignOut')

    await auth.signOut()
    expect(clear).toHaveBeenCalledTimes(1)

    auth.markSignedOut()
    expect(clear).toHaveBeenCalledTimes(2)
  })

  it('P9: signOut and markSignedOut clear the transcripts store', async () => {
    const auth = useAuthStore()
    const reset = vi.spyOn(useTranscriptsStore(), 'reset')

    await auth.signOut()
    expect(reset).toHaveBeenCalledTimes(1)

    auth.markSignedOut()
    expect(reset).toHaveBeenCalledTimes(2)
  })
})
