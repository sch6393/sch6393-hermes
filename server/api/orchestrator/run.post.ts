import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)
  const request = typeof body?.request === 'string' ? body.request.trim() : ''

  if (!request || request.length > 4000) {
    throw createError({ statusCode: 400, statusMessage: 'request (1-4000 chars) is required' })
  }

  const run = await startOrchestratorRun(user, request)
  return { run }
})
