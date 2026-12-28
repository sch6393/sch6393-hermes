<script setup lang="ts">
interface SessionSummary {
  id: string
  title: string
  updatedAt: string
  messageCount: number
}

interface ChatMessage {
  id: string
  role: string
  content: string
  providerName: string | null
  model: string | null
  outputTokens: number | null
  createdAt: string
}

interface ChatSession {
  id: string
  title: string
  messages: ChatMessage[]
}

interface ProviderDto {
  id: string
  name: string
  models: { id: string; model: string; isDefault: boolean }[]
}

useHead({ title: '채팅 — AI Hub' })

const { data: sessionsData, refresh: refreshSessions } = await useFetch<{ sessions: SessionSummary[] }>('/api/chat/sessions')
const { data: providersData } = await useFetch<{ providers: ProviderDto[] }>('/api/ai/providers')

const sessions = computed(() => sessionsData.value?.sessions ?? [])
const modelOptions = computed(() =>
  (providersData.value?.providers ?? []).flatMap(provider =>
    provider.models.map(model => ({
      value: `${provider.id}::${model.model}`,
      label: `${provider.name} · ${model.model}${model.isDefault ? ' (기본)' : ''}`,
    })),
  ),
)

const selectedId = ref<string | null>(null)
const session = ref<ChatSession | null>(null)
const selectedModel = ref('')
const input = ref('')
const sending = ref(false)
const errorMessage = ref('')
const listEl = ref<HTMLElement | null>(null)

function scrollToBottom() {
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
  })
}

async function selectSession(id: string) {
  errorMessage.value = ''
  selectedId.value = id
  const response = await $fetch<{ session: ChatSession }>(`/api/chat/sessions/${id}`)
  if (selectedId.value === id) session.value = response.session
  scrollToBottom()
}

async function newSession() {
  const response = await $fetch<{ session: SessionSummary }>('/api/chat/sessions', { method: 'POST', body: {} })
  await refreshSessions()
  await selectSession(response.session.id)
}

async function deleteSession(item: SessionSummary) {
  errorMessage.value = ''
  try {
    await $fetch(`/api/chat/sessions/${item.id}`, { method: 'DELETE' })
    if (selectedId.value === item.id) {
      selectedId.value = null
      session.value = null
    }
    await refreshSessions()
  }
  catch (error: unknown) {
    errorMessage.value = (error as { statusMessage?: string }).statusMessage ?? '세션 삭제 실패'
  }
}

