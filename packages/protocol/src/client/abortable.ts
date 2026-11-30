import { ClientError } from './errors'

/** 停止等待已中止的建连步骤；晚到资源仍交由调用方释放。 */
export function awaitAbortable<T>(
  signal: AbortSignal,
  start: () => Promise<T> | T,
  onLateValue?: (value: T) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(new ClientError('CLOSED', 'Connection opening aborted'))
    if (signal.aborted) {
      abort()
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    const fail = (error: unknown) => {
      signal.removeEventListener('abort', abort)
      reject(error)
    }
    try {
      void Promise.resolve(start()).then((value) => {
        signal.removeEventListener('abort', abort)
        if (signal.aborted) onLateValue?.(value)
        else resolve(value)
      }, fail)
    } catch (error) {
      fail(error)
    }
  })
}
