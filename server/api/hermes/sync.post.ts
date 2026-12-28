import { createError } from 'h3'

/** 내 AI Provider 키를 Hermes 앱의 내 프로필로 지금 동기화한다. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (!hermesManagementEnabled()) {
    throw createError({ statusCode: 503, statusMessage: 'Hermes management API is not configured (HERMES_DASHBOARD_URL / HERMES_DASHBOARD_SESSION_TOKEN)' })
  }

  const result = await syncUserHermesProfile(user.id)
  if (!result.ok) {
    throw createError({ statusCode: 502, statusMessage: `Hermes sync failed: ${(result.error ?? 'unknown error').slice(0, 200)}` })
  }

  const profile = await prisma.hermesProfile.findUnique({ where: { userId: user.id } })
  return { ok: true, profile: profile ? { name: profile.profileName, syncedAt: profile.syncedAt } : null }
})
