import { createError, getRouterParam, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const scheduleId = assertUuid(getRouterParam(event, 'id'), 'schedule id')
  const body = await readBody(event)

  const schedule = await prisma.schedule.findFirst({ where: { id: scheduleId, userId: user.id } })
  if (!schedule) {
    throw createError({ statusCode: 404, statusMessage: 'Schedule not found' })
  }

  const enabled = typeof body?.enabled === 'boolean' ? body.enabled : !schedule.enabled
  const nextRunAt = enabled ? computeNextRun(schedule.cronExpression, schedule.timezone) : schedule.nextRunAt

  const updated = await prisma.schedule.update({
    where: { id: schedule.id },
    data: { enabled, nextRunAt },
  })

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: enabled ? 'schedule.enabled' : 'schedule.disabled',
    targetType: 'schedule',
    targetId: schedule.id,
  })

  return { schedule: updated }
})
