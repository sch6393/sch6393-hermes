export default defineNitroPlugin(() => {
  if (process.env.RUNNERS_DISABLED === 'true' || process.env.SCHEDULER_DISABLED === 'true') return

  const intervalMs = Math.max(Number(process.env.SCHEDULER_INTERVAL_MS ?? 30_000), 1_000)
  let running = false

  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await processDueSchedules()
    }
    catch (error) {
      console.error('[scheduler] failed:', error)
    }
    finally {
      running = false
    }
  }, intervalMs)

  timer.unref?.()
})
