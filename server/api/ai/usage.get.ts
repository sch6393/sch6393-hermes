export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const [logs, totals] = await Promise.all([
    prisma.aiUsageLog.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.aiUsageLog.aggregate({
      where: { userId: user.id },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, latencyMs: true },
    }),
  ])

  const errors = await prisma.aiUsageLog.count({ where: { userId: user.id, status: 'error' } })

  return {
    logs: logs.map(log => ({ ...log, id: log.id.toString() })),
    summary: {
      calls: totals._count._all,
      inputTokens: totals._sum.inputTokens ?? 0,
      outputTokens: totals._sum.outputTokens ?? 0,
      errors,
    },
  }
})
