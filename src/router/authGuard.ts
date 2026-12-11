import type { Router } from 'vue-router'
import { setUnauthorizedHandler } from '../services/api/apiClient'
import { useAuthStore } from '../stores/useAuthStore'

/** The one place the sign-in path is spelled out. */
export const SIGN_IN_PATH = '/sign-in'

export function installAuthGuard(router: Router): void {
  router.beforeEach(async (to) => {
    if (to.path === SIGN_IN_PATH) return true
    const auth = useAuthStore()
    await auth.ensureChecked()
    if (auth.isSignedIn) return true
    return { path: SIGN_IN_PATH, query: { redirect: to.fullPath } }
  })

  setUnauthorizedHandler(() => {
    useAuthStore().markSignedOut()
    const current = router.currentRoute.value
    if (current.path === SIGN_IN_PATH) return
    void router.push({ path: SIGN_IN_PATH, query: { redirect: current.fullPath } })
  })
}
