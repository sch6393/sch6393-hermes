import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const workflowId = assertUuid(getRouterParam(event, 'id'), 'workflow id')

  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId: user.id },
    include: {
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          tasks: {
            orderBy: { createdAt: 'asc' },
            include: { workerDevice: { select: { id: true, name: true } } },
          },
        },
      },
    },
  })

  if (!workflow) {
    throw createError({ statusCode: 404, statusMessage: 'Workflow not found' })
  }

  return { workflow }
})
