import { Cron } from 'croner'
import { createError } from 'h3'

export function computeNextRun(cronExpression: string, timezone: string, from = new Date()): Date | null {
  try {
    const job = new Cron(cronExpression, { timezone })
    return job.nextRun(from)
  }
  catch (error) {
    throw createError({
      statusCode: 400,
      statusMessage: `Invalid cron expression or timezone: ${error instanceof Error ? error.message : String(error)}`,
    })
  }
}

export async function processDueSchedules(): Promise<number> {
  const due = await prisma.schedule.findMany({
    where: { enabled: true, nextRunAt: { lte: new Date() } },
    take: 20,
  })

  let processed = 0

  for (const schedule of due) {
    let nextRunAt: Date | null = null
    try {
      nextRunAt = computeNextRun(schedule.cronExpression, schedule.timezone)
    }
    catch {
      nextRunAt = null
    }

    try {
      if (schedule.workflowId) {
        const workflow = await prisma.workflow.findFirst({
          where: { id: schedule.workflowId, userId: schedule.userId, enabled: true },
        })
        if (!workflow) {
          throw new Error('workflow not found or disabled')
        }
        await startWorkflowExecution(schedule.userId, workflow)
      }
      else if (schedule.taskTemplate) {
        const template = schedule.taskTemplate as {
          title?: unknown
          input?: unknown
          requiredCapabilities?: unknown
          priority?: unknown
        }
        const title = typeof template.title === 'string' && template.title.trim()
          ? template.title.trim().slice(0, 200)
          : schedule.name
        const input = template.input && typeof template.input === 'object' ? template.input : {}
        const requiredCapabilities = Array.isArray(template.requiredCapabilities)
          ? template.requiredCapabilities.filter((capability): capability is string => typeof capability === 'string' && capability.length > 0)
          : []
        const priority = typeof template.priority === 'number' && Number.isFinite(template.priority)
          ? Math.min(Math.max(Math.trunc(template.priority), 0), 10)
          : 0

        const task = await prisma.task.create({
          data: {
            userId: schedule.userId,
            title,
            input: JSON.parse(JSON.stringify(input)),
            requiredCapabilities,
            priority,
          },
        })
        await prisma.taskEvent.create({
          data: { taskId: task.id, type: 'scheduled', message: `Created by schedule "${schedule.name}"` },
        })
      }
      else {
        throw new Error('schedule has neither workflowId nor taskTemplate')
      }

      await prisma.schedule.update({
        where: { id: schedule.id },
        data: { lastRunAt: new Date(), nextRunAt },
      })
      await writeAudit({
        userId: schedule.userId,
        actorType: 'system',
        action: 'schedule.triggered',
        targetType: 'schedule',
        targetId: schedule.id,
        metadata: { schedule: schedule.name },
      })
      processed++
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[scheduler] schedule ${schedule.id} failed:`, message)
      await prisma.schedule.update({
        where: { id: schedule.id },
        data: { lastRunAt: new Date(), nextRunAt },
      })
      await writeAudit({
        userId: schedule.userId,
        actorType: 'system',
        action: 'schedule.failed',
        targetType: 'schedule',
        targetId: schedule.id,
        metadata: { error: message },
      })
    }
  }

  return processed
}
