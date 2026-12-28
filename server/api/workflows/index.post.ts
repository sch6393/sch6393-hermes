import type { Prisma } from '@prisma/client'
import { createError, readBody } from 'h3'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await readBody(event)

  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'name (1-100 chars) is required' })
  }

  const definition = body?.definition
  const steps = parseWorkflowDefinition(definition)
  const description = typeof body?.description === 'string' ? body.description.slice(0, 500) : null

  try {
    const workflow = await prisma.workflow.create({
      data: {
        userId: user.id,
        name,
        description,
        definition: JSON.parse(JSON.stringify(definition)) as Prisma.InputJsonValue,
      },
    })
    await writeAudit({
      userId: user.id,
      actorType: 'user',
      actorId: user.id,
      action: 'workflow.created',
      targetType: 'workflow',
      targetId: workflow.id,
      metadata: { steps: steps.length },
    })
    return { workflow }
  }
  catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: 'A workflow with this name already exists' })
    }
    throw error
  }
})
