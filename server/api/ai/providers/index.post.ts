import { createError, readBody } from 'h3'

/** Provider 생성/수정 (+ 모델 추가, 기본 모델 지정). apiKey는 암호화해 저장한다. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)

  const id = typeof body?.id === 'string' && body.id ? assertUuid(body.id, 'provider id') : null
  const existing = id ? await prisma.aiProvider.findFirst({ where: { id, userId: user.id } }) : null
  if (id && !existing) {
    throw createError({ statusCode: 404, statusMessage: 'AI provider not found' })
  }

  const kind = existing && body?.kind === undefined ? existing.kind : String(body?.kind ?? 'openai-compatible')
  if (kind !== 'openai-compatible' && kind !== 'anthropic') {
    throw createError({ statusCode: 400, statusMessage: 'kind must be openai-compatible or anthropic' })
  }

  const rawName = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : existing?.name
  const name = rawName ? rawName.slice(0, 50) : ''
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'name is required' })
  }

  const rawBaseUrl = typeof body?.baseUrl === 'string' ? body.baseUrl.trim() : existing?.baseUrl
  const baseUrl = rawBaseUrl ? rawBaseUrl.replace(/\/+$/, '') : ''
  if (!baseUrl) {
    throw createError({ statusCode: 400, statusMessage: 'baseUrl is required' })
  }
  try {
    const parsed = new URL(baseUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol')
  }
  catch {
    throw createError({ statusCode: 400, statusMessage: 'baseUrl must be a valid http(s) URL' })
  }

  const enabled = typeof body?.enabled === 'boolean' ? body.enabled : existing?.enabled ?? true

  let apiKeyEncrypted = existing?.apiKeyEncrypted ?? null
  let keyHint = existing?.keyHint ?? null
  if (typeof body?.apiKey === 'string' && body.apiKey.trim()) {
    const plain = body.apiKey.trim()
    apiKeyEncrypted = encryptSecret(plain)
    keyHint = secretHint(plain)
  }
  const secretRef = typeof body?.secretRef === 'string' && body.secretRef.trim()
    ? body.secretRef.trim()
    : existing?.secretRef ?? null
  if (!apiKeyEncrypted && !secretRef) {
    throw createError({ statusCode: 400, statusMessage: 'apiKey is required' })
  }

  const model = typeof body?.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 200) : null
  const makeDefault = body?.makeDefault === true

  let saved
  try {
    saved = await prisma.$transaction(async (tx) => {
      const savedProvider = existing
        ? await tx.aiProvider.update({
            where: { id: existing.id },
            data: { name, kind, baseUrl, secretRef, apiKeyEncrypted, keyHint, enabled },
          })
        : await tx.aiProvider.create({
            data: { userId: user.id, name, kind, baseUrl, secretRef, apiKeyEncrypted, keyHint, enabled },
          })

      if (model) {
        const existingModel = await tx.aiModelConfig.findUnique({
          where: { providerId_model: { providerId: savedProvider.id, model } },
        })
        if (existingModel) {
          await tx.aiModelConfig.update({
            where: { id: existingModel.id },
            data: { enabled: true, ...(makeDefault ? { isDefault: true } : {}) },
          })
        }
        else {
          const userHasDefault = await tx.aiModelConfig.findFirst({
            where: { isDefault: true, provider: { userId: user.id } },
            select: { id: true },
          })
          await tx.aiModelConfig.create({
            data: { providerId: savedProvider.id, model, enabled: true, isDefault: makeDefault || !userHasDefault },
          })
        }
        if (makeDefault) {
          await tx.aiModelConfig.updateMany({
            where: { provider: { userId: user.id }, NOT: { providerId: savedProvider.id, model } },
            data: { isDefault: false },
          })
        }
      }

      return savedProvider
    })
  }
  catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: `Provider "${name}" already exists` })
    }
    throw error
  }

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'ai.provider.saved',
    targetType: 'ai_provider',
    targetId: saved.id,
    metadata: { name, kind, hasKey: !!apiKeyEncrypted, model },
  })

  await syncUserHermesProfileQuietly(user.id)

  const full = await prisma.aiProvider.findUniqueOrThrow({ where: { id: saved.id }, include: { modelConfigs: true } })
  return { provider: toPublicProvider(full) }
})
