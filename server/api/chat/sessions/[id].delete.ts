import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const sessionId = assertUuid(getRouterParam(event, 'id'), 'session id')

  const result = await prisma.chatSession.deleteMany({ where: { id: sessionId, userId: user.id } })
  if (result.count === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Chat session not found' })
  }

  return { ok: true }
})
