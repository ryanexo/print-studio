import type { TransportOpener } from '@printstack/protocol'

import {
  Client,
  ClientError,
  createWebSocketOpener,
  ProtocolError,
} from '@printstack/protocol'

import type {
  ListJobsOptions,
  Printer,
  PrintInput,
  PrintJob,
  Submission,
  SubmitOptions,
} from '../contracts'

import {
  decodeSubmission,
  DEFAULT_HOST,
  DEFAULT_PORT,
  MAX_DIRECT_BYTES,
  PRINT_CLIENT_PATH,
  printClientContract,
} from '../contracts'

export type {
  JobStatus,
  ListJobsOptions,
  Printer,
  PrintInput,
  PrintJob,
  PrintSettings,
  SubmitOptions,
} from '../contracts'

/** 本机桌面服务的默认 连接地址。 */
export const DEFAULT_URL = `ws://${DEFAULT_HOST}:${DEFAULT_PORT}${PRINT_CLIENT_PATH}`
/** SDK 当前连接及授权状态。 */
export type PrintClientState =
  | 'authorization-required'
  | 'connecting'
  | 'disconnected'
  | 'ready'
  | 'reconnecting'

/** 网页 SDK 配置。凭据按页面来源、地址和账号保存。 */
export interface PrintClientOptions {
  account?: string
  /** 本地每连接发送缓冲字节上限，由协议运行时执行。 */
  maxSendBufferBytes?: number
  open?: TransportOpener
  /** 不提供时使用浏览器 localStorage，不可用时仅保留在实例内。 */
  storage?: null | Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
  url?: string
}

/** 可辨识的 SDK 错误。提交相关错误带回可用于恢复的幂等键。 */
export class PrintClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly idempotencyKey?: string,
    cause?: unknown,
  ) {
    super(message, { cause })
    this.name = 'PrintClientError'
  }
}

function failure(error: unknown, key?: string): PrintClientError {
  if (error instanceof PrintClientError && key === undefined) {
    return error
  }
  let code = 'INTERNAL_ERROR'
  if (
    error instanceof ProtocolError ||
    error instanceof ClientError ||
    error instanceof PrintClientError
  ) {
    code = error.code
  }
  return new PrintClientError(
    code,
    error instanceof Error ? error.message : code,
    key,
    error,
  )
}

