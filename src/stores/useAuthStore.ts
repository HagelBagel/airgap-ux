import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '../services/api/authApi'
import type { Me } from '../services/api/authApi'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<Me | null>(null)
  const isSignedIn = computed(() => user.value !== null)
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
    check = null
    await ensureChecked()
  }

  async function signOut(): Promise<void> {
    await authApi.signOut()
    markSignedOut()
  }

  /** Called when the server says 401: the session is gone. */
  function markSignedOut(): void {
    user.value = null
    check = Promise.resolve()
  }

  return { user, isSignedIn, ensureChecked, signIn, signOut, markSignedOut }
})
