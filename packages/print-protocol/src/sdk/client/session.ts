import type { ServiceLimits } from '@/protocol/limits.js'
import type { PrintPayload, PrintRequest } from '@/protocol/print.js'
import type { MethodAccess, Procedure } from '@/protocol/procedure.js'
import type { RpcClient } from '@/rpc/client.js'
import type { TextTransport } from '@/rpc/transport.js'

import { parseEvent } from '@/protocol/envelope.js'
import {
  cancelJob,
  getJob,
  listJobs,
  reserveJob,
  submitJob,
  unwatchJobs,
  watchJobs,
} from '@/protocol/methods/jobs.js'
import { listPrinters, selectPrinter } from '@/protocol/methods/printers.js'
import {
  authenticate,
  hello,
  pair,
  ping,
  status,
} from '@/protocol/methods/session.js'
import { parsePrintPayload } from '@/protocol/print.js'
import { PROTOCOL_VERSION } from '@/protocol/version.js'
import { createRpcClient, RpcClientError } from '@/rpc/client.js'

import type { ConnectionMessage } from './errors.js'
import type {
  ClientTimingOptions,
  ConnectionSnapshot,
  DesktopClient,
  DesktopSessionOptions,
  ListJobsOptions,
  PendingSubmission,
  PrintOptions,
} from './types.js'

import { createErrorReporter } from '../diagnostics.js'
import { PAIRING_TTL_MS, PRINTER_SELECTION_TTL_MS } from '../session-policy.js'
import { createCredentials } from './credentials.js'
import {
  defaultMessage,
  DesktopClientError,
  DesktopClientResponseError,
  toDesktopError,
} from './errors.js'
import { createPrinters } from './printers.js'

interface Attempt {
  controller: AbortController
  heartbeat?: ReturnType<typeof setTimeout>
  ready: Promise<ReadySession>
  rpc?: RpcClient
  timeout?: ReturnType<typeof setTimeout>
  trustId?: string
}

interface ReadySession {
  attempt: Attempt
  rpc: RpcClient
}

const DEFAULT_TIMING: ClientTimingOptions = {
  connectTimeoutMs: 10_000,
  heartbeatIntervalMs: 15_000,
  maxReconnectDelayMs: 30_000,
  pairingTimeoutMs: PAIRING_TTL_MS + 5000,
  reconnectDelayMs: 3000,
  requestTimeoutMs: 15_000,
}

const JOB_POLL_INTERVAL_MS = 2000

/** 为一次逻辑提交生成去重键；提交与自动重试共享同一键。 */
function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * 创建使用自定义文本连接的桌面打印客户端。SDK 负责协议协商、认证、心跳和可选重连，适配器负责收发消息。
 *
 * @param options - 传输工厂、连接地址，以及可选的凭据存储和诊断回调。
 * @returns 尚未连接的会话句柄；主动调用 `connect()` 或由操作按需连接，使用完毕后调用 `dispose()`。
 * @example
 * ```ts
 * const client = createDesktopSession({ url, openTransport })
 * const unsubscribe = client.subscribe(({ state }) => console.log(state))
 * try {
 *   await client.connect()
 * } finally {
 *   unsubscribe()
 *   client.dispose()
 * }
 * ```
 */
