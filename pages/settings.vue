<script setup lang="ts">
interface Preset {
  key: string
  label: string
  kind: string
  baseUrl: string
  models: string[]
}

interface ProviderModel {
  id: string
  model: string
  isDefault: boolean
  enabled: boolean
}

interface ProviderDto {
  id: string
  name: string
  kind: string
  baseUrl: string | null
  enabled: boolean
  hasKey: boolean
  keyHint: string | null
  models: ProviderModel[]
}

interface Layer {
  id: string
  name: string
  content: string
  enabled: boolean
  updatedAt: string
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

interface HermesStatus {
  configured: boolean
  routing: boolean
  apiBaseUrl: string | null
  dashboardUrl: string | null
  profile: { name: string; syncedAt: string | null; syncError: string | null } | null
  providers: Array<{ name: string; hermesProvider: string | null }>
}

const { data: providersData, refresh: refreshProviders } = await useFetch<{ presets: Preset[]; providers: ProviderDto[] }>('/api/ai/providers')
const { data: layersData, refresh: refreshLayers } = await useFetch<{ layers: Layer[] }>('/api/layers')
const { data: usageData, refresh: refreshUsage } = await useFetch<{ logs: UsageLog[]; summary: UsageSummary }>('/api/ai/usage')
const { data: hermesData, refresh: refreshHermes } = await useFetch<HermesStatus>('/api/hermes/status')

const presets = computed<Preset[]>(() => providersData.value?.presets ?? [])
const providers = computed<ProviderDto[]>(() => providersData.value?.providers ?? [])
const layers = computed<Layer[]>(() => layersData.value?.layers ?? [])
const logs = computed<UsageLog[]>(() => usageData.value?.logs ?? [])
const summary = computed<UsageSummary>(() => usageData.value?.summary ?? { calls: 0, inputTokens: 0, outputTokens: 0, errors: 0 })

// --- AI Provider ---
const providerTemplate = ref('openai')
const providerError = ref('')
const savingProvider = ref(false)
const providerForm = reactive({
  id: '',
  name: '',
  kind: 'openai-compatible',
  baseUrl: '',
  apiKey: '',
  model: '',
  makeDefault: true,
})

function findByKey(key: string): Preset | undefined {
  return presets.value.find((item: Preset) => item.key === key)
}

function applyPreset() {
  const preset = findByKey(providerTemplate.value)
  if (!preset) return
  providerForm.id = ''
  providerForm.name = preset.key === 'custom' ? '' : preset.key
  providerForm.kind = preset.kind
  providerForm.baseUrl = preset.baseUrl
  providerForm.model = preset.models[0] ?? ''
  providerForm.apiKey = ''
  providerForm.makeDefault = true
}

function editingProviderHasKey(): boolean {
  const target = providers.value.find((item: ProviderDto) => item.id === providerForm.id)
  return target?.hasKey ?? false
}

function allModelSuggestions(): string[] {
  const list: string[] = []
  for (const preset of presets.value) {
    for (const model of preset.models) {
      if (!list.includes(model)) list.push(model)
    }
  }
  return list
}

function editProvider(provider: ProviderDto) {
  providerForm.id = provider.id
  providerForm.name = provider.name
  providerForm.kind = provider.kind
  providerForm.baseUrl = provider.baseUrl ?? ''
  providerForm.apiKey = ''
  providerForm.model = ''
  providerForm.makeDefault = false
  providerError.value = ''
}

function resetProviderForm() {
  providerForm.id = ''
  providerForm.apiKey = ''
  applyPreset()
}

async function saveProvider() {
  if (savingProvider.value) return
  savingProvider.value = true
  providerError.value = ''
  try {
    await $fetch('/api/ai/providers', {
      method: 'POST',
      body: {
        id: providerForm.id || undefined,
        name: providerForm.name,
        kind: providerForm.kind,
        baseUrl: providerForm.baseUrl,
        apiKey: providerForm.apiKey || undefined,
        model: providerForm.model || undefined,
        makeDefault: providerForm.makeDefault,
      },
    })
    resetProviderForm()
    await refreshProviders()
  }
  catch (error: unknown) {
    providerError.value = (error as { statusMessage?: string }).statusMessage ?? '저장 실패'
  }
  finally {
    savingProvider.value = false
  }
}

async function setDefaultModel(provider: ProviderDto, model: string) {
  providerError.value = ''
  try {
    await $fetch(`/api/ai/providers/${provider.id}/default`, { method: 'POST', body: { model } })
    await refreshProviders()
  }
  catch (error: unknown) {
    providerError.value = (error as { statusMessage?: string }).statusMessage ?? '기본 모델 설정 실패'
  }
}

async function deleteProvider(provider: ProviderDto) {
  providerError.value = ''
  try {
    await $fetch(`/api/ai/providers/${provider.id}`, { method: 'DELETE' })
    if (providerForm.id === provider.id) resetProviderForm()
    await refreshProviders()
  }
  catch (error: unknown) {
    providerError.value = (error as { statusMessage?: string }).statusMessage ?? '삭제 실패'
  }
}

// --- 사용자 레이어 ---
const layerError = ref('')
const savingLayer = ref(false)
const layerForm = reactive({ id: '', name: '', content: '', enabled: true })

function editLayer(layer: Layer) {
  layerForm.id = layer.id
  layerForm.name = layer.name
  layerForm.content = layer.content
  layerForm.enabled = layer.enabled
  layerError.value = ''
}

function resetLayerForm() {
  layerForm.id = ''
  layerForm.name = ''
  layerForm.content = ''
  layerForm.enabled = true
}

async function saveLayer() {
  if (savingLayer.value) return
  savingLayer.value = true
  layerError.value = ''
  try {
    await $fetch('/api/layers', {
      method: 'POST',
      body: {
        id: layerForm.id || undefined,
        name: layerForm.name,
        content: layerForm.content,
        enabled: layerForm.enabled,
      },
    })
    resetLayerForm()
    await refreshLayers()
  }
  catch (error: unknown) {
    layerError.value = (error as { statusMessage?: string }).statusMessage ?? '저장 실패'
  }
  finally {
    savingLayer.value = false
  }
}

async function toggleLayer(layer: Layer) {
  layerError.value = ''
  try {
    await $fetch('/api/layers', {
      method: 'POST',
      body: { id: layer.id, name: layer.name, content: layer.content, enabled: !layer.enabled },
    })
    await refreshLayers()
  }
  catch (error: unknown) {
    layerError.value = (error as { statusMessage?: string }).statusMessage ?? '변경 실패'
  }
}

async function deleteLayer(layer: Layer) {
  layerError.value = ''
  try {
    await $fetch(`/api/layers/${layer.id}`, { method: 'DELETE' })
    if (layerForm.id === layer.id) resetLayerForm()
    await refreshLayers()
  }
  catch (error: unknown) {
    layerError.value = (error as { statusMessage?: string }).statusMessage ?? '삭제 실패'
  }
}

const hermes = computed<HermesStatus | null>(() => hermesData.value ?? null)
const hermesError = ref('')
const syncingHermes = ref(false)

async function syncHermes() {
  if (syncingHermes.value) return
  syncingHermes.value = true
  hermesError.value = ''
  try {
    await $fetch('/api/hermes/sync', { method: 'POST' })
    await refreshHermes()
  }
  catch (error: unknown) {
    hermesError.value = (error as { statusMessage?: string }).statusMessage ?? 'Hermes 동기화 실패'
  }
  finally {
    syncingHermes.value = false
  }
}

function refreshAll() {
  refreshProviders()
  refreshLayers()
  refreshUsage()
  refreshHermes()
}

function formatTime(value: string) {
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
}
</script>

<template>
  <div class="page">
    <AppHeader />

