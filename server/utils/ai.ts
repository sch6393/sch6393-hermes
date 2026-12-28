import type { AiProvider } from '@prisma/client'
import { createError } from 'h3'

const DEFAULT_TIMEOUT_MS = 60_000
const MAX_ATTEMPTS = 2
const ANTHROPIC_VERSION = '2023-06-01'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  userId?: string
  taskId?: string
  temperature?: number
  timeoutMs?: number
  /** 채팅에서 특정 프로바이더/모델을 고른 경우 */
  providerId?: string
  model?: string
}

export interface ChatUsage {
  inputTokens: number
  outputTokens: number
}

export interface ChatResult {
  content: string
  provider: string
  model: string
  usage: ChatUsage
}

export type ProviderProtocol = 'openai' | 'anthropic'
export type ProviderKind = 'openai-compatible' | 'anthropic'

export interface ProviderPreset {
  key: string
  label: string
  kind: ProviderKind
  baseUrl: string
  models: string[]
}

export interface AiEndpoint {
  provider: string
  providerId?: string
  modelConfigId?: string
  protocol: ProviderProtocol
  baseUrl: string
  apiKey: string
  model: string
  /** Hermes 내장 provider slug (사용자 Provider 가 매핑되면 설정) */
  hermesProvider?: string
  /** 요청을 Hermes API 서버로 보내는 중이면 true (body 에 provider 를 싣는다) */
  viaHermes?: boolean
}

