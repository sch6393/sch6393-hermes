import { getRouterParam, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')
  const body = await readBody(event).catch(() => null)
  const task = await findTaskForWorker(taskId, device)

  if (task.status === 'succeeded' || task.status === 'failed' || task.status === 'cancelled') {
    return { task: toWorkerTask(task), ignored: true }
  }

  const errorMessage = String(body?.error ?? 'Worker reported failure').slice(0, 4000)
  const retryable = body?.retryable !== false

  if (retryable && task.attempt < task.maxAttempts) {
    const backoffSeconds = retryBackoffSeconds(task.attempt)
    const updated = await prisma.task.update({
      where: { id: task.id },
      data: {
        status: 'retry',
        errorMessage,
        workerDeviceId: null,
        leaseExpiresAt: null,
        scheduledAt: new Date(Date.now() + backoffSeconds * 1000),
      },
    })

    await prisma.taskEvent.create({
      data: {
        taskId: task.id,
        type: 'retry',
        message: `Failed on ${device.name}; retry scheduled in ${backoffSeconds}s (attempt ${task.attempt}/${task.maxAttempts})`,
        data: { error: errorMessage },
      },
    })

    return { task: toWorkerTask(updated), retryScheduledAt: updated.scheduledAt }
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'failed',
      errorMessage,
      finishedAt: new Date(),
      leaseExpiresAt: null,
    },
  })

  await prisma.taskEvent.create({
    data: {
      taskId: task.id,
      type: 'failed',
      message: `Failed on ${device.name} (attempt ${task.attempt}/${task.maxAttempts})`,
      data: { error: errorMessage },
    },
  })

  return { task: toWorkerTask(updated) }
})
