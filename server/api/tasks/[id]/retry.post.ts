import { Prisma } from '@prisma/client'
import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')

  const task = await prisma.task.findFirst({ where: { id: taskId, userId: user.id } })
  if (!task) {
    throw createError({ statusCode: 404, statusMessage: 'Task not found' })
  }
  if (task.status !== 'failed' && task.status !== 'cancelled') {
    throw createError({ statusCode: 409, statusMessage: `Task is ${task.status}; only failed or cancelled tasks can be retried` })
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updated = await tx.task.update({
      where: { id: task.id },
      data: {
        status: 'pending',
        attempt: 0,
        workerDeviceId: null,
        leaseExpiresAt: null,
        scheduledAt: null,
        startedAt: null,
        finishedAt: null,
        result: Prisma.DbNull,
        errorMessage: null,
      },
    })

    await tx.taskEvent.create({
      data: { taskId: task.id, type: 'retried', message: `Manually retried by ${user.email}` },
    })

    return updated
  })

  return { task: updated }
})
