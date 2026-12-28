import type { AiProvider, HermesProfile } from '@prisma/client'
import { randomBytes } from 'node:crypto'

/** Hermes(Fly 앱)의 provider slug 와 API 키 환경변수 (공식 hermes-agent 기준). */
export const HERMES_PROVIDER_MAP: Record<string, { slug: string; envVar: string }> = {
  openai: { slug: 'openai-api', envVar: 'OPENAI_API_KEY' },
  anthropic: { slug: 'anthropic', envVar: 'ANTHROPIC_API_KEY' },
  deepseek: { slug: 'deepseek', envVar: 'DEEPSEEK_API_KEY' },
  gemini: { slug: 'gemini', envVar: 'GEMINI_API_KEY' },
  xai: { slug: 'xai', envVar: 'XAI_API_KEY' },
  openrouter: { slug: 'openrouter', envVar: 'OPENROUTER_API_KEY' },
}

const PROVIDER_HOST_MAP: Array<[RegExp, string]> = [
  [/(^|\.)api\.openai\.com$/i, 'openai'],
  [/(^|\.)api\.anthropic\.com$/i, 'anthropic'],
  [/(^|\.)api\.deepseek\.com$/i, 'deepseek'],
  [/(^|\.)generativelanguage\.googleapis\.com$/i, 'gemini'],
  [/(^|\.)api\.x\.ai$/i, 'xai'],
  [/(^|\.)openrouter\.ai$/i, 'openrouter'],
]

const MANAGED_ENV_KEYS = ['API_SERVER_ENABLED', 'API_SERVER_KEY', 'API_SERVER_HOST', ...Object.values(HERMES_PROVIDER_MAP).map(p => p.envVar)]

function trimBase(url: string): string {
  return url.replace(/\/+$/, '')
}

export function hermesApiBase(): string | null {
  const raw = process.env.HERMES_API_URL
  return raw ? trimBase(raw) : null
}

/** 게이트웨이 Webapp(관리 REST API) 주소. HERMES_DASHBOARD_URL 이 없으면 HERMES_API_URL 호스트의 9120 포트를 쓴다. */
export function hermesDashboardBase(): string | null {
  const explicit = process.env.HERMES_DASHBOARD_URL
  if (explicit) return trimBase(explicit)
  const api = hermesApiBase()
  if (!api) return null
  try {
    const parsed = new URL(api)
    parsed.port = '9120'
    return trimBase(parsed.toString())
  }
  catch {
    return null
  }
}

/** Hermes 관리 REST API 로 사용자 프로필·키를 동기화할 수 있는 상태인지. */
export function hermesManagementEnabled(): boolean {
  if (process.env.HERMES_SYNC_DISABLED === 'true') return false
  return !!process.env.HERMES_DASHBOARD_SESSION_TOKEN && !!hermesDashboardBase()
}

/** 사용자 요청을 Hermes 프로필 경유로 라우팅할지. */
export function hermesRoutingEnabled(): boolean {
  if (process.env.HERMES_ROUTE_DISABLED === 'true') return false
  return !!hermesApiBase() && hermesManagementEnabled()
}

/** AI Hub Provider 가 Hermes 내장 provider 로 매핑되면 그 정보를 돌려준다 (custom 엔드포인트는 null). */
export function hermesProviderFor(provider: Pick<AiProvider, 'name' | 'baseUrl'>): { slug: string; envVar: string; key: string } | null {
  const name = (provider.name || '').toLowerCase()
  if (HERMES_PROVIDER_MAP[name]) return { ...HERMES_PROVIDER_MAP[name], key: name }
  if (provider.baseUrl) {
    try {
      const host = new URL(provider.baseUrl).hostname
      for (const [pattern, preset] of PROVIDER_HOST_MAP) {
        if (pattern.test(host)) return { ...HERMES_PROVIDER_MAP[preset]!, key: preset }
      }
    }
    catch {
      // baseUrl 은 저장 시 검증되지만 방어적으로 무시
    }
  }
  return null
}

export function hermesProfileNameFor(userId: string): string {
  return `u${userId.replace(/-/g, '').slice(0, 12).toLowerCase()}`
}

async function hermesMgmt(path: string, init: { method: string; body?: unknown }): Promise<{ status: number; json: unknown; text: string }> {
  const base = hermesDashboardBase()
  const token = process.env.HERMES_DASHBOARD_SESSION_TOKEN
  if (!base || !token) throw new Error('Hermes management API is not configured')
  const response = await fetch(`${base}${path}`, {
    method: init.method,
    headers: {
      'Content-Type': 'application/json',
      'X-Hermes-Session-Token': token,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  })
  const text = await response.text().catch(() => '')
  let json: unknown = null
  try { json = text ? JSON.parse(text) : null } catch {}
  return { status: response.status, json, text }
}

async function ensureHermesProfileRow(userId: string): Promise<HermesProfile> {
  const existing = await prisma.hermesProfile.findUnique({ where: { userId } })
  if (existing) return existing
  try {
    return await prisma.hermesProfile.create({
      data: {
        userId,
        profileName: hermesProfileNameFor(userId),
        apiServerKeyEncrypted: encryptSecret(randomBytes(32).toString('hex')),
      },
    })
  }
  catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      const again = await prisma.hermesProfile.findUnique({ where: { userId } })
      if (again) return again
    }
    throw error
  }
}

