export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  try {
    const endpoint = await resolveAiEndpoint({ userId: user.id })
    const parsed = new URL(endpoint.baseUrl)
    return {
      configured: true,
      source: endpoint.providerId ? 'user' : 'env',
      provider: endpoint.provider,
      model: endpoint.model,
      baseUrl: `${parsed.protocol}//${parsed.host}`,
    }
  }
  catch (error) {
    return {
      configured: false,
      source: null,
      provider: process.env.AI_PROVIDER || null,
      model: null,
      baseUrl: null,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})
