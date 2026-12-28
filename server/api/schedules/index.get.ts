export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const schedules = await prisma.schedule.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    include: { workflow: { select: { id: true, name: true } } },
  })

  return { schedules }
})