async function send() {
  if (sending.value) return
  const text = input.value.trim()
  if (!text) return

  sending.value = true
  errorMessage.value = ''

  try {
    let id = selectedId.value
    if (!id) {
      const created = await $fetch<{ session: SessionSummary }>('/api/chat/sessions', { method: 'POST', body: {} })
      id = created.session.id
      selectedId.value = id
      session.value = { id, title: created.session.title, messages: [] }
    }

    input.value = ''
    if (session.value?.id === id) {
      session.value.messages.push({
        id: `tmp-${Date.now()}`,
        role: 'user',
        content: text,
        providerName: null,
        model: null,
        outputTokens: null,
        createdAt: new Date().toISOString(),
      })
    }
    scrollToBottom()

    let providerId: string | undefined
    let model: string | undefined
    if (selectedModel.value) {
      const [pid, ...rest] = selectedModel.value.split('::')
      providerId = pid
      model = rest.join('::')
    }

    await $fetch(`/api/chat/sessions/${id}/messages`, {
      method: 'POST',
      body: { content: text, providerId, model },
    })
    await selectSession(id)
    await refreshSessions()
  }
  catch (error: unknown) {
    errorMessage.value = (error as { statusMessage?: string }).statusMessage ?? '메시지 전송 실패'
    if (selectedId.value) await selectSession(selectedId.value).catch(() => {})
  }
  finally {
    sending.value = false
  }
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="chat-layout">
      <aside class="sidebar card">
        <button class="new-btn" @click="newSession">
          + 새 대화
        </button>
        <p v-if="!sessions.length" class="muted">
          세션이 없습니다.
        </p>
        <ul v-else class="session-list">
          <li
            v-for="item in sessions"
            :key="item.id"
            class="session-item"
            :class="{ active: item.id === selectedId }"
            @click="selectSession(item.id)"
          >
            <div class="session-title">
              {{ item.title }}
            </div>
            <div class="meta">
              {{ formatTime(item.updatedAt) }} · {{ item.messageCount }}개
            </div>
            <button class="del" title="세션 삭제" @click.stop="deleteSession(item)">
              ✕
            </button>
          </li>
        </ul>
      </aside>

      <section class="conversation card">
        <div v-if="!session" class="empty muted">
          오른쪽 아래에 메시지를 입력하면 새 대화가 시작됩니다.
        </div>
        <template v-else>
          <div ref="listEl" class="messages">
            <div v-for="message in session.messages" :key="message.id" class="bubble-row" :class="message.role">
              <div class="bubble">
                <div class="content">
                  {{ message.content }}
                </div>
                <div v-if="message.role === 'assistant' && message.model" class="meta">
                  {{ message.providerName }} · {{ message.model }}<span v-if="message.outputTokens"> · {{ message.outputTokens }} tok</span>
                </div>
              </div>
            </div>
          </div>

          <p v-if="errorMessage" class="bad">
            {{ errorMessage }}
          </p>

          <form class="composer" @submit.prevent="send">
            <select v-model="selectedModel" class="model-select">
              <option value="">
                기본 모델
              </option>
              <option v-for="option in modelOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <textarea
              v-model="input"
              rows="2"
              placeholder="메시지를 입력하세요 (Enter 전송, Shift+Enter 줄바꿈)"
              @keydown.enter.exact.prevent="send"
            />
            <button type="submit" :disabled="sending || !input.trim()">
              {{ sending ? '전송 중…' : '전송' }}
            </button>
          </form>
        </template>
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

.chat-layout {
  max-width: 1200px;
  margin: 0 auto;
  padding: 1rem;
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 1rem;
  height: calc(100vh - 64px);
}

.card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 0.9rem;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.sidebar {
  overflow-y: auto;
}

.new-btn {
  padding: 0.5rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  cursor: pointer;
  font-size: 0.9rem;
  margin-bottom: 0.6rem;
}

.session-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.session-item {
  position: relative;
  padding: 0.45rem 1.6rem 0.45rem 0.55rem;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid transparent;
}

.session-item:hover {
  background: #f9fafb;
}

.session-item.active {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.session-title {
  font-size: 0.88rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.del {
  position: absolute;
  right: 0.3rem;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: none;
  color: #9ca3af;
  cursor: pointer;
  font-size: 0.8rem;
}

.del:hover {
  color: #b91c1c;
}

.conversation {
  gap: 0.6rem;
}

.empty {
  margin: auto;
  font-size: 0.9rem;
}

.messages {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.2rem;
}

.bubble-row {
  display: flex;
}

.bubble-row.user {
  justify-content: flex-end;
}

.bubble {
  max-width: 78%;
  padding: 0.5rem 0.75rem;
  border-radius: 10px;
  background: #f3f4f6;
  font-size: 0.9rem;
  line-height: 1.5;
}

.bubble-row.user .bubble {
  background: #111827;
  color: #fff;
}

.content {
  white-space: pre-wrap;
  word-break: break-word;
}

.meta {
  margin-top: 0.25rem;
  font-size: 0.72rem;
  color: #6b7280;
}

.bubble-row.user .meta {
  color: #d1d5db;
}

.composer {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
  border-top: 1px solid #f3f4f6;
  padding-top: 0.6rem;
}

.model-select {
  max-width: 220px;
  padding: 0.45rem 0.4rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 0.82rem;
}

textarea {
  flex: 1;
  padding: 0.5rem 0.65rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font: inherit;
  font-size: 0.92rem;
  resize: vertical;
}

.composer button {
  padding: 0.55rem 1.1rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  cursor: pointer;
}

.composer button:disabled {
  opacity: 0.55;
  cursor: default;
}

.muted {
  color: #6b7280;
}

.bad {
  margin: 0;
  color: #b91c1c;
  font-size: 0.88rem;
}
</style>
