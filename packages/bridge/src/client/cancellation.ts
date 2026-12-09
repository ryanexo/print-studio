import { ProtocolError } from '@printstack/protocol'

import { PrintClientError } from './error'

export function cancellation(signal: AbortSignal) {
  return signal.reason instanceof PrintClientError
    ? signal.reason
    : new ProtocolError('REQUEST_CANCELLED')
}

export function checkCancellation(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw cancellation(signal)
  }
}

/** 允许调用方取消等待，不关闭共享资源，并消费晚到的结果或异常。 */
export function waitForOperation<T>(
  pending: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) {
    return pending
  }
  return new Promise((resolve, reject) => {
    const abort = () => reject(cancellation(signal))
    if (signal.aborted) {
      abort()
    } else {
      signal.addEventListener('abort', abort, { once: true })
    }
    pending.then(
      (result) => {
        signal.removeEventListener('abort', abort)
        resolve(result)
      },
      (error) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      },
    )
  })
}
