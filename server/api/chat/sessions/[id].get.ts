import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const sessionId = assertUuid(getRouterParam(event, 'id'), 'session id')

  const session = await prisma.chatSession.findFirst({
    where: { id: sessionId, userId: user.id },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  })
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Chat session not found' })
  }

  return { session }
})
