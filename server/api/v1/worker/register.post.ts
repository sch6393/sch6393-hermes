import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)

  verifyRegistrationToken(typeof body?.registrationToken === 'string' ? body.registrationToken : '')

  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'name (1-100 chars) is required' })
  }

  const capabilities = Array.isArray(body?.capabilities)
    ? body.capabilities.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0)
    : []

  const optionalString = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : null)

  const ownerEmail = process.env.WORKER_OWNER_EMAIL?.trim()
  const owner = ownerEmail
    ? await prisma.user.findUnique({ where: { email: ownerEmail } })
    : await prisma.user.findFirst({ where: { role: 'admin' }, orderBy: { createdAt: 'asc' } })

  if (!owner) {
    throw createError({
      statusCode: 409,
      statusMessage: 'No owner user found. Sign in to the dashboard once or set WORKER_OWNER_EMAIL.',
    })
  }

  const { token, hash, prefix } = generateWorkerToken()
  const now = new Date()

  const device = await prisma.$transaction(async (tx) => {
    const device = await tx.workerDevice.upsert({
      where: { userId_name: { userId: owner.id, name } },
      update: {
        hostname: optionalString(body?.hostname),
        os: optionalString(body?.os),
        arch: optionalString(body?.arch),
        capabilities,
        hermesVersion: optionalString(body?.hermesVersion),
        lastHeartbeatAt: now,
        revokedAt: null,
      },
      create: {
        userId: owner.id,
        name,
        hostname: optionalString(body?.hostname),
        os: optionalString(body?.os),
        arch: optionalString(body?.arch),
        capabilities,
        hermesVersion: optionalString(body?.hermesVersion),
        lastHeartbeatAt: now,
      },
    })

    await tx.workerToken.create({
      data: { deviceId: device.id, tokenHash: hash, tokenPrefix: prefix },
    })

    return device
  })

  return {
    device: toPublicDevice(device),
    workerToken: token,
    heartbeatIntervalSeconds: WORKER_HEARTBEAT_SECONDS,
    leaseSeconds: TASK_LEASE_SECONDS,
  }
})
