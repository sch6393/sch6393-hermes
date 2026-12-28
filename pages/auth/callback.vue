<script setup lang="ts">
useHead({ title: '로그인 확인 중 — AI Hub' })

const processing = ref(true)
const errorMessage = ref('')

onMounted(async () => {
  try {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    const query = new URLSearchParams(window.location.search)

    const errorDescription = hash.get('error_description') || query.get('error_description')
    if (errorDescription) {
      throw new Error(errorDescription)
    }

    const accessToken = hash.get('access_token') || ''
    const refreshToken = hash.get('refresh_token') || ''
    const expiresIn = Number(hash.get('expires_in') || 3600)

    if (!accessToken || !refreshToken) {
      throw new Error('로그인 토큰이 응답에 없습니다. 매직링크가 만료됐을 수 있습니다. 다시 요청해 주세요.')
    }

    const response = await $fetch<{ user: { id: string; email: string; name: string | null; role: string } }>(
      '/api/auth/session',
      { method: 'POST', body: { accessToken, refreshToken, expiresIn } },
    )

    const { user } = useAuth()
    user.value = response.user
    window.history.replaceState(null, '', window.location.pathname)
    await navigateTo('/')
  }
  catch (error: unknown) {
    processing.value = false
    errorMessage.value = (error as { statusMessage?: string }).statusMessage
      ?? (error instanceof Error ? error.message : '로그인 처리에 실패했습니다.')
  }
})
</script>

<template>
  <main class="shell">
    <div class="card">
      <template v-if="processing">
        <h1>로그인 확인 중…</h1>
        <p class="hint">
          잠시만 기다려 주세요.
        </p>
      </template>
      <template v-else>
        <h1 class="bad">
          로그인 실패
        </h1>
        <p class="error">
          {{ errorMessage }}
        </p>
        <NuxtLink to="/login" class="link">
          로그인 페이지로 돌아가기
        </NuxtLink>
      </template>
    </div>
  </main>
</template>

<style scoped>
.shell {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f9fafb;
  font-family: system-ui, sans-serif;
}

.card {
  width: 340px;
  padding: 2rem;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  color: #1f2937;
}

h1 {
  margin: 0;
  font-size: 1.2rem;
}

.hint {
  margin: 0;
  color: #6b7280;
  font-size: 0.9rem;
}

.bad {
  color: #b91c1c;
}

.error {
  margin: 0;
  color: #b91c1c;
  font-size: 0.9rem;
  word-break: break-word;
}

.link {
  color: #1d4ed8;
  font-size: 0.9rem;
}
</style>
