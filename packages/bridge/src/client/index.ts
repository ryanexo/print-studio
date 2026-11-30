import type {
  ListJobsOptions,
  PrintInput,
  PrintJob,
  SubmitOptions,
} from '../contracts'
import type { PrintClientOptions, PrintClientState } from './types'

import { DEFAULT_HOST, DEFAULT_PORT, PRINT_CLIENT_PATH } from '../contracts'
import { failure } from './error'
import { waitForJob } from './jobs'
import { createPrintSession } from './session'
import { encodeSubmission } from './submission'

export type {
  JobStatus,
  ListJobsOptions,
  Printer,
  PrintInput,
  PrintJob,
  PrintSettings,
  SubmitOptions,
} from '../contracts'
export { PrintClientError } from './error'
export type { PrintClientOptions, PrintClientState } from './types'

/** 本机桌面服务的默认连接地址。 */
export const DEFAULT_URL = `ws://${DEFAULT_HOST}:${DEFAULT_PORT}${PRINT_CLIENT_PATH}`

const submitTimeoutMs = 120_000

/** 创建按需连接并保留同一授权主体的网页打印客户端。 */
export function createPrintClient(options: PrintClientOptions = {}) {
  const session = createPrintSession({
    ...options,
    account: options.account ?? 'Web Print',
    url: options.url ?? DEFAULT_URL,
  })

  async function print(input: PrintInput): Promise<PrintJob> {
    const signal = session.signal
    let key: string | undefined
    try {
      // getRandomValues 在非安全上下文也可用。
      key =
        input.idempotencyKey ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('')
      const submission = await encodeSubmission(input, key)
      signal.throwIfAborted()
      return await session.request('print.jobs.submit', submission, {
        timeoutMs: submitTimeoutMs,
      })
    } catch (error) {
      throw failure(error, key)
    }
  }

  function getJob(id: string, signal?: AbortSignal): Promise<PrintJob> {
    return session.request('print.jobs.get', { id }, { signal })
  }

  return {
    connect: session.connect,
    disconnect: session.disconnect,
    dispose: session.dispose,
    jobs: {
      cancel: (id: string) => session.request('print.jobs.cancel', { id }),
      get: (id: string) => getJob(id),
      list: (options: ListJobsOptions = {}) =>
        session.request('print.jobs.list', options),
      wait: (id: string, options?: Parameters<typeof waitForJob>[3]) =>
        waitForJob(getJob, session.signal, id, options),
    },
    pair: session.pair,
    print,
    printers: { list: () => session.request('print.printers.list', {}) },
    printHTML: (html: string, options?: SubmitOptions) =>
      print({ ...options, html }),
    printPDF: (pdf: ArrayBuffer | Blob | Uint8Array, options?: SubmitOptions) =>
      print({ ...options, pdf }),
    get state(): PrintClientState {
      return session.state
    },
    subscribe: session.subscribe,
  }
}

/** 网页打印 SDK 实例。 */
export type PrintClient = ReturnType<typeof createPrintClient>
