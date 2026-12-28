import { readBody } from 'h3'

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export default defineEventHandler(async (event) => {
  const { device } = await requireWorker(event)
  const body = await readBody(event).catch(() => null)

  const requestedWait = Number(body?.waitSeconds ?? CLAIM_MAX_WAIT_SECONDS)
  const waitSeconds = Math.min(Math.max(Number.isFinite(requestedWait) ? requestedWait : 0, 0), CLAIM_MAX_WAIT_SECONDS)
  const deadline = Date.now() + waitSeconds * 1000

  const requestedCapabilities: string[] | null = Array.isArray(body?.capabilities)
    ? body.capabilities.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0)
    : null

  const capabilities = requestedCapabilities
    ? device.capabilities.filter(capability => requestedCapabilities.includes(capability))
    : device.capabilities

  while (true) {
    const task = await claimNextTask(device, capabilities)
    if (task) {
      return { task: toWorkerTask(task) }
    }

    if (Date.now() >= deadline) {
      return { task: null }
    }

    await sleep(500)
  }
})
