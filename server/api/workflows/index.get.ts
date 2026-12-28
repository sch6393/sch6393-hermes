export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const workflows = await prisma.workflow.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    include: {
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 3,
        include: {
          tasks: { select: { id: true, title: true, status: true }, orderBy: { createdAt: 'asc' } },
        },
      },
    },
  })

  return { workflows }
})
