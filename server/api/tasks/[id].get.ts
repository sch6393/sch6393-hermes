import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')

  const task = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
    include: {
      workerDevice: { select: { id: true, name: true } },
      events: { orderBy: { createdAt: 'asc' }, take: 100 },
    },
  })

  if (!task) {
    throw createError({ statusCode: 404, statusMessage: 'Task not found' })
  }

  return {
    task: {
      ...task,
      events: task.events.map(event => ({ ...event, id: event.id.toString() })),
    },
  }
})
