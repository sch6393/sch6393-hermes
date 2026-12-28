import { createError, getRouterParam, readBody } from 'h3'

const BASE_SYSTEM_PROMPT = '당신은 AI Hub의 채팅 어시스턴트다. 사용자의 질문에 정확하고 간결하게 답한다.'
const HISTORY_LIMIT = 30

/** 채팅 메시지 1건 전송: 사용자 메시지 저장 → AI 호출 → 어시스턴트 메시지 저장. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const sessionId = assertUuid(getRouterParam(event, 'id'), 'session id')
  const body = await readBody(event)

  const content = typeof body?.content === 'string' ? body.content.trim() : ''
  if (!content || content.length > 8000) {
    throw createError({ statusCode: 400, statusMessage: 'content (1-8000 chars) is required' })
  }

  const providerId = typeof body?.providerId === 'string' && body.providerId
    ? assertUuid(body.providerId, 'provider id')
    : undefined
  const model = typeof body?.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 200) : undefined

  const session = await prisma.chatSession.findFirst({ where: { id: sessionId, userId: user.id } })
  if (!session) {
    throw createError({ statusCode: 404, statusMessage: 'Chat session not found' })
  }

  await prisma.chatMessage.create({ data: { sessionId: session.id, role: 'user', content } })

  const history = await prisma.chatMessage.findMany({
    where: { sessionId: session.id, errorMessage: null },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_LIMIT,
    select: { role: true, content: true },
  })

  const layersText = await getEnabledLayersText(user.id)
  const messages = [
    { role: 'system' as const, content: [BASE_SYSTEM_PROMPT, layersText].filter(Boolean).join('\n\n') },
    ...history.reverse().map(message => ({
      role: (message.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
      content: message.content,
    })),
  ]

  const startedAt = Date.now()
  const result = await chatCompletion(messages, { userId: user.id, providerId, model })

  const assistantMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      role: 'assistant',
      content: result.content,
      providerName: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: Date.now() - startedAt,
    },
  })

  const needsTitle = session.title === '새 대화'
  const updatedSession = await prisma.chatSession.update({
    where: { id: session.id },
    data: {
      ...(needsTitle ? { title: content.slice(0, 40) } : {}),
      updatedAt: new Date(),
    },
  })

  return { message: assistantMessage, session: updatedSession }
})
