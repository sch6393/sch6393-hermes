import type { Workflow, WorkflowExecution } from '@prisma/client'
import { createError } from 'h3'

export interface WorkflowStep {
  name: string
  executor: string
  prompt: string
  priority: number
}

const MAX_STEPS = 20
const ACTIVE_TASK_STATUSES = ['pending', 'leased', 'running', 'retry']

export function parseWorkflowDefinition(definition: unknown): WorkflowStep[] {
  if (!definition || typeof definition !== 'object') {
    throw createError({ statusCode: 400, statusMessage: 'definition must be an object with a steps array' })
  }
  const steps = (definition as { steps?: unknown }).steps
  if (!Array.isArray(steps) || steps.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'definition.steps must be a non-empty array' })
  }
  if (steps.length > MAX_STEPS) {
    throw createError({ statusCode: 400, statusMessage: `definition.steps supports up to ${MAX_STEPS} steps` })
  }

  return steps.map((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      throw createError({ statusCode: 400, statusMessage: `steps[${index}] must be an object` })
    }
    const step = raw as Record<string, unknown>
    const name = typeof step.name === 'string' && step.name.trim()
      ? step.name.trim().slice(0, 200)
      : `Step ${index + 1}`
    const executor = typeof step.executor === 'string' ? step.executor.trim() : ''
    if (!executor) {
      throw createError({ statusCode: 400, statusMessage: `steps[${index}].executor is required` })
    }
    getTool(executor)
    const prompt = typeof step.prompt === 'string' ? step.prompt.slice(0, 4000) : ''
    const priority = typeof step.priority === 'number' && Number.isFinite(step.priority)
      ? Math.min(Math.max(Math.trunc(step.priority), 0), 10)
      : 0
    return { name, executor, prompt, priority }
  })
}

export async function startWorkflowExecution(userId: string, workflow: Workflow): Promise<WorkflowExecution> {
  parseWorkflowDefinition(workflow.definition)
  const execution = await prisma.workflowExecution.create({
    data: { workflowId: workflow.id, userId, status: 'pending' },
  })
  await writeAudit({
    userId,
    actorType: 'user',
    actorId: userId,
    action: 'workflow.execution.started',
    targetType: 'workflow_execution',
    targetId: execution.id,
    metadata: { workflowId: workflow.id },
  })
  return execution
}

async function finishExecution(
  execution: { id: string; userId: string },
  status: 'succeeded' | 'failed',
  errorMessage?: string,
  context?: unknown,
) {
  const updated = await prisma.workflowExecution.updateMany({
    where: { id: execution.id, status: { in: ['pending', 'running'] } },
    data: {
      status,
      finishedAt: new Date(),
      errorMessage: errorMessage?.slice(0, 4000) ?? null,
      ...(context === undefined ? {} : { context: JSON.parse(JSON.stringify(context)) }),
    },
  })

  if (updated.count > 0) {
    await writeAudit({
      userId: execution.userId,
      actorType: 'system',
      action: `workflow.execution.${status}`,
      targetType: 'workflow_execution',
      targetId: execution.id,
      metadata: errorMessage ? { error: errorMessage } : undefined,
    })
  }
}

export async function advanceWorkflowExecutions(): Promise<number> {
  const executions = await prisma.workflowExecution.findMany({
    where: { status: { in: ['pending', 'running'] } },
    include: {
      workflow: true,
      tasks: { orderBy: { createdAt: 'asc' } },
    },
    take: 20,
  })

  let advanced = 0

  for (const execution of executions) {
    let steps: WorkflowStep[]
    try {
      steps = parseWorkflowDefinition(execution.workflow.definition)
    }
    catch (error) {
      await finishExecution(execution, 'failed', error instanceof Error ? error.message : 'Invalid workflow definition')
      continue
    }

    const failedTask = execution.tasks.find(task => task.status === 'failed' || task.status === 'cancelled')
    if (failedTask) {
      const detail = failedTask.errorMessage ? `: ${failedTask.errorMessage}` : ''
      await finishExecution(execution, 'failed', `Step "${failedTask.title}" ${failedTask.status}${detail}`)
      continue
    }

    if (execution.tasks.some(task => ACTIVE_TASK_STATUSES.includes(task.status))) {
      if (execution.status === 'pending') {
        await prisma.workflowExecution.update({
          where: { id: execution.id },
          data: { status: 'running', startedAt: execution.startedAt ?? new Date() },
        })
      }
      continue
    }

    if (execution.tasks.length >= steps.length) {
      await finishExecution(execution, 'succeeded', undefined, {
        results: execution.tasks.map(task => ({ title: task.title, status: task.status, result: task.result })),
      })
      advanced++
      continue
    }

    const nextStep = steps[execution.tasks.length]!
    const tool = getTool(nextStep.executor)

    await prisma.$transaction(async (tx) => {
      await tx.workflowExecution.update({
        where: { id: execution.id },
        data: { status: 'running', startedAt: execution.startedAt ?? new Date() },
      })
      const task = await tx.task.create({
        data: {
          userId: execution.userId,
          workflowExecutionId: execution.id,
          title: nextStep.name,
          input: { executor: nextStep.executor, prompt: nextStep.prompt, workflowExecutionId: execution.id },
          requiredCapabilities: tool.requiredCapabilities,
          priority: nextStep.priority,
        },
      })
      await tx.taskEvent.create({
        data: {
          taskId: task.id,
          type: 'workflow_step',
          message: `Created by workflow execution ${execution.id} (step ${execution.tasks.length + 1}/${steps.length})`,
        },
      })
    })
    advanced++
  }

  return advanced
}
