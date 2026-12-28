export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const tasks = await prisma.task.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      workerDevice: { select: { id: true, name: true } },
    },
  })

  return { tasks }
})
