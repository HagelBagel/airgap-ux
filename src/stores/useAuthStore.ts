import { computed, readonly, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '../services/api/authApi'
import { useProjectsStore } from './useProjectsStore'
import { useTranscriptsStore } from './useTranscriptsStore'
import { useResearchStore } from './useResearchStore'
import type { Me } from '../services/api/authApi'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<Me | null>(null)
  const isSignedIn = computed(() => user.value !== null)
  const signOutFailed = ref(false)
  let check: Promise<void> | null = null

  /** Asks the server who is signed in, once; later calls reuse the answer. */
  function ensureChecked(): Promise<void> {
    if (!check) {
      check = authApi.getMe().then(
        (me) => {
          user.value = me
        },
        (e: unknown) => {
          check = null // let a later navigation retry after a network error
          throw e
        },
      )
    }
    return check
  }

  async function signIn(email: string, password: string): Promise<void> {
    await authApi.signIn(email, password)
    signOutFailed.value = false
    check = null
    await ensureChecked()
  }

  async function signOut(): Promise<void> {
    try {
      await authApi.signOut()
      signOutFailed.value = false
    } catch (e) {
      signOutFailed.value = true
      throw e
    } finally {
      markSignedOut()
    }
  }

  /** Called when the server says 401: the session is gone. */
  function markSignedOut(): void {
    user.value = null
    check = Promise.resolve()
    // Nothing of the previous user may linger for the next one.
    useProjectsStore().reset()
    useResearchStore().clearForSignOut()
    useTranscriptsStore().reset()
  }

  return { user, isSignedIn, signOutFailed: readonly(signOutFailed), ensureChecked, signIn, signOut, markSignedOut }
})
