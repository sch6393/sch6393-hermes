import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')
  const task = await findTaskForWorker(taskId, device)

  if (task.status !== 'leased' && task.status !== 'running') {
    return { status: task.status, leaseExpiresAt: task.leaseExpiresAt }
  }

  const leaseExpiresAt = new Date(Date.now() + TASK_LEASE_SECONDS * 1000)
  const updated = await prisma.task.updateMany({
    where: { id: task.id, status: { in: ['leased', 'running'] } },
    data: { leaseExpiresAt },
  })

  if (updated.count === 0) {
    const current = await prisma.task.findUnique({ where: { id: task.id } })
    if (!current) {
      throw createError({ statusCode: 404, statusMessage: 'Task not found for this worker' })
    }
    return { status: current.status, leaseExpiresAt: current.leaseExpiresAt }
  }

  return { status: task.status, leaseExpiresAt }
})