    <main class="content">
      <!-- AI Provider -->
      <section class="card">
        <div class="section-head">
          <h2>AI Provider</h2>
          <button class="ghost" @click="refreshAll">
            새로고침
          </button>
        </div>
        <p class="muted small">
          로그인한 사용자별로 API 키를 등록합니다. 키는 암호화해 저장되며 화면에는 끝 4자리만 표시됩니다.
          채팅과 오케스트레이터는 설정한 기본 모델을 사용합니다.
        </p>

        <div v-if="providers.length" class="provider-list">
          <div v-for="provider in providers" :key="provider.id" class="provider-row">
            <div class="provider-head">
              <strong>{{ provider.name }}</strong>
              <span class="badge">{{ provider.kind }}</span>
              <span class="mono muted small">{{ provider.baseUrl }}</span>
              <span class="badge" :class="provider.hasKey ? 'status-ok' : 'status-error'">
                {{ provider.hasKey ? `key ${provider.keyHint ?? ''}` : 'no key' }}
              </span>
              <span class="spacer" />
              <button class="ghost" @click="editProvider(provider)">
                수정
              </button>
              <button class="ghost" @click="deleteProvider(provider)">
                삭제
              </button>
            </div>
            <div class="models">
              <span v-for="model in provider.models" :key="model.id" class="model-chip" :class="{ default: model.isDefault }">
                {{ model.model }}
                <span v-if="model.isDefault" class="default-tag">기본</span>
                <button v-else class="chip-btn" title="기본 모델로 지정" @click="setDefaultModel(provider, model.model)">
                  기본으로
                </button>
              </span>
            </div>
          </div>
        </div>
        <p v-else class="muted">
          등록된 AI Provider가 없습니다. 아래에서 추가하세요.
        </p>

