import type { Prisma } from '@prisma/client'
import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)

  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'title (1-200 chars) is required' })
  }

  const input = body?.input && typeof body.input === 'object' && !Array.isArray(body.input)
    ? body.input as Prisma.InputJsonValue
    : {}

  const priority = Number.isInteger(body?.priority) ? Math.trunc(body.priority) : 0
  const maxAttempts = Number.isInteger(body?.maxAttempts)
    ? Math.min(Math.max(Math.trunc(body.maxAttempts), 1), 10)
    : 3

  const requiredCapabilities = Array.isArray(body?.requiredCapabilities)
    ? body.requiredCapabilities.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0)
    : []

  const idempotencyKey = typeof body?.idempotencyKey === 'string' && body.idempotencyKey.length > 0
    ? body.idempotencyKey
    : null

  let agentId: string | null = null
  if (body?.agentId !== undefined && body.agentId !== null) {
    agentId = assertUuid(String(body.agentId), 'agent id')
    const agent = await prisma.agent.findFirst({ where: { id: agentId, userId: user.id } })
    if (!agent) {
      throw createError({ statusCode: 400, statusMessage: 'Unknown agent' })
    }
  }

  let scheduledAt: Date | null = null
  if (body?.scheduledAt !== undefined && body.scheduledAt !== null) {
    const parsed = new Date(body.scheduledAt)
    if (Number.isNaN(parsed.getTime())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid scheduledAt' })
    }
    scheduledAt = parsed
  }

  if (idempotencyKey) {
    const existing = await prisma.task.findUnique({ where: { idempotencyKey } })
    if (existing) {
      if (existing.userId !== user.id) {
        throw createError({ statusCode: 409, statusMessage: 'Idempotency key already used' })
      }
      return { task: existing, idempotent: true }
    }
  }

  const task = await prisma.$transaction(async (tx) => {
    const task = await tx.task.create({
      data: {
        userId: user.id,
        agentId,
        title,
        input,
        priority,
        maxAttempts,
        requiredCapabilities,
        idempotencyKey,
        scheduledAt,
      },
    })
    await tx.taskEvent.create({
      data: { taskId: task.id, type: 'created', message: `Created by ${user.email}` },
    })
    return task
  })

  return { task }
})
