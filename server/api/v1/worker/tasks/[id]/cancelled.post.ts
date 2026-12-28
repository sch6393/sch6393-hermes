import { getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')
  const task = await findTaskForWorker(taskId, device)

  if (task.status === 'cancelled') {
    return { task: toWorkerTask(task), idempotent: true }
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'cancelled',
      finishedAt: task.finishedAt ?? new Date(),
      leaseExpiresAt: null,
    },
  })

  await prisma.taskEvent.create({
    data: { taskId: task.id, type: 'cancelled', message: `Cancellation acknowledged by ${device.name}` },
  })

  return { task: toWorkerTask(updated) }
})