async function pushEnvVar(profileName: string, key: string, value: string): Promise<void> {
  const result = await hermesMgmt(`/api/env?profile=${encodeURIComponent(profileName)}`, { method: 'PUT', body: { key, value } })
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Hermes env update failed (${key}): ${result.status} ${result.text.slice(0, 200)}`)
  }
}

async function removeEnvVar(profileName: string, key: string): Promise<void> {
  const result = await hermesMgmt(`/api/env?profile=${encodeURIComponent(profileName)}`, { method: 'DELETE', body: { key } })
  if (result.status === 404 || result.status === 400) return
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Hermes env delete failed (${key}): ${result.status} ${result.text.slice(0, 200)}`)
  }
}

/**
 * 사용자의 AI Provider 키를 Hermes 앱의 사용자 전용 agent 프로필(profiles/<name>/)로 동기화한다.
 * - 프로필이 없으면 생성(POST /api/profiles), 있으면 그대로 사용
 * - 각 프로바이더 키와 프로필 전용 API_SERVER_KEY 를 PUT /api/env?profile=... 로 기록
 * - 더 이상 없는 프로바이더 키는 DELETE /api/env 로 제거
 */
export async function syncUserHermesProfile(userId: string): Promise<{ ok: boolean; profileName?: string; error?: string }> {
  if (!hermesManagementEnabled()) return { ok: false, error: 'Hermes management API is not configured' }

  let profile: HermesProfile
  try {
    profile = await ensureHermesProfileRow(userId)
  }
  catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }

  try {
    const created = await hermesMgmt('/api/profiles', {
      method: 'POST',
      body: { name: profile.profileName, mirror_credentials: false },
    })
    if (created.status >= 400 && created.status !== 409) {
      const duplicate = /exist/i.test(created.text)
      if (!duplicate) {
        throw new Error(`Hermes profile create failed: ${created.status} ${created.text.slice(0, 200)}`)
      }
    }

    const apiServerKey = decryptSecret(profile.apiServerKeyEncrypted)
    const providers = await prisma.aiProvider.findMany({ where: { userId, enabled: true } })
    const desired = new Map<string, string>([
      ['API_SERVER_ENABLED', 'true'],
      ['API_SERVER_HOST', '0.0.0.0'],
      ['API_SERVER_KEY', apiServerKey],
    ])
    for (const provider of providers) {
      const mapped = hermesProviderFor(provider)
      if (!mapped || desired.has(mapped.envVar)) continue
      const key = provider.apiKeyEncrypted ? decryptSecret(provider.apiKeyEncrypted) : (provider.secretRef ? process.env[provider.secretRef] || '' : '')
      if (key) desired.set(mapped.envVar, key)
    }

    for (const [key, value] of desired) {
      await pushEnvVar(profile.profileName, key, value)
    }
    for (const key of MANAGED_ENV_KEYS) {
      if (key === 'API_SERVER_KEY' || desired.has(key)) continue
      await removeEnvVar(profile.profileName, key)
    }

    await prisma.hermesProfile.update({ where: { id: profile.id }, data: { syncedAt: new Date(), syncError: null } })
    return { ok: true, profileName: profile.profileName }
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await prisma.hermesProfile.update({ where: { id: profile.id }, data: { syncError: message.slice(0, 1000) } }).catch(() => {})
    return { ok: false, profileName: profile.profileName, error: message }
  }
}

/** 프로바이더 변경 후 동기화(실패해도 원래 요청은 계속). */
export async function syncUserHermesProfileQuietly(userId: string): Promise<void> {
  if (!hermesManagementEnabled()) return
  const result = await syncUserHermesProfile(userId)
  if (!result.ok) console.error('[hermes] profile sync failed:', result.error)
}

export interface HermesRoute {
  baseUrl: string
  apiKey: string
  model: string
  provider: string
  profileName: string
}

/**
 * 사용자 요청을 Hermes 프로필의 API 서버(`/p/<profile>/v1`)로 보낼 엔드포인트.
 * Hermes 를 쓸 수 없으면 null (호출자는 기존 직접 호출로 폴백).
 */
export async function resolveHermesRoute(options: { userId: string; model: string; providerSlug: string }): Promise<HermesRoute | null> {
  const apiBase = hermesApiBase()
  if (!apiBase || !hermesRoutingEnabled()) return null
  const userId = options.userId
  let profile = await prisma.hermesProfile.findUnique({ where: { userId } })
  if (!profile || !profile.syncedAt) {
    const sync = await syncUserHermesProfile(userId)
    if (!sync.ok) return null
    profile = await prisma.hermesProfile.findUnique({ where: { userId } })
    if (!profile) return null
  }
  try {
    return {
      baseUrl: `${apiBase}/p/${profile.profileName}/v1`,
      apiKey: decryptSecret(profile.apiServerKeyEncrypted),
      model: options.model,
      provider: options.providerSlug,
      profileName: profile.profileName,
    }
  }
  catch (error) {
    console.error('[hermes] failed to resolve route:', error)
    return null
  }
}
