import { createError, getRouterParam, readBody } from 'h3'

/** 해당 Provider의 모델을 사용자 기본 모델로 지정한다(없으면 모델을 추가). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const providerId = assertUuid(getRouterParam(event, 'id'), 'provider id')
  const body = await readBody(event)
  const model = typeof body?.model === 'string' ? body.model.trim().slice(0, 200) : ''
  if (!model) {
    throw createError({ statusCode: 400, statusMessage: 'model is required' })
  }

  const provider = await prisma.aiProvider.findFirst({ where: { id: providerId, userId: user.id } })
  if (!provider) {
    throw createError({ statusCode: 404, statusMessage: 'AI provider not found' })
  }

  await prisma.$transaction(async (tx) => {
    const existingModel = await tx.aiModelConfig.findUnique({
      where: { providerId_model: { providerId: provider.id, model } },
    })
    const target = existingModel
      ? await tx.aiModelConfig.update({ where: { id: existingModel.id }, data: { enabled: true, isDefault: true } })
      : await tx.aiModelConfig.create({ data: { providerId: provider.id, model, enabled: true, isDefault: true } })

    await tx.aiModelConfig.updateMany({
      where: { provider: { userId: user.id }, id: { not: target.id } },
      data: { isDefault: false },
    })
  })

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'ai.model.default',
    targetType: 'ai_provider',
    targetId: provider.id,
    metadata: { provider: provider.name, model },
  })

  const full = await prisma.aiProvider.findUniqueOrThrow({
    where: { id: provider.id },
    include: { modelConfigs: { orderBy: { createdAt: 'asc' } } },
  })
  return { provider: toPublicProvider(full) }
})
