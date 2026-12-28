import type { OrchestratorRun, Task, User } from '@prisma/client'
import type { Prisma } from '@prisma/client'
import { createError } from 'h3'

export interface PlannedTask {
  title: string
  executor: string
  prompt: string
  priority: number
}

export interface OrchestratorPlan {
  summary: string
  tasks: PlannedTask[]
}

const MAX_PLAN_TASKS = 10
const ACTIVE_TASK_STATUSES = ['pending', 'leased', 'running', 'retry']

function buildPlanSystemPrompt(layersText: string): string {
  return [
    '당신은 AI Hub의 Main Agent다. 사용자의 자연어 요청을 분석해 작업 계획을 세운다.',
    '',
    '사용 가능한 도구(tasks[].executor 값):',
    toolCatalogText(),
    '',
    '규칙:',
    '- 응답은 JSON 객체 하나만 출력한다. 설명 문장이나 코드 펜스를 붙이지 않는다.',
    '- 형식: {"summary": "<짧은 요약>", "tasks": [{"title": "<작업 제목>", "executor": "<도구 이름>", "prompt": "<도구에 전달할 입력>", "priority": <0-10 정수>}]}',
    `- tasks는 최대 ${MAX_PLAN_TASKS}개. 단순한 요청이면 1개로 충분하다.`,
    '- 목록에 없는 executor는 사용하지 않는다.',
    ...(layersText ? ['', layersText] : []),
  ].join('\n')
}

const ANALYSIS_SYSTEM_PROMPT = [
  '당신은 AI Hub의 Main Agent다.',
  '도구 실행 결과(JSON)를 분석해 사용자 요청에 대한 최종 결과를 한국어로 간결하게 보고한다.',
  '실패한 작업이 있으면 원인과 함께 분명히 알린다.',
].join('\n')

export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = (fenced ? fenced[1] : text).trim()

  try {
    return JSON.parse(body)
  }
  catch {
    // fall through to brace extraction
  }

  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return JSON.parse(body.slice(start, end + 1))
  }
  throw new Error('AI response does not contain a JSON object')
}

export function parsePlan(raw: unknown): OrchestratorPlan {
  if (!raw || typeof raw !== 'object') {
    throw new Error('plan must be an object')
  }
  const record = raw as { summary?: unknown; tasks?: unknown }
  const summary = typeof record.summary === 'string' ? record.summary.slice(0, 1000) : ''

  if (!Array.isArray(record.tasks) || record.tasks.length === 0) {
    throw new Error('plan.tasks must be a non-empty array')
  }

  const tasks: PlannedTask[] = []
  for (const item of record.tasks.slice(0, MAX_PLAN_TASKS)) {
    if (!item || typeof item !== 'object') {
      throw new Error('invalid task entry')
    }
    const task = item as Record<string, unknown>
    const title = typeof task.title === 'string' ? task.title.trim().slice(0, 200) : ''
    const executor = typeof task.executor === 'string' ? task.executor.trim() : ''
    const prompt = typeof task.prompt === 'string' ? task.prompt.slice(0, 4000) : ''
    const priority = typeof task.priority === 'number' && Number.isFinite(task.priority)
      ? Math.min(Math.max(Math.trunc(task.priority), 0), 10)
      : 0

    if (!title || !executor) {
      throw new Error('each task requires title and executor')
    }

    tasks.push({ title, executor, prompt, priority })
  }

  if (tasks.length === 0) {
    throw new Error('plan has no tasks')
  }

  return { summary, tasks }
}

