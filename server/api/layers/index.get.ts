export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const layers = await prisma.userLayer.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
  })

  return { layers }
})