export function createDesktopSession(
  options: DesktopSessionOptions,
): DesktopClient {
  const message = options.message ?? defaultMessage
  const timing = { ...DEFAULT_TIMING, ...options.timing }
  for (const value of Object.values(timing)) {
    if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
      throw new RangeError(
        'Client timing values must be positive timer intervals',
      )
    }
  }
  if (timing.maxReconnectDelayMs < timing.reconnectDelayMs) {
    throw new RangeError(
      'Client maxReconnectDelayMs must not be less than reconnectDelayMs',
    )
  }

  const report = createErrorReporter(options.onError)
  const credentials = createCredentials(options.credentials, report)
  const listeners = new Set<(snapshot: ConnectionSnapshot) => void>()
  const pendingSubmissions = new Map<string, Map<string, PendingSubmission>>()

  let attempt: Attempt | undefined
  let failures = 0
  let reconnecting: Promise<void> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let watchingJobs = false
  let jobWatchRevision = 0
  let jobPolling: ReturnType<typeof setInterval> | undefined
  let snapshot: ConnectionSnapshot = {
    lastClose: null,
    lastError: null,
    lastHeartbeat: null,
    limits: null,
    state: 'disconnected',
    url: options.url,
  }

  /** 构造本地化的连接失败。 */
  function failure(code: ConnectionMessage): DesktopClientError {
    return new DesktopClientError(message(code))
  }

  /** 隔离每个订阅者的异常，向其他订阅者继续发布快照。 */
  function notify(
    listener: (value: ConnectionSnapshot) => void,
    value: ConnectionSnapshot,
  ): void {
    try {
      listener(copySnapshot(value))
    } catch (error) {
      report(error)
    }
  }

  /** 返回服务限制的隔离副本，避免监听器修改其他调用方看到的数值。 */
  function copyLimits(value: ServiceLimits): ServiceLimits {
    if (value.print) {
      return { ...value, print: { ...value.print } }
    }

    return { ...value }
  }

  /** 返回隔离的连接状态，避免监听器修改其他调用方看到的限制和关闭原因。 */
  function copySnapshot(value: ConnectionSnapshot): ConnectionSnapshot {
    return {
      ...value,
      lastClose: value.lastClose ? { ...value.lastClose } : null,
      limits: value.limits ? copyLimits(value.limits) : null,
    }
  }

  /** 发布会话快照，保留本轮通知的状态。 */
  function update(patch: Partial<ConnectionSnapshot>): void {
    const value = { ...snapshot, ...patch }
    snapshot = value
    const subscribers = [...listeners]

    for (const listener of subscribers) {
      if (snapshot !== value) {
        break
      }

      notify(listener, value)
    }
  }

  /** 取消计划中的自动重连。 */
  function clearRetry(): void {
    clearTimeout(retry)
    retry = undefined
  }

  /** 清理指定连接的资源，旧连接的回调不会更新新会话。 */
  function stop(
    current: Attempt,
    error: unknown,
    reason: 'manual' | 'retry' | 'terminal',
  ): void {
    if (current !== attempt) {
      return
    }

    const previousSnapshot = snapshot
    attempt = undefined
    clearTimeout(current.timeout)
    clearTimeout(current.heartbeat)
    clearInterval(jobPolling)
    jobPolling = undefined
    current.controller.abort(error)

    try {
      current.rpc?.close(error)
    } catch (cause) {
      report(cause)
    }

    if (snapshot !== previousSnapshot) {
      return
    }

    const detail = error instanceof Error ? error.message : String(error)
    update({
      lastClose:
        error instanceof DesktopClientError ? (error.close ?? null) : null,
      lastError: reason !== 'manual' && !disposed ? detail : null,
      lastHeartbeat: null,
      limits: null,
      state: 'disconnected',
    })

    if (
      reason === 'retry' &&
      !attempt &&
      !disposed &&
      retry === undefined &&
      options.autoReconnect !== false
    ) {
      // 连续失败时间隔逐次翻倍，服务长期不可达时降低重试频率。
      const delay = Math.min(
        timing.reconnectDelayMs * 2 ** failures,
        timing.maxReconnectDelayMs,
      )
      failures += 1
      retry = setTimeout(() => {
        retry = undefined
        void ready().catch(() => {
          /* 连接失败已发布到快照。 */
        })
      }, delay)
    }
  }

  /** 检查异步结果仍属于当前会话。 */
  function assertActive(current: Attempt): void {
    current.controller.signal.throwIfAborted()
  }

  /** 调用 RPC，按握手取得的限制约束发送，并转换公开错误类型。 */
  async function invoke<Params, Result>(
    rpc: RpcClient,
    procedure: Procedure<string, MethodAccess, Params, Result>,
    params: NoInfer<Params>,
    timeout?: number,
  ): Promise<Result> {
    try {
      return await rpc.invoke(procedure, params, {
        maxBytes: snapshot.limits?.maxMessageBytes,
        maxInFlight: snapshot.limits?.maxInFlightRequests,
        timeout: timeout ?? timing.requestTimeoutMs,
      })
    } catch (error) {
      throw toDesktopError(error, message)
    }
  }

  /** 在上一轮心跳完成后安排下一轮。 */
  function scheduleHeartbeat(current: Attempt, rpc: RpcClient): void {
    current.heartbeat = setTimeout(() => {
      void beat({ attempt: current, rpc }).then(
        () => {
          if (attempt === current) {
            scheduleHeartbeat(current, rpc)
          }
        },
        (error) => stop(current, error, 'retry'),
      )
    }, timing.heartbeatIntervalMs)
  }

  /** 发送并记录当前会话的心跳。 */
  async function beat(current: ReadySession): Promise<number> {
    const result = await invoke(current.rpc, ping, {})
    assertActive(current.attempt)
    update({ lastHeartbeat: result.time })
    return result.time
  }

  /** 业务通知失败通过诊断回调报告，连接仍可处理其他消息。 */
  function notifyJobChanged(): void {
    try {
      void Promise.resolve(options.onJobChanged?.()).catch(report)
    } catch (error) {
      report(error)
    }
  }

  /** 服务未提供订阅时，由订阅方启用轮询。 */
  async function enableJobWatch(
    current: ReadySession,
  ): Promise<'poll' | 'push'> {
    try {
      await invoke(current.rpc, watchJobs, {})
      return 'push'
    } catch (error) {
      if (
        !(error instanceof DesktopClientResponseError) ||
        error.code !== 'METHOD_NOT_FOUND'
      ) {
        throw error
      }
      return 'poll'
    }
  }

  function startJobPolling(): void {
    if (jobPolling === undefined && options.onJobChanged) {
      jobPolling = setInterval(notifyJobChanged, JOB_POLL_INTERVAL_MS)
    }
  }

  /** 重连后刷新一次，补齐断线期间未收到的任务变更。 */
  function restoreJobWatch(current: ReadySession): void {
    if (watchingJobs && attempt === current.attempt) {
      const revision = jobWatchRevision
      void enableJobWatch(current).then((mode) => {
        if (
          watchingJobs &&
          revision === jobWatchRevision &&
          attempt === current.attempt
        ) {
          if (mode === 'poll') {
            startJobPolling()
          }
          notifyJobChanged()
        }
      }, report)
    }
  }

  /** 等待连接或中止；延迟完成的连接立即关闭。 */
  function openTransport(current: Attempt): Promise<TextTransport> {
    const signal = current.controller.signal
    return new Promise((resolve, reject) => {
      let settled = false
      function abort(): void {
        settled = true
        reject(signal.reason)
      }
      signal.addEventListener('abort', abort, { once: true })
      Promise.resolve()
        .then(() => {
          signal.throwIfAborted()
          return options.openTransport(signal)
        })
        .then(
          (transport) => {
            signal.removeEventListener('abort', abort)
            if (settled || signal.aborted) {
              transport.close()
              return
            }
            settled = true
            resolve(transport)
          },
          (error: unknown) => {
            signal.removeEventListener('abort', abort)
            if (!settled) {
              settled = true
              reject(error)
            }
          },
        )
        .catch(report)
    })
  }

  /** 打开传输并完成协议握手及认证恢复。 */
  async function open(current: Attempt): Promise<ReadySession> {
    try {
      assertActive(current)
      const transport = await openTransport(current)

      if (current.controller.signal.aborted) {
        transport.close()
        assertActive(current)
      }

      let rpc: RpcClient
      let awaitingHello = true
      let helloClose: unknown
      try {
        rpc = createRpcClient(
          transport,
          (error) => {
            const failure = toDesktopError(error, message)
            if (awaitingHello) {
              // 先处理已经收到的握手结果，避免紧随其后的关闭覆盖版本不匹配。
              helloClose = failure
              return
            }
            stop(current, failure, 'retry')
          },
          {
            onEvent(value) {
              const event = parseEvent(value)
              if (
                event.event === 'jobs.changed' &&
                watchingJobs &&
                attempt === current
              ) {
                notifyJobChanged()
              }
            },
          },
        )
      } catch (error) {
        try {
          transport.close()
        } catch (cause) {
          report(cause)
        }
        throw error
      }
      current.rpc = rpc

      const service = await invoke(rpc, hello, { protocol: PROTOCOL_VERSION })
      awaitingHello = false
      assertActive(current)
      if (service.protocol !== PROTOCOL_VERSION) {
        const error = failure('protocolMismatch')
        stop(current, error, 'terminal')
        throw error
      }
      if (helloClose !== undefined) {
        throw helloClose
      }

      // 握手成功说明服务可达，之后的断线从初始间隔开始重连。
      failures = 0

      const token = credentials.read()
      assertActive(current)

      if (token) {
        try {
          const { trustId } = await invoke(rpc, authenticate, { token })
          assertActive(current)
          current.trustId = trustId
          scheduleHeartbeat(current, rpc)
          update({ limits: service.limits, state: 'connected' })
          assertActive(current)
          const connected = { attempt: current, rpc }
          restoreJobWatch(connected)
          return connected
        } catch (error) {
          if (
            !(error instanceof DesktopClientResponseError) ||
            error.code !== 'AUTHENTICATION_FAILED'
          ) {
            throw error
          }

          assertActive(current)
          credentials.clear()
          assertActive(current)
        }
      }

      update({ limits: service.limits, state: 'pairing-required' })
      assertActive(current)
      return { attempt: current, rpc }
    } catch (error) {
      const errorToReport = toDesktopError(error, message)
      const incompatible =
        errorToReport instanceof DesktopClientResponseError &&
        errorToReport.code === 'PROTOCOL_MISMATCH'
      stop(current, errorToReport, incompatible ? 'terminal' : 'retry')
      throw errorToReport
    } finally {
      clearTimeout(current.timeout)
    }
  }

  /** 复用当前连接或启动一次新的连接尝试。 */
  function ready(): Promise<ReadySession> {
    if (disposed) {
      return Promise.reject(failure('disposed'))
    }

    if (attempt) {
      return attempt.ready
    }

    clearRetry()
    const opening: Promise<ReadySession> = Promise.resolve().then(() =>
      open(current),
    )
    const current: Attempt = {
      controller: new AbortController(),
      ready: opening,
    }
    attempt = current
    current.timeout = setTimeout(
      () => stop(current, failure('timeout'), 'retry'),
      timing.connectTimeoutMs,
    )
    update({ lastClose: null, lastError: null, state: 'connecting' })
    return opening
  }

  /** 等待可用的认证会话。 */
  async function authorized(): Promise<ReadySession> {
    const current = await ready()
    assertActive(current.attempt)
    if (snapshot.state !== 'connected') {
      throw failure('pairingRequired')
    }

    return current
  }

  /** 执行已认证的打印操作。 */
  async function request<Params, Result>(
    procedure: Procedure<string, 'authenticated', Params, Result>,
    params: NoInfer<Params>,
  ): Promise<Result> {
    const current = await authorized()
    return invoke(current.rpc, procedure, params)
  }

  /** 为一次提交建立完整协议请求；网页未提供去重键时生成一个。 */
  function preparePrint(
    options: PrintOptions,
    printerName: string,
  ): PrintRequest {
    try {
      if (
        (options.template === undefined) ===
        (options.content === undefined)
      ) {
        throw new Error('Exactly one of template and content is required')
      }
      const idempotencyKey = options.idempotencyKey ?? generateIdempotencyKey()
      const payload = parsePrintPayload({
        copies: options.copies ?? 1,
        ...(options.template === undefined
          ? { content: options.content }
          : { document: options.template }),
        idempotencyKey,
        input: options.input,
        options: options.options,
        printerName,
      })
      // 固定首次提交与重试使用的 JSON 内容。
      const serialized = JSON.stringify(payload)
      return { ...parsePrintPayload(JSON.parse(serialized)), idempotencyKey }
    } catch (cause) {
      throw new DesktopClientError(message('invalidParams'), { cause })
    }
  }

  function trackSubmission(trustId: string, request: PrintRequest): void {
    const { idempotencyKey, printerName } = request
    const submissions = pendingSubmissions.get(trustId) ?? new Map()
    pendingSubmissions.set(trustId, submissions)
    const entry = { createdAt: Date.now(), idempotencyKey, printerName }
    if (!submissions.has(idempotencyKey)) {
      submissions.set(idempotencyKey, entry)
    }
    try {
      options.pendingSubmissions?.write(trustId, entry)
    } catch (error) {
      report(error)
    }
  }

  function removePendingSubmission(
    trustId: string,
    idempotencyKey: string,
  ): void {
    const submissions = pendingSubmissions.get(trustId)
    submissions?.delete(idempotencyKey)
    if (submissions?.size === 0) {
      pendingSubmissions.delete(trustId)
    }
    try {
      options.pendingSubmissions?.remove(trustId, idempotencyKey)
    } catch (error) {
      report(error)
    }
  }

  async function pendingSubmissionScope(trustId?: string): Promise<string> {
    if (disposed) {
      throw failure('disposed')
    }
    return trustId ?? getTrustId(await authorized())
  }

  function getTrustId(current: ReadySession): string {
    if (!current.attempt.trustId) {
      throw failure('pairingRequired')
    }
    return current.attempt.trustId
  }

  function isInvalidSubmissionToken(error: unknown): boolean {
    return (
      error instanceof DesktopClientResponseError &&
      error.code === 'SUBMISSION_TOKEN_INVALID'
    )
  }

  /** 复用原令牌重试；桌面服务丢失令牌时重新签发，提交去重键保持不变。 */
  async function retrySubmission(
    current: ReadySession,
    request: PrintPayload,
    token: string,
    trustId: string,
    error: unknown,
  ) {
    const connectionLost = current.attempt.controller.signal.aborted
    const tokenInvalid = isInvalidSubmissionToken(error)
    const responseLost =
      error instanceof DesktopClientError &&
      error.cause instanceof RpcClientError &&
      (error.cause.code === 'disconnected' || error.cause.code === 'timeout')
    if (
      (!responseLost && !tokenInvalid) ||
      (connectionLost && options.autoReconnect === false)
    ) {
      throw error
    }

    const next = connectionLost ? await authorized() : current
    if (getTrustId(next) !== trustId) {
      throw failure('disconnected')
    }
    if (!tokenInvalid) {
      try {
        return await invoke(next.rpc, submitJob, { request, token })
      } catch (retryError) {
        if (!isInvalidSubmissionToken(retryError)) {
          throw retryError
        }
      }
    }
    const replacement = await invoke(next.rpc, reserveJob, {})
    assertActive(next.attempt)
    return invoke(next.rpc, submitJob, { request, token: replacement.token })
  }

  /** 在发送前保存待确认标识；拿到确定响应后删除。 */
  async function submitPrepared(current: ReadySession, request: PrintRequest) {
    const { token } = await invoke(current.rpc, reserveJob, {})
    assertActive(current.attempt)
    const trustId = getTrustId(current)
    trackSubmission(trustId, request)
    let result
    try {
      result = await invoke(current.rpc, submitJob, { request, token })
    } catch (error) {
      if (
        (error instanceof DesktopClientResponseError &&
          error.code !== 'INTERNAL_ERROR' &&
          !isInvalidSubmissionToken(error)) ||
        (error instanceof DesktopClientError &&
          error.cause instanceof RpcClientError &&
          (error.cause.code === 'invalidParams' ||
            error.cause.code === 'tooLarge'))
      ) {
        removePendingSubmission(trustId, request.idempotencyKey)
        throw error
      }
      result = await retrySubmission(current, request, token, trustId, error)
    }
    removePendingSubmission(trustId, request.idempotencyKey)
    return result
  }

  /** 向指定打印机提交任务。 */
  async function submitToPrinter(printerName: string, options: PrintOptions) {
    const printRequest = preparePrint(options, printerName)
    const current = await authorized()
    return submitPrepared(current, printRequest)
  }

  return {
    async cancelJob(id) {
      return request(cancelJob, { id })
    },
    async connect() {
      await ready()
    },
    dispose() {
      if (disposed) {
        return
      }

      disposed = true
      clearRetry()
      if (attempt) {
        stop(attempt, failure('disposed'), 'manual')
      }

      listeners.clear()
      pendingSubmissions.clear()
    },
    async forgetPendingSubmission(idempotencyKey, trustId) {
      const scope = await pendingSubmissionScope(trustId)
      removePendingSubmission(scope, idempotencyKey)
    },
    getJob(id) {
      return request(getJob, { id })
    },
    async getRemoteStatus() {
      const current = await authorized()
      const result = await invoke(current.rpc, status, {})
      assertActive(current.attempt)
      update({ limits: result.limits })
      assertActive(current.attempt)
      return result
    },
    getStatus() {
      return copySnapshot(snapshot)
    },
    async listJobs(params: ListJobsOptions = {}) {
      return request(listJobs, {
        limit: params.limit,
        status: params.status,
      })
    },
    async listPendingSubmissions(trustId) {
      const scope = await pendingSubmissionScope(trustId)
      const submissions = new Map<string, PendingSubmission>()
      try {
        for (const entry of options.pendingSubmissions?.read(scope) ?? []) {
          submissions.set(entry.idempotencyKey, entry)
        }
      } catch (error) {
        report(error)
      }
      for (const [key, entry] of pendingSubmissions.get(scope) ?? []) {
        if (!submissions.has(key)) {
          submissions.set(key, entry)
        }
      }
      return [...submissions.values()]
        .sort((left, right) => right.createdAt - left.createdAt)
        .map((entry) => {
          return { ...entry }
        })
    },
    async listPrinters() {
      const printers = await request(listPrinters, {})
      return createPrinters(printers, submitToPrinter)
    },
    async pair(code, account = '') {
      const current = await ready()
      assertActive(current.attempt)
      if (snapshot.state !== 'pairing-required') {
        throw failure('alreadyPaired')
      }

      const result = await invoke(
        current.rpc,
        pair,
        { account, code },
        timing.pairingTimeoutMs,
      )
      assertActive(current.attempt)
      current.attempt.trustId = result.trustId
      const persisted = credentials.write(result.token)
      assertActive(current.attempt)
      scheduleHeartbeat(current.attempt, current.rpc)
      update({ state: 'connected' })
      restoreJobWatch(current)
      return { persisted, trustId: result.trustId }
    },
    async ping() {
      const current = await authorized()
      return beat(current)
    },
    reconnect() {
      if (disposed) {
        return Promise.reject(failure('disposed'))
      }

      reconnecting ??= Promise.resolve()
        .then(async () => {
          clearRetry()
          if (attempt) {
            stop(attempt, failure('disconnected'), 'manual')
          }
          await ready()
        })
        .finally(() => {
          reconnecting = undefined
        })

      return reconnecting
    },
    async submit(options) {
      const printRequest = preparePrint(options, 'pending')
      const current = await authorized()
      const printers = await invoke(current.rpc, listPrinters, {})
      assertActive(current.attempt)
      let printer = printers.find((entry) => entry.isDefault)
      if (!printer) {
        printer = await invoke(
          current.rpc,
          selectPrinter,
          {},
          PRINTER_SELECTION_TTL_MS + 5000,
        )
        assertActive(current.attempt)
      }
      return submitPrepared(current, {
        ...printRequest,
        printerName: printer.name,
      })
    },
    subscribe(listener) {
      if (disposed) {
        throw failure('disposed')
      }

      listeners.add(listener)
      notify(listener, snapshot)

      return () => {
        listeners.delete(listener)
      }
    },
    async unwatchJobs() {
      jobWatchRevision += 1
      watchingJobs = false
      if (jobPolling !== undefined) {
        clearInterval(jobPolling)
        jobPolling = undefined
        return {}
      }
      if (snapshot.state !== 'connected' && !disposed) {
        return {}
      }
      try {
        return await request(unwatchJobs, {})
      } catch (error) {
        if (
          error instanceof DesktopClientResponseError &&
          error.code === 'METHOD_NOT_FOUND'
        ) {
          return {}
        }
        throw error
      }
    },
    async watchJobs() {
      const revision = jobWatchRevision
      const current = await authorized()
      if (revision !== jobWatchRevision) {
        return {}
      }
      const mode = await enableJobWatch(current)
      assertActive(current.attempt)
      if (revision === jobWatchRevision) {
        watchingJobs = true
        if (mode === 'poll') {
          startJobPolling()
        }
      }
      return {}
    },
  }
}