        <h3>{{ providerForm.id ? 'Provider 수정' : 'Provider 추가' }}</h3>
        <form class="form-grid" @submit.prevent="saveProvider">
          <div class="row">
            <label>
              <span>템플릿</span>
              <select v-model="providerTemplate" @change="applyPreset">
                <option v-for="preset in presets" :key="preset.key" :value="preset.key">
                  {{ preset.label }}
                </option>
              </select>
            </label>
            <label>
              <span>이름</span>
              <input v-model="providerForm.name" placeholder="예: openai, my-llm" required maxlength="50">
            </label>
            <label>
              <span>프로토콜</span>
              <select v-model="providerForm.kind">
                <option value="openai-compatible">
                  OpenAI 호환
                </option>
                <option value="anthropic">
                  Anthropic (Claude)
                </option>
              </select>
            </label>
          </div>
          <div class="row">
            <label class="grow">
              <span>Base URL</span>
              <input v-model="providerForm.baseUrl" placeholder="https://api.openai.com/v1" required>
            </label>
            <label class="grow">
              <span>API Key {{ providerForm.id ? '(변경할 때만 입력)' : '' }}</span>
              <input v-model="providerForm.apiKey" type="password" autocomplete="off" :placeholder="providerForm.id && editingProviderHasKey() ? '기존 키 유지' : 'sk-...'">
            </label>
          </div>
          <div class="row">
            <label class="grow">
              <span>모델 {{ providerForm.id ? '(추가하려면 입력)' : '' }}</span>
              <input v-model="providerForm.model" list="model-suggestions" placeholder="예: gpt-5.4, claude-sonnet-4-5">
              <datalist id="model-suggestions">
                <option v-for="suggestion in allModelSuggestions()" :key="suggestion" :value="suggestion" />
              </datalist>
            </label>
            <label class="checkbox">
              <input v-model="providerForm.makeDefault" type="checkbox">
              <span>이 모델을 기본으로</span>
            </label>
            <button type="submit" :disabled="savingProvider">
              {{ savingProvider ? '저장 중…' : (providerForm.id ? '수정 저장' : 'Provider 저장') }}
            </button>
            <button v-if="providerForm.id" type="button" class="ghost" @click="resetProviderForm">
              취소
            </button>
          </div>
        </form>
        <p v-if="providerError" class="bad">
          {{ providerError }}
        </p>
      </section>

      <!-- 사용자 레이어 -->
      <section class="card">
        <h2>사용자 레이어 (페르소나 · 지식)</h2>
        <p class="muted small">
          켜져 있는(enabled) 레이어는 채팅과 오케스트레이터의 시스템 프롬프트에 주입됩니다. 여러 개를 만들고 원하는 것만 켜세요.
        </p>

        <div v-if="layers.length" class="layer-list">
          <div v-for="layer in layers" :key="layer.id" class="layer-row" :class="{ disabled: !layer.enabled }">
            <div class="layer-head">
              <strong>{{ layer.name }}</strong>
              <span class="badge" :class="layer.enabled ? 'status-ok' : 'status-cancelled'">
                {{ layer.enabled ? 'enabled' : 'disabled' }}
              </span>
              <span class="spacer" />
              <button class="ghost" @click="toggleLayer(layer)">
                {{ layer.enabled ? '끄기' : '켜기' }}
              </button>
              <button class="ghost" @click="editLayer(layer)">
                수정
              </button>
              <button class="ghost" @click="deleteLayer(layer)">
                삭제
              </button>
            </div>
            <pre class="layer-content">{{ layer.content }}</pre>
          </div>
        </div>
        <p v-else class="muted">
          등록된 레이어가 없습니다.
        </p>

        <h3>{{ layerForm.id ? '레이어 수정' : '새 레이어' }}</h3>
        <form class="form-grid" @submit.prevent="saveLayer">
          <div class="row">
            <label class="grow">
              <span>이름</span>
              <input v-model="layerForm.name" placeholder="예: 페르소나, 업무 지식" required maxlength="50">
            </label>
            <label class="checkbox">
              <input v-model="layerForm.enabled" type="checkbox">
              <span>켜기 (프롬프트에 주입)</span>
            </label>
          </div>
          <label>
            <span>내용</span>
            <textarea v-model="layerForm.content" rows="6" placeholder="예: 당신은 친근한 한국어 비서다. 답변은 불릿으로 정리한다. / 우리 회사 규정: ..." required />
          </label>
          <div class="row">
            <button type="submit" :disabled="savingLayer">
              {{ savingLayer ? '저장 중…' : '레이어 저장' }}
            </button>
            <button v-if="layerForm.id" type="button" class="ghost" @click="resetLayerForm">
              취소
            </button>
          </div>
        </form>
        <p v-if="layerError" class="bad">
          {{ layerError }}
        </p>
      </section>

