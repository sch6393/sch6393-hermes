import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const layerId = assertUuid(getRouterParam(event, 'id'), 'layer id')

  const result = await prisma.userLayer.deleteMany({ where: { id: layerId, userId: user.id } })
  if (result.count === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Layer not found' })
  }

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'layer.deleted',
    targetType: 'user_layer',
    targetId: layerId,
  })

  return { ok: true }
})
