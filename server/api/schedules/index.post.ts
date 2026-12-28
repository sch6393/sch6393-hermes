import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)

  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'name (1-100 chars) is required' })
  }

  const cronExpression = typeof body?.cronExpression === 'string' ? body.cronExpression.trim() : ''
  if (!cronExpression) {
    throw createError({ statusCode: 400, statusMessage: 'cronExpression is required' })
  }
  const timezone = typeof body?.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : 'Asia/Seoul'
  const nextRunAt = computeNextRun(cronExpression, timezone)
  if (!nextRunAt) {
    throw createError({ statusCode: 400, statusMessage: 'cron expression has no upcoming run' })
  }

  let workflowId: string | null = null
  if (body?.workflowId !== undefined && body.workflowId !== null && body.workflowId !== '') {
    workflowId = assertUuid(String(body.workflowId), 'workflow id')
    const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: user.id } })
    if (!workflow) {
      throw createError({ statusCode: 400, statusMessage: 'Unknown workflow' })
    }
  }

  let taskTemplate: Record<string, unknown> | null = null
  if (body?.taskTemplate !== undefined && body.taskTemplate !== null) {
    if (typeof body.taskTemplate !== 'object' || Array.isArray(body.taskTemplate)) {
      throw createError({ statusCode: 400, statusMessage: 'taskTemplate must be an object' })
    }
    taskTemplate = body.taskTemplate as Record<string, unknown>
    const input = taskTemplate.input
    if (input && typeof input === 'object' && typeof (input as { executor?: unknown }).executor === 'string') {
      getTool((input as { executor: string }).executor)
    }
  }

  if (!workflowId && !taskTemplate) {
    throw createError({ statusCode: 400, statusMessage: 'workflowId or taskTemplate is required' })
  }

  const schedule = await prisma.schedule.create({
    data: {
      userId: user.id,
      name,
      cronExpression,
      timezone,
      workflowId,
      taskTemplate: taskTemplate ? JSON.parse(JSON.stringify(taskTemplate)) : undefined,
      enabled: true,
      nextRunAt,
    },
  })

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'schedule.created',
    targetType: 'schedule',
    targetId: schedule.id,
    metadata: { cronExpression, timezone },
  })

  return { schedule }
})
