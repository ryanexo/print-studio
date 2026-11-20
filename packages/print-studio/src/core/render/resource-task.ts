import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

export interface ResourceExecutionOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

export async function runResourceTask<Result>(
  operation: (signal: AbortSignal) => Promise<Result>,
  options: ResourceExecutionOptions = {},
): Promise<Result> {
  options.signal?.throwIfAborted()
  const timeoutMs = options.timeoutMs ?? 60000
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Resource timeout must be a positive finite number')
  }
  const controller = new AbortController()
  const abort = () => controller.abort(options.signal?.reason)
  options.signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => {
    controller.abort(
      new DesignerException(trans('core.frame.loadTimeout'), {
        code: 'render.resource-timeout',
      }),
    )
  }, timeoutMs)
  let rejectAbort: () => void = () => {}
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = () => reject(controller.signal.reason)
    controller.signal.addEventListener('abort', rejectAbort, { once: true })
  })
  try {
    return await Promise.race([operation(controller.signal), aborted])
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abort)
    controller.signal.removeEventListener('abort', rejectAbort)
    controller.abort()
  }
}
