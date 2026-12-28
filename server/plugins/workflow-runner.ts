export default defineNitroPlugin(() => {
  if (process.env.RUNNERS_DISABLED === 'true') return

  const intervalMs = Math.max(Number(process.env.WORKFLOW_RUNNER_INTERVAL_MS ?? 3_000), 500)
  let running = false

  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await advanceWorkflowExecutions()
    }
    catch (error) {
      console.error('[workflow-runner] failed:', error)
    }
    finally {
      running = false
    }
  }, intervalMs)

  timer.unref?.()
})
