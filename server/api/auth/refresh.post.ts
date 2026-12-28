import { createError } from 'h3'

export default defineEventHandler(async (event) => {
  const refreshToken = getRefreshToken(event)
  if (!refreshToken) {
    throw createError({ statusCode: 401, statusMessage: 'No refresh token' })
  }

  const { data, error } = await getSupabaseAuth().auth.refreshSession({ refresh_token: refreshToken })

  if (error || !data.session) {
    clearAuthCookies(event)
    throw createError({ statusCode: 401, statusMessage: 'Session expired' })
  }

  setAuthCookies(event, data.session)

  return { ok: true }
})
