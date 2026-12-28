export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const runs = await prisma.orchestratorRun.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    include: {
      tasks: { select: { id: true, title: true, status: true } },
    },
  })

  return { runs }
})
