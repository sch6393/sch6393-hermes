import { createError, readBody } from 'h3'

/** 사용자 레이어(페르소나/지식) 생성/수정. enabled 레이어가 AI 프롬프트에 주입된다. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)

  const id = typeof body?.id === 'string' && body.id ? assertUuid(body.id, 'layer id') : null
  const existing = id ? await prisma.userLayer.findFirst({ where: { id, userId: user.id } }) : null
  if (id && !existing) {
    throw createError({ statusCode: 404, statusMessage: 'Layer not found' })
  }

  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 50) : ''
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'name (1-50 chars) is required' })
  }

  const content = typeof body?.content === 'string' ? body.content.slice(0, 20000) : ''
  if (!content.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'content is required' })
  }

  const enabled = typeof body?.enabled === 'boolean' ? body.enabled : existing?.enabled ?? true

  try {
    const layer = existing
      ? await prisma.userLayer.update({ where: { id: existing.id }, data: { name, content, enabled } })
      : await prisma.userLayer.create({ data: { userId: user.id, name, content, enabled } })

    await writeAudit({
      userId: user.id,
      actorType: 'user',
      actorId: user.id,
      action: existing ? 'layer.updated' : 'layer.created',
      targetType: 'user_layer',
      targetId: layer.id,
      metadata: { name, enabled },
    })

    return { layer }
  }
  catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: `Layer "${name}" already exists` })
    }
    throw error
  }
})
