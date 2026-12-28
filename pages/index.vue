<script setup lang="ts">
interface Health {
  status: string
  service: string
  database: string
  timestamp: string
}

interface Worker {
  id: string
  name: string
  hostname: string | null
  os: string | null
  capabilities: string[]
  hermesVersion: string | null
  online: boolean
  lastHeartbeatAt: string | null
}

interface TaskEvent {
  id: string | number
  type: string
  message: string | null
  createdAt: string
}

interface Task {
  id: string
  title: string
  status: string
  attempt: number
  maxAttempts: number
  input: Record<string, unknown> | null
  result: unknown
  errorMessage: string | null
  requiredCapabilities: string[]
  priority: number
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  workerDevice?: { id: string; name: string } | null
}

interface TaskDetail extends Task {
  events: TaskEvent[]
}

useHead({ title: 'AI Hub' })

const { data: health, refresh: refreshHealth } = await useFetch<Health>('/api/health')
const { data: workersData, refresh: refreshWorkers } = await useFetch<{ workers: Worker[] }>('/api/workers')
const { data: tasksData, refresh: refreshTasks } = await useFetch<{ tasks: Task[] }>('/api/tasks')

const workers = computed(() => workersData.value?.workers ?? [])
const tasks = computed(() => tasksData.value?.tasks ?? [])

const title = ref('')
const executor = ref<'echo' | 'hermes'>('echo')
const prompt = ref('')
const creating = ref(false)
const formError = ref('')

const selectedId = ref<string | null>(null)
const detail = ref<TaskDetail | null>(null)
const actionError = ref('')

async function refreshAll() {
  await Promise.all([refreshHealth(), refreshWorkers(), refreshTasks()])
}

async function createTask() {
  if (creating.value) return
  creating.value = true
  formError.value = ''
  try {
    await $fetch('/api/tasks', {
      method: 'POST',
      body: {
        title: title.value,
        input: { executor: executor.value, prompt: prompt.value },
        requiredCapabilities: [executor.value],
      },
    })
    title.value = ''
    prompt.value = ''
    await refreshTasks()
  }
  catch (error: unknown) {
    formError.value = `작업 생성 실패: ${(error as { statusMessage?: string }).statusMessage ?? 'unknown'}`
  }
  finally {
    creating.value = false
  }
}

async function loadDetail(taskId: string) {
  const response = await $fetch<{ task: TaskDetail }>(`/api/tasks/${taskId}`)
  if (selectedId.value === taskId) detail.value = response.task
}

async function toggleDetail(task: Task) {
  if (selectedId.value === task.id) {
    selectedId.value = null
    detail.value = null
    return
  }
  selectedId.value = task.id
  detail.value = null
  await loadDetail(task.id)
}

async function cancelTask(task: Task) {
  actionError.value = ''
  try {
    await $fetch(`/api/tasks/${task.id}/cancel`, { method: 'POST' })
    await refreshTasks()
    if (selectedId.value === task.id) await loadDetail(task.id)
  }
  catch (error: unknown) {
    actionError.value = (error as { statusMessage?: string }).statusMessage ?? 'cancel failed'
  }
}

async function retryTask(task: Task) {
  actionError.value = ''
  try {
    await $fetch(`/api/tasks/${task.id}/retry`, { method: 'POST' })
    await refreshTasks()
    if (selectedId.value === task.id) await loadDetail(task.id)
  }
  catch (error: unknown) {
    actionError.value = (error as { statusMessage?: string }).statusMessage ?? 'retry failed'
  }
}

function isActive(status: string) {
  return ['pending', 'retry', 'leased', 'running'].includes(status)
}

function formatTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}

let pollTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  pollTimer = setInterval(() => {
    refreshAll()
    if (selectedId.value) loadDetail(selectedId.value)
  }, 5000)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <section class="cards">
        <div class="card">
          <h2>시스템</h2>
          <dl v-if="health">
            <dt>App</dt>
            <dd>{{ health.status }}</dd>
            <dt>Database</dt>
            <dd :class="health.database === 'connected' ? 'ok' : 'bad'">
              {{ health.database }}
            </dd>
          </dl>
        </div>

        <div class="card">
          <h2>오버뷰</h2>
          <dl>
            <dt>작업</dt>
            <dd>{{ tasks.length }}</dd>
            <dt>온라인 Worker</dt>
            <dd>{{ workers.filter((w: Worker) => w.online).length }} / {{ workers.length }}</dd>
          </dl>
        </div>
      </section>

      <section class="card">
        <h2>Worker 장치</h2>
        <p v-if="!workers.length" class="muted">
          등록된 Worker가 없습니다. worker-client로 PC를 등록하세요.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>이름</th>
              <th>상태</th>
              <th>Capabilities</th>
              <th>마지막 Heartbeat</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="worker in workers" :key="worker.id">
              <td>
                {{ worker.name }}
                <span class="muted small">{{ worker.hostname }}</span>
              </td>
              <td>
                <span :class="worker.online ? 'badge ok' : 'badge bad'">
                  {{ worker.online ? 'online' : 'offline' }}
                </span>
              </td>
              <td class="mono">
                {{ worker.capabilities.join(', ') || '-' }}
              </td>
              <td>{{ formatTime(worker.lastHeartbeatAt) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>작업 생성</h2>
        <form class="task-form" @submit.prevent="createTask">
          <input v-model="title" placeholder="작업 제목" required maxlength="200">
          <select v-model="executor">
            <option value="echo">echo (연결 테스트)</option>
            <option value="hermes">hermes (PC의 Hermes 실행)</option>
          </select>
          <input v-model="prompt" :placeholder="executor === 'hermes' ? 'Hermes에게 전달할 프롬프트' : '메시지 (선택)'">
          <button type="submit" :disabled="creating">
            {{ creating ? '생성 중…' : '작업 생성' }}
          </button>
        </form>
        <p v-if="formError" class="bad">
          {{ formError }}
        </p>
      </section>

      <section class="card">
        <div class="section-head">
          <h2>작업</h2>
          <button class="ghost" @click="refreshAll">
            새로고침
          </button>
        </div>
        <p v-if="actionError" class="bad">
          {{ actionError }}
        </p>
        <p v-if="!tasks.length" class="muted">
          아직 작업이 없습니다.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>제목</th>
              <th>상태</th>
              <th>Worker</th>
              <th>시도</th>
              <th>생성</th>
              <th>동작</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="task in tasks" :key="task.id">
              <tr>
                <td>
                  <button class="link" @click="toggleDetail(task)">
                    {{ task.title }}
                  </button>
                  <div class="mono muted small">
                    {{ task.input?.executor ?? '?' }} · req: {{ task.requiredCapabilities.join(', ') || '-' }}
                  </div>
                </td>
                <td><span class="badge" :class="`status-${task.status}`">{{ task.status }}</span></td>
                <td>{{ task.workerDevice?.name ?? '-' }}</td>
                <td>{{ task.attempt }} / {{ task.maxAttempts }}</td>
                <td>{{ formatTime(task.createdAt) }}</td>
                <td class="actions">
                  <button v-if="isActive(task.status)" class="ghost" @click="cancelTask(task)">
                    취소
                  </button>
                  <button v-if="task.status === 'failed' || task.status === 'cancelled'" class="ghost" @click="retryTask(task)">
                    재시도
                  </button>
                </td>
              </tr>
              <tr v-if="selectedId === task.id">
                <td colspan="6" class="detail">
                  <div v-if="!detail" class="muted">
                    불러오는 중…
                  </div>
                  <template v-else>
                    <div class="detail-grid">
                      <div>
                        <h4>Input</h4>
                        <pre>{{ JSON.stringify(detail.input, null, 2) }}</pre>
                      </div>
                      <div>
                        <h4>Result</h4>
                        <pre>{{ detail.result === null ? '-' : JSON.stringify(detail.result, null, 2) }}</pre>
                      </div>
                      <div v-if="detail.errorMessage">
                        <h4>Error</h4>
                        <pre class="bad">{{ detail.errorMessage }}</pre>
                      </div>
                    </div>
                    <h4>Events</h4>
                    <ul class="events">
                      <li v-for="evt in detail.events" :key="evt.id">
                        <span class="mono">{{ formatTime(evt.createdAt) }}</span>
                        <span class="badge">{{ evt.type }}</span>
                        <span>{{ evt.message }}</span>
                      </li>
                    </ul>
                  </template>
                </td>
              </tr>
            </template>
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

.muted {
  color: #6b7280;
}

.small {
  font-size: 0.8rem;
  margin-left: 0.35rem;
}

.content {
  max-width: 1100px;
  margin: 0 auto;
  padding: 1.5rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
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

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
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
  font-weight: 600;
}

.badge {
  display: inline-block;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  font-size: 0.78rem;
  background: #e5e7eb;
}

.badge.ok,
.status-succeeded {
  background: #d1fae5;
  color: #065f46;
}

.badge.bad,
.status-failed {
  background: #fee2e2;
  color: #991b1b;
}

.status-running,
.status-leased {
  background: #dbeafe;
  color: #1e40af;
}

.status-retry {
  background: #fef3c7;
  color: #92400e;
}

.status-cancelled {
  background: #e5e7eb;
  color: #374151;
}

.ok {
  color: #047857;
}

.bad {
  color: #b91c1c;
}

.mono {
  font-family: ui-monospace, monospace;
  font-size: 0.82rem;
}

.task-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.task-form input,
.task-form select {
  padding: 0.45rem 0.6rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 0.9rem;
}

.task-form input:first-child {
  flex: 1 1 200px;
}

.task-form input:nth-child(3) {
  flex: 2 1 280px;
}

button {
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.88rem;
}

.task-form button[type='submit'] {
  padding: 0.45rem 1rem;
  border: none;
  background: #111827;
  color: #fff;
}

.ghost {
  padding: 0.3rem 0.7rem;
  border: 1px solid #d1d5db;
  background: #fff;
}

.link {
  border: none;
  background: none;
  padding: 0;
  color: #1d4ed8;
  text-decoration: underline;
  text-align: left;
}

.actions {
  display: flex;
  gap: 0.35rem;
}

.detail {
  background: #f9fafb;
  padding: 0.75rem;
}

.detail h4 {
  margin: 0.5rem 0 0.25rem;
  font-size: 0.85rem;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
}

pre {
  margin: 0;
  padding: 0.5rem;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 0.8rem;
  white-space: pre-wrap;
  word-break: break-word;
}

.events {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.85rem;
}

.events li {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
</style>
