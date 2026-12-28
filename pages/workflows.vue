<script setup lang="ts">
interface WorkflowStep {
  name: string
  executor: string
  prompt: string
  priority?: number
}

interface ExecutionTask {
  id: string
  title: string
  status: string
}

interface Execution {
  id: string
  status: string
  createdAt: string
  finishedAt: string | null
  errorMessage: string | null
  tasks: ExecutionTask[]
}

interface WorkflowItem {
  id: string
  name: string
  description: string | null
  definition: { steps: WorkflowStep[] }
  enabled: boolean
  createdAt: string
  executions: Execution[]
}

interface ScheduleItem {
  id: string
  name: string
  cronExpression: string
  timezone: string
  enabled: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  workflow: { id: string; name: string } | null
}

useHead({ title: '워크플로우 — AI Hub' })

const { data: workflowsData, refresh: refreshWorkflows } = await useFetch<{ workflows: WorkflowItem[] }>('/api/workflows')
const { data: schedulesData, refresh: refreshSchedules } = await useFetch<{ schedules: ScheduleItem[] }>('/api/schedules')

const workflows = computed(() => workflowsData.value?.workflows ?? [])
const schedules = computed(() => schedulesData.value?.schedules ?? [])

const wfName = ref('')
const wfDefinition = ref(JSON.stringify({
  steps: [
    { name: '1. 테스트 메시지', executor: 'echo', prompt: 'hello' },
    { name: '2. Hermes 실행', executor: 'hermes', prompt: '방금 받은 테스트 메시지를 요약해줘' },
  ],
}, null, 2))
const wfError = ref('')
const creatingWorkflow = ref(false)

const scName = ref('')
const scCron = ref('0 9 * * *')
const scWorkflowId = ref('')
const scError = ref('')
const creatingSchedule = ref(false)

const actionError = ref('')

async function createWorkflow() {
  if (creatingWorkflow.value) return
  creatingWorkflow.value = true
  wfError.value = ''
  try {
    let definition: unknown
    try {
      definition = JSON.parse(wfDefinition.value)
    }
    catch {
      throw { statusMessage: '정의가 올바른 JSON이 아닙니다' }
    }
    await $fetch('/api/workflows', {
      method: 'POST',
      body: { name: wfName.value, definition },
    })
    wfName.value = ''
    await refreshWorkflows()
  }
  catch (error: unknown) {
    wfError.value = (error as { statusMessage?: string }).statusMessage ?? '워크플로우 생성 실패'
  }
  finally {
    creatingWorkflow.value = false
  }
}

async function runWorkflow(workflow: WorkflowItem) {
  actionError.value = ''
  try {
    await $fetch(`/api/workflows/${workflow.id}/run`, { method: 'POST' })
    await refreshWorkflows()
  }
  catch (error: unknown) {
    actionError.value = (error as { statusMessage?: string }).statusMessage ?? '실행 실패'
  }
}

async function createSchedule() {
  if (creatingSchedule.value) return
  creatingSchedule.value = true
  scError.value = ''
  try {
    await $fetch('/api/schedules', {
      method: 'POST',
      body: {
        name: scName.value,
        cronExpression: scCron.value,
        timezone: 'Asia/Seoul',
        workflowId: scWorkflowId.value || undefined,
      },
    })
    scName.value = ''
    await refreshSchedules()
  }
  catch (error: unknown) {
    scError.value = (error as { statusMessage?: string }).statusMessage ?? '스케줄 생성 실패'
  }
  finally {
    creatingSchedule.value = false
  }
}

async function toggleSchedule(schedule: ScheduleItem) {
  actionError.value = ''
  try {
    await $fetch(`/api/schedules/${schedule.id}/toggle`, { method: 'POST', body: { enabled: !schedule.enabled } })
    await refreshSchedules()
  }
  catch (error: unknown) {
    actionError.value = (error as { statusMessage?: string }).statusMessage ?? '스케줄 변경 실패'
  }
}

async function deleteSchedule(schedule: ScheduleItem) {
  actionError.value = ''
  try {
    await $fetch(`/api/schedules/${schedule.id}`, { method: 'DELETE' })
    await refreshSchedules()
  }
  catch (error: unknown) {
    actionError.value = (error as { statusMessage?: string }).statusMessage ?? '스케줄 삭제 실패'
  }
}

function formatTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}

let pollTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  pollTimer = setInterval(() => {
    refreshWorkflows()
    refreshSchedules()
  }, 4000)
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
        <h2>워크플로우 생성</h2>
        <form class="form-grid" @submit.prevent="createWorkflow">
          <input v-model="wfName" placeholder="워크플로우 이름" required maxlength="100">
          <textarea v-model="wfDefinition" rows="10" spellcheck="false" />
          <button type="submit" :disabled="creatingWorkflow">
            {{ creatingWorkflow ? '생성 중…' : '워크플로우 생성' }}
          </button>
        </form>
        <p class="muted small">
          steps는 순서대로 실행됩니다. executor는 echo, hermes 중 하나.
        </p>
        <p v-if="wfError" class="bad">
          {{ wfError }}
        </p>
      </section>

      <section class="card">
        <div class="section-head">
          <h2>워크플로우</h2>
          <button class="ghost" @click="refreshWorkflows()">
            새로고침
          </button>
        </div>
        <p v-if="actionError" class="bad">
          {{ actionError }}
        </p>
        <p v-if="!workflows.length" class="muted">
          워크플로우가 없습니다.
        </p>
        <div v-for="workflow in workflows" :key="workflow.id" class="workflow">
          <div class="workflow-head">
            <div>
              <strong>{{ workflow.name }}</strong>
              <span class="muted small"> · {{ workflow.definition.steps.length }}단계</span>
            </div>
            <button class="ghost" @click="runWorkflow(workflow)">
              실행
            </button>
          </div>
          <div class="steps mono">
            <span v-for="(step, index) in workflow.definition.steps" :key="index">
              {{ index + 1 }}. {{ step.name }} [{{ step.executor }}]{{ index < workflow.definition.steps.length - 1 ? ' → ' : '' }}
            </span>
          </div>
          <div v-if="workflow.executions.length" class="executions">
            <div v-for="execution in workflow.executions" :key="execution.id" class="execution">
              <span class="badge" :class="`status-${execution.status}`">{{ execution.status }}</span>
              <span class="muted small">{{ formatTime(execution.createdAt) }}</span>
              <span class="small">
                작업:
                <template v-for="(task, index) in execution.tasks" :key="task.id">
                  {{ task.title }} <span class="badge" :class="`status-${task.status}`">{{ task.status }}</span>{{ index < execution.tasks.length - 1 ? ' / ' : '' }}
                </template>
              </span>
              <span v-if="execution.errorMessage" class="bad small">{{ execution.errorMessage }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="card">
        <h2>예약 스케줄</h2>
        <form class="schedule-form" @submit.prevent="createSchedule">
          <input v-model="scName" placeholder="스케줄 이름" required maxlength="100">
          <input v-model="scCron" placeholder="cron (예: 0 9 * * *)" required>
          <select v-model="scWorkflowId" required>
            <option value="" disabled>
              워크플로우 선택
            </option>
            <option v-for="workflow in workflows" :key="workflow.id" :value="workflow.id">
              {{ workflow.name }}
            </option>
          </select>
          <button type="submit" :disabled="creatingSchedule">
            {{ creatingSchedule ? '생성 중…' : '스케줄 생성' }}
          </button>
        </form>
        <p class="muted small">
          시간대는 Asia/Seoul 기준. cron 예: 매일 09:00 → 0 9 * * *
        </p>
        <p v-if="scError" class="bad">
          {{ scError }}
        </p>
        <p v-if="!schedules.length" class="muted">
          등록된 스케줄이 없습니다.
        </p>
        <table v-else class="table">
          <thead>
            <tr>
              <th>이름</th>
              <th>cron</th>
              <th>워크플로우</th>
              <th>다음 실행</th>
              <th>마지막 실행</th>
              <th>상태</th>
              <th>동작</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="schedule in schedules" :key="schedule.id">
              <td>{{ schedule.name }}</td>
              <td class="mono">{{ schedule.cronExpression }}</td>
              <td>{{ schedule.workflow?.name ?? '-' }}</td>
              <td>{{ formatTime(schedule.nextRunAt) }}</td>
              <td>{{ formatTime(schedule.lastRunAt) }}</td>
              <td>
                <span class="badge" :class="schedule.enabled ? 'status-succeeded' : 'status-cancelled'">
                  {{ schedule.enabled ? 'enabled' : 'disabled' }}
                </span>
              </td>
              <td class="actions">
                <button class="ghost" @click="toggleSchedule(schedule)">
                  {{ schedule.enabled ? '비활성화' : '활성화' }}
                </button>
                <button class="ghost" @click="deleteSchedule(schedule)">
                  삭제
                </button>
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

.form-grid {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

input,
select,
textarea {
  padding: 0.5rem 0.65rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font: inherit;
  font-size: 0.9rem;
}

textarea {
  font-family: ui-monospace, monospace;
  font-size: 0.82rem;
}

form button[type='submit'] {
  padding: 0.55rem 1.1rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  cursor: pointer;
}

form button[type='submit']:disabled {
  opacity: 0.6;
}

.workflow {
  padding: 0.6rem 0;
  border-bottom: 1px solid #f3f4f6;
}

.workflow-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.steps {
  margin: 0.3rem 0;
  color: #4b5563;
}

.executions {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.3rem;
}

.execution {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}

.schedule-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.schedule-form input:first-child {
  flex: 1 1 180px;
}

.schedule-form input:nth-child(2) {
  flex: 1 1 140px;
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

.status-succeeded {
  background: #d1fae5;
  color: #065f46;
}

.status-failed {
  background: #fee2e2;
  color: #991b1b;
}

.status-running,
.status-pending {
  background: #dbeafe;
  color: #1e40af;
}

.status-cancelled {
  background: #e5e7eb;
  color: #374151;
}

.ghost {
  padding: 0.3rem 0.7rem;
  border: 1px solid #d1d5db;
  background: #fff;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.85rem;
}

.actions {
  display: flex;
  gap: 0.35rem;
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
