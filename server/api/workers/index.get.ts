export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const devices = await prisma.workerDevice.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
  })

  return { workers: devices.map(toPublicDevice) }
})
