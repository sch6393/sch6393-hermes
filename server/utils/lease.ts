import { retryBackoffSeconds } from './tasks'

export const LEASE_REAPER_INTERVAL_MS = 15_000

export async function reapExpiredLeases(): Promise<number> {
  const expired = await prisma.task.findMany({
    where: {
      status: { in: ['leased', 'running'] },
      leaseExpiresAt: { lt: new Date() },
    },
    select: { id: true, attempt: true, maxAttempts: true },
    take: 100,
  })

  let reaped = 0

  for (const task of expired) {
    if (task.attempt < task.maxAttempts) {
      const backoffSeconds = retryBackoffSeconds(task.attempt)
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.task.updateMany({
          where: { id: task.id, status: { in: ['leased', 'running'] } },
          data: {
            status: 'retry',
            workerDeviceId: null,
            leaseExpiresAt: null,
            scheduledAt: new Date(Date.now() + backoffSeconds * 1000),
            errorMessage: 'Worker lease expired',
          },
        })
        if (result.count > 0) {
          await tx.taskEvent.create({
            data: {
              taskId: task.id,
              type: 'lease_expired',
              message: `Lease expired; retry scheduled in ${backoffSeconds}s (attempt ${task.attempt}/${task.maxAttempts})`,
            },
          })
        }
        return result.count
      })
      reaped += updated
    }
    else {
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.task.updateMany({
          where: { id: task.id, status: { in: ['leased', 'running'] } },
          data: {
            status: 'failed',
            leaseExpiresAt: null,
            finishedAt: new Date(),
            errorMessage: 'Worker lease expired; max attempts reached',
          },
        })
        if (result.count > 0) {
          await tx.taskEvent.create({
            data: {
              taskId: task.id,
              type: 'lease_expired',
              message: 'Lease expired; max attempts reached',
            },
          })
        }
        return result.count
      })
      reaped += updated
    }
  }

  return reaped
}
