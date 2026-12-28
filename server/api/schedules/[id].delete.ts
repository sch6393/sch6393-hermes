import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const scheduleId = assertUuid(getRouterParam(event, 'id'), 'schedule id')

  const result = await prisma.schedule.deleteMany({ where: { id: scheduleId, userId: user.id } })
  if (result.count === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Schedule not found' })
  }

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'schedule.deleted',
    targetType: 'schedule',
    targetId: scheduleId,
  })

  return { ok: true }
})
