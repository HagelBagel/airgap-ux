<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'
import { SIGN_IN_PATH } from '../router/authGuard'
import { useAuthStore } from '../stores/useAuthStore'

const auth = useAuthStore()
const router = useRouter()

async function signOut(): Promise<void> {
  try {
    await auth.signOut()
  } catch {
    // The store has cleared local state anyway; leave the screen regardless.
  }
  await router.push(SIGN_IN_PATH)
}
</script>

<template>
  <!-- The app name is brand text, not a heading: each page owns its single <h1>. -->
  <header class="app-header">
    <RouterLink class="app-header__brand" to="/">AirGap UX</RouterLink>
    <div v-if="$slots.default || auth.isSignedIn" class="app-header__actions">
      <slot />
      <button v-if="auth.isSignedIn" class="app-header__sign-out" type="button" @click="signOut">
        Sign out
      </button>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  position: sticky;
  top: 0;
  z-index: 10;
}

.app-header__brand {
  font-size: var(--text-lg);
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--color-text);
  text-decoration: none;

  &:hover,
  &:focus-visible {
    color: var(--color-accent);
  }
}

.app-header__actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.app-header__sign-out {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  cursor: pointer;

  &:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }
}
</style>
