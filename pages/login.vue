<script setup lang="ts">
useHead({ title: '로그인 — AI Hub' })

const email = ref('')
const pending = ref(false)
const sent = ref(false)
const errorMessage = ref('')

async function onSubmit() {
  if (pending.value) return
  pending.value = true
  errorMessage.value = ''

  try {
    await $fetch('/api/auth/magic-link', {
      method: 'POST',
      body: { email: email.value },
    })
    sent.value = true
  }
  catch (error: unknown) {
    const status = (error as { statusCode?: number }).statusCode
    const message = (error as { statusMessage?: string }).statusMessage
    if (status === 429) errorMessage.value = message ?? '요청이 너무 많습니다. 잠시 후 다시 시도하세요.'
    else if (status === 400) errorMessage.value = message ?? '유효한 이메일 주소를 입력하세요.'
    else errorMessage.value = '매직링크 발송에 실패했습니다. 잠시 후 다시 시도하세요.'
  }
  finally {
    pending.value = false
  }
}

function reset() {
  sent.value = false
  errorMessage.value = ''
}
</script>

<template>
  <main class="login-shell">
    <div class="login-card">
      <h1>AI Hub</h1>
      <p class="hint">
        이메일 주소로 로그인 링크를 보내드립니다. (비밀번호 불필요)
      </p>

      <template v-if="sent">
        <p class="sent">
          <strong>{{ email }}</strong> 로 매직링크를 보냈습니다.<br>
          메일함에서 링크를 클릭하면 로그인됩니다.
        </p>
        <button type="button" class="ghost" @click="reset">
          다른 이메일로 다시 시도
        </button>
      </template>

      <form v-else class="form" @submit.prevent="onSubmit">
        <label>
          <span>이메일</span>
          <input v-model="email" type="email" autocomplete="email" required placeholder="you@example.com">
        </label>

        <p v-if="errorMessage" class="error">
          {{ errorMessage }}
        </p>

        <button type="submit" :disabled="pending">
          {{ pending ? '전송 중…' : '매직링크 보내기' }}
        </button>
      </form>
    </div>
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
  width: 340px;
  padding: 2rem;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  color: #1f2937;
}

h1 {
  margin: 0;
  font-size: 1.4rem;
}

.hint {
  margin: 0;
  color: #6b7280;
  font-size: 0.9rem;
  line-height: 1.5;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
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

.ghost {
  background: #fff;
  border: 1px solid #d1d5db;
  color: #1f2937;
}

.sent {
  margin: 0;
  padding: 0.75rem;
  border-radius: 6px;
  background: #ecfdf5;
  color: #065f46;
  font-size: 0.9rem;
  line-height: 1.5;
}

.error {
  margin: 0;
  color: #b91c1c;
  font-size: 0.9rem;
}
</style>
