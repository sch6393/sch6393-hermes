<script setup lang="ts">
interface AiStatus {
  configured: boolean
  provider: string | null
  model: string | null
  baseUrl: string | null
  error?: string
}

interface UsageLog {
  id: string
  model: string
  inputTokens: number
  outputTokens: number
  latencyMs: number | null
  status: string
  errorMessage: string | null
  createdAt: string
}

interface UsageSummary {
  calls: number
  inputTokens: number
  outputTokens: number
  errors: number
}

useHead({ title: '설정 — AI Hub' })

const { data: statusData, refresh: refreshStatus } = await useFetch<AiStatus>('/api/ai/status')
const { data: usageData, refresh: refreshUsage } = await useFetch<{ logs: UsageLog[]; summary: UsageSummary }>('/api/ai/usage')

const status = computed(() => statusData.value)
const logs = computed(() => usageData.value?.logs ?? [])
const summary = computed<UsageSummary>(() => usageData.value?.summary ?? { calls: 0, inputTokens: 0, outputTokens: 0, errors: 0 })

function formatTime(value: string) {
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}

function refreshAll() {
  refreshStatus()
  refreshUsage()
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <section class="card">
        <div class="section-head">
          <h2>AI Provider</h2>
          <button class="ghost" @click="refreshAll">
            새로고침
          </button>
        </div>
        <template v-if="status">
          <dl>
            <dt>상태</dt>
            <dd :class="status.configured ? 'ok' : 'bad'">
              {{ status.configured ? 'configured' : 'not configured' }}
            </dd>
            <dt>Provider</dt>
            <dd>{{ status.provider ?? '-' }}</dd>
            <dt>모델</dt>
            <dd>{{ status.model ?? '-' }}</dd>
            <dt>Endpoint</dt>
            <dd class="mono">
              {{ status.baseUrl ?? '-' }}
            </dd>
          </dl>
          <p v-if="status.error" class="bad">
            {{ status.error }}
          </p>
        </template>
        <p class="muted small">
          Hermes 중심 운영에서는 모델/Provider 설정을 Hermes가 담당한다 (`hermes config set model ...`).
          이 화면은 Hub가 사용하는 Provider 연결 상태를 보여준다.
          환경변수: AI_PROVIDER, HERMES_API_URL, HERMES_API_KEY, OPENAI_API_KEY, AI_MODEL
        </p>
      </section>

      <section class="card">
        <h2>AI 사용량</h2>
        <dl class="summary-grid">
          <div>
            <dt>호출</dt>
            <dd>{{ summary.calls }}</dd>
          </div>
          <div>
            <dt>입력 토큰</dt>
            <dd>{{ summary.inputTokens.toLocaleString() }}</dd>
          </div>
          <div>
            <dt>출력 토큰</dt>
            <dd>{{ summary.outputTokens.toLocaleString() }}</dd>
          </div>
          <div>
            <dt>오류</dt>
            <dd :class="{ bad: summary.errors > 0 }">
              {{ summary.errors }}
            </dd>
          </div>
        </dl>

        <p v-if="!logs.length" class="muted">
          아직 AI 호출 기록이 없습니다.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>시각</th>
              <th>모델</th>
              <th>입력</th>
              <th>출력</th>
              <th>지연</th>
              <th>상태</th>
              <th>오류</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="log in logs" :key="log.id">
              <td>{{ formatTime(log.createdAt) }}</td>
              <td class="mono">
                {{ log.model }}
              </td>
              <td>{{ log.inputTokens }}</td>
              <td>{{ log.outputTokens }}</td>
              <td>{{ log.latencyMs ?? '-' }}ms</td>
              <td>
                <span class="badge" :class="log.status === 'ok' ? 'status-ok' : 'status-error'">
                  {{ log.status }}
                </span>
              </td>
              <td class="small">
                {{ log.errorMessage ?? '-' }}
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </main>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  background: #f3f4f6;
  font-family: system-ui, sans-serif;
  color: #1f2937;
}

.content {
  max-width: 1100px;
  margin: 0 auto;
  padding: 1.5rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 1rem 1.25rem;
}

.card h2 {
  margin: 0 0 0.75rem;
  font-size: 1rem;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.35rem 1rem;
  margin: 0;
}

dt {
  color: #6b7280;
}

dd {
  margin: 0;
  font-weight: 600;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.summary-grid > div {
  padding: 0.6rem 0.75rem;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}

.table th,
.table td {
  text-align: left;
  padding: 0.5rem 0.4rem;
  border-bottom: 1px solid #f3f4f6;
  vertical-align: top;
}

.table th {
  color: #6b7280;
}

.badge {
  display: inline-block;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  font-size: 0.78rem;
  background: #e5e7eb;
}

.status-ok {
  background: #d1fae5;
  color: #065f46;
}

.status-error {
  background: #fee2e2;
  color: #991b1b;
}

.ghost {
  padding: 0.3rem 0.7rem;
  border: 1px solid #d1d5db;
  background: #fff;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
}

.ok {
  color: #047857;
}

.bad {
  color: #b91c1c;
}

.muted {
  color: #6b7280;
}

.small {
  font-size: 0.8rem;
}

.mono {
  font-family: ui-monospace, monospace;
  font-size: 0.82rem;
}
</style>
