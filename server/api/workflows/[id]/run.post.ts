import { createError, getRouterParam } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const workflowId = assertUuid(getRouterParam(event, 'id'), 'workflow id')

  const workflow = await prisma.workflow.findFirst({
    where: { id: workflowId, userId: user.id },
  })
  if (!workflow) {
    throw createError({ statusCode: 404, statusMessage: 'Workflow not found' })
  }
  if (!workflow.enabled) {
    throw createError({ statusCode: 409, statusMessage: 'Workflow is disabled' })
  }

  const execution = await startWorkflowExecution(user.id, workflow)
  return { execution }
})