export async function startOrchestratorRun(user: User, request: string): Promise<OrchestratorRun & { tasks: Task[] }> {
  const run = await prisma.orchestratorRun.create({
    data: { userId: user.id, request, status: 'planning' },
  })

  await writeAudit({
    userId: user.id,
    actorType: 'user',
    actorId: user.id,
    action: 'orchestrator.run.started',
    targetType: 'orchestrator_run',
    targetId: run.id,
  })

  try {
    const layersText = await getEnabledLayersText(user.id)
    const result = await chatCompletion(
      [
        { role: 'system', content: buildPlanSystemPrompt(layersText) },
        { role: 'user', content: `사용자 요청: ${request}` },
      ],
      { userId: user.id },
    )

    const plan = parsePlan(extractJson(result.content))

    // 권한 검증 계층: AI가 제안한 executor는 Tool Registry에 있어야 하고,
    // 요구 capability는 서버가 레지스트리 기준으로 결정한다.
    const validated = plan.tasks.map(task => ({
      ...task,
      requiredCapabilities: getTool(task.executor).requiredCapabilities,
    }))

    await prisma.$transaction(async (tx) => {
      await tx.orchestratorRun.update({
        where: { id: run.id },
        data: {
          status: 'dispatched',
          plan: JSON.parse(JSON.stringify({ summary: plan.summary, tasks: validated })),
        },
      })

      for (const task of validated) {
        const created = await tx.task.create({
          data: {
            userId: user.id,
            orchestratorRunId: run.id,
            title: task.title,
            input: { executor: task.executor, prompt: task.prompt, orchestratorRunId: run.id },
            requiredCapabilities: task.requiredCapabilities,
            priority: task.priority,
          },
        })
        await tx.taskEvent.create({
          data: { taskId: created.id, type: 'planned', message: 'Planned by orchestrator' },
        })
      }
    })

    const updated = await prisma.orchestratorRun.findUniqueOrThrow({
      where: { id: run.id },
      include: { tasks: true },
    })

    await writeAudit({
      userId: user.id,
      actorType: 'agent',
      actorId: 'main-agent',
      action: 'orchestrator.run.dispatched',
      targetType: 'orchestrator_run',
      targetId: run.id,
      metadata: { taskCount: validated.length, provider: result.provider, model: result.model },
    })

    return updated
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await prisma.orchestratorRun.update({
      where: { id: run.id },
      data: { status: 'failed', errorMessage: message.slice(0, 4000) },
    })
    await writeAudit({
      userId: user.id,
      actorType: 'system',
      action: 'orchestrator.run.failed',
      targetType: 'orchestrator_run',
      targetId: run.id,
      metadata: { error: message },
    })
    throw createError({ statusCode: 502, statusMessage: `Orchestrator planning failed: ${message.slice(0, 200)}` })
  }
}

export async function advanceOrchestratorRuns(): Promise<number> {
  const runs = await prisma.orchestratorRun.findMany({
    where: { status: 'dispatched' },
    include: { tasks: { orderBy: { createdAt: 'asc' } } },
    take: 20,
  })

  let advanced = 0

  for (const run of runs) {
    if (run.tasks.length === 0) continue
    if (run.tasks.some(task => ACTIVE_TASK_STATUSES.includes(task.status))) continue

    const results = run.tasks.map(task => ({
      title: task.title,
      status: task.status,
      result: task.result,
      error: task.errorMessage,
    }))

    try {
      const layersText = await getEnabledLayersText(run.userId)
      const analysis = await chatCompletion(
        [
          { role: 'system', content: [ANALYSIS_SYSTEM_PROMPT, layersText].filter(Boolean).join('\n\n') },
          { role: 'user', content: `사용자 요청: ${run.request}\n\n실행 결과(JSON):\n${JSON.stringify(results)}\n\n결과를 분석해 최종 보고를 작성하라.` },
        ],
        { userId: run.userId },
      )

      const updated = await prisma.orchestratorRun.updateMany({
        where: { id: run.id, status: 'dispatched' },
        data: { status: 'completed', response: analysis.content.trim() },
      })

      if (updated.count > 0) {
        advanced++
        await writeAudit({
          userId: run.userId,
          actorType: 'agent',
          actorId: 'main-agent',
          action: 'orchestrator.run.completed',
          targetType: 'orchestrator_run',
          targetId: run.id,
        })
      }
    }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const updated = await prisma.orchestratorRun.updateMany({
        where: { id: run.id, status: 'dispatched' },
        data: { status: 'failed', errorMessage: message.slice(0, 4000) },
      })
      if (updated.count > 0) {
        advanced++
        await writeAudit({
          userId: run.userId,
          actorType: 'system',
          action: 'orchestrator.run.failed',
          targetType: 'orchestrator_run',
          targetId: run.id,
          metadata: { error: message },
        })
      }
    }
  }

  return advanced
}

export function toPrismaJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}
