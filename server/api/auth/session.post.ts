import { createError, readBody } from 'h3'

/**
 * 매직링크 콜백 페이지가 URL hash의 access/refresh 토큰을 전달하면
 * Supabase로 검증한 뒤 httpOnly 쿠키로 세션을 저장한다.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const accessToken = typeof body?.accessToken === 'string' ? body.accessToken : ''
  const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken : ''
  const expiresIn = Number.isFinite(Number(body?.expiresIn)) ? Number(body.expiresIn) : 3600

  if (!accessToken || !refreshToken) {
    throw createError({ statusCode: 400, statusMessage: 'accessToken and refreshToken are required' })
  }

  const { data, error } = await getSupabaseAuth().auth.getUser(accessToken)
  if (error || !data.user) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid or expired session tokens' })
  }

  setAuthCookies(event, { access_token: accessToken, refresh_token: refreshToken, expires_in: expiresIn })
  const user = await syncUser(data.user)

  return { user: toPublicUser(user) }
})