/** UI에서 고를 수 있는 Provider 템플릿 (모델명은 사용자가 수정할 수 있다). */
export const PROVIDER_PRESETS: ProviderPreset[] = [
  { key: 'openai', label: 'OpenAI (ChatGPT)', kind: 'openai-compatible', baseUrl: 'https://api.openai.com/v1', models: ['gpt-5.4', 'gpt-4.1', 'gpt-4o-mini'] },
  { key: 'anthropic', label: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', models: ['claude-sonnet-4-5', 'claude-opus-4-5', 'claude-haiku-4-5'] },
  { key: 'deepseek', label: 'DeepSeek', kind: 'openai-compatible', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'] },
  { key: 'gemini', label: 'Google Gemini (OpenAI 호환)', kind: 'openai-compatible', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-2.5-pro', 'gemini-2.5-flash'] },
  { key: 'xai', label: 'xAI (Grok)', kind: 'openai-compatible', baseUrl: 'https://api.x.ai/v1', models: ['grok-4', 'grok-3-mini'] },
  { key: 'openrouter', label: 'OpenRouter', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', models: ['openrouter/auto'] },
  { key: 'custom', label: 'Custom (OpenAI 호환 엔드포인트)', kind: 'openai-compatible', baseUrl: '', models: [] },
]

/**
 * 환경변수 기반 Provider (사용자별 설정이 없을 때의 폴백).
 * AI_PROVIDER=hermes → Hermes API Server, 그 외 → OpenAI 호환 엔드포인트.
 */
export function resolveEnvAiConfig(): AiEndpoint {
  const requested = (process.env.AI_PROVIDER || '').toLowerCase()
  const hermesKey = process.env.HERMES_API_KEY
  const hermesConfigured = !!process.env.HERMES_API_URL && !!hermesKey && hermesKey !== '<API_SERVER_KEY>'
  const useHermes = requested === 'hermes' || (!requested && hermesConfigured)

  if (useHermes) {
    if (!hermesConfigured) {
      throw createError({ statusCode: 503, statusMessage: 'Hermes API is not configured (HERMES_API_URL / HERMES_API_KEY)' })
    }
    return {
      provider: 'hermes',
      protocol: 'openai',
      baseUrl: `${process.env.HERMES_API_URL!.replace(/\/+$/, '')}/v1`,
      apiKey: hermesKey!,
      model: process.env.AI_MODEL || 'hermes-agent',
    }
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw createError({ statusCode: 503, statusMessage: 'AI provider is not configured. Add a provider in Settings or set OPENAI_API_KEY / HERMES_API_*' })
  }
  return {
    provider: 'openai',
    protocol: 'openai',
    baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey,
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  }
}

function protocolForKind(kind: string): ProviderProtocol {
  return kind === 'anthropic' ? 'anthropic' : 'openai'
}

function resolveProviderApiKey(provider: AiProvider): string | null {
  if (provider.apiKeyEncrypted) {
    try {
      return decryptSecret(provider.apiKeyEncrypted)
    }
    catch (error) {
      console.error('[ai] failed to decrypt provider key:', error)
      return null
    }
  }
  if (provider.secretRef) {
    return process.env[provider.secretRef] || null
  }
  return null
}

/** 사용자의 Provider 설정에서 엔드포인트를 만든다. 설정이 없으면 null. */
export async function resolveUserAiConfig(
  userId: string,
  options: { providerId?: string; model?: string } = {},
): Promise<AiEndpoint | null> {
  if (options.providerId) {
    const provider = await prisma.aiProvider.findFirst({ where: { id: options.providerId, userId, enabled: true } })
    if (!provider) {
      throw createError({ statusCode: 400, statusMessage: 'Unknown or disabled AI provider' })
    }
    const apiKey = resolveProviderApiKey(provider)
    if (!apiKey) {
      throw createError({ statusCode: 400, statusMessage: `Provider "${provider.name}" has no API key` })
    }
    const modelConfig = options.model
      ? { model: options.model }
      : await prisma.aiModelConfig.findFirst({
          where: { providerId: provider.id, enabled: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        })
    if (!modelConfig) {
      throw createError({ statusCode: 400, statusMessage: `Provider "${provider.name}" has no model configured` })
    }
    const baseUrl = provider.baseUrl || PROVIDER_PRESETS.find(preset => preset.kind === provider.kind)?.baseUrl
    if (!baseUrl) {
      throw createError({ statusCode: 400, statusMessage: `Provider "${provider.name}" has no base URL` })
    }
    return {
      provider: provider.name,
      providerId: provider.id,
      protocol: protocolForKind(provider.kind),
      baseUrl: baseUrl.replace(/\/+$/, ''),
      apiKey,
      model: modelConfig.model,
      hermesProvider: hermesProviderFor(provider)?.slug,
    }
  }

  const modelConfig = await prisma.aiModelConfig.findFirst({
    where: { isDefault: true, enabled: true, provider: { userId, enabled: true } },
    include: { provider: true },
  }) ?? await prisma.aiModelConfig.findFirst({
    where: { enabled: true, provider: { userId, enabled: true } },
    include: { provider: true },
    orderBy: { createdAt: 'asc' },
  })

  if (!modelConfig) return null

  const provider = modelConfig.provider
  const apiKey = resolveProviderApiKey(provider)
  if (!apiKey || !provider.baseUrl) {
    throw createError({ statusCode: 502, statusMessage: `AI provider "${provider.name}" is missing an API key or base URL` })
  }
  return {
    provider: provider.name,
    providerId: provider.id,
    modelConfigId: modelConfig.id,
    protocol: protocolForKind(provider.kind),
    baseUrl: provider.baseUrl.replace(/\/+$/, ''),
    apiKey,
    model: options.model || modelConfig.model,
    hermesProvider: hermesProviderFor(provider)?.slug,
  }
}

/**
 * Provider 추상화: 사용자 설정 → 환경변수 폴백.
 * 새 프로토콜은 ProviderProtocol에 추가하고 호출 분기를 늘린다.
 */
export async function resolveAiEndpoint(options: { userId?: string | null; providerId?: string; model?: string } = {}): Promise<AiEndpoint> {
  if (options.userId) {
    const endpoint = await resolveUserAiConfig(options.userId, { providerId: options.providerId, model: options.model })
    if (endpoint) return endpoint
  }
  return resolveEnvAiConfig()
}

export function isAiConfigured(): boolean {
  try {
    resolveEnvAiConfig()
    return true
  }
  catch {
    return false
  }
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

class ProviderFailure extends Error {
  readonly retryable: boolean

  constructor(message: string, retryable: boolean) {
    super(message)
    this.retryable = retryable
  }
}

async function requestJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new ProviderFailure(`network error: ${message}`, true)
    }

    const text = await response.text().catch(() => '')
    if (response.status < 200 || response.status >= 300) {
      throw new ProviderFailure(
        `provider returned ${response.status}: ${text.slice(0, 500)}`,
        response.status === 429 || response.status >= 500,
      )
    }
    try {
      return JSON.parse(text)
    }
    catch {
      throw new ProviderFailure('provider returned invalid JSON', false)
    }
  }
  finally {
    clearTimeout(timer)
  }
}

async function callOpenAiCompatible(
  endpoint: AiEndpoint,
  messages: ChatMessage[],
  options: ChatOptions,
  timeoutMs: number,
): Promise<{ content: string; usage: ChatUsage }> {
  const data = await requestJson(
    `${endpoint.baseUrl}/chat/completions`,
    { Authorization: `Bearer ${endpoint.apiKey}` },
    {
      model: endpoint.model,
      messages,
      temperature: options.temperature ?? 0.2,
      ...(endpoint.viaHermes && endpoint.hermesProvider ? { provider: endpoint.hermesProvider } : {}),
    },
    timeoutMs,
  ) as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  return {
    content: data.choices?.[0]?.message?.content ?? '',
    usage: {
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    },
  }
}

async function callAnthropic(
  endpoint: AiEndpoint,
  messages: ChatMessage[],
  options: ChatOptions,
  timeoutMs: number,
): Promise<{ content: string; usage: ChatUsage }> {
  const system = messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n')
  const chat = messages
    .filter(message => message.role !== 'system')
    .map(message => ({ role: message.role === 'assistant' ? 'assistant' : 'user', content: message.content }))

  const data = await requestJson(
    `${endpoint.baseUrl}/messages`,
    { 'x-api-key': endpoint.apiKey, 'anthropic-version': ANTHROPIC_VERSION },
    {
      model: endpoint.model,
      max_tokens: Number(process.env.AI_MAX_TOKENS ?? 2048),
      temperature: options.temperature ?? 0.2,
      ...(system ? { system } : {}),
      messages: chat,
    },
    timeoutMs,
  ) as {
    content?: Array<{ type?: string; text?: string }>
    usage?: { input_tokens?: number; output_tokens?: number }
  }

  return {
    content: (data.content ?? []).filter(block => block.type === 'text').map(block => block.text ?? '').join(''),
    usage: {
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    },
  }
}

async function logUsage(entry: {
  userId?: string
  taskId?: string
  providerId?: string
  modelConfigId?: string
  model: string
  usage?: ChatUsage
  latencyMs: number
  status: 'ok' | 'error'
  errorMessage?: string
}) {
  try {
    await prisma.aiUsageLog.create({
      data: {
        userId: entry.userId ?? null,
        taskId: entry.taskId ?? null,
        providerId: entry.providerId ?? null,
        modelConfigId: entry.modelConfigId ?? null,
        model: entry.model,
        inputTokens: entry.usage?.inputTokens ?? 0,
        outputTokens: entry.usage?.outputTokens ?? 0,
        latencyMs: entry.latencyMs,
        status: entry.status,
        errorMessage: entry.errorMessage ?? null,
      },
    })
  }
  catch (error) {
    console.error('[ai] failed to write usage log:', error)
  }
}

export async function chatCompletion(messages: ChatMessage[], options: ChatOptions = {}): Promise<ChatResult> {
  const endpoint = await resolveAiEndpoint({ userId: options.userId, providerId: options.providerId, model: options.model })
  const timeoutMs = options.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS)
  const startedAt = Date.now()

  // Hermes 앱이 구성되고 사용자 Provider 가 Hermes 내장 provider 로 매핑되면 사용자 프로필 경유로 먼저 시도한다.
  if (options.userId && endpoint.hermesProvider) {
    const route = await resolveHermesRoute({ userId: options.userId, model: endpoint.model, providerSlug: endpoint.hermesProvider })
    if (route) {
      try {
        const viaHermes: AiEndpoint = {
          provider: endpoint.provider,
          providerId: endpoint.providerId,
          modelConfigId: endpoint.modelConfigId,
          protocol: 'openai',
          baseUrl: route.baseUrl,
          apiKey: route.apiKey,
          model: route.model,
          hermesProvider: route.provider,
          viaHermes: true,
        }
        const result = await callOpenAiCompatible(viaHermes, messages, options, timeoutMs)
        await logUsage({
          userId: options.userId,
          taskId: options.taskId,
          providerId: endpoint.providerId,
          modelConfigId: endpoint.modelConfigId,
          model: endpoint.model,
          usage: result.usage,
          latencyMs: Date.now() - startedAt,
          status: 'ok',
        })
        return { content: result.content, provider: endpoint.provider, model: endpoint.model, usage: result.usage }
      }
      catch (error) {
        console.warn('[ai] Hermes route failed, falling back to direct provider:', error instanceof Error ? error.message : error)
      }
    }
  }

  let lastError = 'unknown error'

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let retryable = false

    try {
      const result = endpoint.protocol === 'anthropic'
        ? await callAnthropic(endpoint, messages, options, timeoutMs)
        : await callOpenAiCompatible(endpoint, messages, options, timeoutMs)

      await logUsage({
        userId: options.userId,
        taskId: options.taskId,
        providerId: endpoint.providerId,
        modelConfigId: endpoint.modelConfigId,
        model: endpoint.model,
        usage: result.usage,
        latencyMs: Date.now() - startedAt,
        status: 'ok',
      })

      return { content: result.content, provider: endpoint.provider, model: endpoint.model, usage: result.usage }
    }
    catch (error) {
      retryable = error instanceof ProviderFailure ? error.retryable : false
      lastError = error instanceof Error ? error.message : String(error)
    }

    if (!retryable || attempt === MAX_ATTEMPTS) break
    await sleep(1000 * attempt)
  }

  await logUsage({
    userId: options.userId,
    taskId: options.taskId,
    providerId: endpoint.providerId,
    modelConfigId: endpoint.modelConfigId,
    model: endpoint.model,
    latencyMs: Date.now() - startedAt,
    status: 'error',
    errorMessage: lastError,
  })
  throw createError({ statusCode: 502, statusMessage: `AI request failed: ${lastError.slice(0, 200)}` })
}
