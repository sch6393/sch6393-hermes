import type { H3Event } from 'h3'
import type { WorkerDevice } from '@prisma/client'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createError, getHeader } from 'h3'

export const WORKER_HEARTBEAT_SECONDS = 20
export const TASK_LEASE_SECONDS = 90
export const CLAIM_MAX_WAIT_SECONDS = 20
export const WORKER_OFFLINE_SECONDS = 60

function getPepper(): string {
  const value = process.env.WORKER_TOKEN_PEPPER
  if (!value) {
    throw createError({ statusCode: 500, statusMessage: 'WORKER_TOKEN_PEPPER is not configured' })
  }
  return value
}

export function hashWorkerToken(token: string): string {
  return createHash('sha256').update(`${getPepper()}:${token}`).digest('hex')
}

export function generateWorkerToken(): { token: string; hash: string; prefix: string } {
  const token = `wkr_${randomBytes(32).toString('hex')}`
  return { token, hash: hashWorkerToken(token), prefix: token.slice(0, 12) }
}

export function verifyRegistrationToken(provided: string) {
  const expected = process.env.WORKER_REGISTRATION_TOKEN
  if (!expected) {
    throw createError({ statusCode: 500, statusMessage: 'WORKER_REGISTRATION_TOKEN is not configured' })
  }

  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid registration token' })
  }
}

export async function requireWorker(event: H3Event): Promise<{ device: WorkerDevice; tokenId: string }> {
  const header = getHeader(event, 'authorization')
  if (!header?.startsWith('Bearer ')) {
    throw createError({ statusCode: 401, statusMessage: 'Missing worker token' })
  }

  const record = await prisma.workerToken.findUnique({
    where: { tokenHash: hashWorkerToken(header.slice(7)) },
    include: { device: true },
  })

  if (!record || record.revokedAt || record.device.revokedAt) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid worker token' })
  }
  if (record.expiresAt && record.expiresAt <= new Date()) {
    throw createError({ statusCode: 401, statusMessage: 'Worker token expired' })
  }

  await prisma.workerToken.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  })

  return { device: record.device, tokenId: record.id }
}

export function isWorkerOnline(device: Pick<WorkerDevice, 'lastHeartbeatAt' | 'revokedAt'>): boolean {
  if (device.revokedAt) return false
  if (!device.lastHeartbeatAt) return false
  return Date.now() - device.lastHeartbeatAt.getTime() <= WORKER_OFFLINE_SECONDS * 1000
}

export function toPublicDevice(device: WorkerDevice) {
  return {
    id: device.id,
    name: device.name,
    hostname: device.hostname,
    os: device.os,
    arch: device.arch,
    capabilities: device.capabilities,
    hermesVersion: device.hermesVersion,
    lastHeartbeatAt: device.lastHeartbeatAt,
    online: isWorkerOnline(device),
    createdAt: device.createdAt,
  }
}
