import type { Prisma } from '@prisma/client'
import { createError, getRouterParam, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const taskId = assertUuid(getRouterParam(event, 'id'), 'task id')
  const body = await readBody(event).catch(() => null)
  const task = await findTaskForWorker(taskId, device)

  // Idempotent: a retried completion for an already-succeeded task returns success.
  if (task.status === 'succeeded') {
    return { task: toWorkerTask(task), idempotent: true }
  }
  if (task.status === 'cancelled') {
    return { task: toWorkerTask(task), ignored: true }
  }
  if (task.status !== 'running' && task.status !== 'leased') {
    throw createError({ statusCode: 409, statusMessage: `Task is ${task.status}` })
  }

  const result = body?.result

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status: 'succeeded',
      result: result === undefined || result === null ? undefined : (result as Prisma.InputJsonValue),
      finishedAt: new Date(),
      leaseExpiresAt: null,
      errorMessage: null,
    },
  })

  await prisma.taskEvent.create({
    data: { taskId: task.id, type: 'succeeded', message: `Completed on ${device.name}` },
  })

  return { task: toWorkerTask(updated) }
})
