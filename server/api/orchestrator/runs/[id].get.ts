import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const runId = assertUuid(getRouterParam(event, 'id'), 'run id')

  const run = await prisma.orchestratorRun.findFirst({
    where: { id: runId, userId: user.id },
    include: {
      tasks: {
        orderBy: { createdAt: 'asc' },
        include: { workerDevice: { select: { id: true, name: true } } },
      },
    },
  })

  if (!run) {
    throw createError({ statusCode: 404, statusMessage: 'Orchestrator run not found' })
  }

  return { run }
})
