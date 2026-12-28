import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')

  const task = await prisma.task.findFirst({ where: { id: taskId, userId: user.id } })
  if (!task) {
    throw createError({ statusCode: 404, statusMessage: 'Task not found' })
  }
  if (!['pending', 'retry', 'leased', 'running'].includes(task.status)) {
    throw createError({ statusCode: 409, statusMessage: `Task is already ${task.status}` })
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'cancelled',
      finishedAt: new Date(),
      leaseExpiresAt: null,
      scheduledAt: null,
    },
  })

  await prisma.taskEvent.create({
    data: { taskId: task.id, type: 'cancelled', message: `Cancelled by ${user.email}` },
  })

  return { task: updated }
})
