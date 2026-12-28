export default defineEventHandler(async (event) => {
  await requireUser(event)

  try {
    const config = resolveAiConfig()
    return {
      configured: true,
      provider: config.provider,
      model: config.model,
      baseUrl: `${new URL(config.baseUrl).protocol}//${new URL(config.baseUrl).host}`,
    }
  }
  catch (error) {
    return {
      configured: false,
      provider: process.env.AI_PROVIDER || null,
      model: null,
      baseUrl: null,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})
