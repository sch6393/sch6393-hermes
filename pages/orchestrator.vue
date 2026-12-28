<script setup lang="ts">
interface PlanTask {
  title: string
  executor: string
  prompt: string
  priority: number
  requiredCapabilities?: string[]
}

interface Plan {
  summary: string
  tasks: PlanTask[]
}

interface RunTask {
  id: string
  title: string
  status: string
  attempt: number
  maxAttempts: number
  input: Record<string, unknown> | null
  result: unknown
  errorMessage: string | null
  workerDevice?: { id: string; name: string } | null
}

interface Run {
  id: string
  request: string
  status: string
  plan: Plan | null
  response: string | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
  tasks?: RunTask[]
}

interface RunSummary {
  id: string
  request: string
  status: string
  createdAt: string
  tasks: { id: string; title: string; status: string }[]
}

useHead({ title: '오케스트레이터 — AI Hub' })

const request = ref('')
const submitting = ref(false)
const errorMessage = ref('')
const current = ref<Run | null>(null)

const { data: runsData, refresh: refreshRuns } = await useFetch<{ runs: RunSummary[] }>('/api/orchestrator/runs')
const runs = computed(() => runsData.value?.runs ?? [])

async function loadRun(id: string) {
  const response = await $fetch<{ run: Run }>(`/api/orchestrator/runs/${id}`)
  if (current.value?.id === id) current.value = response.run
}

async function submit() {
  if (submitting.value || !request.value.trim()) return
  submitting.value = true
  errorMessage.value = ''

  try {
    const response = await $fetch<{ run: Run }>('/api/orchestrator/run', {
      method: 'POST',
      body: { request: request.value },
    })
    current.value = response.run
    request.value = ''
    await refreshRuns()
  }
  catch (error: unknown) {
    errorMessage.value = (error as { statusMessage?: string }).statusMessage ?? '요청 실패'
  }
  finally {
    submitting.value = false
  }
}

async function selectRun(run: RunSummary) {
  errorMessage.value = ''
  await loadRun(run.id)
}

function isActive(status: string) {
  return status === 'planning' || status === 'dispatched'
}

function formatTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}

let pollTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  pollTimer = setInterval(async () => {
    if (current.value && isActive(current.value.status)) {
      await loadRun(current.value.id)
      if (!isActive(current.value.status)) await refreshRuns()
    }
  }, 2000)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <section class="card">
        <h2>자연어 요청</h2>
        <form class="request-form" @submit.prevent="submit">
          <textarea
            v-model="request"
            rows="3"
            maxlength="4000"
            placeholder="예: 테스트 메시지를 보내고 결과를 알려줘"
            required
          />
          <button type="submit" :disabled="submitting">
            {{ submitting ? '계획 생성 중…' : '요청 실행' }}
          </button>
        </form>
        <p v-if="errorMessage" class="bad">
          {{ errorMessage }}
        </p>
      </section>

      <section v-if="current" class="card">
        <div class="section-head">
          <h2>실행 결과</h2>
          <span class="badge" :class="`status-${current.status}`">{{ current.status }}</span>
        </div>
        <p class="muted">
          요청: {{ current.request }}
        </p>

        <template v-if="current.plan">
          <h3>계획</h3>
          <p class="summary">
            {{ current.plan.summary }}
          </p>
          <table class="table">
            <thead>
              <tr>
                <th>작업</th>
                <th>도구</th>
                <th>상태</th>
                <th>Worker</th>
                <th>결과</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="task in current.tasks ?? []" :key="task.id">
                <td>
                  {{ task.title }}
                  <div class="mono muted small">
                    {{ task.prompt }}
                  </div>
                </td>
                <td class="mono">
                  {{ task.input?.executor }}
                </td>
                <td><span class="badge" :class="`status-${task.status}`">{{ task.status }}</span></td>
                <td>{{ task.workerDevice?.name ?? '-' }}</td>
                <td>
                  <span v-if="task.errorMessage" class="bad">{{ task.errorMessage }}</span>
                  <span v-else-if="task.result" class="mono">{{ JSON.stringify(task.result) }}</span>
                  <span v-else class="muted">-</span>
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="current.response">
          <h3>최종 보고</h3>
          <pre class="response">{{ current.response }}</pre>
        </template>

        <p v-if="current.errorMessage" class="bad">
          {{ current.errorMessage }}
        </p>
      </section>

      <section class="card">
        <h2>최근 실행</h2>
        <p v-if="!runs.length" class="muted">
          오케스트레이터 실행 이력이 없습니다.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>요청</th>
              <th>상태</th>
              <th>작업</th>
              <th>시각</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="run in runs" :key="run.id" class="clickable" :class="{ selected: current?.id === run.id }" @click="selectRun(run)">
              <td>{{ run.request }}</td>
              <td><span class="badge" :class="`status-${run.status}`">{{ run.status }}</span></td>
              <td>{{ run.tasks.length }}</td>
              <td>{{ formatTime(run.createdAt) }}</td>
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

.card h3 {
  margin: 1rem 0 0.4rem;
  font-size: 0.9rem;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.request-form {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
}

textarea {
  flex: 1;
  padding: 0.55rem 0.7rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font: inherit;
  font-size: 0.92rem;
  resize: vertical;
}

.request-form button {
  padding: 0.55rem 1.1rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  cursor: pointer;
  white-space: nowrap;
}

.request-form button:disabled {
  opacity: 0.6;
  cursor: default;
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

.clickable {
  cursor: pointer;
}

.clickable:hover {
  background: #f9fafb;
}

.selected {
  background: #eff6ff;
}

.summary {
  margin: 0 0 0.5rem;
}

.response {
  margin: 0;
  padding: 0.75rem;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  white-space: pre-wrap;
  font-size: 0.88rem;
}

.badge {
  display: inline-block;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  font-size: 0.78rem;
  background: #e5e7eb;
}

.status-completed,
.status-succeeded {
  background: #d1fae5;
  color: #065f46;
}

.status-failed {
  background: #fee2e2;
  color: #991b1b;
}

.status-running,
.status-leased,
.status-dispatched,
.status-planning {
  background: #dbeafe;
  color: #1e40af;
}

.status-cancelled {
  background: #e5e7eb;
  color: #374151;
}

.muted {
  color: #6b7280;
}

.small {
  font-size: 0.78rem;
}

.mono {
  font-family: ui-monospace, monospace;
  font-size: 0.82rem;
}

.bad {
  color: #b91c1c;
}
</style>
