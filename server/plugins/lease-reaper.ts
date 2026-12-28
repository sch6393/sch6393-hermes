export default defineNitroPlugin(() => {
  if (process.env.LEASE_REAPER_DISABLED === 'true') return

  const intervalMs = Math.max(Number(process.env.LEASE_REAPER_INTERVAL_MS ?? 15_000), 1_000)
  let running = false

  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await reapExpiredLeases()
    }
    catch (error) {
      console.error('[lease-reaper] failed:', error)
    }
    finally {
      running = false
    }
  }, intervalMs)

  timer.unref?.()
})
