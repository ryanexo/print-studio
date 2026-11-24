import type {
  ExportPayload,
  ExportRenderer,
  JobProcessor,
  Owner,
  SaasStore,
} from '../domain/types.ts'

export function createJobProcessor(
  database: SaasStore,
  renderer: ExportRenderer,
  options: { cleanupIntervalMs?: number } = {},
): JobProcessor {
  let working = false
  let stopped = false
  let active: Promise<void> | undefined
  let currentJob: string | undefined
  let controller: AbortController | undefined
  const cleanupTimer = setInterval(
    () => database.cleanup(),
    options.cleanupIntervalMs ?? 60000,
  )
  cleanupTimer.unref()
  database.recoverJobs()

  async function processQueue() {
    if (working || stopped) {
      return
    }
    working = true
    try {
      while (!stopped) {
        const job = database.nextJob()
        if (!job) {
          break
        }
        if (!database.startJob(job.id)) {
          continue
        }
        currentJob = job.id
        controller = new AbortController()
        try {
          const result = await renderer.render(
            job.format,
            JSON.parse(job.payload) as ExportPayload,
            controller.signal,
          )
          database.finishJob(job.id, result.bytes, result.warnings)
        } catch (error) {
          database.failJob(
            job.id,
            error instanceof Error
              ? error.message.slice(0, 1000)
              : 'Export failed',
          )
        } finally {
          currentJob = undefined
          controller = undefined
        }
      }
    } finally {
      working = false
    }
  }

  function wake() {
    if (working) {
      return active
    }
    active = processQueue()
    return active
  }

  function cancel(owner: Owner, id: string) {
    const cancelled = database.cancelJob(owner, id)
    if (cancelled && currentJob === id) {
      controller?.abort()
    }
    return cancelled
  }

  async function close() {
    stopped = true
    clearInterval(cleanupTimer)
    await active
    await renderer.close()
  }

  void wake()
  return { cancel, close, wake }
}
