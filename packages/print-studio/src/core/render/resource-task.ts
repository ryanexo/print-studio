import { trans } from '../../locales/runtime'
import { DesignerException } from '../errors'

/** 资源任务执行选项。 */
export interface ResourceExecutionOptions {
  /** 外部取消信号；中止后任务以中止原因拒绝。 */
  signal?: AbortSignal
  /** 超时毫秒数；缺省为 60000，须为正的有限数。 */
  timeoutMs?: number
}

/**
 * 运行带超时与取消的异步资源任务。
 *
 * 任务自身的取消信号在超时或外部中止时触发，供 `operation` 内部中断；
 * 超时以领域异常（code `render.resource-timeout`）拒绝，中止以
 * `options.signal.reason` 拒绝。
 *
 * @param operation - 资源加载操作，接收任务自身的取消信号。
 * @param options - 执行选项。
 * @throws DesignerException 超时或外部中止时抛出。
 */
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
