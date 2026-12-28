import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const providerId = assertUuid(getRouterParam(event, 'id'), 'provider id')

  const result = await prisma.aiProvider.deleteMany({ where: { id: providerId, userId: user.id } })
  if (result.count === 0) {
    throw createError({ statusCode: 404, statusMessage: 'AI provider not found' })
  }

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'ai.provider.deleted',
    targetType: 'ai_provider',
    targetId: providerId,
  })

  await syncUserHermesProfileQuietly(user.id)

  return { ok: true }
})