      <!-- Hermes 에이전트 -->
      <section class="card">
        <h2>Hermes 에이전트 (사용자별 프로필)</h2>
        <p class="muted small">
          Hermes 앱(Fly)에 내 전용 에이전트 프로필을 만들고, 위에서 등록한 Provider API 키를 그 프로필로 동기화합니다.
          Hermes 가 구성되면 채팅·오케스트레이터의 AI 호출이 내 Hermes 프로필을 거쳐 실행됩니다(실패 시 직접 호출로 폴백).
        </p>
        <template v-if="hermes">
          <div class="provider-head">
            <span class="badge" :class="hermes.configured ? 'status-ok' : 'status-cancelled'">
              {{ hermes.configured ? 'Hermes 연결됨' : 'Hermes 미구성' }}
            </span>
            <span class="badge" :class="hermes.routing ? 'status-ok' : 'status-cancelled'">
              {{ hermes.routing ? 'Hermes 경유 라우팅' : '직접 호출' }}
            </span>
            <span v-if="hermes.profile" class="mono small">profile: {{ hermes.profile.name }}</span>
            <span v-if="hermes.profile?.syncedAt" class="muted small">동기화: {{ formatTime(hermes.profile.syncedAt) }}</span>
            <span class="spacer" />
            <button class="ghost" :disabled="!hermes.configured || syncingHermes" @click="syncHermes">
              {{ syncingHermes ? '동기화 중…' : '지금 동기화' }}
            </button>
          </div>
          <p v-if="hermes.profile?.syncError" class="bad small">
            마지막 동기화 오류: {{ hermes.profile.syncError }}
          </p>
          <div v-if="hermes.providers.length" class="models">
            <span v-for="item in hermes.providers" :key="item.name" class="model-chip">
              {{ item.name }}
              <span class="muted small">{{ item.hermesProvider ? `→ ${item.hermesProvider}` : '직접 호출만' }}</span>
            </span>
          </div>
          <p v-if="!hermes.configured" class="muted small">
            Hermes 앱을 배포한 뒤 <code>HERMES_API_URL</code>·<code>HERMES_DASHBOARD_SESSION_TOKEN</code>을 설정하면 활성화됩니다
            (<code>docs/operations/deployment.md</code> · <code>hermes-agent/README.md</code>).
          </p>
        </template>
        <p v-if="hermesError" class="bad">
          {{ hermesError }}
        </p>
      </section>


      <!-- AI 사용량 -->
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

.card h3 {
  margin: 1.1rem 0 0.5rem;
  font-size: 0.92rem;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.provider-list,
.layer-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin-bottom: 0.5rem;
}

.provider-row,
.layer-row {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 0.6rem 0.75rem;
}

.layer-row.disabled {
  opacity: 0.65;
}

.provider-head,
.layer-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.spacer {
  flex: 1;
}

.models {
  margin-top: 0.45rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.15rem 0.5rem;
  border: 1px solid #d1d5db;
  border-radius: 999px;
  font-size: 0.8rem;
}

.model-chip.default {
  background: #eff6ff;
  border-color: #93c5fd;
}

.default-tag {
  color: #1d4ed8;
  font-weight: 600;
}

.chip-btn {
  border: none;
  background: none;
  color: #1d4ed8;
  cursor: pointer;
  font-size: 0.75rem;
  text-decoration: underline;
  padding: 0;
}

.layer-content {
  margin: 0.4rem 0 0;
  padding: 0.5rem;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  font-size: 0.82rem;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 180px;
  overflow-y: auto;
}

.form-grid {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.row {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
  flex-wrap: wrap;
}

label {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.82rem;
  color: #4b5563;
}

label.grow {
  flex: 1 1 220px;
}

label.checkbox {
  flex-direction: row;
  align-items: center;
  gap: 0.35rem;
  padding-bottom: 0.45rem;
}

input,
select,
textarea {
  padding: 0.45rem 0.6rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font: inherit;
  font-size: 0.88rem;
}

button[type='submit'] {
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 6px;
  background: #111827;
  color: #fff;
  cursor: pointer;
  font-size: 0.88rem;
}

button[type='submit']:disabled {
  opacity: 0.6;
}

.ghost {
  padding: 0.3rem 0.7rem;
  border: 1px solid #d1d5db;
  background: #fff;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.82rem;
}

.badge {
  display: inline-block;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  font-size: 0.76rem;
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

.status-cancelled {
  background: #e5e7eb;
  color: #374151;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 0.75rem;
  margin: 0 0 1rem;
}

.summary-grid > div {
  padding: 0.6rem 0.75rem;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
}

.summary-grid dt {
  color: #6b7280;
  font-size: 0.8rem;
}

.summary-grid dd {
  margin: 0;
  font-weight: 600;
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

.bad {
  color: #b91c1c;
}
</style>
