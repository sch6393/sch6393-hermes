import type { Task, WorkerDevice } from '@prisma/client'
import { createError } from 'h3'
import { TASK_LEASE_SECONDS } from './worker-tokens'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function assertUuid(value: string | undefined, label = 'id'): string {
  if (!value || !UUID_PATTERN.test(value)) {
    throw createError({ statusCode: 400, statusMessage: `Invalid ${label}` })
  }
  return value
}

export function retryBackoffSeconds(attempt: number): number {
  return Math.min(300, 5 * 2 ** Math.max(0, attempt - 1))
}

export function toWorkerTask(task: Task) {
  return {
    id: task.id,
    title: task.title,
    input: task.input,
    status: task.status,
    attempt: task.attempt,
    maxAttempts: task.maxAttempts,
    requiredCapabilities: task.requiredCapabilities,
    leaseExpiresAt: task.leaseExpiresAt,
  }
}

export async function claimNextTask(device: WorkerDevice, capabilities: string[]): Promise<Task | null> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM tasks
      WHERE user_id = ${device.userId}::uuid
        AND status IN ('pending', 'retry')
        AND (scheduled_at IS NULL OR scheduled_at <= now())
        AND required_capabilities <@ string_to_array(${capabilities.join(',')}, ',')::text[]
      ORDER BY priority DESC, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `

    const row = rows[0]
    if (!row) return null

    const task = await tx.task.update({
      where: { id: row.id },
      data: {
        status: 'leased',
        workerDeviceId: device.id,
        attempt: { increment: 1 },
        leaseExpiresAt: new Date(Date.now() + TASK_LEASE_SECONDS * 1000),
        scheduledAt: null,
      },
    })

    await tx.taskEvent.create({
      data: {
        taskId: task.id,
        type: 'leased',
        message: `Leased to ${device.name} (attempt ${task.attempt})`,
        data: { workerDeviceId: device.id },
      },
    })

    return task
  })
}

export async function findTaskForWorker(taskId: string, device: WorkerDevice): Promise<Task> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, workerDeviceId: device.id, userId: device.userId },
  })
  if (!task) {
    throw createError({ statusCode: 404, statusMessage: 'Task not found for this worker' })
  }
  return task
}
