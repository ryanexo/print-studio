import { ProtocolError } from '@printstack/protocol'

import type { PrintJob } from '../contracts'

import { isTerminalStatus } from '../contracts'
import { failure, PrintClientError } from './error'

const maxTimerDelayMs = 2 ** 31 - 1

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    const abort = () => {
      signal.removeEventListener('abort', abort)
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

/** 等待任务终态，可取消读取与轮询计时，不取消任务。 */
export async function waitForJob(
  get: (id: string, signal: AbortSignal) => Promise<PrintJob>,
  lifetime: AbortSignal,
  id: string,
  options: {
    intervalMs?: number
    signal?: AbortSignal
    timeoutMs?: number
  } = {},
): Promise<PrintJob> {
  let signal: AbortSignal | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const { intervalMs = 500, timeoutMs = 60_000 } = options
    for (const value of [intervalMs, timeoutMs]) {
      if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > maxTimerDelayMs
      ) {
        throw new PrintClientError(
          'INVALID_PARAMS',
          'Invalid wait interval or timeout',
        )
      }
    }
    const timeout = new AbortController()
    signal = AbortSignal.any([
      timeout.signal,
      lifetime,
      ...(options.signal === undefined ? [] : [options.signal]),
    ])
    timer = setTimeout(
      () =>
        timeout.abort(
          new PrintClientError(
            'REQUEST_TIMEOUT',
            'Timed out waiting for print job',
          ),
        ),
      timeoutMs,
    )
    while (true) {
      const job = await get(id, signal)
      if (isTerminalStatus(job.status)) {
        return job
      }
      await delay(intervalMs, signal)
    }
  } catch (error) {
    if (signal?.aborted) {
      throw failure(
        signal.reason instanceof PrintClientError
          ? signal.reason
          : new ProtocolError('REQUEST_CANCELLED'),
      )
    }
    throw failure(error)
  } finally {
    clearTimeout(timer)
  }
}