function base64(bytes: Uint8Array): string {
  if (bytes.byteLength > MAX_DIRECT_BYTES) {
    throw new ProtocolError('MESSAGE_TOO_LARGE')
  }
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

async function encode(input: PrintInput, key: string): Promise<Submission> {
  if (
    [input.document, input.html, input.pdf].filter(
      (value) => value !== undefined,
    ).length !== 1
  ) {
    throw new ProtocolError('INVALID_PARAMS')
  }
  const options = {
    copies: input.copies ?? 1,
    idempotencyKey: key,
    options: input.options,
    printerId: input.printerId,
  }
  if (input.html !== undefined) {
    if (typeof input.html !== 'string') {
      throw new ProtocolError('INVALID_PARAMS')
    }
    if (input.html.length > MAX_DIRECT_BYTES) {
      throw new ProtocolError('MESSAGE_TOO_LARGE')
    }
    return decodeSubmission({
      ...options,
      content: {
        data: base64(new TextEncoder().encode(input.html)),
        type: 'html',
      },
    })
  }
  if (input.pdf !== undefined) {
    const pdf = input.pdf
    if (!(
      pdf instanceof Blob ||
      pdf instanceof ArrayBuffer ||
      pdf instanceof Uint8Array
    )) {
      throw new ProtocolError('INVALID_PARAMS')
    }
    if (pdf instanceof Blob && pdf.size > MAX_DIRECT_BYTES) {
      throw new ProtocolError('MESSAGE_TOO_LARGE')
    }
    const bytes =
      pdf instanceof Uint8Array
        ? pdf
        : new Uint8Array(pdf instanceof Blob ? await pdf.arrayBuffer() : pdf)
    return decodeSubmission({
      ...options,
      content: { data: base64(bytes), type: 'pdf' },
    })
  }
  return decodeSubmission({
    ...options,
    document: input.document,
    input: input.input,
  })
}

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

/** 创建按需连接并保留同一授权主体的网页打印客户端。 */
export function createPrintClient(options: PrintClientOptions = {}) {
  const url = options.url ?? DEFAULT_URL
  const account = options.account ?? 'Web Print'
  const storageKey = `@printstack/bridge:${JSON.stringify([url, account])}`
  function withStorage<T>(
    operation: (storage: NonNullable<PrintClientOptions['storage']>) => T,
  ): T | undefined {
    try {
      const storage =
        options.storage === undefined
          ? globalThis.localStorage
          : options.storage
      return storage ? operation(storage) : undefined
    } catch {
      return undefined
    }
  }
  let token = withStorage((storage) => storage.getItem(storageKey)) ?? undefined
  let state: PrintClientState = 'disconnected'
  const listeners = new Set<(state: PrintClientState) => void>()

  function setState(next: PrintClientState): void {
    if (next === state) {
      return
    }
    state = next
    for (const listener of listeners) {
      if (state !== next) {
        break
      }
      try {
        listener(next)
      } catch (error) {
        console.error(error)
      }
    }
  }

  let readyOnce = false
  let disposed = false
  let connection: Promise<void> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let retryMs = 1000
  let lifetime = new AbortController()
  const open = options.open ?? createWebSocketOpener(url)
  const protocol = new Client({
    extensions: [printClientContract],
    maxSendBufferBytes: options.maxSendBufferBytes,
    async open(signal) {
      const transport = await open(signal)
      function closed() {
        queueMicrotask(() => {
          if (state === 'ready' && protocol.state !== 'ready') {
            scheduleReconnect()
          }
        })
      }
      return {
        bufferedBytes: () => transport.bufferedBytes(),
        close(reason) {
          transport.close(reason)
          closed()
        },
        send: (text) => transport.send(text),
        subscribe(listener) {
          return transport.subscribe({
            close(reason) {
              listener.close(reason)
              closed()
            },
            message: listener.message,
          })
        },
      }
    },
  })

  function scheduleReconnect(): void {
    setState('reconnecting')
    if (state !== 'reconnecting' || disposed) {
      return
    }
    clearTimeout(retry)
    retry = setTimeout(() => {
      void ensureConnected(false).catch(() => {
        if (state === 'reconnecting') {
          scheduleReconnect()
        }
      })
    }, retryMs)
    retryMs = Math.min(retryMs * 2, 30_000)
  }

  function ensureConnected(allowPair: boolean, code?: string): Promise<void> {
    if (disposed) {
      return Promise.reject(
        new PrintClientError('CLOSED', 'Print client is disposed'),
      )
    }
    if (state === 'ready' && protocol.state === 'ready') {
      return Promise.resolve()
    }
    if (connection) {
      return connection
    }
    clearTimeout(retry)
    const signal = lifetime.signal
    const pending = Promise.resolve()
      .then(async () => {
        try {
          signal.throwIfAborted()
          await protocol.connect()
          signal.throwIfAborted()
          if (!protocol.extensionVersions[printClientContract.id]) {
            throw new ProtocolError(
              'PROTOCOL_MISMATCH',
              'Desktop print extension was not negotiated',
            )
          }
          token ??=
            withStorage((storage) => storage.getItem(storageKey)) ?? undefined
          if (token) {
            try {
              await protocol.authenticate({ token })
            } catch (error) {
              if (
                !(error instanceof ProtocolError) ||
                error.code !== 'AUTHENTICATION_FAILED'
              ) {
                throw error
              }
              token = undefined
              withStorage((storage) => storage.removeItem(storageKey))
            }
          }
          if (!token) {
            setState('authorization-required')
            signal.throwIfAborted()
            if (!allowPair) {
              throw new ProtocolError('AUTHENTICATION_REQUIRED')
            }
            const credentials = await protocol.request<{ token: string }>(
              'client.pair',
              { account, ...(code === undefined ? {} : { code }) },
              { signal, timeoutMs: 120_000 },
            )
            signal.throwIfAborted()
            token = credentials.token
            withStorage((storage) =>
              storage.setItem(storageKey, credentials.token),
            )
            await protocol.authenticate(credentials)
          }
          signal.throwIfAborted()
          retryMs = 1000
          readyOnce = true
          setState('ready')
        } catch (error) {
          if (!signal.aborted) {
            protocol.close()
            if (state !== 'authorization-required') {
              setState(
                !allowPair && readyOnce ? 'reconnecting' : 'disconnected',
              )
            }
          }
          throw failure(error)
        }
      })
      .finally(() => {
        if (connection === pending) {
          connection = undefined
        }
      })
    connection = pending
    setState(readyOnce ? 'reconnecting' : 'connecting')
    return pending
  }

  function disconnect(): void {
    clearTimeout(retry)
    lifetime.abort(new PrintClientError('CLOSED', 'Print client disconnected'))
    lifetime = new AbortController()
    connection = undefined
    readyOnce = false
    retryMs = 1000
    protocol.close()
    setState('disconnected')
  }

  async function request<T>(
    method: string,
    params: unknown,
    signal?: AbortSignal,
    timeoutMs?: number,
  ): Promise<T> {
    try {
      await delayConnection(ensureConnected, signal)
      return await protocol.request<T>(`client.${method}`, params, {
        signal,
        timeoutMs,
      })
    } catch (error) {
      throw failure(error)
    }
  }

  async function print(input: PrintInput): Promise<PrintJob> {
    // getRandomValues is available on HTTP pages where randomUUID may be unavailable.
    const key =
      input.idempotencyKey ??
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('')
    try {
      const submission = await encode(input, key)
      return await request<PrintJob>('submit', submission, undefined, 120_000)
    } catch (error) {
      throw failure(error, key)
    }
  }

  async function wait(
    id: string,
    options: {
      intervalMs?: number
      signal?: AbortSignal
      timeoutMs?: number
    } = {},
  ): Promise<PrintJob> {
    const { intervalMs = 500, timeoutMs = 60_000 } = options
    for (const value of [intervalMs, timeoutMs]) {
      if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) {
        throw new PrintClientError(
          'INVALID_PARAMS',
          'Invalid wait interval or timeout',
        )
      }
    }
    const timeout = new AbortController()
    const signal = AbortSignal.any([
      timeout.signal,
      lifetime.signal,
      ...(options.signal ? [options.signal] : []),
    ])
    const timer = setTimeout(
      () =>
        timeout.abort(
          new PrintClientError(
            'REQUEST_TIMEOUT',
            'Timed out waiting for print job',
          ),
        ),
      timeoutMs,
    )
    try {
      while (true) {
        const job = await request<PrintJob>('get', { id }, signal)
        if (
          ['canceled', 'failed', 'submitted', 'unknown'].includes(job.status)
        ) {
          return job
        }
        await delay(intervalMs, signal)
      }
    } catch (error) {
      if (signal.aborted) {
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

  return {
    connect: () => ensureConnected(true),
    disconnect,
    dispose() {
      disposed = true
      disconnect()
      listeners.clear()
    },
    jobs: {
      cancel: (id: string) => request<PrintJob>('cancel', { id }),
      get: (id: string) => request<PrintJob>('get', { id }),
      list: (options: ListJobsOptions = {}) =>
        request<PrintJob[]>('list', options),
      wait,
    },
    /** 使用桌面生成的一次性配对码完成配对；失败抛 `PAIRING_INVALID`。 */
    async pair(code: string): Promise<void> {
      if (!/^[0-9]{6}$/u.test(code)) {
        throw new PrintClientError(
          'PAIRING_INVALID',
          'Pairing code must be 6 digits',
        )
      }
      await ensureConnected(true, code)
    },
    print,
    printers: { list: () => request<Printer[]>('printers', {}) },
    printHTML: (html: string, options?: SubmitOptions) =>
      print({ ...options, html }),
    printPDF: (pdf: ArrayBuffer | Blob | Uint8Array, options?: SubmitOptions) =>
      print({ ...options, pdf }),
    get state(): PrintClientState {
      return state
    },
    subscribe(listener: (state: PrintClientState) => void): () => void {
      if (disposed) {
        throw new PrintClientError('CLOSED', 'Print client is disposed')
      }
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** 允许停止等待共享连接，其他调用仍可使用该连接。 */
async function delayConnection(
  connect: (allowPair: boolean) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) {
    return connect(true)
  }
  signal.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    void connect(true)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
  })
}

/** 网页打印 SDK 实例。 */
export type PrintClient = ReturnType<typeof createPrintClient>
