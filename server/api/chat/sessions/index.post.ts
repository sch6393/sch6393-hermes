import { readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event).catch(() => null)
  const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 100) : '새 대화'

  const session = await prisma.chatSession.create({ data: { userId: user.id, title } })
  return { session }
})
