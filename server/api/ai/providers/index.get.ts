export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const providers = await prisma.aiProvider.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
    include: { modelConfigs: { orderBy: { createdAt: 'asc' } } },
  })

  return {
    presets: PROVIDER_PRESETS,
    providers: providers.map(toPublicProvider),
  }
})
