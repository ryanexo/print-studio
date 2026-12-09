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
import { createUpdateClient } from './update'

export type {
  JobStatus,
  ListJobsOptions,
  Printer,
  PrintInput,
  PrintJob,
  PrintSettings,
  SubmitOptions,
} from '../contracts'

export { PRINT_CLIENT_ERROR_CODES, PrintClientError } from './error'
export type { PrintClientErrorCode } from './error'
export type {
  PrintClientAuthorizationRequired,
  PrintClientEvents,
  PrintClientMiddlewareStages,
  PrintClientOptions,
  PrintClientState,
  PrintClientTestOptions,
} from './types'
export type {
  DesktopUpdateUploadOptions,
  DesktopUpdateUploadResult,
} from './update'

/** 本机桌面服务的默认连接地址。 */
export const DEFAULT_URL = `ws://${DEFAULT_HOST}:${DEFAULT_PORT}${PRINT_CLIENT_PATH}`

const submitTimeoutMs = 120_000

/** 创建按需连接并保留同一授权主体的网页打印客户端。 */
export function createPrintClient(options: PrintClientOptions = {}) {
  let session: ReturnType<typeof createPrintSession>
  try {
    session = createPrintSession({
      ...options,
      account: options.account ?? 'Web Print',
      url: options.url ?? DEFAULT_URL,
    })
  } catch (error) {
    throw failure(error)
  }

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

  async function printDirect(createInput: () => PrintInput): Promise<PrintJob> {
    try {
      return await print(createInput())
    } catch (error) {
      throw failure(error)
    }
  }

  function getJob(id: string, signal?: AbortSignal): Promise<PrintJob> {
    return session.request('print.jobs.get', { id }, { signal })
  }

  return {
    connect: session.connect,
    disconnect: session.disconnect,
    dispose: session.dispose,
    getDesktopInfo: session.getDesktopInfo,
    jobs: {
      cancel: (id: string) => session.request('print.jobs.cancel', { id }),
      get: (id: string) => getJob(id),
      list: (options: ListJobsOptions = {}) =>
        session.request('print.jobs.list', options),
      wait: (id: string, options?: Parameters<typeof waitForJob>[3]) =>
        waitForJob(getJob, session.signal, id, options),
    },
    on: session.on,
    pair: session.pair,
    print,
    printers: { list: () => session.request('print.printers.list', {}) },
    printHTML: (html: string, options?: SubmitOptions) =>
      printDirect(() => {
        return { ...options, html }
      }),
    printPDF: (pdf: ArrayBuffer | Blob | Uint8Array, options?: SubmitOptions) =>
      printDirect(() => {
        return { ...options, pdf }
      }),
    get state(): PrintClientState {
      return session.state
    },
    test: session.test,
    updates: createUpdateClient(session),
    use: session.use,
  }
}

/** 网页打印 SDK 实例。 */
export type PrintClient = ReturnType<typeof createPrintClient>
