export default defineEventHandler(async () => {
  let database: 'connected' | 'unavailable' = 'connected'

  try {
    await prisma.$queryRaw`SELECT 1`
  }
  catch (error) {
    database = 'unavailable'
    console.error('[health] database check failed:', error)
  }

  return {
    status: 'ok',
    service: 'ai-hub',
    database,
    timestamp: new Date().toISOString(),
  }
})
