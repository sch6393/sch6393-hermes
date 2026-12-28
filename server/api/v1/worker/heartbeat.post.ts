import { readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const body = await readBody(event).catch(() => null)

  const capabilities = Array.isArray(body?.capabilities)
    ? body.capabilities.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0)
    : undefined

  await prisma.workerDevice.update({
    where: { id: device.id },
    data: {
      lastHeartbeatAt: new Date(),
      ...(capabilities ? { capabilities } : {}),
    },
  })

  return {
    serverTime: new Date().toISOString(),
    heartbeatIntervalSeconds: WORKER_HEARTBEAT_SECONDS,
    leaseSeconds: TASK_LEASE_SECONDS,
  }
})
