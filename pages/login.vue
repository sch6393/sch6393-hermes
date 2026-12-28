<script setup lang="ts">
useHead({ title: '로그인 — AI Hub' })

const { login } = useAuth()

const email = ref('')
const password = ref('')
const pending = ref(false)
const errorMessage = ref('')

async function onSubmit() {
  if (pending.value) return
  pending.value = true
  errorMessage.value = ''

  try {
    await login(email.value, password.value)
    await navigateTo('/')
  }
  catch (error: unknown) {
    const status = (error as { statusCode?: number }).statusCode
    errorMessage.value = status === 401
      ? '이메일 또는 비밀번호가 올바르지 않습니다.'
      : '로그인에 실패했습니다. Supabase 환경 설정을 확인하세요.'
  }
  finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="login-shell">
    <form class="login-card" @submit.prevent="onSubmit">
      <h1>AI Hub</h1>
      <p class="hint">Supabase 계정으로 로그인</p>

      <label>
        <span>이메일</span>
        <input v-model="email" type="email" autocomplete="email" required>
      </label>

      <label>
        <span>비밀번호</span>
        <input v-model="password" type="password" autocomplete="current-password" required>
      </label>

      <p v-if="errorMessage" class="error">{{ errorMessage }}</p>

      <button type="submit" :disabled="pending">
        {{ pending ? '로그인 중…' : '로그인' }}
      </button>
    </form>
  </main>
</template>

<style scoped>
.login-shell {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f9fafb;
  font-family: system-ui, sans-serif;
}

.login-card {
  width: 320px;
  padding: 2rem;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

h1 {
  margin: 0;
  font-size: 1.4rem;
}

.hint {
  margin: 0;
  color: #6b7280;
  font-size: 0.9rem;
}

label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.9rem;
  color: #374151;
}

input {
  padding: 0.55rem 0.7rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 0.95rem;
}

button {
  padding: 0.6rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  font-size: 0.95rem;
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
  cursor: default;
}

.error {
  margin: 0;
  color: #b91c1c;
  font-size: 0.9rem;
}
</style>
