import { createError, getRequestIP, getRequestURL, readBody } from 'h3'

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_MAX = 5
const rateBuckets = new Map<string, number[]>()

function checkRateLimit(key: string) {
  const now = Date.now()
  const timestamps = (rateBuckets.get(key) ?? []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS)
  if (timestamps.length >= RATE_LIMIT_MAX) {
    throw createError({ statusCode: 429, statusMessage: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.' })
  }
  timestamps.push(now)
  rateBuckets.set(key, timestamps)
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw createError({ statusCode: 400, statusMessage: '유효한 이메일 주소를 입력하세요' })
  }

  checkRateLimit(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')

  const appUrl = (process.env.APP_URL || getRequestURL(event, { xForwardedProto: true, xForwardedHost: true }).origin)
    .replace(/\/+$/, '')
  const emailRedirectTo = `${appUrl}/auth/callback`

  const { error } = await getSupabaseAuth().auth.signInWithOtp({
    email,
    options: { emailRedirectTo, shouldCreateUser: true },
  })

  if (error) {
    console.error('[auth] magic link request failed:', error.message)
    throw createError({ statusCode: 502, statusMessage: '매직링크 발송에 실패했습니다. 잠시 후 다시 시도하세요.' })
  }

  return { ok: true }
})
