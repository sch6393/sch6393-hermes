import { createError } from 'h3'

const DEFAULT_TIMEOUT_MS = 60_000
const MAX_ATTEMPTS = 2

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  userId?: string
  taskId?: string
  temperature?: number
  timeoutMs?: number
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

export interface AiEndpoint {
  provider: string
  baseUrl: string
  apiKey: string
  model: string
}

/**
 * Provider 추상화 계층.
 * Hermes 중심 운영에서는 Hermes의 OpenAI 호환 API Server를 호출하고,
 * 없으면 OpenAI 호환 엔드포인트를 직접 호출한다. 새 Provider는 이 함수에 분기를 추가한다.
 */
export function resolveAiConfig(): AiEndpoint {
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
      baseUrl: `${process.env.HERMES_API_URL!.replace(/\/+$/, '')}/v1`,
      apiKey: hermesKey!,
      model: process.env.AI_MODEL || 'hermes-agent',
    }
  }

  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw createError({ statusCode: 503, statusMessage: 'AI provider is not configured (set AI_PROVIDER=hermes + HERMES_API_* or OPENAI_API_KEY)' })
  }
  return {
    provider: 'openai',
    baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey,
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  }
}

export function isAiConfigured(): boolean {
  try {
    resolveAiConfig()
    return true
  }
  catch {
    return false
  }
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function logUsage(entry: {
  userId?: string
  taskId?: string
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
  const config = resolveAiConfig()
  const timeoutMs = options.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS)
  const startedAt = Date.now()
  let lastError = 'unknown error'

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let retryable = false

    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      let response: Response
      try {
        response = await fetch(`${config.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            messages,
            temperature: options.temperature ?? 0.2,
          }),
          signal: controller.signal,
        })
      }
      finally {
        clearTimeout(timer)
      }

      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        retryable = response.status === 429 || response.status >= 500
        lastError = `provider returned ${response.status}: ${detail.slice(0, 500)}`
      }
      else {
        const data = await response.json() as {
          choices?: Array<{ message?: { content?: string } }>
          usage?: { prompt_tokens?: number; completion_tokens?: number }
        }
        const content = data.choices?.[0]?.message?.content ?? ''
        const usage: ChatUsage = {
          inputTokens: data.usage?.prompt_tokens ?? 0,
          outputTokens: data.usage?.completion_tokens ?? 0,
        }
        await logUsage({
          userId: options.userId,
          taskId: options.taskId,
          model: config.model,
          usage,
          latencyMs: Date.now() - startedAt,
          status: 'ok',
        })
        return { content, provider: config.provider, model: config.model, usage }
      }
    }
    catch (error) {
      retryable = true
      lastError = error instanceof Error ? error.message : String(error)
    }

    if (!retryable || attempt === MAX_ATTEMPTS) break
    await sleep(1000 * attempt)
  }

  await logUsage({
    userId: options.userId,
    taskId: options.taskId,
    model: config.model,
    latencyMs: Date.now() - startedAt,
    status: 'error',
    errorMessage: lastError,
  })
  throw createError({ statusCode: 502, statusMessage: `AI request failed: ${lastError.slice(0, 200)}` })
}
