<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/useAuthStore'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const email = ref('')
const password = ref('')
const error = ref<string | null>(null)
const isSubmitting = ref(false)

/** Only an in-app path is honoured: one leading slash, not "//host". */
function targetAfterSignIn(): string {
  const redirect = route.query.redirect
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect
  }
  return '/'
}

async function submit(): Promise<void> {
  isSubmitting.value = true
  error.value = null
  try {
    await auth.signIn(email.value, password.value)
    if (!auth.isSignedIn) {
      error.value = 'You were signed in, but your browser did not keep the session. Please try again.'
      return
    }
    await router.push(targetAfterSignIn())
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <main class="sign-in">
    <h1 class="sign-in__title">Sign in</h1>
    <p v-if="auth.signOutFailed" class="sign-in__notice" role="status">
      Your last sign-out may not have finished on the server. Sign in and sign out again, and if this is a shared
      computer, close the browser.
    </p>
    <form class="sign-in__form" @submit.prevent="submit">
      <div class="sign-in__field">
        <label class="sign-in__label" for="sign-in-email">Email</label>
        <input
          id="sign-in-email"
          v-model="email"
          class="sign-in__input"
          type="email"
          autocomplete="username"
          required
        />
      </div>
      <div class="sign-in__field">
        <label class="sign-in__label" for="sign-in-password">Password</label>
        <input
          id="sign-in-password"
          v-model="password"
          class="sign-in__input"
          type="password"
          autocomplete="current-password"
          required
        />
      </div>
      <p v-if="error" class="sign-in__error" role="alert">{{ error }}</p>
      <button class="sign-in__submit" type="submit" :disabled="isSubmitting">Sign in</button>
    </form>
  </main>
</template>

<style scoped>
.sign-in {
  max-width: 24rem;
  margin: var(--space-16) auto;
  padding: 0 var(--space-4);
}

.sign-in__title {
  margin: 0 0 var(--space-6);
  color: var(--color-text);
}

.sign-in__form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.sign-in__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.sign-in__label {
  font-weight: 600;
  color: var(--color-text);
}

.sign-in__input {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
}

.sign-in__notice {
  margin: 0 0 var(--space-4);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-accent-bg);
  color: var(--color-text);
}

.sign-in__error {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-danger-bg);
  color: var(--color-danger);
}

.sign-in__submit {
  padding: var(--space-2) var(--space-4);
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: var(--color-on-accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--color-accent-hover);
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}
</style>
