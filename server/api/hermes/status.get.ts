export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const management = hermesManagementEnabled()
  const routing = hermesRoutingEnabled()
  const profile = await prisma.hermesProfile.findUnique({ where: { userId: user.id } })
  const providers = await prisma.aiProvider.findMany({ where: { userId: user.id, enabled: true } })

  return {
    configured: management,
    routing,
    apiBaseUrl: hermesApiBase(),
    dashboardUrl: hermesDashboardBase(),
    profile: profile
      ? { name: profile.profileName, syncedAt: profile.syncedAt, syncError: profile.syncError }
      : null,
    providers: providers.map(provider => ({ name: provider.name, hermesProvider: hermesProviderFor(provider)?.slug ?? null })),
  }
})
