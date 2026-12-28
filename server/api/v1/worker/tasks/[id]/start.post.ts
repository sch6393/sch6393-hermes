import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')
  const task = await findTaskForWorker(taskId, device)

  if (task.status === 'running') {
    return { task: toWorkerTask(task) }
  }
  if (task.status !== 'leased') {
    throw createError({ statusCode: 409, statusMessage: `Task is ${task.status}` })
  }

  const now = new Date()
  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'running',
      startedAt: task.startedAt ?? now,
      leaseExpiresAt: new Date(now.getTime() + TASK_LEASE_SECONDS * 1000),
    },
  })

  await prisma.taskEvent.create({
    data: { taskId: task.id, type: 'started', message: `Started on ${device.name}` },
  })

  return { task: toWorkerTask(updated) }
})
